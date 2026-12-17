// Participation of each school: the teachers who sent at least one work, against the number of
// teachers the district counts twice a year, on 10 June (round 1) and 10 November (round 2).
// Each count is a row of DAILY_STATS. A correction adds a row, and the last row of a school is used.
var DETWIL_TEACHER_COUNT_MAX = 500;
var DETWIL_TEACHER_COUNT_YEARS = 10;

function DETWIL_teacherRoundKey_(year, round) { return year + '-' + round; }

// The newest round whose date has arrived in Thailand. January to 9 June belongs to the November round.
function DETWIL_latestTeacherRound_() {
  var now = new Date(Date.now() + 7 * 3600000);
  var year = now.getUTCFullYear() + 543;
  var day = (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
  if (day >= 1110) return { year: year, round: 2 };
  return day >= 610 ? { year: year, round: 1 } : { year: year - 1, round: 2 };
}

// { '2569-1': { <school>: 42 } }
function DETWIL_teacherCounts_() {
  var counts = {};
  DETWIL_readAll('DAILY_STATS').forEach(function(row) {
    var match = /^TEACHER_COUNT:(25\d{2}-[12])$/.exec(String(row.MetricKey));
    if (!match || row.ScopeType !== 'SCHOOL') return;
    var round = counts[match[1]] = counts[match[1]] || {};
    var value = Number(row.MetricValue);
    if (value > 0) round[row.ScopeID] = value;
    else delete round[row.ScopeID];
  });
  return counts;
}

// The district office is not a school, so it has no rate.
function DETWIL_participationSchools_() {
  return DETWIL_readAll('SCHOOLS').filter(function(s) { return s.Status === 'ACTIVE' && !DETWIL_bool(s.IsDeleted) && !DETWIL_isDistrictOffice_(s.SchoolName); });
}

function DETWIL_participationData_(user) {
  if (!DETWIL_areaRole_(user)) DETWIL_workError_('FORBIDDEN', 'เฉพาะบุคลากรระดับเขตและผู้ดูแลระบบ');
  var logs = DETWIL_readAll('WORKFLOW_LOG');
  var approvals = DETWIL_approvalIndex_(logs);
  var sent = DETWIL_sentWorks_(logs);
  var schools = DETWIL_participationSchools_();
  var names = {};
  schools.forEach(function(s) { names[s.SchoolID] = {}; });
  DETWIL_readAll('WORKS').forEach(function(work) {
    var years = names[work.SchoolID];
    var year = String(work.AcademicYear);
    if (!years || !/^25\d{2}$/.test(year) || DETWIL_bool(work.IsDeleted) || (!sent[work.WorkID] && !DETWIL_isPublished_(work, approvals))) return;
    var key = DETWIL_teacherKey_(work.AuthorName);
    var groups = years[year] = years[year] || { all: {} };
    groups.all[key] = true;
    (groups[work.WorkType] = groups[work.WorkType] || {})[key] = true;
  });
  return {
    canEdit: DETWIL_ARCHIVE_ROLES.indexOf(user.PrimaryRole) >= 0,
    academicYear: DETWIL_academicYear_(),
    latest: DETWIL_latestTeacherRound_(),
    maxTeachers: DETWIL_TEACHER_COUNT_MAX,
    maxYears: DETWIL_TEACHER_COUNT_YEARS,
    counts: DETWIL_teacherCounts_(),
    // joined: how many different teachers sent a work in that year, for all types and for each type.
    schools: schools.map(function(s) {
      var joined = {};
      Object.keys(names[s.SchoolID]).forEach(function(year) {
        joined[year] = {};
        Object.keys(names[s.SchoolID][year]).forEach(function(type) { joined[year][type] = Object.keys(names[s.SchoolID][year][type]).length; });
      });
      return { id: s.SchoolID, name: s.SchoolName, joined: joined };
    })
  };
}

// Saves the counts of one round. A blank value takes the count of that school back.
function DETWIL_participationSave_(payload, user) {
  DETWIL_requireArchiveAdmin_(user);
  var year = Number(payload.year);
  var round = Number(payload.round);
  var latest = DETWIL_latestTeacherRound_();
  if (!/^25\d{2}$/.test(String(payload.year)) || [1, 2].indexOf(round) < 0 || year < latest.year - DETWIL_TEACHER_COUNT_YEARS) DETWIL_workError_('VALIDATION', 'รอบจำนวนครูไม่ถูกต้อง');
  if (year * 2 + round > latest.year * 2 + latest.round) DETWIL_workError_('VALIDATION', 'ยังไม่ถึงวันที่ของรอบนี้');
  var input = payload.counts;
  if (!input || typeof input !== 'object' || Array.isArray(input)) DETWIL_workError_('VALIDATION', 'ข้อมูลจำนวนครูไม่ถูกต้อง');
  var names = {};
  DETWIL_participationSchools_().forEach(function(s) { names[s.SchoolID] = s.SchoolName; });
  var key = DETWIL_teacherRoundKey_(year, round);
  var saved = DETWIL_teacherCounts_()[key] || {};
  var now = DETWIL_nowIso();
  var rows = [];
  Object.keys(input).forEach(function(id) {
    if (!Object.prototype.hasOwnProperty.call(names, id)) DETWIL_workError_('VALIDATION', 'ไม่พบโรงเรียนที่กรอกจำนวนครู');
    var text = String(input[id] == null ? '' : input[id]).trim();
    if (text && (!/^\d{1,4}$/.test(text) || Number(text) < 1 || Number(text) > DETWIL_TEACHER_COUNT_MAX)) DETWIL_workError_('VALIDATION', names[id] + ': จำนวนครูต้องเป็นตัวเลข 1–' + DETWIL_TEACHER_COUNT_MAX);
    if (Number(text) === (saved[id] || 0)) return;
    rows.push({ StatsID: DETWIL_uuid(), StatsDate: (year - 543) + (round === 1 ? '-06-10' : '-11-10'), ScopeType: 'SCHOOL', ScopeID: id, MetricKey: 'TEACHER_COUNT:' + key, MetricValue: text ? Number(text) : '', Source: user.UserID, UpdatedAt: now });
  });
  if (rows.length) {
    var sheet = DETWIL_getSheet('DAILY_STATS');
    var headers = DETWIL_getHeaders('DAILY_STATS');
    var first = sheet.getLastRow() + 1;
    DETWIL_growSheet_(sheet, first + rows.length - 1);
    sheet.getRange(first, 1, rows.length, headers.length).setValues(rows.map(function(row) { return DETWIL_sheetRow_(headers, row); }));
    DETWIL_invalidateTable_('DAILY_STATS');
  }
  var data = DETWIL_participationData_(user);
  data.saved = rows.length;
  return data;
}
