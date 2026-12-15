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
    const html = (await r.text()).slice(0, 400_000);
    return {
      url, ok: true,
      title: clean(meta(html, "og:title") ?? html.match(/<title[^>]*>([^<]+)/i)?.[1]),
      description: clean(meta(html, "og:description") ?? meta(html, "description")),
      image: meta(html, "og:image"),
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
