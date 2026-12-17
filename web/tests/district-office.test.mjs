import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { approvalLabel, isDistrictOffice } from '../lib/works.ts';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('only the district office is listed apart from the 31 schools', async () => {
  for (const name of ['สพม.หนองคาย', ' สพม. หนองคาย', 'สพม หนองคาย', 'สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาหนองคาย']) assert.equal(isDistrictOffice(name), true, name);
  const source = await read('../../apps-script/SchoolRegistration.gs');
  const schools = [...source.matchAll(/\['\d{8}', '([^']+)'\]/g)].map(match => match[1]);
  assert.equal(schools.length, 31);
  for (const name of [...schools, ...schools.map(name => `โรงเรียน${name}`), '', undefined]) assert.equal(isDistrictOffice(name), false, String(name));
});

test('district staff see their office, not a school, as the first review level', () => {
  assert.equal(approvalLabel('SCHOOL_PENDING', 'สพม.หนองคาย'), 'รอหน่วยงานตรวจ');
  assert.equal(approvalLabel('SCHOOL_APPROVED', 'สพม.หนองคาย'), 'หน่วยงานรับรองแล้ว');
  assert.equal(approvalLabel('DISTRICT_PENDING', 'สพม.หนองคาย'), 'รอเขตตรวจ');
  assert.equal(approvalLabel('SCHOOL_PENDING', 'ท่าบ่อ'), 'รอโรงเรียนตรวจ');
  assert.equal(approvalLabel('OTHER', undefined), 'OTHER');
});

test('every school picker uses the grouped options and each page credits the developer', async () => {
  const [studio, membership, dashboard, config] = await Promise.all(['../components/Studio.tsx', '../components/Membership.tsx', '../components/Dashboard.tsx', '../lib/detwil.ts'].map(read));
  assert.equal(studio.match(/<SchoolOptions /g).length, 2);
  assert.equal(membership.match(/<SchoolOptions /g).length, 1);
  assert.match(config, /นางสาวอรทัย ภูอกิจ/);
  assert.match(config, /ศึกษานิเทศก์ สพม\.หนองคาย/);
  assert.match(studio, /<SiteFooter \/>/); assert.match(membership, /<SiteFooter \/>/); assert.match(dashboard, /<DeveloperCredit \/>/);
});

test('OBEC Content Center is not offered or shown on any page', async () => {
  const { typeLabels } = await import('../lib/works.ts');
  assert.deepEqual(Object.keys(typeLabels), ['media', 'classroom', 'research', 'bestpractice', 'lesson']);
  for (const path of ['../components/Dashboard.tsx', '../components/Studio.tsx', '../components/Membership.tsx', '../components/WorkView.tsx', '../lib/detwil.ts']) assert.doesNotMatch(await read(path), /obec/i, path);
});
