// Strategist feedback on an ad that ran. Checked against our data; contradictions come back as follow-up questions.
import { submitFeedback, answerFeedback } from "@/lib/feedback";
import { ok, fail, Ctx } from "@/lib/http";
export const maxDuration = 60;

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const b = await req.json();
    if (b.feedback_id) return ok(await answerFeedback(id, b.feedback_id, (b.answers ?? []).map(String)));
    if (!["worked", "didnt", "mixed"].includes(b.verdict)) return fail("Pick worked, didn't work or mixed", 400);
    return ok(await submitFeedback(id, { verdict: b.verdict, aspects: (b.aspects ?? []).map(String), comment: String(b.comment ?? "").slice(0, 600) }));
  } catch (e) { return fail(e); }
}
