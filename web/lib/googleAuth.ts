import { createPublicKey, verify, type webcrypto } from "node:crypto";

// Server-only. Verifies a Google ID token locally against Google's published keys, as Google
// recommends for production (its tokeninfo endpoint is meant for debugging only).
export const googleNonceCookie = "detwil_google_nonce";
export const googleKeysUrl = "https://www.googleapis.com/oauth2/v3/certs";
const issuers = ["accounts.google.com", "https://accounts.google.com"];
const clientIdPattern = /^[0-9]+-[0-9A-Za-z_]+\.apps\.googleusercontent\.com$/;

export type GoogleIdentity = {
  sub: string;
  email: string;
  emailVerified: true;
  name: string;
};
type GoogleKey = webcrypto.JsonWebKey & { kid?: string };

export class GoogleTokenError extends Error {
  constructor(message = "ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่") {
    super(message);
    this.name = "GoogleTokenError";
  }
}

export function validGoogleClientId(value: unknown): value is string {
  return typeof value === "string" && clientIdPattern.test(value);
}

let keyCache: { keys: GoogleKey[]; expires: number } | null = null;
export async function googleKeys(now = Date.now(), refresh = false) {
  if (!refresh && keyCache && keyCache.expires > now) return keyCache.keys;
  const response = await fetch(googleKeysUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new GoogleTokenError("เชื่อมต่อ Google ไม่สำเร็จ กรุณาลองใหม่");
  const body = await response.json();
  const keys: GoogleKey[] = Array.isArray(body?.keys) ? body.keys : [];
  const maxAge = Number(
    /max-age=(\d+)/.exec(response.headers.get("cache-control") || "")?.[1] || 3600,
  );
  keyCache = { keys, expires: now + Math.min(Math.max(maxAge, 60), 86400) * 1000 };
  return keys;
}

function decodeJson(part: string) {
  const value = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
  return value as Record<string, unknown>;
}

export async function verifyGoogleIdToken(
  token: unknown,
  options: { clientId: string; nonce: string; now?: number; keys?: GoogleKey[] },
): Promise<GoogleIdentity> {
  const now = options.now ?? Date.now();
  if (!validGoogleClientId(options.clientId))
    throw new GoogleTokenError("ยังไม่ได้ตั้งค่า Google Client ID ของเว็บไซต์");
  if (typeof token !== "string" || token.length > 4096) throw new GoogleTokenError();
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part)))
    throw new GoogleTokenError();
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = decodeJson(parts[0]);
    claims = decodeJson(parts[1]);
  } catch {
    throw new GoogleTokenError();
  }
  // Only Google's RS256 signatures are accepted; "none" and HMAC algorithms are refused.
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new GoogleTokenError();
  let keys = options.keys ?? (await googleKeys(now));
  let key = keys.find((item) => item.kid === header.kid);
  if (!key && !options.keys) {
    keys = await googleKeys(now, true); // Google rotates keys; fetch again once.
    key = keys.find((item) => item.kid === header.kid);
  }
  if (!key || key.kty !== "RSA") throw new GoogleTokenError();
  let signed = false;
  try {
    signed = verify(
      "RSA-SHA256",
      Buffer.from(`${parts[0]}.${parts[1]}`),
      createPublicKey({ key, format: "jwk" }),
      Buffer.from(parts[2], "base64url"),
    );
  } catch {
    signed = false;
  }
  if (!signed) throw new GoogleTokenError();
  const seconds = Math.floor(now / 1000);
  if (!issuers.includes(String(claims.iss))) throw new GoogleTokenError();
  if (claims.aud !== options.clientId) throw new GoogleTokenError();
  if (typeof claims.exp !== "number" || claims.exp < seconds - 60)
    throw new GoogleTokenError("การยืนยันบัญชี Google หมดอายุ กรุณากดเข้าสู่ระบบด้วย Google อีกครั้ง");
  if (typeof claims.iat !== "number" || claims.iat > seconds + 300) throw new GoogleTokenError();
  // The nonce ties the token to this browser's sign-in attempt (an HttpOnly cookie).
  if (!options.nonce || claims.nonce !== options.nonce)
    throw new GoogleTokenError("หน้าเข้าสู่ระบบหมดเวลา กรุณากดเข้าสู่ระบบด้วย Google อีกครั้ง");
  if (claims.email_verified !== true && claims.email_verified !== "true")
    throw new GoogleTokenError("อีเมลของบัญชี Google นี้ยังไม่ได้ยืนยัน");
  const sub = typeof claims.sub === "string" ? claims.sub : "";
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!/^[0-9A-Za-z_-]{1,255}$/.test(sub) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new GoogleTokenError();
  const name = typeof claims.name === "string" ? claims.name.trim().slice(0, 150) : "";
  return { sub, email, emailVerified: true, name };
}
