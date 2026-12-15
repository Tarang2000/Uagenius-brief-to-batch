import { db } from "@/lib/supabase";
import { ok, fail, Ctx } from "@/lib/http";
import { estimateCost, Plan, Brand } from "@/lib/agent";
import { statedAssumptions } from "@/lib/assumptions";
export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const sb = db();
    const { data: plan, error } = await sb.from("plans").select("*, clients(id, name, agency, brand, memory, share_learnings)").eq("id", id).single();
    if (error) throw new Error(error.message);
    const [{ data: scenes }, { data: ads }, { data: events }, { data: results }] = await Promise.all([
      sb.from("scenes").select("*").eq("plan_id", id).order("format").order("key"),
      sb.from("ads").select("*").eq("plan_id", id).order("format").order("hook_id"),
      sb.from("events").select("*").eq("plan_id", id).order("created_at"),
      sb.from("results").select("*").eq("plan_id", id),
    ]);
    const spent = (events ?? []).reduce((a, e) => a + Number(e.cost ?? 0), 0);
    const byKind: Record<string, { n: number; cost: number; ms: number }> = {};
    for (const e of (events ?? []).filter((x) => x.kind !== "comment")) {
      const k = e.kind.split(".")[0];
      byKind[k] ??= { n: 0, cost: 0, ms: 0 };
      byKind[k].n++; byKind[k].cost += Number(e.cost ?? 0); byKind[k].ms += e.ms ?? 0;
    }
    const est = plan.plan ? estimateCost(plan.plan as Plan) : null;
    const stated = statedAssumptions(plan.clients?.brand as Brand, plan.critic, plan.brief ?? "", plan.status === "approved");
    return ok({ plan, scenes, ads, events, results, spent, byKind, est, stated });
  } catch (e) { return fail(e); }
}
