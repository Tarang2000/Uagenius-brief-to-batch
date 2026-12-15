// The planning half of the agent: brief -> plan (concepts, hooks, storyboard) -> critic -> code checks.
import { z } from "zod";
import { FeedbackItem, feedbackContext } from "./learnings";
import { chatJSON, MODELS, VIDEO_PRICE_PER_S, IMAGE_PRICE, VOICE_PRICE_PER_CHAR } from "./openrouter";
import { HOOK_TEMPLATES, ANGLES } from "./templates";
import { intelContext, Winner } from "./intel";
import { BatchConfig, normConfig, shapeRules, QUALITY } from "./config";

export const FORMATS = {
  "15": { aspect: "9:16" as const, label: "15s 9:16 (Reels/Shorts)", hook: 4, body: [8], end: 3 },
  "30": { aspect: "16:9" as const, label: "30s 16:9 (YouTube)", hook: 4, body: [8, 8, 6], end: 4 },
};
export type Fmt = keyof typeof FORMATS;
export const WORDS_PER_S = 2.7;

const str = z.string().default("");
const Shot = z.object({ visual: z.string(), motion: str });
export const PlanSchema = z.object({
  inferred: z.object({
    game: str,
    genre: str,
    audience: str,
    geo: str,
    networks: z.array(z.string()).default([]),
    tone: str,
    cta: str,
    assumptions: z.array(z.string()).default([]),
  }),
  question: z.string().nullable().optional(),
  concepts: z.array(
    z.object({
      id: z.string(),
      name: str,
      insight: str,
      hypothesis: str,
      body15: z.array(Shot),
      body30: z.array(Shot),
      vo15: str,
      vo30: str,
    }),
  ),
  hooks: z.array(
    z.object({
      id: z.string(),
      concept_id: z.string(),
      template: str,
      angle: str,
      line: z.string(),
      visual: z.string(),
      motion: str,
      hypothesis: str,
    }),
  ),
  // Set by code from the brief box settings, never by the planner.
  config: z.custom<BatchConfig>().optional(),
});
export type Plan = z.infer<typeof PlanSchema>;
export const configOf = (plan: Plan) => normConfig(plan.config);
export type Brand = {
  game: string; genre: string; description: string;
  palette: Record<string, string>; font?: string; tone: string;
  dos: string[]; donts: string[]; cta: string; references?: string[]; logo?: string;
};
export type Memory = { approved: MemItem[]; rejected: MemItem[]; playbooks: { name: string; hooks: MemItem[] }[]; feedback?: FeedbackItem[] };
export type MemItem = { template: string; angle: string; line: string; note?: string };

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

const PLANNER_SYSTEM_T = `You are the creative strategist inside UAgenius, an agent that turns a mobile game UA brief into a test batch of video ads.
You plan; other models render. Your plan must be specific, filmable by a text-to-video model in short clips, and on-brand.

Batch shape (set by the strategist for this batch, do not change):
__SHAPE__

Writing rules:
- Hook "line" is the on-screen caption and first spoken line: max 9 words.
- vo15 is the body voiceover for the 15s cut: max 20 words, ends with the CTA.
- vo30 is the body voiceover for the 30s cut: max 55 words, ends with the CTA.
- Visual descriptions are single continuous shots of gameplay-style 3D scenes in the game's art style. No on-screen text, UI, logos or real brands in visuals (captions are added later).
- Motion describes camera and subject movement in one short sentence.
- Never show anything that does not happen in the game (no fake fail-bait), and respect every brand "don't".
- Every hook and every concept MUST have all listed fields, including "hypothesis" and "motion".
- hypothesis: one sentence on what this hook or concept tests and why it might win.
- If something essential is missing from the brief, fill it with a sensible assumption and list it in inferred.assumptions. Set question to null unless a wrong guess would waste the batch.

Return JSON: {"inferred":{"game","genre","audience","geo","networks":[],"tone","cta","assumptions":[]},"question":null,"concepts":[{"id","name","insight","hypothesis","body15":[{"visual","motion"}],"body30":[{"visual","motion"},{"visual","motion"},{"visual","motion"}],"vo15","vo30"}],"hooks":[{"id","concept_id","template","angle","line","visual","motion","hypothesis"}]}`;

const plannerSystem = (c: BatchConfig) => PLANNER_SYSTEM_T.replace("__SHAPE__", shapeRules(c));

let WINNERS: Winner[] = [];
export function setWinners(w: Winner[]) { WINNERS = w; }

function context(brand: Brand, memory: Memory, extra?: string) {
  const tmpl = HOOK_TEMPLATES.map((t) => `- ${t.id}: ${t.name}. ${t.how}`).join("\n");
  const mem = [
    memory.approved.length ? `Hooks this client approved before:\n${memory.approved.slice(-8).map((m) => `- [${m.template}/${m.angle}] "${m.line}"${m.note ? ` (${m.note})` : ""}`).join("\n")}` : "",
    memory.rejected.length ? `Hooks this client rejected (avoid similar):\n${memory.rejected.slice(-8).map((m) => `- [${m.template}/${m.angle}] "${m.line}"${m.note ? ` (${m.note})` : ""}`).join("\n")}` : "",
    feedbackContext(memory.feedback),
    memory.playbooks.length ? `Saved playbooks:\n${memory.playbooks.map((p) => `- ${p.name}: ${p.hooks.map((h) => h.template).join(", ")}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  return `Brand kit:\n${JSON.stringify(brand, null, 1)}\n\nHook templates:\n${tmpl}\n\n${intelContext(brand.genre, WINNERS)}\n\n${mem || "No brand memory yet."}${extra ? `\n\n${extra}` : ""}`;
}

export type Check = { level: "fixed" | "warn" | "block"; msg: string };

// Deterministic checks. Fixes what code can fix; flags what it can't.
export function validatePlan(plan: Plan, brand: Brand): { plan: Plan; checks: Check[] } {
  const checks: Check[] = [];
  const tIds = new Set<string>(HOOK_TEMPLATES.map((t) => t.id));
  const cIds = new Set(plan.concepts.map((c) => c.id));
  const cfg = configOf(plan), want = cfg.ideas * cfg.variants;
  if (plan.concepts.length !== cfg.concepts) checks.push({ level: plan.concepts.length < 1 ? "block" : "warn", msg: `Expected ${cfg.concepts} concepts, got ${plan.concepts.length}` });
  if (plan.hooks.length !== want) checks.push({ level: plan.hooks.length < 1 ? "block" : "warn", msg: `Expected ${want} hooks, got ${plan.hooks.length}` });
  plan.hooks = plan.hooks.slice(0, want);
  for (const h of plan.hooks) {
    if (!cIds.has(h.concept_id)) { checks.push({ level: "fixed", msg: `${h.id} pointed at unknown concept, moved to ${plan.concepts[0]?.id}` }); h.concept_id = plan.concepts[0]?.id; }
    if (!tIds.has(h.template)) { checks.push({ level: "fixed", msg: `${h.id} template "${h.template}" not in library, set to satisfying-merge` }); h.template = "satisfying-merge"; }
    if (!(ANGLES as readonly string[]).includes(h.angle)) { checks.push({ level: "fixed", msg: `${h.id} angle "${h.angle}" unknown, set to gain` }); h.angle = "gain"; }
    if (words(h.line) > 9) checks.push({ level: "warn", msg: `${h.id} hook line is ${words(h.line)} words (max 9): may not fit 4s at ${WORDS_PER_S} words/s` });
  }
  for (const c of plan.concepts) {
    if (c.body15.length < 1) checks.push({ level: "block", msg: `${c.id} has no 15s body shot` });
    c.body15 = c.body15.slice(0, 1);
    while (c.body30.length < 3 && c.body30.length > 0) { c.body30.push(c.body30[c.body30.length - 1]); checks.push({ level: "fixed", msg: `${c.id} had fewer than 3 30s shots, repeated the last` }); }
    c.body30 = c.body30.slice(0, 3);
    const cta = brand.cta.toLowerCase();
    for (const [k, max] of [["vo15", 8 * WORDS_PER_S], ["vo30", 22 * WORDS_PER_S]] as const) {
      const n = words(c[k]);
      if (n > Math.floor(max)) checks.push({ level: "warn", msg: `${c.id} ${k} is ${n} words, over ${Math.floor(max)} for its slot; voice will be sped up or dropped to captions` });
      if (!c[k].toLowerCase().includes(cta)) { c[k] = `${c[k].trim().replace(/[.!]?$/, ".")} ${brand.cta}!`; checks.push({ level: "fixed", msg: `${c.id} ${k} missing CTA, appended "${brand.cta}"` }); }
    }
  }
  const tpl = new Set(plan.hooks.map((h) => h.template)).size;
  const ang = new Set(plan.hooks.map((h) => h.angle)).size;
  const need = Math.min(3, cfg.ideas);
  if (tpl < need) checks.push({ level: "warn", msg: `Only ${tpl} hook templates used; the test will teach less` });
  if (ang < need) checks.push({ level: "warn", msg: `Only ${ang} angles used; the test will teach less` });
  return { plan, checks };
}

export function estimateCost(plan: Plan) {
  let video = 0, images = 0, voice = 0;
  const q = QUALITY[configOf(plan).quality];
  const hookP = VIDEO_PRICE_PER_S[q.hook], bodyP = VIDEO_PRICE_PER_S[q.body];
  const fmts = configOf(plan).formats;
  for (const f of fmts.map((k) => FORMATS[k])) {
    video += plan.hooks.length * f.hook * hookP;
    images += plan.hooks.length * IMAGE_PRICE;
    video += plan.concepts.length * f.body.reduce((a, b) => a + b, 0) * bodyP;
    images += plan.concepts.length * f.body.length * IMAGE_PRICE;
  }
  for (const h of plan.hooks) {
    const c = plan.concepts.find((x) => x.id === h.concept_id);
    voice += ((fmts.includes("15") ? (h.line + (c?.vo15 ?? "")).length : 0) + (fmts.includes("30") ? (h.line + (c?.vo30 ?? "")).length : 0)) * VOICE_PRICE_PER_CHAR;
  }
  const scenesN = fmts.reduce((n, k) => n + plan.hooks.length + plan.concepts.length * FORMATS[k].body.length, 0);
  const checks = 0.004 * scenesN + 0.006 * plan.hooks.length * fmts.length; // keyframe + final QA vision checks
  const total = video + images + voice + checks;
  const ads = plan.hooks.length * fmts.length;
  return { video, images, voice, checks, total, perAd: total / ads, ads };
}

export async function critic(plan: Plan, brand: Brand) {
  return chatJSON<{ score: number; issues: { target: string; issue: string; fix: string; must_fix: boolean }[]; summary: string }>({
    model: MODELS.checker,
    temperature: 0.2,
    maxTokens: 1500,
    system: `You review a UA video ad plan for a mobile game before money is spent rendering it. Check: brand don'ts broken, fake gameplay, visuals a video model will struggle with (text, crowds, hands, fast complex action), hooks that are too similar to each other, weak first second, CTA missing. Be brief and concrete. must_fix only for brand/policy breaks or things that will clearly fail to render.
Return JSON {"score":1-10,"summary":"one sentence","issues":[{"target":"h2 | c1 | plan","issue","fix","must_fix":bool}]}`,
    user: `Brand:\n${JSON.stringify(brand)}\n\nPlan:\n${JSON.stringify(plan)}${configOf(plan).variants > 1 ? "\n\nThe strategist asked for variants: hooks like h1 and h1b are deliberate variants of one idea that differ only in line or opening image. Do not flag them as too similar; only flag ideas (different numbers) that overlap." : ""}`,
  });
}

async function callPlanner(text: string, images: string[] = [], config: BatchConfig = normConfig()) {
  // Attached images go to the planner as image parts so it sees the game's real look.
  const user = images.length ? [{ type: "text" as const, text }, ...images.slice(0, 4).map((url) => ({ type: "image_url" as const, image_url: { url } }))] : text;
  const r = await chatJSON<unknown>({ model: MODELS.planner, system: plannerSystem(config), user, maxTokens: 8000, temperature: 0.8 });
  const parsed = PlanSchema.safeParse(r.data);
  if (!parsed.success) throw new Error(`Planner returned an invalid plan: ${parsed.error.message.slice(0, 300)}`);
  return { ...r, plan: { ...parsed.data, config } };
}

export type PlanRun = {
  plan: Plan;
  critic: { score: number; summary: string; issues: { target: string; issue: string; fix: string; must_fix: boolean }[]; checks: Check[]; revised: boolean };
  steps: { kind: string; model: string; cost: number; ms: number }[];
};

// Plan -> critic -> (one automatic revision if the critic found must-fix issues) -> code checks.
export async function makePlan(brief: string, brand: Brand, memory: Memory, extra?: string, images: string[] = [], config: BatchConfig = normConfig()): Promise<PlanRun> {
  const steps: PlanRun["steps"] = [];
  const p = await callPlanner(`${context(brand, memory, extra)}\n\nBrief from the agency strategist:\n${brief}`, images, config);
  steps.push({ kind: "plan", model: p.model, cost: p.cost, ms: p.ms });
  let plan = p.plan;
  const c = await critic(plan, brand);
  steps.push({ kind: "critic", model: c.model, cost: c.cost, ms: c.ms });
  let review = c.data;
  let revised = false;
  const mustFix = (review.issues ?? []).filter((i) => i.must_fix);
  if (mustFix.length) {
    const r = await callPlanner(`${context(brand, memory, extra)}\n\nBrief:\n${brief}\n\nYour previous plan:\n${JSON.stringify(plan)}\n\nA reviewer found these must-fix issues. Fix them and keep everything else:\n${mustFix.map((i) => `- ${i.target}: ${i.issue} -> ${i.fix}`).join("\n")}`, images, config);
    steps.push({ kind: "revise(auto)", model: r.model, cost: r.cost, ms: r.ms });
    plan = r.plan;
    revised = true;
    review = { ...review, issues: (review.issues ?? []).map((i) => (i.must_fix ? { ...i, issue: `[fixed automatically] ${i.issue}` } : i)) };
  }
  const v = validatePlan(plan, brand);
  return { plan: v.plan, critic: { ...review, checks: v.checks, revised }, steps };
}

export async function revisePlan(brief: string, brand: Brand, memory: Memory, plan: Plan, note: string): Promise<PlanRun> {
  const r = await callPlanner(`${context(brand, memory)}\n\nBrief:\n${brief}\n\nCurrent plan:\n${JSON.stringify(plan)}\n\nThe strategist asks for this change. Apply it and keep everything else the same:\n${note}`, [], configOf(plan));
  const c = await critic(r.plan, brand);
  const v = validatePlan(r.plan, brand);
  return { plan: v.plan, critic: { ...c.data, checks: v.checks, revised: false }, steps: [{ kind: "revise", model: r.model, cost: r.cost, ms: r.ms }, { kind: "critic", model: c.model, cost: c.cost, ms: c.ms }] };
}

// "More hooks like this winner" (borrowed from Creatify's variant loop).
export async function moreHooks(plan: Plan, brand: Brand, winnerId: string, n = 3) {
  const w = plan.hooks.find((h) => h.id === winnerId);
  if (!w) throw new Error("hook not found");
  const r = await chatJSON<{ hooks: Plan["hooks"] }>({
    model: MODELS.planner,
    temperature: 0.9,
    maxTokens: 2000,
    system: `You write new hook variants for a mobile game video ad that won its test. Keep the same template, angle and concept, vary the opening image and line enough to be a fair new test. Hook line max 9 words. No text in visuals. Return JSON {"hooks":[{"id","concept_id","template","angle","line","visual","motion","hypothesis"}]}`,
    user: `Brand:\n${JSON.stringify(brand)}\n\nWinning hook:\n${JSON.stringify(w)}\n\nConcept:\n${JSON.stringify(plan.concepts.find((c) => c.id === w.concept_id))}\n\nWrite ${n} variants. Use ids ${Array.from({ length: n }, (_, i) => `${w.id}v${i + 1}`).join(", ")}.`,
  });
  return { hooks: (r.data.hooks ?? []).slice(0, n).map((h, i) => ({ ...h, id: `${w.id}v${i + 1}`, concept_id: w.concept_id })), cost: r.cost, ms: r.ms, model: r.model };
}

// Builds the scene and ad rows the batch needs from a plan.
export function batchRows(plan: Plan, onlyHooks?: string[]) {
  const scenes: { key: string; role: string; concept_id: string; hook_id: string | null; format: Fmt; idx: number; duration: number; visual: string; motion: string; model: string }[] = [];
  const ads: { hook_id: string; concept_id: string; format: Fmt; scene_keys: string[]; vo_text: string }[] = [];
  const hooks = onlyHooks ? plan.hooks.filter((h) => onlyHooks.includes(h.id)) : plan.hooks;
  const q = QUALITY[configOf(plan).quality];
  for (const fmt of configOf(plan).formats as Fmt[]) {
    const f = FORMATS[fmt];
    for (const c of plan.concepts) {
      const shots = fmt === "15" ? c.body15 : c.body30;
      f.body.forEach((d, i) => scenes.push({ key: `body:${c.id}:${fmt}:${i}`, role: "body", concept_id: c.id, hook_id: null, format: fmt, idx: i, duration: d, visual: shots[i]?.visual ?? shots[0].visual, motion: shots[i]?.motion ?? shots[0].motion, model: q.body }));
    }
    for (const h of hooks) {
      scenes.push({ key: `hook:${h.id}:${fmt}`, role: "hook", concept_id: h.concept_id, hook_id: h.id, format: fmt, idx: 0, duration: f.hook, visual: h.visual, motion: h.motion, model: q.hook });
      const c = plan.concepts.find((x) => x.id === h.concept_id)!;
      ads.push({ hook_id: h.id, concept_id: c.id, format: fmt, scene_keys: [`hook:${h.id}:${fmt}`, ...f.body.map((_, i) => `body:${c.id}:${fmt}:${i}`)], vo_text: `${h.line} ${fmt === "15" ? c.vo15 : c.vo30}` });
    }
  }
  return { scenes, ads };
}

// Hex codes in prompts get painted into images as text, so palettes go to models as colour names.
const NAMED: [string, number, number, number][] = [
  ["white", 255, 255, 255], ["cream", 255, 244, 224], ["peach", 255, 159, 122], ["coral", 255, 127, 80], ["pink", 255, 182, 193],
  ["red", 220, 50, 50], ["orange", 255, 165, 0], ["butter yellow", 255, 225, 120], ["mint green", 127, 216, 190], ["green", 60, 170, 80],
  ["teal", 0, 128, 128], ["sky blue", 135, 206, 235], ["blue", 50, 90, 200], ["lavender", 200, 180, 240], ["purple", 120, 60, 170],
  ["cocoa brown", 90, 62, 54], ["tan", 210, 180, 140], ["grey", 128, 128, 128], ["black", 20, 20, 20],
];
export function colourName(hex: string) {
  const h = hex.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(h)) return hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return NAMED.reduce((best, c) => ((c[1] - r) ** 2 + (c[2] - g) ** 2 + (c[3] - b) ** 2 < (best[1] - r) ** 2 + (best[2] - g) ** 2 + (best[3] - b) ** 2 ? c : best))[0];
}

export function stylePrompt(brand: Brand) {
  const colours = [...new Set(Object.values(brand.palette).map(colourName))].join(", ");
  return `Art style: ${brand.description} Colour palette: ${colours}. Tone: ${brand.tone}. Polished mobile game 3D render, soft lighting. No signs with writing, no labels, no letters anywhere.`;
}
