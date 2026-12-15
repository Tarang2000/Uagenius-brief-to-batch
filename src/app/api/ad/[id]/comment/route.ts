// Review comments on an ad from the strategist or the client. Stored as events on the plan,
// so they show on the batch next to the ad. A comment can name the scene it is about.
import { db, logEvent } from "@/lib/supabase";
import { ok, fail, Ctx } from "@/lib/http";

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { author, text, scene_key } = await req.json();
    const t = String(text ?? "").trim().slice(0, 600);
    if (!t) return fail("Write a comment first", 400);
    const { data: ad, error } = await db().from("ads").select("plan_id, scene_keys").eq("id", id).single();
    if (error || !ad) return fail("Ad not found", 404);
    const who = author === "client" ? "client" : "strategist";
    const scene = (ad.scene_keys as string[]).includes(scene_key) ? scene_key : "";
    await logEvent({ plan_id: ad.plan_id, kind: "comment", model: who, cost: 0, ms: 0, detail: { ad_id: id, author: who, text: t, scene_key: scene } });
    return ok({ ok: true });
  } catch (e) { return fail(e); }
}
