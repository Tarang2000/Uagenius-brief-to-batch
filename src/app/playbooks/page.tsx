"use client";
import Link from "next/link";
import { BookMarked, ThumbsDown, ThumbsUp, Wand2 } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { useClient } from "@/components/useClient";
import { HOOK_TEMPLATES } from "@/lib/templates";

const tName = (id: string) => HOOK_TEMPLATES.find((t) => t.id === id)?.name ?? id;

export default function Playbooks() {
  const { client } = useClient();
  const m = client?.memory;
  return (
    <div className="space-y-6">
      <PageHeader kicker={client?.name} title="Playbooks and brand memory" sub="What this client has approved, rejected and saved. The planner reads all of it, so every batch starts closer to what the client wants." />
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold">Playbooks</h2>
        {!m?.playbooks.length ? <div className="card text-sm text-muted">No playbooks yet. Approve ads in a batch, then use “Save as playbook” at the bottom of the batch page.</div> : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {m.playbooks.map((p, i) => (
              <div key={i} className="card flex flex-col">
                <div className="flex items-center gap-2"><BookMarked className="h-4 w-4 text-brand" /><div className="font-display font-bold">{p.name}</div></div>
                <ul className="mt-3 flex-1 space-y-2">{p.hooks.map((h, k) => <li key={k} className="rounded-xl bg-canvas p-2.5 text-sm"><div className="font-medium">“{h.line}”</div><div className="mt-1 flex gap-1"><span className="pill bg-white">{tName(h.template)}</span><span className="pill bg-white">{h.angle}</span></div></li>)}</ul>
                <Link href={`/?add=${encodeURIComponent(`Start from playbook "${p.name}": reuse these hook types: ${p.hooks.map((h) => `${tName(h.template)} (${h.angle})`).join(", ")}.`)}`} className="btn-brand mt-4"><Wand2 className="h-4 w-4" /> New batch from playbook</Link>
              </div>
            ))}
          </div>
        )}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <div className="flex items-center gap-2"><ThumbsUp className="h-4 w-4 text-mint" /><h3 className="font-display font-bold">Approved hooks</h3><span className="ml-auto text-xs text-muted">{m?.approved.length ?? 0}</span></div>
          <ul className="mt-3 space-y-2">{(m?.approved ?? []).slice().reverse().map((h, i) => <li key={i} className="rounded-xl border border-line p-3 text-sm"><div className="font-medium">“{h.line}”</div><div className="mt-1 flex flex-wrap items-center gap-1"><span className="pill">{tName(h.template)}</span><span className="pill">{h.angle}</span>{h.note && <span className="text-xs text-muted">Note: {h.note}</span>}</div></li>)}</ul>
          {!m?.approved.length && <p className="mt-3 text-sm text-muted">Nothing approved yet.</p>}
        </section>
        <section className="card">
          <div className="flex items-center gap-2"><ThumbsDown className="h-4 w-4 text-rose" /><h3 className="font-display font-bold">Rejected hooks</h3><span className="ml-auto text-xs text-muted">{m?.rejected.length ?? 0}</span></div>
          <ul className="mt-3 space-y-2">{(m?.rejected ?? []).slice().reverse().map((h, i) => <li key={i} className="rounded-xl border border-line p-3 text-sm"><div className="font-medium">“{h.line}”</div><div className="mt-1 flex flex-wrap items-center gap-1"><span className="pill">{tName(h.template)}</span><span className="pill">{h.angle}</span>{h.note && <span className="text-xs text-muted">Note: {h.note}</span>}</div></li>)}</ul>
          {!m?.rejected.length && <p className="mt-3 text-sm text-muted">Nothing rejected yet. Rejections teach the planner what to avoid.</p>}
        </section>
      </div>
    </div>
  );
}
