import { pollScene, fallbackScene } from "@/lib/scenes";
import { ok, fail, Ctx } from "@/lib/http";
export const maxDuration = 300;

export async function POST(_: Request, { params }: Ctx) {
  const { id } = await params;
  try {
    return ok(await pollScene(id));
  } catch (e) {
    try { return ok(await fallbackScene(id, (e as Error).message)); } catch { return fail(e); }
  }
}
