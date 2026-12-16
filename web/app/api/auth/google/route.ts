import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { googleNonceCookie, validGoogleClientId } from "@/lib/googleAuth";

export const dynamic = "force-dynamic";

// Starts one Google sign-in attempt: the nonce goes into Google's token and an HttpOnly cookie,
// and the server accepts the token only when both match.
export async function GET() {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  if (!validGoogleClientId(clientId))
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "CONFIGURATION",
          message: "ยังไม่ได้ตั้งค่าการเข้าสู่ระบบด้วย Google กรุณาติดต่อผู้ดูแลระบบ",
        },
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  const nonce = randomBytes(24).toString("base64url");
  const response = NextResponse.json(
    { ok: true, data: { clientId, nonce } },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(googleNonceCookie, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api",
    maxAge: 1800,
  });
  return response;
}
