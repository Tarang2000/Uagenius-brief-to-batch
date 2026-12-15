// "Save as playbook": keep a set of hooks the client liked as a reusable starting point.
import { db } from "@/lib/supabase";
import { getClient } from "@/lib/plans";
import { ok, fail } from "@/lib/http";
import type { Plan } from "@/lib/agent";

export async function POST(req: Request) {
  try {
    const { plan_id, name, hook_ids } = await req.json();
    const { data: p } = await db().from("plans").select("client_id, plan").eq("id", plan_id).single();
    const client = await getClient(p!.client_id);
    const hooks = (p!.plan as Plan).hooks.filter((h) => hook_ids.includes(h.id)).map((h) => ({ template: h.template, angle: h.angle, line: h.line }));
    const memory = { ...client.memory, playbooks: [...(client.memory.playbooks ?? []), { name, hooks }] };
    await db().from("clients").update({ memory }).eq("id", client.id);
    return ok({ memory });
  } catch (e) { return fail(e); }
}
