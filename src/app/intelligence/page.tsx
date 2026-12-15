"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Database, Eye, Trophy, TrendingUp, Wand2 } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { HOOK_TRENDS, TOP_CREATIVES, TOP_ADVERTISERS, BENCHMARKS, INTEL_SOURCE, type Winner } from "@/lib/intel";
import { HOOK_TEMPLATES } from "@/lib/templates";

const tName = (id: string) => HOOK_TEMPLATES.find((t) => t.id === id)?.name ?? id;
const GRAD = ["from-[#ffd9c9] to-[#fff4e0]", "from-[#d3f3e8] to-[#eefaf6]", "from-[#e6e0ff] to-[#f6f3ff]", "from-[#ffe9b8] to-[#fff8e6]", "from-[#ffd6e5] to-[#fff0f5]", "from-[#d6e8ff] to-[#f0f6ff]"];

export default function Intelligence() {
  const [winners, setWinners] = useState<Winner[]>([]);
  useEffect(() => { fetch("/api/winners").then((r) => r.json()).then((d) => setWinners(d.winners ?? [])); }, []);
  const use = (txt: string) => `/?add=${encodeURIComponent(txt)}`;
  return (
    <div className="space-y-6">
      <PageHeader kicker="Casual merge · US, UK · last 30 days" title="Intelligence" sub="What is winning in the genre right now. The planner reads all of this on every brief, so hooks start from patterns with evidence behind them.">
        <span className="pill bg-amber-soft px-3 py-1 text-amber"><Database className="h-3.5 w-3.5" /> {INTEL_SOURCE}</span>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="card">
          <div className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-coral" /><h2 className="font-display font-bold">Hook types by share of top creatives</h2></div>
          <div className="mt-5 space-y-4">
            {HOOK_TRENDS["casual merge"].map((t, i) => (
              <div key={t.template} className="grid grid-cols-[170px_1fr_70px] items-center gap-3 text-sm">
                <span className="font-medium">{tName(t.template)}</span>
                <div className="h-3 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full" style={{ width: `${t.share * 3}%`, background: ["#6d4aff", "#8b6dff", "#ff7a59", "#ff9e85", "#19b38a"][i] }} /></div>
                <span className="text-right"><b>{t.share}%</b> <span className={`text-xs ${t.change.startsWith("+") ? "text-mint" : t.change.startsWith("-") ? "text-rose" : "text-muted"}`}>{t.change}</span></span>
              </div>
            ))}
          </div>
        </section>
        <section className="card">
          <h2 className="font-display font-bold">Top advertisers</h2>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted"><th className="pb-2">Advertiser</th><th>Share of voice</th><th className="text-right">Creatives</th></tr></thead>
            <tbody>{TOP_ADVERTISERS.map((a) => (
              <tr key={a.name} className="border-t border-line"><td className="py-2.5"><div className="font-medium">{a.name}</div><div className="text-xs text-muted">{a.game} · {a.networks}</div></td><td><b>{a.sov}%</b> <span className={`text-xs ${a.change.startsWith("+") ? "text-mint" : "text-rose"}`}>{a.change}</span></td><td className="text-right">{a.creatives}</td></tr>
            ))}</tbody>
          </table>
        </section>
      </div>

      <section className="space-y-3">
        <div className="flex items-end justify-between"><div><h2 className="font-display text-xl font-bold">Longest-running competitor creatives</h2><p className="text-sm text-muted">Long runs signal a winner. Use the pattern, never the idea.</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {TOP_CREATIVES.map((c, i) => (
            <div key={c.id} className="card flex flex-col p-0">
              <div className={`relative h-28 rounded-t-2xl bg-gradient-to-br ${GRAD[i % 6]} p-4`}>
                <div className="flex justify-between text-[11px] font-semibold"><span className="rounded-md bg-white/80 px-1.5 py-0.5">{c.network}</span><span className="rounded-md bg-white/80 px-1.5 py-0.5">{c.format}</span></div>
                <div className="mt-3 font-display text-[15px] font-bold leading-snug">“{c.hook}”</div>
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="text-xs text-muted">{c.advertiser} · {c.game}</div>
                <div className="mt-2 flex flex-wrap gap-1"><span className="pill">{tName(c.template)}</span><span className="pill">{c.angle}</span></div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-lg bg-canvas p-1.5"><div className="font-bold">{c.days_running}d</div><div className="text-muted">running</div></div>
                  <div className="rounded-lg bg-canvas p-1.5"><div className="font-bold">{c.impressions_m}M</div><div className="text-muted">impr.</div></div>
                  <div className="rounded-lg bg-canvas p-1.5"><div className="font-bold">{c.first_seen.slice(5)}</div><div className="text-muted">first seen</div></div>
                </div>
                <p className="mt-3 flex-1 text-xs text-muted">{c.note}</p>
                <Link href={use(`Reference pattern: a ${tName(c.template).toLowerCase()} hook with a ${c.angle} angle (like long-running genre creatives), in our own style.`)} className="btn-ghost mt-3 text-xs"><Wand2 className="h-3.5 w-3.5" /> Use this pattern in a brief</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <div className="flex items-center gap-2"><Eye className="h-4 w-4 text-brand" /><h2 className="font-display font-bold">Network benchmarks</h2></div>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-muted"><th className="pb-2">Network</th><th>IPM</th><th>CPI</th><th>CTR</th></tr></thead>
            <tbody>{BENCHMARKS.map((b) => <tr key={b.network} className="border-t border-line"><td className="py-2.5"><div className="font-medium">{b.network}</div><div className="text-xs text-muted">{b.note}</div></td><td>{b.ipm}</td><td>${b.cpi}</td><td>{b.ctr}%</td></tr>)}</tbody>
          </table>
          <p className="mt-3 text-xs text-muted">Round-2 plans compare each ad’s results to these benchmarks to call winners.</p>
        </section>
        <section className="card">
          <div className="flex items-center justify-between"><div className="flex items-center gap-2"><Trophy className="h-4 w-4 text-amber" /><h2 className="font-display font-bold">Winners library</h2></div><span className="text-xs text-muted">{winners.length} hooks</span></div>
          <p className="mt-1 text-xs text-muted">Hooks that won for agency clients who consented to share. This is the agency’s own data, and it grows with every batch.</p>
          <ul className="mt-3 space-y-2">
            {winners.slice(0, 8).map((w, i) => (
              <li key={i} className="flex items-start justify-between gap-3 rounded-xl border border-line p-3">
                <div><div className="text-sm font-semibold">“{w.line}”</div><div className="mt-1 flex flex-wrap gap-1"><span className="pill">{tName(w.template)}</span><span className="pill">{w.angle}</span><span className="text-[11px] text-muted">{w.source}</span></div></div>
                {w.ipm ? <span className="pill bg-mint-soft text-mint">IPM {w.ipm}</span> : <ArrowUpRight className="h-4 w-4 text-muted" />}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
