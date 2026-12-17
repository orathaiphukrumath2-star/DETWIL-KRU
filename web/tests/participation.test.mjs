import assert from 'node:assert/strict';
import { test } from 'node:test';
import { participationReport, previousRound, reportYears, roundDate, roundList, sortRows, teachersInForce } from '../lib/participation.ts';
import { fixture, page, same } from './google-sheets.mjs';

const RealDate = Date;
const at = (f, now) => { f.context.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return RealDate.parse(now); } }; };
const area = { UserID: 'area', PrimaryRole: 'AREA_ADMIN' };
const plain = value => JSON.parse(JSON.stringify(value));
const put = (f, year, round, counts, user = area) => plain(f.context.DETWIL_participationSave_({ year, round, counts }, user));
const read = (f, user = area) => plain(f.context.DETWIL_participationData_(user));
const of = (report, id) => report.rows.find(row => row.id === id);

test('the count in force changes on 10 June and 10 November in Thailand', () => {
  const f = fixture();
  for (const [now, year, round] of [
    ['2026-06-09T16:59:00Z', 2568, 2], ['2026-06-09T17:00:00Z', 2569, 1], ['2026-11-09T16:59:00Z', 2569, 1],
    ['2026-11-09T17:00:00Z', 2569, 2], ['2027-01-05T00:00:00Z', 2569, 2], ['2027-05-20T00:00:00Z', 2569, 2], ['2027-06-10T00:00:00Z', 2570, 1],
  ]) { at(f, now); same(f.context.DETWIL_latestTeacherRound_(), { year, round }); }
  assert.equal(roundDate({ year: 2569, round: 1 }), '10 มิ.ย. 2569'); assert.equal(roundDate({ year: 2569, round: 2 }), '10 พ.ย. 2569');
  assert.deepEqual(previousRound({ year: 2569, round: 1 }), { year: 2568, round: 2 }); assert.deepEqual(previousRound({ year: 2569, round: 2 }), { year: 2569, round: 1 });
});

test('the rate uses the June count until 10 November, then the November count', () => {
  const f = fixture(); f.flow(f.save('teacher'), 'SUBMIT_SCHOOL', 'teacher');
  at(f, '2026-07-01T00:00:00Z'); put(f, 2569, 1, { s1: '20' });
  let row = of(participationReport(read(f), 2569), 's1');
  assert.equal(row.rate, 5); assert.deepEqual(row.years[0].basis, { year: 2569, round: 1 }); assert.equal(row.years[0].late, false);
  at(f, '2026-12-01T00:00:00Z');
  row = of(participationReport(read(f), 2569), 's1');
  assert.equal(row.rate, 5); assert.equal(row.years[0].late, true, 'the November count is still missing, and the page says so');
  put(f, 2569, 2, { s1: '25' });
  row = of(participationReport(read(f), 2569), 's1'); assert.equal(row.rate, 4); assert.deepEqual(row.years[0].basis, { year: 2569, round: 2 }); assert.equal(row.years[0].late, false);
  at(f, '2027-07-01T00:00:00Z'); put(f, 2570, 1, { s1: '10' });
  assert.equal(of(participationReport(read(f), 2569), 's1').rate, 4, 'a year that is over keeps its November count');
});

test('a teacher counts once a year whatever the number of works, types or title before the name', () => {
  const f = fixture(); const content = { title: 'ก', workType: 'media' };
  f.flow(f.save('teacher', content), 'SUBMIT_SCHOOL', 'teacher'); f.flow(f.save('teacher', { title: 'ข', workType: 'research' }), 'SUBMIT_SCHOOL', 'teacher');
  f.save('other', { title: 'ฉบับร่าง' });
  const back = f.save('other', { title: 'ถอนคืน' }); f.flow(back, 'SUBMIT_SCHOOL', 'other'); f.flow(back, 'WITHDRAW', 'other');
  at(f, '2026-12-01T00:00:00Z');
  const school = read(f).schools.find(item => item.id === 's1');
  assert.deepEqual(school.joined, { 2569: { all: 1, media: 1, research: 1 } }, 'drafts and works taken back do not count');
  const key = f.context.DETWIL_teacherKey_;
  for (const name of ['นายสมชาย ใจดี', 'สมชาย  ใจดี', 'ว่าที่ ร.ต. สมชาย ใจดี', 'ครูสมชาย ใจดี']) assert.equal(key(name), 'สมชายใจดี', name);
  assert.equal(key('นางสาวมานี'), key('น.ส. มานี')); assert.equal(key('นายิกา ดี'), 'นายิกาดี', 'a first name that starts like a title');
});

test('works imported from previous years count for their year, and each type has its own rate', () => {
  const f = fixture(); const last = f.ok('archiveData', {}, 'area').lastYear;
  const line = (teacher, title, type) => ({ year: String(last), semester: '2', school: 'ท่าบ่อ', teacher, title, type, group: '', subject: '', grade: '', link: '', description: '' });
  f.ok('archiveImport', { fileName: 'a.xlsx', rows: [line('นางมานี ดี', 'ก', 'research'), line('มานี ดี', 'ข', 'media'), line('นายปิติ ดี', 'ค', 'research')] }, 'area');
  put(f, last, 2, { s1: '8' });
  const data = read(f); assert.ok(reportYears(data).includes(last));
  assert.equal(of(participationReport(data, last), 's1').rate, 25); assert.equal(of(participationReport(data, last, 'research'), 's1').rate, 25); assert.equal(of(participationReport(data, last, 'media'), 's1').rate, 12.5);
  assert.equal(of(participationReport(data, last, 'classroom'), 's1').rate, 0);
});

test('every year together adds up the years that have a count of teachers', () => {
  const school = (id, joined) => ({ id, name: id, joined });
  const data = { academicYear: 2569, latest: { year: 2569, round: 2 }, maxYears: 10, counts: { '2569-2': { a: 50, b: 10 }, '2568-2': { a: 50 } },
    schools: [school('a', { 2569: { all: 30 }, 2568: { all: 20 }, 2566: { all: 9 } }), school('b', { 2569: { all: 1 } }), school('c', { 2569: { all: 4 } })] };
  const report = participationReport(data, 'all');
  assert.deepEqual([of(report, 'a').joined, of(report, 'a').teachers, of(report, 'a').rate], [50, 100, 50], 'the year without a count is left out');
  assert.equal(of(report, 'b').rate, 10); assert.equal(of(report, 'c').rate, null); assert.equal(of(report, 'c').joined, 4);
  assert.deepEqual([report.joined, report.teachers, report.counted], [51, 110, 2]); assert.equal(report.rate.toFixed(2), '46.36');
  const empty = participationReport({ ...data, counts: {} }, 2569); assert.deepEqual([empty.joined, empty.rate, empty.counted], [35, null, 0], 'teachers who took part are shown before any count');
  assert.deepEqual(reportYears(data), [2569, 2568, 2566]);
  assert.deepEqual(sortRows(report.rows, 'high').map(row => row.id), ['a', 'b', 'c']); assert.deepEqual(sortRows(report.rows, 'low').map(row => row.id), ['b', 'a', 'c'], 'no rate comes last either way');
  // Only the current year may use a count of the year before, and at most that one.
  assert.deepEqual(teachersInForce({ ...data, counts: { '2568-1': { a: 5 } } }, 'a', 2569), { teachers: 5, basis: { year: 2568, round: 1 }, late: true });
  assert.equal(teachersInForce({ ...data, counts: { '2567-2': { a: 5 } } }, 'a', 2568).teachers, null, 'a year that is over uses only its own counts');
  assert.deepEqual(teachersInForce({ ...data, counts: { '2568-1': { a: 5 } } }, 'a', 2568), { teachers: 5, basis: { year: 2568, round: 1 }, late: true });
  assert.equal(teachersInForce({ ...data, counts: { '2567-2': { a: 5 } } }, 'a', 2569).teachers, null);
  assert.equal(teachersInForce({ ...data, counts: { '2569-1': { a: 5 } } }, 'a', 2568).teachers, null, 'a later count is never used for an earlier year');
  const rounds = roundList(data); assert.deepEqual(rounds[0], { year: 2569, round: 2 }); assert.deepEqual(rounds.at(-1), { year: 2566, round: 1 });
});

test('counts are checked, kept per round and can be corrected or taken back', () => {
  const f = fixture(); at(f, '2026-12-01T00:00:00Z'); const sheet = f.tables.get('DAILY_STATS');
  assert.equal(put(f, 2569, 2, { s1: '20', s2: '30' }).saved, 2); f.writes.length = 0;
  assert.equal(put(f, 2569, 2, { s1: '20', s2: '30' }).saved, 0); assert.deepEqual(f.writes, [], 'nothing changed, nothing written');
  assert.deepEqual(put(f, 2569, 2, { s1: '21', s2: '' }).counts, { '2569-2': { s1: 21 } });
  assert.deepEqual(read(f).counts['2569-2'], { s1: 21 }); assert.equal(sheet.rows.length, 5, 'each correction is a new row');
  for (const value of ['0', '501', '-3', '2.5', 'ยี่สิบ', '9999']) assert.throws(() => put(f, 2569, 2, { s1: value }), /จำนวนครูต้องเป็นตัวเลข/, value);
  for (const id of ['office', 'closed', 'nowhere', 'constructor']) assert.throws(() => put(f, 2569, 2, { [id]: '5' }), /ไม่พบโรงเรียน/, id);
  assert.throws(() => put(f, 2570, 1, { s1: '5' }), /ยังไม่ถึงวันที่/); assert.throws(() => put(f, 2569, 3, { s1: '5' }), /รอบจำนวนครู/); assert.throws(() => put(f, 2500, 1, { s1: '5' }), /รอบจำนวนครู/);
  for (const counts of [null, [], 'x']) assert.throws(() => put(f, 2569, 2, counts), /ไม่ถูกต้อง/);
  assert.equal(sheet.rows.length, 5);
  assert.ok(!read(f).schools.some(item => ['office', 'closed'].includes(item.id)), 'the district office is not a school');
});

test('district staff see the report, only administrators fill in the counts, and nobody else gets either', () => {
  const f = fixture(); const { year, round } = f.ok('participationData', {}, 'supervisor').latest; const payload = { year, round, counts: { s1: '12' } };
  assert.equal(f.ok('participationData', {}, 'supervisor').canEdit, false); assert.equal(f.ok('participationData', {}, 'admin').canEdit, true);
  assert.equal(f.ok('participationSave', payload, 'area').saved, 1); assert.equal(f.ok('participationData', {}, 'supervisor').counts[`${year}-${round}`].s1, 12);
  assert.equal(f.call('participationSave', payload, 'supervisor').error.code, 'FORBIDDEN');
  for (const who of ['teacher', 'checker']) for (const action of ['participationData', 'participationSave']) assert.equal(f.call(action, payload, who).error.code, 'FORBIDDEN', who + action);
  for (const action of ['participationData', 'participationSave']) { assert.equal(f.call(action, payload).error.code, 'UNAUTHORIZED'); assert.ok(page('app/api/works/route.ts').includes(`"${action}"`)); }
  const numbers = JSON.stringify(f.ok('publicSchools')); assert.ok(!numbers.includes('counts":{"25')); assert.ok(!numbers.includes('rate'), 'rates are not part of the public pages');
});
