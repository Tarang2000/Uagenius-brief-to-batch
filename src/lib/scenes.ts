// The rendering half of the agent for one scene: keyframe -> vision check -> video job -> poll -> fallback.
import { promises as fs } from "node:fs";
import path from "node:path";
import { db, upload, logEvent } from "./supabase";
import { chatJSON, generateImage, submitVideo, pollVideo, downloadVideo, MODELS, VIDEO_PRICE_PER_S } from "./openrouter";
import { FORMATS, Fmt, Brand, stylePrompt } from "./agent";
import { kenBurns, probeDuration, tmpDir } from "./ffmpeg";
import { demoSourceOf, demoStartScene, demoPollScene } from "./demo";

export type SceneRow = {
  id: string; plan_id: string; key: string; role: string; concept_id: string; hook_id: string | null; format: Fmt;
  idx: number; duration: number; visual: string; motion: string; model: string; keyframe_url: string | null;
  clip_url: string | null; job_id: string | null; polling_url: string | null; status: string; attempts: number;
  checks: unknown[]; cost: number; error: string | null;
};

const MAX_KEYFRAME_TRIES = 3; // first try + 2 retries
const MAX_VIDEO_TRIES = 2; // per model, before falling back

async function brandFor(planId: string): Promise<Brand> {
  const { data } = await db().from("plans").select("client_id, critic, clients(brand)").eq("id", planId).single();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const brand = (data as any).clients.brand as Brand;
  // Product images read from a store URL in the brief join the brand references for keyframes.
  const inputs = (data?.critic as { inputs?: { pages?: { image?: string }[]; uploads?: { kind: string; url: string }[] } } | null)?.inputs;
  const pageImgs = ((inputs?.pages ?? []).map((p) => p.image).filter(Boolean)) as string[];
  // Images attached in the brief box come first: the strategist chose them for this batch.
  const upImgs = (inputs?.uploads ?? []).filter((u) => u.kind === "image").map((u) => u.url);
  return pageImgs.length || upImgs.length ? { ...brand, references: [...upImgs, ...(brand.references ?? []), ...pageImgs].slice(0, 4) } : brand;
}

function keyframePrompt(s: SceneRow, brand: Brand) {
  const f = FORMATS[s.format];
  return `${f.aspect === "9:16" ? "Vertical 9:16" : "Horizontal 16:9"} frame from a mobile game video ad for "${brand.game}" (${brand.genre}). ${s.visual}. ${stylePrompt(brand)} Absolutely no text, letters, numbers, logos, watermarks or UI.`;
}

function videoPrompt(s: SceneRow, brand: Brand) {
  return `${s.visual}. Motion: ${s.motion}. ${stylePrompt(brand)} ${s.role === "hook" ? "Grab attention in the first second." : "Smooth, readable action."} No text, no logos, no UI overlays.`;
}

export async function checkKeyframe(url: string, s: SceneRow, brand: Brand) {
  return chatJSON<{ pass: boolean; issues: string[] }>({
    model: MODELS.checker,
    temperature: 0,
    maxTokens: 300,
    system: `You check one generated keyframe for a game ad before it is animated. Fail it only for: visible text or letters, a logo or watermark, wrong subject versus the description, off-brand style (not cute pastel 3D), or broken anatomy/objects. Return JSON {"pass":bool,"issues":["..."]}`,
    user: [
      { type: "text", text: `Description: ${s.visual}\nBrand don'ts: ${brand.donts.join("; ")}` },
      { type: "image_url", image_url: { url } },
    ],
  });
}

// Step 1 for a scene: keyframe (with up to 2 retries on a failed check), then submit the video job.
export async function startScene(sceneId: string, instruction?: string) {
  const sb = db();
  let { data: s } = await sb.from("scenes").select("*").eq("id", sceneId).single();
  if (!s) throw new Error("scene not found");
  if (await demoSourceOf(s.plan_id)) return demoStartScene(s, instruction);
  const brand = await brandFor(s.plan_id);
  let cost = 0;

  if (instruction) {
    // Single-scene change: rewrite only this scene's shot, keep the rest of the ad.
    const r = await chatJSON<{ visual: string; motion: string }>({
      model: MODELS.checker, temperature: 0.4, maxTokens: 400,
      system: `Rewrite one shot of a game video ad to apply the strategist's change. Keep everything not mentioned. No on-screen text. Return JSON {"visual","motion"}`,
      user: `Current shot:\nvisual: ${s.visual}\nmotion: ${s.motion}\n\nChange: ${instruction}`,
    });
    cost += r.cost;
    await logEvent({ plan_id: s.plan_id, kind: "scene.rewrite", model: r.model, cost: r.cost, ms: r.ms, detail: { key: s.key, instruction } });
    const { data } = await sb.from("scenes").update({ visual: r.data.visual, motion: r.data.motion, attempts: 0, model: s.role === "hook" ? MODELS.hookVideo : MODELS.bodyVideo, clip_url: null, keyframe_url: null, checks: [] }).eq("id", sceneId).select().single();
    s = data;
    // Ads that use this scene must re-render; nothing else does.
    await sb.from("ads").update({ status: "pending" }).eq("plan_id", s.plan_id).contains("scene_keys", [s.key]);
  }

  await sb.from("scenes").update({ status: "generating", started_at: new Date().toISOString(), error: null }).eq("id", sceneId);
  const f = FORMATS[s.format as Fmt];
  const checks: unknown[] = [];
  let keyUrl = s.keyframe_url as string | null;

  if (!keyUrl) {
    for (let i = 0; i < MAX_KEYFRAME_TRIES; i++) {
      const extra = i > 0 ? ` Avoid: ${(checks[checks.length - 1] as { issues: string[] }).issues.join("; ")}.` : "";
      const img = await generateImage({ prompt: keyframePrompt(s, brand) + extra, aspect: f.aspect, references: brand.references });
      cost += img.cost;
      await logEvent({ plan_id: s.plan_id, kind: "keyframe", model: img.model, cost: img.cost, ms: img.ms, detail: { key: s.key, try: i + 1 } });
      const ext = img.mime.includes("jpeg") ? "jpg" : img.mime.includes("webp") ? "webp" : "png";
      const url = await upload(`${s.plan_id}/kf/${s.key.replace(/:/g, "_")}_${Date.now()}.${ext}`, img.bytes, img.mime);
      let verdict = { pass: true, issues: [] as string[] };
      try {
        const c = await checkKeyframe(url, s, brand);
        cost += c.cost;
        verdict = { pass: !!c.data.pass, issues: c.data.issues ?? [] };
        await logEvent({ plan_id: s.plan_id, kind: "keyframe.check", model: c.model, cost: c.cost, ms: c.ms, detail: { key: s.key, ...verdict } });
      } catch (e) {
        verdict = { pass: true, issues: [`check skipped: ${(e as Error).message.slice(0, 120)}`] };
      }
      checks.push({ step: "keyframe", try: i + 1, ...verdict });
      keyUrl = url;
      if (verdict.pass) break;
    }
  }

  const job = await submitVideo({ model: s.model, prompt: videoPrompt(s, brand), duration: s.duration, aspect: f.aspect, firstFrameUrl: keyUrl! });
  await sb.from("scenes").update({ keyframe_url: keyUrl, job_id: job.id, polling_url: job.polling_url, attempts: s.attempts + 1, checks: [...(s.checks ?? []), ...checks], cost: Number(s.cost) + cost }).eq("id", sceneId);
  return { status: "generating", job: job.id };
}

// Step 2: poll the job. On success store the clip; on failure retry, switch model, then fall back to a pan on the keyframe.
export async function pollScene(sceneId: string) {
  const sb = db();
  const { data: s } = await sb.from("scenes").select("*").eq("id", sceneId).single();
  if (!s) throw new Error("scene not found");
  if (s.status !== "generating" || !s.polling_url) return { status: s.status };
  if (s.polling_url === "demo") return demoPollScene(s);
  const job = await pollVideo(s.polling_url);
  if (job.status === "pending" || job.status === "in_progress") return { status: "generating", progress: job.progress };

  if (job.status === "completed") {
    const bytes = await downloadVideo(job);
    const dir = await tmpDir();
    const file = path.join(dir, "clip.mp4");
    await fs.writeFile(file, bytes);
    const dur = await probeDuration(file);
    const url = await upload(`${s.plan_id}/clips/${s.key.replace(/:/g, "_")}_${Date.now()}.mp4`, bytes, "video/mp4");
    const cost = job.usage?.cost ?? (VIDEO_PRICE_PER_S[s.model] ?? 0.05) * s.duration;
    const ms = Date.now() - new Date(s.started_at).getTime();
    await logEvent({ plan_id: s.plan_id, kind: "clip", model: s.model, cost, ms, detail: { key: s.key, duration: dur } });
    const checks = [...(s.checks ?? []), { step: "clip", duration: dur, expected: s.duration, pass: dur >= s.duration - 0.6 }];
    await sb.from("scenes").update({ status: "done", clip_url: url, cost: Number(s.cost) + cost, checks, finished_at: new Date().toISOString() }).eq("id", sceneId);
    return { status: "done" };
  }

  // failed / cancelled / expired
  const err = `${s.model}: ${job.status}${job.error ? ` (${job.error})` : ""}`;
  await logEvent({ plan_id: s.plan_id, kind: "clip.failed", model: s.model, detail: { key: s.key, err } });
  if (s.attempts < MAX_VIDEO_TRIES) {
    await sb.from("scenes").update({ error: err, polling_url: null }).eq("id", sceneId);
    return startScene(sceneId);
  }
  if (s.model !== MODELS.altVideo) {
    await sb.from("scenes").update({ error: err, model: MODELS.altVideo, attempts: 0, polling_url: null }).eq("id", sceneId);
    return startScene(sceneId);
  }
  return fallbackScene(sceneId, err);
}

export async function fallbackScene(sceneId: string, reason: string) {
  const sb = db();
  const { data: s } = await sb.from("scenes").select("*").eq("id", sceneId).single();
  if (!s.keyframe_url) {
    await sb.from("scenes").update({ status: "failed", error: reason }).eq("id", sceneId);
    return { status: "failed" };
  }
  const dir = await tmpDir();
  const img = path.join(dir, "kf");
  await fs.writeFile(img, Buffer.from(await (await fetch(s.keyframe_url)).arrayBuffer()));
  const out = path.join(dir, "fallback.mp4");
  const [w, h] = FORMATS[s.format as Fmt].aspect === "9:16" ? [720, 1280] : [1280, 720];
  await kenBurns(img, out, s.duration, w, h);
  const url = await upload(`${s.plan_id}/clips/${s.key.replace(/:/g, "_")}_fallback.mp4`, await fs.readFile(out), "video/mp4");
  await sb.from("scenes").update({ status: "fallback", clip_url: url, error: reason, model: "ffmpeg-kenburns", finished_at: new Date().toISOString() }).eq("id", sceneId);
  await logEvent({ plan_id: s.plan_id, kind: "clip.fallback", model: "ffmpeg", detail: { key: s.key, reason } });
  return { status: "fallback" };
}
