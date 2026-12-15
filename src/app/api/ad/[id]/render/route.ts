import { renderAd } from "@/lib/render";
import { db } from "@/lib/supabase";
import { ok, fail, Ctx } from "@/lib/http";
export const maxDuration = 300;

export async function POST(_: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    return ok(await renderAd(id));
  } catch (e) {
    await db().from("ads").update({ status: "failed", note: (e as Error).message.slice(0, 300) }).eq("id", id);
    return fail(e);
  }
}
