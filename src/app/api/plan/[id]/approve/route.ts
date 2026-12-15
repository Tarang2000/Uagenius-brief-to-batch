// Checkpoint 1: the strategist approves the plan and budget. Creates every scene and ad row.
import { db, logEvent } from "@/lib/supabase";
import { batchRows, estimateCost, Plan } from "@/lib/agent";
import { ok, fail, Ctx } from "@/lib/http";

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { budget_cap } = await req.json().catch(() => ({}));
    const sb = db();
    const { data: p } = await sb.from("plans").select("*").eq("id", id).single();
    if (p.status === "approved") return ok({ already: true });
    const cap = Number(budget_cap ?? p.budget_cap ?? 15);
    const est = estimateCost(p.plan as Plan);
    if (est.total > cap) return fail(`Estimated $${est.total.toFixed(2)} is over the $${cap} cap. Raise the cap or cut hooks.`, 400);
    const blocks = (p.critic?.checks ?? []).filter((c: { level: string }) => c.level === "block");
    if (blocks.length) return fail(`Plan has blocking issues: ${blocks.map((b: { msg: string }) => b.msg).join("; ")}`, 400);
    const { scenes, ads } = batchRows(p.plan as Plan);
    const { error: e1 } = await sb.from("scenes").insert(scenes.map((s) => ({ ...s, plan_id: id })));
    if (e1) throw new Error(e1.message);
    const { error: e2 } = await sb.from("ads").insert(ads.map((a) => ({ ...a, plan_id: id })));
    if (e2) throw new Error(e2.message);
    await sb.from("plans").update({ status: "approved", approved_at: new Date().toISOString(), budget_cap: cap }).eq("id", id);
    await logEvent({ plan_id: id, kind: "checkpoint1", detail: { scenes: scenes.length, ads: ads.length, est: est.total } });
    return ok({ scenes: scenes.length, ads: ads.length });
  } catch (e) { return fail(e); }
}
