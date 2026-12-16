import { NextResponse } from "next/server";
import { getAppsScriptHealth } from "@/lib/appsScript";
import { detwilProject } from "@/lib/detwil";
import { sheetCount } from "@/lib/schema";
import { validGoogleClientId } from "@/lib/googleAuth";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET() {
  const appsScript = await getAppsScriptHealth();
  return NextResponse.json({
    ok: appsScript.ok,
    system: detwilProject.shortName,
    phase: detwilProject.currentPhase,
    sheetCount,
    // Readiness only; the values themselves are never returned.
    googleSignIn: {
      clientConfigured: validGoogleClientId(process.env.GOOGLE_CLIENT_ID),
      gatewayConfigured: (process.env.APPS_SCRIPT_SHARED_SECRET || "").length >= 32,
    },
    appsScript,
    timestamp: new Date().toISOString(),
  }, {
    status: appsScript.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
