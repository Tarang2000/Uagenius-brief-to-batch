"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Pages that share one sidebar item show tabs to switch between them. */
const GROUPS: { href: string; label: string }[][] = [
  [{ href: "/brand", label: "Brand kit" }, { href: "/clients", label: "Clients" }],
  [{ href: "/intelligence", label: "Market" }, { href: "/playbooks", label: "Our learnings" }],
];

export default function PageHeader({ kicker, title, sub, children }: { kicker?: string; title: string; sub?: string; children?: React.ReactNode }) {
  const path = usePathname();
  const group = GROUPS.find((g) => g.some((t) => path.startsWith(t.href)));
  return (
    <div className="space-y-4">
      {group && (
        <div className="inline-flex gap-1 rounded-xl bg-white p-1 ring-1 ring-line">
          {group.map((t) => (
            <Link key={t.href} href={t.href} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${path.startsWith(t.href) ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{t.label}</Link>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {kicker && <div className="label text-brand">{kicker}</div>}
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight">{title}</h1>
          {sub && <p className="mt-1 max-w-2xl text-sm text-muted">{sub}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}
