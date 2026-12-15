// Market intelligence the planner reads. Prototype assumption: UAgenius has a licence with Sensor Tower
// (Ad Intelligence + App Intelligence) that allows use inside the product and as AI input.
// The numbers below are SAMPLE data shaped like that feed; advertiser and game names are fictional.

export const INTEL_SOURCE = "Sensor Tower Ad Intelligence (licensed, assumed deal) · sample data in this prototype";

export type TrendRow = { template: string; share: number; change: string; note: string };
export const HOOK_TRENDS: Record<string, TrendRow[]> = {
  "casual merge": [
    { template: "satisfying-merge", share: 31, change: "+6 pts", note: "Close-up merge chains dominate top casual creatives" },
    { template: "before-after", share: 22, change: "+4 pts", note: "Renovation reveals keep running longest" },
    { template: "fail-rescue", share: 17, change: "-3 pts", note: "Fail-bait fatiguing; works only when it matches gameplay" },
    { template: "pick-one", share: 12, change: "+2 pts", note: "Choice hooks lift comment rates on Reels" },
    { template: "level-1-vs-99", share: 10, change: "flat", note: "Strong on YouTube in-stream" },
  ],
};

export type Creative = { id: string; advertiser: string; game: string; network: string; format: string; template: string; angle: string; hook: string; first_seen: string; days_running: number; impressions_m: number; note: string };
export const TOP_CREATIVES: Creative[] = [
  { id: "st-1042", advertiser: "Lumen Play", game: "Harbor Bakes", network: "Meta", format: "9:16 · 15s", template: "satisfying-merge", angle: "gain", hook: "Three croissants merge into a wedding cake in one tap", first_seen: "2026-10-28", days_running: 48, impressions_m: 41.2, note: "Longest-running creative in the genre this quarter" },
  { id: "st-0988", advertiser: "Cosy Forge", game: "Merge Cottage", network: "AppLovin", format: "9:16 · 30s", template: "before-after", angle: "gain", hook: "Abandoned cottage restored in 20 seconds", first_seen: "2026-11-02", days_running: 43, impressions_m: 33.8, note: "Renovation reveal, slow push-in camera" },
  { id: "st-1107", advertiser: "Lumen Play", game: "Harbor Bakes", network: "TikTok", format: "9:16 · 15s", template: "pick-one", angle: "curiosity", hook: "Which pie would you open first?", first_seen: "2026-11-20", days_running: 25, impressions_m: 18.5, note: "High comment rate; choice is answered in second 6" },
  { id: "st-0871", advertiser: "Pebble Games", game: "Sweet Merge Isle", network: "YouTube", format: "16:9 · 30s", template: "level-1-vs-99", angle: "proof", hook: "Day 1 stall vs day 100 seaside empire", first_seen: "2026-10-05", days_running: 71, impressions_m: 27.1, note: "Best performer on in-stream; split screen" },
  { id: "st-1150", advertiser: "Cosy Forge", game: "Merge Cottage", network: "Meta", format: "9:16 · 15s", template: "asmr-close-up", angle: "curiosity", hook: "Macro: frosting piped onto a merged cupcake", first_seen: "2026-12-01", days_running: 14, impressions_m: 6.4, note: "New; rising fast in the US" },
  { id: "st-0712", advertiser: "Pebble Games", game: "Sweet Merge Isle", network: "AppLovin", format: "9:16 · 15s", template: "fail-rescue", angle: "pain", hook: "Board full, one move left", first_seen: "2026-09-14", days_running: 92, impressions_m: 12.9, note: "Fatiguing: impressions down 40% in 4 weeks" },
];

export const TOP_ADVERTISERS = [
  { name: "Lumen Play", game: "Harbor Bakes", sov: 24, change: "+5 pts", networks: "Meta, TikTok, AppLovin", creatives: 212 },
  { name: "Cosy Forge", game: "Merge Cottage", sov: 19, change: "+2 pts", networks: "AppLovin, Meta", creatives: 168 },
  { name: "Pebble Games", game: "Sweet Merge Isle", sov: 15, change: "-3 pts", networks: "YouTube, AppLovin", creatives: 97 },
  { name: "Tidewater Studio", game: "Patisserie Lane", sov: 9, change: "+1 pt", networks: "Meta", creatives: 54 },
];

export const BENCHMARKS = [
  { network: "Meta (Reels)", ipm: 6.8, cpi: 1.9, ctr: 1.4, note: "15s 9:16" },
  { network: "YouTube Shorts", ipm: 5.1, cpi: 2.3, ctr: 0.9, note: "15s 9:16" },
  { network: "YouTube in-stream", ipm: 3.4, cpi: 2.8, ctr: 0.6, note: "30s 16:9" },
  { network: "AppLovin", ipm: 9.2, cpi: 1.6, ctr: 2.1, note: "playables lead; video 15-30s" },
];

export type Winner = { template: string; angle: string; line: string; genre: string; ipm?: number; source: string };
export const SEED_WINNERS: Winner[] = [
  { template: "satisfying-merge", angle: "gain", line: "One tap. Three pastries. One perfect cake.", genre: "casual merge", ipm: 8.4, source: "Agency client results (consented)" },
  { template: "before-after", angle: "gain", line: "Nobody believed this shop could be saved", genre: "casual merge", ipm: 7.1, source: "Agency client results (consented)" },
  { template: "pick-one", angle: "curiosity", line: "Pick a box. Don't overthink it.", genre: "casual puzzle", ipm: 6.6, source: "Agency client results (consented)" },
];

export function genreKey(genre: string) {
  return /merge/i.test(genre) ? "casual merge" : "casual merge";
}

export function intelContext(genre: string, winners: Winner[]) {
  const g = genreKey(genre);
  const trends = (HOOK_TRENDS[g] ?? []).map((t) => `- ${t.template}: ${t.share}% of top creatives (${t.change}). ${t.note}`).join("\n");
  const creatives = TOP_CREATIVES.map((c) => `- [${c.template}/${c.angle}] "${c.hook}" (${c.network} ${c.format}, ${c.days_running} days running, ~${c.impressions_m}M impressions). ${c.note}`).join("\n");
  const bench = BENCHMARKS.map((b) => `- ${b.network}: IPM ${b.ipm}, CPI $${b.cpi}, CTR ${b.ctr}%`).join("\n");
  const win = winners.slice(0, 8).map((w) => `- [${w.template}/${w.angle}] "${w.line}"${w.ipm ? ` IPM ${w.ipm}` : ""} (${w.source})`).join("\n");
  return `Market intelligence (${INTEL_SOURCE}), genre: ${g}.
Hook types by share of top creatives, last 30 days:
${trends}

Longest-running competitor creatives (learn the pattern, never copy the idea or name a competitor):
${creatives}

Network benchmarks for this genre:
${bench}

Winners library (hooks that won for agency clients who consented to share):
${win || "- none yet"}`;
}
