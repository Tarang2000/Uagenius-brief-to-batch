"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles, Wand2, Layers, Palette, TrendingUp, BookMarked } from "lucide-react";

const NAV = [
  { href: "/", label: "New batch", icon: Wand2 },
  { href: "/#batches", label: "Batches", icon: Layers },
  { href: "/#brand", label: "Brand kit", icon: Palette },
  { href: "/#intel", label: "Intelligence", icon: TrendingUp },
  { href: "/#memory", label: "Playbooks", icon: BookMarked },
];

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={`grid place-items-center rounded-xl bg-gradient-to-br from-brand to-coral text-white shadow-md shadow-brand/30 ${small ? "h-7 w-7" : "h-9 w-9"}`}>
        <Sparkles className={small ? "h-3.5 w-3.5" : "h-4.5 w-4.5"} strokeWidth={2.5} />
      </div>
      <div className="leading-tight">
        <div className="font-display text-[17px] font-extrabold tracking-tight">UAgenius</div>
        {!small && <div className="text-[11px] text-muted">Creative agent for UA teams</div>}
      </div>
    </div>
  );
}

export default function Sidebar() {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white px-4 py-6 md:flex">
      <Link href="/" className="px-2"><Logo /></Link>
      <nav className="mt-8 space-y-1">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : false;
          return (
            <Link key={label} href={href} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${active ? "bg-brand-soft text-brand" : "text-ink/70 hover:bg-canvas hover:text-ink"}`}>
              <Icon className="h-4 w-4" /> {label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto space-y-3">
        <div className="rounded-2xl bg-gradient-to-br from-ink to-[#2a2445] p-4 text-white">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/60">Workspace</div>
          <div className="mt-1 font-display font-bold">Pixel Growth Agency</div>
          <div className="mt-0.5 text-xs text-white/60">Agency plan · 1 client</div>
        </div>
        <div className="px-2 text-[11px] leading-relaxed text-muted">Prototype for the UAgenius PM assignment. Models run live via OpenRouter.</div>
      </div>
    </aside>
  );
}
