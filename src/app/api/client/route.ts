import { db } from "@/lib/supabase";
import { getClient } from "@/lib/plans";
import { ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const client = await getClient();
    const { data: plans } = await db().from("plans").select("id, brief, status, est_cost, created_at, parent_id").eq("client_id", client.id).order("created_at", { ascending: false }).limit(10);
    return ok({ client, plans });
  } catch (e) { return fail(e); }
}

// Update brand kit (incl. reference images) or the consent toggle.
export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};
    if (body.brand) patch.brand = body.brand;
    if (typeof body.share_learnings === "boolean") patch.share_learnings = body.share_learnings;
    const { data, error } = await db().from("clients").update(patch).eq("id", body.id).select().single();
    if (error) throw new Error(error.message);
    return ok({ client: data });
  } catch (e) { return fail(e); }
}
