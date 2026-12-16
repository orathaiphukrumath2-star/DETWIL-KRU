import { memberApi, MemberApiError } from "./workClient";
import type { Work, WorkContent } from "./works";

import { chunkOffsets, fileChunkBytes, maxFileBytes } from "./files";

export * from "./files";

function readBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("อ่านไฟล์ไม่สำเร็จ"));
    reader.readAsDataURL(blob);
  });
}

export async function fileToBase64(file: Blob) {
  return await readBase64(file);
}

// Uploads one chunk per request. Only the last request saves the work, with the editor's current content.
export async function uploadLargeFile(
  input: {
    work: Work;
    content: WorkContent;
    file: File;
    mime: string;
    category: string;
    title: string;
    note: string;
    isPublic: boolean;
  },
  onProgress: (value: number) => void,
) {
  const start = await memberApi<{ uploadId: string; chunkSize: number }>(
    "uploadStart",
    {
      id: input.work.id,
      versionId: input.work.versionId,
      name: input.file.name,
      mime: input.mime,
      size: input.file.size,
      category: input.category,
      title: input.title,
      note: input.note,
      isPublic: input.isPublic,
    },
  );
  if (start.chunkSize !== fileChunkBytes)
    throw new MemberApiError(
      "UNAVAILABLE",
      "ระบบหลังบ้านยังไม่ได้อัปเดตให้รองรับไฟล์ใหญ่ กรุณาแจ้งผู้ดูแล",
    );
  let result: unknown = null;
  onProgress(0);
  for (const offset of chunkOffsets(input.file.size)) {
    const end = Math.min(offset + fileChunkBytes, input.file.size);
    const last = end === input.file.size;
    result = await memberApi("uploadChunk", {
      uploadId: start.uploadId,
      offset,
      base64: await readBase64(input.file.slice(offset, end)),
      ...(last
        ? { versionId: input.work.versionId, content: input.content }
        : {}),
    });
    onProgress(end / input.file.size);
  }
  return result as Work;
}

async function readError(response: Response) {
  try {
    const body = await response.json();
    return new MemberApiError(
      String(body?.error?.code || "UNAVAILABLE"),
      String(body?.error?.message || "เปิดไฟล์ไม่สำเร็จ กรุณาลองใหม่"),
    );
  } catch {
    return new MemberApiError("UNAVAILABLE", "เปิดไฟล์ไม่สำเร็จ กรุณาลองใหม่");
  }
}

// Reassembles a file from 2 MiB parts served by /api/works/file.
export async function downloadFileBlob(
  workId: string,
  fileId: string,
  options: {
    preview: boolean;
    variant?: "original" | "pdf";
    signal?: AbortSignal;
    onProgress?: (value: number) => void;
  },
) {
  const parts: ArrayBuffer[] = [];
  let offset = 0;
  let size = 1;
  let name = "file";
  let mime = "application/octet-stream";
  const maxRounds = Math.ceil(maxFileBytes / fileChunkBytes) + 1;
  for (let round = 0; offset < size; round++) {
    if (round >= maxRounds)
      throw new MemberApiError("VALIDATION", "ไฟล์มีขนาดใหญ่เกินกำหนด");
    const params = new URLSearchParams({
      work: workId,
      file: fileId,
      part: "1",
      offset: String(offset),
    });
    if (options.preview) params.set("preview", "1");
    if (options.variant === "pdf") params.set("variant", "pdf");
    let response: Response;
    try {
      response = await fetch(`/api/works/file?${params}`, {
        cache: "no-store",
        credentials: "same-origin",
        signal: options.signal,
      });
    } catch (error) {
      if (options.signal?.aborted) throw error;
      throw new MemberApiError(
        "NETWORK",
        "เชื่อมต่อเว็บไซต์ไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่",
      );
    }
    if (!response.ok) throw await readError(response);
    const buffer = await response.arrayBuffer();
    size = Number(response.headers.get("X-DETWIL-File-Size"));
    if (
      !buffer.byteLength ||
      !Number.isFinite(size) ||
      size <= 0 ||
      size > maxFileBytes
    )
      throw new MemberApiError("UNAVAILABLE", "ข้อมูลไฟล์ไม่สมบูรณ์ กรุณาลองใหม่");
    try {
      name = decodeURIComponent(response.headers.get("X-DETWIL-File-Name") || "") || name;
    } catch {
      // Keep the generic name when the header is malformed.
    }
    mime = response.headers.get("X-DETWIL-Mime") || mime;
    parts.push(buffer);
    offset += buffer.byteLength;
    options.onProgress?.(Math.min(1, offset / size));
  }
  return { blob: new Blob(parts, { type: mime }), name, mime };
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
