import { db } from "@/lib/supabase";
import { ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { data: clients, error } = await db().from("clients").select("*").order("created_at");
    if (error) throw new Error(error.message);
    const { data: plans } = await db().from("plans").select("client_id, status").not("plan", "is", null);
    return ok({ clients: (clients ?? []).map((c) => ({ ...c, batches: (plans ?? []).filter((p) => p.client_id === c.id).length })) });
  } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (!b.name || !b.game) return fail("Client name and game are required", 400);
    const brand = {
      game: b.game, genre: b.genre || "Casual puzzle", description: b.description || `${b.game}: bright, friendly mobile game art.`,
      palette: b.palette || { primary: "#6D4AFF", secondary: "#FF7A59", background: "#F6F5FA", text: "#14121F" },
      font: "Rounded sans", tone: b.tone || "Friendly and upbeat", dos: b.dos?.length ? b.dos : ["Show real gameplay moments"], donts: b.donts?.length ? b.donts : ["No fake gameplay", "No real brands or celebrities"],
      cta: b.cta || "Play free", references: [],
    };
    const { data, error } = await db().from("clients").insert({ name: b.name, agency: b.agency || "Pixel Growth Agency", brand, share_learnings: !!b.share_learnings }).select().single();
    if (error) throw new Error(error.message);
    return ok({ client: data });
  } catch (e) { return fail(e); }
}
