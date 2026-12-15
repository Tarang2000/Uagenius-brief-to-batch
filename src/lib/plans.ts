import { db, logEvent } from "./supabase";
import { Brand, Memory, PlanRun, estimateCost, makePlan, setWinners } from "./agent";
import { readBriefUrls } from "./intake";
import { SEED_WINNERS, Winner, INTEL_SOURCE, TOP_CREATIVES, BENCHMARKS, HOOK_TRENDS, genreKey } from "./intel";

// Winners library: seed winners plus approved hooks from every client that consented to share.
export async function loadWinners(): Promise<Winner[]> {
  const { data } = await db().from("clients").select("name, brand, memory, share_learnings").eq("share_learnings", true);
  const shared: Winner[] = (data ?? []).flatMap((c) => ((c.memory?.approved ?? []) as { template: string; angle: string; line: string }[]).map((m) => ({ ...m, genre: c.brand?.genre ?? "", source: "Approved by a consenting client" })));
  const w = [...shared.reverse(), ...SEED_WINNERS];
  setWinners(w);
  return w;
}

export function intelInputs(genre: string, winners: Winner[]) {
  return { source: INTEL_SOURCE, genre: genreKey(genre), trends: HOOK_TRENDS[genreKey(genre)]?.length ?? 0, creatives: TOP_CREATIVES.length, benchmarks: BENCHMARKS.length, winners: winners.length };
}

export async function getClient(id?: string) {
  const q = db().from("clients").select("*").order("created_at").limit(1);
  const { data, error } = id ? await db().from("clients").select("*").eq("id", id).limit(1) : await q;
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No client found. Run supabase/schema.sql first.");
  return data[0] as { id: string; name: string; agency: string; brand: Brand; memory: Memory; share_learnings: boolean };
}

export async function savePlanRun(planId: string, run: PlanRun) {
  const est = estimateCost(run.plan);
  await db().from("plans").update({ plan: run.plan, critic: run.critic, est_cost: est.total }).eq("id", planId);
  for (const s of run.steps) await logEvent({ plan_id: planId, kind: s.kind, model: s.model, cost: s.cost, ms: s.ms });
  return est;
}

export async function createPlan(clientId: string, brief: string, parentId?: string, extra?: string) {
  const client = await getClient(clientId);
  const { data: row, error } = await db().from("plans").insert({ client_id: client.id, brief, parent_id: parentId ?? null }).select().single();
  if (error) throw new Error(error.message);
  const winners = await loadWinners();
  const read = await readBriefUrls(brief);
  // Product images from the store page steer keyframes along with the brand references.
  const pageImages = read.pages.map((p) => p.image).filter(Boolean) as string[];
  const brand = pageImages.length ? { ...client.brand, references: [...(client.brand.references ?? []), ...pageImages].slice(0, 4) } : client.brand;
  const run = await makePlan(brief, brand, client.memory, [read.text, extra].filter(Boolean).join("\n\n") || undefined);
  (run.critic as Record<string, unknown>).inputs = { ...intelInputs(client.brand.genre, winners), pages: read.pages };
  const est = await savePlanRun(row.id, run);
  return { id: row.id as string, est };
}
