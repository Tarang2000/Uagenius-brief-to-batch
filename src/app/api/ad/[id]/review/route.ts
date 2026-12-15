// Checkpoint 2 (review by exception). Approvals and rejections become brand memory for the next plan.
import { db, logEvent } from "@/lib/supabase";
import { getClient } from "@/lib/plans";
import { ok, fail, Ctx } from "@/lib/http";
import type { Plan } from "@/lib/agent";

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { approved, note } = await req.json();
    const sb = db();
    const { data: ad } = await sb.from("ads").update({ approved, note: note ?? null }).eq("id", id).select().single();
    const { data: p } = await sb.from("plans").select("client_id, plan").eq("id", ad.plan_id).single();
    const h = (p!.plan as Plan).hooks.find((x) => x.id === ad.hook_id);
    const client = await getClient(p!.client_id);
    const item = { template: h!.template, angle: h!.angle, line: h!.line, note: note || undefined };
    const mem = client.memory;
    const key = (m: { line: string }) => m.line;
    const approvedL = mem.approved.filter((m) => key(m) !== item.line);
    const rejectedL = mem.rejected.filter((m) => key(m) !== item.line);
    (approved ? approvedL : rejectedL).push(item);
    await sb.from("clients").update({ memory: { ...mem, approved: approvedL.slice(-20), rejected: rejectedL.slice(-20) } }).eq("id", client.id);
    await logEvent({ plan_id: ad.plan_id, kind: "checkpoint2", detail: { ad: id, approved, note } });
    return ok({ ok: true });
  } catch (e) { return fail(e); }
}
