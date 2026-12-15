// Running credit balance for the workspace (Agency plan) plus insight credits earned from shared data.
// Same rule as the pricing doc: 1 free ad per shared creative result, 1 per 4 confirmed feedback
// verdicts, 2 per reused playbook; capped at 20% of the plan's included ads.
import { db } from "@/lib/supabase";
import { ok, fail } from "@/lib/http";
import { confirmedOf, VERDICTS_PER_CREDIT, type FeedbackItem } from "@/lib/learnings";
export const dynamic = "force-dynamic";

const PLAN = { name: "Agency", included: 500, cap: 100 }; // Starter 40/8, Studio 150/30, Agency 500/100

export async function GET() {
  try {
    const sb = db();
    const month = new Date(); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0);
    const [{ data: clients }, { data: plans }] = await Promise.all([
      sb.from("clients").select("id, share_learnings, memory"),
      sb.from("plans").select("id, client_id, brief, status, created_at").gte("created_at", month.toISOString()),
    ]);
    const ids = (plans ?? []).map((p) => p.id);
    const [{ data: ads }, { data: results }] = ids.length
      ? await Promise.all([sb.from("ads").select("id, plan_id, status").in("plan_id", ids), sb.from("results").select("ad_id, plan_id").in("plan_id", ids)])
      : [{ data: [] }, { data: [] }];
    const used = (ads ?? []).filter((a) => a.status !== "failed").length;
    const sharing = new Set((clients ?? []).filter((c) => c.share_learnings).map((c) => c.id));
    const planClient = new Map((plans ?? []).map((p) => [p.id, p.client_id]));
    const shared = new Set((results ?? []).filter((r) => sharing.has(planClient.get(r.plan_id))).map((r) => r.ad_id ?? `${r.plan_id}`)).size;
    const confirmed = (clients ?? []).filter((c) => c.share_learnings).reduce((n, c) => n + confirmedOf((c.memory?.feedback ?? []) as FeedbackItem[]), 0);
    const playbooks = (plans ?? []).filter((p) => /Start from playbook "/.test(p.brief ?? "") && sharing.has(p.client_id)).length;
    const raw = shared + Math.floor(confirmed / VERDICTS_PER_CREDIT) + playbooks * 2;
    const earned = Math.min(PLAN.cap, raw);
    return ok({
      plan: PLAN.name, included: PLAN.included, used, earned, cap: PLAN.cap,
      balance: PLAN.included - used + earned,
      parts: { shared, verdicts: confirmed, playbooks },
      next: confirmed % VERDICTS_PER_CREDIT,
    });
  } catch (e) { return fail(e); }
}
