import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(join(web, file), 'utf8');
const pages = (dir) =>
  readdirSync(join(web, dir), { recursive: true })
    .map((file) => join(dir, String(file)))
    .filter((file) => /\.(tsx|ts)$/.test(file));

test('pages carry the SPMNK Innovation Hub name of สพม.หนองคาย', () => {
  assert.match(read('app/layout.tsx'), /title: "SPMNK Innovation Hub \| ศูนย์สื่อและนวัตกรรมการเรียนรู้ สพม\.หนองคาย"/);
  const home = read('components/Dashboard.tsx');
  assert.match(home, /SPMNK <span className="brand-hub">Innovation Hub<\/span>/, 'the home page headline');
  assert.match(home, /ศูนย์สื่อและนวัตกรรมการเรียนรู้\s*<br className="desktop-break" \/>\s*สพม\.หนองคาย/, 'the Thai name under it');
  assert.match(read('lib/detwil.ts'), /shortName: "DETWIL"/, 'the website and Apps Script still recognise each other by DETWIL');
});

test('the district library and each school library have one name each', () => {
  for (const file of [...pages('app'), ...pages('components')]) {
    const text = read(file);
    for (const old of ['คลังผลงาน', 'คลังโรงเรียน', 'คลังดิจิทัล', 'คลังสถานศึกษา', 'ระบบนิเวศดิจิทัล']) {
      assert.ok(!text.includes(old), `${file} still says ${old}`);
    }
    assert.ok(!text.replaceAll('X-DETWIL-', '').includes('DETWIL'), `${file} still shows DETWIL`);
  }
  const home = read('components/Dashboard.tsx');
  assert.match(home, /label: "คลังสื่อและนวัตกรรม", icon/);
  assert.match(home, /label: "คลังสื่อและนวัตกรรมโรงเรียน", icon/);
  assert.match(read('components/SchoolDirectory.tsx'), /<h1>คลังสื่อและนวัตกรรมโรงเรียน<\/h1>/);
});

test('the sign-in page says who creates works and who checks them', () => {
  const studio = read('components/Studio.tsx');
  assert.match(studio, /<h1>พื้นที่ทำงานของสมาชิก<\/h1>/);
  assert.match(studio, /\{ role: "TEACHER", duty: "สมัคร สร้าง และเผยแพร่ชุดผลงาน"/, 'teachers sign up and create works');
  assert.match(studio, /\{ role: "SCHOOL_ADMIN", duty: "ตรวจและรับรองระดับโรงเรียน"/, 'schools check them');
  assert.match(studio, /\{ role: "SUPERVISOR", duty: "ตรวจและรับรองระดับเขต"/, 'the district checks them');
  assert.match(studio, /<strong>\{roleLabels\[role\]\}<\/strong>/, 'the roles carry the names people pick in the system');
  for (const file of ['components/Dashboard.tsx', 'components/LibraryShell.tsx']) {
    assert.match(read(file), /<LogIn size=\{16\}[^>]*\/>\s*(<span>)?เข้าสู่ระบบ \/ สมัครสมาชิก/, `${file} button`);
  }
});
