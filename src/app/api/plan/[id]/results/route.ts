// Performance feedback hook (mocked): the strategist uploads the manifest CSV with results filled in.
import { db, logEvent } from "@/lib/supabase";
import { ok, fail, Ctx } from "@/lib/http";

function parseCSV(text: string) {
  const rows: string[][] = [];
  for (const line of text.split(/\r?\n/).filter((l) => l.trim())) {
    const out: string[] = []; let cur = ""; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur); rows.push(out);
  }
  return rows;
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { csv } = await req.json();
    const [head, ...rows] = parseCSV(csv);
    const col = (n: string) => head.indexOf(n);
    const recs = rows.map((r) => ({ plan_id: id, ad_id: r[col("ad_id")] || null, label: `${r[col("hook_id")]} ${r[col("format")]}`, impressions: Number(r[col("impressions")] || 0), installs: Number(r[col("installs")] || 0), spend: Number(r[col("spend")] || 0) })).filter((r) => r.impressions > 0);
    if (!recs.length) return fail("No rows with impressions found. Fill impressions, installs and spend in the manifest.", 400);
    await db().from("results").delete().eq("plan_id", id);
    const { error } = await db().from("results").insert(recs);
    if (error) throw new Error(error.message);
    await logEvent({ plan_id: id, kind: "results", detail: { rows: recs.length } });
    return ok({ rows: recs.length });
  } catch (e) { return fail(e); }
}
