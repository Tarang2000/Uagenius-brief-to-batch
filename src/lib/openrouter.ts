// Thin OpenRouter client: chat (JSON), images, async video jobs and speech.
// Every call returns its cost (from OpenRouter's usage where available) and duration.

const BASE = "https://openrouter.ai/api/v1";

function key() {
  const k = process.env.OPENROUTER_API_KEY;
  if (!k) throw new Error("OPENROUTER_API_KEY is not set");
  return k;
}

function headers(extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer ${key()}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "https://uagenius-prototype.vercel.app",
    "X-Title": "UAgenius brief-to-batch prototype",
    ...extra,
  };
}

export const MODELS = {
  planner: "anthropic/claude-opus-5.5",
  checker: "anthropic/claude-haiku-5.5",
  checkerFallback: "anthropic/claude-sonnet-5.5",
  image: "google/gemini-nano-banana-2.1",
  hookVideo: "google/veo-3.1-fast",
  bodyVideo: "google/veo-3.1-lite",
  altVideo: "bytedance/seedance-2.0-mini",
  voice: "elevenlabs/eleven-flash-v2.5",
  music: "google/lyria-3-clip-preview",
  musicFallback: "google/lyria-3-pro-preview",
};
export const MUSIC_PRICE = 0.04; // per 30s clip (OpenRouter list price, 15 Dec 2026)

// List prices (USD) used when a response carries no cost. Read from OpenRouter on 15 Dec 2026.
const TOKEN_PRICE: Record<string, [number, number]> = {
  "anthropic/claude-opus-5.5": [4e-6, 20e-6],
  "anthropic/claude-haiku-5.5": [1e-7, 5e-7],
  "anthropic/claude-sonnet-5.5": [2e-6, 10e-6],
};
export const VIDEO_PRICE_PER_S: Record<string, number> = {
  "google/veo-3.1-fast": 0.08, // 720p, no audio
  "google/veo-3.1-lite": 0.03, // 720p, no audio
  "bytedance/seedance-2.0-mini": 0.04, // approx
};
export const VOICE_PRICE_PER_CHAR = 0.00004;
export const IMAGE_PRICE = 0.04; // estimate per image when no cost is returned

export type Timed<T> = T & { cost: number; ms: number; model: string };

type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export async function chatJSON<T = unknown>(opts: {
  model: string;
  system: string;
  user: string | ContentPart[];
  maxTokens?: number;
  temperature?: number;
}): Promise<Timed<{ data: T; raw: string }>> {
  const t0 = Date.now();
  let lastErr = "";
  let cost = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        model: opts.model,
        max_tokens: Math.max(opts.maxTokens ?? 4000, 2000),
        temperature: opts.temperature ?? 0.7,
        usage: { include: true },
        // Checks need no extended thinking; it also eats the max_tokens budget.
        reasoning: opts.model === MODELS.planner ? { effort: "low" } : { enabled: false },
        messages: [
          { role: "system", content: opts.system + "\n\nReply with a single JSON object only. No markdown fences, no prose." },
          { role: "user", content: opts.user },
        ],
      }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`chat ${opts.model} ${res.status}: ${text.slice(0, 400)}`);
    let json: { choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } };
    try {
      json = JSON.parse(text.trim());
    } catch {
      lastErr = `non-JSON response (${text.length} bytes): ${text.slice(0, 200)}`;
      continue;
    }
    if (json.error) { lastErr = `provider error: ${json.error.message}`; continue; }
    const raw: string = json.choices?.[0]?.message?.content ?? "";
    const usage = json.usage ?? {};
    let c = typeof usage.cost === "number" ? usage.cost : 0;
    if (!c && TOKEN_PRICE[opts.model]) {
      const [pi, po] = TOKEN_PRICE[opts.model];
      c = (usage.prompt_tokens ?? 0) * pi + (usage.completion_tokens ?? 0) * po;
    }
    cost += c;
    try {
      return { data: parseJSON<T>(raw), raw, cost, ms: Date.now() - t0, model: opts.model };
    } catch (e) {
      lastErr = `could not parse model JSON (finish: ${json.choices?.[0]?.finish_reason}, ${raw.length} chars): ${(e as Error).message}`;
    }
  }
  throw new Error(`chat ${opts.model}: ${lastErr}`);
}

export function parseJSON<T>(raw: string): T {
  let s = raw.trim();
  s = s.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first >= 0 && last > first) s = s.slice(first, last + 1);
  return JSON.parse(s) as T;
}

export async function generateImage(opts: {
  prompt: string;
  aspect: "9:16" | "16:9";
  references?: string[];
}): Promise<Timed<{ bytes: Buffer; mime: string }>> {
  const t0 = Date.now();
  const body: Record<string, unknown> = {
    model: MODELS.image,
    prompt: opts.prompt,
    aspect_ratio: opts.aspect,
    n: 1,
    response_format: "b64_json",
  };
  if (opts.references?.length) {
    body.input_references = opts.references.map((url) => ({ type: "image_url", image_url: { url } }));
  }
  const res = await fetch(`${BASE}/images`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`image ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const json = await res.json();
  const item = json.data?.[0];
  let bytes: Buffer;
  let mime = "image/png";
  if (item?.b64_json) {
    bytes = Buffer.from(item.b64_json, "base64");
  } else if (item?.url) {
    if (item.url.startsWith("data:")) {
      const [meta, b64] = item.url.split(",");
      mime = meta.slice(5).split(";")[0] || mime;
      bytes = Buffer.from(b64, "base64");
    } else {
      const r = await fetch(item.url);
      mime = r.headers.get("content-type") ?? mime;
      bytes = Buffer.from(await r.arrayBuffer());
    }
  } else {
    throw new Error("image: no data returned");
  }
  const cost = typeof json.usage?.cost === "number" ? json.usage.cost : IMAGE_PRICE;
  return { bytes, mime, cost, ms: Date.now() - t0, model: MODELS.image };
}

export async function submitVideo(opts: {
  model: string;
  prompt: string;
  duration: number;
  aspect: "9:16" | "16:9";
  firstFrameUrl?: string;
}): Promise<{ id: string; polling_url: string }> {
  const body: Record<string, unknown> = {
    model: opts.model,
    prompt: opts.prompt,
    duration: opts.duration,
    resolution: "720p",
    aspect_ratio: opts.aspect,
    generate_audio: false,
  };
  if (opts.firstFrameUrl) {
    body.frame_images = [{ type: "image_url", image_url: { url: opts.firstFrameUrl }, frame_type: "first_frame" }];
  }
  const res = await fetch(`${BASE}/videos`, { method: "POST", headers: headers(), body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`video submit ${opts.model} ${res.status}: ${(await res.text()).slice(0, 400)}`);
  const json = await res.json();
  return { id: json.id, polling_url: json.polling_url ?? `${BASE}/videos/${json.id}` };
}

export type VideoPoll = {
  status: "pending" | "in_progress" | "completed" | "failed" | "cancelled" | "expired";
  unsigned_urls?: string[];
  urls?: string[];
  error?: string;
  usage?: { cost: number | null };
  progress?: number;
};

export async function pollVideo(pollingUrl: string): Promise<VideoPoll> {
  const res = await fetch(pollingUrl, { headers: headers() });
  if (!res.ok) throw new Error(`video poll ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

export async function downloadVideo(job: VideoPoll): Promise<Buffer> {
  const signed = job.urls?.[0];
  const res = signed ? await fetch(signed) : await fetch(job.unsigned_urls![0], { headers: headers() });
  if (!res.ok) throw new Error(`video download ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export async function speech(opts: { text: string; model?: string; voice?: string }): Promise<Timed<{ bytes: Buffer }>> {
  const t0 = Date.now();
  const model = opts.model ?? MODELS.voice;
  const res = await fetch(`${BASE}/audio/speech`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ model, input: opts.text, voice: opts.voice ?? process.env.VOICE_ID ?? "jessica", response_format: "mp3" }),
  });
  if (!res.ok) throw new Error(`speech ${model} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  return { bytes, cost: opts.text.length * VOICE_PRICE_PER_CHAR, ms: Date.now() - t0, model };
}


// Music bed via Lyria 3 Clip (30s). Audio output needs streaming; the audio arrives as base64 pieces in the deltas.
function collectAudio(v: unknown, out: { b64: string[]; fmt?: string }, key = "", depth = 0) {
  if (depth > 10 || v == null) return;
  if (typeof v === "string") { if (v.startsWith("data:audio")) out.b64.push(v.slice(v.indexOf(",") + 1)); return; }
  if (Array.isArray(v)) { v.forEach((x) => collectAudio(x, out, key, depth + 1)); return; }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ((key === "audio" || key === "input_audio") && typeof o.data === "string") { out.b64.push(o.data); if (typeof o.format === "string") out.fmt = o.format; }
    for (const [k, x] of Object.entries(o)) if (!(k === "data" && (key === "audio" || key === "input_audio"))) collectAudio(x, out, k, depth + 1);
  }
}

export async function music(prompt: string): Promise<Timed<{ bytes: Buffer; shape: string }>> {
  // Clip model first; the full-song model if the clip model is rate-limited or fails.
  try { return await musicOnce(MODELS.music, prompt, MUSIC_PRICE); }
  catch (e) { const r = await musicOnce(MODELS.musicFallback, prompt, 0.08); return { ...r, shape: `fallback after: ${(e as Error).message.slice(0, 120)} | ${r.shape}` }; }
}

async function musicOnce(model: string, prompt: string, price: number): Promise<Timed<{ bytes: Buffer; shape: string }>> {
  const t0 = Date.now();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ model, stream: true, modalities: ["text", "audio"], audio: { format: "mp3" }, messages: [{ role: "user", content: prompt }] }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`music ${res.status}: ${text.slice(0, 300)}`);
  const out: { b64: string[]; fmt?: string } = { b64: [] };
  let first = "";
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const d = line.slice(5).trim();
    if (!d || d === "[DONE]") continue;
    try { const j = JSON.parse(d); if (!first) first = d; collectAudio(j, out); } catch { /* keep-alive */ }
  }
  const shape = `${first.replace(/"[A-Za-z0-9+/=]{120,}"/g, '"<b64>"').slice(0, 500)} | pieces ${out.b64.length} fmt ${out.fmt ?? "?"}`;
  if (!out.b64.length) throw new Error(`music: no audio in stream ${shape}`);
  const bytes = Buffer.concat(out.b64.map((b) => Buffer.from(b, "base64")));
  return { bytes, shape, cost: price, ms: Date.now() - t0, model };
}
