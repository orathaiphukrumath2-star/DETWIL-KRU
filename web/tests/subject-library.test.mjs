import assert from 'node:assert/strict';
import { test } from 'node:test';
import { subjectGroups } from '../lib/works.ts';
import { fixture, page, same } from './google-sheets.mjs';

test('the public list filters by grade and semester and counts each learning area, grade and semester', () => {
  const f = fixture();
  const published = patch => f.publish(f.save('teacher', patch), 'teacher');
  published({ title: 'แรง ม.4', gradeLevel: 'ม.4', semester: '1' });
  published({ title: 'แรง ม.5', gradeLevel: 'ม.5', semester: '2' });
  published({ title: 'เศษส่วน', subjectGroup: 'คณิตศาสตร์', subject: 'คณิตศาสตร์พื้นฐาน', gradeLevel: 'ม.1', semester: 'all' });
  published({ title: 'ลูกเสือ', subjectGroup: 'กิจกรรมพัฒนาผู้เรียน', subject: 'ลูกเสือ', gradeLevel: 'ม.1', semester: '1', academicYear: '2568' });
  f.save('teacher', { title: 'ยังไม่เผยแพร่', gradeLevel: 'ม.6' });

  const all = f.ok('publicWorks', {});
  assert.equal(all.total, 4); assert.equal(all.size, 20);
  same(all.groups, { 'วิทยาศาสตร์และเทคโนโลยี': 2, 'คณิตศาสตร์': 1, 'กิจกรรมพัฒนาผู้เรียน': 1 });
  same(all.grades, { 'มัธยมศึกษาปีที่ 4': 1, 'มัธยมศึกษาปีที่ 5': 1, 'มัธยมศึกษาปีที่ 1': 2 });
  same(all.semesters, { 1: 2, 2: 1, all: 1 });

  // Each count leaves out its own filter, so the other choices still show how many they would find.
  const science = f.ok('publicWorks', { group: 'วิทยาศาสตร์และเทคโนโลยี', grade: 'มัธยมศึกษาปีที่ 5' });
  same(science.items.map(work => work.title), ['แรง ม.5']);
  same(science.groups, { 'วิทยาศาสตร์และเทคโนโลยี': 1 });
  same(science.grades, { 'มัธยมศึกษาปีที่ 4': 1, 'มัธยมศึกษาปีที่ 5': 1 });
  same(science.semesters, { 2: 1 });

  // 'all' as a semester means the works that span the whole year; no semester means every one.
  same(f.ok('publicWorks', { semester: 'all' }).items.map(work => work.title), ['เศษส่วน']);
  assert.equal(f.ok('publicWorks', { semester: '' }).total, 4);
  assert.equal(f.ok('publicWorks', { grade: 'all' }).total, 4);
  same(f.ok('publicWorks', { grade: 'มัธยมศึกษาปีที่ 1', year: '2568' }).items.map(work => work.title), ['ลูกเสือ']);

  // A page holds 20 works unless it asks for more, and never more than 100.
  assert.equal(f.ok('publicWorks', { size: '100' }).size, 100);
  assert.equal(f.ok('publicWorks', { size: '5000' }).size, 100);
  assert.equal(f.ok('publicWorks', { size: 'x' }).size, 20);
  same(f.ok('publicWorks', { size: '1', page: '2' }).items.map(work => work.title), ['เศษส่วน']);
});

test('the website passes the new filters on and the subject library is in every menu', () => {
  const route = page('app/api/works/route.ts');
  for (const name of ['grade', 'semester', 'size']) assert.match(route, new RegExp(`${name}: params\\.get\\("${name}"\\)`), name);
  assert.match(page('app/subjects/page.tsx'), /title: "คลังสื่อกลุ่มสาระการเรียนรู้ \| SPMNK Innovation Hub"/);
  assert.match(page('components/Dashboard.tsx'), /label: "คลังสื่อกลุ่มสาระการเรียนรู้",\s*icon: BookCopy,\s*href: "\/subjects"/);
  assert.match(page('components/Dashboard.tsx'), /href=\{href \|\| `#\$\{id\}`\}/, 'a menu entry with its own page links there');
  assert.match(page('components/LibraryShell.tsx'), /<Link href="\/subjects" title="คลังสื่อกลุ่มสาระการเรียนรู้">\s*<BookCopy[^>]*\/>\s*<span>คลังสื่อกลุ่มสาระการเรียนรู้<\/span>/);
  assert.match(page('components/Studio.tsx'), /label: "คลังสื่อกลุ่มสาระการเรียนรู้",\s*icon: BookCopy,\s*href: "\/subjects"/);
});

test('every learning area and the learner development activities have a picture and a color', () => {
  const art = page('components/workArt.ts');
  for (const group of subjectGroups) {
    const key = group.includes(' ') ? `"${group}"` : group;
    assert.ok(art.includes(`  ${key}: [`), `${group} has cover icons`);
    assert.match(art, new RegExp(`  ${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: \\["#[0-9a-f]{6}", "#[0-9a-f]{6}"\\]`), `${group} has two shades`);
  }
  const library = page('components/SubjectLibrary.tsx');
  assert.match(library, /subjectGroups\.map\(\(name\) => \{\s*const \[MainIcon, \.\.\.smallIcons\] = coverIconsFor\(name\);/, 'a card for each of the nine');
  assert.match(library, /arrange === "grade" \? byGrade\(items\) : byTerm\(items\)/, 'works can be arranged by grade or by semester');
});
