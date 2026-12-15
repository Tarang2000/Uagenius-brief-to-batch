import { startScene } from "@/lib/scenes";
import { db } from "@/lib/supabase";
import { ok, fail, Ctx } from "@/lib/http";
export const maxDuration = 300;

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    const { instruction } = await req.json().catch(() => ({}));
    return ok(await startScene(id, instruction));
  } catch (e) {
    await db().from("scenes").update({ status: "failed", error: (e as Error).message.slice(0, 500) }).eq("id", id);
    return fail(e);
  }
}
