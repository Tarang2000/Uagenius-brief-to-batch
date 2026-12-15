"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { HOOK_TEMPLATES } from "@/lib/templates";
import AgentSteps from "@/components/AgentSteps";
import { ArrowLeft, Check, CheckCircle2, ChevronRight, Clapperboard, Coins, Download, FileText, Flag, LineChart, Loader2, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, Timer, Wand2, Wand, X, AlertTriangle, Info, BookMarked, Upload } from "lucide-react";
import type { Plan } from "@/lib/agent";
import { normConfig, FMT, QUALITY } from "@/lib/config";
import type { FeedbackItem, Verdict } from "@/lib/learnings";
import { MessageSquareText, HelpCircle } from "lucide-react";

type Scene = { id: string; key: string; role: string; concept_id: string; hook_id: string | null; format: string; idx: number; duration: number; visual: string; motion: string; model: string; keyframe_url: string | null; clip_url: string | null; status: string; attempts: number; checks: { step: string; pass?: boolean; issues?: string[] }[]; cost: number; error: string | null; started_at: string | null; finished_at: string | null };
type Ad = { id: string; hook_id: string; concept_id: string; format: string; scene_keys: string[]; status: string; render_url: string | null; qa: { score: number | null; flags: string[]; summary?: string; notes?: string[] } | null; cost: number; render_ms: number | null; approved: boolean | null; note: string | null; version: number };
type Check = { level: string; msg: string };
type State = {
  plan: { id: string; brief: string; status: string; plan: Plan; critic: { score: number; summary: string; issues: { target: string; issue: string; fix: string; must_fix: boolean }[]; checks: Check[]; revised: boolean; demo_source?: string; inputs?: { source: string; genre: string; trends: number; creatives: number; benchmarks: number; winners: number; uploads?: { kind: string; name: string; url: string; chars?: number }[]; pages?: { url: string; ok: boolean; title?: string }[] } }; est_cost: number; budget_cap: number; created_at: string; approved_at: string | null; parent_id: string | null; clients: { id: string; name: string; brand: { game: string; cta: string }; memory?: { feedback?: FeedbackItem[] } } };
  scenes: Scene[]; ads: Ad[]; events: { id?: number; kind: string; model: string; cost: number; ms: number; created_at: string; detail?: Record<string, string> }[]; results: unknown[];
  stated?: { text: string; send: string; action?: "brand" | "rerender" | "replan" }[];
  spent: number; byKind: Record<string, { n: number; cost: number; ms: number }>; est: { total: number; perAd: number; video: number; images: number; voice: number; checks: number; ads: number } | null;
};

const SCENE_CONC = 4, RENDER_CONC = 2;
const post = (url: string, body?: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }).then((r) => r.json());
const tmplName = (id: string) => HOOK_TEMPLATES.find((t) => t.id === id)?.name ?? id;
const fmtLabel = (f: string) => (f === "15" ? "15s · 9:16" : "30s · 16:9");
const secs = (ms: number) => (ms >= 90000 ? `${(ms / 60000).toFixed(1)} min` : `${(ms / 1000).toFixed(0)}s`);
const CONCEPT_TINT = ["from-[#ffe1d4] to-[#fff4e0]", "from-[#d3f3e8] to-[#f0fbf7]", "from-[#e6e0ff] to-[#f6f3ff]", "from-[#ffe9b8] to-[#fff8e6]"];
const ANGLE_COLOR: Record<string, string> = { pain: "bg-rose-soft text-rose", gain: "bg-mint-soft text-mint", proof: "bg-brand-soft text-brand", urgency: "bg-amber-soft text-amber", curiosity: "bg-coral-soft text-coral" };

export default function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [s, setS] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [cap, setCap] = useState(15);
  const [auto, setAuto] = useState(true);
  const inflight = useRef(new Set<string>());
  const lastPoll = useRef(new Map<string, number>());

  const load = useCallback(async () => {
    const d = await fetch(`/api/plan/${id}`, { cache: "no-store" }).then((r) => r.json());
    if (d.error) setErr(d.error); else { setS(d); setCap(Math.max(Number(d.plan.budget_cap ?? 15), Math.ceil((d.est?.total ?? 0) * 1.5))); }
    return d as State;
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Batch driver: starts scenes, polls video jobs, renders ads when their scenes are ready.
  useEffect(() => {
    if (!s || s.plan.status !== "approved" || !auto) return;
    const t = setInterval(async () => {
      const st = await load();
      if (!st?.scenes) return;
      const demo = !!st.plan.critic?.demo_source;
      const sceneConc = demo ? 12 : SCENE_CONC, renderConc = demo ? 5 : RENDER_CONC, pollGap = demo ? 2500 : 8000;
      const order = st.ads.flatMap((a) => a.scene_keys);
      const rank = (k: string) => { const i = order.indexOf(k); return i < 0 ? 999 : i; };
      const running = [...inflight.current].filter((k) => k.startsWith("run:")).length + st.scenes.filter((x) => x.status === "generating").length;
      const pending = st.scenes.filter((x) => x.status === "pending" && !inflight.current.has(`run:${x.id}`)).sort((a, b) => rank(a.key) - rank(b.key));
      for (const sc of pending.slice(0, Math.max(0, sceneConc - running))) {
        inflight.current.add(`run:${sc.id}`);
        post(`/api/scene/${sc.id}/run`).finally(() => inflight.current.delete(`run:${sc.id}`));
      }
      for (const sc of st.scenes.filter((x) => x.status === "generating")) {
        const k = `poll:${sc.id}`;
        if (inflight.current.has(k) || Date.now() - (lastPoll.current.get(sc.id) ?? 0) < pollGap) continue;
        inflight.current.add(k); lastPoll.current.set(sc.id, Date.now());
        post(`/api/scene/${sc.id}/poll`).finally(() => inflight.current.delete(k));
      }
      const ready = (a: Ad) => a.scene_keys.every((k) => { const sc = st.scenes.find((x) => x.key === k); return sc && (sc.status === "done" || sc.status === "fallback"); });
      const rendering = st.ads.filter((a) => a.status === "rendering").length;
      for (const a of st.ads.filter((a) => a.status === "pending" && ready(a) && !inflight.current.has(`render:${a.id}`)).slice(0, Math.max(0, renderConc - rendering))) {
        inflight.current.add(`render:${a.id}`);
        post(`/api/ad/${a.id}/render`).finally(() => inflight.current.delete(`render:${a.id}`));
      }
    }, s?.plan.critic?.demo_source ? 2000 : 4000);
    return () => clearInterval(t);
  }, [s?.plan.status, auto, load]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(label: string, fn: () => Promise<{ error?: string }>) {
    setBusy(label); setErr("");
    const d = await fn().catch((e) => ({ error: String(e) }));
    if (d?.error) setErr(d.error);
    await load(); setBusy("");
    return d;
  }

  if (!s) return <div className="space-y-4">{err ? <p className="rounded-xl bg-rose-soft p-4 text-sm text-rose">{err}</p> : <><div className="shimmer h-10 w-72 rounded-xl" /><div className="shimmer h-40 rounded-2xl" /><div className="shimmer h-64 rounded-2xl" /></>}</div>;
  const p = s.plan.plan;
  if (!p) return <AgentSteps />;
  const approved = s.plan.status === "approved";
  const doneScenes = s.scenes.filter((x) => x.status === "done" || x.status === "fallback").length;
  const readyAds = s.ads.filter((a) => a.status === "ready");
  const allReady = approved && s.ads.length > 0 && readyAds.length === s.ads.length;
  const reviewed = s.ads.filter((a) => a.approved !== null).length;
  const firstAdMs = (() => {
    const r = s.events.find((e) => e.kind === "render");
    const c = s.events.find((e) => e.kind === "checkpoint1");
    return r && c ? new Date(r.created_at).getTime() - new Date(c.created_at).getTime() : null;
  })();
  const batchMs = allReady && s.plan.approved_at ? Math.max(...s.events.filter((e) => e.kind === "render").map((e) => new Date(e.created_at).getTime())) - new Date(s.plan.approved_at).getTime() : null;
  const stage = !approved ? 1 : !allReady ? 2 : reviewed < s.ads.length ? 3 : 4;
  const progress = approved ? Math.round(((doneScenes / Math.max(s.scenes.length, 1)) * 0.7 + (readyAds.length / Math.max(s.ads.length, 1)) * 0.3) * 100) : 0;
  const qaScores = readyAds.map((a) => a.qa?.score).filter((x): x is number => typeof x === "number");

  return (
    <div className="space-y-6">
      {busy === "revise" && <AgentSteps title="Revising the plan" sub="Applying your change and re-running the reviewer." />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> {s.plan.clients.name}</Link>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight">{p.inferred.game} <span className="grad-text">test batch</span>{s.plan.parent_id ? <span className="ml-2 align-middle text-sm font-semibold text-muted">round 2</span> : null}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[p.inferred.genre, p.inferred.audience, p.inferred.geo, ...p.inferred.networks].filter(Boolean).map((t) => <span key={t} className="pill bg-white ring-1 ring-line">{t}</span>)}
          </div>
        </div>
        <Stepper stage={stage} />
      </div>
      {s.plan.critic?.demo_source && <p className="flex items-center gap-2 rounded-xl border border-amber/30 bg-amber-soft px-4 py-2.5 text-sm"><Info className="h-4 w-4 shrink-0 text-amber" /><span><b>Demo mode.</b> This batch replays the assets, QA results and measured costs of a real run, so you can test the whole journey. No models are called and nothing is spent.</span></p>}
      {err && <p className="flex items-center gap-2 rounded-xl bg-rose-soft p-3 text-sm text-rose"><AlertTriangle className="h-4 w-4" /> {err}</p>}

      {(s.stated ?? []).length > 0 && (
        <section className="rounded-2xl border border-line bg-white px-5 py-4">
          <div className="label">What the agent assumed · nothing is blocked</div>
          <ul className="mt-2 space-y-2 text-sm">
            {s.stated!.map((a, i) => (
              <li key={i} className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
                <span className="flex-1"><b>Assumed:</b> {a.text} <span className="text-muted">{a.send}</span></span>
                {a.action === "brand" && <Link href="/brand" className="shrink-0 text-xs font-semibold text-brand">Open brand kit</Link>}
                {a.action === "replan" && <Link href="/" className="shrink-0 text-xs font-semibold text-brand">New batch</Link>}
                {a.action === "rerender" && readyAds.length > 0 && (
                  <button className="shrink-0 text-xs font-semibold text-brand disabled:opacity-50" disabled={!!busy} onClick={() => act("rerender", async () => { for (const ad of readyAds) await post(`/api/ad/${ad.id}/render`); return {}; })}>
                    {busy === "rerender" ? "Re-rendering…" : `Redo ${readyAds.length} ads`}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Clapperboard} label="Ads ready" value={approved ? `${readyAds.length}/${s.ads.length}` : "–"} sub={approved ? `${doneScenes}/${s.scenes.length} clips` : "after approval"} tint="brand" />
        <Stat icon={Coins} label={approved ? "Spent" : "Estimate"} value={`$${(approved ? s.spent : s.est?.total ?? 0).toFixed(2)}`} sub={readyAds.length ? `$${(s.spent / readyAds.length).toFixed(2)} per ad` : `$${s.est?.perAd.toFixed(2)} per ad est.`} tint="coral" />
        <Stat icon={Timer} label="First ad" value={firstAdMs ? secs(firstAdMs) : "–"} sub={batchMs ? `full batch ${secs(batchMs)}` : "after approval"} tint="mint" />
        <Stat icon={CheckCircle2} label="Avg QA score" value={qaScores.length ? (qaScores.reduce((a, b) => a + b, 0) / qaScores.length).toFixed(1) : "–"} sub={`${readyAds.filter((a) => a.qa?.flags?.length).length} flagged for review`} tint="amber" />
      </div>

      {!approved && (
        <section className="rounded-3xl bg-gradient-to-r from-brand to-coral p-[1.5px] shadow-xl shadow-brand/10">
          <div className="rounded-[22px] bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="label text-brand">Checkpoint 1 of 2</div>
                <h2 className="font-display text-xl font-bold">Approve the plan and budget</h2>
                <p className="text-sm text-muted">The agent planned {p.concepts.length} concepts and {p.hooks.length} hooks. Approving renders {s.est?.ads} ads.</p>
              </div>
              <div className="rounded-2xl bg-canvas px-4 py-3 text-right">
                <div className="label">Estimated</div>
                <div className="font-display text-2xl font-bold">${s.est?.total.toFixed(2)}</div>
                <div className="text-xs text-muted">${s.est?.perAd.toFixed(2)} per ad · cap ${cap}</div>
              </div>
            </div>
            {p.question && <p className="mt-4 flex gap-2 rounded-xl bg-amber-soft p-3 text-sm"><Info className="h-4 w-4 shrink-0 text-amber" /> {p.question}</p>}
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-line p-4">
                <div className="label">Assumptions the agent made</div>
                <ul className="mt-2 space-y-1.5 text-sm">{p.inferred.assumptions.map((a, i) => <li key={i} className="flex gap-2"><ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-brand" />{a}</li>)}</ul>
              </div>
              <div className="rounded-2xl border border-line p-4">
                <div className="flex items-center justify-between"><div className="label">Reviewer · Claude Haiku</div><ScoreBadge score={s.plan.critic?.score} /></div>
                <p className="mt-2 text-sm">{s.plan.critic?.summary}{s.plan.critic?.revised ? " (fixed must-fix issues automatically)" : ""}</p>
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer font-medium text-brand">{(s.plan.critic?.issues ?? []).length} notes · {(s.plan.critic?.checks ?? []).length} code checks</summary>
                  <ul className="mt-2 space-y-1.5">{(s.plan.critic?.issues ?? []).map((i, k) => <li key={k}><span className="pill mr-1">{i.target}</span>{i.issue} <span className="text-muted">→ {i.fix}</span></li>)}</ul>
                  <ul className="mt-2 space-y-1">{(s.plan.critic?.checks ?? []).map((c, k) => <li key={k} className={c.level === "block" ? "text-rose" : c.level === "warn" ? "text-amber" : "text-muted"}>{c.level}: {c.msg}</li>)}</ul>
                </details>
              </div>
            </div>
            {(() => {
              const c = normConfig(p.config);
              const fm = c.formats.map((f) => FMT[f].label).join(" + ");
              return (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-canvas px-4 py-3 text-xs">
                  <span className="font-semibold">Batch settings:</span>
                  <span className="pill bg-white">{p.concepts.length} concept{p.concepts.length > 1 ? "s" : ""}</span>
                  <span className="pill bg-white">{c.ideas} hook ideas × {c.variants} variant{c.variants > 1 ? "s" : ""} = {p.hooks.length} hooks</span>
                  <span className="pill bg-white">{fm}</span>
                  <span className="pill bg-white" title={QUALITY[c.quality].hint}>{QUALITY[c.quality].label} quality</span>
                  <span className="pill bg-white">{p.hooks.length * c.formats.length} ads</span>
                  <span className="pill bg-white">{c.rounds} round{c.rounds > 1 ? "s" : ""} planned</span>
                  <span className="pill bg-white">{c.perWinner} variants per winner</span>
                </div>
              );
            })()}
            {s.plan.critic?.inputs && (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-canvas px-4 py-3 text-xs">
                <span className="font-semibold">What the agent read:</span>
                <span className="pill bg-white">{s.plan.critic.inputs.trends} hook trends</span>
                <span className="pill bg-white">{s.plan.critic.inputs.creatives} top competitor creatives</span>
                <span className="pill bg-white">{s.plan.critic.inputs.benchmarks} network benchmarks</span>
                <span className="pill bg-white">{s.plan.critic.inputs.winners} winners-library hooks</span>
                <span className="pill bg-white">brand kit + memory</span>
                {(s.plan.critic.inputs.pages ?? []).map((p) => <span key={p.url} className="pill bg-white" title={p.url}>{p.ok ? `link: ${p.title?.slice(0, 40)}` : "link not readable"}</span>)}
                {(s.plan.critic.inputs.uploads ?? []).map((u) => <a key={u.url} href={u.url} target="_blank" rel="noreferrer" className="pill bg-white hover:text-brand">{u.kind === "image" ? "image" : "doc"}: {u.name}</a>)}
                <Link href="/intelligence" className="ml-auto font-semibold text-brand">{s.plan.critic.inputs.source.split(" · ")[0]}</Link>
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <div className="relative min-w-64 flex-1">
                <Wand className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input className="input pl-9" placeholder="Ask for a change, e.g. make h3 a pick-one hook" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <button className="btn-ghost" disabled={!note || !!busy} onClick={() => act("revise", () => post(`/api/plan/${id}/revise`, { note })).then(() => setNote(""))}><RefreshCw className="h-4 w-4" /> Revise</button>
              <label className="flex items-center gap-1 text-sm text-muted">Cap $<input type="number" className="input w-20 py-1.5" value={cap} onChange={(e) => setCap(Number(e.target.value))} /></label>
              <button className="btn-brand" disabled={!!busy} onClick={() => act("approve", () => post(`/api/plan/${id}/approve`, { budget_cap: cap }))}>{busy === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve and render</button>
            </div>
          </div>
        </section>
      )}

      <PlanView p={p} scenes={s.scenes} />

      {approved && (
        <section className="space-y-5">
          <div className="card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {allReady ? <CheckCircle2 className="h-6 w-6 text-mint" /> : <Loader2 className="h-6 w-6 animate-spin text-brand" />}
                <div>
                  <div className="font-display font-bold">{allReady ? "Batch complete" : "Rendering your batch"}</div>
                  <div className="text-sm text-muted">{allReady ? `${s.ads.length} ads ready · review the flagged ones first` : `${doneScenes} of ${s.scenes.length} clips · ${readyAds.length} of ${s.ads.length} ads assembled`}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-sm text-muted"><input type="checkbox" className="accent-brand" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Auto-run</label>
                <a className="btn-ghost" href={`/api/plan/${id}/manifest`}><Download className="h-4 w-4" /> Manifest</a>
              </div>
            </div>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-gradient-to-r from-brand to-coral transition-all duration-700" style={{ width: `${progress}%` }} /></div>
            <SceneStrip scenes={s.scenes} />
          </div>

          {allReady && reviewed === s.ads.length && <Handoff s={s} p={p} planId={id} />}
          <Review s={s} p={p} planId={id} reload={load} />
          <Loop planId={id} p={p} ads={s.ads} results={s.results} onNext={(nid) => router.push(`/plan/${nid}`)} />
          <CostBox s={s} />
        </section>
      )}
    </div>
  );
}

function Stepper({ stage }: { stage: number }) {
  const steps = [{ t: "Brief", i: FileText }, { t: "Plan", i: Wand2 }, { t: "Render", i: Clapperboard }, { t: "Review", i: CheckCircle2 }, { t: "Learn", i: LineChart }];
  return (
    <ol className="flex items-center gap-1 rounded-2xl bg-white p-1.5 ring-1 ring-line">
      {steps.map(({ t, i: Icon }, k) => {
        const done = k < stage, active = k === stage;
        return (
          <li key={t} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${active ? "bg-ink text-white" : done ? "text-mint" : "text-muted"}`}>
            {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <Icon className="h-3.5 w-3.5" />} {t}
          </li>
        );
      })}
    </ol>
  );
}

function Stat({ icon: Icon, label, value, sub, tint }: { icon: typeof Coins; label: string; value: string; sub: string; tint: "brand" | "coral" | "mint" | "amber" }) {
  const t = { brand: "bg-brand-soft text-brand", coral: "bg-coral-soft text-coral", mint: "bg-mint-soft text-mint", amber: "bg-amber-soft text-amber" }[tint];
  return (
    <div className="card flex items-center gap-4 p-4">
      <div className={`grid h-11 w-11 place-items-center rounded-xl ${t}`}><Icon className="h-5 w-5" /></div>
      <div><div className="label">{label}</div><div className="font-display text-2xl font-bold leading-tight">{value}</div><div className="text-xs text-muted">{sub}</div></div>
    </div>
  );
}

function ScoreBadge({ score }: { score: number | null | undefined }) {
  if (score == null) return null;
  const c = score >= 8 ? "bg-mint-soft text-mint" : score >= 6 ? "bg-amber-soft text-amber" : "bg-rose-soft text-rose";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c}`}>{score}/10</span>;
}

function CostBox({ s }: { s: State }) {
  const nice: Record<string, string> = { plan: "Plan (Opus)", critic: "Plan review (Haiku)", keyframe: "Keyframes (Nano Banana)", clip: "Video clips (Veo)", voice: "Voiceover (ElevenLabs)", render: "Assembly (FFmpeg)", qa: "Final QA (Haiku)", "more-hooks": "More hooks (Opus)", scene: "Scene rewrite (Haiku)", revise: "Plan revision (Opus)" };
  const rows = Object.entries(s.byKind).filter(([k]) => nice[k]);
  const max = Math.max(...rows.map(([, v]) => v.cost), 0.0001);
  return (
    <div className="card">
      <div className="flex items-center justify-between"><h3 className="font-display font-bold">Cost and latency, measured</h3><span className="text-sm text-muted">Total <b className="text-ink">${s.spent.toFixed(2)}</b></span></div>
      <div className="mt-4 space-y-2.5">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[180px_1fr_150px] items-center gap-3 text-sm">
            <span>{nice[k]} <span className="text-muted">×{v.n}</span></span>
            <div className="h-2 rounded-full bg-canvas"><div className="h-full rounded-full bg-gradient-to-r from-brand to-coral" style={{ width: `${Math.max(2, (v.cost / max) * 100)}%` }} /></div>
            <span className="text-right text-xs text-muted">${v.cost.toFixed(3)} · {secs(v.ms / Math.max(v.n, 1))} avg</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanView({ p, scenes }: { p: Plan; scenes: Scene[] }) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between"><h2 className="font-display text-xl font-bold">The plan</h2><span className="text-sm text-muted">{p.concepts.length} concepts · {p.hooks.length} hooks · {new Set(p.hooks.map((h) => h.template)).size} hook types</span></div>
      <div className="grid gap-4 lg:grid-cols-3">
        {p.concepts.map((c, ci) => (
          <div key={c.id} className="card overflow-hidden p-0">
            <div className={`bg-gradient-to-br ${CONCEPT_TINT[ci % 4]} px-5 py-4`}>
              <div className="flex items-center gap-2"><span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[11px] font-bold">{c.id.toUpperCase()}</span><span className="font-display font-bold">{c.name}</span></div>
              <p className="mt-1.5 text-sm text-ink/75">{c.insight}</p>
            </div>
            <div className="space-y-2 p-4">
              {p.hooks.filter((h) => h.concept_id === c.id).map((h) => {
                const kf = scenes.find((x) => x.key === `hook:${h.id}:15`)?.keyframe_url;
                return (
                  <div key={h.id} className="flex gap-3 rounded-xl border border-line p-2.5">
                    <div className="h-16 w-10 shrink-0 overflow-hidden rounded-lg bg-gradient-to-b from-brand-soft to-coral-soft">{kf && <img src={kf} alt="" className="h-full w-full object-cover" />}</div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1"><span className="text-[11px] font-bold text-muted">{h.id.toUpperCase()}</span><span className="pill">{tmplName(h.template)}</span><span className={`pill ${ANGLE_COLOR[h.angle] ?? ""}`}>{h.angle}</span></div>
                      <div className="mt-1 text-sm font-semibold leading-snug">“{h.line}”</div>
                    </div>
                  </div>
                );
              })}
              <details className="pt-1 text-xs text-muted">
                <summary className="cursor-pointer font-medium text-ink/70">Hypothesis, body and voiceover</summary>
                <p className="mt-2"><b className="text-ink">Tests:</b> {c.hypothesis}</p>
                <p className="mt-2"><b className="text-ink">15s body:</b> {c.body15[0]?.visual}</p>
                <p className="italic">“{c.vo15}”</p>
                <p className="mt-2"><b className="text-ink">30s body:</b> {c.body30.map((b) => b.visual).join(" / ")}</p>
                <p className="italic">“{c.vo30}”</p>
              </details>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function SceneStrip({ scenes }: { scenes: Scene[] }) {
  const ring: Record<string, string> = { pending: "ring-line opacity-50", generating: "ring-amber", done: "ring-mint", fallback: "ring-sky-400", failed: "ring-rose" };
  return (
    <div className="mt-4">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {scenes.map((sc) => (
          <div key={sc.id} title={`${sc.key} · ${sc.model} · ${sc.status}${sc.error ? ` · ${sc.error}` : ""}`} className="shrink-0 text-center">
            <div className={`relative overflow-hidden rounded-lg ring-2 ${ring[sc.status] ?? "ring-line"} ${sc.format === "15" ? "h-16 w-9" : "h-12 w-20 mt-4"}`}>
              {sc.keyframe_url ? <img src={sc.keyframe_url} alt="" className="h-full w-full object-cover" /> : <div className="shimmer h-full w-full" />}
              {sc.status === "generating" && <div className="absolute inset-0 grid place-items-center bg-ink/30"><Loader2 className="h-3.5 w-3.5 animate-spin text-white" /></div>}
            </div>
            <div className="mt-1 text-[9px] text-muted">{sc.key.replace(/^(hook|body):/, "").replace(/:/g, "·")}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted">
        <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-line" /> queued</span>
        <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber" /> generating</span>
        <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-mint" /> done</span>
        <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-sky-400" /> fallback pan</span>
        <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-rose" /> failed</span>
      </div>
    </div>
  );
}

function Review({ s, p, planId, reload }: { s: State; p: Plan; planId: string; reload: () => Promise<unknown> }) {
  const [tab, setTab] = useState<"flagged" | "all" | "approved" | "15" | "30">("all");
  const flagged = s.ads.filter((a) => (a.qa?.flags?.length ?? 0) > 0 && a.approved === null);
  const list = s.ads.filter((a) => tab === "all" ? true : tab === "flagged" ? flagged.includes(a) : tab === "approved" ? a.approved : a.format === tab)
    .sort((a, b) => (b.qa?.flags?.length ?? 0) - (a.qa?.flags?.length ?? 0) || a.format.localeCompare(b.format) || a.hook_id.localeCompare(b.hook_id));
  const tabs: [typeof tab, string, number][] = [["all", "All", s.ads.length], ["flagged", "Needs review", flagged.length], ["approved", "Approved", s.ads.filter((a) => a.approved).length], ["15", "15s · 9:16", s.ads.filter((a) => a.format === "15").length], ["30", "30s · 16:9", s.ads.filter((a) => a.format === "30").length]];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="label text-brand">Checkpoint 2 of 2</div><h2 className="font-display text-xl font-bold">Review by exception</h2></div>
        <div className="flex gap-1 rounded-xl bg-white p-1 ring-1 ring-line">
          {tabs.map(([k, l, n]) => <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${tab === k ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{l} <span className="opacity-60">{n}</span></button>)}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((a) => <AdCard key={a.id} ad={a} p={p} scenes={s.scenes} planId={planId} reload={reload} fb={(s.plan.clients.memory?.feedback ?? []).filter((f) => f.ad_id === a.id).at(-1)} comments={s.events.filter((e) => e.kind === "comment" && e.detail?.ad_id === a.id).map((e) => ({ author: e.detail!.author, text: e.detail!.text, scene_key: e.detail!.scene_key, at: e.created_at }))} />)}
      </div>
      {list.length === 0 && <div className="card text-center text-sm text-muted">Nothing here.</div>}
    </div>
  );
}

type Comment = { author: string; text: string; scene_key?: string; at: string };

function AdCard({ ad, p, scenes, planId, reload, fb, comments = [] }: { ad: Ad; p: Plan; scenes: Scene[]; planId: string; reload: () => Promise<unknown>; fb?: FeedbackItem; comments?: Comment[] }) {
  const h = p.hooks.find((x) => x.id === ad.hook_id);
  const [edit, setEdit] = useState(false);
  const [sceneKey, setSceneKey] = useState(ad.scene_keys[0]);
  const [instr, setInstr] = useState("");
  const [note, setNote] = useState(ad.note ?? "");
  const [busy, setBusy] = useState("");
  const flags = ad.qa?.flags ?? [];
  const mine = ad.scene_keys.map((k) => scenes.find((x) => x.key === k)).filter(Boolean) as Scene[];
  const vertical = ad.format === "15";
  const poster = mine[0]?.keyframe_url ?? undefined;

  async function changeScene() {
    const sc = scenes.find((x) => x.key === sceneKey)!;
    setBusy("scene"); await post(`/api/scene/${sc.id}/run`, { instruction: instr }); setInstr(""); setEdit(false); setBusy(""); reload();
  }
  async function review(approved: boolean) { setBusy("review"); await post(`/api/ad/${ad.id}/review`, { approved, note }); setBusy(""); reload(); }
  const perWinner = normConfig(p.config).perWinner;
  async function more() { setBusy("more"); await post(`/api/plan/${planId}/more-hooks`, { hook_id: ad.hook_id, n: perWinner }); setBusy(""); reload(); }

  return (
    <div className={`card flex flex-col p-0 transition ${ad.approved === true ? "ring-2 ring-mint" : ad.approved === false ? "opacity-60" : flags.length ? "ring-2 ring-amber/60" : ""}`}>
      <div className={`relative grid place-items-center rounded-t-2xl bg-gradient-to-br from-[#1d1a2e] to-[#2d2745] ${vertical ? "px-10 py-5" : "px-4 py-6"}`}>
        <div className={`overflow-hidden bg-black shadow-2xl ${vertical ? "aspect-[9/16] w-full max-w-[200px] rounded-[1.6rem] ring-[5px] ring-black" : "aspect-video w-full rounded-xl ring-4 ring-black"}`}>
          {ad.render_url && ad.status === "ready" ? (
            <video key={ad.render_url} src={ad.render_url} poster={poster} controls playsInline preload="none" className="h-full w-full object-cover" />
          ) : (
            <div className="relative grid h-full w-full place-items-center">
              {poster && <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />}
              <div className="relative flex flex-col items-center gap-2 text-center text-xs text-white/80">
                {ad.status === "failed" ? <AlertTriangle className="h-5 w-5 text-rose" /> : <Loader2 className="h-5 w-5 animate-spin" />}
                {ad.status === "rendering" ? "Assembling…" : ad.status === "failed" ? "Render failed" : `Waiting for ${mine.filter((x) => x.status !== "done" && x.status !== "fallback").length} clip(s)`}
              </div>
            </div>
          )}
        </div>
        <div className="absolute left-3 top-3 flex gap-1">
          <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur">{ad.hook_id.toUpperCase()}</span>
          <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur">{fmtLabel(ad.format)}</span>
          {ad.version > 1 && <span className="rounded-md bg-coral px-1.5 py-0.5 text-[10px] font-bold text-white">v{ad.version}</span>}
        </div>
        <div className="absolute right-3 top-3">{ad.approved === true ? <span className="rounded-md bg-mint px-1.5 py-0.5 text-[10px] font-bold text-white">Approved</span> : flags.length ? <span className="flex items-center gap-1 rounded-md bg-amber px-1.5 py-0.5 text-[10px] font-bold text-white"><Flag className="h-3 w-3" />{flags.length}</span> : null}</div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="text-sm font-semibold leading-snug">“{h?.line}”</div>
          <ScoreBadge score={ad.qa?.score} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1"><span className="pill">{tmplName(h?.template ?? "")}</span><span className={`pill ${ANGLE_COLOR[h?.angle ?? ""] ?? ""}`}>{h?.angle}</span></div>
        {flags.length > 0 && (
          <div className="mt-3 rounded-xl bg-amber-soft p-2.5 text-xs text-ink/80">
            <ul className="space-y-1">{flags.slice(0, 2).map((f, i) => <li key={i} className="flex gap-1.5"><Flag className="mt-0.5 h-3 w-3 shrink-0 text-amber" /><span className="line-clamp-3">{f}</span></li>)}</ul>
            {flags.length > 2 && <details className="mt-1"><summary className="cursor-pointer font-medium text-amber">{flags.length - 2} more</summary><ul className="mt-1 space-y-1">{flags.slice(2).map((f, i) => <li key={i} className="flex gap-1.5"><Flag className="mt-0.5 h-3 w-3 shrink-0 text-amber" />{f}</li>)}</ul></details>}
          </div>
        )}
        {(ad.qa?.notes ?? []).map((n, i) => <p key={i} className="mt-2 text-xs text-muted">{n}</p>)}
        {ad.status === "ready" && (
          <div className="mt-auto space-y-2 pt-4">
            <input className="input py-1.5 text-xs" placeholder="Note for brand memory (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="grid grid-cols-2 gap-1.5">
              <button className="btn-ghost border-mint/40 text-mint hover:bg-mint-soft" disabled={!!busy} onClick={() => review(true)}><ThumbsUp className="h-4 w-4" /> Approve</button>
              <button className="btn-ghost border-rose/30 text-rose hover:bg-rose-soft" disabled={!!busy} onClick={() => review(false)}><ThumbsDown className="h-4 w-4" /> Reject</button>
              <button className="btn-ghost" onClick={() => setEdit(!edit)}><Wand2 className="h-4 w-4" /> Edit scene</button>
              <button className="btn-ghost" disabled={!!busy} onClick={more}>{busy === "more" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {perWinner} more like this</button>
            </div>
          </div>
        )}
        {ad.status === "ready" && <Comments ad={ad} mine={mine} comments={comments} reload={reload} onUse={(c) => { setSceneKey(c.scene_key || ad.scene_keys[0]); setInstr(c.text); setEdit(true); }} />}
        {ad.status === "ready" && ad.approved !== null && <Feedback adId={ad.id} fb={fb} reload={reload} />}
        {edit && (
          <div className="mt-3 space-y-2 rounded-2xl bg-canvas p-3">
            <div className="flex items-center justify-between"><div className="label">Pick a scene</div><button onClick={() => setEdit(false)}><X className="h-4 w-4 text-muted" /></button></div>
            <div className="flex gap-2 overflow-x-auto">
              {mine.map((sc) => (
                <button key={sc.key} onClick={() => setSceneKey(sc.key)} className={`shrink-0 rounded-lg p-0.5 ring-2 transition ${sceneKey === sc.key ? "ring-brand" : "ring-transparent"}`}>
                  {sc.keyframe_url ? <img src={sc.keyframe_url} alt={sc.key} className={`rounded-md object-cover ${vertical ? "h-20 w-11" : "h-12 w-20"}`} /> : <div className="h-16 w-10 rounded-md bg-line" />}
                  <div className="mt-0.5 text-[10px] text-muted">{sc.role} {sc.duration}s</div>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted">{scenes.find((x) => x.key === sceneKey)?.visual}</p>
            <input className="input py-1.5 text-xs" placeholder="e.g. make it sunset, show the croissant up close" value={instr} onChange={(e) => setInstr(e.target.value)} />
            <p className="text-[11px] text-muted">Regenerates only this scene, then re-renders the ads that use it. Everything else is kept.</p>
            <button className="btn w-full" disabled={!instr || !!busy} onClick={changeScene}>{busy === "scene" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Regenerate this scene</button>
          </div>
        )}
      </div>
    </div>
  );
}

function Loop({ planId, p, ads, results, onNext }: { planId: string; p: Plan; ads: Ad[]; results: unknown[]; onNext: (id: string) => void }) {
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [pbName, setPbName] = useState("");
  const approvedHooks = [...new Set(ads.filter((a) => a.approved).map((a) => a.hook_id))];

  async function mock() {
    const text = await fetch(`/api/plan/${planId}/manifest`).then((r) => r.text());
    const lines = text.split("\n");
    setCsv([lines[0], ...lines.slice(1).map((l) => {
      const imp = 8000 + Math.round(Math.random() * 12000);
      const installs = Math.round(imp * (0.002 + Math.random() * 0.008));
      const spend = (imp / 1000) * (6 + Math.random() * 4);
      return l.replace(/,"","",""$/, `,"${imp}","${installs}","${spend.toFixed(2)}"`);
    })].join("\n"));
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
      <div className="card">
        <div className="flex items-center gap-2"><BookMarked className="h-4 w-4 text-brand" /><h3 className="font-display font-bold">Save as playbook</h3></div>
        <p className="mt-1 text-sm text-muted">Keep the approved hooks as a starting point for this client’s next brief.</p>
        <div className="mt-3 flex flex-wrap gap-1">{approvedHooks.length ? approvedHooks.map((h) => <span key={h} className="pill bg-mint-soft text-mint">{h.toUpperCase()} · {tmplName(p.hooks.find((x) => x.id === h)?.template ?? "")}</span>) : <span className="text-xs text-muted">Approve ads to add their hooks.</span>}</div>
        <div className="mt-3 flex gap-2">
          <input className="input" placeholder="Playbook name, e.g. Cosy merge Q1" value={pbName} onChange={(e) => setPbName(e.target.value)} />
          <button className="btn" disabled={!pbName || !approvedHooks.length} onClick={async () => { await post(`/api/client/playbook`, { plan_id: planId, name: pbName, hook_ids: approvedHooks }); setMsg(`Saved playbook “${pbName}”.`); setPbName(""); }}>Save</button>
        </div>
      </div>
      <div className="card">
        <div className="flex items-center justify-between"><div className="flex items-center gap-2"><LineChart className="h-4 w-4 text-coral" /><h3 className="font-display font-bold">Results → next round</h3></div><span className="pill bg-amber-soft text-amber">mock feedback</span></div>
        <p className="mt-1 text-sm text-muted">Paste the manifest back with impressions, installs and spend. The next plan doubles down on what won.</p>
        <textarea className="input mt-3 h-20 font-mono text-[11px]" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder="ad_id,file,format,…,impressions,installs,spend" />
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={mock}><Sparkles className="h-4 w-4" /> Fill with mock results</button>
          <button className="btn-ghost" disabled={!csv || !!busy} onClick={async () => { setBusy("up"); const d = await post(`/api/plan/${planId}/results`, { csv }); setMsg(d.error ?? `Stored ${d.rows} result rows.`); setBusy(""); }}><Upload className="h-4 w-4" /> Upload results</button>
          <button className="btn-brand" disabled={!!busy || (!results.length && !msg.startsWith("Stored"))} onClick={async () => { setBusy("next"); const d = await post(`/api/plan/${planId}/next`); setBusy(""); if (d.error) setMsg(d.error); else onNext(d.id); }}>Plan next round <ChevronRight className="h-4 w-4" /></button>
        </div>
        {msg && <p className="mt-2 text-xs text-muted">{msg}</p>}
      </div>
      {busy === "next" && <AgentSteps title="Planning round 2" sub="Reading results and doubling down on the winners." />}
    </div>
  );
}

function Handoff({ s, p, planId }: { s: State; p: Plan; planId: string }) {
  const ok = s.ads.filter((a) => a.approved);
  const no = s.ads.length - ok.length;
  return (
    <section className="overflow-hidden rounded-3xl bg-ink text-white">
      <div className="relative p-6">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-mint/30 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#7fe0c4]"><CheckCircle2 className="h-4 w-4" /> Review complete</div>
            <h2 className="mt-1 font-display text-2xl font-bold">{ok.length} ads ready to launch{no ? `, ${no} rejected` : ""}</h2>
            <p className="mt-1 max-w-xl text-sm text-white/70">Your approvals and notes are saved to {s.plan.clients.name}&apos;s brand memory, so the next plan for this client starts from them.</p>
          </div>
          <a className="btn-brand" href={`/api/plan/${planId}/manifest`}><Download className="h-4 w-4" /> Download manifest (CSV)</a>
        </div>
        <ol className="relative mt-6 grid gap-3 md:grid-cols-3">
          <li className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
            <div className="text-[11px] font-semibold text-white/50">NEXT 1</div>
            <div className="font-semibold">Hand off to the media buyer</div>
            <p className="mt-1 text-xs text-white/60">Download the approved files below. The manifest lists each ad&apos;s hook, template, angle and hypothesis, so every ad goes live as a labelled test.</p>
          </li>
          <li className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
            <div className="text-[11px] font-semibold text-white/50">NEXT 2</div>
            <div className="font-semibold">Save the winners as a playbook</div>
            <p className="mt-1 text-xs text-white/60">Keeps the approved hook types for this client&apos;s next brief (below).</p>
          </li>
          <li className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
            <div className="text-[11px] font-semibold text-white/50">NEXT 3 · after 3 to 7 days</div>
            <div className="font-semibold">Bring results back</div>
            <p className="mt-1 text-xs text-white/60">Paste the manifest back with impressions, installs and spend. The agent plans round 2 around what won.</p>
          </li>
        </ol>
        <div className="relative mt-5 flex flex-wrap gap-2">
          {ok.map((a) => {
            const h = p.hooks.find((x) => x.id === a.hook_id);
            return a.render_url ? <a key={a.id} href={a.render_url} target="_blank" rel="noreferrer" download className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs hover:bg-white/20"><Download className="h-3.5 w-3.5" />{a.hook_id.toUpperCase()} · {fmtLabel(a.format)} · {tmplName(h?.template ?? "")}</a> : null;
          })}
        </div>
      </div>
    </section>
  );
}

const ASPECTS = ["Hook", "Visuals", "Voiceover", "Captions", "Pacing", "End card", "Audience fit"];
const VERDICTS: [Verdict, string, string][] = [["worked", "Worked", "bg-mint text-white"], ["mixed", "Mixed", "bg-amber text-white"], ["didnt", "Didn't work", "bg-rose text-white"]];

// After launch: the strategist says what worked and why. The agent checks it against our data and asks when it disagrees.
function Feedback({ adId, fb, reload }: { adId: string; fb?: FeedbackItem; reload: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [aspects, setAspects] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [answers, setAnswers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function send(body: unknown) {
    setBusy(true); setErr("");
    const d = await post(`/api/ad/${adId}/feedback`, body);
    setBusy(false);
    if (d.error) setErr(d.error); else { setOpen(false); setAnswers([]); await reload(); }
  }
  if (fb && !open) {
    const tone = fb.status === "needs_clarity" ? "border-amber/40 bg-amber-soft" : "border-mint/40 bg-mint-soft";
    return (
      <div className={`mt-3 rounded-xl border p-3 text-xs ${tone}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-semibold">{fb.status === "needs_clarity" ? <HelpCircle className="h-3.5 w-3.5 text-amber" /> : <CheckCircle2 className="h-3.5 w-3.5 text-mint" />}{fb.status === "needs_clarity" ? "This doesn't match our data" : "Learned"}</span>
          <button className="text-muted underline" onClick={() => setOpen(true)}>New feedback</button>
        </div>
        <p className="mt-1 text-ink/70">You said it {fb.verdict === "didnt" ? "didn't work" : fb.verdict === "worked" ? "worked" : "was mixed"}{fb.comment ? `: “${fb.comment}”` : "."}</p>
        {fb.status === "needs_clarity" ? (
          <div className="mt-2 space-y-2">
            {fb.conflicts.map((c, i) => <p key={i} className="rounded-lg bg-white/70 p-2"><b>{c.claim}</b> {c.evidence}</p>)}
            {fb.questions.map((q, i) => (
              <label key={i} className="block"><span className="font-medium">{q}</span>
                <input className="input mt-1 py-1.5 text-xs" value={answers[i] ?? ""} onChange={(e) => { const a = [...answers]; a[i] = e.target.value; setAnswers(a); }} />
              </label>
            ))}
            <p className="text-[11px] text-muted">Once answered, this verdict counts toward free ads (4 confirmed verdicts = 1 ad).</p>
            <button className="btn w-full" disabled={busy || !answers.some(Boolean)} onClick={() => send({ feedback_id: fb.id, answers })}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Send answers</button>
          </div>
        ) : (
          <>
            <p className="mt-2 rounded-lg bg-white/70 p-2"><b>The planner will use:</b> {fb.learning} <span className="text-muted">(applies to {fb.scope})</span></p>
            <p className="mt-1.5 font-semibold text-mint">Confirmed: counts toward a free ad (every 4 confirmed verdicts earn 1)</p>
          </>
        )}
        {err && <p className="mt-1 text-rose">{err}</p>}
      </div>
    );
  }
  if (!open) return <button className="btn-ghost mt-2 w-full text-xs" onClick={() => setOpen(true)}><MessageSquareText className="h-4 w-4" /> After launch: what worked?</button>;
  return (
    <div className="mt-3 space-y-2 rounded-2xl bg-canvas p-3 text-xs">
      <div className="flex items-center justify-between"><div className="label">How did this ad do?</div><button onClick={() => setOpen(false)}><X className="h-4 w-4 text-muted" /></button></div>
      <div className="grid grid-cols-3 gap-1">{VERDICTS.map(([v, l, on]) => <button key={v} onClick={() => setVerdict(v)} className={`rounded-lg px-2 py-1.5 font-semibold ring-1 ring-line ${verdict === v ? on : "bg-white"}`}>{l}</button>)}</div>
      <div className="flex flex-wrap gap-1">{ASPECTS.map((a) => <button key={a} onClick={() => setAspects(aspects.includes(a) ? aspects.filter((x) => x !== a) : [...aspects, a])} className={`pill ${aspects.includes(a) ? "bg-ink text-white" : "bg-white"}`}>{a}</button>)}</div>
      <textarea className="input h-16 text-xs" placeholder="What worked or didn't, and why? e.g. hook too slow, client loved the croissant close-up" value={comment} onChange={(e) => setComment(e.target.value)} />
      <p className="text-[11px] text-muted">We check this against the ad&apos;s results, this client&apos;s playbooks and market data. If it disagrees, we&apos;ll ask a quick question before the planner learns from it. Every 4 confirmed verdicts earn a free ad.</p>
      <button className="btn w-full" disabled={!verdict || busy} onClick={() => send({ verdict, aspects, comment })}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquareText className="h-4 w-4" />} Save feedback</button>
      {err && <p className="text-rose">{err}</p>}
    </div>
  );
}

// Review comments from the strategist or the client. Any comment becomes a scene-edit instruction in one click.
function Comments({ ad, mine, comments, reload, onUse }: { ad: Ad; mine: Scene[]; comments: Comment[]; reload: () => Promise<unknown>; onUse: (c: Comment) => void }) {
  const [text, setText] = useState("");
  const [author, setAuthor] = useState<"strategist" | "client">("client");
  const [scene, setScene] = useState("");
  const [busy, setBusy] = useState(false);
  const label = (k?: string) => { const sc = mine.find((m) => m.key === k); return sc ? `${sc.role} ${sc.idx + 1}` : ""; };
  async function send() {
    if (!text.trim()) return;
    setBusy(true); await post(`/api/ad/${ad.id}/comment`, { author, text, scene_key: scene }); setText(""); setBusy(false); reload();
  }
  return (
    <div className="mt-3 rounded-2xl border border-line p-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold"><MessageSquareText className="h-3.5 w-3.5 text-brand" /> Review comments {comments.length > 0 && <span className="pill">{comments.length}</span>}</div>
      {comments.length > 0 && (
        <ul className="mt-2 space-y-2">
          {comments.map((c, i) => (
            <li key={i} className="rounded-xl bg-canvas p-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${c.author === "client" ? "bg-coral/15 text-coral" : "bg-brand-soft text-brand"}`}>{c.author}</span>
                {c.scene_key && <span className="text-[10px] text-muted">on {label(c.scene_key)}</span>}
                <button className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-brand" onClick={() => onUse(c)} title="Open the scene editor with this comment as the instruction"><Wand2 className="h-3 w-3" /> Make it a scene edit</button>
              </div>
              <p className="mt-1">{c.text}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex gap-1.5">
        <select className="input w-auto py-1 text-[11px]" value={author} onChange={(e) => setAuthor(e.target.value as "strategist" | "client")} aria-label="Comment as">
          <option value="client">Client</option><option value="strategist">Strategist</option>
        </select>
        <select className="input w-auto py-1 text-[11px]" value={scene} onChange={(e) => setScene(e.target.value)} aria-label="Scene">
          <option value="">Whole ad</option>
          {mine.map((m) => <option key={m.key} value={m.key}>{m.role} {m.idx + 1}</option>)}
        </select>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <input className="input py-1.5 text-xs" placeholder="e.g. make the croissant golden, not pale" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
        <button className="btn-ghost px-2.5 py-1 text-xs" disabled={busy || !text.trim()} onClick={send}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Post"}</button>
      </div>
    </div>
  );
}
