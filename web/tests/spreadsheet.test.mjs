import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { archiveColumns, archiveSheetName, archiveTemplate, readArchiveRows } from '../lib/archive.ts';
import { columnLetter, readCsv, readXlsx, SpreadsheetError, writeXlsx } from '../lib/xlsx.ts';
import { semesterLabels, subjectGroups, typeLabels, workTypes } from '../lib/works.ts';

const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());
// A compressed archive with a comment at the end, written independently of lib/xlsx.ts.
function zip(files) {
  const parts = []; const directory = []; let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = Buffer.from(path); const data = Buffer.from(text); const packed = deflateRawSync(data);
    const common = Buffer.alloc(26); common.writeUInt16LE(20, 0); common.writeUInt16LE(8, 4); common.writeUInt32LE(crc32(data), 10); common.writeUInt32LE(packed.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(name.length, 22);
    const extra = Buffer.from('EXTRA'); const local = Buffer.concat([Buffer.from('504b0304', 'hex'), common]); local.writeUInt16LE(extra.length, 28);
    const entry = Buffer.alloc(46); entry.write('504b0102', 0, 'hex'); common.copy(entry, 6); entry.writeUInt32LE(offset, 42);
    parts.push(local, name, extra, packed); directory.push(entry, name); offset += local.length + name.length + extra.length + packed.length;
  }
  const list = Buffer.concat(directory); const comment = Buffer.from('saved by a test');
  const end = Buffer.alloc(22); end.write('504b0506', 0, 'hex'); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(comment.length, 20);
  return new Uint8Array(Buffer.concat([...parts, list, end, comment]));
}
const workbook = (sheetXml, shared = '') => ({
  'xl/workbook.xml': '<workbook><sheets><sheet name="หน้าแรก" sheetId="1" r:id="rId1"/><sheet name="ผลงาน" sheetId="2" r:id="rId9"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/other.xml" Id="rId9"/></Relationships>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1"><v>first</v></c></row></sheetData></worksheet>',
  'xl/worksheets/other.xml': sheetXml, 'xl/sharedStrings.xml': shared,
});

test('a workbook written here reads back with the same text', async () => {
  const text = 'ก & ข <c> "d" \'e\' _ บรรทัด\nใหม่';
  const blob = writeXlsx([{ name: 'ผลงาน', heading: true, widths: [10, 20], rows: [['หัว', 'ข้อ'], ['', text], [2568, 'x']] }, { name: 'อื่น', widths: [5], rows: [['y']] }]);
  assert.deepEqual(await readXlsx(await bytesOf(blob), 'ผลงาน'), [['หัว', 'ข้อ'], ['', text], ['2568', 'x']]);
  assert.deepEqual(await readXlsx(await bytesOf(blob), 'อื่น'), [['y']]);
  assert.equal(columnLetter(0), 'A'); assert.equal(columnLetter(25), 'Z'); assert.equal(columnLetter(26), 'AA');
});

test('files from Excel and other programs: compressed parts, shared and rich text, gaps and prefixes', async () => {
  const shared = '<sst><si><t>ชื่อ</t></si><si><r><t xml:space="preserve">สื่อ </t></r><r><rPr/><t>การสอน &amp; ใบงาน</t></r><rPh><t>no</t></rPh></si><si/></sst>';
  const sheet = '<worksheet><sheetData><row r="2" spans="1:9"><c r="A2" s="4" t="s"><v>0</v></c><c r="B2" s="1"/><c r="D2" t="s"><v>1</v></c></row><row r="4"/><row r="5"><c r="A5"><f>1+1</f><v>2568</v></c><c r="B5" t="str"><v>ก&#3586;</v></c><c r="C5" t="e"><v>#N/A</v></c><c r="D5" t="inlineStr"><is><t>ใน</t></is></c></row></sheetData></worksheet>';
  const table = await readXlsx(zip(workbook(sheet, shared)), 'ผลงาน');
  assert.deepEqual(table, [[], ['ชื่อ', '', '', 'สื่อ การสอน & ใบงาน'], [], [], ['2568', 'กข', '', 'ใน']]);
  const prefixed = sheet.replace(/<(\/?)(worksheet|sheetData|row|c|v|f|is|t)\b/g, '<$1x:$2');
  assert.deepEqual(await readXlsx(zip(workbook(prefixed, shared)), 'ผลงาน'), table);
  assert.deepEqual(await readXlsx(zip(workbook(sheet, shared)), 'ไม่มีชื่อนี้'), [['first']], 'the first sheet is used when the name is missing');
});

test('files that are not a spreadsheet are refused with one clear message', async () => {
  for (const bytes of [new Uint8Array(), new Uint8Array(500), Uint8Array.from(Buffer.from('<html>not excel</html>'.repeat(9))), zip({ 'word/document.xml': '<w/>' })])
    await assert.rejects(readXlsx(bytes), error => error instanceof SpreadsheetError && /\.xlsx/.test(error.message));
  // A small file that unpacks to more than the limit is stopped while it unpacks.
  await assert.rejects(readXlsx(zip(workbook('<worksheet>' + ' '.repeat(41 * 1024 * 1024) + '</worksheet>')), 'ผลงาน'), /มากเกินไป/);
});

test('CSV in UTF-8 or the Thai encoding of Windows, with quotes and other separators', () => {
  assert.deepEqual(readCsv(Uint8Array.from(Buffer.from('﻿ชื่อ,ปี\r\n"ก, ""ข""\nค",2568\r\n'))), [['ชื่อ', 'ปี'], ['ก, "ข"\nค', '2568'], ['']]);
  assert.deepEqual(readCsv(Uint8Array.from([0xa1, 0xd2, 0x3b, 0x31])), [['กา', '1']]);
  assert.deepEqual(readCsv(Uint8Array.from(Buffer.from('ก\tข,ค'))), [['ก', 'ข,ค']]);
});

test('the form lists live school names and works with the importer', async () => {
  const sheets = archiveTemplate({ schools: ['ท่าบ่อ', 'เซกา'], types: workTypes.map(type => typeLabels[type]), semesters: ['1', '2', 'all'].map(code => semesterLabels[code]), groups: subjectGroups, lastYear: 2568, maxRows: 500 });
  const bytes = await bytesOf(writeXlsx(sheets));
  const table = await readXlsx(bytes, archiveSheetName);
  assert.equal(table.length, 1); assert.equal(table[0].length, archiveColumns.length); assert.equal(table[0][0], 'ปีการศึกษา *');
  assert.match(readArchiveRows(table, subjectGroups).error, /ไม่พบผลงาน/, 'an empty form has nothing to import');
  // Every choice of the lists is understood when it comes back.
  const lists = await readXlsx(bytes, 'รายการ');
  const column = index => lists.slice(1).map(line => line[index]).filter(Boolean);
  const read = (key, value) => { const line = archiveColumns.map(item => item.key === key ? value : item.key === 'title' ? 'x' : ''); return readArchiveRows([table[0], line], subjectGroups).rows[0].data[key]; };
  assert.deepEqual(column(0).map(value => read('type', value)), workTypes);
  assert.deepEqual(column(1).map(value => read('semester', value)), ['1', '2', 'all']);
  assert.deepEqual(column(2).map(value => read('group', value)), subjectGroups);
  assert.deepEqual(column(3), ['ท่าบ่อ', 'เซกา']);
});

test('headings and words from other lists are recognised; unknown words stay for the check to explain', () => {
  const heading = ['ที่', 'ชื่อ-สกุล', 'สถานศึกษา', 'ชื่อผลงาน', 'ประเภท', 'ปี พ.ศ.', 'ปีการศึกษา*', 'เทอม', 'กลุ่มสาระฯ', 'ลิงค์'];
  const { rows, error } = readArchiveRows([['ทะเบียนผลงานครู'], [], heading, ['1', 'ครูดี', 'ท่าบ่อ', 'งาน ก', 'วิจัยในชั้นเรียน', '', '2567.0', '1/2567', '', 'https://example.org'], ['', '', '', ''], ['2', 'ครูเก่ง', 'เซกา', 'งาน ข', 'SMART TEACHER CLASSROOM', '', 'พ.ศ. 2566', 'ทั้งปี']], subjectGroups);
  assert.equal(error, ''); assert.deepEqual(rows.map(row => row.line), [4, 6], 'row numbers of the spreadsheet');
  assert.deepEqual([rows[0].data.teacher, rows[0].data.type, rows[0].data.year, rows[0].data.semester, rows[0].data.link], ['ครูดี', 'research', '2567', '1', 'https://example.org']);
  assert.deepEqual([rows[1].data.type, rows[1].data.year, rows[1].data.semester], ['classroom', '2566', 'all']);
  const one = (key, value) => readArchiveRows([archiveColumns.map(item => item.label), archiveColumns.map(item => item.key === key ? value : 'x')], subjectGroups).rows[0].data[key];
  for (const [value, expected] of [['Best Practices', 'bestpractice'], ['สื่อการสอน', 'media'], ['นวัตกรรม', 'media'], ['รางวัล', 'รางวัล']]) assert.equal(one('type', value), expected);
  for (const [value, expected] of [['วิทยาศาสตร์', 'วิทยาศาสตร์และเทคโนโลยี'], ['กลุ่มสาระการเรียนรู้ภาษาไทย', 'ภาษาไทย'], ['ภาษาอังกฤษ', 'ภาษาต่างประเทศ'], ['ภาษา', 'ภาษา'], ['', '']]) assert.equal(one('group', value), expected);
  for (const [value, expected] of [['1-2', 'all'], ['ภาคเรียนที่ 2', '2'], ['2', '2'], ['', ''], ['ฤดูร้อน', 'ฤดูร้อน']]) assert.equal(one('semester', value), expected);
  assert.match(readArchiveRows([['a', 'b']], subjectGroups).error, /หัวตาราง/);
  assert.match(readArchiveRows([['โรงเรียน', 'ชื่อผลงาน'], ['x', 'y']], subjectGroups).error, /ปีการศึกษา, ชื่อครู, ประเภทผลงาน/);
});
