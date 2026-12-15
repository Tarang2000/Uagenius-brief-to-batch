import Link from "next/link";
import type { PlanLite } from "./useClient";

export function StatusBadge({ p }: { p: PlanLite }) {
  if (p.status === "draft") return <span className="pill bg-amber-soft text-amber">Needs approval</span>;
  if (p.ads_total && p.ads_ready === p.ads_total) return <span className="pill bg-mint-soft text-mint">Ready to review</span>;
  return <span className="pill bg-brand-soft text-brand">Rendering</span>;
}

export default function BatchCard({ p }: { p: PlanLite }) {
  return (
    <Link href={`/plan/${p.id}`} className="card group p-0 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex h-32 gap-1 overflow-hidden rounded-t-2xl bg-gradient-to-br from-brand-soft to-coral-soft p-1">
        {p.thumbs.length ? p.thumbs.map((t) => <img key={t} src={t} alt="" className="h-full min-w-0 flex-1 rounded-xl object-cover" />) : <div className="grid flex-1 place-items-center text-xs text-muted">Awaiting approval</div>}
      </div>
      <div className="p-4">
        <div className="flex items-center justify-between"><StatusBadge p={p} /><span className="text-xs text-muted">{new Date(p.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span></div>
        <div className="mt-2 line-clamp-1 text-sm font-semibold">{p.brief.split("\n")[0]}{p.parent_id ? " · round 2" : ""}</div>
        <div className="mt-3 flex gap-4 text-xs text-muted"><span>{p.ads_ready}/{p.ads_total || 10} ads</span><span>{p.approved} approved</span><span>${(p.spent || Number(p.est_cost)).toFixed(2)} {p.spent ? "spent" : "est."}</span></div>
      </div>
    </Link>
  );
}
