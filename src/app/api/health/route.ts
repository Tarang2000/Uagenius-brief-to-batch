// Setup check: says which settings are present (never their values) and whether the database answers.
import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
export const dynamic = "force-dynamic";

export async function GET() {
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
