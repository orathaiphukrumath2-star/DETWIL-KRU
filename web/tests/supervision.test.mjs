import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture, page, source } from './google-sheets.mjs';
import { gregorianDate, maxSupervisionRounds, newRound, supervisionView, thaiDate, todayIso } from '../lib/supervision.ts';

const round = (patch = {}) => ({ roundNo: 1, date: '2026-11-20', supervisors: ' ศน.สมศรี ใจดี ', focus: 'การใช้คำถามกระตุ้นการคิด', strengths: 'นักเรียนตอบคำถามได้หลากหลาย', change: '', result: '', ...patch });
const photo = (id, isPublic = true) => ({ id, category: 'SUPERVISION', title: 'ภาพการนิเทศ ' + id, url: 'https://example.org/' + id, isPublic });
const fails = (f, supervision, pattern, attachments = f.content.attachments) => {
  const result = f.call('saveWork', { content: { ...f.content, attachments, supervision } }, 'teacher');
  assert.equal(result.ok, false, JSON.stringify(supervision)); assert.match(result.error.message, pattern);
};

test('a supervision record is optional and is kept only with rounds or photos', () => {
  const f = fixture();
  assert.equal(f.save('teacher').content.supervision, undefined, 'older works and works without supervision have none');
  assert.equal(f.save('teacher', { supervision: { isPublic: true, rounds: [] } }).content.supervision, undefined);
  const saved = f.save('teacher', { supervision: { rounds: [round(), round({ roundNo: '2', date: '2026-12-01', change: ' ลดเวลาบรรยาย ' })] } }).content.supervision;
  assert.equal(saved.isPublic, false, 'private until the owner allows it');
  assert.deepEqual(saved.rounds.map(r => [r.roundNo, r.date, r.supervisors, r.change]), [[1, '2026-11-20', 'ศน.สมศรี ใจดี', ''], [2, '2026-12-01', 'ศน.สมศรี ใจดี', 'ลดเวลาบรรยาย']]);
  assert.deepEqual(Object.keys(saved.rounds[0]).sort(), ['change', 'date', 'focus', 'result', 'roundNo', 'strengths', 'supervisors']);
  const photosOnly = f.save('teacher', { attachments: [...f.content.attachments, photo('p1')] }).content.supervision;
  assert.deepEqual(JSON.parse(JSON.stringify(photosOnly)), { isPublic: false, rounds: [] });
});

test('each round needs its number, a real past date, the supervisors and the focus', () => {
  const f = fixture();
  for (const field of ['date', 'supervisors', 'focus']) fails(f, { rounds: [round({ [field]: '  ' })] }, /กรุณากรอก/);
  for (const roundNo of ['', '0', '100', '1.5', 'สอง']) fails(f, { rounds: [round({ roundNo })] }, /ครั้งที่/);
  for (const date of ['2026-02-30', '2569-11-20', '20/11/2569', '1999-12-31']) fails(f, { rounds: [round({ date })] }, /วันที่นิเทศไม่ถูกต้อง/);
  const later = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  fails(f, { rounds: [round({ date: later })] }, /ไม่เกินวันนี้/);
  fails(f, { rounds: [round({ focus: 'ก'.repeat(1001) })] }, /ยาวเกิน 1000/);
  fails(f, { rounds: [round({ supervisors: 'ก'.repeat(301) })] }, /ยาวเกิน 300/);
  fails(f, { rounds: Array.from({ length: maxSupervisionRounds + 1 }, (_, i) => round({ roundNo: i + 1 })) }, /ไม่เกิน 6 ครั้ง/);
  fails(f, { rounds: 'ครั้งที่ 1' }, /ข้อมูลการนิเทศไม่ถูกต้อง/);
  fails(f, { rounds: [] }, /ประเภทหลักฐาน/, [...f.content.attachments, { ...photo('x'), category: 'OTHER' }]);
  assert.equal(f.save('teacher', { supervision: { rounds: [round({ date: todayIso() })] } }).content.supervision.rounds.length, 1, 'today is allowed');
});

test('supervision photos never count as the evidence a work must have', () => {
  const f = fixture();
  const media = f.save('teacher', { attachments: [f.content.attachments[0], photo('p1')] });
  const refused = f.call('workflow', { id: media.id, versionId: media.versionId, command: 'SUBMIT_SCHOOL', comment: '' }, 'teacher');
  assert.equal(refused.ok, false); assert.match(refused.error.message, /แผนการสอนและสื่อ/);
  const research = f.save('teacher', { workType: 'research', attachments: [photo('p1')] });
  const alsoRefused = f.call('workflow', { id: research.id, versionId: research.versionId, command: 'SUBMIT_SCHOOL', comment: '' }, 'teacher');
  assert.equal(alsoRefused.ok, false); assert.match(alsoRefused.error.message, /อย่างน้อย 1 รายการ/);
});

test('the public page leaves out a private supervision record and its photos, but reviewers see them', () => {
  const f = fixture();
  const work = f.save('teacher', { attachments: [...f.content.attachments, photo('p1')], supervision: { isPublic: false, rounds: [round()] } });
  const seen = f.ok('getWork', { id: work.id }, 'checker');
  assert.equal(seen.content.supervision.rounds[0].supervisors, 'ศน.สมศรี ใจดี'); assert.equal(seen.content.attachments.length, 3);
  f.publish(work, 'teacher');
  const stored = JSON.parse(f.rows('WORKS')[0].PublishedJson);
  assert.equal(stored.supervision, undefined); assert.deepEqual(stored.attachments.map(a => a.category), ['PLAN', 'MEDIA']);
  const shown = f.ok('publicWork', { id: work.id });
  assert.equal(shown.content.supervision, undefined); assert.equal(JSON.stringify(shown).includes('สมศรี'), false);
});

test('a published supervision record shows its rounds and only the photos the owner allowed', () => {
  const f = fixture();
  const work = f.save('teacher', { attachments: [...f.content.attachments, photo('p1'), photo('p2', false)], supervision: { isPublic: true, rounds: [round()] } });
  f.publish(work, 'teacher');
  const shown = f.ok('publicWork', { id: work.id }).content;
  assert.equal(shown.supervision.isPublic, true); assert.equal(shown.supervision.rounds[0].focus, 'การใช้คำถามกระตุ้นการคิด');
  assert.deepEqual(shown.attachments.map(a => a.id), ['PLAN', 'MEDIA', 'p1']);
});

test('uploads accept the supervision group, and the version names the release', () => {
  const services = source('WorkService.gs') + source('FileService.gs');
  assert.doesNotMatch(services, /\['PLAN', 'MEDIA', 'STUDENT', 'EVIDENCE'\]\.indexOf/);
  assert.equal(services.match(/DETWIL_ATTACHMENT_KEYS\.indexOf\(payload\.category\)/g).length, 2);
  assert.match(source('Config.gs'), /DETWIL\.VERSION = '0\.15\.0-reviewers';/);
  assert.match(source('WorkService.gs'), /DETWIL_SUPERVISION_MAX = 6;/);
});

test('dates typed in the Buddhist era are kept in the Christian era and shown in Thai', () => {
  assert.equal(gregorianDate('2569-11-20'), '2026-11-20'); assert.equal(gregorianDate('2026-11-20'), '2026-11-20'); assert.equal(gregorianDate(''), '');
  assert.equal(thaiDate('2026-11-20'), '20 พฤศจิกายน 2569');
  for (const value of ['', '2026-02-30', '20/11/2569']) assert.equal(thaiDate(value), '');
  assert.equal(todayIso(new Date('2026-12-16T18:30:00Z')).length, 10);
  assert.deepEqual(newRound([]).roundNo, 1); assert.equal(newRound([round({ roundNo: '3' }), round({ roundNo: 1 })]).roundNo, 4);
});

test('the work page shows the supervision part to everyone only when it is published', () => {
  const content = { attachments: [photo('p1'), { id: 'm', category: 'MEDIA', title: 'm', url: 'https://example.org/m', isPublic: true }], supervision: { isPublic: false, rounds: [round()] } };
  assert.equal(supervisionView(content, false), null);
  assert.deepEqual(supervisionView(content, true).files.map(a => a.id), ['p1']);
  assert.equal(supervisionView({ ...content, supervision: { ...content.supervision, isPublic: true } }, false).rounds.length, 1);
  assert.equal(supervisionView({ attachments: [] }, true), null);
  const view = page('components/WorkView.tsx'); const studio = page('components/Studio.tsx');
  assert.match(view, /supervisionView\(c, preview\)/); assert.match(view, /ไม่เผยแพร่สาธารณะ/);
  assert.match(studio, /content\.attachments\.some\(\(item\) => !isSupervisionFile\(item\)\)/, 'supervision photos alone do not open the file part of an own website');
  assert.match(studio, /part\("work-supervision", "ข้อมูลการนิเทศ"/);
});
