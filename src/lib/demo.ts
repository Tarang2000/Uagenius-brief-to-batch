// Demo mode: replays the assets and measured costs of one real batch through the full journey.
// No model is called. Every demo plan is marked (critic.demo_source) and the UI says so.
import { db, logEvent } from "./supabase";
import { estimateCost, Plan } from "./agent";
import { intelInputs, loadWinners, getClient, uploadsSummary } from "./plans";
import type { Attachment } from "./intake";
import { BatchConfig, normConfig } from "./config";

export const DEMO_SOURCE = process.env.DEMO_SOURCE_PLAN || "a73eb960-85d2-44ff-b374-0c8dac6f037b";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const baseHook = (id: string) => id.replace(/v\d+$/, "");
const baseKey = (key: string) => key.replace(/^hook:([^:]+)/, (_, h) => `hook:${baseHook(h)}`);

export async function demoSourceOf(planId: string): Promise<string | null> {
  const { data } = await db().from("plans").select("critic").eq("id", planId).single();
  return (data?.critic as { demo_source?: string } | null)?.demo_source ?? null;
}

export async function createDemoPlan(clientId: string, brief: string, parentId?: string, files: Attachment[] = [], config?: Partial<BatchConfig>) {
  const { data: src, error } = await db().from("plans").select("plan, critic").eq("id", DEMO_SOURCE).single();
  if (error || !src?.plan) throw new Error("Demo source batch not found. Set DEMO_SOURCE_PLAN to a finished batch id.");
  await sleep(3000); // let the planning screen play
  const client = await getClient(clientId);
  const critic = { ...(src.critic ?? {}), demo_source: DEMO_SOURCE, inputs: { ...intelInputs(client.brand.genre, await loadWinners()), uploads: uploadsSummary(files) } };
  // Demo replays the recorded batch (3 concepts, 5 hooks, 2 formats), so settings can only trim it.
  const cfg = normConfig(config);
  const base = src.plan as Plan;
  const hooks = base.hooks.slice(0, Math.min(base.hooks.length, cfg.ideas * cfg.variants));
  const plan: Plan = { ...base, hooks, concepts: base.concepts.filter((c) => hooks.some((h) => h.concept_id === c.id)), config: { ...cfg, ideas: hooks.length, variants: 1, concepts: new Set(hooks.map((h) => h.concept_id)).size } };
  if (cfg.ideas * cfg.variants > base.hooks.length) (critic as Record<string, unknown>).summary = `Demo mode replays a recorded batch of ${base.hooks.length} hooks, so it shows ${base.hooks.length} here. Live mode plans all ${cfg.ideas * cfg.variants}.`;
  const est = estimateCost(plan);
  const { data: row, error: e2 } = await db().from("plans").insert({ client_id: clientId, brief, parent_id: parentId ?? null, plan, critic, est_cost: est.total }).select().single();
  if (e2) throw new Error(e2.message);
  const { data: evs } = await db().from("events").select("kind, model, cost, ms").eq("plan_id", DEMO_SOURCE).in("kind", ["plan", "critic"]);
  for (const e of evs ?? []) await logEvent({ plan_id: row.id, kind: e.kind, model: e.model, cost: Number(e.cost), ms: e.ms, detail: { demo: true } });
  return { id: row.id as string, est };
}

export async function demoRevise(planId: string, note: string) {
  await sleep(4000);
  const { data } = await db().from("plans").select("critic").eq("id", planId).single();
  const critic = { ...(data!.critic ?? {}), summary: `Demo mode: the change "${note}" was noted. A live run would rewrite the plan with Opus.` };
  await db().from("plans").update({ critic }).eq("id", planId);
}

async function sourceScene(key: string) {
  const { data } = await db().from("scenes").select("*").eq("plan_id", DEMO_SOURCE).in("key", [key, baseKey(key)]);
  return data?.find((s) => s.key === key) ?? data?.[0] ?? null;
}

export async function demoStartScene(scene: { id: string; key: string; attempts: number }, instruction?: string) {
  const src = await sourceScene(scene.key);
  if (!src) throw new Error(`Demo has no asset for ${scene.key}`);
  await sleep(400);
  const patch: Record<string, unknown> = { status: "generating", started_at: new Date().toISOString(), polling_url: "demo", job_id: "demo", attempts: scene.attempts + 1, keyframe_url: src.keyframe_url, checks: src.checks ?? [], error: null };
  if (instruction) {
    patch.clip_url = null;
    patch.checks = [...(src.checks ?? []), { step: "edit", instruction, note: "Demo mode replays the original clip" }];
  }
  await db().from("scenes").update(patch).eq("id", scene.id);
  if (instruction) {
    const { data: s } = await db().from("scenes").select("plan_id, key").eq("id", scene.id).single();
    await db().from("ads").update({ status: "pending" }).eq("plan_id", s!.plan_id).contains("scene_keys", [s!.key]);
  }
  return { status: "generating", job: "demo" };
}

export async function demoPollScene(scene: { id: string; plan_id: string; key: string; role: string; started_at: string }) {
  const wait = scene.role === "hook" ? 3000 : 4500;
  const age = Date.now() - new Date(scene.started_at).getTime();
  if (age < wait + (scene.key.length % 3) * 500) return { status: "generating" };
  const src = await sourceScene(scene.key);
  await db().from("scenes").update({ status: "done", clip_url: src.clip_url, model: src.model, cost: src.cost, finished_at: new Date().toISOString() }).eq("id", scene.id);
  await logEvent({ plan_id: scene.plan_id, kind: "clip", model: src.model, cost: Number(src.cost), ms: age, detail: { key: scene.key, demo: true } });
  return { status: "done" };
}

export async function demoRenderAd(adId: string) {
  const t0 = Date.now();
  const { data: ad } = await db().from("ads").select("*").eq("id", adId).single();
  await db().from("ads").update({ status: "rendering" }).eq("id", adId);
  await sleep(1500);
  const { data: srcAds } = await db().from("ads").select("*").eq("plan_id", DEMO_SOURCE).eq("format", ad.format);
  const src = srcAds?.find((a) => a.hook_id === ad.hook_id) ?? srcAds?.find((a) => a.hook_id === baseHook(ad.hook_id)) ?? srcAds?.[0];
  if (!src?.render_url) throw new Error("Demo has no rendered ad for this hook");
  await db().from("ads").update({ status: "ready", render_url: src.render_url, qa: src.qa, cost: src.cost, render_ms: Date.now() - t0, version: (ad.version ?? 0) + 1, approved: null }).eq("id", adId);
  await logEvent({ plan_id: ad.plan_id, kind: "render", model: "ffmpeg", ms: src.render_ms ?? Date.now() - t0, detail: { ad: adId, demo: true } });
  await logEvent({ plan_id: ad.plan_id, kind: "qa", model: "anthropic/claude-haiku-5.5", cost: 0.0005, ms: 3800, detail: { ad: adId, demo: true } });
  return { url: src.render_url, qa: src.qa };
}

const DEMO_VARIANTS = ["Bet you can't stop at one merge", "This pastry chain is so satisfying", "Only 2% finish this bakery"];
export function demoMoreHooks(plan: Plan, winnerId: string, n: number) {
  const w = plan.hooks.find((h) => h.id === winnerId)!;
  return Array.from({ length: n }, (_, i) => ({ ...w, id: `${baseHook(w.id)}v${i + 1}`, line: DEMO_VARIANTS[i % DEMO_VARIANTS.length], hypothesis: `Variant of a winning ${w.template} hook (demo).` }));
}
