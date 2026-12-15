import { loadWinners } from "@/lib/plans";
import { ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET() {
  try { return ok({ winners: await loadWinners() }); } catch (e) { return fail(e); }
}
