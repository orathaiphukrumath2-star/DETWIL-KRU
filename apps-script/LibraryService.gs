// The digital library of each school, and works of previous years imported from a spreadsheet.
var DETWIL_ARCHIVE_ROLES = ['SUPER_ADMIN', 'AREA_ADMIN'];
var DETWIL_ARCHIVE_MAX_ROWS = 500;
var DETWIL_ARCHIVE_COLORS = { media: 'teal', classroom: 'blue', research: 'violet', bestpractice: 'amber' };

// Newest academic year first.
function DETWIL_yearList_(values) {
  var seen = {};
  values.forEach(function(value) { if (/^25\d{2}$/.test(String(value))) seen[String(value)] = true; });
  return Object.keys(seen).sort().reverse();
}

// The Thai academic year starts in May, so January to April still belong to the year before.
function DETWIL_academicYear_() {
  var bangkok = new Date(Date.now() + 7 * 3600000);
  return bangkok.getUTCFullYear() + 543 - (bangkok.getUTCMonth() < 4 ? 1 : 0);
}

function DETWIL_nameKey_(value) { return String(value == null ? '' : value).replace(/\s+/g, '').toLowerCase(); }

// The same teacher may be written with or without a title. A letter must follow the title, so that
// a first name that only starts like one stays whole.
function DETWIL_teacherKey_(value) { return DETWIL_nameKey_(value).replace(/^(?:นางสาว|น\.ส\.|นาย|นาง|ว่าที่(?:ร้อยตรี|ร้อยโท|ร้อยเอก|ร\.ต\.|ร\.ท\.|ร\.อ\.)(?:หญิง)?|ดร\.|ครู)(?=[ก-ฮเ-ไa-z])/, ''); }

// The works that were sent to a school for review.
function DETWIL_sentWorks_(logs) {
  var sent = {};
  logs.forEach(function(log) {
    if (log.RecordType !== 'WORK') return;
    if (log.Action === 'SUBMIT_SCHOOL') sent[log.RecordID] = true;
    // Taken back before the school looked at it: the same as never sent.
    if (log.Action === 'WITHDRAW' && log.ToApprovalStatus === 'DRAFT') sent[log.RecordID] = false;
  });
  return sent;
}

// Anyone may open this page, so a work that is not published yet counts only as a number:
// its title and its teacher's name are never part of the answer.
function DETWIL_publicSchools_(payload) {
  var logs = DETWIL_readAll('WORKFLOW_LOG');
  var approvals = DETWIL_approvalIndex_(logs);
  var sent = DETWIL_sentWorks_(logs);
  var year = /^25\d{2}$/.test(String(payload.year)) ? String(payload.year) : '';
  var schools = DETWIL_readAll('SCHOOLS').filter(function(s) { return s.Status === 'ACTIVE' && !DETWIL_bool(s.IsDeleted) && (!payload.school || s.SchoolID === payload.school); });
  if (payload.school && !schools.length) DETWIL_workError_('NOT_FOUND', 'ไม่พบโรงเรียนนี้');
  var byId = {};
  schools.forEach(function(s) { byId[s.SchoolID] = { item: { id: s.SchoolID, name: s.SchoolName, submitted: 0, published: 0, archived: 0, teachers: 0, counts: {} }, names: {}, published: {} }; });
  var years = [];
  var allNames = {};
  DETWIL_readAll('WORKS').forEach(function(work) {
    var school = byId[work.SchoolID];
    if (!school || DETWIL_bool(work.IsDeleted)) return;
    var published = DETWIL_isPublished_(work, approvals);
    if (!published && !sent[work.WorkID]) return;
    years.push(work.AcademicYear);
    if (year && String(work.AcademicYear) !== year) return;
    var name = String(work.AuthorName || '').trim();
    var teacherKey = DETWIL_teacherKey_(name);
    school.item.submitted += 1;
    school.names[teacherKey] = true;
    allNames[work.SchoolID + ':' + teacherKey] = true;
    if (!published) return;
    school.item.published += 1;
    if (DETWIL_isArchive_(work)) school.item.archived += 1;
    school.item.counts[work.WorkType] = (school.item.counts[work.WorkType] || 0) + 1;
    // The page finds a teacher's works by the name as written, so this list keeps each spelling.
    var key = DETWIL_nameKey_(name);
    var teacher = school.published[key] = school.published[key] || { name: name, published: 0 };
    teacher.published += 1;
  });
  var result = { years: DETWIL_yearList_(years), teachers: Object.keys(allNames).length, schools: schools.map(function(s) { var entry = byId[s.SchoolID]; entry.item.teachers = Object.keys(entry.names).length; return entry.item; }) };
  if (payload.school) {
    var list = byId[payload.school].published;
    result.teacherWorks = Object.keys(list).map(function(key) { return list[key]; }).sort(function(a, b) { return b.published - a.published || a.name.localeCompare(b.name, 'th'); });
  }
  return result;
}

function DETWIL_requireArchiveAdmin_(user) {
  if (DETWIL_ARCHIVE_ROLES.indexOf(user.PrimaryRole) < 0) DETWIL_workError_('FORBIDDEN', 'เฉพาะผู้ดูแลระบบและผู้ดูแลระดับเขต');
}

function DETWIL_archiveData_(user) {
  DETWIL_requireArchiveAdmin_(user);
  var names = {};
  DETWIL_readAll('USERS').forEach(function(u) { names[u.UserID] = u.DisplayName; });
  var batches = DETWIL_readAll('IMPORT_LOG').filter(function(row) { return row.ImportType === 'PREVIOUS_WORKS' && row.Status === 'DONE'; }).map(function(row) {
    return { id: row.ImportID, fileName: row.ErrorSummary, count: Number(row.SuccessRows) || 0, createdAt: String(row.CreatedAt), createdBy: names[row.RequestedBy] || '' };
  }).reverse();
  return {
    lastYear: DETWIL_academicYear_() - 1,
    maxRows: DETWIL_ARCHIVE_MAX_ROWS,
    schools: DETWIL_readAll('SCHOOLS').filter(function(s) { return s.Status === 'ACTIVE' && !DETWIL_bool(s.IsDeleted); }).map(function(s) { return { id: s.SchoolID, name: s.SchoolName }; }),
    batches: batches
  };
}

function DETWIL_archiveText_(row, field, label, limit, required) {
  var text = String(row[field] == null ? '' : row[field]).trim();
  if (required && !text) DETWIL_workError_('VALIDATION', 'ไม่ได้กรอก' + label);
  if (text.length > limit) DETWIL_workError_('VALIDATION', label + 'ยาวเกิน ' + limit + ' ตัวอักษร');
  return text;
}

function DETWIL_schoolKey_(name) { return DETWIL_nameKey_(name).replace(/^โรงเรียน/, ''); }

// Turns one spreadsheet row into the content of a published work, or throws the reason it cannot be used.
function DETWIL_archiveContent_(row, schools, lastYear) {
  var year = DETWIL_archiveText_(row, 'year', 'ปีการศึกษา', 10, true);
  if (!/^25\d{2}$/.test(year)) DETWIL_workError_('VALIDATION', 'ปีการศึกษาต้องเป็น พ.ศ. 4 หลัก เช่น ' + lastYear);
  if (Number(year) > lastYear) DETWIL_workError_('VALIDATION', 'นำเข้าได้ถึงปีการศึกษา ' + lastYear + ' ผลงานปีปัจจุบันให้ครูส่งในระบบเพื่อตรวจรับรอง');
  var semester = DETWIL_archiveText_(row, 'semester', 'ภาคเรียน', 40, false);
  if (semester && DETWIL_SEMESTERS.indexOf(semester) < 0) DETWIL_workError_('VALIDATION', 'ภาคเรียนต้องเป็น 1, 2 หรือ ทั้งปีการศึกษา');
  var schoolName = DETWIL_archiveText_(row, 'school', 'โรงเรียน', 200, true);
  var school = schools[DETWIL_schoolKey_(schoolName)];
  if (!school) DETWIL_workError_('VALIDATION', 'ไม่พบโรงเรียน “' + schoolName + '” ในระบบ');
  var teacher = DETWIL_archiveText_(row, 'teacher', 'ชื่อครู', 150, true);
  var title = DETWIL_archiveText_(row, 'title', 'ชื่อผลงาน', 200, true);
  var type = DETWIL_archiveText_(row, 'type', 'ประเภทผลงาน', 100, true);
  if (DETWIL_WORK_TYPES.indexOf(type) < 0) DETWIL_workError_('VALIDATION', 'ไม่รู้จักประเภทผลงาน “' + type + '”');
  var group = DETWIL_archiveText_(row, 'group', 'กลุ่มสาระ', 100, false);
  if (group && DETWIL_SUBJECT_GROUPS.indexOf(group) < 0) DETWIL_workError_('VALIDATION', 'ไม่รู้จักกลุ่มสาระ “' + group + '”');
  var link = DETWIL_archiveText_(row, 'link', 'ลิงก์ผลงาน', 2000, false);
  // Old records may name several classes, such as ม.1-3, so other text is kept as it is.
  var grade = DETWIL_archiveText_(row, 'grade', 'ระดับชั้น', 100, false);
  return {
    title: title, semester: semester, subjectGroup: group, subject: DETWIL_archiveText_(row, 'subject', 'รายวิชา', 100, false), gradeLevel: DETWIL_gradeName_(grade) || grade, academicYear: year, workType: type,
    description: DETWIL_archiveText_(row, 'description', 'คำอธิบาย', 1000, false), objectives: '', results: '', authorName: teacher, schoolId: school.SchoolID, schoolName: school.SchoolName,
    themeCode: 'bright', colorCode: DETWIL_ARCHIVE_COLORS[type], siteMode: 'system', siteUrl: '', siteParts: [],
    sections: [{ category: 'MEDIA', title: 'ผลงาน', hidden: false }],
    attachments: link ? [{ id: DETWIL_uuid(), category: 'MEDIA', title: title, note: '', isPublic: true, url: DETWIL_httpsLink_(link), fileId: '' }] : []
  };
}

function DETWIL_archiveKey_(schoolId, teacher, title, year) { return [schoolId, DETWIL_nameKey_(teacher), DETWIL_nameKey_(title), year].join('|'); }

// With check: true nothing is written; the answer tells the administrator what each row would do.
function DETWIL_archiveImport_(payload, user) {
  DETWIL_requireArchiveAdmin_(user);
  var rows = payload.rows;
  if (!Array.isArray(rows) || !rows.length || rows.length > DETWIL_ARCHIVE_MAX_ROWS) DETWIL_workError_('VALIDATION', 'นำเข้าได้ครั้งละ 1–' + DETWIL_ARCHIVE_MAX_ROWS + ' แถว');
  var fileName = DETWIL_workText_(payload.fileName, 180, false);
  var lastYear = DETWIL_academicYear_() - 1;
  var schools = {};
  DETWIL_readAll('SCHOOLS').forEach(function(s) {
    if (s.Status !== 'ACTIVE' || DETWIL_bool(s.IsDeleted)) return;
    schools[DETWIL_schoolKey_(s.SchoolName)] = s;
  });
  var known = {};
  DETWIL_readAll('WORKS').forEach(function(w) { if (!DETWIL_bool(w.IsDeleted)) known[DETWIL_archiveKey_(w.SchoolID, w.AuthorName, w.Title, w.AcademicYear)] = true; });
  var ready = [];
  var results = rows.map(function(row) {
    try {
      var content = DETWIL_archiveContent_(row || {}, schools, lastYear);
      var key = DETWIL_archiveKey_(content.schoolId, content.authorName, content.title, content.academicYear);
      if (known[key]) return { status: 'duplicate', message: 'มีผลงานนี้ในระบบหรือในไฟล์แล้ว จะข้ามแถวนี้' };
      known[key] = true;
      ready.push(content);
      return { status: 'ready', message: '' };
    } catch (error) {
      if (!error.code) throw error;
      return { status: 'error', message: error.message };
    }
  });
  var summary = { rows: results, ready: ready.length, duplicates: results.filter(function(r) { return r.status === 'duplicate'; }).length, errors: results.filter(function(r) { return r.status === 'error'; }).length };
  if (payload.check === true) return summary;
  if (!ready.length) DETWIL_workError_('VALIDATION', 'ไม่มีแถวที่นำเข้าได้');
  var now = DETWIL_nowIso();
  var batchId = DETWIL_uuid();
  var sheet = DETWIL_getSheet('WORKS');
  var headers = DETWIL_getHeaders('WORKS');
  var first = sheet.getLastRow() + 1;
  DETWIL_growSheet_(sheet, first + ready.length - 1);
  sheet.getRange(first, 1, ready.length, headers.length).setValues(ready.map(function(c) {
    var versionId = DETWIL_uuid();
    return DETWIL_sheetRow_(headers, { WorkID: DETWIL_uuid(), OwnerUserID: 'ARCHIVE:' + batchId, SchoolID: c.schoolId, AuthorName: c.authorName, SchoolName: c.schoolName, Title: c.title, Subject: c.subject, GradeLevel: c.gradeLevel, AcademicYear: c.academicYear, WorkType: c.workType, ContentJson: '', CurrentVersionID: versionId, VersionNo: 1, ApprovalStatus: 'ARCHIVED', IsPublic: 'TRUE', PublishedVersionID: versionId, PublishedJson: JSON.stringify(c), CreatedAt: now, UpdatedAt: now, IsDeleted: 'FALSE' });
  }));
  DETWIL_invalidateTable_('WORKS');
  // IMPORT_LOG has no column for the file name, so it is kept in ErrorSummary.
  DETWIL_workWrite_('IMPORT_LOG', { ImportID: batchId, ImportType: 'PREVIOUS_WORKS', FileRecordID: '', RequestedBy: user.UserID, TotalRows: rows.length, SuccessRows: ready.length, FailedRows: rows.length - ready.length, ErrorSummary: fileName, Status: 'DONE', CreatedAt: now, CompletedAt: DETWIL_nowIso() });
  summary.imported = ready.length;
  return summary;
}

// Removes every work of one import. The rows stay in the sheet, marked as deleted.
function DETWIL_archiveDelete_(payload, user) {
  DETWIL_requireArchiveAdmin_(user);
  var batch = DETWIL_findFirstByField('IMPORT_LOG', 'ImportID', String(payload.id || ''));
  if (!batch || batch.ImportType !== 'PREVIOUS_WORKS' || batch.Status !== 'DONE') DETWIL_workError_('NOT_FOUND', 'ไม่พบชุดที่นำเข้านี้');
  var owner = 'ARCHIVE:' + batch.ImportID;
  var sheet = DETWIL_getSheet('WORKS');
  var headers = DETWIL_getHeaders('WORKS');
  var rows = DETWIL_readAll('WORKS');
  var now = DETWIL_nowIso();
  var removed = 0;
  // Imported rows sit next to each other, so each run of rows is written in one go.
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].OwnerUserID) !== owner) continue;
    var start = i;
    while (i + 1 < rows.length && String(rows[i + 1].OwnerUserID) === owner) i++;
    var count = i - start + 1;
    var patch = { IsPublic: 'FALSE', UpdatedAt: now, IsDeleted: 'TRUE' };
    Object.keys(patch).forEach(function(field) {
      var values = [];
      while (values.length < count) values.push([patch[field]]);
      sheet.getRange(start + 2, headers.indexOf(field) + 1, count, 1).setValues(values);
    });
    removed += count;
  }
  DETWIL_invalidateTable_('WORKS');
  batch.Status = 'DELETED';
  batch.CompletedAt = now;
  DETWIL_workWrite_('IMPORT_LOG', batch, 'ImportID');
  return { removed: removed };
}
