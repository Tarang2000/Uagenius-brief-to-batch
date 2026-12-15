// Brief intake: read any product or store URL in the brief (title, description, image) so the planner
// can use the real store listing. Code only, no model; a page that fails to load is noted and skipped.
export type PageRead = { url: string; ok: boolean; title?: string; description?: string; image?: string; note?: string };

const meta = (html: string, name: string) =>
  html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)`, "i"))?.[1] ??
  html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, "i"))?.[1];
const clean = (s?: string) => s?.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim().slice(0, 600);

export function urlsIn(text: string) {
  return [...new Set(text.match(/https?:\/\/[^\s)>\]"']+/g) ?? [])].slice(0, 3);
}

export async function readPage(url: string): Promise<PageRead> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 (compatible; brief-reader/1.0)", "Accept-Language": "en" } });
    clearTimeout(t);
    if (!r.ok) return { url, ok: false, note: `HTTP ${r.status}` };
    const html = await r.text();
    const ld = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/i)?.[1];
    let ldName: string | undefined, ldDesc: string | undefined, ldImg: string | undefined;
    try { const j = ld ? JSON.parse(ld) : null; ldName = j?.name; ldDesc = j?.description; ldImg = typeof j?.image === "string" ? j.image : undefined; } catch { /* not JSON */ }
    const title = clean(meta(html, "og:title") ?? ldName ?? html.match(/<title[^>]*>([^<]+)/i)?.[1]);
    if (!title) return { url, ok: false, note: `no title found (${html.length} bytes from ${new URL(r.url).host})` };
    return {
      url, ok: true,
      title,
      description: clean(meta(html, "og:description") ?? meta(html, "description") ?? ldDesc),
      image: meta(html, "og:image") ?? ldImg,
    };
  } catch (e) {
    return { url, ok: false, note: (e as Error).name === "AbortError" ? "timed out" : (e as Error).message.slice(0, 80) };
  }
}

export async function readBriefUrls(brief: string) {
  const pages = await Promise.all(urlsIn(brief).map(readPage));
  const text = pages.length
    ? `Pages linked in the brief (read by code):\n${pages.map((p) => p.ok ? `- ${p.url}: "${p.title ?? ""}". ${p.description ?? ""}` : `- ${p.url}: could not be read (${p.note}); rely on the brief`).join("\n")}`
    : "";
  return { pages, text };
}

// Files attached in the brief box. Images steer the planner (it sees them) and the keyframes
// (they join the brand references). Documents are read by code and their text goes to the planner.
export type Attachment = { kind: "image" | "doc"; name: string; url: string; text?: string; chars?: number };

export async function extractText(bytes: Buffer, kind: string): Promise<string> {
  if (kind === "pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await pdfText(pdf, { mergePages: true });
    return String(text).replace(/\s+\n/g, "\n").trim();
  }
  if (kind === "docx") {
    const mammoth = await import("mammoth");
    return (await mammoth.extractRawText({ buffer: bytes })).value.trim();
  }
  return bytes.toString("utf8").trim();
}

export function attachmentsText(files: Attachment[] = []) {
  const docs = files.filter((f) => f.kind === "doc" && f.text);
  const imgs = files.filter((f) => f.kind === "image");
  const parts: string[] = [];
  if (imgs.length) parts.push(`Images attached by the strategist (shown to you; also used as visual references for keyframes): ${imgs.map((i) => i.name).join(", ")}. Match the game's real look in them; do not invent features they don't show.`);
  // Up to ~12k characters across documents keeps the planner prompt well inside its budget.
  let budget = 12000;
  for (const d of docs) {
    const t = d.text!.slice(0, Math.max(0, budget));
    budget -= t.length;
    if (t) parts.push(`Document attached by the strategist, "${d.name}" (read by code${d.chars && d.chars > t.length ? `, first ${t.length} of ${d.chars} characters` : ""}):\n${t}`);
  }
  return parts.join("\n\n");
}
