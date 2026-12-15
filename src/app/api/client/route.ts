import { db } from "@/lib/supabase";
import { getClient } from "@/lib/plans";
import { ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const client = await getClient(url.searchParams.get("id") || undefined).catch(() => getClient());
    const limit = Number(url.searchParams.get("limit") ?? 10);
    const { data: plans } = await db().from("plans").select("id, brief, status, est_cost, created_at, parent_id").eq("client_id", client.id).not("plan", "is", null).order("created_at", { ascending: false }).limit(limit);
    const ids = (plans ?? []).map((p) => p.id);
    const [{ data: thumbs }, { data: ads }, { data: events }] = ids.length ? await Promise.all([
      db().from("scenes").select("plan_id, keyframe_url, key").in("plan_id", ids).eq("role", "hook").not("keyframe_url", "is", null),
      db().from("ads").select("plan_id, status, approved").in("plan_id", ids),
      db().from("events").select("plan_id, cost").in("plan_id", ids),
    ]) : [{ data: [] }, { data: [] }, { data: [] }];
    const enriched = (plans ?? []).map((p) => ({
      ...p,
      thumbs: (thumbs ?? []).filter((t) => t.plan_id === p.id && t.key.endsWith(":15")).map((t) => t.keyframe_url).slice(0, 3),
      ads_total: (ads ?? []).filter((a) => a.plan_id === p.id).length,
      ads_ready: (ads ?? []).filter((a) => a.plan_id === p.id && a.status === "ready").length,
      approved: (ads ?? []).filter((a) => a.plan_id === p.id && a.approved).length,
      spent: (events ?? []).filter((e) => e.plan_id === p.id).reduce((x, e) => x + Number(e.cost ?? 0), 0),
    }));
    const cover = enriched.find((p) => p.thumbs.length)?.thumbs[0] ?? null;
    return ok({ client, plans: enriched, cover });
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
