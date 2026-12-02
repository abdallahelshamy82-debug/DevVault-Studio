import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOWS_INSTALLER_URL =
  "https://github.com/abdallahelshamy82-debug/DevVault-Studio/releases/latest/download/DevVault-Studio-Setup.exe";

export function GET() {
  return NextResponse.redirect(WINDOWS_INSTALLER_URL, { status: 302 });
}
