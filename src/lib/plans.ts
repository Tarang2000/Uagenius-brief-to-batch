import { db, logEvent } from "./supabase";
import { Brand, Memory, PlanRun, estimateCost, makePlan } from "./agent";

export async function getClient(id?: string) {
  const q = db().from("clients").select("*").order("created_at").limit(1);
  const { data, error } = id ? await db().from("clients").select("*").eq("id", id).limit(1) : await q;
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("No client found. Run supabase/schema.sql first.");
  return data[0] as { id: string; name: string; agency: string; brand: Brand; memory: Memory; share_learnings: boolean };
}

export async function savePlanRun(planId: string, run: PlanRun) {
  const est = estimateCost(run.plan);
  await db().from("plans").update({ plan: run.plan, critic: run.critic, est_cost: est.total }).eq("id", planId);
  for (const s of run.steps) await logEvent({ plan_id: planId, kind: s.kind, model: s.model, cost: s.cost, ms: s.ms });
  return est;
}

export async function createPlan(clientId: string, brief: string, parentId?: string, extra?: string) {
  const client = await getClient(clientId);
  const { data: row, error } = await db().from("plans").insert({ client_id: client.id, brief, parent_id: parentId ?? null }).select().single();
  if (error) throw new Error(error.message);
  const run = await makePlan(brief, client.brand, client.memory, extra);
  const est = await savePlanRun(row.id, run);
  return { id: row.id as string, est };
}
