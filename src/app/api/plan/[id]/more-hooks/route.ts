// "More hooks like this winner": adds variants of one hook and queues their scenes and ads.
import { db, logEvent } from "@/lib/supabase";
import { moreHooks, batchRows, Plan, configOf } from "@/lib/agent";
import { getClient } from "@/lib/plans";
import { ok, fail, Ctx } from "@/lib/http";
import { demoSourceOf, demoMoreHooks } from "@/lib/demo";
export const maxDuration = 300;

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { hook_id, n } = await req.json();
    const sb = db();
    const { data: p } = await sb.from("plans").select("*").eq("id", id).single();
    const client = await getClient(p.client_id);
    const plan = p.plan as Plan;
    const count = Math.min(Number(n ?? configOf(plan).perWinner), 4);
    const r = (await demoSourceOf(id)) ? { hooks: demoMoreHooks(plan, hook_id, count), cost: 0.02, ms: 9000, model: "anthropic/claude-opus-5.5" } : await moreHooks(plan, client.brand, hook_id, count);
    const fresh = r.hooks.filter((h) => !plan.hooks.some((x) => x.id === h.id));
    plan.hooks.push(...fresh);
    await sb.from("plans").update({ plan }).eq("id", id);
    await logEvent({ plan_id: id, kind: "more-hooks", model: r.model, cost: r.cost, ms: r.ms, detail: { from: hook_id, ids: fresh.map((h) => h.id) } });
    const { scenes, ads } = batchRows(plan, fresh.map((h) => h.id));
    const hookScenes = scenes.filter((s) => s.role === "hook");
    if (hookScenes.length) await sb.from("scenes").insert(hookScenes.map((s) => ({ ...s, plan_id: id })));
    if (ads.length) await sb.from("ads").insert(ads.map((a) => ({ ...a, plan_id: id })));
    return ok({ hooks: fresh });
  } catch (e) { return fail(e); }
}
