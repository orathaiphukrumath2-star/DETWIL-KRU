import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { embedOf, linkHost } from '../lib/embed.ts';
import { blockedExtensions, driveImageUrl, fileTypes, officeMimes } from '../lib/files.ts';
import { inWorkGroup, sectionList, updateWorkCounts, viewerGroups } from '../lib/presentation.ts';
import { categoryLabelsFor, subjectGroups, subjectTags } from '../lib/works.ts';

const source = name => readFileSync(new URL('../../apps-script/' + name, import.meta.url), 'utf8');
const same = (left, right, message) => assert.deepEqual(JSON.parse(JSON.stringify(left)), JSON.parse(JSON.stringify(right)), message);

function fixture() {
  const tables = { WORKS: [], FILES: [], REVIEWS: [], RECORD_VERSIONS: [], WORKFLOW_LOG: [], SETTINGS: [], SCHOOLS: [{ SchoolID: 's1', SchoolName: 'ท่าบ่อ', Status: 'ACTIVE' }, { SchoolID: 'office', SchoolName: 'สพม.หนองคาย', Status: 'ACTIVE' }] };
  const context = vm.createContext({ console, Date, JSON, Object, String, Number, Array, Error, Boolean, isFinite,
    DETWIL: { SHEET_SCHEMAS: {}, PROPERTY_KEYS: {} },
    DETWIL_bool: x => x === true || String(x).toUpperCase() === 'TRUE', DETWIL_uuid: randomUUID, DETWIL_nowIso: () => new Date().toISOString(),
    DETWIL_jsonSuccess: data => ({ ok: true, data }), DETWIL_jsonError: (code, message) => ({ ok: false, error: { code, message } }),
    DETWIL_readAll: table => tables[table],
    DETWIL_findFirstByField: (table, field, value) => { const row = tables[table]?.find(r => r[field] === value); return row ? structuredClone(row) : null; },
    Utilities: { DigestAlgorithm: {}, Charset: {}, computeDigest: (_a, value) => createHash('sha256').update(value).digest(), base64Encode: value => Buffer.from(value).toString('base64') },
  });
  for (const file of ['WorkService.gs', 'ReviewService.gs', 'LibraryService.gs', 'FileService.gs']) vm.runInContext(source(file), context);
  context.DETWIL_workWrite_ = (table, row, id) => { const index = id ? tables[table].findIndex(r => r[id] === row[id]) : -1; const clone = JSON.parse(JSON.stringify(row)); if (index >= 0) tables[table][index] = clone; else tables[table].push(clone); };
  const teacher = { UserID: 't1', DisplayName: 'Teacher', SchoolID: 's1', PrimaryRole: 'TEACHER' };
  const officer = { UserID: 'o1', DisplayName: 'Officer', SchoolID: 'office', PrimaryRole: 'TEACHER' };
  const link = (category, isPublic = true) => ({ id: category, category, title: category, url: 'https://example.org/' + category, isPublic });
  const base = { title: 'Work', subject: 'Math', gradeLevel: 'M1', semester: '1', academicYear: '2569', workType: 'media', attachments: [link('PLAN'), link('MEDIA')] };
  const save = (user, patch = {}) => context.DETWIL_saveWork_({ content: { ...base, ...patch } }, user);
  const flow = (work, command, user, comment = '') => context.DETWIL_workflow_({ id: work.id, versionId: work.versionId, command, comment }, user);
  return { context, tables, teacher, officer, link, save, flow };
}

test('the eight learning areas and learner development activities match on both sides', () => {
  const f = fixture();
  assert.equal(subjectGroups.length, 9); same(f.context.DETWIL_SUBJECT_GROUPS, subjectGroups);
  const work = f.save(f.teacher, { subjectGroup: 'กิจกรรมพัฒนาผู้เรียน', subject: 'ลูกเสือ' });
  assert.equal(work.content.subjectGroup, 'กิจกรรมพัฒนาผู้เรียน');
  assert.throws(() => f.save(f.teacher, { subjectGroup: 'อื่น ๆ' }), /กลุ่มสาระ/);
  // A draft from before this version can be saved, but a school cannot review it without the group.
  const old = f.save(f.teacher); assert.equal(old.content.subjectGroup, '');
  assert.throws(() => f.flow(old, 'SUBMIT_SCHOOL', f.teacher), /กลุ่มสาระ/);
  assert.equal(f.flow(work, 'SUBMIT_SCHOOL', f.teacher).approvalStatus, 'SCHOOL_PENDING');
});

test('the learning area comes before the subject everywhere', () => {
  const tags = (subjectGroup, subject, gradeLevel) => subjectTags({ subjectGroup, subject, gradeLevel });
  assert.deepEqual(tags('คณิตศาสตร์', 'คณิตศาสตร์พื้นฐาน', 'ม.1'), ['คณิตศาสตร์', 'คณิตศาสตร์พื้นฐาน', 'ม.1']);
  assert.deepEqual(tags('คณิตศาสตร์', 'คณิตศาสตร์', 'ม.1'), ['คณิตศาสตร์', 'ม.1']);
  assert.deepEqual(tags(undefined, 'ภาษาไทย', 'ม.2'), ['ภาษาไทย', 'ม.2'], 'works from before this version');
  assert.deepEqual(tags('', '', ''), [], 'district staff may leave all three blank');
  const studio = readFileSync(new URL('../components/Studio.tsx', import.meta.url), 'utf8');
  assert.ok(studio.indexOf('value={content.subjectGroup') > 0 && studio.indexOf('value={content.subjectGroup') < studio.indexOf('value={content.subject}'));
});

test('the public list can be filtered by learning area', () => {
  const f = fixture();
  for (const group of ['ศิลปะ', 'ภาษาไทย']) {
    const work = f.save(f.teacher, { subjectGroup: group }); const row = f.tables.WORKS.at(-1);
    Object.assign(row, { IsPublic: 'TRUE', PublishedVersionID: work.versionId, PublishedJson: row.ContentJson });
    for (const [from, to] of [['SCHOOL_PENDING', 'SCHOOL_APPROVED'], ['DISTRICT_PENDING', 'DISTRICT_APPROVED']]) f.tables.WORKFLOW_LOG.push({ RecordType: 'WORK', RecordID: work.id, VersionID: work.versionId, Action: 'APPROVE', FromApprovalStatus: from, ToApprovalStatus: to });
  }
  const list = group => f.context.DETWIL_workApi_('publicWorks', { group }, '').data;
  assert.equal(list('all').total, 2); assert.equal(list(undefined).total, 2);
  same(list('ศิลปะ').items.map(item => item.subjectGroup), ['ศิลปะ']);
});

test('district staff need one file or link of any kind and no class level; teachers keep their rules', () => {
  const f = fixture();
  const work = f.save(f.officer, { subject: '', gradeLevel: '', attachments: [f.link('STUDENT')], sections: [{ category: 'PLAN', hidden: true }] });
  assert.equal(work.content.gradeLevel, ''); assert.equal(work.content.schoolName, 'สพม.หนองคาย');
  assert.equal(work.content.sections.find(section => section.category === 'PLAN').hidden, true);
  const empty = f.save(f.officer, { attachments: [] });
  assert.throws(() => f.flow(empty, 'SUBMIT_SCHOOL', f.officer), /อย่างน้อย 1 รายการ/);
  let next = f.flow(work, 'SUBMIT_SCHOOL', f.officer);
  assert.throws(() => f.flow(next, 'APPROVE', { ...f.officer, PrimaryRole: 'SCHOOL_ADMIN' }), /ไม่มีสิทธิ์/, 'still cannot review their own work');
  next = f.flow(next, 'APPROVE', { UserID: 'r1', PrimaryRole: 'SCHOOL_ADMIN', SchoolID: 'office' });
  next = f.flow(f.flow(next, 'SUBMIT_DISTRICT', f.officer), 'APPROVE', { UserID: 'd1', PrimaryRole: 'SUPERVISOR' });
  assert.equal(f.flow(next, 'PUBLISH', f.officer).isPublic, true);

  for (const patch of [{ gradeLevel: '' }, { subject: '' }]) assert.throws(() => f.save(f.teacher, patch));
  assert.throws(() => f.save(f.teacher, { sections: [{ category: 'PLAN', hidden: true }] }), /ซ่อนหัวข้อ/);
  assert.throws(() => f.flow(f.save(f.teacher, { subjectGroup: 'ศิลปะ', attachments: [f.link('STUDENT')] }), 'SUBMIT_SCHOOL', f.teacher), /แผนการสอนและสื่อ/);
});

test('a district work with nothing public cannot be published', () => {
  const f = fixture(); const reviewer = { UserID: 'r1', PrimaryRole: 'SCHOOL_ADMIN', SchoolID: 'office' }; const district = { UserID: 'd1', PrimaryRole: 'SUPERVISOR' };
  const approve = work => f.flow(f.flow(f.flow(f.flow(work, 'SUBMIT_SCHOOL', f.officer), 'APPROVE', reviewer), 'SUBMIT_DISTRICT', f.officer), 'APPROVE', district);
  for (const patch of [{ attachments: [f.link('EVIDENCE', false)] }, { attachments: [f.link('EVIDENCE')], sections: [{ category: 'EVIDENCE', hidden: true }] }])
    assert.throws(() => f.flow(approve(f.save(f.officer, patch)), 'PUBLISH', f.officer), /อนุญาตเผยแพร่/);
});

test('the left menu counts and filters a member\'s own works by status', () => {
  const f = fixture(); const states = ['DRAFT', 'RETURNED', 'SCHOOL_PENDING', 'SCHOOL_APPROVED', 'DISTRICT_APPROVED'];
  for (const state of states) { f.save(f.teacher, { subjectGroup: 'ศิลปะ', title: state }); Object.assign(f.tables.WORKS.at(-1), { ApprovalStatus: state, IsPublic: state === 'DISTRICT_APPROVED' ? 'TRUE' : 'FALSE' }); }
  f.save(f.officer, {}); f.tables.WORKS.at(-1).ApprovalStatus = 'DISTRICT_PENDING';
  const mine = status => f.context.DETWIL_myWorks_(f.teacher, { status });
  same(mine('').counts, { all: 5, queue: 0, draft: 2, pending: 1, approved: 2, public: 1 });
  same(['', 'draft', 'pending', 'approved', 'public', 'unknown'].map(status => mine(status).total), [5, 2, 1, 2, 1, 5]);
  const reviewer = f.context.DETWIL_myWorks_({ UserID: 'd1', PrimaryRole: 'SUPERVISOR' }, { queue: true });
  assert.equal(reviewer.total, 1); assert.equal(reviewer.counts.queue, 1); assert.equal(reviewer.counts.all, 0);

  const item = (approvalStatus, isPublic = false) => ({ id: 'w', approvalStatus, isPublic });
  assert.equal(inWorkGroup(item('RETURNED'), 'draft'), true); assert.equal(inWorkGroup(item('DRAFT'), 'public'), false); assert.equal(inWorkGroup(item('DRAFT'), ''), true);
  const counts = { all: 1, draft: 1, pending: 0, approved: 0, public: 0, queue: 3 };
  assert.deepEqual(updateWorkCounts(counts, item('DRAFT'), item('SCHOOL_PENDING')), { ...counts, draft: 0, pending: 1 });
  assert.deepEqual(updateWorkCounts(counts, null, item('DRAFT')), { ...counts, all: 2, draft: 2 });
  assert.equal(updateWorkCounts(undefined, null, item('DRAFT')), undefined);
});

test('file types, blocked programs and previews are the same on both sides', () => {
  const { context } = fixture();
  same(context.DETWIL_FILE_TYPES, fileTypes); same([...context.DETWIL_FILE_BLOCKED].sort(), [...blockedExtensions].sort());
  same(Object.keys(context.DETWIL_FILE_CONVERT).sort(), [...new Set(officeMimes)].sort());
  for (const name of blockedExtensions) assert.equal(Object.hasOwn(fileTypes, name), false, name);
  assert.equal(context.DETWIL_fileMime_('งาน.xlsx'), fileTypes.xlsx); assert.equal(context.DETWIL_fileMime_('page.html'), 'application/octet-stream');
  for (const name of ['constructor', 'a.constructor', '__proto__', 'a.toString']) assert.equal(context.DETWIL_fileMime_(name), 'application/octet-stream', name);
});

test('links to Google, YouTube, Canva and direct files show in the page; other sites and unsafe URLs do not', () => {
  const id = '1AbC_def-0123456789xyz';
  const cases = {
    [`https://drive.google.com/file/d/${id}/view?usp=sharing`]: `https://drive.google.com/file/d/${id}/preview`,
    [`https://drive.google.com/open?id=${id}`]: `https://drive.google.com/file/d/${id}/preview`,
    [`https://drive.google.com/drive/u/0/folders/${id}?usp=sharing`]: `https://drive.google.com/embeddedfolderview?id=${id}#grid`,
    [`https://docs.google.com/document/d/${id}/edit?tab=t.0`]: `https://docs.google.com/document/d/${id}/preview`,
    [`https://docs.google.com/document/u/0/d/${id}/edit`]: `https://docs.google.com/document/d/${id}/preview`,
    [`https://docs.google.com/presentation/d/${id}/edit#slide=id.p`]: `https://docs.google.com/presentation/d/${id}/embed`,
    [`https://docs.google.com/spreadsheets/d/${id}/edit?gid=0`]: `https://docs.google.com/spreadsheets/d/${id}/preview`,
    [`https://docs.google.com/forms/d/e/${id}/viewform`]: `https://docs.google.com/forms/d/e/${id}/viewform?embedded=true`,
    'https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=3s': 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
    'https://youtu.be/aqz-KE-bpKQ?si=x': 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
    'https://m.youtube.com/shorts/aqz-KE-bpKQ': 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
    'https://www.canva.com/design/DAGabcdef12/AbCdEf_1234567/edit?utm_content=x': 'https://www.canva.com/design/DAGabcdef12/AbCdEf_1234567/view?embed',
    'https://vimeo.com/76979871': 'https://player.vimeo.com/video/76979871',
    'https://example.org/plan.pdf': 'https://docs.google.com/gview?embedded=true&url=https%3A%2F%2Fexample.org%2Fplan.pdf',
  };
  for (const [link, src] of Object.entries(cases)) assert.equal(embedOf(link)?.src, src, link);
  assert.deepEqual([embedOf('https://example.org/a/photo.JPG')?.kind, embedOf('https://example.org/a/photo.JPG')?.src], ['image', 'https://example.org/a/photo.JPG']);
  for (const link of ['https://example.org/', 'http://youtu.be/aqz-KE-bpKQ', 'javascript:alert(1)', 'https://user:pass@drive.google.com/file/d/' + id, 'https://drive.google.com.evil.example/file/d/' + id, 'https://evil.example/?https://youtu.be/aqz-KE-bpKQ', 'https://youtube.com/watch?v="><script>', 'https://drive.google.com/open?id=../../x', 'https://forms.gle/abc', 'not a link', '']) assert.equal(embedOf(link), null, link);
  assert.equal(linkHost('https://www.example.org/x'), 'example.org'); assert.equal(linkHost('bad'), '');
  assert.equal(driveImageUrl(id, 900), `https://drive.google.com/thumbnail?id=${id}&sz=w900`); assert.equal(driveImageUrl('x"y', 900), '');
});

test('neighbouring photos share one gallery and other files keep their own viewer, in order', () => {
  const items = ['doc', 'p1', 'p2', 'p3', 'p4', 'sheet', 'p5'].map(id => ({ id }));
  const groups = viewerGroups(items, item => item.id.startsWith('p'));
  assert.deepEqual(groups.map(group => [group.gallery, group.items.map(item => item.id).join()]), [[false, 'doc'], [true, 'p1,p2,p3,p4'], [false, 'sheet'], [true, 'p5']]);
  assert.deepEqual(viewerGroups([], () => true), []);
});

test('a photo that failed before the page was ready is loaded again so its fallback can run', () => {
  const gallery = readFileSync(new URL('../components/PhotoGallery.tsx', import.meta.url), 'utf8');
  assert.match(gallery, /<img\s+ref=\{image\}\s+src=\{small\}/, 'the photo in the grid carries the ref');
  assert.match(gallery, /if \(element\?\.complete && element\.naturalWidth === 0\) element\.src = small;\s*\}, \[small\]\);/, 'a broken photo is asked for again after hydration');
  assert.match(gallery, /onError=\{\(\) =>\s*shared\.small \? setSharedFailed\(true\) : setBroken\(true\)\s*\}/, 'the second failure still switches to the checked file route');
});

test('district headings do not name lesson plans and may be hidden', () => {
  assert.doesNotMatch(Object.values(categoryLabelsFor('สพม.หนองคาย')).join(), /แผนการจัดการเรียนรู้|ผู้เรียน/);
  assert.match(categoryLabelsFor('ท่าบ่อ').PLAN, /แผนการจัดการเรียนรู้/);
  assert.deepEqual(Object.keys(categoryLabelsFor('สพม.หนองคาย')).sort(), sectionList().map(section => section.category).sort());
  assert.equal(sectionList([{ category: 'PLAN', title: '', hidden: true }], [])[0].hidden, true);
});

test('the studio has one left menu in place of tabs', () => {
  const studio = readFileSync(new URL('../components/Studio.tsx', import.meta.url), 'utf8');
  assert.match(studio, /<StudioSidebar/); assert.doesNotMatch(studio, /studio-tabs/);
  for (const label of ['สร้างชุดผลงานใหม่', 'ฉบับร่าง / รอแก้ไข', 'อยู่ระหว่างตรวจ', 'เผยแพร่แล้ว', 'รอฉันตรวจ', 'โรงเรียนและผู้ใช้', 'บัญชีและบทบาท', 'ออกจากระบบ']) assert.match(studio, new RegExp(label), label);
});
