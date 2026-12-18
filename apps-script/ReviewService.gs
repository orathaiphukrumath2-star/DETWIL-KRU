// How many reviewers approve a work at each level before it moves on, and the approval that district
// administrators give on behalf of reviewers who cannot finish in time.
// Each number is a row of SETTINGS: REVIEWERS:SCHOOL and REVIEWERS:DISTRICT for every work, and
// REVIEWERS:SCHOOL:<WorkID> or REVIEWERS:DISTRICT:<WorkID> for one work. No row, or an empty one, means
// the level's number, and a level without a number needs 1 reviewer.
var DETWIL_REVIEW_LEVELS = ['SCHOOL', 'DISTRICT'];
var DETWIL_REVIEW_ADMIN_ROLES = ['SUPER_ADMIN', 'AREA_ADMIN'];
var DETWIL_REVIEWERS_MAX = 3;
var DETWIL_REVIEW_BATCH_MAX = 50;

function DETWIL_requireReviewAdmin_(user) {
  if (DETWIL_REVIEW_ADMIN_ROLES.indexOf(user.PrimaryRole) < 0) DETWIL_workError_('FORBIDDEN', 'เฉพาะผู้ดูแลระดับเขตและผู้ดูแลระบบ');
}

// 1, 2 or 3; 0 for anything else.
function DETWIL_reviewerCount_(value) {
  var count = Number(value);
  return String(value).trim() !== '' && count >= 1 && count <= DETWIL_REVIEWERS_MAX && Math.floor(count) === count ? count : 0;
}

function DETWIL_reviewerCounts_() {
  var counts = { defaults: { SCHOOL: 1, DISTRICT: 1 }, works: {} };
  DETWIL_readAll('SETTINGS').forEach(function(row) {
    var match = /^REVIEWERS:(SCHOOL|DISTRICT)(?::(.+))?$/.exec(String(row.SettingKey));
    var count = match && DETWIL_reviewerCount_(row.SettingValue);
    if (!count) return;
    if (match[2]) (counts.works[match[2]] = counts.works[match[2]] || {})[match[1]] = count;
    else counts.defaults[match[1]] = count;
  });
  return counts;
}

// The reviewers who approved each work since it was last sent for review, in order. Sending it again,
// after a withdrawal or a return, starts a new round.
function DETWIL_reviewRounds_(logs) {
  var rounds = {};
  logs.forEach(function(log) {
    if (log.RecordType !== 'WORK') return;
    if (log.Action === 'SUBMIT_SCHOOL' || log.Action === 'SUBMIT_DISTRICT') {
      rounds[log.RecordID] = { level: log.Action === 'SUBMIT_SCHOOL' ? 'SCHOOL' : 'DISTRICT', sentAt: log.CreatedAt, approvers: [] };
      return;
    }
    var round = rounds[log.RecordID];
    if (log.Action !== 'APPROVE' || !round || log.FromApprovalStatus !== round.level + '_PENDING') return;
    if (round.approvers.some(function(a) { return a.userId === log.ActorUserID; })) return;
    round.approvers.push({ userId: log.ActorUserID, role: log.ActorRole, at: log.CreatedAt, comment: log.Comment || '' });
  });
  return rounds;
}

// Read once for every work of a request.
function DETWIL_reviewState_() {
  return { rounds: DETWIL_reviewRounds_(DETWIL_readAll('WORKFLOW_LOG')), counts: DETWIL_reviewerCounts_() };
}

// For a work waiting for review: how many reviewers it needs, how many approved, whether the member
// is one of them, and how many approvals came from others than the member.
function DETWIL_reviewProgress_(work, state, user) {
  var level = work.ApprovalStatus === 'SCHOOL_PENDING' ? 'SCHOOL' : work.ApprovalStatus === 'DISTRICT_PENDING' ? 'DISTRICT' : '';
  if (!level) return null;
  var round = state.rounds[work.WorkID];
  var approvers = round && round.level === level ? round.approvers : [];
  var mine = approvers.filter(function(a) { return a.userId === user.UserID; }).length;
  var own = state.counts.works[work.WorkID] || {};
  return { level: level, approved: approvers.length, required: own[level] || state.counts.defaults[level], custom: Boolean(own[level]), mine: mine > 0, others: approvers.length - mine };
}

function DETWIL_reviewedProjection_(work, state, user) {
  var data = DETWIL_privateProjection_(work);
  var progress = DETWIL_reviewProgress_(work, state, user);
  if (progress) data.review = { level: progress.level, approved: progress.approved, required: progress.required, mine: progress.mine };
  return data;
}

// Members who may review at each level today. Administrators see it beside each work, so a work that
// needs more reviewers than there are is noticed before anyone waits for it.
function DETWIL_reviewerPool_() {
  var active = {};
  DETWIL_readAll('USERS').forEach(function(u) { if (u.AccountStatus === 'ACTIVE' && DETWIL_bool(u.CanLogin) && !DETWIL_bool(u.IsDeleted)) active[u.UserID] = true; });
  var pool = { DISTRICT: {}, SCHOOL: {} };
  var now = Date.now();
  DETWIL_readAll('USER_ROLES').forEach(function(r) {
    if (!active[r.UserID] || r.Status !== 'ACTIVE' || DETWIL_bool(r.IsDeleted)) return;
    if ((r.StartDate && new Date(r.StartDate).getTime() > now) || (r.EndDate && new Date(r.EndDate).getTime() < now)) return;
    if (r.RoleCode === 'SCHOOL_ADMIN' && r.ScopeType === 'SCHOOL') (pool.SCHOOL[r.ScopeID] = pool.SCHOOL[r.ScopeID] || {})[r.UserID] = true;
    else if (['SUPERVISOR', 'AREA_ADMIN', 'SUPER_ADMIN'].indexOf(r.RoleCode) >= 0 && r.ScopeType === 'GLOBAL') pool.DISTRICT[r.UserID] = true;
  });
  return pool;
}

// Every work waiting for review at either level, the longest waiting first.
function DETWIL_reviewData_(user) {
  DETWIL_requireReviewAdmin_(user);
  var state = DETWIL_reviewState_();
  var pool = DETWIL_reviewerPool_();
  var names = {};
  DETWIL_readAll('USERS').forEach(function(u) { names[u.UserID] = u.DisplayName; });
  var items = DETWIL_readAll('WORKS').filter(function(w) { return !DETWIL_bool(w.IsDeleted) && ['SCHOOL_PENDING', 'DISTRICT_PENDING'].indexOf(w.ApprovalStatus) >= 0; }).map(function(work) {
    var progress = DETWIL_reviewProgress_(work, state, user);
    var round = state.rounds[work.WorkID];
    var approvers = round && round.level === progress.level ? round.approvers : [];
    var reviewers = Object.keys(progress.level === 'SCHOOL' ? pool.SCHOOL[work.SchoolID] || {} : pool.DISTRICT).filter(function(id) { return id !== work.OwnerUserID; }).length;
    return {
      id: work.WorkID, versionId: work.CurrentVersionID, title: work.Title, authorName: work.AuthorName, schoolName: work.SchoolName,
      level: progress.level, approved: progress.approved, required: progress.required, custom: progress.custom, reviewers: reviewers,
      sentAt: round && round.level === progress.level ? round.sentAt : work.UpdatedAt,
      approvers: approvers.map(function(a) { return { name: names[a.userId] || 'ผู้ตรวจ', role: a.role, at: a.at, comment: a.comment }; }),
      canApprove: progress.others > 0 && work.OwnerUserID !== user.UserID
    };
  });
  items.sort(function(a, b) { return String(a.sentAt) < String(b.sentAt) ? -1 : String(a.sentAt) > String(b.sentAt) ? 1 : 0; });
  return { defaults: state.counts.defaults, max: DETWIL_REVIEWERS_MAX, batchMax: DETWIL_REVIEW_BATCH_MAX, items: items };
}

// { level, count } sets the number for every work; { id, level, count } for one work, where an empty
// count returns it to the level's number.
function DETWIL_reviewSettings_(payload, user) {
  DETWIL_requireReviewAdmin_(user);
  var level = String(payload.level || '');
  if (DETWIL_REVIEW_LEVELS.indexOf(level) < 0) DETWIL_workError_('VALIDATION', 'ระดับการตรวจไม่ถูกต้อง');
  var count = DETWIL_reviewerCount_(payload.count);
  var workId = payload.id ? String(payload.id) : '';
  var clear = workId && (payload.count === '' || payload.count === null);
  if (!count && !clear) DETWIL_workError_('VALIDATION', 'กรุณาเลือกจำนวนผู้ตรวจ 1 ถึง ' + DETWIL_REVIEWERS_MAX + ' คน');
  if (workId && DETWIL_bool(DETWIL_workRow_(workId).IsDeleted)) DETWIL_workError_('NOT_FOUND', 'ไม่พบผลงาน');
  var levelName = level === 'SCHOOL' ? 'ระดับโรงเรียน' : 'ระดับเขต';
  DETWIL_workWrite_('SETTINGS', {
    SettingKey: 'REVIEWERS:' + level + (workId ? ':' + workId : ''), SettingValue: count ? String(count) : '', ValueType: 'NUMBER',
    Description: 'จำนวนผู้ตรวจที่ต้องรับรอง' + levelName + (workId ? ' ของผลงานนี้' : ''), IsSecret: 'FALSE', UpdatedAt: DETWIL_nowIso(), UpdatedBy: user.UserID
  }, 'SettingKey');
  return DETWIL_reviewData_(user);
}

// The administrator approves the chosen works on behalf of the reviewers who have not approved yet.
// At least one other reviewer must have approved each work, and nothing is written unless every
// chosen work can be approved.
function DETWIL_reviewApprove_(payload, user) {
  DETWIL_requireReviewAdmin_(user);
  var items = Array.isArray(payload.items) ? payload.items : [];
  if (!items.length || items.length > DETWIL_REVIEW_BATCH_MAX) DETWIL_workError_('VALIDATION', 'กรุณาเลือกผลงาน 1 ถึง ' + DETWIL_REVIEW_BATCH_MAX + ' รายการ');
  var note = DETWIL_workText_(payload.comment, 500, false);
  var state = DETWIL_reviewState_();
  var works = DETWIL_readAll('WORKS');
  var index = {};
  works.forEach(function(w, i) { index[w.WorkID] = i; });
  var chosen = items.map(function(item) {
    var at = item && index[String(item.id)];
    var work = at === undefined ? null : works[at];
    if (!work || DETWIL_bool(work.IsDeleted)) DETWIL_workError_('NOT_FOUND', 'ไม่พบผลงานที่เลือก');
    var title = '"' + work.Title + '"';
    if (work._chosen) DETWIL_workError_('VALIDATION', 'เลือกผลงาน ' + title + ' ซ้ำ');
    work._chosen = true;
    if (item.versionId !== work.CurrentVersionID) DETWIL_workError_('CONFLICT', 'ผลงาน ' + title + ' มีการเปลี่ยนแปลง กรุณาโหลดรายการใหม่');
    if (work.OwnerUserID === user.UserID) DETWIL_workError_('FORBIDDEN', 'ไม่สามารถอนุมัติผลงานของตนเองได้');
    var progress = DETWIL_reviewProgress_(work, state, user);
    if (!progress) DETWIL_workError_('INVALID_STATE', 'ผลงาน ' + title + ' ไม่ได้รอตรวจแล้ว กรุณาโหลดรายการใหม่');
    if (!progress.others) DETWIL_workError_('INVALID_STATE', 'ผลงาน ' + title + ' ยังไม่มีผู้ตรวจคนอื่นรับรอง ต้องมีอย่างน้อย 1 คนก่อนอนุมัติแทน');
    return { work: work, row: at + 2, progress: progress };
  });
  var now = DETWIL_nowIso();
  var sheet = DETWIL_getSheet('WORKS');
  var headers = DETWIL_getHeaders('WORKS');
  var reviews = [];
  var logs = [];
  chosen.forEach(function(entry) {
    var work = entry.work;
    var previous = work.ApprovalStatus;
    var comment = 'อนุมัติแทนผู้ตรวจ: รับรองแล้ว ' + entry.progress.approved + ' จาก ' + entry.progress.required + ' คน' + (note ? ' · ' + note : '');
    delete work._chosen;
    work.ApprovalStatus = entry.progress.level + '_APPROVED';
    work.UpdatedAt = now;
    sheet.getRange(entry.row, 1, 1, headers.length).setValues([DETWIL_sheetRow_(headers, work)]);
    reviews.push({ ReviewID: DETWIL_uuid(), RecordType: 'WORK', RecordID: work.WorkID, VersionID: work.CurrentVersionID, ReviewLevel: entry.progress.level, ReviewerUserID: user.UserID, ReviewerRole: user.PrimaryRole, Decision: 'ADMIN_APPROVE', Comment: comment, ResolvedAt: now, CreatedAt: now, CreatedBy: user.UserID });
    logs.push(DETWIL_workLogRecord_(work, user, 'ADMIN_APPROVE', previous, comment));
  });
  DETWIL_invalidateTable_('WORKS');
  DETWIL_workAppend_('REVIEWS', reviews);
  DETWIL_workAppend_('WORKFLOW_LOG', logs);
  var data = DETWIL_reviewData_(user);
  data.approved = chosen.length;
  return data;
}
