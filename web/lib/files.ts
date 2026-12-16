// Pure file rules shared by the editor, the viewer and tests. No imports on purpose:
// Node's test runner loads this file directly.

// Must match DETWIL_FILE_CHUNK_BYTES / DETWIL_FILE_MAX_BYTES in apps-script/FileService.gs.
// One 2 MiB chunk is about 2.8 MB as base64, under Vercel's ~4.5 MB request and response limit.
export const fileChunkBytes = 2 * 1024 * 1024;
export const maxFileBytes = 20 * 1024 * 1024;

const docx =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const pptx =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
export const fileTypes: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  docx,
  pptx,
};
export const officeMimes = [docx, pptx];

// Some systems report an empty type for Office files, so fall back to the extension.
export function fileMimeOf(name: string, type: string) {
  if (Object.values(fileTypes).includes(type)) return type;
  const extension = name.split(".").pop()?.toLowerCase() || "";
  return fileTypes[extension] || "";
}

export type FileKind = "pdf" | "image" | "document" | "slides" | "other";
export function fileKind(mime?: string): FileKind {
  if (mime === "application/pdf") return "pdf";
  if (mime && ["image/png", "image/jpeg", "image/webp"].includes(mime))
    return "image";
  if (mime === docx) return "document";
  if (mime === pptx) return "slides";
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
export function driveOpenUrl(id?: string) {
  return id && driveId.test(id) ? `https://drive.google.com/file/d/${id}/view` : "";
}
