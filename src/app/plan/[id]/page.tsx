"use client";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { HOOK_TEMPLATES } from "@/lib/templates";
import type { Plan } from "@/lib/agent";

type Scene = { id: string; key: string; role: string; concept_id: string; hook_id: string | null; format: string; idx: number; duration: number; visual: string; motion: string; model: string; keyframe_url: string | null; clip_url: string | null; status: string; attempts: number; checks: { step: string; pass?: boolean; issues?: string[] }[]; cost: number; error: string | null; started_at: string | null; finished_at: string | null };
type Ad = { id: string; hook_id: string; concept_id: string; format: string; scene_keys: string[]; status: string; render_url: string | null; qa: { score: number | null; flags: string[]; summary?: string; notes?: string[] } | null; cost: number; render_ms: number | null; approved: boolean | null; note: string | null; version: number };
type Check = { level: string; msg: string };
type State = {
  plan: { id: string; brief: string; status: string; plan: Plan; critic: { score: number; summary: string; issues: { target: string; issue: string; fix: string; must_fix: boolean }[]; checks: Check[]; revised: boolean }; est_cost: number; budget_cap: number; created_at: string; approved_at: string | null; parent_id: string | null; clients: { id: string; name: string; brand: { game: string; cta: string } } };
  scenes: Scene[]; ads: Ad[]; events: { kind: string; model: string; cost: number; ms: number; created_at: string }[]; results: unknown[];
  spent: number; byKind: Record<string, { n: number; cost: number; ms: number }>; est: { total: number; perAd: number; video: number; images: number; voice: number; checks: number; ads: number } | null;
};

const SCENE_CONC = 4, RENDER_CONC = 2;
const post = (url: string, body?: unknown) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }).then((r) => r.json());
const tmplName = (id: string) => HOOK_TEMPLATES.find((t) => t.id === id)?.name ?? id;
const fmtLabel = (f: string) => (f === "15" ? "15s · 9:16" : "30s · 16:9");
const secs = (ms: number) => `${(ms / 1000).toFixed(0)}s`;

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
    if (d.error) setErr(d.error); else { setS(d); setCap(Number(d.plan.budget_cap ?? 15)); }
    return d as State;
  }, [id]);
  useEffect(() => { load(); }, [load]);

  // Batch driver: starts scenes, polls video jobs, renders ads when their scenes are ready.
  useEffect(() => {
    if (!s || s.plan.status !== "approved" || !auto) return;
    const t = setInterval(async () => {
      const st = await load();
      if (!st?.scenes) return;
      const order = st.ads.flatMap((a) => a.scene_keys);
      const rank = (k: string) => { const i = order.indexOf(k); return i < 0 ? 999 : i; };
      const running = [...inflight.current].filter((k) => k.startsWith("run:")).length + st.scenes.filter((x) => x.status === "generating").length;
      const pending = st.scenes.filter((x) => x.status === "pending" && !inflight.current.has(`run:${x.id}`)).sort((a, b) => rank(a.key) - rank(b.key));
      for (const sc of pending.slice(0, Math.max(0, SCENE_CONC - running))) {
        inflight.current.add(`run:${sc.id}`);
        post(`/api/scene/${sc.id}/run`).finally(() => inflight.current.delete(`run:${sc.id}`));
      }
      for (const sc of st.scenes.filter((x) => x.status === "generating")) {
        const k = `poll:${sc.id}`;
        if (inflight.current.has(k) || Date.now() - (lastPoll.current.get(sc.id) ?? 0) < 8000) continue;
        inflight.current.add(k); lastPoll.current.set(sc.id, Date.now());
        post(`/api/scene/${sc.id}/poll`).finally(() => inflight.current.delete(k));
      }
      const ready = (a: Ad) => a.scene_keys.every((k) => { const sc = st.scenes.find((x) => x.key === k); return sc && (sc.status === "done" || sc.status === "fallback"); });
      const rendering = st.ads.filter((a) => a.status === "rendering").length;
      for (const a of st.ads.filter((a) => a.status === "pending" && ready(a) && !inflight.current.has(`render:${a.id}`)).slice(0, Math.max(0, RENDER_CONC - rendering))) {
        inflight.current.add(`render:${a.id}`);
        post(`/api/ad/${a.id}/render`).finally(() => inflight.current.delete(`render:${a.id}`));
      }
    }, 4000);
    return () => clearInterval(t);
  }, [s?.plan.status, auto, load]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(label: string, fn: () => Promise<{ error?: string }>) {
    setBusy(label); setErr("");
    const d = await fn().catch((e) => ({ error: String(e) }));
    if (d?.error) setErr(d.error);
    await load(); setBusy("");
    return d;
  }

  if (!s) return <p className="text-stone-500">{err || "Loading…"}</p>;
  const p = s.plan.plan;
  if (!p) return <p className="text-stone-500">Plan is still being written… <button className="btn-ghost" onClick={load}>Refresh</button></p>;
  const approved = s.plan.status === "approved";
  const doneScenes = s.scenes.filter((x) => x.status === "done" || x.status === "fallback").length;
  const readyAds = s.ads.filter((a) => a.status === "ready");
  const firstAdMs = (() => {
    const r = s.events.find((e) => e.kind === "render");
    const c = s.events.find((e) => e.kind === "checkpoint1");
    return r && c ? new Date(r.created_at).getTime() - new Date(c.created_at).getTime() : null;
  })();
  const batchMs = readyAds.length === s.ads.length && s.ads.length && s.plan.approved_at ? Math.max(...s.events.filter((e) => e.kind === "render").map((e) => new Date(e.created_at).getTime())) - new Date(s.plan.approved_at).getTime() : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link href="/" className="text-sm text-stone-500 hover:underline">← {s.plan.clients.name}</Link>
          <h1 className="text-2xl font-semibold tracking-tight">{p.inferred.game}: test batch{s.plan.parent_id ? " (next round)" : ""}</h1>
          <p className="text-sm text-stone-600">{p.inferred.genre} · {p.inferred.audience} · {p.inferred.geo} · {p.inferred.networks.join(", ")}</p>
        </div>
        <CostBox s={s} firstAdMs={firstAdMs} batchMs={batchMs} />
      </div>
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}

      {!approved && (
        <div className="card space-y-4 border-orange-300">
          <div className="flex items-center justify-between">
            <div><div className="label">Checkpoint 1 of 2</div><div className="font-medium">Approve the plan and budget</div></div>
            <div className="text-right text-sm">Estimated <b>${s.est?.total.toFixed(2)}</b> for {s.est?.ads} ads (${s.est?.perAd.toFixed(2)}/ad)</div>
          </div>
          {p.question && <p className="rounded bg-amber-50 p-2 text-sm">Agent question: {p.question}</p>}
          <div className="grid gap-4 md:grid-cols-2 text-sm">
            <div>
              <div className="label mb-1">Assumptions the agent made</div>
              <ul className="list-disc pl-5 text-stone-700">{p.inferred.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </div>
            <div>
              <div className="label mb-1">Reviewer (Haiku) · {s.plan.critic?.score}/10{s.plan.critic?.revised ? " · auto-revised once" : ""}</div>
              <p className="text-stone-700">{s.plan.critic?.summary}</p>
              <ul className="mt-1 space-y-1">{(s.plan.critic?.issues ?? []).map((i, k) => <li key={k} className="text-xs"><span className="pill">{i.target}</span> {i.issue} <span className="text-stone-500">→ {i.fix}</span></li>)}</ul>
              <ul className="mt-2 space-y-0.5">{(s.plan.critic?.checks ?? []).map((c, k) => <li key={k} className={`text-xs ${c.level === "block" ? "text-red-600" : c.level === "warn" ? "text-amber-700" : "text-stone-500"}`}>code check · {c.level}: {c.msg}</li>)}</ul>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-64">
              <div className="label mb-1">Ask for a change (optional)</div>
              <input className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" placeholder="e.g. make h3 a pick-one hook, less text in c2" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <button className="btn-ghost" disabled={!note || !!busy} onClick={() => act("revise", () => post(`/api/plan/${id}/revise`, { note })).then(() => setNote(""))}>{busy === "revise" ? "Revising…" : "Revise plan"}</button>
            <label className="text-sm">Budget cap $<input type="number" className="w-16 rounded border border-stone-300 px-1 py-1" value={cap} onChange={(e) => setCap(Number(e.target.value))} /></label>
            <button className="btn" disabled={!!busy} onClick={() => act("approve", () => post(`/api/plan/${id}/approve`, { budget_cap: cap }))}>{busy === "approve" ? "Starting…" : "Approve and render"}</button>
          </div>
        </div>
      )}

      <PlanView p={p} />

      {approved && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="label">Batch</div>
              <div className="text-sm text-stone-600">{doneScenes}/{s.scenes.length} clips · {readyAds.length}/{s.ads.length} ads ready</div>
            </div>
            <div className="flex gap-2 items-center">
              <label className="text-sm flex items-center gap-1"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> auto-run</label>
              <a className="btn-ghost" href={`/api/plan/${id}/manifest`}>Export manifest (CSV)</a>
            </div>
          </div>
          <SceneStrip scenes={s.scenes} />
          <div className="label pt-2">Checkpoint 2 of 2 · review by exception (flagged ads first)</div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[...s.ads].sort((a, b) => (b.qa?.flags?.length ?? 0) - (a.qa?.flags?.length ?? 0)).map((a) => (
              <AdCard key={a.id} ad={a} p={p} scenes={s.scenes} planId={id} reload={load} />
            ))}
          </div>
          <Loop planId={id} p={p} ads={s.ads} results={s.results} onNext={(nid) => router.push(`/plan/${nid}`)} />
        </div>
      )}
    </div>
  );
}

function CostBox({ s, firstAdMs, batchMs }: { s: State; firstAdMs: number | null; batchMs: number | null }) {
  const ready = s.ads.filter((a) => a.status === "ready").length;
  return (
    <div className="card min-w-72 text-sm space-y-1">
      <div className="label">Cost and latency (measured)</div>
      <div className="flex justify-between"><span>Spent so far</span><b>${s.spent.toFixed(2)}</b></div>
      {ready > 0 && <div className="flex justify-between"><span>Per finished ad</span><b>${(s.spent / ready).toFixed(2)}</b></div>}
      {firstAdMs && <div className="flex justify-between"><span>Approve → first ad</span><b>{secs(firstAdMs)}</b></div>}
      {batchMs && <div className="flex justify-between"><span>Approve → full batch</span><b>{secs(batchMs)}</b></div>}
      <details className="text-xs text-stone-600 pt-1"><summary className="cursor-pointer">By step</summary>
        {Object.entries(s.byKind).map(([k, v]) => <div key={k} className="flex justify-between"><span>{k} ×{v.n}</span><span>${v.cost.toFixed(3)} · {secs(v.ms / Math.max(v.n, 1))} avg</span></div>)}
      </details>
    </div>
  );
}

function PlanView({ p }: { p: Plan }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {p.concepts.map((c) => (
        <div key={c.id} className="card space-y-2 text-sm">
          <div className="flex items-center gap-2"><span className="pill">{c.id}</span><span className="font-medium">{c.name}</span></div>
          <p className="text-stone-600">{c.insight}</p>
          <p className="text-xs text-stone-500">Tests: {c.hypothesis}</p>
          <div className="space-y-2 pt-1">
            {p.hooks.filter((h) => h.concept_id === c.id).map((h) => (
              <div key={h.id} className="rounded-lg bg-stone-50 p-2">
                <div className="flex flex-wrap gap-1 items-center"><span className="pill">{h.id}</span><span className="pill bg-orange-100">{tmplName(h.template)}</span><span className="pill bg-teal-100">{h.angle}</span></div>
                <div className="font-medium mt-1">“{h.line}”</div>
                <div className="text-xs text-stone-500">{h.visual}</div>
              </div>
            ))}
          </div>
          <details className="text-xs text-stone-600"><summary className="cursor-pointer">Body + voiceover</summary>
            <p className="mt-1"><b>15s:</b> {c.body15[0]?.visual}</p><p className="italic">VO: {c.vo15}</p>
            <p className="mt-1"><b>30s:</b> {c.body30.map((b) => b.visual).join(" / ")}</p><p className="italic">VO: {c.vo30}</p>
          </details>
        </div>
      ))}
    </div>
  );
}

function SceneStrip({ scenes }: { scenes: Scene[] }) {
  const color: Record<string, string> = { pending: "bg-stone-200", generating: "bg-amber-300 animate-pulse", done: "bg-emerald-400", fallback: "bg-sky-300", failed: "bg-red-400" };
  return (
    <div className="card">
      <div className="flex flex-wrap gap-1.5">
        {scenes.map((sc) => (
          <div key={sc.id} title={`${sc.key} · ${sc.model} · ${sc.status}${sc.error ? ` · ${sc.error}` : ""}`} className="flex items-center gap-1 text-[10px] text-stone-600">
            <span className={`h-3 w-3 rounded-sm ${color[sc.status] ?? "bg-stone-200"}`} />{sc.key.replace(/^(hook|body):/, "")}
          </div>
        ))}
      </div>
      <div className="mt-2 text-[11px] text-stone-500">grey queued · amber rendering · green done · blue fallback (pan on keyframe after video models failed) · red failed</div>
    </div>
  );
}

function AdCard({ ad, p, scenes, planId, reload }: { ad: Ad; p: Plan; scenes: Scene[]; planId: string; reload: () => Promise<unknown> }) {
  const h = p.hooks.find((x) => x.id === ad.hook_id);
  const [edit, setEdit] = useState(false);
  const [sceneKey, setSceneKey] = useState(ad.scene_keys[0]);
  const [instr, setInstr] = useState("");
  const [note, setNote] = useState(ad.note ?? "");
  const [busy, setBusy] = useState("");
  const flags = ad.qa?.flags ?? [];
  const mine = ad.scene_keys.map((k) => scenes.find((x) => x.key === k)).filter(Boolean) as Scene[];

  async function changeScene() {
    const sc = scenes.find((x) => x.key === sceneKey)!;
    setBusy("scene");
    await post(`/api/scene/${sc.id}/run`, { instruction: instr });
    setInstr(""); setEdit(false); setBusy(""); reload();
  }
  async function review(approved: boolean) {
    setBusy("review"); await post(`/api/ad/${ad.id}/review`, { approved, note }); setBusy(""); reload();
  }
  async function more() {
    setBusy("more"); await post(`/api/plan/${planId}/more-hooks`, { hook_id: ad.hook_id, n: 2 }); setBusy(""); reload();
  }

  return (
    <div className={`card space-y-2 ${flags.length ? "border-amber-300" : ""} ${ad.approved === true ? "border-emerald-400" : ad.approved === false ? "opacity-60" : ""}`}>
      <div className="flex items-center justify-between text-sm">
        <div className="flex gap-1 items-center"><span className="pill">{ad.hook_id}</span><span className="text-stone-500">{fmtLabel(ad.format)}</span></div>
        <span className="text-xs text-stone-500">{ad.status}{ad.version > 1 ? ` · v${ad.version}` : ""}</span>
      </div>
      {ad.render_url && ad.status === "ready" ? (
        <video src={ad.render_url} controls playsInline className={`w-full rounded-lg bg-black ${ad.format === "15" ? "aspect-[9/16] max-h-96 object-contain" : "aspect-video"}`} />
      ) : (
        <div className={`flex items-center justify-center rounded-lg bg-stone-100 text-xs text-stone-500 ${ad.format === "15" ? "aspect-[9/16] max-h-96" : "aspect-video"}`}>
          {ad.status === "rendering" ? "Assembling…" : ad.status === "failed" ? `Failed: ${ad.note}` : `Waiting for ${mine.filter((x) => x.status !== "done" && x.status !== "fallback").length} clip(s)`}
        </div>
      )}
      <div className="text-sm font-medium">“{h?.line}”</div>
      <div className="flex flex-wrap gap-1"><span className="pill bg-orange-100">{tmplName(h?.template ?? "")}</span><span className="pill bg-teal-100">{h?.angle}</span>{ad.qa?.score != null && <span className="pill">QA {ad.qa.score}/10</span>}<span className="pill">${Number(ad.cost).toFixed(2)} render</span></div>
      {flags.length > 0 && <ul className="text-xs text-amber-800 list-disc pl-4">{flags.map((f, i) => <li key={i}>{f}</li>)}</ul>}
      {(ad.qa?.notes ?? []).map((n, i) => <p key={i} className="text-xs text-stone-500">{n}</p>)}
      {ad.status === "ready" && (
        <div className="space-y-2 pt-1">
          <input className="w-full rounded border border-stone-300 px-2 py-1 text-xs" placeholder="Note for brand memory (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            <button className="btn-ghost" disabled={!!busy} onClick={() => review(true)}>Approve</button>
            <button className="btn-ghost" disabled={!!busy} onClick={() => review(false)}>Reject</button>
            <button className="btn-ghost" onClick={() => setEdit(!edit)}>Change a scene</button>
            <button className="btn-ghost" disabled={!!busy} onClick={more}>{busy === "more" ? "Writing…" : "More hooks like this"}</button>
          </div>
        </div>
      )}
      {edit && (
        <div className="rounded-lg bg-stone-50 p-2 space-y-2">
          <div className="flex gap-1.5 overflow-x-auto">
            {mine.map((sc) => (
              <button key={sc.key} onClick={() => setSceneKey(sc.key)} className={`shrink-0 rounded border-2 ${sceneKey === sc.key ? "border-stone-900" : "border-transparent"}`}>
                {sc.keyframe_url ? <img src={sc.keyframe_url} alt={sc.key} className="h-16 rounded" /> : <div className="h-16 w-10 bg-stone-200" />}
                <div className="text-[10px]">{sc.role} {sc.duration}s</div>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-stone-500">{scenes.find((x) => x.key === sceneKey)?.visual}</p>
          <input className="w-full rounded border border-stone-300 px-2 py-1 text-xs" placeholder="e.g. make it sunset, show the croissant up close" value={instr} onChange={(e) => setInstr(e.target.value)} />
          <p className="text-[11px] text-stone-500">Regenerates only this scene, then re-renders the {/* ads sharing it */}ads that use it. Other scenes are kept.</p>
          <button className="btn" disabled={!instr || !!busy} onClick={changeScene}>{busy === "scene" ? "Starting…" : "Regenerate this scene"}</button>
        </div>
      )}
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
    // Fills the manifest with made-up results so the loop can be demoed. Clearly mock data.
    const text = await fetch(`/api/plan/${planId}/manifest`).then((r) => r.text());
    const lines = text.split("\n");
    const out = [lines[0], ...lines.slice(1).map((l) => {
      const imp = 8000 + Math.round(Math.random() * 12000);
      const installs = Math.round(imp * (0.002 + Math.random() * 0.008));
      const spend = (imp / 1000) * (6 + Math.random() * 4);
      return l.replace(/,"","",""$/, `,"${imp}","${installs}","${spend.toFixed(2)}"`);
    })];
    setCsv(out.join("\n"));
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card space-y-2 text-sm">
        <div className="label">Save as playbook</div>
        <p className="text-stone-600 text-xs">Approved hooks: {approvedHooks.length ? approvedHooks.map((h) => `${h} (${tmplName(p.hooks.find((x) => x.id === h)?.template ?? "")})`).join(", ") : "none yet"}</p>
        <div className="flex gap-2">
          <input className="flex-1 rounded border border-stone-300 px-2 py-1 text-sm" placeholder="Playbook name" value={pbName} onChange={(e) => setPbName(e.target.value)} />
          <button className="btn-ghost" disabled={!pbName || !approvedHooks.length} onClick={async () => { await post(`/api/client/playbook`, { plan_id: planId, name: pbName, hook_ids: approvedHooks }); setMsg(`Saved playbook “${pbName}”.`); setPbName(""); }}>Save</button>
        </div>
      </div>
      <div className="card space-y-2 text-sm">
        <div className="flex items-center justify-between"><div className="label">Results → next round</div><span className="pill">mock feedback</span></div>
        <p className="text-xs text-stone-600">Paste the manifest with impressions, installs and spend filled in. The next plan doubles down on what won.</p>
        <textarea className="w-full h-24 rounded border border-stone-300 p-2 text-xs font-mono" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder="ad_id,file,format,…,impressions,installs,spend" />
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={mock}>Fill with mock results</button>
          <button className="btn-ghost" disabled={!csv || !!busy} onClick={async () => { setBusy("up"); const d = await post(`/api/plan/${planId}/results`, { csv }); setMsg(d.error ?? `Stored ${d.rows} result rows.`); setBusy(""); }}>Upload results</button>
          <button className="btn" disabled={!!busy || (!results.length && !msg.startsWith("Stored"))} onClick={async () => { setBusy("next"); const d = await post(`/api/plan/${planId}/next`); setBusy(""); if (d.error) setMsg(d.error); else onNext(d.id); }}>{busy === "next" ? "Planning next round…" : "Plan next round"}</button>
        </div>
        {msg && <p className="text-xs text-stone-600">{msg}</p>}
      </div>
    </div>
  );
}
