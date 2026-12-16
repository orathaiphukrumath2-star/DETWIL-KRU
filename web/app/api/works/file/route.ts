import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { fileResponseHeaders, trustedFileMime } from "@/lib/fileResponse";
import {
  callWorkApi,
  errorResponse,
  sessionCookie,
  WorkApiError,
} from "@/lib/workServer";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Each response carries at most one 2 MiB part (Vercel limits a response to ~4.5 MB).
// part=1 asks for one part at offset; without it, only files that fit in one part are served.
export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams;
    const part = query.get("part") === "1";
    const offset = part
      ? Math.max(0, Math.floor(Number(query.get("offset")) || 0))
      : 0;
    const result = await callWorkApi<{
      name: string;
      mime: string;
      base64: string;
      size?: number;
      offset?: number;
    }>(
      "downloadFile",
      {
        id: query.get("work"),
        fileId: query.get("file"),
        preview: query.get("preview") === "1",
        variant: query.get("variant") === "pdf" ? "pdf" : "original",
        offset,
      },
      (await cookies()).get(sessionCookie)?.value || "",
    );
    if (result.base64.length > 2800000)
      throw new WorkApiError("VALIDATION", "ไฟล์มีขนาดใหญ่เกินกำหนด");
    const bytes = Buffer.from(result.base64, "base64");
    const size = Number(result.size) || bytes.length;
    if (!part && bytes.length < size)
      throw new WorkApiError(
        "VALIDATION",
        "ไฟล์นี้มีขนาดใหญ่ กรุณาเปิดหรือดาวน์โหลดจากหน้าผลงาน",
      );
    return new Response(bytes, {
      headers: {
        ...fileResponseHeaders(
          result.name,
          result.mime,
          !part && query.get("inline") === "1",
        ),
        "X-DETWIL-File-Size": String(size),
        "X-DETWIL-Offset": String(Number(result.offset) || offset),
        "X-DETWIL-Mime": trustedFileMime(result.mime),
        "X-DETWIL-File-Name": encodeURIComponent(
          String(result.name || "file").replace(/[\r\n]/g, ""),
        ),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
