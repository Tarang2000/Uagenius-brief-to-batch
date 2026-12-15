"use client";
import { useCallback, useEffect, useState } from "react";

export type Brand = { game: string; genre: string; description: string; palette: Record<string, string>; font?: string; dos: string[]; donts: string[]; cta: string; tone: string; references?: string[]; logo?: string };
export type MemItem = { line: string; template: string; angle: string; note?: string };
export type Client = { id: string; name: string; agency: string; brand: Brand; memory: { approved: MemItem[]; rejected: MemItem[]; playbooks: { name: string; hooks: { template: string; angle: string; line: string }[] }[] }; share_learnings: boolean };
export type PlanLite = { id: string; brief: string; status: string; est_cost: number; created_at: string; parent_id: string | null; thumbs: string[]; ads_total: number; ads_ready: number; approved: number; spent: number };

export function getClientId() { return typeof window === "undefined" ? "" : localStorage.getItem("clientId") ?? ""; }
export function setClientId(id: string) { localStorage.setItem("clientId", id); window.dispatchEvent(new Event("client-change")); }

export function useClient(limit = 10) {
  const [client, setClient] = useState<Client | null>(null);
  const [plans, setPlans] = useState<PlanLite[]>([]);
  const [cover, setCover] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const d = await fetch(`/api/client?id=${getClientId()}&limit=${limit}`, { cache: "no-store" }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
    if (d.error) return setErr(d.error);
    setClient(d.client); setPlans(d.plans ?? []); setCover(d.cover);
  }, [limit]);
  useEffect(() => { load(); const f = () => load(); window.addEventListener("client-change", f); return () => window.removeEventListener("client-change", f); }, [load]);
  const save = useCallback(async (patch: Record<string, unknown>) => {
    if (!client) return;
    const d = await fetch("/api/client", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: client.id, ...patch }) }).then((r) => r.json());
    if (d.error) { setErr(d.error); return false; }
    setClient(d.client); return true;
  }, [client]);
  return { client, plans, cover, err, setErr, reload: load, save };
}
