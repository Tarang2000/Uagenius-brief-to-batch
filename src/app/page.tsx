"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Paperclip, Loader2, FileText, Pencil, X, SlidersHorizontal } from "lucide-react";
import { useClient } from "@/components/useClient";
import { DEFAULT_CONFIG, FMT, FmtKey, LIMITS, normConfig, quickEstimate, BatchConfig, QUALITY, Quality } from "@/lib/config";
import BatchCard from "@/components/BatchCard";
import AgentSteps from "@/components/AgentSteps";

const DEMO_BRIEF = `Game: Bubble Bakery, a casual merge puzzle. Players merge pastries to restore a seaside bakery.
Goal: find new winning hooks for our Q1 US/UK install campaign. Our current creatives are fatiguing (CTR down ~30% in 3 weeks).
Audience: women and men 25-45 who play casual puzzle games.
Channels: Meta Reels and YouTube Shorts (15s vertical) plus YouTube in-stream (30s horizontal).
Tone: cosy, bright, a little playful. CTA: Play free.`;


export default function Home() {
  const router = useRouter();
  const { client, plans, cover, err, setErr, save } = useClient();
  const [brief, setBrief] = useState(DEMO_BRIEF);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(true);
  const [files, setFiles] = useState<{ kind: "image" | "doc"; name: string; url: string; text?: string; chars?: number }[]>([]);
  const [uploading, setUploading] = useState(0);
  const [cfg, setCfg] = useState<BatchConfig>(DEFAULT_CONFIG);
  const est = quickEstimate(cfg);
  const setC = (patch: Partial<BatchConfig>) => setCfg((c) => normConfig({ ...c, ...patch }));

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
  async function saveClient(patch: Record<string, unknown>) { await save(patch); }
  const words = brief.trim().split(/\s+/).length;

  return (
    <div className="space-y-6">
      {busy && <AgentSteps sub={demo ? "Demo: replaying a real run. Nothing is spent." : undefined} />}

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">New test batch</h1>
          <p className="mt-1 text-sm text-muted">Paste a brief, approve the plan, review only what the agent flags.</p>
        </div>
        <div className="flex gap-2 text-xs"><span className="pill">~12 min</span><span className="pill">~$0.80 an ad</span><span className="pill">15s 9:16 + 30s 16:9</span></div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <section className="card space-y-4">
          <div
            className="rounded-2xl border border-line bg-white focus-within:border-brand"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); attach(e.dataTransfer.files); }}
          >
            <textarea aria-label="Client brief" className="h-52 w-full resize-none rounded-t-2xl bg-transparent px-4 py-3 font-mono text-[13px] leading-relaxed outline-none" value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Paste the client brief or a store link, or drop files here" />
            {files.length > 0 && (
              <div className="flex flex-wrap gap-2 px-3 pb-2">
                {files.map((f, i) => (
                  <span key={f.url} className="flex items-center gap-2 rounded-xl border border-line bg-canvas py-1 pl-1 pr-2 text-xs">
                    {f.kind === "image" ? <img src={f.url} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-soft text-brand"><FileText className="h-4 w-4" /></span>}
                    <span className="max-w-40 truncate font-medium">{f.name}</span>
                    <button onClick={() => setFiles((fs) => fs.filter((_, k) => k !== i))} className="text-muted hover:text-rose" aria-label={`Remove ${f.name}`}><X className="h-3.5 w-3.5" /></button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1 border-t border-line px-2 py-1.5">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-canvas hover:text-brand">
                <Paperclip className="h-4 w-4" /> Attach image or document
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.txt,.md,.csv" multiple className="hidden" onChange={(e) => { attach(e.target.files); e.target.value = ""; }} />
              </label>
              {uploading > 0 && <span className="flex items-center gap-1.5 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading…</span>}
              <span className="ml-auto pr-2 text-[11px] text-muted">{words} words</span>
            </div>
          </div>

          {/* Variant loop: closed by default; the summary line is all most people need */}
          <details className="group rounded-2xl border border-line">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <SlidersHorizontal className="h-4 w-4 text-brand" />
              <b>{est.ads} ads</b>
              <span className="text-muted">{est.hooks} hooks × {cfg.formats.length} format{cfg.formats.length > 1 ? "s" : ""} · {QUALITY[cfg.quality].label} · ~${est.cost.toFixed(2)} · ~{est.minutes} min</span>
              <span className="ml-auto text-xs font-semibold text-brand group-open:hidden">Change</span>
            </summary>
            <div className="space-y-3 border-t border-line p-4">
              <div className="grid gap-2 sm:grid-cols-3">
                <Stepper label="Hook ideas" v={cfg.ideas} lim={LIMITS.ideas} on={(ideas) => setC({ ideas })} />
                <Stepper label="Variants each" v={cfg.variants} lim={LIMITS.variants} on={(variants) => setC({ variants })} />
                <Stepper label="Concepts" v={cfg.concepts} lim={[1, Math.min(3, cfg.ideas)]} on={(concepts) => setC({ concepts })} />
                <Stepper label="Test rounds" v={cfg.rounds} lim={LIMITS.rounds} on={(rounds) => setC({ rounds })} />
                <Stepper label="New per winner" v={cfg.perWinner} lim={LIMITS.perWinner} on={(perWinner) => setC({ perWinner })} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(Object.keys(FMT) as FmtKey[]).map((f) => {
                  const on = cfg.formats.includes(f);
                  return <button key={f} onClick={() => setC({ formats: on ? cfg.formats.filter((x) => x !== f) : [...cfg.formats, f] })} className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-brand bg-brand-soft text-brand" : "border-line text-muted"}`}>{on ? "✓ " : ""}{FMT[f].label}</button>;
                })}
                <div className="ml-auto flex rounded-full border border-line p-0.5">
                  {(Object.keys(QUALITY) as Quality[]).map((q) => (
                    <button key={q} title={QUALITY[q].hint} onClick={() => setC({ quality: q })} className={`rounded-full px-3 py-1 text-xs font-medium ${cfg.quality === q ? "bg-ink text-white" : "text-muted"}`}>{QUALITY[q].label}</button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted">{QUALITY[cfg.quality].hint} After results, the next round keeps these settings.</p>
            </div>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => setDemo(!demo)} className="flex items-center gap-2 text-sm" aria-pressed={!demo}>
              <span className={`relative h-6 w-11 rounded-full transition ${demo ? "bg-amber" : "bg-mint"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${demo ? "left-0.5" : "left-[22px]"}`} /></span>
              <span><b>{demo ? "Demo" : "Live"}</b> <span className="text-xs text-muted">{demo ? "replays a real batch, free" : "real models, ~$0.07 to plan"}</span></span>
            </button>
            <button className="btn-brand" disabled={busy || !client || uploading > 0} onClick={plan}>Plan the batch <ArrowRight className="h-4 w-4" /></button>
          </div>
          {err && <p className="rounded-xl bg-rose-soft p-3 text-sm text-rose">{err}</p>}
        </section>

        <aside className="card self-start overflow-hidden p-0">
          <div className="relative h-28 bg-gradient-to-br from-[#ffd9c9] via-[#fff4e0] to-[#c9f1e4]">
            {cover && <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            <div className="absolute bottom-2.5 left-4 text-white"><div className="font-display text-lg font-bold drop-shadow">{client?.brand.game ?? " "}</div><div className="text-xs text-white/85">{client?.name}</div></div>
          </div>
          {client && (
            <div className="space-y-3 p-4 text-sm">
              <p className="text-xs text-muted">Brand memory: {client.memory.approved.length} approved, {client.memory.rejected.length} rejected, {client.memory.playbooks.length} playbook{client.memory.playbooks.length === 1 ? "" : "s"}. Every plan reads it.</p>
              <label className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" className="accent-brand" checked={client.share_learnings} onChange={(e) => saveClient({ share_learnings: e.target.checked })} />
                Share anonymised results
              </label>
              <Link href="/brand" className="btn-ghost w-full justify-center text-xs"><Pencil className="h-3.5 w-3.5" /> Brand kit</Link>
            </div>
          )}
        </aside>
      </div>

      {plans.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-end justify-between"><h2 className="font-display text-lg font-bold">Recent batches</h2><Link href="/batches" className="text-sm font-semibold text-brand">See all</Link></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{plans.slice(0, 3).map((p) => <BatchCard key={p.id} p={p} />)}</div>
        </section>
      )}
    </div>
  );
}

function Stepper({ label, v, lim, on }: { label: string; v: number; lim: readonly [number, number]; on: (n: number) => void }) {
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
    </div>
  );
}
