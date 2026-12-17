import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { currentAcademicYear, semesterLabels, subjectGroups, termLabel, typeLabels, workTypes } from '../lib/works.ts';

const source = file => readFileSync(new URL('../../apps-script/' + file, import.meta.url), 'utf8');
const page = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const gateway = 'test-gateway-secret-0123456789-abcdef';
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

// The real repository on sheets that behave like Google's: a fixed number of rows, numbers for
// numeric text, and formulas unless the text starts with a quote.
function fixture({ maxRows = 1000 } = {}) {
  const tables = new Map(); const writes = [];
  const context = vm.createContext({ console, Date, JSON, Object, String, Number, Array, Error, Boolean, Math, RegExp, isFinite,
    Utilities: { getUuid: randomUUID, formatDate: date => date.toISOString(), DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (_a, value) => createHash('sha256').update(value).digest(), base64Encode: value => Buffer.from(value).toString('base64') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => key === 'DETWIL_SPREADSHEET_ID' ? 'book' : key === 'DETWIL_GATEWAY_SECRET' ? gateway : '', setProperty() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'admin@example.org' }), getEffectiveUser: () => ({ getEmail: () => 'admin@example.org' }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: name => tables.get(name) || null }) },
  });
  for (const file of ['Config.gs', 'Utils.gs', 'ValidationService.gs', 'Repository.gs', 'WorkService.gs', 'LibraryService.gs', 'FileService.gs', 'MembershipService.gs', 'AuthService.gs', 'Code.gs']) vm.runInContext(source(file), context);
  for (const [name, schema] of Object.entries(context.DETWIL.SHEET_SCHEMAS)) {
    const sheet = { rows: [Array.from(schema)], max: maxRows, getLastRow: () => sheet.rows.length, getMaxRows: () => sheet.max, insertRowsAfter: (_row, count) => { sheet.max += count; }, getLastColumn: () => schema.length,
      getRange(row, col, height = 1, width = 1) {
        assert.ok(row >= 1 && row + height - 1 <= sheet.max, `${name}: rows ${row}-${row + height - 1} are outside the sheet`);
        return {
          getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => sheet.rows[row + i - 1]?.[col + j - 1] ?? '')),
          setValues(values) {
            assert.equal(values.length, height); for (const line of values) assert.equal(line.length, width);
            writes.push(name);
            values.forEach((line, i) => { sheet.rows[row + i - 1] ||= []; line.forEach((value, j) => {
              if (typeof value === 'string' && value.startsWith('=')) value = '#FORMULA';
              if (typeof value === 'string' && value.startsWith("'")) value = value.slice(1);
              else if (typeof value === 'string' && /^\d{1,15}$/.test(value)) value = Number(value);
              sheet.rows[row + i - 1][col + j - 1] = value;
            }); });
          },
        };
      } };
    tables.set(name, sheet);
  }
  const add = (table, row) => tables.get(table).rows.push(context.DETWIL_toRow(context.DETWIL.SHEET_SCHEMAS[table], row));
  const rows = table => tables.get(table).rows.slice(1).map(row => context.DETWIL_toRecord(Array.from(context.DETWIL.SHEET_SCHEMAS[table]), row));
  for (const [id, name] of [['s1', 'ท่าบ่อ'], ['s2', 'โรงเรียนเซกา'], ['office', 'สพม.หนองคาย']]) add('SCHOOLS', { SchoolID: id, SchoolName: name, Status: 'ACTIVE', IsDeleted: 'FALSE' });
  add('SCHOOLS', { SchoolID: 'closed', SchoolName: 'ปิดแล้ว', Status: 'INACTIVE', IsDeleted: 'FALSE' });
  const tokens = {};
  const call = (action, payload = {}, who = '') => JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ action, payload, token: tokens[who] || '', gateway }) } }).text);
  const account = (id, role, school = '', name = id) => {
    const user = { UserID: id, Email: id + '@example.org', DisplayName: name, PrimaryRole: role, SchoolID: school, AccountStatus: 'ACTIVE', CanLogin: 'TRUE', IsDeleted: 'FALSE' };
    add('USERS', user); add('AUTH_CREDENTIALS', context.DETWIL_googleCredential_(user, 'google-' + id, null, id));
    add('USER_ROLES', { UserRoleID: 'grant-' + id, UserID: id, RoleCode: role, ScopeType: school ? 'SCHOOL' : 'GLOBAL', ScopeID: school || 'DETWIL', Status: 'ACTIVE', IsDeleted: 'FALSE' });
    const result = call('googleLogin', { google: { sub: 'google-' + id, email: user.Email, emailVerified: true } });
    assert.equal(result.ok, true, JSON.stringify(result)); tokens[id] = result.data.token;
  };
  account('admin', 'SUPER_ADMIN'); account('area', 'AREA_ADMIN'); account('supervisor', 'SUPERVISOR');
  account('teacher', 'TEACHER', 's1', 'ครูสมใจ'); account('other', 'TEACHER', 's1', 'ครูมานี'); account('checker', 'SCHOOL_ADMIN', 's1');
  const ok = (action, payload, who) => { const result = call(action, payload, who); assert.equal(result.ok, true, JSON.stringify(result)); return result.data; };
  const link = category => ({ id: category, category, title: category, url: 'https://example.org/' + category, isPublic: true });
  const content = { title: 'สื่อเรื่องแรง', subjectGroup: 'วิทยาศาสตร์และเทคโนโลยี', subject: 'ฟิสิกส์', gradeLevel: 'ม.4', semester: '1', academicYear: '2569', workType: 'media', attachments: [link('PLAN'), link('MEDIA')] };
  const save = (who, patch = {}) => ok('saveWork', { content: { ...content, ...patch } }, who);
  const flow = (work, command, who) => ok('workflow', { id: work.id, versionId: work.versionId, command, comment: '' }, who);
  const publish = (work, who) => { flow(work, 'SUBMIT_SCHOOL', who); flow(work, 'APPROVE', 'checker'); flow(work, 'SUBMIT_DISTRICT', who); flow(work, 'APPROVE', 'supervisor'); return flow(work, 'PUBLISH', who); };
  return { context, tables, writes, rows, add, call, ok, save, flow, publish, content };
}
const row = (patch = {}) => ({ year: '2567', semester: '2', school: 'ท่าบ่อ', teacher: 'ครูสมใจ', title: 'วิจัยการอ่าน', type: 'research', group: 'ภาษาไทย', subject: 'ภาษาไทย', grade: 'ม.1', link: 'https://drive.google.com/file/d/1/view', description: '', ...patch });

test('work types and semesters match on both sides, and the four types come in the agreed order', () => {
  const f = fixture();
  same(f.context.DETWIL_WORK_TYPES, workTypes); same(f.context.DETWIL_SEMESTERS.slice().sort(), Object.keys(semesterLabels).sort());
  assert.deepEqual(workTypes.map(type => typeLabels[type]), ['สื่อ/นวัตกรรมการเรียนรู้', 'Smart Teacher Classroom', 'งานวิจัย', 'Best Practice']);
  assert.equal(termLabel({ semester: '1', academicYear: '2569' }), 'ภาคเรียนที่ 1 ปีการศึกษา 2569');
  assert.equal(termLabel({ semester: 'all', academicYear: '2569' }), 'ทั้งปีการศึกษา 2569');
  assert.equal(termLabel({ academicYear: '2568' }), 'ปีการศึกษา 2568', 'older works have no semester');
  assert.equal(currentAcademicYear(new Date(2027, 3, 30)), 2569); assert.equal(currentAcademicYear(new Date(2027, 4, 16)), 2570);
  const RealDate = Date;
  for (const [now, year] of [['2027-04-30T10:00:00Z', 2569], ['2027-04-30T18:00:00Z', 2570], ['2026-12-17T00:00:00Z', 2569]]) {
    f.context.Date = class extends RealDate { static now() { return RealDate.parse(now); } };
    assert.equal(f.context.DETWIL_academicYear_(), year, now);
  }
});

test('a new type and a semester are needed before a school reviews the work', () => {
  const f = fixture();
  for (const workType of ['lesson', '', undefined, 'constructor']) assert.match(f.call('saveWork', { content: { ...f.content, workType } }, 'teacher').error.message, /ประเภทผลงาน/);
  assert.match(f.call('saveWork', { content: { ...f.content, semester: '3' } }, 'teacher').error.message, /ภาคเรียน/);
  // A browser that still shows the previous form sends no semester: the draft is kept, review waits.
  const draft = f.save('teacher', { semester: undefined });
  assert.match(f.call('workflow', { id: draft.id, versionId: draft.versionId, command: 'SUBMIT_SCHOOL' }, 'teacher').error.message, /ภาคเรียน/);
  // A work saved by an older version keeps the old type until its owner picks a new one.
  const sheet = f.tables.get('WORKS'); const column = f.context.DETWIL.SHEET_SCHEMAS.WORKS.indexOf('ContentJson');
  sheet.rows[1][column] = JSON.stringify({ ...JSON.parse(sheet.rows[1][column]), workType: 'lesson', semester: '1' });
  assert.match(f.call('workflow', { id: draft.id, versionId: draft.versionId, command: 'SUBMIT_SCHOOL' }, 'teacher').error.message, /ประเภทผลงาน/);
  const form = page('components/Studio.tsx'); const at = text => { const index = form.indexOf(text); assert.ok(index > 0, text); return index; };
  const order = ['ชื่อชุดผลงาน\n', 'ประเภทผลงาน\n', 'สถานศึกษา / หน่วยงาน\n', 'กลุ่มสาระการเรียนรู้\n', 'ระดับชั้น\n', 'ภาคเรียน\n', 'ปีการศึกษา (พ.ศ.)\n'].map(at);
  assert.deepEqual(order, order.slice().sort((a, b) => a - b));
});

test('each school shows how many works its teachers sent; unpublished works stay anonymous', () => {
  const f = fixture();
  f.save('teacher', { title: 'ฉบับร่างลับ' });
  const taken = f.save('teacher', { title: 'ถอนคืนแล้ว' }); f.flow(taken, 'SUBMIT_SCHOOL', 'teacher'); f.flow(taken, 'WITHDRAW', 'teacher');
  f.publish(f.save('teacher'), 'teacher');
  f.flow(f.save('other', { title: 'รอตรวจอยู่', academicYear: '2568' }), 'SUBMIT_SCHOOL', 'other');
  const library = f.ok('publicSchools');
  same(library.schools.map(school => school.id), ['s1', 's2', 'office']);
  same(library.schools[0], { id: 's1', name: 'ท่าบ่อ', submitted: 2, published: 1, archived: 0, teachers: 2, counts: { media: 1 } });
  assert.equal(library.schools[1].submitted, 0); assert.equal(library.teachers, 2); same(library.years, ['2569', '2568']);
  const one = f.ok('publicSchools', { school: 's1' });
  same(one.teacherWorks, [{ name: 'ครูสมใจ', published: 1 }]);
  for (const hidden of ['ครูมานี', 'รอตรวจอยู่', 'ฉบับร่างลับ', 'ถอนคืนแล้ว', '@example.org']) assert.equal(JSON.stringify([library, one]).includes(hidden), false, hidden);
  assert.equal(f.ok('publicSchools', { year: '2568' }).schools[0].published, 0);
  assert.equal(f.call('publicSchools', { school: 'closed' }).error.code, 'NOT_FOUND');
  const list = f.ok('publicWorks', { school: 's1' });
  assert.equal(list.items[0].schoolId, 's1'); assert.equal(list.items[0].semester, '1'); same(list.years, ['2569']);
  assert.equal(f.ok('publicWorks', { school: 's2' }).total, 0);
});

test('only system and district administrators may import or delete works of previous years', () => {
  const f = fixture();
  for (const who of ['teacher', 'checker', 'supervisor']) for (const [action, payload] of [['archiveData', {}], ['archiveImport', { rows: [row()] }], ['archiveImport', { rows: [row()], check: true }], ['archiveDelete', { id: 'x' }]])
    assert.equal(f.call(action, payload, who).error.code, 'FORBIDDEN', who + ' ' + action);
  assert.equal(f.call('archiveImport', { rows: [row()] }).error.code, 'UNAUTHORIZED');
  assert.equal(f.rows('WORKS').length, 0);
  same(f.ok('archiveData', {}, 'area').schools.map(school => school.name), ['ท่าบ่อ', 'โรงเรียนเซกา', 'สพม.หนองคาย']);
});

test('the check explains every row and writes nothing', () => {
  const f = fixture(); const last = f.ok('archiveData', {}, 'admin').lastYear;
  assert.equal(last, currentAcademicYear() - 1); f.writes.length = 0;
  const cases = [
    [row(), 'ready'], [row({ title: ' วิจัย การอ่าน ' }), 'duplicate'], [row({ school: 'โรงเรียนท่าบ่อ', title: 'อื่น' }), 'ready'], [row({ school: 'เซกา' }), 'ready'],
    [row({ year: '' }), /ไม่ได้กรอกปีการศึกษา/], [row({ year: '2024' }), /พ\.ศ\./], [row({ year: String(last + 1) }), /ผลงานปีปัจจุบัน/],
    [row({ school: 'ไม่มีจริง' }), /ไม่พบโรงเรียน “ไม่มีจริง”/], [row({ school: 'ปิดแล้ว' }), /ไม่พบโรงเรียน/], [row({ teacher: ' ' }), /ชื่อครู/], [row({ title: 'ก'.repeat(201) }), /ชื่อผลงานยาวเกิน 200/],
    [row({ type: 'lesson' }), /ประเภทผลงาน/], [row({ type: 'อื่นๆ' }), /“อื่นๆ”/], [row({ group: 'ดาราศาสตร์' }), /กลุ่มสาระ/], [row({ semester: '3' }), /ภาคเรียน/],
    [row({ link: 'http://example.org' }), /https/], [row({ link: 'javascript:alert(1)' }), /https/], [row({ link: 'https://user:pw@example.org' }), /https/], [null, /ไม่ได้กรอก/],
  ];
  const result = f.ok('archiveImport', { rows: cases.map(item => item[0]), check: true }, 'admin');
  cases.forEach(([, expected], index) => {
    const actual = result.rows[index];
    if (typeof expected === 'string') assert.equal(actual.status, expected, `${index}: ${actual.message}`);
    else { assert.equal(actual.status, 'error', String(index)); assert.match(actual.message, expected); }
  });
  assert.equal(result.ready, 3); assert.equal(result.duplicates, 1); assert.equal(result.errors, 15);
  assert.deepEqual(f.writes, []);
  assert.equal(f.call('archiveImport', { rows: [], check: true }, 'admin').error.code, 'VALIDATION');
  assert.equal(f.call('archiveImport', { rows: Array(501).fill(row()), check: true }, 'admin').error.code, 'VALIDATION');
  assert.match(f.call('archiveImport', { rows: [row({ year: '' })] }, 'admin').error.message, /ไม่มีแถวที่นำเข้าได้/);
});

test('imported works are public, marked as previous years, and never counted as approved by the district', () => {
  const f = fixture(); f.publish(f.save('teacher'), 'teacher');
  const result = f.ok('archiveImport', { fileName: 'ปี 2567.xlsx', rows: [row(), row({ title: '=IMPORTXML("x")', link: '' }), row({ year: '' })] }, 'area');
  assert.equal(result.imported, 2); assert.equal(result.errors, 1);
  const list = f.ok('publicWorks', {}); assert.equal(list.total, 3); assert.equal(list.districtApproved, 1); assert.equal(list.schoolApproved, 1);
  same(list.items.map(item => item.approvalStatus), ['ARCHIVED', 'ARCHIVED', 'DISTRICT_APPROVED']);
  assert.equal(list.items[0].title, '=IMPORTXML("x")'); assert.equal(f.rows('WORKS')[2].Title, '=IMPORTXML("x")', 'stored as text, not as a formula');
  const school = f.ok('publicSchools', { school: 's1' });
  same(school.schools[0], { id: 's1', name: 'ท่าบ่อ', submitted: 3, published: 3, archived: 2, teachers: 1, counts: { media: 1, research: 2 } });
  const work = f.ok('publicWork', { id: list.items[1].id });
  assert.equal(work.approvalStatus, 'ARCHIVED'); assert.equal(work.content.attachments[0].url, 'https://drive.google.com/file/d/1/view'); assert.equal(work.content.sections[0].title, 'ผลงาน'); assert.equal(work.content.gradeLevel, 'มัธยมศึกษาปีที่ 1');
  // Members never own it, reviewers cannot act on it, and an administrator can still open it.
  assert.equal(f.ok('myWorks', {}, 'area').total, 0); assert.equal(f.ok('myWorks', { queue: true }, 'supervisor').total, 0);
  assert.equal(f.ok('getWork', { id: work.id }, 'area').content.title, 'วิจัยการอ่าน');
  for (const command of ['APPROVE', 'RETURN', 'UNPUBLISH', 'SUBMIT_DISTRICT']) assert.equal(f.call('workflow', { id: work.id, versionId: work.versionId, command, comment: 'x' }, 'supervisor').ok, false, command);
  assert.equal(f.call('saveWork', { id: work.id, versionId: work.versionId, content: f.content }, 'area').error.code, 'FORBIDDEN');
  // The same file again adds nothing.
  assert.equal(f.ok('archiveImport', { rows: [row()], check: true }, 'area').duplicates, 1);
  // The membership upgrade unpublishes works without approval; imported works are not among them.
  f.context.DETWIL_migrateOpenMembership_({ UserID: 'admin', PrimaryRole: 'SUPER_ADMIN' });
  assert.equal(f.ok('publicWorks', {}).total, 3);
});

test('a member cannot give a work the marks of an import', () => {
  const f = fixture(); const work = f.save('teacher', { approvalStatus: 'ARCHIVED', OwnerUserID: 'ARCHIVE:x' });
  const stored = f.rows('WORKS')[0]; assert.equal(stored.ApprovalStatus, 'DRAFT'); assert.equal(stored.OwnerUserID, 'teacher');
  assert.equal(f.call('workflow', { id: work.id, versionId: work.versionId, command: 'ARCHIVED' }, 'teacher').ok, false);
  assert.equal(f.call('publicWork', { id: work.id }).error.code, 'NOT_FOUND');
});

test('a full sheet grows for an import and for the next save', () => {
  const f = fixture({ maxRows: 20 });
  const rows = Array.from({ length: 40 }, (_, index) => row({ title: 'ผลงาน ' + index }));
  f.ok('archiveImport', { rows }, 'admin');
  assert.equal(f.rows('WORKS').length, 40);
  f.tables.get('WORKS').max = 41; f.save('teacher');
  assert.equal(f.rows('WORKS').length, 41);
});

test('deleting an import removes that batch only', () => {
  const f = fixture();
  f.ok('archiveImport', { fileName: 'a.xlsx', rows: [row(), row({ title: 'สอง' })] }, 'admin'); f.save('teacher', { title: '=ของครู' });
  f.ok('archiveImport', { fileName: 'b.xlsx', rows: [row({ title: 'สาม' })] }, 'area');
  const batches = f.ok('archiveData', {}, 'admin').batches;
  same(batches.map(batch => [batch.fileName, batch.count, batch.createdBy]), [['b.xlsx', 1, 'area'], ['a.xlsx', 2, 'admin']]);
  assert.equal(f.ok('archiveDelete', { id: batches[1].id }, 'area').removed, 2);
  same(f.ok('publicWorks', {}).items.map(item => item.title), ['สาม']);
  assert.equal(f.rows('WORKS')[2].Title, '=ของครู', 'other rows are not rewritten'); assert.equal(f.ok('myWorks', {}, 'teacher').total, 1);
  same(f.ok('archiveData', {}, 'admin').batches.map(batch => batch.fileName), ['b.xlsx']);
  assert.equal(f.call('archiveDelete', { id: batches[1].id }, 'admin').error.code, 'NOT_FOUND');
  assert.equal(f.ok('archiveImport', { rows: [row()], check: true }, 'admin').ready, 1, 'a deleted work can be imported again');
});

test('the website offers the school library and reaches the import only through a signed-in request', () => {
  const route = page('app/api/works/route.ts');
  for (const action of ['archiveData', 'archiveImport', 'archiveDelete']) assert.match(route, new RegExp(`"${action}"`));
  assert.match(route, /params\.get\("view"\) === "schools"/); assert.match(route, /school: params\.get\("school"\)/);
  assert.match(page('components/Dashboard.tsx'), /href="\/schools"/); assert.match(page('components/SchoolCard.tsx'), /ผลงานที่ครูส่ง/);
  assert.match(page('components/Studio.tsx'), /\["SUPER_ADMIN", "AREA_ADMIN"\]\.includes\(user\?\.role/);
  assert.equal(subjectGroups.length, 9);
});
