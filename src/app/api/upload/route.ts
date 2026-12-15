// Uploads from the brief box and the brand kit: images (product shots, screenshots, references) and
// documents (PDF, Word, text). Files go to the public media bucket; documents also return their text.
import { upload } from "@/lib/supabase";
import { ok, fail } from "@/lib/http";
import { extractText } from "@/lib/intake";
export const maxDuration = 60;

const DOCS: Record<string, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
};

export async function POST(req: Request) {
  try {
    const { name, data } = await req.json();
    const m = String(data ?? "").match(/^data:([\w.+/-]+);base64,(.+)$/);
    const safe = String(name ?? "asset").toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60);
    // Browsers often send .md files with an empty or generic type; fall back to the extension.
    const ext = safe.split(".").pop() ?? "";
    let type = m?.[1] ?? "";
    if (!DOCS[type] && !type.startsWith("image/") && ["md", "txt", "csv", "pdf", "docx"].includes(ext)) type = Object.keys(DOCS).find((k) => DOCS[k] === ext)!;
    if (!m || !(/^image\/(png|jpeg|webp|gif)$/.test(type) || DOCS[type])) return fail("Upload an image (PNG, JPG, WebP, GIF) or a document (PDF, Word .docx, TXT, MD, CSV)", 400);
    const bytes = Buffer.from(m[2], "base64");
    if (bytes.length > 3_000_000) return fail("File is over 3 MB", 400);
    const url = await upload(`assets/${Date.now()}-${safe}`, bytes, type);
    if (type.startsWith("image/")) return ok({ url, kind: "image", name: String(name ?? safe) });
    const text = await extractText(bytes, DOCS[type]);
    if (!text.trim()) return fail("Could not read any text from that document (is it a scan?)", 400);
    return ok({ url, kind: "doc", name: String(name ?? safe), text: text.slice(0, 12000), chars: text.length });
  } catch (e) { return fail(e); }
}
