import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { sectionList, moveSection, moveAttachment, pageSections } from '../lib/presentation.ts';
import { chunkOffsets, driveViewerUrl, fileChunkBytes, fileKind, fileMimeOf, maxFileBytes } from '../lib/files.ts';
import { trustedFileMime } from '../lib/fileResponse.ts';

const MiB = 1024 * 1024;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const labels = { PLAN: 'แผน', MEDIA: 'สื่อ', STUDENT: 'ผลงานผู้เรียน', EVIDENCE: 'หลักฐาน' };

const gateway = 'test-gateway-secret-0123456789abcdef';
// Simulated Google Drive: resumable sessions, ranged reads, conversion and sharing.
function fixture() {
  const tables = new Map(); const cache = new Map(); let locked = false;
  const drive = { files: new Map(), sessions: new Map(), calls: [], next: 1 };
  const bytesOf = value => Buffer.isBuffer(value) ? value : Buffer.from(value);
  const reply = (code, body = '', headers = {}) => { const bytes = bytesOf(body); return { getResponseCode: () => code, getContentText: () => bytes.toString(), getContent: () => bytes, getAllHeaders: () => headers, getBlob: () => ({ bytes, name: '', mime: 'application/pdf', getBytes: () => bytes, setName(name) { this.name = name; return this; } }) }; };
  const addFile = (bytes, mime, name) => { const id = 'drivefile' + String(drive.next++).padStart(6, '0'); drive.files.set(id, { bytes, mime, name, sharing: 'PRIVATE', trashed: false }); return id; };
  const UrlFetchApp = { fetch(url, options = {}) {
    drive.calls.push(url);
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(options.muteHttpExceptions, true);
    if (url.startsWith('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=')) {
      const id = 'session' + drive.next++;
      drive.sessions.set(id, { meta: JSON.parse(options.payload), size: Number(options.headers['X-Upload-Content-Length']), parts: [] });
      return reply(200, '', { Location: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=' + id });
    }
    const session = url.match(/upload_id=(\w+)$/);
    if (session) {
      const s = drive.sessions.get(session[1]);
      const [, from, to, total] = options.headers['Content-Range'].match(/^bytes (\d+)-(\d+)\/(\d+)$/).map(Number);
      assert.equal(from, s.parts.reduce((n, part) => n + part.length, 0)); s.parts.push(bytesOf(options.payload));
      if (to + 1 < total) return reply(308, '', { Range: 'bytes=0-' + to });
      return reply(200, JSON.stringify({ id: addFile(Buffer.concat(s.parts), s.meta.mimeType, s.meta.name), size: String(total) }));
    }
    const media = url.match(/\/files\/([^/?]+)\?alt=media$/);
    if (media) { const [, a, b] = options.headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number); return reply(206, drive.files.get(media[1]).bytes.subarray(a, b + 1)); }
    const copy = url.match(/\/files\/([^/?]+)\/copy\?/);
    if (copy) { const meta = JSON.parse(options.payload); return reply(200, JSON.stringify({ id: addFile(drive.files.get(copy[1]).bytes, meta.mimeType, meta.name) })); }
    if (/\/export\?mimeType=application%2Fpdf$/.test(url)) return reply(200, Buffer.from('%PDF-converted'));
    return reply(404, '{}');
  } };
  const handle = id => { const file = drive.files.get(id); if (!file) throw new Error('File not found'); return { setSharing(access) { file.sharing = access; }, setTrashed(value) { file.trashed = value; }, getBlob: () => ({ getBytes: () => file.bytes }) }; };
  const folder = { getSharingAccess: () => 'PRIVATE', getFoldersByName: () => ({ hasNext: () => true, next: () => folder }), getId: () => 'attachments-folder', getName: () => 'WorkAttachments',
    createFile(blob) { const id = addFile(bytesOf(blob.bytes), blob.mime, blob.name); return { getId: () => id, getName: () => blob.name, setSharing: access => { drive.files.get(id).sharing = access; } }; } };
  const context = vm.createContext({ console, Date, JSON, Object, String, Number, Array, Boolean, Error, UrlFetchApp,
    ScriptApp: { getOAuthToken: () => 'test-token' },
    CacheService: { getScriptCache: () => ({ get: key => cache.get(key) ?? null, put: (key, value) => cache.set(key, value), remove: key => cache.delete(key) }) },
    DriveApp: { Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' }, getFolderById: () => folder, getFileById: handle },
    PropertiesService: { getScriptProperties: () => ({ getProperty: name => name === 'DETWIL_SPREADSHEET_ID' ? 'book' : name === 'DETWIL_GATEWAY_SECRET' ? gateway : 'root' }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: name => tables.get(name) }) },
    LockService: { getScriptLock: () => ({ waitLock() { assert.equal(locked, false, 'No nested locks'); locked = true; }, releaseLock() { locked = false; } }) },
    Utilities: { getUuid: randomUUID, formatDate: () => new Date().toISOString(), DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (_algo, text) => createHash('sha256').update(text).digest(), base64Encode: bytes => Buffer.from(bytes).toString('base64'), base64Decode: value => Buffer.from(value, 'base64'), newBlob: (bytes, mime, name) => ({ bytes, mime, name }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    DETWIL_handleError: error => ({ ok: false, error: { code: error.code || 'TEST_ERROR', message: error.message } }),
  });
  for (const file of ['Config.gs', 'Utils.gs', 'ValidationService.gs', 'Repository.gs', 'WorkService.gs', 'ReviewService.gs', 'LibraryService.gs', 'FileService.gs', 'MembershipService.gs', 'AuthService.gs', 'Code.gs']) vm.runInContext(readFileSync(new URL('../../apps-script/' + file, import.meta.url), 'utf8'), context);
  for (const [name, schema] of Object.entries(context.DETWIL.SHEET_SCHEMAS)) {
    const rows = [Array.from(schema)];
    tables.set(name, { rows, getLastRow: () => rows.length, getMaxRows: () => 1000, getLastColumn: () => schema.length,
      getRange(row, col, height = 1, width = 1) { return {
        getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => rows[row + i - 1]?.[col + j - 1] ?? '')),
        setValues(values) { values.forEach((line, i) => { rows[row + i - 1] ||= []; line.forEach((value, j) => { rows[row + i - 1][col + j - 1] = typeof value === 'string' && /^'[=+@-]/.test(value) ? value.slice(1) : value; }); }); },
      }; } });
  }
  const add = (table, row) => tables.get(table).rows.push(context.DETWIL_toRow(context.DETWIL.SHEET_SCHEMAS[table], row));
  const records = table => tables.get(table).rows.slice(1).map(row => context.DETWIL_toRecord(Array.from(context.DETWIL.SHEET_SCHEMAS[table]), row));
  const update = (table, idField, id, patch) => { const headers = Array.from(context.DETWIL.SHEET_SCHEMAS[table]); const rows = tables.get(table).rows; const index = rows.findIndex((row, i) => i > 0 && row[headers.indexOf(idField)] === id); rows[index] = context.DETWIL_toRow(headers, Object.assign(context.DETWIL_toRecord(headers, rows[index]), patch)); };
  const user = { UserID: 'teacher', Email: 'teacher@example.org', DisplayName: 'Teacher', PrimaryRole: 'TEACHER', SchoolID: 'school', AccountStatus: 'ACTIVE', CanLogin: 'TRUE' };
  add('SCHOOLS', { SchoolID: 'school', SchoolName: 'School', Status: 'ACTIVE' }); add('USERS', user);
  add('USER_ROLES', { UserRoleID: 'grant', UserID: 'teacher', RoleCode: 'TEACHER', ScopeType: 'SCHOOL', ScopeID: 'school', Status: 'ACTIVE' });
  add('AUTH_CREDENTIALS', context.DETWIL_googleCredential_(user, 'google-teacher', null, user.UserID));
  const api = (action, payload = {}, token) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ action, payload, token, gateway }) } }).text);
  const token = api('googleLogin', { google: { sub: 'google-teacher', email: user.Email, emailVerified: true } }).data.token;
  const content = { title: 'Teaching work', subject: 'Math', gradeLevel: 'M1', semester: '1', academicYear: '2569', workType: 'media', description: '', attachments: [{ id: 'media-link', category: 'MEDIA', title: 'Media link', url: 'https://example.org/media', isPublic: true }] };
  const create = (patch = {}) => { const result = api('saveWork', { content: { ...content, ...patch } }, token); assert.equal(result.ok, true, JSON.stringify(result)); return result.data; };
  const attach = (work, { bytes = Buffer.from('%PDF-small'), mime = 'application/pdf', category = 'PLAN', isPublic = true, content: body = work.content, name = 'file.pdf' } = {}) => {
    const result = api('attachFile', { id: work.id, versionId: work.versionId, content: body, category, title: name, isPublic, name, mime, base64: bytes.toString('base64') }, token);
    assert.equal(result.ok, true, JSON.stringify(result)); return result.data;
  };
  const upload = (work, bytes, extra = {}) => {
    const start = api('uploadStart', { id: work.id, versionId: work.versionId, name: 'แผนการสอน.docx', mime: DOCX, size: bytes.length, category: 'PLAN', title: 'แผนการสอน', note: 'หน่วยที่ 1', isPublic: true, ...extra }, token);
    assert.equal(start.ok, true, JSON.stringify(start));
    let result;
    for (const offset of chunkOffsets(bytes.length)) {
      const last = offset + fileChunkBytes >= bytes.length;
      result = api('uploadChunk', { uploadId: start.data.uploadId, offset, base64: bytes.subarray(offset, offset + fileChunkBytes).toString('base64'), ...(last ? { versionId: work.versionId, content: work.content } : {}) }, token);
      assert.equal(result.ok, true, JSON.stringify(result));
    }
    return { start: start.data, work: result.data };
  };
  const approve = work => {
    for (const [from, to] of [['SCHOOL_PENDING', 'SCHOOL_APPROVED'], ['DISTRICT_PENDING', 'DISTRICT_APPROVED']]) add('WORKFLOW_LOG', { WorkflowLogID: randomUUID(), RecordType: 'WORK', RecordID: work.id, VersionID: work.versionId, Action: 'APPROVE', FromApprovalStatus: from, ToApprovalStatus: to });
    update('WORKS', 'WorkID', work.id, { ApprovalStatus: 'DISTRICT_APPROVED' });
  };
  return { context, drive, cache, api, token, create, attach, upload, approve, records, update };
}

test('a 20 MB-class file uploads in 2 MiB parts and saves one new draft version', () => {
  const f = fixture(); const work = f.create();
  const bytes = Buffer.alloc(5 * MiB + 123, 7); bytes[0] = 1; bytes[bytes.length - 1] = 9;
  const { start, work: saved } = f.upload(work, bytes);
  assert.equal(start.chunkSize, fileChunkBytes); assert.equal(JSON.stringify(start).includes('upload_id'), false, 'session URI stays on the server');
  assert.equal(saved.versionNo, 2);
  const file = saved.content.attachments.find(item => item.fileId);
  assert.deepEqual([file.title, file.note, file.mime, file.size, file.fileName, file.isPublic], ['แผนการสอน', 'หน่วยที่ 1', DOCX, bytes.length, 'แผนการสอน.docx', true]);
  const [stored] = [...f.drive.files.values()];
  assert.ok(stored.bytes.equals(bytes)); assert.equal(stored.sharing, 'PRIVATE');
  assert.equal(f.records('FILES').length, 1); assert.equal(f.cache.size, 0);
  assert.equal(f.records('RECORD_VERSIONS').length, 2);
});

test('uploads reject oversize, programs, stale versions, wrong order and foreign sessions before saving', () => {
  const f = fixture(); const work = f.create();
  const base = { id: work.id, versionId: work.versionId, name: 'a.pdf', mime: 'application/pdf', size: 3 * MiB, category: 'PLAN', title: 'Plan' };
  assert.equal(f.api('uploadStart', { ...base, size: maxFileBytes + 1 }, f.token).error.code, 'VALIDATION');
  for (const name of ['game.exe', 'plan.pdf.exe', 'run.BAT', 'app.apk', 'setup.exe. ']) assert.equal(f.api('uploadStart', { ...base, name }, f.token).error.code, 'VALIDATION', name);
  assert.equal(f.api('uploadStart', { ...base, versionId: 'stale' }, f.token).error.code, 'CONFLICT');
  assert.equal(f.api('uploadStart', base, '').error.code, 'UNAUTHORIZED');
  assert.equal(f.drive.sessions.size, 0);
  const { uploadId } = f.api('uploadStart', base, f.token).data;
  const part = Buffer.alloc(fileChunkBytes, 1).toString('base64');
  assert.equal(f.api('uploadChunk', { uploadId, offset: fileChunkBytes, base64: part }, f.token).error.code, 'INVALID_STATE');
  assert.equal(f.api('uploadChunk', { uploadId, offset: 0, base64: Buffer.alloc(1000).toString('base64') }, f.token).error.code, 'VALIDATION');
  const key = 'DETWIL_UPLOAD_' + uploadId; f.cache.set(key, JSON.stringify({ ...JSON.parse(f.cache.get(key)), userId: 'someone-else' }));
  assert.equal(f.api('uploadChunk', { uploadId, offset: 0, base64: part }, f.token).error.code, 'INVALID_STATE');
  assert.equal(f.records('FILES').length, 0); assert.equal(f.records('RECORD_VERSIONS').length, 1);
});

test('files are served back in ranges no larger than one part, and drafts need a signed-in reader', () => {
  const f = fixture(); const bytes = Buffer.from(Array.from({ length: 5 * MiB + 5 }, (_, i) => i % 251));
  const { work } = f.upload(f.create(), bytes);
  const fileId = work.content.attachments.find(item => item.fileId).fileId;
  const parts = [];
  for (const offset of chunkOffsets(bytes.length)) {
    const result = f.api('downloadFile', { id: work.id, fileId, preview: true, offset }, f.token);
    assert.equal(result.ok, true, JSON.stringify(result)); assert.ok(result.data.base64.length <= 2800000);
    assert.equal(result.data.size, bytes.length); assert.equal(result.data.offset, offset);
    parts.push(Buffer.from(result.data.base64, 'base64'));
  }
  assert.ok(Buffer.concat(parts).equals(bytes));
  assert.equal(f.api('downloadFile', { id: work.id, fileId, preview: true }, '').error.code, 'UNAUTHORIZED');
  assert.equal(f.api('downloadFile', { id: work.id, fileId }, '').error.code, 'NOT_FOUND');
});

test('publishing shares only reviewed public files with Google viewer; unpublishing revokes them', () => {
  const f = fixture();
  let work = f.create({ sections: [{ category: 'STUDENT', title: 'งานนักเรียน', hidden: true }] });
  work = f.attach(work, { name: 'plan.pdf' });
  work = f.attach(work, { name: 'private.pdf', category: 'EVIDENCE', isPublic: false });
  work = f.attach(work, { name: 'hidden.pdf', category: 'STUDENT', isPublic: true });
  const driveId = name => [...f.drive.files.entries()].find(([, file]) => file.name.endsWith(name))[0];
  f.approve(work);
  const published = f.api('workflow', { id: work.id, versionId: work.versionId, command: 'PUBLISH' }, f.token);
  assert.equal(published.ok, true, JSON.stringify(published));
  assert.equal(f.drive.files.get(driveId('plan.pdf')).sharing, 'ANYONE_WITH_LINK');
  assert.equal(f.drive.files.get(driveId('private.pdf')).sharing, 'PRIVATE');
  assert.equal(f.drive.files.get(driveId('hidden.pdf')).sharing, 'PRIVATE', 'hidden sections are not published');
  const page = f.api('publicWork', { id: work.id }).data;
  assert.deepEqual(page.content.attachments.map(item => item.title).sort(), ['Media link', 'plan.pdf']);
  assert.equal(page.content.attachments.find(item => item.fileId).viewerId, driveId('plan.pdf'));
  assert.equal(f.records('FILES').find(row => row.DriveFileID === driveId('plan.pdf')).AccessLevel, 'PUBLIC_LINK');
  assert.equal(f.api('workflow', { id: work.id, versionId: work.versionId, command: 'UNPUBLISH' }, f.token).ok, true);
  assert.equal(f.drive.files.get(driveId('plan.pdf')).sharing, 'PRIVATE');
  assert.equal(f.records('FILES').find(row => row.DriveFileID === driveId('plan.pdf')).AccessLevel, 'PRIVATE');
  assert.equal(f.api('publicWork', { id: work.id }).error.code, 'NOT_FOUND');
});

test('republishing without a file revokes its old public link', () => {
  const f = fixture(); let work = f.attach(f.create(), { name: 'old.pdf' });
  f.approve(work); work = f.api('workflow', { id: work.id, versionId: work.versionId, command: 'PUBLISH' }, f.token).data;
  const oldId = [...f.drive.files.keys()][0]; assert.equal(f.drive.files.get(oldId).sharing, 'ANYONE_WITH_LINK');
  work = f.attach({ ...work, content: { ...work.content, attachments: work.content.attachments.filter(item => !item.fileId) } }, { name: 'new.pdf' });
  f.approve(work);
  assert.equal(f.api('workflow', { id: work.id, versionId: work.versionId, command: 'PUBLISH' }, f.token).ok, true);
  assert.equal(f.drive.files.get(oldId).sharing, 'PRIVATE');
});

test('Word/PowerPoint previews become one private PDF, readable only by signed-in readers', () => {
  const f = fixture(); const work = f.attach(f.create(), { name: 'plan.docx', mime: DOCX, bytes: Buffer.from('docx-bytes') });
  const fileId = work.content.attachments.find(item => item.fileId).fileId;
  const first = f.api('filePreview', { id: work.id, fileId }, f.token);
  assert.equal(first.ok, true, JSON.stringify(first)); assert.equal(first.data.variant, 'pdf');
  assert.equal(f.api('filePreview', { id: work.id, fileId }, f.token).data.variant, 'pdf');
  assert.equal(f.drive.calls.filter(url => url.includes('/copy?')).length, 1, 'converted once');
  const converted = [...f.drive.files.values()].find(file => file.mime === 'application/vnd.google-apps.document');
  assert.equal(converted.trashed, true);
  const preview = f.records('FILES').find(row => row.ParentType === 'PREVIEW');
  assert.equal(preview.ParentID, fileId); assert.equal(f.drive.files.get(preview.DriveFileID).sharing, 'PRIVATE');
  const pdf = f.api('downloadFile', { id: work.id, fileId, preview: true, variant: 'pdf' }, f.token);
  assert.equal(Buffer.from(pdf.data.base64, 'base64').toString(), '%PDF-converted');
  assert.equal(f.api('downloadFile', { id: work.id, fileId, variant: 'pdf' }, '').error.code, 'NOT_FOUND');
  assert.equal(f.api('filePreview', { id: work.id, fileId }, '').error.code, 'UNAUTHORIZED');
  const forged = f.api('saveWork', { id: work.id, versionId: work.versionId, content: { ...work.content, attachments: [...work.content.attachments, { category: 'PLAN', title: 'forged', fileId: preview.FileRecordID }] } }, f.token);
  assert.equal(forged.error.code, 'FORBIDDEN', 'preview rows cannot be attached as files');
  const pdfWork = f.attach(f.create(), { name: 'plain.pdf' });
  const pdfFile = pdfWork.content.attachments.find(item => item.fileId).fileId;
  assert.equal(f.api('filePreview', { id: pdfWork.id, fileId: pdfFile }, f.token).data.variant, 'original');
});

test('the teacher fills only the short form; sections can be renamed, reordered and hidden except plan and media', () => {
  const f = fixture();
  const work = f.create({ sections: [{ category: 'EVIDENCE', title: 'หลักฐานการสอน', hidden: true }, { category: 'PLAN', title: 'แผน' }] });
  assert.equal(work.content.description, '');
  assert.deepEqual(work.content.sections.map(s => [s.category, s.title, s.hidden]), [['EVIDENCE', 'หลักฐานการสอน', true], ['PLAN', 'แผน', false], ['MEDIA', '', false], ['STUDENT', '', false]]);
  for (const sections of [[{ category: 'PLAN', hidden: true }], [{ category: 'MEDIA' }, { category: 'MEDIA' }], [{ category: 'OTHER' }], 'PLAN']) assert.equal(f.api('saveWork', { content: { ...work.content, sections } }, f.token).error.code, 'VALIDATION');
  const longNote = { ...work.content, attachments: [{ ...work.content.attachments[0], note: 'x'.repeat(501) }] };
  assert.equal(f.api('saveWork', { content: longNote }, f.token).error.code, 'VALIDATION');
});

test('page helpers keep order, labels and hidden sections consistent with the server', () => {
  assert.deepEqual(sectionList().map(s => s.category), ['PLAN', 'MEDIA', 'STUDENT', 'EVIDENCE']);
  assert.equal(sectionList([{ category: 'PLAN', title: 'x', hidden: true }])[0].hidden, false);
  assert.deepEqual(sectionList([{ category: 'EVIDENCE', title: 'E' }, { category: 'EVIDENCE' }, { category: 'BAD' }]).map(s => s.category), ['EVIDENCE', 'PLAN', 'MEDIA', 'STUDENT']);
  assert.deepEqual(moveSection(undefined, 'MEDIA', -1).map(s => s.category), ['MEDIA', 'PLAN', 'STUDENT', 'EVIDENCE']);
  assert.deepEqual(moveSection(undefined, 'PLAN', -1).map(s => s.category), ['PLAN', 'MEDIA', 'STUDENT', 'EVIDENCE']);
  const items = [{ id: 'p1', category: 'PLAN' }, { id: 'm1', category: 'MEDIA' }, { id: 'p2', category: 'PLAN' }];
  assert.deepEqual(moveAttachment(items, 'p2', -1).map(i => i.id), ['p2', 'm1', 'p1']);
  assert.deepEqual(moveAttachment(items, 'm1', 1).map(i => i.id), ['p1', 'm1', 'p2']);
  const content = { sections: [{ category: 'STUDENT', title: '', hidden: true }, { category: 'PLAN', title: 'แผนของฉัน' }], attachments: [...items, { id: 's1', category: 'STUDENT' }] };
  assert.deepEqual(pageSections(content, false, labels).map(s => [s.label, s.items.length]), [['แผนของฉัน', 2], ['สื่อ', 1]]);
  assert.deepEqual(pageSections(content, true, labels).map(s => s.category), ['STUDENT', 'PLAN', 'MEDIA']);
});

test('file rules accept any file except programs and never build unsafe viewer URLs', () => {
  assert.equal(fileMimeOf('plan.DOCX'), DOCX); assert.equal(fileMimeOf('a.b.pdf'), 'application/pdf');
  for (const name of ['page.html', 'drawing.svg', 'game.sb3', 'noextension', 'x.constructor']) assert.equal(fileMimeOf(name), 'application/octet-stream', name);
  for (const name of ['game.exe', 'plan.pdf.exe', 'setup.exe. ', 'a.JS']) assert.equal(fileMimeOf(name), '', name);
  assert.deepEqual(['a.xlsx', 'a.ppt', 'a.mp4', 'a.mp3', 'a.jpg', 'a.csv', 'a.zip'].map(name => fileKind(fileMimeOf(name))), ['sheet', 'slides', 'video', 'audio', 'image', 'sheet', 'other']);
  assert.equal(fileKind('application/pdf'), 'pdf'); assert.equal(fileKind(DOCX), 'document'); assert.equal(fileKind(undefined), 'other');
  assert.deepEqual(chunkOffsets(5 * MiB + 1), [0, 2 * MiB, 4 * MiB]); assert.equal(Math.ceil(maxFileBytes / fileChunkBytes), 10);
  assert.equal(driveViewerUrl('1AbC_def-0123456789'), 'https://drive.google.com/file/d/1AbC_def-0123456789/preview');
  for (const id of ['', 'short', '../../evil', 'x" onload="alert(1)', undefined]) assert.equal(driveViewerUrl(id), '');
  for (const mime of ['text/html', 'image/svg+xml', 'text/plain', 'application/zip']) assert.equal(trustedFileMime(mime), 'application/octet-stream');
  assert.equal(trustedFileMime('image/png'), 'image/png'); assert.equal(trustedFileMime('video/mp4'), 'video/mp4');
  const gas = readFileSync(new URL('../../apps-script/FileService.gs', import.meta.url), 'utf8');
  assert.equal(Number(gas.match(/DETWIL_FILE_CHUNK_BYTES = (\d+)/)[1]), fileChunkBytes);
  assert.equal(Number(gas.match(/DETWIL_FILE_MAX_BYTES = (\d+)/)[1]), maxFileBytes);
});
