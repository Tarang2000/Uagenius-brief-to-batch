// Brand assets and product images: uploaded to the public media bucket, returned as a URL.
import { upload } from "@/lib/supabase";
import { ok, fail } from "@/lib/http";

export async function POST(req: Request) {
  try {
    const { name, data } = await req.json();
    const m = String(data ?? "").match(/^data:(image\/(png|jpeg|webp|gif));base64,(.+)$/);
    if (!m) return fail("Upload a PNG, JPG, WebP or GIF image", 400);
    const bytes = Buffer.from(m[3], "base64");
    if (bytes.length > 4_000_000) return fail("Image is over 4 MB", 400);
    const safe = String(name ?? "asset").toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60);
    return ok({ url: await upload(`assets/${Date.now()}-${safe}`, bytes, m[1]) });
  } catch (e) { return fail(e); }
}
