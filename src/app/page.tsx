"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Paperclip, ImagePlus, Loader2, FileText, Wand2, Clapperboard, CheckCircle2, LineChart, Palette, TrendingUp, BookMarked, ShieldCheck, Pencil, X, Clock, Coins, Film, Sparkles } from "lucide-react";
import { HOOK_TEMPLATES } from "@/lib/templates";
import { HOOK_TRENDS, INTEL_SOURCE } from "@/lib/intel";
import { useClient } from "@/components/useClient";
import { DEFAULT_CONFIG, FMT, FmtKey, LIMITS, normConfig, quickEstimate, BatchConfig, QUALITY, Quality } from "@/lib/config";
import BatchCard from "@/components/BatchCard";
import AgentSteps from "@/components/AgentSteps";

const DEMO_BRIEF = `Game: Bubble Bakery, a casual merge puzzle. Players merge pastries to restore a seaside bakery.
Goal: find new winning hooks for our Q1 US/UK install campaign. Our current creatives are fatiguing (CTR down ~30% in 3 weeks).
Audience: women and men 25-45 who play casual puzzle games.
Channels: Meta Reels and YouTube Shorts (15s vertical) plus YouTube in-stream (30s horizontal).
Tone: cosy, bright, a little playful. CTA: Play free.`;

const FLOW = [
  { icon: FileText, t: "Brief", d: "Paste it as the client sent it" },
  { icon: Wand2, t: "Plan", d: "3 concepts, 5 hooks, costed" },
  { icon: Clapperboard, t: "Render", d: "10 ads, 2 formats" },
  { icon: CheckCircle2, t: "Review", d: "Only what's flagged" },
  { icon: LineChart, t: "Learn", d: "Results shape round 2" },
];

export default function Home() {
  const router = useRouter();
  const { client, plans, cover, err, setErr, save } = useClient();
  const [brief, setBrief] = useState(DEMO_BRIEF);
  const [busy, setBusy] = useState(false);
  const [brandText, setBrandText] = useState("");
  const [editBrand, setEditBrand] = useState(false);
  const [demo, setDemo] = useState(true);
  const [files, setFiles] = useState<{ kind: "image" | "doc"; name: string; url: string; text?: string; chars?: number }[]>([]);
  const [uploading, setUploading] = useState(0);
  const [cfg, setCfg] = useState<BatchConfig>(DEFAULT_CONFIG);
  const est = quickEstimate(cfg);
  const setC = (patch: Partial<BatchConfig>) => setCfg((c) => normConfig({ ...c, ...patch }));

  useEffect(() => { if (client) setBrandText(JSON.stringify(client.brand, null, 2)); }, [client]);
  useEffect(() => {
    const add = new URLSearchParams(window.location.search).get("add");
    if (add) setBrief((b) => `${b}\n${add}`);
  }, []);
  useEffect(() => {
    if (client && !client.brand.game.startsWith("Bubble")) setBrief(`Game: ${client.brand.game}, ${client.brand.genre.toLowerCase()}.\nGoal: find new winning hooks for our next install campaign.\nAudience: \nChannels: Meta Reels and YouTube Shorts (15s vertical) plus YouTube in-stream (30s horizontal).\nTone: ${client.brand.tone}. CTA: ${client.brand.cta}.`);
    else if (client) setBrief((b) => (b.startsWith("Game: Bubble") ? b : DEMO_BRIEF));
  }, [client?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Images and documents attached to the brief: uploaded at once, documents read to text on the server.
  async function attach(list: FileList | null) {
    if (!list) return;
    setErr("");
    for (const f of Array.from(list).slice(0, 6 - files.length)) {
      if (f.size > 3_000_000) { setErr(`${f.name} is over 3 MB`); continue; }
      setUploading((n) => n + 1);
      const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
      const d = await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, data }) }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
      setUploading((n) => n - 1);
      if (d.error) setErr(`${f.name}: ${d.error}`);
      else setFiles((fs) => [...fs, { kind: d.kind, name: d.name, url: d.url, text: d.text, chars: d.chars }]);
    }
  }

  async function plan() {
    setBusy(true); setErr("");
    const d = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_id: client?.id, brief, demo, files, config: cfg }) }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
    if (d.error) { setErr(d.error); setBusy(false); return; }
    router.push(`/plan/${d.id}`);
  }
  async function saveClient(patch: Record<string, unknown>) { if (await save(patch)) setEditBrand(false); }
  const words = brief.trim().split(/\s+/).length;

  return (
    <div className="space-y-8">
      {busy && <AgentSteps sub={demo ? "Demo mode: replaying a real run. No models are called and nothing is spent." : undefined} />}

      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-ink px-8 py-9 text-white">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-brand/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-40 h-72 w-72 rounded-full bg-coral/30 blur-3xl" />
        <div className="relative grid gap-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/80"><Sparkles className="h-3.5 w-3.5" /> Brief-to-batch agent</div>
            <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.1] tracking-tight lg:text-5xl">Brief in.<br /><span className="bg-gradient-to-r from-[#b9a6ff] to-[#ffb199] bg-clip-text text-transparent">Test batch out.</span></h1>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-white/70">Turn a client brief into 10 on-brand video ads built to test, by default 5 hooks in 2 formats, and you set the variant loop. You approve the plan once, then review only what the agent flags.</p>
            <div className="mt-6 flex flex-wrap gap-5 text-sm text-white/80">
              <span className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-[#b9a6ff]" /> ~12 min per batch</span>
              <span className="flex items-center gap-1.5"><Coins className="h-4 w-4 text-[#ffb199]" /> ~$0.80 per ad</span>
              <span className="flex items-center gap-1.5"><Film className="h-4 w-4 text-[#7fe0c4]" /> 15s 9:16 + 30s 16:9</span>
            </div>
          </div>
          <ol className="grid grid-cols-5 gap-2">
            {FLOW.map(({ icon: Icon, t, d }, i) => (
              <li key={t} className="rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
                <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-brand to-coral"><Icon className="h-4 w-4" /></div>
                <div className="mt-3 text-[10px] font-semibold text-white/50">STEP {i + 1}</div>
                <div className="text-sm font-semibold">{t}</div>
                <div className="mt-0.5 text-[11px] leading-snug text-white/55">{d}</div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Brief composer */}
        <section className="card p-0">
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <div>
              <h2 className="font-display text-lg font-bold">New test batch</h2>
              <p className="text-sm text-muted">for {client?.name ?? "…"} · {client?.brand.game ?? ""}</p>
            </div>
            <span className="pill">{words} words</span>
          </div>
          <div className="p-6">
            <label className="label">Client brief</label>
            <div
              className="mt-2 rounded-2xl border border-line bg-white focus-within:border-brand"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); attach(e.dataTransfer.files); }}
            >
              <textarea className="h-56 w-full resize-none rounded-t-2xl bg-transparent px-4 py-3 font-mono text-[13px] leading-relaxed outline-none" value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Paste the client brief, a store link, or drop files here" />
              {files.length > 0 && (
                <div className="flex flex-wrap gap-2 px-3 pb-2">
                  {files.map((f, i) => (
                    <span key={f.url} className="flex items-center gap-2 rounded-xl border border-line bg-canvas py-1 pl-1 pr-2 text-xs">
                      {f.kind === "image" ? <img src={f.url} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-soft text-brand"><FileText className="h-4 w-4" /></span>}
                      <span className="max-w-40 truncate font-medium">{f.name}</span>
                      {f.kind === "doc" && <span className="text-muted">{Math.round((f.chars ?? 0) / 100) / 10}k chars read</span>}
                      <button onClick={() => setFiles((fs) => fs.filter((_, k) => k !== i))} className="text-muted hover:text-rose" aria-label={`Remove ${f.name}`}><X className="h-3.5 w-3.5" /></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-1 border-t border-line px-2 py-1.5">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-canvas hover:text-brand" title="Gameplay screenshots, product shots, store art or reference frames">
                  <ImagePlus className="h-4 w-4" /> Image
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple className="hidden" onChange={(e) => { attach(e.target.files); e.target.value = ""; }} />
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-canvas hover:text-brand" title="Client brief, brand guidelines or past results as PDF, Word, TXT, MD or CSV">
                  <Paperclip className="h-4 w-4" /> Document
                  <input type="file" accept=".pdf,.docx,.txt,.md,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv" multiple className="hidden" onChange={(e) => { attach(e.target.files); e.target.value = ""; }} />
                </label>
                {uploading > 0 && <span className="flex items-center gap-1.5 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading {uploading} file{uploading > 1 ? "s" : ""}…</span>}
                <span className="ml-auto pr-2 text-[11px] text-muted">Drop files here · up to 6 · 3 MB each</span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {["Add: target CPI under $2", "Add: avoid showing ads in the game", "Add: holiday theme"].map((c) => (
                <button key={c} className="rounded-full border border-dashed border-line px-3 py-1 text-xs text-muted hover:border-brand hover:text-brand" onClick={() => setBrief((b) => `${b}\n${c.replace("Add: ", "")}.`)}>+ {c.replace("Add: ", "")}</button>
              ))}
            </div>
            {/* Variant generation loop: what gets made from this brief and how it iterates */}
            <div className="mt-6 rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between">
                <div className="label">Variant loop</div>
                <button className="text-xs text-muted hover:text-brand" onClick={() => setCfg(DEFAULT_CONFIG)}>Reset</button>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <Stepper label="Hook ideas" hint="different openings to test" v={cfg.ideas} lim={LIMITS.ideas} on={(ideas) => setC({ ideas })} />
                <Stepper label="Variants per hook" hint="same idea, new line or image" v={cfg.variants} lim={LIMITS.variants} on={(variants) => setC({ variants })} />
                <Stepper label="Concepts (bodies)" hint="shared middles hooks lead into" v={cfg.concepts} lim={[1, Math.min(3, cfg.ideas)]} on={(concepts) => setC({ concepts })} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs font-semibold text-muted">Formats</span>
                {(Object.keys(FMT) as FmtKey[]).map((f) => {
                  const on = cfg.formats.includes(f);
                  return (
                    <button key={f} title={FMT[f].where} onClick={() => setC({ formats: on ? cfg.formats.filter((x) => x !== f) : [...cfg.formats, f] })} className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:border-brand"}`}>
                      {on ? "✓ " : ""}{FMT[f].label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs font-semibold text-muted">Quality</span>
                <div className="flex rounded-full border border-line p-0.5">
                  {(Object.keys(QUALITY) as Quality[]).map((q) => (
                    <button key={q} title={QUALITY[q].hint} onClick={() => setC({ quality: q })} className={`rounded-full px-3 py-1 text-xs font-medium ${cfg.quality === q ? "bg-ink text-white" : "text-muted hover:text-brand"}`}>{QUALITY[q].label}</button>
                  ))}
                </div>
                <span className="text-[11px] text-muted">{QUALITY[cfg.quality].hint}</span>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Stepper label="Test rounds" hint="next round plans from results" v={cfg.rounds} lim={LIMITS.rounds} on={(rounds) => setC({ rounds })} />
                <Stepper label="New variants per winner" hint={`"More like this" on a winning ad`} v={cfg.perWinner} lim={LIMITS.perWinner} on={(perWinner) => setC({ perWinner })} />
              </div>
              <p className="mt-3 text-xs text-muted">{cfg.ideas} ideas × {cfg.variants} variant{cfg.variants > 1 ? "s" : ""} = <b className="text-ink">{est.hooks} hooks</b> × {cfg.formats.length} format{cfg.formats.length > 1 ? "s" : ""} = <b className="text-ink">{est.ads} ads</b> per round. After results, round 2 keeps these settings, doubles down on winners and drops losers.</p>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-canvas p-4">
              <div className="flex gap-6 text-sm">
                <div><div className="label">Output</div><div className="font-semibold">{est.ads} ads</div></div>
                <div><div className="label">Est. cost</div><div className="font-semibold">~${est.cost.toFixed(2)}</div></div>
                <div><div className="label">Per ad</div><div className="font-semibold">~${est.perAd.toFixed(2)}</div></div>
                <div><div className="label">Est. time</div><div className="font-semibold">~{est.minutes} min</div></div>
              </div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setDemo(!demo)} className="flex items-center gap-2 text-sm" title="Demo mode replays the assets of a real batch so you can test the whole journey for free">
                  <span className={`relative h-6 w-11 rounded-full transition ${demo ? "bg-amber" : "bg-mint"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${demo ? "left-0.5" : "left-[22px]"}`} /></span>
                  <span className="font-semibold">{demo ? "Demo" : "Live"}</span>
                </button>
                <button className="btn-brand" disabled={busy || !client || uploading > 0} onClick={plan}>Plan the batch <ArrowRight className="h-4 w-4" /></button>
              </div>
            </div>
            {err && <p className="mt-3 rounded-xl bg-rose-soft p-3 text-sm text-rose">{err}</p>}
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted"><ShieldCheck className="h-3.5 w-3.5" /> {demo ? "Demo mode replays a real batch end to end in about 2 minutes. No models are called and nothing is spent. Switch to Live for real generation." : "Live mode: real models via OpenRouter. Planning costs about $0.07; nothing renders until you approve the plan and budget."}</p>
          </div>
        </section>

        {/* Client */}
        <aside className="space-y-6">
          <section id="brand" className="card overflow-hidden p-0">
            <div className="relative h-36 bg-gradient-to-br from-[#ffd9c9] via-[#fff4e0] to-[#c9f1e4]">
              {cover && <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                <div>
                  <div className="font-display text-xl font-bold drop-shadow">{client?.brand.game ?? " "}</div>
                  <div className="text-xs text-white/85">{client?.brand.genre}</div>
                </div>
                <div className="flex -space-x-1.5">{client && Object.values(client.brand.palette).map((c) => <span key={c} className="h-6 w-6 rounded-full border-2 border-white shadow" style={{ background: c }} />)}</div>
              </div>
            </div>
            {client && (
              <div className="space-y-4 p-5">
                <div className="flex items-center justify-between">
                  <div><div className="font-semibold">{client.name}</div><div className="text-xs text-muted">Client of {client.agency}</div></div>
                  <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => setEditBrand(true)}><Pencil className="h-3.5 w-3.5" /> Edit kit</button>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-mint-soft p-3"><div className="font-semibold text-mint">Do</div><ul className="mt-1 space-y-0.5 text-ink/75">{client.brand.dos.map((d) => <li key={d}>• {d}</li>)}</ul></div>
                  <div className="rounded-xl bg-rose-soft p-3"><div className="font-semibold text-rose">Don’t</div><ul className="mt-1 space-y-0.5 text-ink/75">{client.brand.donts.map((d) => <li key={d}>• {d}</li>)}</ul></div>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-line p-3 text-xs">
                  <span className="text-muted">Tone</span><span className="font-medium">{client.brand.tone}</span>
                </div>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 text-xs">
                  <input type="checkbox" className="mt-0.5 accent-brand" checked={client.share_learnings} onChange={(e) => saveClient({ share_learnings: e.target.checked })} />
                  <span><span className="font-semibold">Share anonymised results</span><br /><span className="text-muted">Client consents to its results improving the agency’s cross-client playbooks.</span></span>
                </label>
              </div>
            )}
          </section>

          <section id="memory" className="card">
            <div className="flex items-center gap-2"><BookMarked className="h-4 w-4 text-brand" /><h3 className="font-display font-bold">Brand memory</h3></div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-mint-soft p-2"><div className="font-display text-xl font-bold text-mint">{client?.memory.approved.length ?? 0}</div><div className="text-[11px] text-muted">approved</div></div>
              <div className="rounded-xl bg-rose-soft p-2"><div className="font-display text-xl font-bold text-rose">{client?.memory.rejected.length ?? 0}</div><div className="text-[11px] text-muted">rejected</div></div>
              <div className="rounded-xl bg-brand-soft p-2"><div className="font-display text-xl font-bold text-brand">{client?.memory.playbooks.length ?? 0}</div><div className="text-[11px] text-muted">playbooks</div></div>
            </div>
            <p className="mt-3 text-xs text-muted">Every approve, reject and note is fed into the next plan for this client.</p>
          </section>
        </aside>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Batches */}
        <section id="batches" className="space-y-4">
          <div className="flex items-end justify-between">
            <div><h2 className="font-display text-xl font-bold">Recent batches</h2><p className="text-sm text-muted">Pick up where you left off.</p></div>
            <Link href="/batches" className="text-sm font-semibold text-brand">See all</Link>
          </div>
          {plans.length === 0 && <div className="card text-sm text-muted">No batches yet. Plan your first one above.</div>}
          <div className="grid gap-4 sm:grid-cols-2">
            {plans.slice(0, 4).map((p) => <BatchCard key={p.id} p={p} />)}
          </div>
        </section>

        {/* Intelligence */}
        <section id="intel" className="card self-start">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-coral" /><h3 className="font-display font-bold">What’s working now</h3></div>
            <Link href="/intelligence" className="text-xs font-semibold text-brand">Open</Link>
          </div>
          <p className="mt-1 text-xs text-muted">Share of top casual-merge creatives by hook type, last 30 days.</p>
          <div className="mt-4 space-y-3.5">
            {HOOK_TRENDS["casual merge"].map((t, i) => (
              <div key={t.template}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{HOOK_TEMPLATES.find((h) => h.id === t.template)?.name}</span>
                  <span className={`text-xs font-semibold ${t.change.startsWith("+") ? "text-mint" : t.change.startsWith("-") ? "text-rose" : "text-muted"}`}>{t.change}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full" style={{ width: `${t.share * 3}%`, background: ["#6d4aff", "#8b6dff", "#ff7a59", "#ff9e85", "#19b38a"][i] }} /></div>
                  <span className="w-8 text-right text-xs text-muted">{t.share}%</span>
                </div>
                <div className="mt-0.5 text-[11px] text-muted">{t.note}</div>
              </div>
            ))}
          </div>
          <p className="mt-4 rounded-xl bg-canvas p-3 text-[11px] leading-relaxed text-muted">{INTEL_SOURCE}. The planner reads this, competitor creatives, benchmarks and the winners library on every brief.</p>
        </section>
      </div>

      {editBrand && client && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-6 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between"><div className="flex items-center gap-2"><Palette className="h-4 w-4 text-brand" /><h3 className="font-display text-lg font-bold">Brand kit · {client.name}</h3></div><button onClick={() => setEditBrand(false)}><X className="h-5 w-5 text-muted" /></button></div>
            <p className="mt-1 text-sm text-muted">Add image URLs under &quot;references&quot; to steer keyframes toward real game art.</p>
            <textarea className="input mt-4 h-80 font-mono text-xs" value={brandText} onChange={(e) => setBrandText(e.target.value)} />
            <div className="mt-4 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setEditBrand(false)}>Cancel</button><button className="btn" onClick={() => { try { saveClient({ brand: JSON.parse(brandText) }); } catch { setErr("Brand kit is not valid JSON"); } }}>Save brand kit</button></div>
          </div>
        </div>
      )}
    </div>
  );
}


function Stepper({ label, hint, v, lim, on }: { label: string; hint: string; v: number; lim: readonly [number, number]; on: (n: number) => void }) {
  return (
    <div className="rounded-xl bg-canvas px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold">{label}</div>
        <div className="flex items-center gap-1">
          <button aria-label={`Fewer ${label}`} disabled={v <= lim[0]} onClick={() => on(v - 1)} className="grid h-6 w-6 place-items-center rounded-md border border-line bg-white text-sm disabled:opacity-40">−</button>
          <span className="w-6 text-center text-sm font-bold tabular-nums">{v}</span>
          <button aria-label={`More ${label}`} disabled={v >= lim[1]} onClick={() => on(v + 1)} className="grid h-6 w-6 place-items-center rounded-md border border-line bg-white text-sm disabled:opacity-40">+</button>
        </div>
      </div>
      <div className="mt-0.5 text-[11px] text-muted">{hint}</div>
    </div>
  );
}
