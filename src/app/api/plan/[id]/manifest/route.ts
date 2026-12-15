// Export manifest: one row per ad, with the test variables a media buyer needs.
import { db } from "@/lib/supabase";
import { fail, Ctx } from "@/lib/http";
import type { Plan } from "@/lib/agent";

export async function GET(_: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { data: p } = await db().from("plans").select("plan").eq("id", id).single();
    const plan = p!.plan as Plan;
    const { data: ads } = await db().from("ads").select("*").eq("plan_id", id).order("format").order("hook_id");
    const q = (s: unknown) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const rows = [["ad_id", "file", "format", "hook_id", "template", "angle", "hook_line", "concept", "hypothesis", "approved", "qa_score", "cost_usd", "impressions", "installs", "spend"].join(",")];
    for (const a of ads ?? []) {
      const h = plan.hooks.find((x) => x.id === a.hook_id);
      const c = plan.concepts.find((x) => x.id === a.concept_id);
      rows.push([a.id, a.render_url, a.format === "15" ? "15s 9:16" : "30s 16:9", a.hook_id, h?.template, h?.angle, h?.line, c?.name, h?.hypothesis, a.approved, a.qa?.score, Number(a.cost).toFixed(3), "", "", ""].map(q).join(","));
    }
    return new Response(rows.join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="batch-${id.slice(0, 8)}.csv"` } });
  } catch (e) { return fail(e); }
}
