// Batch settings chosen in the brief box: the variant generation loop.
// ideas x variants = hooks; hooks x formats = ads. Concepts are the shared bodies the hooks lead into.
// Rounds and "per winner" drive iteration: after results, the next round keeps these settings and
// "More like this" on a winning ad adds that many new variants.
// Pure module (no server imports) so the brief box can show the estimate as settings change.
export type FmtKey = "15" | "30";
export type Quality = "draft" | "standard" | "high";
export type BatchConfig = { concepts: number; ideas: number; variants: number; formats: FmtKey[]; rounds: number; perWinner: number; quality: Quality };

export const DEFAULT_CONFIG: BatchConfig = { concepts: 3, ideas: 5, variants: 1, formats: ["15", "30"], rounds: 2, perWinner: 2, quality: "standard" };

// Effort: which video model renders hooks and bodies. Hooks carry the test, so Standard spends there.
export const VIDEO = { fast: "google/veo-3.1-fast", lite: "google/veo-3.1-lite" } as const;
export const VIDEO_PER_S: Record<string, number> = { [VIDEO.fast]: 0.08, [VIDEO.lite]: 0.03 };
export const QUALITY: Record<Quality, { label: string; hint: string; hook: string; body: string }> = {
  draft: { label: "Draft", hint: "Veo 3.1 Lite throughout. Cheapest, for testing angles.", hook: VIDEO.lite, body: VIDEO.lite },
  standard: { label: "Standard", hint: "Veo 3.1 Fast on hooks, Lite on bodies.", hook: VIDEO.fast, body: VIDEO.lite },
  high: { label: "High", hint: "Veo 3.1 Fast throughout. For ads going to scale.", hook: VIDEO.fast, body: VIDEO.fast },
};
export const LIMITS = { concepts: [1, 3], ideas: [2, 8], variants: [1, 3], rounds: [1, 3], perWinner: [1, 4], hooks: 12 } as const;

// Same shape as FORMATS in agent.ts (seconds of hook, body shots, end card).
export const FMT = {
  "15": { label: "15s 9:16", where: "Reels, Shorts, TikTok", hook: 4, body: [8] },
  "30": { label: "30s 16:9", where: "YouTube in-stream", hook: 4, body: [8, 8, 6] },
} as const;

// List prices used for estimates (see openrouter.ts for the source of each).
export const PRICE = { image: 0.04, voicePerAd: 0.009, checkPerScene: 0.004, checkPerAd: 0.006 };

const clamp = (n: unknown, [lo, hi]: readonly [number, number], d: number) => {
  const x = Math.round(Number(n));
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};

export function normConfig(c?: Partial<BatchConfig> | null): BatchConfig {
  const d = DEFAULT_CONFIG;
  const formats = (Array.isArray(c?.formats) ? c!.formats.filter((f) => f === "15" || f === "30") : d.formats) as FmtKey[];
  let ideas = clamp(c?.ideas, LIMITS.ideas, d.ideas);
  const variants = clamp(c?.variants, LIMITS.variants, d.variants);
  while (ideas * variants > LIMITS.hooks) ideas--;
  return {
    concepts: Math.min(clamp(c?.concepts, LIMITS.concepts, d.concepts), ideas),
    ideas, variants,
    formats: formats.length ? [...new Set(formats)].sort() as FmtKey[] : d.formats,
    rounds: clamp(c?.rounds, LIMITS.rounds, d.rounds),
    perWinner: clamp(c?.perWinner, LIMITS.perWinner, d.perWinner),
    quality: c?.quality && c.quality in QUALITY ? c.quality : d.quality,
  };
}

export function batchShape(c: BatchConfig) {
  const hooks = c.ideas * c.variants;
  const scenes = c.formats.reduce((n, f) => n + hooks + c.concepts * FMT[f].body.length, 0);
  return { hooks, ads: hooks * c.formats.length, scenes };
}

// Estimate before planning. After planning, estimateCost in agent.ts prices the real plan.
export function quickEstimate(c: BatchConfig) {
  const { hooks, ads, scenes } = batchShape(c);
  let cost = 0;
  const q = QUALITY[c.quality], hookPerS = VIDEO_PER_S[q.hook], bodyPerS = VIDEO_PER_S[q.body];
  for (const f of c.formats) {
    cost += hooks * (FMT[f].hook * hookPerS + PRICE.image);
    cost += c.concepts * FMT[f].body.reduce((a, b) => a + b, 0) * bodyPerS + c.concepts * FMT[f].body.length * PRICE.image;
  }
  cost += ads * (PRICE.voicePerAd + PRICE.checkPerAd) + scenes * PRICE.checkPerScene + 0.07; // + planning
  // Measured: 22 scenes took 12 minutes with 4 scenes in flight; first ad lands after ~2.5 minutes.
  const minutes = Math.round(2.5 + scenes * 0.43);
  return { hooks, ads, scenes, cost, perAd: cost / ads, minutes };
}

// Text for the planner: the batch shape it must produce.
export function shapeRules(c: BatchConfig) {
  const ids = Array.from({ length: c.concepts }, (_, i) => `c${i + 1}`);
  const hooks = c.ideas * c.variants;
  const fm = c.formats.map((f) => (f === "15" ? "15s 9:16 (4s hook + 8s body + 3s end card)" : "30s 16:9 (4s hook + 22s body + 4s end card)")).join(" and ");
  const diverse = Math.min(3, c.ideas);
  return [
    `- Exactly ${c.concepts} concept${c.concepts > 1 ? "s" : ""} (${ids.join(", ")}). Each concept is one creative idea with a body that every hook of that concept shares.`,
    `- Exactly ${hooks} hooks: ${c.ideas} hook ideas${c.variants > 1 ? ` x ${c.variants} variants each` : ""}, spread as evenly as possible across the concepts. Hooks are the first 4 seconds and are what we are testing.`,
    c.variants > 1
      ? `- Variants of one idea share its concept, template and angle and differ only in the hook line or the opening image, so the test isolates that one change. Ids: h1, h1b${c.variants > 2 ? ", h1c" : ""}, h2, h2b${c.variants > 2 ? ", h2c" : ""}…`
      : `- Hook ids h1..h${hooks}.`,
    `- Every hook renders in: ${fm}. Still fill body15, body30, vo15 and vo30 for every concept.`,
    `- body15 = exactly 1 shot (8s). body30 = exactly 3 shots (8s, 8s, 6s).`,
    `- Use at least ${diverse} different templates and ${diverse} different angles across the ${c.ideas} hook ideas so the test teaches something.`,
  ].join("\n");
}
