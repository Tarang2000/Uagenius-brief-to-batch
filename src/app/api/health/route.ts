// Setup check: says which settings are present (never their values) and whether the database answers.
import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { music } from "@/lib/openrouter";
import { readPage } from "@/lib/intake";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams.get("url");
  if (u) return NextResponse.json(await readPage(u));
  if (new URL(req.url).searchParams.get("music") === "1") {
    try { const m = await music("30 second cosy upbeat instrumental loop for a mobile game ad, ukulele and soft synth, no vocals"); return NextResponse.json({ ok: true, bytes: m.bytes.length, head: m.bytes.subarray(0, 4).toString("hex"), ms: m.ms, shape: m.shape }); }
    catch (e) { return NextResponse.json({ ok: false, error: (e as Error).message }); }
  }
  const env = {
    OPENROUTER_API_KEY: !!process.env.OPENROUTER_API_KEY,
    SUPABASE_URL: !!process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    similar: Object.keys(process.env).filter((k) => /SUPA|OPENROUTER/i.test(k)),
    vercel_env: process.env.VERCEL_ENV ?? null,
  };
  let database: string = "not checked";
  try {
    const { count, error } = await db().from("clients").select("*", { count: "exact", head: true });
    database = error ? `error: ${error.message}` : `ok, ${count} client(s)`;
  } catch (e) { database = `error: ${(e as Error).message}`; }
  return NextResponse.json({ env, database });
}
