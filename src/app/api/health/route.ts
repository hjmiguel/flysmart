import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({ service: "flysmart", status: "ok", timestamp: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
