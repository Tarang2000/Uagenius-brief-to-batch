// Types for agency feedback on ads, and how the planner reads it. No imports, so agent.ts can use it.
export type Verdict = "worked" | "didnt" | "mixed";
export type Conflict = { claim: string; evidence: string };
export type FeedbackItem = {
  id: string; plan_id: string; ad_id: string; hook_id: string; format: string;
  template: string; angle: string; line: string;
  verdict: Verdict; aspects: string[]; comment: string;
  facts: string[]; conflicts: Conflict[]; questions: string[]; answers?: string[];
  learning?: string; scope?: "this ad" | "this client" | "genre";
  status: "learned" | "needs_clarity" | "resolved";
  created_at: string; resolved_at?: string;

};

// Insight credits (same rule as the pricing doc): every 4 confirmed feedback verdicts earn 1 free ad.
// (A shared result earns 1 ad and a reused playbook 2; capped at 20% of the plan's included ads.)
// Feedback counts only once it is confirmed: settled straight away, or clarified after a clash.
export const VERDICTS_PER_CREDIT = 4;
export const confirmedOf = (list: FeedbackItem[] = []) => list.filter((f) => f.status !== "needs_clarity").length;
export const creditsOf = (list: FeedbackItem[] = []) => Math.floor(confirmedOf(list) / VERDICTS_PER_CREDIT);

export const VERDICT_WORD: Record<Verdict, string> = { worked: "worked", didnt: "didn't work", mixed: "was mixed" };

// What the planner reads: settled learnings first, unsettled feedback marked as such.
export function feedbackContext(list: FeedbackItem[] = []) {
  const settled = list.filter((f) => f.status !== "needs_clarity").slice(-10);
  const open = list.filter((f) => f.status === "needs_clarity").slice(-5);
  if (!settled.length && !open.length) return "";
  return [
    settled.length ? `Strategist feedback on ads that ran (checked against our data):\n${settled.map((f) => `- [${f.template}/${f.angle}] ${f.learning} (scope: ${f.scope})`).join("\n")}` : "",
    open.length ? `Unconfirmed feedback that contradicts our data (weigh lightly):\n${open.map((f) => `- [${f.template}] ${VERDICT_WORD[f.verdict]}: ${f.comment}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}
