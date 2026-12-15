"use client";
import { useEffect, useState } from "react";
import { Check, Plus, Trash2, Image as ImageIcon, Upload } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useClient, type Brand } from "@/components/useClient";

function ListEditor({ label, items, onChange, tint }: { label: string; items: string[]; onChange: (v: string[]) => void; tint: string }) {
  const [v, setV] = useState("");
  return (
    <div className={`rounded-2xl p-4 ${tint}`}>
      <div className="label">{label}</div>
      <ul className="mt-2 space-y-1.5">{items.map((x, i) => <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-white/70 px-3 py-1.5 text-sm">{x}<button onClick={() => onChange(items.filter((_, k) => k !== i))}><Trash2 className="h-3.5 w-3.5 text-muted hover:text-rose" /></button></li>)}</ul>
      <div className="mt-2 flex gap-2"><input className="input py-1.5" value={v} onChange={(e) => setV(e.target.value)} placeholder="Add a rule" onKeyDown={(e) => { if (e.key === "Enter" && v) { onChange([...items, v]); setV(""); } }} /><button className="btn-ghost" onClick={() => { if (v) { onChange([...items, v]); setV(""); } }}><Plus className="h-4 w-4" /></button></div>
    </div>
  );
}

async function uploadFile(f: File): Promise<string | null> {
  const data = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
  const d = await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.name, data }) }).then((r) => r.json());
  if (d.error) { alertless(d.error); return null; }
  return d.url;
}
let alertless = (m: string) => console.warn(m);

export default function BrandKit() {
  const { client, save, err } = useClient();
  const [b, setB] = useState<Brand | null>(null);
  const [saved, setSaved] = useState(false);
  const [ref, setRef] = useState("");
  const [upErr, setUpErr] = useState("");
  alertless = setUpErr;
  useEffect(() => { if (client) setB(structuredClone(client.brand)); }, [client]);
  if (!b || !client) return <div className="shimmer h-96 rounded-2xl" />;
  const set = (patch: Partial<Brand>) => { setB({ ...b, ...patch }); setSaved(false); };
  return (
    <div className="space-y-6">
      <PageHeader kicker={client.name} title="Brand kit" sub="Everything the agent must respect. It is sent with every plan, keyframe and QA check for this client.">
        <button className="btn-brand" onClick={async () => { if (await save({ brand: b })) setSaved(true); }}>{saved ? <><Check className="h-4 w-4" /> Saved</> : "Save brand kit"}</button>
      </PageHeader>
      {err && <p className="rounded-xl bg-rose-soft p-3 text-sm text-rose">{err}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="card grid gap-4 sm:grid-cols-2">
            <label><span className="label">Game</span><input className="input mt-1" value={b.game} onChange={(e) => set({ game: e.target.value })} /></label>
            <label><span className="label">Genre</span><input className="input mt-1" value={b.genre} onChange={(e) => set({ genre: e.target.value })} /></label>
            <label className="sm:col-span-2"><span className="label">Art direction</span><textarea className="input mt-1 h-20" value={b.description} onChange={(e) => set({ description: e.target.value })} /></label>
            <label><span className="label">Tone of voice</span><input className="input mt-1" value={b.tone} onChange={(e) => set({ tone: e.target.value })} /></label>
            <label><span className="label">Call to action</span><input className="input mt-1" value={b.cta} onChange={(e) => set({ cta: e.target.value })} /></label>
            <label><span className="label">Font</span><input className="input mt-1" value={b.font ?? ""} placeholder="e.g. Rounded sans" onChange={(e) => set({ font: e.target.value })} /></label>
            <div><span className="label">Logo (shown on the end card)</span>
              <div className="mt-1 flex items-center gap-2">
                {b.logo && <img src={b.logo} alt="logo" className="h-10 w-10 rounded-lg bg-canvas object-contain" />}
                <input className="input" placeholder="Logo image URL (PNG with transparency is best)" value={b.logo ?? ""} onChange={(e) => set({ logo: e.target.value || undefined })} />
                <label className="btn-ghost cursor-pointer"><Upload className="h-4 w-4" /><input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const u = await uploadFile(f); if (u) set({ logo: u }); } }} /></label>
              </div>
            </div>
          </section>
          <section className="grid gap-4 sm:grid-cols-2">
            <ListEditor label="Do" items={b.dos} onChange={(dos) => set({ dos })} tint="bg-mint-soft" />
            <ListEditor label="Don't" items={b.donts} onChange={(donts) => set({ donts })} tint="bg-rose-soft" />
          </section>
          <section className="card">
            <div className="flex items-center gap-2"><ImageIcon className="h-4 w-4 text-brand" /><h3 className="font-display font-bold">Reference images</h3></div>
            <p className="mt-1 text-sm text-muted">Real game art or past winning frames. Sent to the image model so keyframes match the game.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {(b.references ?? []).map((u, i) => <div key={i} className="group relative h-28 w-20 overflow-hidden rounded-xl bg-canvas"><img src={u} alt="" className="h-full w-full object-cover" /><button onClick={() => set({ references: (b.references ?? []).filter((_, k) => k !== i) })} className="absolute right-1 top-1 hidden rounded-full bg-white p-1 group-hover:block"><Trash2 className="h-3 w-3 text-rose" /></button></div>)}
            </div>
            <div className="mt-3 flex gap-2"><input className="input" placeholder="Paste an image URL" value={ref} onChange={(e) => setRef(e.target.value)} /><button className="btn-ghost" onClick={() => { if (ref) { set({ references: [...(b.references ?? []), ref] }); setRef(""); } }}>Add</button><label className="btn-ghost cursor-pointer"><Upload className="h-4 w-4" /> Upload<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const u = await uploadFile(f); if (u) set({ references: [...(b.references ?? []), u] }); } }} /></label></div>
            {upErr && <p className="mt-2 text-xs text-rose">{upErr}</p>}
          </section>
        </div>
        <aside className="space-y-6">
          <section className="card">
            <div className="label">Palette</div>
            <div className="mt-3 space-y-2">
              {Object.entries(b.palette).map(([k, v]) => (
                <label key={k} className="flex items-center gap-3 text-sm"><input type="color" value={v} onChange={(e) => set({ palette: { ...b.palette, [k]: e.target.value } })} className="h-9 w-12 cursor-pointer rounded-lg" /><span className="flex-1 capitalize">{k}</span><span className="font-mono text-xs text-muted">{v}</span></label>
              ))}
            </div>
          </section>
          <section className="overflow-hidden rounded-2xl" style={{ background: b.palette.background }}>
            <div className="p-6 text-center">
              <div className="label" style={{ color: b.palette.text }}>End card preview</div>
              {b.logo && <img src={b.logo} alt="" className="mx-auto mt-4 h-16 w-16 object-contain" />}
              <div className="mt-6 font-display text-3xl font-extrabold" style={{ color: b.palette.text }}>{b.game}</div>
              <div className="mx-auto mt-6 w-40 rounded-xl py-3 font-bold text-white" style={{ background: b.palette.primary }}>{b.cta}</div>
              <div className="mt-6 text-xs" style={{ color: b.palette.text, opacity: 0.6 }}>{b.tone}</div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
