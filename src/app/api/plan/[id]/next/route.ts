// Closes the loop: results of this batch become context for the next plan.
import { db } from "@/lib/supabase";
import { createPlan } from "@/lib/plans";
import { ok, fail, Ctx } from "@/lib/http";
import type { Plan } from "@/lib/agent";
import { demoSourceOf, createDemoPlan } from "@/lib/demo";
export const maxDuration = 300;

export async function POST(_: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const sb = db();
    const { data: p } = await sb.from("plans").select("*").eq("id", id).single();
    const { data: results } = await sb.from("results").select("*").eq("plan_id", id);
    const { data: ads } = await sb.from("ads").select("id, hook_id, format").eq("plan_id", id);
    const plan = p.plan as Plan;
    const lines = (results ?? []).map((r) => {
      const ad = ads?.find((a) => a.id === r.ad_id);
      const h = plan.hooks.find((x) => x.id === ad?.hook_id);
      const ipm = r.impressions ? (r.installs / r.impressions) * 1000 : 0;
      const cpi = r.installs ? r.spend / r.installs : 0;
      return { ipm, text: `- [${h?.template}/${h?.angle}] "${h?.line}" (${ad?.format}s): IPM ${ipm.toFixed(1)}, CPI $${cpi.toFixed(2)}` };
    }).sort((a, b) => b.ipm - a.ipm);
    if (!lines.length) return fail("Upload results first", 400);
    const extra = `Results from the previous batch for this game (best first). Double down on what won, drop what lost, and test one new idea:\n${lines.map((l) => l.text).join("\n")}`;
    // The next round keeps the batch settings chosen in the brief box.
    const cfg = plan.config;
    const r = (await demoSourceOf(id)) ? await createDemoPlan(p.client_id, p.brief, id, [], cfg) : await createPlan(p.client_id, p.brief, id, extra, [], cfg);
    return ok(r);
  } catch (e) { return fail(e); }
}
