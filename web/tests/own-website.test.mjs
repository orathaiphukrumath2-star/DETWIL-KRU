import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { moveSection, pageSections, safeLink, presentation, sectionKeys, workColors, workThemes } from '../lib/presentation.ts';
import { categoryLabelsFor, isFileOnly, workTypes } from '../lib/works.ts';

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
  for (const file of ['WorkService.gs', 'ReviewService.gs', 'LibraryService.gs', 'FileService.gs']) vm.runInContext(readFileSync(new URL('../../apps-script/' + file, import.meta.url), 'utf8'), context);
  context.DETWIL_workWrite_ = (table, row, id) => { const index = id ? tables[table].findIndex(r => r[id] === row[id]) : -1; const clone = JSON.parse(JSON.stringify(row)); if (index >= 0) tables[table][index] = clone; else tables[table].push(clone); };
  const teacher = { UserID: 't1', DisplayName: 'Teacher', SchoolID: 's1', PrimaryRole: 'TEACHER' };
  const officer = { UserID: 'o1', DisplayName: 'Officer', SchoolID: 'office', PrimaryRole: 'TEACHER' };
  const base = { title: 'Work', subjectGroup: 'ศิลปะ', subject: 'Art', gradeLevel: 'M1', semester: '1', academicYear: '2569', workType: 'media', attachments: [], siteMode: 'own', siteUrl: 'https://sites.google.com/view/art', siteParts: ['MEDIA', 'PLAN'] };
  const save = (user, patch = {}, work) => context.DETWIL_saveWork_({ id: work?.id, versionId: work?.versionId, content: { ...base, ...patch } }, user);
  const flow = (work, command, user) => context.DETWIL_workflow_({ id: work.id, versionId: work.versionId, command, comment: '' }, user);
  const approveAll = (work, owner, school) => flow(flow(flow(flow(work, 'SUBMIT_SCHOOL', owner), 'APPROVE', { UserID: 'r1', PrimaryRole: 'SCHOOL_ADMIN', SchoolID: school }), 'SUBMIT_DISTRICT', owner), 'APPROVE', { UserID: 'd1', PrimaryRole: 'SUPERVISOR' });
  return { context, tables, teacher, officer, save, flow, approveAll };
}

test('a teacher with a complete website submits and publishes its link without attaching files', () => {
  const f = fixture(); const work = f.save(f.teacher);
  assert.deepEqual([...work.content.siteParts], ['PLAN', 'MEDIA'], 'kept in page order');
  const published = f.flow(f.approveAll(work, f.teacher, 's1'), 'PUBLISH', f.teacher);
  assert.equal(published.isPublic, true);
  const page = f.context.DETWIL_publicProjection_(f.tables.WORKS[0]).content;
  assert.equal(page.siteMode, 'own'); assert.equal(page.siteUrl, 'https://sites.google.com/view/art'); assert.equal(page.attachments.length, 0);
});

test('the website must be confirmed to hold a plan and media before a school reviews it', () => {
  const f = fixture();
  for (const siteParts of [[], ['PLAN'], ['MEDIA', 'STUDENT'], undefined, 'PLAN,MEDIA'])
    assert.throws(() => f.flow(f.save(f.teacher, { siteParts }), 'SUBMIT_SCHOOL', f.teacher), /แผนการสอนและสื่อครบ/);
  assert.equal(f.flow(f.save(f.officer, { siteParts: [], subjectGroup: '', subject: '', gradeLevel: '' }), 'SUBMIT_SCHOOL', f.officer).approvalStatus, 'SCHOOL_PENDING', 'district staff need only the link');
});

test('website links follow the same safety rule as other links', () => {
  const f = fixture();
  for (const siteUrl of ['', undefined, 'http://example.org', 'javascript:alert(1)', 'https://user:pass@example.org', 'https://example.org/a b', 'x'.repeat(2001)]) {
    assert.throws(() => f.save(f.teacher, { siteUrl }), Error, String(siteUrl)); 
    assert.equal(safeLink(siteUrl === 'https://example.org/a b' ? '' : siteUrl), '');
  }
  assert.throws(() => f.save(f.teacher, { siteMode: 'evil' }), /วิธีทำเว็บ/);
  assert.equal(safeLink('https://example.org/a?b=1'), 'https://example.org/a?b=1');
});

test('works built by the system keep their rules, and changing the way keeps attached files', () => {
  const f = fixture(); const link = category => ({ id: category, category, title: category, url: 'https://example.org/' + category, isPublic: true });
  const old = f.save(f.teacher, { siteMode: undefined, siteParts: ['PLAN', 'MEDIA'] });
  assert.equal(old.content.siteMode, 'system'); assert.equal(old.content.siteUrl, '', 'the link is kept only for an own website'); assert.equal(old.content.siteParts.length, 0);
  assert.throws(() => f.flow(old, 'SUBMIT_SCHOOL', f.teacher), /ประเภทละ 1 รายการ/, 'a link field cannot replace attached evidence');
  const built = f.save(f.teacher, { siteMode: 'system', attachments: [link('PLAN'), link('MEDIA')] }, old);
  const own = f.save(f.teacher, { attachments: built.content.attachments, sections: [{ category: 'PLAN', hidden: true }] }, built);
  assert.equal(own.content.attachments.length, 2); assert.equal(own.content.sections.find(section => section.category === 'PLAN').hidden, true);
  assert.throws(() => f.save(f.teacher, { siteMode: 'system', attachments: own.content.attachments, sections: own.content.sections }, own), /ซ่อนหัวข้อ/);
});

test('changing the link after approval needs a new review', () => {
  const f = fixture(); const approved = f.approveAll(f.save(f.teacher), f.teacher, 's1');
  f.flow(approved, 'PUBLISH', f.teacher);
  const changed = f.save(f.teacher, { siteUrl: 'https://example.org/other' }, approved);
  assert.equal(changed.approvalStatus, 'DRAFT'); assert.throws(() => f.flow(changed, 'PUBLISH', f.teacher), /ก่อนเผยแพร่/);
  assert.equal(f.context.DETWIL_publicProjection_(f.tables.WORKS[0]).content.siteUrl, 'https://sites.google.com/view/art');
});

test('themes and colors are the same on both sides', () => {
  const { context } = fixture();
  assert.deepEqual([...context.DETWIL_WORK_THEMES].sort(), workThemes.map(theme => theme.code).sort());
  assert.deepEqual([...context.DETWIL_WORK_COLORS].sort(), workColors.map(color => color.code).sort());
  assert.equal(presentation().theme.code, 'classic', 'older works without a theme keep the plain one');
  // White cover text needs 4.5:1 on the first two gradient colors.
  const light = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const { code, cover } of workColors) for (const hex of cover.slice(0, 2)) assert.ok(1.05 / (light(hex) + 0.05) >= 4.5, code + ' ' + hex);
});

test('a new work asks how the website is made before showing the form', () => {
  const studio = readFileSync(new URL('../components/Studio.tsx', import.meta.url), 'utf8');
  assert.match(studio, /<SiteModePicker/); assert.match(studio, /modeChosen = Boolean\(selected \|\| content\.siteMode\)/);
  const options = readFileSync(new URL('../components/SiteOptions.tsx', import.meta.url), 'utf8');
  for (const text of ['ให้ระบบสร้างเว็บให้', 'มีเว็บผลงานของตัวเองแล้ว']) assert.match(options, new RegExp(text));
});

test('research and Best Practice need only the work file, or only the link of an own website', () => {
  const f = fixture(); const link = (category, isPublic = true) => ({ id: category, category, title: category, url: 'https://example.org/' + category, isPublic });
  for (const workType of ['research', 'bestpractice']) for (const [user, school] of [[f.teacher, 's1'], [f.officer, 'office']]) {
    const system = { workType, siteMode: 'system' };
    assert.throws(() => f.flow(f.save(user, system), 'SUBMIT_SCHOOL', user), /อย่างน้อย 1 รายการ/, 'nothing attached');
    const work = f.save(user, { ...system, attachments: [link('MEDIA')] });
    assert.equal(f.flow(f.approveAll(work, user, school), 'PUBLISH', user).isPublic, true);
    const own = f.save(user, { workType, siteParts: [] });
    assert.equal(f.flow(f.approveAll(own, user, school), 'PUBLISH', user).isPublic, true);
    for (const patch of [{ attachments: [link('MEDIA', false)] }, { attachments: [link('MEDIA')], sections: [{ category: 'MEDIA', hidden: true }] }])
      assert.throws(() => f.flow(f.approveAll(f.save(user, { ...system, ...patch }), user, school), 'PUBLISH', user), /อนุญาตเผยแพร่ไฟล์หรือลิงก์/);
  }
  for (const workType of ['media', 'classroom']) {
    assert.throws(() => f.flow(f.save(f.teacher, { workType, siteMode: 'system', attachments: [link('MEDIA')] }), 'SUBMIT_SCHOOL', f.teacher), /แผนการสอนและสื่อ/, workType);
    assert.throws(() => f.flow(f.save(f.teacher, { workType, siteParts: ['MEDIA'] }), 'SUBMIT_SCHOOL', f.teacher), /แผนการสอนและสื่อครบ/, workType);
  }
});

test('changing the type to or from research applies the rule of the new type', () => {
  const f = fixture(); const link = category => ({ id: category, category, title: category, url: 'https://example.org/' + category, isPublic: true });
  const research = f.save(f.teacher, { workType: 'research', siteMode: 'system', attachments: [link('PLAN')] });
  const media = f.save(f.teacher, { workType: 'media', siteMode: 'system', attachments: [link('PLAN')] }, research);
  assert.throws(() => f.flow(media, 'SUBMIT_SCHOOL', f.teacher), /ประเภทละ 1 รายการ/);
  const again = f.save(f.teacher, { workType: 'research', siteMode: 'system', attachments: [link('PLAN')] }, media);
  assert.equal(f.flow(again, 'SUBMIT_SCHOOL', f.teacher).approvalStatus, 'SCHOOL_PENDING', 'a file kept from another heading still counts');
});

test('the single file group is called the work file in the form and on the page', () => {
  assert.deepEqual(workTypes.filter(isFileOnly), ['research', 'bestpractice']); assert.equal(isFileOnly(undefined), false);
  assert.deepEqual(JSON.parse(JSON.stringify(fixture().context.DETWIL_FILE_ONLY_TYPES)), workTypes.filter(isFileOnly), 'the same list on the server');
  for (const school of ['ท่าบ่อ', 'สพม.หนองคาย']) { assert.equal(categoryLabelsFor(school, 'research').MEDIA, 'ไฟล์ผลงาน'); assert.notEqual(categoryLabelsFor(school, 'media').MEDIA, 'ไฟล์ผลงาน'); }
  const page = pageSections({ attachments: [{ id: 'a', category: 'MEDIA' }] }, false, categoryLabelsFor('ท่าบ่อ', 'bestpractice'), []);
  assert.deepEqual(page.map(section => section.label), ['ไฟล์ผลงาน']);
  // Moving steps over the headings that the form leaves out.
  assert.deepEqual(moveSection(undefined, 'EVIDENCE', -1, [], ['MEDIA', 'EVIDENCE']).map(section => section.category), ['PLAN', 'EVIDENCE', 'STUDENT', 'MEDIA']);
  assert.deepEqual(moveSection(undefined, 'MEDIA', -1, [], ['MEDIA']).map(section => section.category), sectionKeys);
});
