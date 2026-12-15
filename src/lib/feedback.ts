// Agency feedback loop: after an ad has run, the strategist says what worked or didn't and why.
// Before the feedback becomes a learning, it is checked against what we already know: results for the ad,
// the client's memory and playbooks, earlier feedback, the winners library and market trends.
// If it disagrees, the agent asks up to 2 follow-up questions and saves the clarified learning instead.
import { db, logEvent } from "./supabase";
import { chatJSON, MODELS } from "./openrouter";
import { getClient, loadWinners } from "./plans";
import { demoSourceOf } from "./demo";
import { HOOK_TEMPLATES } from "./templates";
import { BENCHMARKS, HOOK_TRENDS, genreKey } from "./intel";
import type { Plan } from "./agent";
import { Verdict, Conflict, FeedbackItem, VERDICT_WORD, CREDITS } from "./learnings";
export type { Verdict, Conflict, FeedbackItem };

const tName = (id: string) => HOOK_TEMPLATES.find((t) => t.id === id)?.name ?? id;

type Ctx = Awaited<ReturnType<typeof loadContext>>;

async function loadContext(adId: string) {
  const sb = db();
  const { data: ad, error } = await sb.from("ads").select("*").eq("id", adId).single();
  if (error || !ad) throw new Error("Ad not found");
  const { data: p } = await sb.from("plans").select("id, client_id, plan").eq("id", ad.plan_id).single();
  const plan = p!.plan as Plan;
  const hook = plan.hooks.find((h) => h.id === ad.hook_id)!;
  const client = await getClient(p!.client_id);
  const { data: results } = await sb.from("results").select("*").eq("plan_id", ad.plan_id);
  const winners = await loadWinners();
  return { ad, plan, hook, client, results: results ?? [], winners };
}

// Everything we know about this ad's hook type, as plain sentences, plus the hard contradictions.
function facts(c: Ctx, verdict: Verdict) {
  const { ad, hook, client, results, winners } = c;
  const t = hook.template, name = tName(t);
  const out: string[] = [];
  const conflicts: Conflict[] = [];
  const said = verdict === "worked" ? 1 : verdict === "didnt" ? -1 : 0;

  // 1. Results for this ad against the batch and the genre benchmark.
  const ipmOf = (r: { impressions: number; installs: number }) => (r.impressions ? (r.installs / r.impressions) * 1000 : 0);
  const mine = results.find((r) => r.ad_id === ad.id);
  if (mine) {
    const ipm = ipmOf(mine);
    const all = results.map(ipmOf).sort((a, b) => a - b);
    const median = all[Math.floor(all.length / 2)];
    const bench = ad.format === "15" ? BENCHMARKS[0] : BENCHMARKS[2];
    out.push(`Results: IPM ${ipm.toFixed(1)} vs batch median ${median.toFixed(1)} and ${bench.network} benchmark ${bench.ipm}.`);
    const strong = ipm >= Math.max(median, bench.ipm), weak = ipm < Math.min(median, bench.ipm * 0.8);
    if (said === 1 && weak) conflicts.push({ claim: "You said this ad worked.", evidence: `Its install rate (IPM ${ipm.toFixed(1)}) is below the batch median (${median.toFixed(1)}) and the ${bench.network} benchmark (${bench.ipm}).` });
    if (said === -1 && strong) conflicts.push({ claim: "You said this ad didn't work.", evidence: `Its install rate (IPM ${ipm.toFixed(1)}) beat the batch median (${median.toFixed(1)}) and the ${bench.network} benchmark (${bench.ipm}).` });
  } else out.push("Results: none uploaded for this ad yet.");

  // 2. This client's memory: approvals, rejections, playbooks, earlier feedback.
  const appr = client.memory.approved.filter((m) => m.template === t).length;
  const rej = client.memory.rejected.filter((m) => m.template === t).length;
  const inPlaybook = client.memory.playbooks.filter((p) => p.hooks.some((h) => h.template === t)).map((p) => p.name);
  out.push(`Client memory: ${appr} approved and ${rej} rejected ${name} hooks${inPlaybook.length ? `; in playbook ${inPlaybook.map((n) => `"${n}"`).join(", ")}` : ""}.`);
  if (said === -1 && inPlaybook.length) conflicts.push({ claim: `You said this ${name} hook didn't work.`, evidence: `${name} is in this client's playbook "${inPlaybook[0]}", so the planner currently treats it as a proven type.` });
  const prior = (client.memory.feedback ?? []).filter((f) => f.template === t && f.ad_id !== ad.id && f.status !== "needs_clarity");
  const opposite = prior.find((f) => (f.verdict === "worked" && said === -1) || (f.verdict === "didnt" && said === 1));
  if (opposite) conflicts.push({ claim: `You said this ${name} hook ${VERDICT_WORD[verdict]}.`, evidence: `Earlier feedback said the opposite: "${opposite.learning ?? opposite.comment}".` });

  // 3. Market data and the cross-client winners library.
  const trend = (HOOK_TRENDS[genreKey(client.brand.genre)] ?? []).find((r) => r.template === t);
  if (trend) {
    out.push(`Market (Sensor Tower, sample): ${name} is ${trend.share}% of top creatives in the genre, ${trend.change}. ${trend.note}.`);
    if (said === -1 && trend.change.startsWith("+") && trend.share >= 15) conflicts.push({ claim: `You said ${name} didn't work.`, evidence: `It is the genre's ${trend.share >= 25 ? "leading" : "a growing"} hook type: ${trend.share}% of top creatives and ${trend.change} in 30 days.` });
    if (said === 1 && trend.change.startsWith("-")) out.push(`Note: ${name} is losing share in the market (${trend.change}).`);
  }
  const wins = winners.filter((w) => w.template === t);
  if (wins.length) out.push(`Winners library: ${wins.length} winning ${name} hook(s), e.g. "${wins[0].line}"${wins[0].ipm ? ` (IPM ${wins[0].ipm})` : ""}.`);
  if (ad.qa?.score) out.push(`Our QA score for the ad: ${ad.qa.score}/10${ad.qa.flags?.length ? `, flags: ${ad.qa.flags.slice(0, 2).join("; ")}` : ""}.`);
  return { facts: out, conflicts };
}

// Demo mode asks fixed questions per kind of conflict; live mode lets the checker model write them.
function demoQuestions(conflicts: Conflict[], name: string) {
  const q: string[] = [];
  for (const c of conflicts) {
    if (/install rate/.test(c.evidence)) q.push(/didn't/.test(c.claim) ? "What made it feel like a miss despite the installs: retention or ROAS, the client's taste, or something else?" : "What did 'worked' mean here: comments, watch time, ROAS later on, or the client liking it?");
    else if (/playbook "([^"]+)"/.test(c.evidence)) q.push(`Should we take ${name} out of the "${c.evidence.match(/playbook "([^"]+)"/)![1]}" playbook, or keep it and fix this version?`);
    else q.push(`Was it the ${name} hook type that failed, or this version of it (the line, visuals, pacing)?`);
  }
  return [...new Set(q)].slice(0, 2);
}

export async function submitFeedback(adId: string, input: { verdict: Verdict; aspects: string[]; comment: string }) {
  const c = await loadContext(adId);
  const demo = !!(await demoSourceOf(c.ad.plan_id));
  const { facts: fs, conflicts: hard } = facts(c, input.verdict);
  const name = tName(c.hook.template);
  let conflicts = hard, questions: string[] = [], learning = "", scope: FeedbackItem["scope"] = "this client";

  if (demo) {
    questions = demoQuestions(conflicts, name);
    learning = `${name} (${c.hook.angle}) ${VERDICT_WORD[input.verdict]} for ${c.client.brand.game}${input.aspects.length ? `, because of the ${input.aspects.join(", ").toLowerCase()}` : ""}: ${input.comment}`;
  } else {
    const r = await chatJSON<{ conflicts: Conflict[]; questions: string[]; learning: string; scope: FeedbackItem["scope"] }>({
      model: MODELS.checker, temperature: 0, maxTokens: 600,
      system: `You turn an agency strategist's feedback on a mobile game video ad into a learning for the planner that writes the next batch.
You get the feedback, facts we hold about this hook type, and contradictions we already found.
1. Keep every listed contradiction. Add one only if the comment clearly contradicts a fact (for example it blames something the facts show was fine). Do not invent data.
2. If there are contradictions, write at most 2 short, neutral follow-up questions that would resolve them (was it the hook type or this execution, what does "worked" mean, does it apply to this client only). No questions if there are no contradictions.
3. learning: one sentence the planner can act on, in plain words, naming the hook type. scope: "this ad", "this client" or "genre".
Return JSON {"conflicts":[{"claim","evidence"}],"questions":[],"learning":"","scope":""}`,
      user: `Game: ${c.client.brand.game} (${c.client.brand.genre}). Ad: ${c.ad.format}s, hook type ${name}, angle ${c.hook.angle}, line "${c.hook.line}".
Strategist verdict: ${VERDICT_WORD[input.verdict]}. About: ${input.aspects.join(", ") || "not given"}. Comment: ${input.comment || "(none)"}
Facts:\n${fs.map((f) => `- ${f}`).join("\n")}
Contradictions already found:\n${hard.map((h) => `- ${h.claim} ${h.evidence}`).join("\n") || "- none"}`,
    });
    conflicts = r.data.conflicts?.length ? r.data.conflicts : hard;
    questions = conflicts.length ? (r.data.questions ?? []).slice(0, 2) : [];
    learning = r.data.learning; scope = r.data.scope ?? scope;
    await logEvent({ plan_id: c.ad.plan_id, kind: "feedback", model: r.model, cost: r.cost, ms: r.ms, detail: { ad: adId, conflicts: conflicts.length } });
  }
  if (conflicts.length && !questions.length) questions = demoQuestions(conflicts, name);

  const item: FeedbackItem = {
    id: crypto.randomUUID(), plan_id: c.ad.plan_id, ad_id: adId, hook_id: c.ad.hook_id, format: c.ad.format,
    template: c.hook.template, angle: c.hook.angle, line: c.hook.line,
    verdict: input.verdict, aspects: input.aspects, comment: input.comment,
    facts: fs, conflicts, questions, learning, scope,
    status: conflicts.length ? "needs_clarity" : "learned", created_at: new Date().toISOString(),
    credits: conflicts.length ? 0 : CREDITS.learned,
  };
  await save(c.client.id, item);
  if (demo) await logEvent({ plan_id: c.ad.plan_id, kind: "feedback", detail: { ad: adId, conflicts: conflicts.length, demo: true } });
  return item;
}

export async function answerFeedback(adId: string, feedbackId: string, answers: string[]) {
  const c = await loadContext(adId);
  const item = (c.client.memory.feedback ?? []).find((f) => f.id === feedbackId);
  if (!item) throw new Error("Feedback not found");
  const demo = !!(await demoSourceOf(c.ad.plan_id));
  const name = tName(item.template);
  let learning: string, scope: FeedbackItem["scope"];
  if (demo) {
    const a = answers.join(" ");
    const execution = /execution|version|line|visual|pacing|this one|this ad|edit|voice|caption/i.test(a);
    scope = execution ? "this ad" : "this client";
    learning = execution
      ? `Keep testing ${name}; this version ${VERDICT_WORD[item.verdict]} because of its execution: ${a}`
      : `${name} ${VERDICT_WORD[item.verdict]} for ${c.client.brand.game}, confirmed by the strategist: ${a}`;
  } else {
    const r = await chatJSON<{ learning: string; scope: FeedbackItem["scope"] }>({
      model: MODELS.checker, temperature: 0, maxTokens: 400,
      system: `You settle a contradiction between a strategist's feedback on a video ad and our data, using their answers. Write one sentence the planner can act on, naming the hook type, that keeps what is true from both sides. Choose scope: "this ad" if the problem was the execution, "this client" if it is about this client's taste or audience, "genre" if it should apply to all games of this genre. Return JSON {"learning":"","scope":""}`,
      user: `Hook type ${name} (${item.angle}), line "${item.line}". Verdict: ${VERDICT_WORD[item.verdict]}. Comment: ${item.comment}
Contradictions:\n${item.conflicts.map((x) => `- ${x.claim} ${x.evidence}`).join("\n")}
Questions and answers:\n${item.questions.map((q, i) => `Q: ${q}\nA: ${answers[i] ?? ""}`).join("\n")}`,
    });
    learning = r.data.learning; scope = r.data.scope ?? "this client";
    await logEvent({ plan_id: c.ad.plan_id, kind: "feedback", model: r.model, cost: r.cost, ms: r.ms, detail: { ad: adId, resolved: true } });
  }
  const done: FeedbackItem = { ...item, answers, learning, scope, status: "resolved", resolved_at: new Date().toISOString(), credits: CREDITS.resolved };
  await save(c.client.id, done);
  return done;
}

async function save(clientId: string, item: FeedbackItem) {
  const client = await getClient(clientId);
  const list = (client.memory.feedback ?? []).filter((f) => f.id !== item.id && !(f.ad_id === item.ad_id && item.status !== "resolved"));
  await db().from("clients").update({ memory: { ...client.memory, feedback: [...list, item].slice(-50) } }).eq("id", clientId);
}

