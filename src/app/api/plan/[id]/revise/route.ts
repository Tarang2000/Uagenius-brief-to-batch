import { db } from "@/lib/supabase";
import { revisePlan, Plan } from "@/lib/agent";
import { getClient, savePlanRun, loadWinners } from "@/lib/plans";
import { ok, fail, Ctx } from "@/lib/http";
import { demoSourceOf, demoRevise } from "@/lib/demo";
export const maxDuration = 300;

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { note } = await req.json();
    const { data: p } = await db().from("plans").select("*").eq("id", id).single();
    if (p.status !== "draft") return fail("Plan already approved", 400);
    if (await demoSourceOf(id)) { await demoRevise(id, note); return ok({ demo: true }); }
    const client = await getClient(p.client_id);
    await loadWinners();
    const run = await revisePlan(p.brief, client.brand, client.memory, p.plan as Plan, note);
    const est = await savePlanRun(id, run);
    return ok({ est });
  } catch (e) { return fail(e); }
}
