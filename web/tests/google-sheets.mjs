// Shared by the tests of the school library and of participation: the real Apps Script files on
// sheets in memory.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';

export const source = file => readFileSync(new URL('../../apps-script/' + file, import.meta.url), 'utf8');
export const page = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const gateway = 'test-gateway-secret-0123456789-abcdef';
export const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

// The real repository on sheets that behave like Google's: a fixed number of rows, numbers for
// numeric text, and formulas unless the text starts with a quote.
export function fixture({ maxRows = 1000 } = {}) {
  const tables = new Map(); const writes = [];
  const context = vm.createContext({ console, Date, JSON, Object, String, Number, Array, Error, Boolean, Math, RegExp, isFinite,
    Utilities: { getUuid: randomUUID, formatDate: date => date.toISOString(), DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (_a, value) => createHash('sha256').update(value).digest(), base64Encode: value => Buffer.from(value).toString('base64') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => key === 'DETWIL_SPREADSHEET_ID' ? 'book' : key === 'DETWIL_GATEWAY_SECRET' ? gateway : '', setProperty() {} }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'admin@example.org' }), getEffectiveUser: () => ({ getEmail: () => 'admin@example.org' }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: name => tables.get(name) || null }) },
  });
  for (const file of ['Config.gs', 'Utils.gs', 'ValidationService.gs', 'Repository.gs', 'WorkService.gs', 'LibraryService.gs', 'ParticipationService.gs', 'ReviewService.gs', 'FileService.gs', 'MembershipService.gs', 'AuthService.gs', 'Code.gs']) vm.runInContext(source(file), context);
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
  return { context, tables, writes, rows, add, call, ok, save, flow, publish, content, account };
}
