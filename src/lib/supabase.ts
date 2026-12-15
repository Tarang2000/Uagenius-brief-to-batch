import { createClient, SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (client) return client;
  const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL)?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
  client = createClient(url, key, { auth: { persistSession: false } });
  return client;
}

export async function upload(path: string, bytes: Buffer, contentType: string): Promise<string> {
  const { error } = await db().storage.from("media").upload(path, bytes, { contentType, upsert: true });
  if (error) throw new Error(`storage upload ${path}: ${error.message}`);
  const { data } = db().storage.from("media").getPublicUrl(path);
  return `${data.publicUrl}?v=${Date.now()}`;
}

export async function logEvent(e: { plan_id?: string | null; kind: string; model?: string; cost?: number; ms?: number; detail?: unknown }) {
  await db().from("events").insert({ plan_id: e.plan_id ?? null, kind: e.kind, model: e.model ?? null, cost: e.cost ?? 0, ms: e.ms ?? 0, detail: e.detail ?? null });
}
