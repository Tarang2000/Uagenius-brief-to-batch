"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useClient } from "@/components/useClient";
import BatchCard from "@/components/BatchCard";
import PageHeader from "@/components/PageHeader";

export default function Batches() {
  const { client, plans, err } = useClient(100);
  const [f, setF] = useState<"all" | "draft" | "rendering" | "ready">("all");
  const state = (p: (typeof plans)[number]) => (p.status === "draft" ? "draft" : p.ads_total && p.ads_ready === p.ads_total ? "ready" : "rendering");
  const list = plans.filter((p) => f === "all" || state(p) === f);
  const total = plans.reduce((a, p) => a + (p.spent || 0), 0);
  const ads = plans.reduce((a, p) => a + p.ads_ready, 0);
  return (
    <div className="space-y-6">
      <PageHeader kicker={client?.name} title="Batches" sub="Every test batch for this client, newest first.">
        <Link href="/" className="btn-brand"><Plus className="h-4 w-4" /> New batch</Link>
      </PageHeader>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><div className="label">Batches</div><div className="font-display text-2xl font-bold">{plans.length}</div></div>
        <div className="card p-4"><div className="label">Ads produced</div><div className="font-display text-2xl font-bold">{ads}</div></div>
        <div className="card p-4"><div className="label">Spent (incl. replayed demo costs)</div><div className="font-display text-2xl font-bold">${total.toFixed(2)}</div></div>
      </div>
      <div className="flex gap-1 self-start rounded-xl bg-white p-1 ring-1 ring-line" style={{ width: "fit-content" }}>
        {([["all", "All"], ["draft", "Needs approval"], ["rendering", "Rendering"], ["ready", "Ready"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setF(k)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${f === k ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{l} <span className="opacity-60">{k === "all" ? plans.length : plans.filter((p) => state(p) === k).length}</span></button>
        ))}
      </div>
      {err && <p className="rounded-xl bg-rose-soft p-3 text-sm text-rose">{err}</p>}
      {list.length === 0 ? <div className="card text-center text-sm text-muted">No batches here yet. <Link href="/" className="font-semibold text-brand">Plan one</Link>.</div> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => <BatchCard key={p.id} p={p} />)}</div>
      )}
    </div>
  );
}
