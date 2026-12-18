var DETWIL_WORK_ACTIONS = ['googleLogin', 'publicWorks', 'publicWork', 'session', 'workspace', 'logout', 'myWorks', 'getWork', 'saveWork', 'workflow', 'uploadFile', 'attachFile', 'uploadStart', 'uploadChunk', 'filePreview', 'downloadFile', 'adminData', 'saveSchool', 'createUser', 'publicSchools', 'archiveData', 'archiveImport', 'archiveDelete', 'participationData', 'participationSave', 'reviewData', 'reviewSettings', 'reviewApprove'];
// Works saved before version 0.11.0 can still hold 'lesson'; their owner picks one of these at the next save.
var DETWIL_WORK_TYPES = ['media', 'classroom', 'research', 'bestpractice'];
// For these types the work is the finished document itself, so no lesson plan or teaching media goes with it.
var DETWIL_FILE_ONLY_TYPES = ['research', 'bestpractice'];
var DETWIL_SEMESTERS = ['1', '2', 'all'];
// The eight learning areas of the basic education core curriculum, plus learner development activities.
var DETWIL_SUBJECT_GROUPS = ['ภาษาไทย', 'คณิตศาสตร์', 'วิทยาศาสตร์และเทคโนโลยี', 'สังคมศึกษา ศาสนา และวัฒนธรรม', 'สุขศึกษาและพลศึกษา', 'ศิลปะ', 'การงานอาชีพ', 'ภาษาต่างประเทศ', 'กิจกรรมพัฒนาผู้เรียน'];
// Menu groups of a member's own works. "public" is a separate filter because it overlaps these.
var DETWIL_WORK_GROUPS = { draft: ['DRAFT', 'RETURNED', 'REJECTED'], pending: ['SCHOOL_PENDING', 'DISTRICT_PENDING'], approved: ['SCHOOL_APPROVED', 'DISTRICT_APPROVED'] };
var DETWIL_SECTION_KEYS = ['PLAN', 'MEDIA', 'STUDENT', 'EVIDENCE'];
// Photos and files of the optional supervision part belong to that part, not to a page heading.
var DETWIL_ATTACHMENT_KEYS = DETWIL_SECTION_KEYS.concat('SUPERVISION');
var DETWIL_SUPERVISION_MAX = 6;

function DETWIL_workError_(code, message) {
  var error = new Error(message);
  error.code = code;
  throw error;
}

function DETWIL_workText_(value, limit, required) {
  var text = String(value == null ? '' : value).trim();
  if ((required && !text) || text.length > limit) DETWIL_workError_('VALIDATION', 'กรุณากรอกข้อมูลให้ครบและไม่เกินความยาวที่กำหนด');
  return text;
}

function DETWIL_workHash_(text) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8));
}

// A leading quote keeps text that starts like a formula as text.
function DETWIL_sheetRow_(headers, record) {
  return DETWIL_toRow(headers, record).map(function(value) {
    return typeof value === 'string' && /^[=+@-]/.test(value) ? "'" + value : value;
  });
}

// A Google Sheet has a fixed number of rows, so add more before writing past the last one.
function DETWIL_growSheet_(sheet, lastRow) {
  var missing = lastRow - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), Math.max(missing, 200));
}

// These row helpers are used only inside the single workflow lock. Never nest repository locks.
function DETWIL_workWrite_(table, record, idField) {
  var sheet = DETWIL_getSheet(table);
  var headers = DETWIL_getHeaders(table);
  var row = DETWIL_sheetRow_(headers, record);
  var target = sheet.getLastRow() + 1;
  if (idField) {
    var all = DETWIL_readAll(table);
    for (var i = 0; i < all.length; i++) {
      if (String(all[i][idField]) === String(record[idField])) { target = i + 2; break; }
    }
  }
  DETWIL_growSheet_(sheet, target);
  sheet.getRange(target, 1, 1, headers.length).setValues([row]);
  if (typeof DETWIL_invalidateTable_ === 'function') DETWIL_invalidateTable_(table);
}

// Several new rows in one write, for changes made to many works at once.
function DETWIL_workAppend_(table, records) {
  if (!records.length) return;
  var sheet = DETWIL_getSheet(table);
  var headers = DETWIL_getHeaders(table);
  var start = sheet.getLastRow() + 1;
  DETWIL_growSheet_(sheet, start + records.length - 1);
  sheet.getRange(start, 1, records.length, headers.length).setValues(records.map(function(record) { return DETWIL_sheetRow_(headers, record); }));
  if (typeof DETWIL_invalidateTable_ === 'function') DETWIL_invalidateTable_(table);
}

function DETWIL_upgradeWorkSystem_() {
  var book = DETWIL_getSpreadsheet();
  ['WORKS', 'AUTH_SESSIONS'].forEach(function(name) {
    var sheet = book.getSheetByName(name);
    if (!sheet || sheet.getLastRow() === 0) { DETWIL_ensureSheet(name); return; }
    var actual = sheet.getRange(1, 1, 1, DETWIL.SHEET_SCHEMAS[name].length).getValues()[0];
    if (JSON.stringify(actual) !== JSON.stringify(DETWIL.SHEET_SCHEMAS[name])) {
      DETWIL_workError_('SCHEMA_MISMATCH', 'หัวตาราง ' + name + ' ไม่ตรงกัน ระบบไม่ได้แก้ทับข้อมูลเดิม');
    }
  });
}

function DETWIL_owner_() {
  var email = DETWIL_getActiveEmail();
  var user = email && DETWIL_findFirstByField('USERS', 'Email', email);
  if (!user || user.PrimaryRole !== 'SUPER_ADMIN' || user.AccountStatus !== 'ACTIVE' || !DETWIL_bool(user.CanLogin)) {
    DETWIL_workError_('FORBIDDEN', 'เปิดด้วยบัญชี Google ผู้ดูแลระบบ หรือรัน DETWIL_prepareWorkSystem ในหน้าแก้ไข Apps Script');
  }
  return user;
}

// Editor-only upgrade. The owner then signs in with the Google account of the owner's email.
function DETWIL_prepareWorkSystem() {
  var owner = DETWIL_owner_();
  DETWIL_upgradeWorkSystem_();
  console.log('อัปเกรดตารางแล้ว เข้าสู่ระบบที่ https://detwil-kru.vercel.app/studio ด้วยบัญชี Google ' + owner.Email);
}

function DETWIL_sessionUser_(token, _unused, allowNoRole) {
  if (!token || typeof token !== 'string' || token.length > 200) DETWIL_workError_('UNAUTHORIZED', 'กรุณาเข้าสู่ระบบ');
  var session = DETWIL_findFirstByField('AUTH_SESSIONS', 'TokenHash', DETWIL_workHash_(token));
  if (!session || !isFinite(new Date(session.ExpiresAt).getTime()) || new Date(session.ExpiresAt).getTime() <= Date.now()) DETWIL_workError_('UNAUTHORIZED', 'หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่');
  var user = DETWIL_findFirstByField('USERS', 'UserID', session.UserID);
  if (!user || ['ACTIVE', 'PENDING'].indexOf(user.AccountStatus) < 0 || !DETWIL_bool(user.CanLogin) || (user.StartDate && new Date(user.StartDate).getTime() > Date.now()) || (user.EndDate && new Date(user.EndDate).getTime() < Date.now())) DETWIL_workError_('FORBIDDEN', 'บัญชีนี้ไม่สามารถเข้าใช้งานได้');
  // Only sessions of members linked to Google remain valid; old password sessions end here.
  if (!DETWIL_googleLinked_(DETWIL_findFirstByField('AUTH_CREDENTIALS', 'UserID', user.UserID))) DETWIL_workError_('UNAUTHORIZED', 'กรุณาเข้าสู่ระบบด้วยบัญชี Google อีกครั้ง');
  user = DETWIL_memberContext_(user, session);
  if (!allowNoRole && (user.AccountStatus !== 'ACTIVE' || !user._activeRoleId)) DETWIL_workError_('FORBIDDEN', 'กรุณารออนุมัติหรือเลือกบทบาทที่มีสิทธิ์ใช้งาน');
  return user;
}

function DETWIL_identity_(user) {
  return DETWIL_memberIdentity_(user);
}

// Called only after the member's identity was verified; the caller holds the write lock.
function DETWIL_startSession_(user, payload) {
  var sessionToken = DETWIL_uuid() + DETWIL_uuid();
  var maxAge = payload.remember === true ? 2592000 : 28800;
  var session = { SessionID: DETWIL_uuid(), TokenHash: DETWIL_workHash_(sessionToken), UserID: user.UserID, ExpiresAt: new Date(Date.now() + maxAge * 1000).toISOString(), CreatedAt: DETWIL_nowIso(), IsDeleted: 'FALSE', ActiveRoleID: '' };
  user = DETWIL_memberContext_(user, session);
  session.ActiveRoleID = user._activeRoleId;
  DETWIL_workWrite_('AUTH_SESSIONS', session);
  return { token: sessionToken, user: DETWIL_identity_(user), maxAge: maxAge, workspace: payload.includeWorkspace === true ? DETWIL_workspace_(user, payload) : undefined };
}

function DETWIL_inQueue_(user, w) {
  return w.OwnerUserID !== user.UserID && DETWIL_canReadWork_(user, w) && (user.PrimaryRole === 'SCHOOL_ADMIN' ? w.ApprovalStatus === 'SCHOOL_PENDING' : DETWIL_areaRole_(user) && w.ApprovalStatus === 'DISTRICT_PENDING');
}

function DETWIL_inGroup_(w, group) {
  if (group === 'public') return DETWIL_bool(w.IsPublic);
  return !DETWIL_WORK_GROUPS[group] || DETWIL_WORK_GROUPS[group].indexOf(w.ApprovalStatus) >= 0;
}

function DETWIL_myWorks_(user, payload) {
  var live = DETWIL_readAll('WORKS').filter(function(w) { return !DETWIL_bool(w.IsDeleted); });
  var own = live.filter(function(w) { return w.OwnerUserID === user.UserID; });
  var state = DETWIL_reviewState_();
  // A reviewer who approved a work that needs more reviewers has nothing left to do with it.
  var queue = live.filter(function(w) { return DETWIL_inQueue_(user, w) && !DETWIL_reviewProgress_(w, state, user).mine; });
  var counts = { all: own.length, queue: queue.length };
  ['draft', 'pending', 'approved', 'public'].forEach(function(group) { counts[group] = own.filter(function(w) { return DETWIL_inGroup_(w, group); }).length; });
  var rows = payload.queue ? queue : own.filter(function(w) { return DETWIL_inGroup_(w, String(payload.status || '')); });
  rows.reverse();
  var offset = Math.max(0, Math.floor(Number(payload.offset) || 0));
  return { items: rows.slice(offset, offset + 30).map(function(w) { return DETWIL_reviewedProjection_(w, state, user); }), total: rows.length, counts: counts, schools: DETWIL_readAll('SCHOOLS').filter(function(s) { return s.Status === 'ACTIVE' && !DETWIL_bool(s.IsDeleted) && (DETWIL_areaRole_(user) || s.SchoolID === user.SchoolID); }).map(function(s) { return { id: s.SchoolID, name: s.SchoolName }; }) };
}

function DETWIL_workDetails_(work, user) {
  var data = DETWIL_reviewedProjection_(work, DETWIL_reviewState_(), user);
  data.history = DETWIL_readAll('WORKFLOW_LOG').filter(function(log) { return log.RecordType === 'WORK' && log.RecordID === work.WorkID; }).slice(-50).map(function(log) { return { action: log.Action, comment: log.Comment, role: log.ActorRole, createdAt: log.CreatedAt, versionId: log.VersionID }; });
  return data;
}

function DETWIL_workspace_(user, payload) {
  var data = { user: DETWIL_identity_(user) };
  if (user.AccountStatus !== 'ACTIVE' || !user._activeRoleId) return data;
  data.works = DETWIL_myWorks_(user, {});
  if (payload.id) {
    try {
    var work = DETWIL_workRow_(payload.id);
    if (!DETWIL_canReadWork_(user, work)) DETWIL_workError_('FORBIDDEN', 'ไม่มีสิทธิ์อ่านผลงานนี้');
    data.work = DETWIL_workDetails_(work, user);
    } catch (error) { data.workError = error.code ? error.message : 'ไม่สามารถเปิดผลงานที่ระบุได้'; }
  }
  return data;
}

// One spelling for ม.1, M1 and the full name; "" for anything else.
function DETWIL_gradeName_(value) {
  var match = String(value || '').replace(/\s/g, '').match(/^(?:ม\.?|m\.?|(?:ชั้น)?มัธยมศึกษาปีที่)([1-6])$/i);
  return match ? 'มัธยมศึกษาปีที่ ' + match[1] : '';
}

function DETWIL_workGrade_(value) {
  var grade = DETWIL_gradeName_(value);
  if (!grade) DETWIL_workError_('VALIDATION', 'กรุณาเลือกระดับชั้นมัธยมศึกษาปีที่ 1–6');
  return grade;
}

// The district office is one row in SCHOOLS. Its staff attach any file and have no class level.
function DETWIL_isDistrictOffice_(name) { return /^\s*(สพม(?![ก-ฮ])|สำนักงานเขตพื้นที่)/.test(String(name || '')); }

function DETWIL_subjectGroup_(value) {
  var group = String(value || '').trim();
  if (group && DETWIL_SUBJECT_GROUPS.indexOf(group) < 0) DETWIL_workError_('VALIDATION', 'กลุ่มสาระการเรียนรู้ไม่ถูกต้อง');
  return group;
}

var DETWIL_WORK_THEMES = ['classic', 'bright', 'editorial'];
var DETWIL_WORK_COLORS = ['teal', 'blue', 'rose', 'green', 'amber', 'violet', 'rainbow'];

function DETWIL_httpsLink_(value) {
  var url = DETWIL_workText_(value, 2000, true);
  if (!/^https:\/\/[^\s/@]+(?:[/:?#][^\s]*)?$/i.test(url) || /^https:\/\/[^/]*@/i.test(url)) DETWIL_workError_('VALIDATION', 'ลิงก์ต้องเป็น https:// และไม่มีชื่อผู้ใช้หรือรหัสผ่านใน URL');
  return url;
}

// A work is either a page this system builds from files, or a website the owner already made.
// For their own website the owner confirms which parts it holds, and reviewers see that list.
function DETWIL_cleanSite_(value) {
  var mode = value.siteMode || 'system';
  if (['system', 'own'].indexOf(mode) < 0) DETWIL_workError_('VALIDATION', 'วิธีทำเว็บผลงานไม่ถูกต้อง');
  if (mode === 'system') return { siteMode: 'system', siteUrl: '', siteParts: [] };
  var parts = Array.isArray(value.siteParts) ? value.siteParts : [];
  return { siteMode: 'own', siteUrl: DETWIL_httpsLink_(value.siteUrl), siteParts: DETWIL_SECTION_KEYS.filter(function(key) { return parts.indexOf(key) >= 0; }) };
}

// Any one file or link is enough for district staff, and for a research or Best Practice work.
function DETWIL_anyFile_(content) { return DETWIL_FILE_ONLY_TYPES.indexOf(content.workType) >= 0 || DETWIL_isDistrictOffice_(content.schoolName); }

// Teaching media and classroom works need a plan and teaching media. Supervision photos never count.
function DETWIL_requireEvidence_(content, isReady) {
  if (content.siteMode === 'own') return Boolean(content.siteUrl) && (DETWIL_anyFile_(content) || ['PLAN', 'MEDIA'].every(function(key) { return (content.siteParts || []).indexOf(key) >= 0; }));
  var ready = content.attachments.filter(function(a) { return a.category !== 'SUPERVISION' && isReady(a); });
  if (DETWIL_anyFile_(content)) return ready.length > 0;
  return ready.some(function(a) { return a.category === 'PLAN'; }) && ready.some(function(a) { return a.category === 'MEDIA'; });
}

function DETWIL_semester_(value) {
  var semester = String(value || '').trim();
  if (semester && DETWIL_SEMESTERS.indexOf(semester) < 0) DETWIL_workError_('VALIDATION', 'ภาคเรียนไม่ถูกต้อง');
  return semester;
}

function DETWIL_areaRole_(user) { return ['SUPER_ADMIN', 'AREA_ADMIN', 'SUPERVISOR'].indexOf(user.PrimaryRole) >= 0; }
function DETWIL_canReadWork_(user, work) { return user.UserID === work.OwnerUserID || DETWIL_areaRole_(user) || (user.PrimaryRole === 'SCHOOL_ADMIN' && user.SchoolID && user.SchoolID === work.SchoolID); }
function DETWIL_requireOwner_(user, work) { if (user.UserID !== work.OwnerUserID) DETWIL_workError_('FORBIDDEN', 'เฉพาะเจ้าของผลงานเท่านั้น'); }
function DETWIL_workRow_(id) {
  var work = DETWIL_findFirstByField('WORKS', 'WorkID', String(id || ''));
  if (!work) DETWIL_workError_('NOT_FOUND', 'ไม่พบผลงานหรือยังไม่ได้เผยแพร่');
  return work;
}

function DETWIL_cleanContent_(input, user, work) {
  var value = input || {};
  var schoolId = work ? work.SchoolID : (DETWIL_areaRole_(user) ? value.schoolId : user.SchoolID);
  var school = DETWIL_findFirstByField('SCHOOLS', 'SchoolID', String(schoolId || ''));
  if (!school || school.Status !== 'ACTIVE') DETWIL_workError_('VALIDATION', 'กรุณาระบุสถานศึกษาที่เปิดใช้งาน');
  var district = DETWIL_isDistrictOffice_(school.SchoolName);
  // The teacher types only the short identity fields; the page body is generated from the attached files.
  var content = { title: DETWIL_workText_(value.title, 200, true), subjectGroup: DETWIL_subjectGroup_(value.subjectGroup), subject: DETWIL_workText_(value.subject, 100, !district), gradeLevel: DETWIL_workText_(value.gradeLevel, 100, !district), semester: DETWIL_semester_(value.semester), academicYear: DETWIL_workText_(value.academicYear, 4, true), workType: value.workType, description: DETWIL_workText_(value.description, 4000, false), objectives: DETWIL_workText_(value.objectives, 3000, false), results: DETWIL_workText_(value.results, 3000, false), authorName: user.DisplayName, schoolId: school.SchoolID, schoolName: school.SchoolName };
  content.gradeLevel = district ? '' : DETWIL_workGrade_(content.gradeLevel);
  content.themeCode = value.themeCode || 'classic';
  content.colorCode = value.colorCode || 'teal';
  if (DETWIL_WORK_THEMES.indexOf(content.themeCode) < 0 || DETWIL_WORK_COLORS.indexOf(content.colorCode) < 0) DETWIL_workError_('VALIDATION', 'ธีมหรือสีที่เลือกไม่ถูกต้อง');
  if (!/^25\d{2}$/.test(content.academicYear)) DETWIL_workError_('VALIDATION', 'ปีการศึกษาไม่ถูกต้อง');
  if (DETWIL_WORK_TYPES.indexOf(content.workType) < 0) DETWIL_workError_('VALIDATION', 'กรุณาเลือกประเภทผลงาน');
  Object.assign(content, DETWIL_cleanSite_(value));
  content.sections = DETWIL_cleanSections_(value.sections, content.siteMode === 'own' || DETWIL_anyFile_(content));
  if (!Array.isArray(value.attachments) || value.attachments.length > 20) DETWIL_workError_('VALIDATION', 'แนบหลักฐานได้ไม่เกิน 20 รายการ');
  content.attachments = value.attachments.map(function(item) {
    if (!item || typeof item !== 'object' || DETWIL_ATTACHMENT_KEYS.indexOf(item.category) < 0) DETWIL_workError_('VALIDATION', 'ประเภทหลักฐานไม่ถูกต้อง');
    var attachment = { id: DETWIL_workText_(item.id || DETWIL_uuid(), 80, true), category: item.category, title: DETWIL_workText_(item.title, 200, true), note: DETWIL_workText_(item.note, 500, false), isPublic: item.isPublic === true, url: '', fileId: '' };
    if (item.fileId) {
      var file = DETWIL_findFirstByField('FILES', 'FileRecordID', String(item.fileId));
      if (!work || !file || file.ParentType !== 'WORK' || file.ParentID !== work.WorkID || file.UploadedBy !== user.UserID) DETWIL_workError_('FORBIDDEN', 'ไฟล์แนบไม่ใช่ของผลงานนี้');
      // File facts come from the FILES row, never from the browser.
      attachment.fileId = file.FileRecordID;
      attachment.mime = String(file.MimeType || '');
      attachment.size = Number(file.FileSize) || 0;
      attachment.fileName = String(file.OriginalFileName || '');
    } else {
      attachment.url = DETWIL_httpsLink_(item.url);
    }
    return attachment;
  });
  var supervision = DETWIL_cleanSupervision_(value.supervision, content.attachments.some(function(a) { return a.category === 'SUPERVISION'; }));
  if (supervision) content.supervision = supervision;
  if (JSON.stringify(content).length > 40000) DETWIL_workError_('VALIDATION', 'ข้อมูลยาวเกินขนาดที่เก็บในชีตได้');
  return content;
}

// Optional record of the times the teacher was supervised. The owner decides whether it is published.
// The fields follow NK SISM (round_no, held_at, focus, strengths, change) so both can be linked later.
function DETWIL_cleanSupervision_(input, hasFiles) {
  var value = input == null ? {} : input;
  var list = value.rounds == null ? [] : value.rounds;
  if (typeof value !== 'object' || !Array.isArray(list)) DETWIL_workError_('VALIDATION', 'ข้อมูลการนิเทศไม่ถูกต้อง');
  if (list.length > DETWIL_SUPERVISION_MAX) DETWIL_workError_('VALIDATION', 'บันทึกการนิเทศได้ไม่เกิน ' + DETWIL_SUPERVISION_MAX + ' ครั้ง');
  if (!list.length && !hasFiles) return null;
  return { isPublic: value.isPublic === true, rounds: list.map(function(item, index) {
    var round = item || {};
    var place = 'ข้อมูลการนิเทศรายการที่ ' + (index + 1) + ': ';
    var text = function(field, label, limit, required) {
      var result = String(round[field] == null ? '' : round[field]).trim();
      if (required && !result) DETWIL_workError_('VALIDATION', place + 'กรุณากรอก' + label);
      if (result.length > limit) DETWIL_workError_('VALIDATION', place + label + 'ยาวเกิน ' + limit + ' ตัวอักษร');
      return result;
    };
    var roundNo = Number(text('roundNo', 'ครั้งที่', 3, true));
    if (!(roundNo >= 1 && roundNo <= 99 && roundNo % 1 === 0)) DETWIL_workError_('VALIDATION', place + 'ครั้งที่ต้องเป็นตัวเลข 1–99');
    var date = text('date', 'วันที่นิเทศ', 10, true);
    var time = /^20\d{2}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + 'T00:00:00Z') : NaN;
    if (isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) DETWIL_workError_('VALIDATION', place + 'วันที่นิเทศไม่ถูกต้อง');
    if (time > Date.now() + 7 * 3600000) DETWIL_workError_('VALIDATION', place + 'วันที่นิเทศต้องไม่เกินวันนี้');
    return {
      roundNo: roundNo, date: date,
      supervisors: text('supervisors', 'ผู้นิเทศ', 300, true), focus: text('focus', 'ประเด็นการนิเทศ', 1000, true),
      strengths: text('strengths', 'จุดเด่น', 1000, false), change: text('change', 'สิ่งที่ปรับปรุง', 1000, false), result: text('result', 'ผลที่เกิดขึ้น', 1000, false)
    };
  }) };
}

// Page outline: the order, heading text and visibility of the four file groups.
// Plan and media stay visible only where they are the evidence a teacher must attach.
function DETWIL_cleanSections_(input, mayHideAll) {
  var list = input == null ? [] : input;
  if (!Array.isArray(list) || list.length > DETWIL_SECTION_KEYS.length) DETWIL_workError_('VALIDATION', 'หัวข้อในหน้าเว็บไม่ถูกต้อง');
  var seen = {};
  var sections = list.map(function(section) {
    if (!section || DETWIL_SECTION_KEYS.indexOf(section.category) < 0 || seen[section.category]) DETWIL_workError_('VALIDATION', 'หัวข้อในหน้าเว็บไม่ถูกต้อง');
    seen[section.category] = true;
    var hidden = section.hidden === true;
    if (hidden && !mayHideAll && ['PLAN', 'MEDIA'].indexOf(section.category) >= 0) DETWIL_workError_('VALIDATION', 'ซ่อนหัวข้อแผนการจัดการเรียนรู้หรือสื่อไม่ได้ เพราะต้องใช้ตรวจและเผยแพร่');
    return { category: section.category, title: DETWIL_workText_(section.title, 120, false), hidden: hidden };
  });
  DETWIL_SECTION_KEYS.forEach(function(key) { if (!seen[key]) sections.push({ category: key, title: '', hidden: false }); });
  return sections;
}

function DETWIL_hiddenSections_(content) {
  var hidden = {};
  (content.sections || []).forEach(function(section) { if (section.hidden === true) hidden[section.category] = true; });
  if (!content.supervision || content.supervision.isPublic !== true) hidden.SUPERVISION = true;
  return hidden;
}

function DETWIL_approvalIndex_(reviews) {
  var index = {};
  reviews.forEach(function(row) {
    if (row.RecordType !== 'WORK') return;
    var key = row.RecordID + ':' + row.VersionID;
    if (row.Action === 'RETURN' || row.Action === 'REJECT') index[key] = row.ToApprovalStatus;
    // A reviewer's approval moves a work on only when enough reviewers approved; an administrator's always does.
    var approved = row.Action === 'APPROVE' || row.Action === 'ADMIN_APPROVE';
    if (approved && row.FromApprovalStatus === 'SCHOOL_PENDING' && row.ToApprovalStatus === 'SCHOOL_APPROVED') index[key] = 'SCHOOL_APPROVED';
    if (approved && row.FromApprovalStatus === 'DISTRICT_PENDING' && row.ToApprovalStatus === 'DISTRICT_APPROVED' && index[key] === 'SCHOOL_APPROVED') index[key] = 'DISTRICT_APPROVED';
  });
  return index;
}

function DETWIL_reviewStatus_(work, versionId) {
  return DETWIL_approvalIndex_(DETWIL_readAll('WORKFLOW_LOG'))[work.WorkID + ':' + versionId] || 'UNREVIEWED';
}

// Imported works of previous years have no owner account and no review: administrators add them in batches.
function DETWIL_isArchive_(work) { return work.ApprovalStatus === 'ARCHIVED' && String(work.OwnerUserID).indexOf('ARCHIVE:') === 0; }

function DETWIL_isPublished_(work, approvals) {
  return !DETWIL_bool(work.IsDeleted) && DETWIL_bool(work.IsPublic) && Boolean(work.PublishedJson) && (DETWIL_isArchive_(work) || approvals[work.WorkID + ':' + work.PublishedVersionID] === 'DISTRICT_APPROVED');
}

// Imported works keep only the published copy.
function DETWIL_workContent_(work) { return JSON.parse(work.ContentJson || work.PublishedJson); }

function DETWIL_publicProjection_(work) {
  if (!DETWIL_bool(work.IsPublic) || !work.PublishedVersionID || !work.PublishedJson) DETWIL_workError_('NOT_FOUND', 'ไม่พบผลงานหรือยังไม่ได้เผยแพร่');
  var archived = DETWIL_isArchive_(work);
  if (!archived && DETWIL_reviewStatus_(work, work.PublishedVersionID) !== 'DISTRICT_APPROVED') DETWIL_workError_('NOT_FOUND', 'ผลงานรุ่นนี้ยังไม่ผ่านการตรวจโรงเรียนและเขต');
  var content = JSON.parse(work.PublishedJson);
  content.attachments = content.attachments.filter(function(item) { return item.isPublic === true; });
  return { id: work.WorkID, content: content, versionId: work.PublishedVersionID, approvalStatus: archived ? 'ARCHIVED' : 'DISTRICT_APPROVED', isPublic: true };
}

function DETWIL_privateProjection_(work) {
  return { id: work.WorkID, content: DETWIL_workContent_(work), versionId: work.CurrentVersionID, versionNo: Number(work.VersionNo), approvalStatus: work.ApprovalStatus, isPublic: DETWIL_bool(work.IsPublic), publishedVersionId: work.PublishedVersionID, ownerId: work.OwnerUserID, updatedAt: work.UpdatedAt };
}

function DETWIL_workLog_(work, user, action, previous, comment) {
  DETWIL_workWrite_('WORKFLOW_LOG', DETWIL_workLogRecord_(work, user, action, previous, comment));
}

function DETWIL_workLogRecord_(work, user, action, previous, comment) {
  return { WorkflowLogID: DETWIL_uuid(), RecordType: 'WORK', RecordID: work.WorkID, VersionID: work.CurrentVersionID, FromApprovalStatus: previous, ToApprovalStatus: work.ApprovalStatus, ToPublishLevel: DETWIL_bool(work.IsPublic) ? 'PUBLIC' : 'PRIVATE', Action: action, Comment: comment || '', ActorUserID: user.UserID, ActorRole: user.PrimaryRole, ActorSchoolID: user.SchoolID, CreatedAt: DETWIL_nowIso() };
}

function DETWIL_saveWork_(payload, user) {
  if (['TEACHER', 'SCHOOL_ADMIN', 'SUPER_ADMIN', 'AREA_ADMIN', 'SUPERVISOR'].indexOf(user.PrimaryRole) < 0) DETWIL_workError_('FORBIDDEN', 'บัญชีนี้ไม่มีสิทธิ์สร้างผลงาน');
  var work = payload.id ? DETWIL_workRow_(payload.id) : null;
  if (work) {
    DETWIL_requireOwner_(user, work);
    if (payload.versionId !== work.CurrentVersionID) DETWIL_workError_('CONFLICT', 'มีการแก้ไขจากหน้าต่างอื่น กรุณาโหลดผลงานใหม่ก่อนบันทึก');
    if (['SCHOOL_PENDING', 'DISTRICT_PENDING'].indexOf(work.ApprovalStatus) >= 0) DETWIL_workError_('INVALID_STATE', 'ผลงานอยู่ระหว่างตรวจ ต้องถอนคำขอก่อนแก้ไข');
  }
  var content = DETWIL_cleanContent_(payload.content, user, work);
  var previous = work ? work.ApprovalStatus : '';
  var now = DETWIL_nowIso();
  work = work || { WorkID: DETWIL_uuid(), OwnerUserID: user.UserID, CreatedAt: now, IsDeleted: 'FALSE', IsPublic: 'FALSE', PublishedVersionID: '', PublishedJson: '', VersionNo: 0 };
  Object.assign(work, { SchoolID: content.schoolId, AuthorName: content.authorName, SchoolName: content.schoolName, Title: content.title, Subject: content.subject, GradeLevel: content.gradeLevel, AcademicYear: content.academicYear, WorkType: content.workType, ContentJson: JSON.stringify(content), VersionNo: Number(work.VersionNo) + 1, CurrentVersionID: DETWIL_uuid(), ApprovalStatus: 'DRAFT', UpdatedAt: now });
  DETWIL_workWrite_('RECORD_VERSIONS', { VersionID: work.CurrentVersionID, RecordType: 'WORK', RecordID: work.WorkID, VersionNo: work.VersionNo, SnapshotJson: work.ContentJson, ChangeReason: 'SAVE', VersionStatus: 'SAVED', CreatedAt: now, CreatedBy: user.UserID });
  DETWIL_workWrite_('WORKS', work, 'WorkID');
  DETWIL_workLog_(work, user, 'SAVE', previous);
  return payload.includeHistory === true ? DETWIL_workDetails_(work, user) : DETWIL_privateProjection_(work);
}

function DETWIL_workflow_(payload, user) {
  var work = DETWIL_workRow_(payload.id);
  if (payload.versionId !== work.CurrentVersionID) DETWIL_workError_('CONFLICT', 'รุ่นผลงานเปลี่ยนแล้ว กรุณาโหลดใหม่');
  var previous = work.ApprovalStatus;
  var action = payload.command;
  var content = DETWIL_workContent_(work);
  var ownerActions = ['PUBLISH', 'UNPUBLISH', 'SUBMIT_SCHOOL', 'SUBMIT_DISTRICT', 'WITHDRAW'];
  if (ownerActions.indexOf(action) >= 0) DETWIL_requireOwner_(user, work);
  if (action === 'PUBLISH' || action === 'SUBMIT_SCHOOL') {
    if (!DETWIL_requireEvidence_(content, function() { return true; })) DETWIL_workError_('VALIDATION', content.siteMode === 'own' ? (DETWIL_anyFile_(content) ? 'กรุณาใส่ลิงก์เว็บไซต์แล้วบันทึกก่อน' : 'กรุณาใส่ลิงก์เว็บไซต์ และติ๊กยืนยันว่าเว็บมีแผนการสอนและสื่อครบ แล้วบันทึกก่อน') : DETWIL_anyFile_(content) ? 'กรุณาแนบไฟล์หรือลิงก์อย่างน้อย 1 รายการ' : 'กรุณาแนบแผนการสอนและสื่อที่ใช้สอนอย่างน้อยประเภทละ 1 รายการ');
  }
  if (action === 'SUBMIT_SCHOOL') {
    if (DETWIL_WORK_TYPES.indexOf(content.workType) < 0) DETWIL_workError_('VALIDATION', 'กรุณาเลือกประเภทผลงานและบันทึกก่อนส่งตรวจ');
    if (!content.semester) DETWIL_workError_('VALIDATION', 'กรุณาเลือกภาคเรียนและบันทึกก่อนส่งตรวจ');
    if (!content.subjectGroup && !DETWIL_isDistrictOffice_(content.schoolName)) DETWIL_workError_('VALIDATION', 'กรุณาเลือกกลุ่มสาระการเรียนรู้และบันทึกก่อนส่งตรวจ');
  }
  if (action === 'PUBLISH') {
    if (previous !== 'DISTRICT_APPROVED' || DETWIL_reviewStatus_(work, work.CurrentVersionID) !== 'DISTRICT_APPROVED') DETWIL_workError_('INVALID_STATE', 'ต้องผ่านการตรวจรับรองจากโรงเรียนและเขตในรุ่นนี้ก่อนเผยแพร่');
    var publicContent = JSON.parse(work.ContentJson);
    var hidden = DETWIL_hiddenSections_(publicContent);
    if (!DETWIL_requireEvidence_(content, function(a) { return a.isPublic && !hidden[a.category]; })) DETWIL_workError_('VALIDATION', DETWIL_anyFile_(content) ? 'กรุณาอนุญาตเผยแพร่ไฟล์หรือลิงก์อย่างน้อย 1 รายการ' : 'กรุณาอนุญาตเผยแพร่แผนการสอนและสื่ออย่างน้อยประเภทละ 1 รายการ');
    publicContent.attachments = publicContent.attachments.filter(function(a) { return a.isPublic && !hidden[a.category]; });
    if (hidden.SUPERVISION) delete publicContent.supervision;
    publicContent = DETWIL_shareForPublication_(work, publicContent);
    work.IsPublic = 'TRUE'; work.PublishedVersionID = work.CurrentVersionID; work.PublishedJson = JSON.stringify(publicContent);
  } else if (action === 'UNPUBLISH') {
    DETWIL_revokePublication_(work.PublishedJson, null);
    work.IsPublic = 'FALSE';
  } else if (action === 'SUBMIT_SCHOOL' && ['DRAFT', 'RETURNED', 'REJECTED'].indexOf(previous) >= 0) { work.ApprovalStatus = 'SCHOOL_PENDING';
  } else if (action === 'SUBMIT_DISTRICT' && previous === 'SCHOOL_APPROVED') { work.ApprovalStatus = 'DISTRICT_PENDING';
  } else if (action === 'WITHDRAW' && ['SCHOOL_PENDING', 'DISTRICT_PENDING'].indexOf(previous) >= 0) { work.ApprovalStatus = previous === 'DISTRICT_PENDING' ? 'SCHOOL_APPROVED' : 'DRAFT';
  } else if (['APPROVE', 'RETURN', 'REJECT'].indexOf(action) >= 0) {
    var level = previous === 'SCHOOL_PENDING' ? 'SCHOOL' : previous === 'DISTRICT_PENDING' ? 'DISTRICT' : '';
    var allowed = level === 'SCHOOL' ? (user.PrimaryRole === 'SCHOOL_ADMIN' && user.SchoolID && user.SchoolID === work.SchoolID) : DETWIL_areaRole_(user);
    if (!level || !allowed || user.UserID === work.OwnerUserID) DETWIL_workError_('FORBIDDEN', 'ไม่มีสิทธิ์ตรวจผลงานนี้ หรือไม่สามารถตรวจผลงานตนเองได้');
    var comment = DETWIL_workText_(payload.comment, 2000, action !== 'APPROVE');
    if (action === 'APPROVE') {
      // The work waits at this level until as many reviewers as the administrators set have approved it.
      var progress = DETWIL_reviewProgress_(work, DETWIL_reviewState_(), user);
      if (progress.mine) DETWIL_workError_('INVALID_STATE', 'คุณรับรองผลงานนี้แล้ว รอผู้ตรวจคนอื่น');
      work.ApprovalStatus = progress.approved + 1 >= progress.required ? level + '_APPROVED' : previous;
    } else work.ApprovalStatus = action === 'RETURN' ? 'RETURNED' : 'REJECTED';
    DETWIL_workWrite_('REVIEWS', { ReviewID: DETWIL_uuid(), RecordType: 'WORK', RecordID: work.WorkID, VersionID: work.CurrentVersionID, ReviewLevel: level, ReviewerUserID: user.UserID, ReviewerRole: user.PrimaryRole, Decision: action, Comment: comment, ResolvedAt: DETWIL_nowIso(), CreatedAt: DETWIL_nowIso(), CreatedBy: user.UserID });
  } else { DETWIL_workError_('INVALID_STATE', 'ไม่สามารถเปลี่ยนสถานะด้วยคำสั่งนี้ได้'); }
  work.UpdatedAt = DETWIL_nowIso();
  DETWIL_workWrite_('WORKS', work, 'WorkID');
  DETWIL_workLog_(work, user, action, previous, payload.comment);
  return payload.includeHistory === true ? DETWIL_workDetails_(work, user) : DETWIL_privateProjection_(work);
}

function DETWIL_attachFile_(payload, user) {
  var work = DETWIL_workRow_(payload.id);
  DETWIL_requireOwner_(user, work);
  if (payload.versionId !== work.CurrentVersionID) DETWIL_workError_('CONFLICT', 'รุ่นผลงานเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนอัปโหลด');
  var content = DETWIL_cleanContent_(payload.content, user, work);
  if (content.attachments.length >= 20 || DETWIL_ATTACHMENT_KEYS.indexOf(payload.category) < 0) DETWIL_workError_('VALIDATION', 'ประเภทหรือจำนวนหลักฐานไม่ถูกต้อง');
  var title = DETWIL_workText_(payload.title, 200, true);
  var note = DETWIL_workText_(payload.note, 500, false);
  var uploaded = DETWIL_uploadFile_(payload, user);
  content.attachments.push({ id: DETWIL_uuid(), category: payload.category, title: title, note: note, fileId: uploaded.fileId, url: '', isPublic: payload.isPublic === true });
  return DETWIL_saveWork_({ id: work.WorkID, versionId: work.CurrentVersionID, content: content, includeHistory: true }, user);
}

// Single-request path for files up to one chunk; larger files use uploadStart/uploadChunk.
function DETWIL_uploadFile_(payload, user) {
  var work = DETWIL_workRow_(payload.id);
  DETWIL_requireOwner_(user, work);
  if (['SCHOOL_PENDING', 'DISTRICT_PENDING'].indexOf(work.ApprovalStatus) >= 0) DETWIL_workError_('INVALID_STATE', 'กรุณาถอนคำขอก่อนเพิ่มไฟล์');
  var name = DETWIL_workText_(payload.name, 180, true).replace(/[\\/\r\n]/g, '_');
  var mime = DETWIL_fileMime_(name);
  if (typeof payload.base64 !== 'string' || payload.base64.length > 2800000) DETWIL_workError_('VALIDATION', 'ขนาดไฟล์ต้องไม่เกิน 2 MB ต่อคำขอ');
  var bytes = Utilities.base64Decode(payload.base64);
  if (!bytes.length || bytes.length > DETWIL_FILE_CHUNK_BYTES) DETWIL_workError_('VALIDATION', 'ขนาดไฟล์ต้องไม่เกิน 2 MB ต่อคำขอ');
  var folder = DETWIL_attachmentFolder_();
  var file = folder.createFile(Utilities.newBlob(bytes, mime, DETWIL_uuid() + '-' + name));
  file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
  var id = DETWIL_fileRecord_('WORK', work.WorkID, user, { driveId: file.getId(), folderId: folder.getId(), name: name, storedName: file.getName(), mime: mime, size: bytes.length });
  return { fileId: id, name: name };
}

function DETWIL_downloadFile_(payload, token) {
  var work = DETWIL_workRow_(payload.id);
  var content;
  if (payload.preview === true) {
    var user = DETWIL_sessionUser_(token, false);
    if (!DETWIL_canReadWork_(user, work)) DETWIL_workError_('FORBIDDEN', 'ไม่มีสิทธิ์อ่านไฟล์นี้');
    content = DETWIL_workContent_(work);
  } else { content = DETWIL_publicProjection_(work).content; }
  if (!payload.fileId || !content.attachments.some(function(a) { return a.fileId === payload.fileId; })) DETWIL_workError_('NOT_FOUND', 'ไม่พบไฟล์ในรุ่นผลงานนี้');
  var record = DETWIL_workFileRecord_(work, payload.fileId);
  if (payload.variant === 'pdf') {
    // PDF previews of private drafts exist only for signed-in owners and reviewers.
    record = payload.preview === true ? DETWIL_previewRecord_(record.FileRecordID) : null;
    if (!record) DETWIL_workError_('NOT_FOUND', 'ยังไม่มีตัวอย่าง PDF ของไฟล์นี้');
  }
  return DETWIL_readFileRange_(record, payload.offset);
}

function DETWIL_workApi_(action, payload, token) {
  var lock;
  try {
    payload = payload || {};
    if (action === 'publicWorks') {
      var approvals = DETWIL_approvalIndex_(DETWIL_readAll('WORKFLOW_LOG'));
      var works = DETWIL_readAll('WORKS').filter(function(w) { return DETWIL_isPublished_(w, approvals) && (!payload.school || payload.school === 'all' || w.SchoolID === payload.school); });
      var summaries = works.map(function(w) { var c = JSON.parse(w.PublishedJson); return { id: w.WorkID, title: c.title, authorName: c.authorName, schoolId: w.SchoolID, schoolName: c.schoolName, subjectGroup: c.subjectGroup || '', subject: c.subject, gradeLevel: c.gradeLevel, semester: c.semester || '', academicYear: c.academicYear, workType: c.workType, approvalStatus: DETWIL_isArchive_(w) ? 'ARCHIVED' : 'DISTRICT_APPROVED' }; });
      var years = DETWIL_yearList_(summaries.map(function(w) { return w.academicYear; }));
      var query = String(payload.search || '').toLowerCase().slice(0, 200);
      // One test per filter, so the count of learning areas, grades or semesters can leave its own filter out.
      // A semester filter of 'all' asks for works that span the whole year; an empty one asks for every semester.
      var filters = {
        year: function(w) { return !payload.year || payload.year === 'all' || w.academicYear === payload.year; },
        type: function(w) { return !payload.type || payload.type === 'all' || w.workType === payload.type; },
        group: function(w) { return !payload.group || payload.group === 'all' || w.subjectGroup === payload.group; },
        grade: function(w) { return !payload.grade || payload.grade === 'all' || w.gradeLevel === payload.grade; },
        semester: function(w) { return !payload.semester || w.semester === String(payload.semester); },
        search: function(w) { return !query || [w.title, w.authorName, w.schoolName].join(' ').toLowerCase().indexOf(query) >= 0; }
      };
      var passing = function(skip) { return summaries.filter(function(w) { return Object.keys(filters).every(function(name) { return name === skip || filters[name](w); }); }); };
      var tally = function(list, field) { var n = {}; list.forEach(function(w) { if (w[field]) n[w[field]] = (n[w[field]] || 0) + 1; }); return n; };
      var groups = tally(passing('group'), 'subjectGroup'), grades = tally(passing('grade'), 'gradeLevel'), semesters = tally(passing('semester'), 'semester');
      summaries = passing('');
      var page = Math.max(1, Math.min(10000, Math.floor(Number(payload.page) || 1)));
      var size = Math.max(1, Math.min(100, Math.floor(Number(payload.size) || 20)));
      var counts = {}; summaries.forEach(function(w) { counts[w.workType] = (counts[w.workType] || 0) + 1; });
      summaries.reverse();
      return DETWIL_jsonSuccess({ items: summaries.slice((page - 1) * size, page * size), total: summaries.length, page: page, size: size, counts: counts, groups: groups, grades: grades, semesters: semesters, years: years, schoolApproved: summaries.filter(function(s) { return s.approvalStatus === 'SCHOOL_APPROVED' || s.approvalStatus === 'DISTRICT_APPROVED'; }).length, districtApproved: summaries.filter(function(s) { return s.approvalStatus === 'DISTRICT_APPROVED'; }).length });
    }
    if (action === 'publicSchools') return DETWIL_jsonSuccess(DETWIL_publicSchools_(payload));
    if (action === 'publicWork') return DETWIL_jsonSuccess(DETWIL_publicProjection_(DETWIL_workRow_(payload.id)));
    if (action === 'downloadFile') return DETWIL_jsonSuccess(DETWIL_downloadFile_(payload, token));
    if (action === 'googleLogin') {
      lock = LockService.getScriptLock(); lock.waitLock(30000);
      if (typeof DETWIL_refreshReads_ === 'function') DETWIL_refreshReads_();
      return DETWIL_jsonSuccess(DETWIL_googleLogin_(payload));
    }
    if (['createUser', 'saveSchool', 'saveWork', 'workflow', 'uploadFile', 'attachFile', 'archiveDelete', 'participationSave', 'reviewSettings', 'reviewApprove'].indexOf(action) >= 0 || (action === 'archiveImport' && payload.check !== true)) {
      lock = LockService.getScriptLock(); lock.waitLock(30000);
      if (typeof DETWIL_refreshReads_ === 'function') DETWIL_refreshReads_();
    }
    var limited = ['session', 'workspace', 'logout'].indexOf(action) >= 0;
    var user = DETWIL_sessionUser_(token, limited, limited);
    if (action === 'session') return DETWIL_jsonSuccess(DETWIL_identity_(user));
    if (action === 'workspace') return DETWIL_jsonSuccess(DETWIL_workspace_(user, payload));
    if (action === 'logout') {
      var session = DETWIL_findFirstByField('AUTH_SESSIONS', 'TokenHash', DETWIL_workHash_(token));
      DETWIL_updateRecordById('AUTH_SESSIONS', 'SessionID', session.SessionID, { IsDeleted: 'TRUE' });
      return DETWIL_jsonSuccess({ loggedOut: true });
    }
    if (action === 'myWorks') {
      return DETWIL_jsonSuccess(DETWIL_myWorks_(user, payload));
    }
    if (action === 'getWork') {
      var work = DETWIL_workRow_(payload.id);
      if (!DETWIL_canReadWork_(user, work)) DETWIL_workError_('FORBIDDEN', 'ไม่มีสิทธิ์อ่านผลงานนี้');
      return DETWIL_jsonSuccess(DETWIL_workDetails_(work, user));
    }
    if (action === 'adminData') {
      if (user.PrimaryRole !== 'SUPER_ADMIN') DETWIL_workError_('FORBIDDEN', 'เฉพาะผู้ดูแลระบบ');
      var schools = DETWIL_readAll('SCHOOLS').filter(function(s) { return !DETWIL_bool(s.IsDeleted); });
      var grants = DETWIL_readAll('USER_ROLES');
      var linked = {};
      DETWIL_readAll('AUTH_CREDENTIALS').forEach(function(c) { if (!DETWIL_bool(c.IsDeleted) && DETWIL_googleLinked_(c)) linked[c.UserID] = true; });
      return DETWIL_jsonSuccess({ schools: schools.map(function(s) { return { id: s.SchoolID, name: s.SchoolName, code: s.SchoolCode }; }), users: DETWIL_readAll('USERS').filter(function(u) { return !DETWIL_bool(u.IsDeleted); }).map(function(u) { return DETWIL_memberIdentity_(u, DETWIL_memberRoles_(u.UserID, grants, schools), Boolean(linked[u.UserID])); }) });
    }
    if (action === 'createUser') {
      if (user.PrimaryRole !== 'SUPER_ADMIN') DETWIL_workError_('FORBIDDEN', 'เฉพาะผู้ดูแลระบบ');
      var email = DETWIL_normalizeEmail(payload.email);
      if (!DETWIL_validateEmail(email) || DETWIL_findFirstByField('USERS', 'Email', email)) DETWIL_workError_('VALIDATION', 'อีเมลไม่ถูกต้องหรือมีบัญชีนี้แล้ว');
      if (['TEACHER', 'SCHOOL_ADMIN', 'AREA_ADMIN', 'SUPERVISOR'].indexOf(payload.role) < 0) DETWIL_workError_('VALIDATION', 'บทบาทไม่ถูกต้อง');
      if (['TEACHER', 'SCHOOL_ADMIN'].indexOf(payload.role) >= 0 && !DETWIL_findFirstByField('SCHOOLS', 'SchoolID', payload.schoolId)) DETWIL_workError_('VALIDATION', 'กรุณาระบุโรงเรียน');
      var schoolScoped = ['TEACHER', 'SCHOOL_ADMIN'].indexOf(payload.role) >= 0;
      var newUser = { UserID: DETWIL_uuid(), Email: email, DisplayName: DETWIL_workText_(payload.displayName, 150, true), PrimaryRole: payload.role, SchoolID: schoolScoped ? String(payload.schoolId || '') : '', CanLogin: 'TRUE', PasswordLoginEnabled: 'FALSE', AuthMode: 'GOOGLE', AccountStatus: 'ACTIVE', CreatedAt: DETWIL_nowIso(), CreatedBy: user.UserID, IsDeleted: 'FALSE' };
      // No credential yet: the first verified Google sign-in with this email links the account.
      DETWIL_workWrite_('USERS', newUser);
      DETWIL_workWrite_('USER_ROLES', { UserRoleID: DETWIL_uuid(), UserID: newUser.UserID, RoleCode: newUser.PrimaryRole, ScopeType: newUser.SchoolID ? 'SCHOOL' : 'GLOBAL', ScopeID: newUser.SchoolID || 'DETWIL', Status: 'ACTIVE', CreatedAt: DETWIL_nowIso(), CreatedBy: user.UserID, IsDeleted: 'FALSE' });
      return DETWIL_jsonSuccess(DETWIL_identity_(newUser));
    }
    if (action === 'saveSchool') {
      if (user.PrimaryRole !== 'SUPER_ADMIN') DETWIL_workError_('FORBIDDEN', 'เฉพาะผู้ดูแลระบบ');
      var code = DETWIL_workText_(payload.code, 30, true);
      if (DETWIL_findFirstByField('SCHOOLS', 'SchoolCode', code)) DETWIL_workError_('VALIDATION', 'รหัสโรงเรียนนี้มีแล้ว');
      var school = { SchoolID: DETWIL_uuid(), SchoolCode: code, SchoolName: DETWIL_workText_(payload.name, 200, true), Status: 'ACTIVE', CreatedAt: DETWIL_nowIso(), CreatedBy: user.UserID, IsDeleted: 'FALSE' };
      DETWIL_workWrite_('SCHOOLS', school);
      return DETWIL_jsonSuccess({ id: school.SchoolID, name: school.SchoolName });
    }
    if (action === 'archiveData') return DETWIL_jsonSuccess(DETWIL_archiveData_(user));
    if (action === 'archiveImport') return DETWIL_jsonSuccess(DETWIL_archiveImport_(payload, user));
    if (action === 'archiveDelete') return DETWIL_jsonSuccess(DETWIL_archiveDelete_(payload, user));
    if (action === 'participationData') return DETWIL_jsonSuccess(DETWIL_participationData_(user));
    if (action === 'participationSave') return DETWIL_jsonSuccess(DETWIL_participationSave_(payload, user));
    if (action === 'reviewData') return DETWIL_jsonSuccess(DETWIL_reviewData_(user));
    if (action === 'reviewSettings') return DETWIL_jsonSuccess(DETWIL_reviewSettings_(payload, user));
    if (action === 'reviewApprove') return DETWIL_jsonSuccess(DETWIL_reviewApprove_(payload, user));
    if (action === 'saveWork') return DETWIL_jsonSuccess(DETWIL_saveWork_(payload, user));
    if (action === 'workflow') return DETWIL_jsonSuccess(DETWIL_workflow_(payload, user));
    if (action === 'uploadFile') return DETWIL_jsonSuccess(DETWIL_uploadFile_(payload, user));
    if (action === 'attachFile') return DETWIL_jsonSuccess(DETWIL_attachFile_(payload, user));
    // These take the write lock themselves, only around their short sheet writes.
    if (action === 'uploadStart') return DETWIL_jsonSuccess(DETWIL_uploadStart_(payload, user));
    if (action === 'uploadChunk') return DETWIL_jsonSuccess(DETWIL_uploadChunk_(payload, user, token));
    if (action === 'filePreview') return DETWIL_jsonSuccess(DETWIL_filePreview_(payload, user, token));
    DETWIL_workError_('UNKNOWN_ACTION', 'ไม่พบคำสั่ง');
  } catch (err) {
    return DETWIL_jsonError(err.code || 'WORK_SYSTEM_NOT_READY', err.code ? err.message : 'ระบบผลงานยังไม่พร้อม กรุณาให้ผู้ดูแลรัน DETWIL_prepareWorkSystem ใน Apps Script');
  } finally { if (lock) lock.releaseLock(); }
}
