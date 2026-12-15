"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Sparkles, Wand2, Layers, Palette, TrendingUp, BookMarked, Users, ChevronsUpDown } from "lucide-react";
import { getClientId, setClientId } from "./useClient";

const NAV = [
  { href: "/", label: "New batch", icon: Wand2 },
  { href: "/batches", label: "Batches", icon: Layers },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/brand", label: "Brand kit", icon: Palette },
  { href: "/intelligence", label: "Intelligence", icon: TrendingUp },
  { href: "/playbooks", label: "Playbooks", icon: BookMarked },
];

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand to-coral text-white shadow-md shadow-brand/30"><Sparkles className="h-4 w-4" strokeWidth={2.5} /></div>
      <div className="leading-tight">
        <div className="font-display text-[17px] font-extrabold tracking-tight">UAgenius</div>
        <div className="text-[11px] text-muted">Creative agent for UA teams</div>
      </div>
    </div>
  );
}

export default function Sidebar() {
  const path = usePathname();
  const [clients, setClients] = useState<{ id: string; name: string; brand: { game: string } }[]>([]);
  const [current, setCurrent] = useState("");
  useEffect(() => {
    const load = () => fetch("/api/clients", { cache: "no-store" }).then((r) => r.json()).then((d) => {
      const list = d.clients ?? [];
      setClients(list);
      const id = getClientId();
      setCurrent(list.find((c: { id: string }) => c.id === id)?.id ?? list[0]?.id ?? "");
    }).catch(() => {});
    load();
    window.addEventListener("clients-updated", load);
    return () => window.removeEventListener("clients-updated", load);
  }, []);
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-line bg-white px-4 py-6 md:flex">
      <Link href="/" className="px-2"><Logo /></Link>
      <div className="mt-6 px-1">
        <div className="label mb-1 px-1">Client</div>
        <div className="relative">
          <select value={current} onChange={(e) => { setCurrent(e.target.value); setClientId(e.target.value); }} className="w-full appearance-none rounded-xl border border-line bg-canvas px-3 py-2 pr-8 text-sm font-semibold outline-none focus:border-brand">
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.brand?.game}</option>)}
          </select>
          <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        </div>
      </div>
      <nav className="mt-5 space-y-1">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href) || (href === "/batches" && path.startsWith("/plan"));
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
          <div className="mt-0.5 text-xs text-white/60">Agency plan · {clients.length} client{clients.length === 1 ? "" : "s"}</div>
        </div>
        <div className="px-2 text-[11px] leading-relaxed text-muted">Prototype for the UAgenius PM assignment. Live mode calls real models via OpenRouter.</div>
      </div>
    </aside>
  );
}
