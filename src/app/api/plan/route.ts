import { createPlan, getClient } from "@/lib/plans";
import { ok, fail } from "@/lib/http";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { client_id, brief } = await req.json();
    if (!brief || String(brief).trim().length < 10) return fail("Brief is too short", 400);
    const client = await getClient(client_id);
    const r = await createPlan(client.id, brief);
    return ok(r);
  } catch (e) { return fail(e); }
}
