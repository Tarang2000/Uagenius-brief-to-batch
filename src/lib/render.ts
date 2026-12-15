// Assembly + final QA for one ad. Code owns timing, captions, end card and loudness.
import { promises as fs } from "node:fs";
import path from "node:path";
import { db, upload, logEvent } from "./supabase";
import { speech, chatJSON, music, MODELS } from "./openrouter";
import { FORMATS, Fmt, Brand, Plan, WORDS_PER_S } from "./agent";
import { demoSourceOf, demoRenderAd } from "./demo";
import { run, tmpDir, probeDuration, assetPath, frameAt, wrap, esc } from "./ffmpeg";

const MAX_SPEEDUP = 1.1;

async function fetchTo(url: string, file: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download ${url}: ${r.status}`);
  await fs.writeFile(file, Buffer.from(await r.arrayBuffer()));
}

function hex(c: string) { return c.replace("#", "0x"); }

export async function renderAd(adId: string) {
  const t0 = Date.now();
  const sb = db();
  const { data: ad } = await sb.from("ads").select("*").eq("id", adId).single();
  if (!ad) throw new Error("ad not found");
  if (await demoSourceOf(ad.plan_id)) return demoRenderAd(adId);
  const { data: planRow } = await sb.from("plans").select("*, clients(brand)").eq("id", ad.plan_id).single();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const brand = (planRow as any).clients.brand as Brand;
  const plan = planRow.plan as Plan;
  const hook = plan.hooks.find((h) => h.id === ad.hook_id)!;
  const concept = plan.concepts.find((c) => c.id === ad.concept_id)!;
  const fmt = ad.format as Fmt;
  const F = FORMATS[fmt];
  const [W, H] = F.aspect === "9:16" ? [720, 1280] : [1280, 720];
  const portrait = F.aspect === "9:16";

  const { data: scenes } = await sb.from("scenes").select("*").eq("plan_id", ad.plan_id).in("key", ad.scene_keys);
  const ordered = (ad.scene_keys as string[]).map((k) => scenes!.find((s) => s.key === k)!);
  const missing = ordered.filter((s) => !s?.clip_url);
  if (missing.length) throw new Error(`scenes not ready: ${missing.map((s) => s?.key).join(", ")}`);

  await sb.from("ads").update({ status: "rendering" }).eq("id", adId);
  const dir = await tmpDir("ad-");
  let cost = 0;

  // 1. Clips
  const clipFiles: string[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const f = path.join(dir, `c${i}.mp4`);
    await fetchTo(ordered[i].clip_url, f);
    clipFiles.push(f);
  }
  const durs = ordered.map((s) => s.duration as number);
  const hookDur = durs[0];
  const bodyDur = durs.slice(1).reduce((a, b) => a + b, 0);
  const endDur = F.end;
  const total = hookDur + bodyDur + endDur;

  // 2. Voice: hook line in the hook slot, body VO after it. Sped up to 1.1x if needed, else captions only.
  const bodyVo = fmt === "15" ? concept.vo15 : concept.vo30;
  const voice: VoicePart[] = [];
  const notes: string[] = [];
  try {
    const hv = await speech({ text: hook.line });
    cost += hv.cost;
    await logEvent({ plan_id: ad.plan_id, kind: "voice", model: hv.model, cost: hv.cost, ms: hv.ms, detail: { ad: adId, part: "hook" } });
    const hf = path.join(dir, "vo_hook.mp3");
    await fs.writeFile(hf, hv.bytes);
    const hd = await probeDuration(hf);
    voice.push({ file: hf, start: 0.15, dur: hd, tempo: 1 });
    const bStart = Math.max(hookDur, 0.15 + hd + 0.1);
    const slot = hookDur + bodyDur - 0.2 - bStart;
    const bv = await speech({ text: bodyVo });
    cost += bv.cost;
    await logEvent({ plan_id: ad.plan_id, kind: "voice", model: bv.model, cost: bv.cost, ms: bv.ms, detail: { ad: adId, part: "body" } });
    const bf = path.join(dir, "vo_body.mp3");
    await fs.writeFile(bf, bv.bytes);
    const bd = await probeDuration(bf);
    const tempo = bd > slot ? bd / slot : 1;
    if (tempo <= MAX_SPEEDUP) voice.push({ file: bf, start: bStart, dur: bd / tempo, tempo });
    else notes.push(`Body voiceover was ${bd.toFixed(1)}s for a ${slot.toFixed(1)}s slot; used captions only.`);
    if (tempo > 1 && tempo <= MAX_SPEEDUP) notes.push(`Body voiceover sped up ${tempo.toFixed(2)}x to fit.`);
  } catch (e) {
    notes.push(`Voice failed (${(e as Error).message.slice(0, 80)}); captions only.`);
  }

  // Music: one Lyria clip per batch, shared by all its ads; the bundled loop if it fails.
  let musicFile: string | undefined;
  try {
    const url = await musicFor(ad.plan_id, planRow, brand, plan);
    if (url) { musicFile = path.join(dir, "music.mp3"); await fetchTo(url, musicFile); }
  } catch (e) { notes.push(`Music model failed (${(e as Error).message.slice(0, 60)}); used the stock loop.`); musicFile = undefined; }
  // Logo on the end card, if the brand kit has one.
  let logoFile: string | undefined;
  if (brand.logo) { try { logoFile = path.join(dir, "logo.img"); await fetchTo(brand.logo, logoFile); } catch { logoFile = undefined; notes.push("Logo could not be downloaded; end card without logo."); } }

  const out = path.join(dir, "ad.mp4");
  await assemble({ dir, out, clipFiles, durs, endDur, W, H, brand, hookLine: hook.line, bodyVo, voice, portrait, musicFile, logoFile });
  const finalDur = await probeDuration(out);
  const url = await upload(`${ad.plan_id}/ads/${fmt}_${hook.id}_v${(ad.version ?? 0) + 1}.mp4`, await fs.readFile(out), "video/mp4");
  const renderMs = Date.now() - t0;
  await logEvent({ plan_id: ad.plan_id, kind: "render", model: "ffmpeg", ms: renderMs, detail: { ad: adId, duration: finalDur } });

  // 5. Final QA on 4 frames
  let qa: Record<string, unknown> = { score: null, flags: [], notes };
  try {
    const times = [1, hookDur + 1, hookDur + bodyDur / 2, total - 1.5];
    const parts: { type: "image_url"; image_url: { url: string } }[] = [];
    for (let i = 0; i < times.length; i++) {
      const fp = path.join(dir, `qa${i}.jpg`);
      await frameAt(out, times[i], fp);
      parts.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${(await fs.readFile(fp)).toString("base64")}` } });
    }
    const r = await chatJSON<{ score: number; flags: string[]; summary: string }>({
      model: MODELS.checker, temperature: 0, maxTokens: 400,
      system: `You are the final QA pass on a mobile game video ad. A strategist only opens ads you flag, so flag only what they must act on before this ad can run. You get 4 frames: hook, start of body, mid body, end card.
By design: captions appear in short chunks of a sentence (a fragment is normal), the end card is a fixed brand template, and visuals are stylised 3D renders of the game.
Flag only: garbled text or letters inside the image, clearly deformed or melting objects, a caption that hides the main subject, visuals that contradict the hook line, anything off-brand or against the don'ts. At most 3 flags, each under 20 words. If nothing needs a human, return no flags.
Score 1-10: 8+ ready to run, 6-7 fine with minor issues, 5 or less needs a fix. Return JSON {"score":n,"flags":["..."],"summary":"one sentence"}`,
      user: [{ type: "text", text: `Game: ${brand.game}. Hook: "${hook.line}". Brand don'ts: ${brand.donts.join("; ")}. Expected duration ${total}s, actual ${finalDur.toFixed(1)}s.` }, ...parts],
    });
    cost += r.cost;
    qa = { ...r.data, notes, duration: finalDur };
    await logEvent({ plan_id: ad.plan_id, kind: "qa", model: r.model, cost: r.cost, ms: r.ms, detail: { ad: adId, score: r.data.score } });
  } catch (e) {
    qa = { score: null, flags: [`QA skipped: ${(e as Error).message.slice(0, 100)}`], notes, duration: finalDur };
  }
  if (Math.abs(finalDur - total) > 0.5) (qa.flags as string[]).push(`Duration ${finalDur.toFixed(1)}s, expected ${total}s`);

  await sb.from("ads").update({ status: "ready", render_url: url, qa, cost: Number(ad.cost ?? 0) + cost, render_ms: renderMs, version: (ad.version ?? 0) + 1, approved: null }).eq("id", adId);
  await fs.rm(dir, { recursive: true, force: true });
  return { url, qa, renderMs, cost };
}


export type VoicePart = { file: string; start: number; dur: number; tempo: number };

// Pure assembly: clips + captions + end card + music + voice -> one mp4. No database, so it can be tested locally.
export async function assemble(o: { dir: string; out: string; clipFiles: string[]; durs: number[]; endDur: number; W: number; H: number; brand: Brand; hookLine: string; bodyVo: string; voice: VoicePart[]; portrait: boolean; musicFile?: string; logoFile?: string }) {
  const { dir, out, clipFiles, durs, endDur, W, H, brand, hookLine, bodyVo, voice, portrait, musicFile, logoFile } = o;
  const hook = { line: hookLine };
  const hookDur = durs[0];
  const bodyDur = durs.slice(1).reduce((a, b) => a + b, 0);
  const total = hookDur + bodyDur + endDur;
  // 3. Captions: hook line over the hook, body VO in short chunks timed to the voice (or the body slot).
  const caps: { text: string; from: number; to: number; big?: boolean }[] = [{ text: hook.line, from: 0, to: hookDur, big: true }];
  const bodyVoice = voice.find((v) => v.file.endsWith("vo_body.mp3"));
  const capStart = bodyVoice ? bodyVoice.start : hookDur;
  const capEnd = bodyVoice ? bodyVoice.start + bodyVoice.dur : hookDur + bodyDur - 0.2;
  const ws = bodyVo.split(/\s+/).filter(Boolean);
  const chunk = portrait ? 4 : 6;
  const per = (capEnd - capStart) / Math.max(ws.length, 1);
  for (let i = 0; i < ws.length; i += chunk) {
    const part = ws.slice(i, i + chunk);
    caps.push({ text: part.join(" "), from: capStart + i * per, to: Math.min(capStart + (i + part.length) * per, hookDur + bodyDur) });
  }

  // Captions and end-card text go through one ASS subtitle file (libass), using the bundled font.
  const assColor = (c: string) => { const h = c.replace("#", ""); return `&H00${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase(); };
  const ts = (t: number) => { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60; return `${h}:${String(m).padStart(2, "0")}:${sec.toFixed(2).padStart(5, "0")}`; };
  const assText = (t: string, n: number) => wrap(t.replace(/[{}]/g, ""), n).split("\n").join("\\N");
  const outline = assColor(brand.palette.text ?? "#5A3E36");
  const big = portrait ? 64 : 56, small = portrait ? 46 : 40;
  const ass = [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${W}`, `PlayResY: ${H}`, "WrapStyle: 2", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Hook,DejaVu Sans,${big},&H00FFFFFF,&H00FFFFFF,${outline},&H64000000,-1,0,0,0,100,100,0,0,1,6,2,8,40,40,${Math.round(H * (portrait ? 0.14 : 0.08))},1`,
    `Style: Cap,DejaVu Sans,${small},&H00FFFFFF,&H00FFFFFF,${outline},&H64000000,-1,0,0,0,100,100,0,0,1,5,2,2,40,40,${Math.round(H * (portrait ? 0.2 : 0.1))},1`,
    `Style: Game,DejaVu Sans,${portrait ? 84 : 76},${assColor(brand.palette.text ?? "#5A3E36")},&H00FFFFFF,&H00FFFFFF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,40,40,0,1`,
    `Style: Cta,DejaVu Sans,${portrait ? 60 : 52},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,40,40,0,1`,
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...caps.map((c) => `Dialogue: 0,${ts(c.from)},${ts(c.to)},${c.big ? "Hook" : "Cap"},,0,0,0,,${assText(c.text, c.big ? (portrait ? 18 : 30) : portrait ? 26 : 44)}`),
    `Dialogue: 0,${ts(hookDur + bodyDur)},${ts(total)},Game,,0,0,0,,{\\pos(${W / 2},${Math.round(H * 0.4)})}${brand.game}`,
    `Dialogue: 1,${ts(hookDur + bodyDur)},${ts(total)},Cta,,0,0,0,,{\\pos(${W / 2},${Math.round(H * (portrait ? 0.56 : 0.6) + (portrait ? 60 : 50))})}${brand.cta}`,
  ].join("\n");
  const assFile = path.join(dir, "captions.ass");
  await fs.writeFile(assFile, ass);
  const fontsDir = assetPath("fonts");

  // 4. Filter graph
  const inputs: string[] = [];
  clipFiles.forEach((f) => inputs.push("-i", f));
  const filters: string[] = [];
  clipFiles.forEach((_, i) => {
    filters.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,setsar=1,tpad=stop_mode=clone:stop_duration=${durs[i]},trim=duration=${durs[i]},setpts=PTS-STARTPTS[v${i}]`);
  });
  const bg = hex(brand.palette.background ?? "#FFF4E0");
  const btnW = portrait ? 440 : 400, btnH = portrait ? 120 : 100;
  filters.push(`color=c=${bg}:s=${W}x${H}:d=${endDur}:r=30,format=yuv420p,` +
    `drawbox=x=(iw-${btnW})/2:y=ih*${portrait ? 0.56 : 0.6}:w=${btnW}:h=${btnH}:color=${hex(brand.palette.primary ?? "#FF9F7A")}@1:t=fill[vend]`);
  filters.push(`${clipFiles.map((_, i) => `[v${i}]`).join("")}[vend]concat=n=${clipFiles.length + 1}:v=1:a=0,format=yuv420p[vc]`);
  let extra = 0;
  if (logoFile) {
    const li = clipFiles.length; extra = 1;
    inputs.push("-i", logoFile);
    const lh = Math.round(H * (portrait ? 0.14 : 0.18));
    filters.push(`[${li}:v]scale=-1:${lh},format=rgba[lg]`);
    filters.push(`[vc][lg]overlay=x=(W-w)/2:y=H*${portrait ? 0.2 : 0.12}:enable='gte(t,${hookDur + bodyDur})',format=yuv420p[vcl]`);
  }
  filters.push(`[${logoFile ? "vcl" : "vc"}]ass=filename=${esc(assFile)}:fontsdir=${esc(fontsDir)}[vout]`);

  // Audio: music bed + voice parts, then loudness to -14 LUFS.
  const musicIdx = clipFiles.length + extra;
  inputs.push("-stream_loop", "-1", "-i", musicFile ?? assetPath("music", "cosy-loop.mp3"));
  filters.push(`[${musicIdx}:a]atrim=duration=${total},volume=${voice.length ? 0.22 : 0.5},afade=t=out:st=${total - 1.2}:d=1.2,asetpts=PTS-STARTPTS[mus]`);
  const mixIn = ["[mus]"];
  voice.forEach((v, i) => {
    inputs.push("-i", v.file);
    const idx = musicIdx + 1 + i;
    filters.push(`[${idx}:a]${v.tempo > 1 ? `atempo=${v.tempo.toFixed(3)},` : ""}adelay=${Math.round(v.start * 1000)}:all=1,apad[vo${i}]`);
    mixIn.push(`[vo${i}]`);
  });
  filters.push(`${mixIn.join("")}amix=inputs=${mixIn.length}:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);

  await run([...inputs, "-filter_complex", filters.join(";"), "-map", "[vout]", "-map", "[aout]", "-t", String(total),
    "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out]);
}

export const _test = { WORDS_PER_S, esc };

// One music bed per batch, generated on first render and cached on the plan.
async function musicFor(planId: string, planRow: { critic?: Record<string, unknown> | null }, brand: Brand, plan: Plan): Promise<string | null> {
  const sb = db();
  const { data } = await sb.from("plans").select("critic").eq("id", planId).single();
  const critic = (data?.critic ?? planRow.critic ?? {}) as Record<string, unknown>;
  if (typeof critic.music_url === "string") return critic.music_url;
  if (critic.music_failed) return null;
  const prompt = `30-second instrumental music bed for a mobile game video ad. Game: ${brand.game} (${brand.genre}). Mood: ${brand.tone}. ${plan.inferred?.tone ?? ""}. Light, loopable, steady tempo, leaves room for a voiceover. No vocals, no lyrics.`;
  try {
    const m = await music(prompt);
    const url = await upload(`${planId}/music.mp3`, m.bytes, "audio/mpeg");
    await logEvent({ plan_id: planId, kind: "music", model: m.model, cost: m.cost, ms: m.ms });
    const { data: fresh } = await sb.from("plans").select("critic").eq("id", planId).single();
    await sb.from("plans").update({ critic: { ...(fresh?.critic ?? {}), music_url: url } }).eq("id", planId);
    return url;
  } catch (e) {
    const { data: fresh } = await sb.from("plans").select("critic").eq("id", planId).single();
    await sb.from("plans").update({ critic: { ...(fresh?.critic ?? {}), music_failed: (e as Error).message.slice(0, 200) } }).eq("id", planId);
    throw e;
  }
}
