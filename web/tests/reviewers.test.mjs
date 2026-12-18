import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixture, page, same } from './google-sheets.mjs';

const fails = (f, code, action, payload, who) => {
  const result = f.call(action, payload, who);
  assert.equal(result.ok, false, JSON.stringify(result));
  assert.equal(result.error.code, code, JSON.stringify(result));
  return result.error.message;
};
const toSchool = (f, patch) => { const work = f.save('teacher', patch); f.flow(work, 'SUBMIT_SCHOOL', 'teacher'); return work; };
const toDistrict = (f, patch) => { const work = toSchool(f, patch); f.flow(work, 'APPROVE', 'checker'); f.flow(work, 'SUBMIT_DISTRICT', 'teacher'); return work; };
const item = (data, work) => data.items.find(entry => entry.id === work.id);

test('a work waits at a level until as many reviewers as the administrators set have approved it', () => {
  const f = fixture();
  f.account('supervisor2', 'SUPERVISOR', '', 'ศน.สอง');
  for (const who of ['supervisor', 'checker', 'teacher']) fails(f, 'FORBIDDEN', 'reviewData', {}, who);
  fails(f, 'FORBIDDEN', 'reviewSettings', { level: 'DISTRICT', count: 2 }, 'supervisor');
  same(f.ok('reviewData', {}, 'admin').defaults, { SCHOOL: 1, DISTRICT: 1 });
  fails(f, 'VALIDATION', 'reviewSettings', { level: 'DISTRICT', count: 4 }, 'area');
  fails(f, 'VALIDATION', 'reviewSettings', { level: 'DISTRICT', count: '' }, 'area');
  fails(f, 'VALIDATION', 'reviewSettings', { level: 'BOTH', count: 2 }, 'area');
  same(f.ok('reviewSettings', { level: 'DISTRICT', count: 2 }, 'area').defaults, { SCHOOL: 1, DISTRICT: 2 });
  const setting = f.rows('SETTINGS').find(row => row.SettingKey === 'REVIEWERS:DISTRICT');
  assert.equal(String(setting.SettingValue), '2'); assert.equal(setting.UpdatedBy, 'area');

  const work = toDistrict(f);
  const first = f.ok('workflow', { id: work.id, versionId: work.versionId, command: 'APPROVE', comment: '', includeHistory: true }, 'supervisor');
  assert.equal(first.approvalStatus, 'DISTRICT_PENDING', 'one of two reviewers does not move it on');
  same(first.review, { level: 'DISTRICT', approved: 1, required: 2, mine: true });
  assert.match(fails(f, 'INVALID_STATE', 'workflow', { id: work.id, versionId: work.versionId, command: 'APPROVE', comment: '' }, 'supervisor'), /รับรองผลงานนี้แล้ว/);
  fails(f, 'INVALID_STATE', 'workflow', { id: work.id, versionId: work.versionId, command: 'PUBLISH', comment: '' }, 'teacher');

  // The reviewer who approved has nothing left to do; the other one still has it in the queue.
  assert.equal(f.ok('myWorks', { queue: true }, 'supervisor').total, 0);
  const other = f.ok('myWorks', { queue: true }, 'supervisor2');
  assert.equal(other.total, 1);
  same(other.items[0].review, { level: 'DISTRICT', approved: 1, required: 2, mine: false });
  same(f.ok('myWorks', {}, 'teacher').items[0].review, { level: 'DISTRICT', approved: 1, required: 2, mine: false });

  const done = f.ok('workflow', { id: work.id, versionId: work.versionId, command: 'APPROVE', comment: '' }, 'supervisor2');
  assert.equal(done.approvalStatus, 'DISTRICT_APPROVED');
  assert.equal(done.review, undefined);
  f.flow(work, 'PUBLISH', 'teacher');
  assert.equal(f.ok('publicWorks', {}).total, 1);
});

test('an administrator approves several works on behalf of reviewers, after at least one other reviewer', () => {
  const f = fixture();
  f.account('checker2', 'SCHOOL_ADMIN', 's1', 'ครูตรวจสอง');
  f.ok('reviewSettings', { level: 'DISTRICT', count: 3 }, 'admin');
  const waiting = toDistrict(f, { title: 'ยังไม่มีใครตรวจ' });
  const started = toDistrict(f, { title: 'ตรวจแล้วหนึ่งคน' });
  f.flow(started, 'APPROVE', 'supervisor');
  const school = f.save('teacher', { title: 'สองคนที่โรงเรียน' });
  f.ok('reviewSettings', { id: school.id, level: 'SCHOOL', count: 2 }, 'area');
  f.flow(school, 'SUBMIT_SCHOOL', 'teacher');
  f.flow(school, 'APPROVE', 'checker');

  const data = f.ok('reviewData', {}, 'area');
  same(data.items.map(entry => entry.title), ['ยังไม่มีใครตรวจ', 'ตรวจแล้วหนึ่งคน', 'สองคนที่โรงเรียน'], 'the longest waiting first');
  const before = item(data, school);
  assert.equal(before.level, 'SCHOOL'); assert.equal(before.required, 2); assert.equal(before.approved, 1);
  assert.equal(before.custom, true); assert.equal(before.reviewers, 2, 'the two reviewers of the school');
  assert.equal(before.canApprove, true); assert.equal(before.approvers[0].name, 'checker');
  assert.equal(item(data, waiting).canApprove, false);
  assert.equal(item(data, waiting).reviewers, 3, 'everyone at the district but the owner');
  assert.equal(item(data, started).custom, false);

  // Nothing is written unless every chosen work can be approved.
  const pick = work => ({ id: work.id, versionId: work.versionId });
  assert.match(fails(f, 'INVALID_STATE', 'reviewApprove', { items: [pick(started), pick(waiting)] }, 'area'), /ยังไม่มีใครตรวจ/);
  fails(f, 'CONFLICT', 'reviewApprove', { items: [{ id: started.id, versionId: 'old' }] }, 'area');
  fails(f, 'VALIDATION', 'reviewApprove', { items: [pick(started), pick(started)] }, 'area');
  fails(f, 'VALIDATION', 'reviewApprove', { items: [] }, 'area');
  fails(f, 'VALIDATION', 'reviewApprove', { items: Array.from({ length: 51 }, () => pick(started)) }, 'area');
  fails(f, 'FORBIDDEN', 'reviewApprove', { items: [pick(started)] }, 'supervisor');
  assert.equal(item(f.ok('reviewData', {}, 'area'), started).approved, 1);

  const result = f.ok('reviewApprove', { items: [pick(started), pick(school)], comment: 'ศน.ติดราชการ' }, 'area');
  assert.equal(result.approved, 2);
  same(result.items.map(entry => entry.title), ['ยังไม่มีใครตรวจ']);
  const opened = f.ok('getWork', { id: started.id }, 'teacher');
  assert.equal(opened.approvalStatus, 'DISTRICT_APPROVED');
  assert.equal(opened.history.at(-1).action, 'ADMIN_APPROVE');
  assert.equal(opened.history.at(-1).comment, 'อนุมัติแทนผู้ตรวจ: รับรองแล้ว 1 จาก 3 คน · ศน.ติดราชการ');
  assert.equal(f.ok('getWork', { id: school.id }, 'teacher').approvalStatus, 'SCHOOL_APPROVED');
  assert.equal(f.rows('REVIEWS').filter(row => row.Decision === 'ADMIN_APPROVE').length, 2);
  f.flow(started, 'PUBLISH', 'teacher');
  same(f.ok('publicWorks', {}).items.map(work => work.title), ['ตรวจแล้วหนึ่งคน']);

  // Going back to the level's number.
  const again = f.save('teacher', { title: 'กลับไปใช้ค่ากลาง' });
  f.ok('reviewSettings', { id: again.id, level: 'SCHOOL', count: 3 }, 'area');
  f.ok('reviewSettings', { id: again.id, level: 'SCHOOL', count: '' }, 'area');
  f.flow(again, 'SUBMIT_SCHOOL', 'teacher');
  assert.equal(f.flow(again, 'APPROVE', 'checker').approvalStatus, 'SCHOOL_APPROVED');
});

test('an administrator does not approve on the strength of their own review alone, and a new round starts empty', () => {
  const f = fixture();
  f.ok('reviewSettings', { level: 'DISTRICT', count: 2 }, 'admin');
  const work = toDistrict(f);
  f.flow(work, 'APPROVE', 'area');
  const pick = [{ id: work.id, versionId: work.versionId }];
  assert.match(fails(f, 'INVALID_STATE', 'reviewApprove', { items: pick }, 'area'), /ผู้ตรวจคนอื่น/);
  assert.equal(item(f.ok('reviewData', {}, 'area'), work).canApprove, false);
  assert.equal(item(f.ok('reviewData', {}, 'admin'), work).canApprove, true);

  // Taking it back and sending it again asks every reviewer again.
  f.flow(work, 'WITHDRAW', 'teacher');
  f.flow(work, 'SUBMIT_DISTRICT', 'teacher');
  assert.equal(item(f.ok('reviewData', {}, 'admin'), work).approved, 0);
  assert.equal(f.ok('myWorks', { queue: true }, 'area').total, 1);

  // A return from any one reviewer still sends it back at once.
  f.flow(work, 'APPROVE', 'supervisor');
  assert.equal(f.ok('workflow', { id: work.id, versionId: work.versionId, command: 'RETURN', comment: 'แก้ชื่อเรื่อง' }, 'area').approvalStatus, 'RETURNED');
});

test('district administrators find the reviewer page in the menu, and reviewers see how many approved', () => {
  const route = page('app/api/works/route.ts');
  for (const action of ['reviewData', 'reviewSettings', 'reviewApprove']) assert.match(route, new RegExp(`"${action}",`), action);
  const studio = page('components/Studio.tsx');
  assert.match(studio, /\.\.\.\(\["SUPER_ADMIN", "AREA_ADMIN"\]\.includes\(user\?\.role \|\| ""\)\s*\? \[\s*\{\s*id: "reviews",\s*label: "ผู้ตรวจและอนุมัติแทน",/, 'only the two administrator roles');
  assert.match(studio, /<ReviewControl\s+onOpen=/);
  assert.match(studio, /ADMIN_APPROVE: "อนุมัติแทนผู้ตรวจ"/);
  assert.match(studio, /!owner && pending && !selected\.review\?\.mine && \(\s*<div className="review-actions">/, 'no second approval from the same reviewer');
  const control = page('components/ReviewControl.tsx');
  assert.match(control, /api<ReviewData>\("reviewApprove", \{/);
  assert.match(control, /window\.confirm\(/, 'asks before approving on behalf of reviewers');
  assert.match(control, /disabled=\{busy \|\| !item\.canApprove\}/, 'only works another reviewer approved can be ticked');
});
