import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  callWorkApi,
  errorResponse,
  sessionCookie,
  WorkApiError,
} from "@/lib/workServer";
import type {
  Identity,
  PublicList,
  SchoolLibrary,
  Workspace,
} from "@/lib/works";
import { isSameOrigin } from "@/lib/requestSecurity";
import { allowAuthAttempt } from "@/lib/rateLimit";
import {
  GoogleTokenError,
  googleNonceCookie,
  verifyGoogleIdToken,
} from "@/lib/googleAuth";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const actions = [
  "googleLogin",
  "register",
  "session",
  "workspace",
  "logout",
  "myWorks",
  "getWork",
  "saveWork",
  "workflow",
  "uploadFile",
  "attachFile",
  "uploadStart",
  "uploadChunk",
  "filePreview",
  "adminData",
  "saveSchool",
  "createUser",
  "archiveData",
  "archiveImport",
  "archiveDelete",
  "participationData",
  "participationSave",
  "reviewData",
  "reviewSettings",
  "reviewApprove",
  "switchRole",
  "requestRoles",
  "roleDecision",
  "assignRoles",
  "relinkGoogle",
];
// These start a session from a Google ID token instead of an existing session cookie.
const googleActions = ["googleLogin", "register"];

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    // view=schools answers with the numbers of each school instead of a list of works.
    if (params.get("view") === "schools") {
      const library = await callWorkApi<SchoolLibrary>("publicSchools", {
        school: params.get("school") || "",
        year: params.get("year"),
      });
      return NextResponse.json(
        { ok: true, data: library },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const data = await callWorkApi<PublicList>("publicWorks", {
      school: params.get("school"),
      search: params.get("search"),
      type: params.get("type"),
      group: params.get("group"),
      year: params.get("year"),
      grade: params.get("grade"),
      semester: params.get("semester"),
      page: params.get("page"),
      size: params.get("size"),
    });
    return NextResponse.json(
      { ok: true, data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    // Next's internal bind address can differ from the public Host behind a proxy.
    const protocol = (
      request.headers.get("x-forwarded-proto") ||
      request.nextUrl.protocol.replace(":", "")
    )
      .split(",")[0]
      .trim();
    if (
      !isSameOrigin(
        request.headers.get("origin"),
        request.headers.get("host"),
        protocol,
      ) ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      throw new WorkApiError("FORBIDDEN", "คำขอไม่ได้มาจากเว็บไซต์นี้");
    if (!request.headers.get("content-type")?.startsWith("application/json"))
      throw new WorkApiError("VALIDATION", "รูปแบบคำขอไม่ถูกต้อง");
    // One 2 MiB file chunk as base64 plus the work content fits here, and under Vercel's limit.
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 3000000)
      throw new WorkApiError(
        "VALIDATION",
        "ข้อมูลต่อคำขอใหญ่เกินกำหนด กรุณาลองใหม่อีกครั้ง",
      );
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new WorkApiError("VALIDATION", "ข้อมูล JSON ไม่ถูกต้อง");
    }
    if (!body || !actions.includes(body.action))
      throw new WorkApiError("VALIDATION", "ไม่พบคำสั่ง");
    const input =
      body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
        ? (body.payload as Record<string, unknown>)
        : {};
    const jar = await cookies();
    const token = jar.get(sessionCookie)?.value || "";
    if (!googleActions.includes(body.action) && !token)
      throw new WorkApiError("UNAUTHORIZED", "กรุณาเข้าสู่ระบบ");
    if ([...googleActions, "createUser", "relinkGoogle"].includes(body.action)) {
      const ip = (request.headers.get("x-forwarded-for") || "local")
        .split(",")[0]
        .trim()
        .slice(0, 80);
      if (!allowAuthAttempt(ip))
        throw new WorkApiError(
          "RATE_LIMIT",
          "ทำรายการบ่อยเกินไป กรุณารอแล้วลองใหม่",
        );
    }
    if (googleActions.includes(body.action)) {
      let google;
      try {
        google = await verifyGoogleIdToken(input.credential, {
          clientId: process.env.GOOGLE_CLIENT_ID || "",
          nonce: jar.get(googleNonceCookie)?.value || "",
        });
      } catch (error) {
        throw new WorkApiError(
          "UNAUTHORIZED",
          error instanceof GoogleTokenError
            ? error.message
            : "ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่",
        );
      }
      // Apps Script receives only the verified identity, never the token or browser claims.
      const { credential: _credential, google: _forged, ...rest } = input;
      const result = await callWorkApi<{
        token: string;
        user: Identity;
        maxAge?: number;
        workspace?: Workspace;
      }>(body.action, { ...rest, google });
      const response = NextResponse.json({
        ok: true,
        data: { ...result.user, workspace: result.workspace },
      });
      response.cookies.set(sessionCookie, result.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: result.maxAge === 2592000 ? 2592000 : 28800,
      });
      // One sign-in per nonce: a later attempt starts a new one.
      response.cookies.delete({ name: googleNonceCookie, path: "/api" });
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    const data = await callWorkApi(body.action, input, token);
    const response = NextResponse.json(
      { ok: true, data },
      { headers: { "Cache-Control": "no-store" } },
    );
    if (body.action === "logout") response.cookies.delete(sessionCookie);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
