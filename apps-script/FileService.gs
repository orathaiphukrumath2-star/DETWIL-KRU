// Large work files: chunked upload into Drive, ranged reads, PDF previews and publication sharing.
// Vercel limits one request/response to about 4.5 MB, so every transfer moves at most one 2 MiB chunk.
var DETWIL_FILE_MAX_BYTES = 20971520;
var DETWIL_FILE_CHUNK_BYTES = 2097152;
var DETWIL_FILE_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
var DETWIL_FILE_PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
// Any file may be attached. Its type comes from the extension, never from the browser; an extension
// that is not listed is stored as a plain download. Must match fileTypes in web/lib/files.ts.
var DETWIL_FILE_TYPES = {
  pdf: 'application/pdf',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', heic: 'image/heic', heif: 'image/heif',
  doc: 'application/msword', docx: DETWIL_FILE_DOCX, odt: 'application/vnd.oasis.opendocument.text', rtf: 'application/rtf', txt: 'text/plain',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsm: 'application/vnd.ms-excel.sheet.macroenabled.12', ods: 'application/vnd.oasis.opendocument.spreadsheet', csv: 'text/csv',
  ppt: 'application/vnd.ms-powerpoint', pptx: DETWIL_FILE_PPTX, ppsx: 'application/vnd.openxmlformats-officedocument.presentationml.slideshow', odp: 'application/vnd.oasis.opendocument.presentation',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg',
  zip: 'application/zip'
};
// Programs and scripts could harm whoever downloads them from a public page.
var DETWIL_FILE_BLOCKED = ['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'msc', 'dll', 'sys', 'lnk', 'reg', 'hta', 'js', 'jse', 'vbs', 'vbe', 'wsf', 'wsh', 'ps1', 'jar', 'apk', 'sh'];
// Google converts these once to a private PDF, so a draft can show them in the page.
var DETWIL_FILE_CONVERT = {};
['doc', 'docx', 'odt', 'rtf', 'txt'].forEach(function(ext) { DETWIL_FILE_CONVERT[DETWIL_FILE_TYPES[ext]] = 'application/vnd.google-apps.document'; });
['xls', 'xlsx', 'xlsm', 'ods', 'csv'].forEach(function(ext) { DETWIL_FILE_CONVERT[DETWIL_FILE_TYPES[ext]] = 'application/vnd.google-apps.spreadsheet'; });
['ppt', 'pptx', 'ppsx', 'odp'].forEach(function(ext) { DETWIL_FILE_CONVERT[DETWIL_FILE_TYPES[ext]] = 'application/vnd.google-apps.presentation'; });
var DETWIL_DRIVE_API = 'https://www.googleapis.com/drive/v3/files/';

function DETWIL_fileMime_(name) {
  var parts = String(name || '').toLowerCase().replace(/[.\s]+$/, '').split('.');
  var extension = parts.length > 1 ? parts.pop() : '';
  if (DETWIL_FILE_BLOCKED.indexOf(extension) >= 0) DETWIL_workError_('VALIDATION', 'ไม่รับไฟล์โปรแกรม (.' + extension + ') เพราะอาจเป็นอันตรายต่อผู้ดาวน์โหลด');
  return Object.prototype.hasOwnProperty.call(DETWIL_FILE_TYPES, extension) ? DETWIL_FILE_TYPES[extension] : 'application/octet-stream';
}

function DETWIL_driveFetch_(url, options) {
  var settings = Object.assign({ method: 'get', muteHttpExceptions: true, followRedirects: false }, options || {});
  settings.headers = Object.assign({ Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, (options && options.headers) || {});
  return UrlFetchApp.fetch(url, settings);
}

function DETWIL_header_(response, name) {
  var headers = (response.getAllHeaders ? response.getAllHeaders() : response.getHeaders()) || {};
  var wanted = String(name).toLowerCase();
  for (var key in headers) {
    if (String(key).toLowerCase() === wanted) {
      var value = headers[key];
      return String(Array.isArray(value) ? value[0] : value);
    }
  }
  return '';
}

function DETWIL_attachmentFolder_() {
  var rootId = DETWIL_getScriptProperties_().getProperty(DETWIL.PROPERTY_KEYS.ROOT_FOLDER_ID);
  if (!rootId) DETWIL_workError_('UNAVAILABLE', 'ยังไม่ได้ตั้งค่าโฟลเดอร์ Google Drive ของระบบ');
  var root = DriveApp.getFolderById(rootId);
  if (root.getSharingAccess() !== DriveApp.Access.PRIVATE) DETWIL_workError_('VALIDATION', 'โฟลเดอร์หลัก Drive ต้องไม่เปิดแชร์สาธารณะก่อนอัปโหลดไฟล์หลักฐาน');
  var folders = root.getFoldersByName('WorkAttachments');
  var folder = folders.hasNext() ? folders.next() : root.createFolder('WorkAttachments');
  if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) DETWIL_workError_('VALIDATION', 'โฟลเดอร์ไฟล์แนบต้องไม่เปิดแชร์สาธารณะ');
  return folder;
}

function DETWIL_fileRecord_(parentType, parentId, user, file) {
  var id = DETWIL_uuid();
  DETWIL_workWrite_('FILES', { FileRecordID: id, ParentType: parentType, ParentID: parentId, DriveFileID: file.driveId, DriveFolderID: file.folderId, OriginalFileName: file.name, StoredFileName: file.storedName, MimeType: file.mime, FileSize: file.size, AccessLevel: 'PRIVATE', UploadStatus: 'COMPLETE', UploadedBy: user.UserID, UploadedAt: DETWIL_nowIso(), IsDeleted: 'FALSE' });
  return id;
}

function DETWIL_workFileRecord_(work, fileId) {
  var record = DETWIL_findFirstByField('FILES', 'FileRecordID', String(fileId || ''));
  if (!record || record.ParentType !== 'WORK' || record.ParentID !== work.WorkID) DETWIL_workError_('NOT_FOUND', 'ไม่พบไฟล์แนบ');
  return record;
}

function DETWIL_previewRecord_(fileId) {
  return DETWIL_readAll('FILES').filter(function(row) {
    return row.ParentType === 'PREVIEW' && row.ParentID === fileId && !DETWIL_bool(row.IsDeleted);
  })[0] || null;
}

function DETWIL_uploadCache_() {
  return CacheService.getScriptCache();
}

function DETWIL_editableWork_(payload, user) {
  var work = DETWIL_workRow_(payload.id);
  DETWIL_requireOwner_(user, work);
  if (['SCHOOL_PENDING', 'DISTRICT_PENDING'].indexOf(work.ApprovalStatus) >= 0) DETWIL_workError_('INVALID_STATE', 'กรุณาถอนคำขอก่อนเพิ่มไฟล์');
  if (payload.versionId !== work.CurrentVersionID) DETWIL_workError_('CONFLICT', 'รุ่นผลงานเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนอัปโหลด');
  return work;
}

// Step 1: validate, then open a Drive resumable session. The session URI stays on the server.
function DETWIL_uploadStart_(payload, user) {
  var work = DETWIL_editableWork_(payload, user);
  var attachments = JSON.parse(work.ContentJson).attachments || [];
  if (attachments.length >= 20 || ['PLAN', 'MEDIA', 'STUDENT', 'EVIDENCE'].indexOf(payload.category) < 0) DETWIL_workError_('VALIDATION', 'ประเภทหรือจำนวนหลักฐานไม่ถูกต้อง');
  var title = DETWIL_workText_(payload.title, 200, true);
  var note = DETWIL_workText_(payload.note, 500, false);
  var name = DETWIL_workText_(payload.name, 180, true).replace(/[\\/\r\n]/g, '_');
  var mime = DETWIL_fileMime_(name);
  var size = Math.floor(Number(payload.size));
  if (!(size > 0) || size > DETWIL_FILE_MAX_BYTES) DETWIL_workError_('VALIDATION', 'ขนาดไฟล์ต้องไม่เกิน 20 MB');
  var folder = DETWIL_attachmentFolder_();
  var storedName = DETWIL_uuid() + '-' + name;
  var response = DETWIL_driveFetch_('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size,mimeType', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: { 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    payload: JSON.stringify({ name: storedName, parents: [folder.getId()], mimeType: mime })
  });
  var location = DETWIL_header_(response, 'Location');
  if (response.getResponseCode() !== 200 || location.indexOf('https://www.googleapis.com/upload/drive/') !== 0) DETWIL_workError_('UNAVAILABLE', 'เริ่มอัปโหลดไป Google Drive ไม่สำเร็จ กรุณาลองใหม่');
  var uploadId = DETWIL_uuid();
  DETWIL_uploadCache_().put('DETWIL_UPLOAD_' + uploadId, JSON.stringify({ uri: location, userId: user.UserID, workId: work.WorkID, name: name, storedName: storedName, mime: mime, size: size, category: payload.category, title: title, note: note, isPublic: payload.isPublic === true, folderId: folder.getId(), received: 0 }), 21600);
  return { uploadId: uploadId, chunkSize: DETWIL_FILE_CHUNK_BYTES };
}

// Step 2: forward one chunk. Only the final chunk takes the write lock and saves the work.
function DETWIL_uploadChunk_(payload, user, token) {
  var uploadId = String(payload.uploadId || '');
  if (!/^[0-9a-f-]{36}$/i.test(uploadId)) DETWIL_workError_('VALIDATION', 'รหัสการอัปโหลดไม่ถูกต้อง');
  var cache = DETWIL_uploadCache_();
  var key = 'DETWIL_UPLOAD_' + uploadId;
  var entry = JSON.parse(cache.get(key) || 'null');
  if (!entry || entry.userId !== user.UserID) DETWIL_workError_('INVALID_STATE', 'การอัปโหลดหมดอายุหรือไม่พบ กรุณาเลือกไฟล์ใหม่อีกครั้ง');
  var offset = Math.floor(Number(payload.offset));
  if (offset !== entry.received) DETWIL_workError_('INVALID_STATE', 'ลำดับข้อมูลไฟล์ไม่ตรงกัน กรุณาเริ่มอัปโหลดใหม่');
  if (typeof payload.base64 !== 'string' || payload.base64.length > 2800000) DETWIL_workError_('VALIDATION', 'ข้อมูลไฟล์ต่อคำขอใหญ่เกินกำหนด');
  var bytes;
  try { bytes = Utilities.base64Decode(payload.base64); } catch (err) { DETWIL_workError_('VALIDATION', 'ข้อมูลไฟล์เสียหาย กรุณาเริ่มอัปโหลดใหม่'); }
  var end = offset + bytes.length;
  var last = end === entry.size;
  if (!bytes.length || end > entry.size || (!last && bytes.length !== DETWIL_FILE_CHUNK_BYTES)) DETWIL_workError_('VALIDATION', 'ข้อมูลไฟล์ไม่ครบหรือขนาดไม่ถูกต้อง');
  var response = DETWIL_driveFetch_(entry.uri, {
    method: 'put',
    contentType: entry.mime,
    headers: { 'Content-Range': 'bytes ' + offset + '-' + (end - 1) + '/' + entry.size },
    payload: bytes
  });
  var code = response.getResponseCode();
  if (!last) {
    var range = DETWIL_header_(response, 'Range');
    var stored = range ? Number(range.split('-')[1]) + 1 : 0;
    if (code !== 308 || stored !== end) DETWIL_workError_('UNAVAILABLE', 'ส่งไฟล์ไป Google Drive ไม่สำเร็จ กรุณาเริ่มอัปโหลดใหม่');
    entry.received = end;
    cache.put(key, JSON.stringify(entry), 21600);
    return { received: end, size: entry.size };
  }
  if (code !== 200 && code !== 201) DETWIL_workError_('UNAVAILABLE', 'Google Drive ไม่ยืนยันไฟล์ กรุณาเริ่มอัปโหลดใหม่');
  var driveFile = JSON.parse(response.getContentText() || '{}');
  if (!driveFile.id || Number(driveFile.size) !== entry.size) DETWIL_workError_('UNAVAILABLE', 'ขนาดไฟล์ใน Google Drive ไม่ตรงกัน กรุณาอัปโหลดใหม่');
  cache.remove(key);
  return DETWIL_finishUpload_(entry, driveFile.id, payload, token);
}

function DETWIL_finishUpload_(entry, driveId, payload, token) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (typeof DETWIL_refreshReads_ === 'function') DETWIL_refreshReads_();
    // Re-check the session after the lock so a revocation during a long upload takes effect.
    var user = DETWIL_sessionUser_(token, false);
    if (user.UserID !== entry.userId) DETWIL_workError_('FORBIDDEN', 'เฉพาะเจ้าของผลงานเท่านั้น');
    DriveApp.getFileById(driveId).setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
    var work = DETWIL_workRow_(entry.workId);
    // Record the Drive file first so a later conflict cannot leave an untracked file.
    var fileId = DETWIL_fileRecord_('WORK', work.WorkID, user, { driveId: driveId, folderId: entry.folderId, name: entry.name, storedName: entry.storedName, mime: entry.mime, size: entry.size });
    DETWIL_editableWork_({ id: work.WorkID, versionId: payload.versionId }, user);
    var content = DETWIL_cleanContent_(payload.content, user, work);
    if (content.attachments.length >= 20) DETWIL_workError_('VALIDATION', 'แนบหลักฐานได้ไม่เกิน 20 รายการ');
    content.attachments.push({ id: DETWIL_uuid(), category: entry.category, title: entry.title, note: entry.note, fileId: fileId, url: '', isPublic: entry.isPublic });
    return DETWIL_saveWork_({ id: work.WorkID, versionId: work.CurrentVersionID, content: content, includeHistory: true }, user);
  } finally {
    lock.releaseLock();
  }
}

// One response carries at most one chunk; callers repeat with the next offset.
function DETWIL_readFileRange_(record, offset) {
  var size = Number(record.FileSize) || 0;
  var start = Math.max(0, Math.floor(Number(offset) || 0));
  var bytes;
  if (!size || size <= DETWIL_FILE_CHUNK_BYTES) {
    if (start > 0) DETWIL_workError_('VALIDATION', 'ตำแหน่งข้อมูลไฟล์ไม่ถูกต้อง');
    bytes = DriveApp.getFileById(record.DriveFileID).getBlob().getBytes();
    if (bytes.length > DETWIL_FILE_CHUNK_BYTES) DETWIL_workError_('VALIDATION', 'ไฟล์เกินขนาดที่อนุญาต');
    size = bytes.length;
  } else {
    if (start >= size) DETWIL_workError_('VALIDATION', 'ตำแหน่งข้อมูลไฟล์ไม่ถูกต้อง');
    var end = Math.min(start + DETWIL_FILE_CHUNK_BYTES, size) - 1;
    var response = DETWIL_driveFetch_(DETWIL_DRIVE_API + encodeURIComponent(record.DriveFileID) + '?alt=media', { headers: { Range: 'bytes=' + start + '-' + end } });
    var code = response.getResponseCode();
    if (code !== 206 && code !== 200) DETWIL_workError_('UNAVAILABLE', 'อ่านไฟล์จาก Google Drive ไม่สำเร็จ กรุณาลองใหม่');
    bytes = response.getContent();
    if (code === 200) bytes = bytes.slice(start, end + 1);
    if (bytes.length !== end - start + 1) DETWIL_workError_('UNAVAILABLE', 'อ่านไฟล์จาก Google Drive ได้ไม่ครบ กรุณาลองใหม่');
  }
  return { name: record.OriginalFileName, mime: record.MimeType, size: size, offset: start, base64: Utilities.base64Encode(bytes) };
}

// Office files cannot render in a browser, so reviewers see a private PDF made once by Google Drive.
function DETWIL_filePreview_(payload, user, token) {
  var work = DETWIL_workRow_(payload.id);
  if (!DETWIL_canReadWork_(user, work)) DETWIL_workError_('FORBIDDEN', 'ไม่มีสิทธิ์อ่านไฟล์นี้');
  var content = JSON.parse(work.ContentJson);
  if (!content.attachments.some(function(item) { return item.fileId && item.fileId === payload.fileId; })) DETWIL_workError_('NOT_FOUND', 'ไม่พบไฟล์ในรุ่นผลงานนี้');
  var record = DETWIL_workFileRecord_(work, payload.fileId);
  var target = DETWIL_FILE_CONVERT[record.MimeType];
  if (!target) return { variant: 'original', mime: record.MimeType, size: Number(record.FileSize) || 0 };
  var existing = DETWIL_previewRecord_(record.FileRecordID);
  if (existing) return { variant: 'pdf', mime: 'application/pdf', size: Number(existing.FileSize) || 0 };
  var pdf = DETWIL_convertToPdf_(record, target);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (typeof DETWIL_refreshReads_ === 'function') DETWIL_refreshReads_();
    var actor = DETWIL_sessionUser_(token, false);
    var again = DETWIL_previewRecord_(record.FileRecordID);
    if (again) {
      DETWIL_trashDriveFile_(pdf.driveId);
      return { variant: 'pdf', mime: 'application/pdf', size: Number(again.FileSize) || 0 };
    }
    DETWIL_fileRecord_('PREVIEW', record.FileRecordID, actor, pdf);
    return { variant: 'pdf', mime: 'application/pdf', size: pdf.size };
  } finally {
    lock.releaseLock();
  }
}

function DETWIL_convertToPdf_(record, target) {
  var folder = DETWIL_attachmentFolder_();
  var copy = DETWIL_driveFetch_(DETWIL_DRIVE_API + encodeURIComponent(record.DriveFileID) + '/copy?fields=id', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    payload: JSON.stringify({ name: 'convert-' + DETWIL_uuid(), mimeType: target, parents: [folder.getId()] })
  });
  var converted = copy.getResponseCode() === 200 ? JSON.parse(copy.getContentText() || '{}').id : '';
  if (!converted) DETWIL_workError_('UNAVAILABLE', 'Google แปลงไฟล์นี้เป็นตัวอย่างไม่ได้ กรุณาดาวน์โหลดไฟล์ต้นฉบับ');
  try {
    var exported = DETWIL_driveFetch_(DETWIL_DRIVE_API + encodeURIComponent(converted) + '/export?mimeType=application%2Fpdf', {});
    if (exported.getResponseCode() !== 200) DETWIL_workError_('UNAVAILABLE', 'ไฟล์นี้ใหญ่เกินกว่าที่ Google ส่งออกเป็น PDF ได้ กรุณาดาวน์โหลดไฟล์ต้นฉบับ');
    var size = exported.getContent().length;
    var storedName = 'preview-' + DETWIL_uuid() + '.pdf';
    var file = folder.createFile(exported.getBlob().setName(storedName));
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
    return { driveId: file.getId(), folderId: folder.getId(), name: String(record.OriginalFileName || 'preview').replace(/\.[^.]+$/, '') + '.pdf', storedName: storedName, mime: 'application/pdf', size: size };
  } finally {
    DETWIL_trashDriveFile_(converted);
  }
}

function DETWIL_trashDriveFile_(driveId) {
  try { DriveApp.getFileById(driveId).setTrashed(true); } catch (err) { console.error('Drive cleanup failed', driveId); }
}

// Publication shares only reviewed, public attachments so Google's viewer can show any size or type.
function DETWIL_shareForPublication_(work, publicContent) {
  var keep = {};
  publicContent.attachments.forEach(function(item) {
    item.viewerId = '';
    if (!item.fileId) return;
    var record = DETWIL_findFirstByField('FILES', 'FileRecordID', item.fileId);
    if (!record || record.ParentType !== 'WORK' || record.ParentID !== work.WorkID) return;
    try {
      DriveApp.getFileById(record.DriveFileID).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (err) {
      // Organization policy can forbid link sharing; the page then falls back to the checked download route.
      console.error('Drive sharing failed', record.FileRecordID);
      return;
    }
    item.viewerId = record.DriveFileID;
    keep[record.DriveFileID] = true;
    if (record.AccessLevel !== 'PUBLIC_LINK') { record.AccessLevel = 'PUBLIC_LINK'; DETWIL_workWrite_('FILES', record, 'FileRecordID'); }
  });
  DETWIL_revokePublication_(work.PublishedJson, keep);
  return publicContent;
}

// Fails loudly: a page must not be reported unpublished while its files stay shared.
function DETWIL_revokePublication_(publishedJson, keep) {
  var previous;
  try { previous = JSON.parse(publishedJson || 'null'); } catch (err) { previous = null; }
  ((previous && previous.attachments) || []).forEach(function(item) {
    if (!item.viewerId || (keep && keep[item.viewerId])) return;
    var file;
    try { file = DriveApp.getFileById(item.viewerId); } catch (missing) { return; }
    try {
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
    } catch (err) {
      DETWIL_workError_('UNAVAILABLE', 'ปิดการแชร์ไฟล์ใน Google Drive ไม่สำเร็จ กรุณาลองใหม่');
    }
    var record = item.fileId && DETWIL_findFirstByField('FILES', 'FileRecordID', item.fileId);
    if (record && record.AccessLevel !== 'PRIVATE') { record.AccessLevel = 'PRIVATE'; DETWIL_workWrite_('FILES', record, 'FileRecordID'); }
  });
}

// Editor-only: run once after updating so the owner authorizes UrlFetchApp and the Drive API.
function DETWIL_prepareFileViewer() {
  DETWIL_owner_();
  var folder = DETWIL_attachmentFolder_();
  var response = DETWIL_driveFetch_(DETWIL_DRIVE_API + encodeURIComponent(folder.getId()) + '?fields=id,name', {});
  var report = { driveApiReady: response.getResponseCode() === 200, attachmentFolder: folder.getName(), maxFileMb: DETWIL_FILE_MAX_BYTES / 1048576 };
  if (!report.driveApiReady) report.problem = 'เปิด Drive API (v3) ใน Services ของ Apps Script แล้วรันฟังก์ชันนี้ใหม่';
  console.log(JSON.stringify(report, null, 2));
  return report;
}
