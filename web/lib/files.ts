// Pure file rules shared by the editor, the viewer and tests. No imports on purpose:
// Node's test runner loads this file directly.

// Must match DETWIL_FILE_CHUNK_BYTES / DETWIL_FILE_MAX_BYTES in apps-script/FileService.gs.
// One 2 MiB chunk is about 2.8 MB as base64, under Vercel's ~4.5 MB request and response limit.
export const fileChunkBytes = 2 * 1024 * 1024;
export const maxFileBytes = 20 * 1024 * 1024;

// Any file may be attached. Its type comes from the extension on both sides; an extension that
// is not listed is a plain download. Must match DETWIL_FILE_TYPES in apps-script/FileService.gs.
const kinds: Record<Exclude<FileKind, "other">, Record<string, string>> = {
  pdf: { pdf: "application/pdf" },
  image: {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    bmp: "image/bmp",
    heic: "image/heic",
    heif: "image/heif",
  },
  document: {
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    odt: "application/vnd.oasis.opendocument.text",
    rtf: "application/rtf",
    txt: "text/plain",
  },
  sheet: {
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    xlsm: "application/vnd.ms-excel.sheet.macroenabled.12",
    ods: "application/vnd.oasis.opendocument.spreadsheet",
    csv: "text/csv",
  },
  slides: {
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ppsx: "application/vnd.openxmlformats-officedocument.presentationml.slideshow",
    odp: "application/vnd.oasis.opendocument.presentation",
  },
  video: {
    mp4: "video/mp4",
    m4v: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
  },
  audio: {
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    wav: "audio/wav",
    ogg: "audio/ogg",
  },
};
export const fileTypes: Record<string, string> = Object.assign(
  { zip: "application/zip" },
  ...Object.values(kinds),
);
// Google makes a private PDF of these once, so a draft can show them in the page.
export const officeMimes = [kinds.document, kinds.sheet, kinds.slides].flatMap(
  (group) => Object.values(group),
);
// Programs and scripts could harm whoever downloads them. Must match DETWIL_FILE_BLOCKED.
export const blockedExtensions =
  "exe msi bat cmd com scr pif cpl msc dll sys lnk reg hta js jse vbs vbe wsf wsh ps1 jar apk sh".split(
    " ",
  );

// Returns "" for a file that is refused.
export function fileMimeOf(name: string) {
  const parts = name.toLowerCase().replace(/[.\s]+$/, "").split(".");
  const extension = parts.length > 1 ? parts[parts.length - 1] : "";
  if (blockedExtensions.includes(extension)) return "";
  return Object.hasOwn(fileTypes, extension)
    ? fileTypes[extension]
    : "application/octet-stream";
}

export type FileKind =
  | "pdf"
  | "image"
  | "document"
  | "sheet"
  | "slides"
  | "video"
  | "audio"
  | "other";
export function fileKind(mime?: string): FileKind {
  for (const [kind, group] of Object.entries(kinds))
    if (mime && Object.values(group).includes(mime)) return kind as FileKind;
  return "other";
}

export function formatBytes(size?: number) {
  if (!size || size < 0) return "";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function chunkOffsets(size: number, chunk = fileChunkBytes) {
  const offsets: number[] = [];
  for (let offset = 0; offset < size; offset += chunk) offsets.push(offset);
  return offsets;
}

// Drive file IDs are URL-safe; anything else never reaches an iframe src.
const driveId = /^[A-Za-z0-9_-]{10,200}$/;
export function driveViewerUrl(id?: string) {
  return id && driveId.test(id)
    ? `https://drive.google.com/file/d/${id}/preview`
    : "";
}
// Photo grids load Google's resized copy instead of the whole original.
export function driveImageUrl(id: string | undefined, width: number) {
  return id && driveId.test(id)
    ? `https://drive.google.com/thumbnail?id=${id}&sz=w${Math.round(width)}`
    : "";
}
export function driveOpenUrl(id?: string) {
  return id && driveId.test(id) ? `https://drive.google.com/file/d/${id}/view` : "";
}
