"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SAMPLE_TRENDS, HOOK_TEMPLATES } from "@/lib/templates";

const DEMO_BRIEF = `Game: Bubble Bakery, a casual merge puzzle. Players merge pastries to restore a seaside bakery.
Goal: find new winning hooks for our Q1 US/UK install campaign. Our current creatives are fatiguing (CTR down ~30% in 3 weeks).
Audience: women and men 25-45 who play casual puzzle games.
Channels: Meta Reels and YouTube Shorts (15s vertical) plus YouTube in-stream (30s horizontal).
Tone: cosy, bright, a little playful. CTA: Play free.`;

type Client = { id: string; name: string; agency: string; brand: Record<string, unknown> & { game: string; palette: Record<string, string>; dos: string[]; donts: string[]; cta: string; references?: string[] }; memory: { approved: unknown[]; rejected: unknown[]; playbooks: { name: string }[] }; share_learnings: boolean };
type PlanLite = { id: string; brief: string; status: string; est_cost: number; created_at: string; parent_id: string | null };

export default function Home() {
  const router = useRouter();
  const [client, setClient] = useState<Client | null>(null);
  const [plans, setPlans] = useState<PlanLite[]>([]);
  const [brief, setBrief] = useState(DEMO_BRIEF);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [brandText, setBrandText] = useState("");
  const [editBrand, setEditBrand] = useState(false);
  const [t0, setT0] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    fetch("/api/client").then((r) => r.json()).then((d) => {
      if (d.error) return setErr(d.error);
      setClient(d.client); setPlans(d.plans ?? []); setBrandText(JSON.stringify(d.client.brand, null, 2));
    });
  }, []);
  useEffect(() => { if (!busy) return; const i = setInterval(() => setTick((x) => x + 1), 1000); return () => clearInterval(i); }, [busy]);

  async function plan() {
    setBusy(true); setErr(""); setT0(Date.now());
    const r = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_id: client?.id, brief }) });
    const d = await r.json();
    if (d.error) { setErr(d.error); setBusy(false); return; }
    router.push(`/plan/${d.id}`);
  }
  async function saveBrand(patch: Record<string, unknown>) {
    const r = await fetch("/api/client", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: client!.id, ...patch }) });
    const d = await r.json();
    if (d.error) return setErr(d.error);
    setClient(d.client); setEditBrand(false);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <section className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">New test batch</h1>
          <p className="text-stone-600 mt-1 text-sm">Paste the client brief. The agent plans 3 concepts and 5 hooks, you approve the plan and budget, then it renders 10 ads (5 hooks × 2 formats) and flags only what needs your eyes.</p>
        </div>
        <div className="card space-y-3">
          <div className="label">Brief</div>
          <textarea className="w-full h-48 rounded-lg border border-stone-300 p-3 text-sm font-mono" value={brief} onChange={(e) => setBrief(e.target.value)} />
          <div className="flex items-center gap-3">
            <button className="btn" disabled={busy || !client} onClick={plan}>{busy ? "Planning…" : "Plan the batch"}</button>
            {busy && <span className="text-sm text-stone-500">Opus is writing the plan, then Haiku reviews it · {Math.round((Date.now() - t0) / 1000)}s{tick < 0 ? "" : ""}</span>}
          </div>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        {plans.length > 0 && (
          <div className="card">
            <div className="label mb-2">Recent batches</div>
            <ul className="divide-y divide-stone-100">
              {plans.map((p) => (
                <li key={p.id} className="py-2 flex items-center justify-between text-sm">
                  <a className="hover:underline truncate max-w-md" href={`/plan/${p.id}`}>{p.brief.split("\n")[0]}{p.parent_id ? " (next round)" : ""}</a>
                  <span className="text-stone-500">{p.status} · est ${Number(p.est_cost).toFixed(2)} · {new Date(p.created_at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <aside className="space-y-6">
        {client && (
          <div className="card space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="label">Client</div>
                <div className="font-medium">{client.name}</div>
                <div className="text-xs text-stone-500">via {client.agency}</div>
              </div>
              <div className="flex gap-1">{Object.values(client.brand.palette).map((c) => <span key={c} className="h-5 w-5 rounded-full border border-stone-200" style={{ background: c }} />)}</div>
            </div>
            <div className="text-sm"><span className="font-medium">{client.brand.game}</span> · CTA “{client.brand.cta}”</div>
            <div className="text-xs text-stone-600">Don’t: {client.brand.donts.join(" · ")}</div>
            <div className="text-xs text-stone-600">Brand memory: {client.memory.approved.length} approved, {client.memory.rejected.length} rejected hooks, {client.memory.playbooks.length} playbooks</div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={client.share_learnings} onChange={(e) => saveBrand({ share_learnings: e.target.checked })} />
              Client consents to share anonymised results with the agency’s cross-client learnings
            </label>
            <button className="btn-ghost" onClick={() => setEditBrand(!editBrand)}>{editBrand ? "Close" : "Edit brand kit"}</button>
            {editBrand && (
              <div className="space-y-2">
                <p className="text-xs text-stone-500">Add reference image URLs under &quot;references&quot; to steer keyframes toward real game art.</p>
                <textarea className="w-full h-64 rounded border border-stone-300 p-2 text-xs font-mono" value={brandText} onChange={(e) => setBrandText(e.target.value)} />
                <button className="btn" onClick={() => { try { saveBrand({ brand: JSON.parse(brandText) }); } catch { setErr("Brand kit is not valid JSON"); } }}>Save brand kit</button>
              </div>
            )}
          </div>
        )}
        <div className="card space-y-2">
          <div className="flex items-center justify-between"><div className="label">What’s working in casual merge</div><span className="pill">sample data</span></div>
          {SAMPLE_TRENDS.map((t) => (
            <div key={t.template} className="text-sm">
              <div className="flex justify-between"><span>{HOOK_TEMPLATES.find((h) => h.id === t.template)?.name}</span><span className="text-stone-500">{t.share}% · {t.change}</span></div>
              <div className="h-1.5 rounded bg-stone-100"><div className="h-1.5 rounded bg-orange-300" style={{ width: `${t.share * 2.5}%` }} /></div>
              <div className="text-xs text-stone-500 mt-0.5">{t.note}</div>
            </div>
          ))}
          <p className="text-xs text-stone-400 pt-1">Illustrative. In production this comes from the agency’s licensed intel tool and consented client results, not resold third-party data. The planner reads it.</p>
        </div>
      </aside>
    </div>
  );
}
