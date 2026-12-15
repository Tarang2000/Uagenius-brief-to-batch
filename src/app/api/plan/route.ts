import { createPlan, getClient } from "@/lib/plans";
import { ok, fail } from "@/lib/http";
import { createDemoPlan } from "@/lib/demo";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { client_id, brief, demo, files, config } = await req.json();
    const att = (Array.isArray(files) ? files : []).slice(0, 6);
    if (!brief || String(brief).trim().length < 10) return fail("Brief is too short", 400);
    const client = await getClient(client_id);
    const r = demo ? await createDemoPlan(client.id, brief, undefined, att, config) : await createPlan(client.id, brief, undefined, undefined, att, config);
    return ok(r);
  } catch (e) { return fail(e); }
}
