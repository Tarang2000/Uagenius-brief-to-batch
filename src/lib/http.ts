import { NextResponse } from "next/server";
export function ok(data: unknown, init?: ResponseInit) { return NextResponse.json(data, init); }
export function fail(e: unknown, status = 500) {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(msg);
  return NextResponse.json({ error: msg }, { status });
}
export type Ctx = { params: Promise<{ id: string }> };
