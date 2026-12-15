"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X, Check, Users } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { getClientId, setClientId, type Brand } from "@/components/useClient";

type Row = { id: string; name: string; agency: string; brand: Brand; share_learnings: boolean; batches: number; memory: { approved: unknown[] } };

export default function Clients() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [cur, setCur] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", game: "", genre: "Casual puzzle", tone: "Friendly and upbeat", cta: "Play free", primary: "#6D4AFF", secondary: "#FF7A59", share: true });
  const [err, setErr] = useState("");
  const load = () => fetch("/api/clients", { cache: "no-store" }).then((r) => r.json()).then((d) => { setRows(d.clients ?? []); setCur(getClientId() || d.clients?.[0]?.id); });
  useEffect(() => { load(); }, []);

  async function create() {
    setErr("");
    const d = await fetch("/api/clients", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: form.name, game: form.game, genre: form.genre, tone: form.tone, cta: form.cta, share_learnings: form.share, palette: { primary: form.primary, secondary: form.secondary, background: "#FFF8F0", text: "#2B2340" } }) }).then((r) => r.json());
    if (d.error) return setErr(d.error);
    setOpen(false); setClientId(d.client.id); window.dispatchEvent(new Event("clients-updated")); router.push("/brand");
  }
  const pick = (id: string) => { setClientId(id); setCur(id); window.dispatchEvent(new Event("clients-updated")); };

  return (
    <div className="space-y-6">
      <PageHeader kicker="Pixel Growth Agency" title="Clients" sub="Each client has its own brand kit, brand memory and batches. Results from clients who consent feed the shared winners library.">
        <button className="btn-brand" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add client</button>
      </PageHeader>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((c) => (
          <div key={c.id} className={`card space-y-4 ${cur === c.id ? "ring-2 ring-brand" : ""}`}>
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-xl font-display text-lg font-bold text-white" style={{ background: `linear-gradient(135deg, ${c.brand.palette.primary}, ${c.brand.palette.secondary})` }}>{c.brand.game[0]}</div>
                <div><div className="font-semibold">{c.name}</div><div className="text-xs text-muted">{c.brand.game} · {c.brand.genre}</div></div>
              </div>
              {cur === c.id && <span className="pill bg-brand-soft text-brand"><Check className="h-3 w-3" /> Active</span>}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-canvas p-2"><div className="font-display text-lg font-bold">{c.batches}</div>batches</div>
              <div className="rounded-xl bg-canvas p-2"><div className="font-display text-lg font-bold">{c.memory?.approved?.length ?? 0}</div>approved</div>
              <div className="rounded-xl bg-canvas p-2"><div className="font-display text-lg font-bold">{c.share_learnings ? "Yes" : "No"}</div>shares</div>
            </div>
            <div className="flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => { pick(c.id); router.push("/"); }}>New batch</button>
              <button className="btn-ghost flex-1" onClick={() => { pick(c.id); router.push("/brand"); }}>Brand kit</button>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="card flex items-center gap-2 text-sm text-muted"><Users className="h-4 w-4" /> Loading clients…</div>}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-6 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between"><h3 className="font-display text-lg font-bold">Add a client</h3><button onClick={() => setOpen(false)}><X className="h-5 w-5 text-muted" /></button></div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <label className="col-span-2"><span className="label">Client name</span><input className="input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Northwind Games" /></label>
              <label><span className="label">Game</span><input className="input mt-1" value={form.game} onChange={(e) => setForm({ ...form, game: e.target.value })} placeholder="e.g. Garden Glow" /></label>
              <label><span className="label">Genre</span><input className="input mt-1" value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })} /></label>
              <label><span className="label">Tone</span><input className="input mt-1" value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })} /></label>
              <label><span className="label">CTA</span><input className="input mt-1" value={form.cta} onChange={(e) => setForm({ ...form, cta: e.target.value })} /></label>
              <label className="flex items-center gap-2"><input type="color" value={form.primary} onChange={(e) => setForm({ ...form, primary: e.target.value })} className="h-9 w-12 rounded" /> <span className="text-xs text-muted">Primary</span></label>
              <label className="flex items-center gap-2"><input type="color" value={form.secondary} onChange={(e) => setForm({ ...form, secondary: e.target.value })} className="h-9 w-12 rounded" /> <span className="text-xs text-muted">Secondary</span></label>
              <label className="col-span-2 flex items-center gap-2 text-xs"><input type="checkbox" className="accent-brand" checked={form.share} onChange={(e) => setForm({ ...form, share: e.target.checked })} /> Client consents to share anonymised results with the winners library</label>
            </div>
            {err && <p className="mt-3 text-sm text-rose">{err}</p>}
            <div className="mt-5 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn" disabled={!form.name || !form.game} onClick={create}>Create and edit brand kit</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
