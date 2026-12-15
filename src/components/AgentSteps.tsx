"use client";
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";

const STEPS = [
  { label: "Reading the brief and filling gaps", model: "Claude Opus 5.5", at: 0 },
  { label: "Loading brand kit and brand memory", model: "Supabase", at: 2 },
  { label: "Checking what's working in the genre", model: "Trend signals", at: 4 },
  { label: "Writing 3 concepts and 5 hooks", model: "Claude Opus 5.5", at: 6 },
  { label: "Storyboarding both formats", model: "Claude Opus 5.5", at: 18 },
  { label: "Reviewer checking brand rules and render risk", model: "Claude Haiku 5.5", at: 32 },
  { label: "Timing, voice pace, CTA and budget checks", model: "Code", at: 40 },
];

export default function AgentSteps({ title = "Agent is planning your batch", sub = "Usually 40 to 60 seconds. Nothing is rendered or spent on video until you approve." }: { title?: string; sub?: string }) {
  const [t, setT] = useState(0);
  useEffect(() => { const i = setInterval(() => setT((x) => x + 0.5), 500); return () => clearInterval(i); }, []);
  const current = STEPS.filter((s) => s.at <= t).length - 1;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-6 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="relative bg-gradient-to-br from-brand to-coral px-7 py-6 text-white">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
          <div className="absolute -bottom-16 right-16 h-32 w-32 rounded-full bg-white/10" />
          <div className="relative">
            <div className="text-xs font-semibold uppercase tracking-wider text-white/70">Working · {Math.floor(t)}s</div>
            <div className="mt-1 font-display text-2xl font-bold">{title}</div>
            <div className="mt-1 text-sm text-white/80">{sub}</div>
          </div>
        </div>
        <ul className="space-y-1 p-5">
          {STEPS.map((s, i) => {
            const done = i < current, active = i === current;
            return (
              <li key={s.label} className={`flex items-center gap-3 rounded-xl px-3 py-2 transition ${active ? "bg-brand-soft" : ""}`}>
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${done ? "bg-mint text-white" : active ? "bg-brand text-white" : "bg-canvas text-muted"}`}>
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : active ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className="text-[10px] font-bold">{i + 1}</span>}
                </span>
                <span className={`flex-1 text-sm ${done || active ? "text-ink" : "text-muted"}`}>{s.label}</span>
                <span className="text-[11px] text-muted">{s.model}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
