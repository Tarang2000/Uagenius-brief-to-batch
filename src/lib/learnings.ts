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
  credits?: number; // ad credits earned for this insight

};

// Insight credits: agencies earn free ad credits for feedback the agent can learn from.
// Settled feedback earns 1; feedback that clashed with our data and was then clarified earns 2 (it teaches more).
export const CREDITS = { learned: 1, resolved: 2 };
export const creditsOf = (list: FeedbackItem[] = []) => list.reduce((a, f) => a + (f.credits ?? 0), 0);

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
