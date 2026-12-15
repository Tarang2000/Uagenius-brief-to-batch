# UAgenius · brief to test batch (prototype)

An agent that turns a mobile game UA brief into a test batch of video ads. By default 3 concepts, 5 hooks, 2 formats (15s 9:16 and 30s 16:9) = 10 ads; the strategist can set hook ideas, variants per hook, concepts, formats, rounds and quality (Draft / Standard / High). The strategist approves the plan and budget once, then reviews only the ads the agent flags.

Every generation step is a real model call through OpenRouter:

| Step | Model |
|---|---|
| Plan (concepts, hooks, storyboard) | anthropic/claude-opus-5.5 |
| Plan review, keyframe check, final QA (vision) | anthropic/claude-haiku-5.5 |
| Keyframes | google/gemini-nano-banana-2.1 |
| Hook clips (4s) | google/veo-3.1-fast |
| Body clips (8s/6s) | google/veo-3.1-lite (fallback: bytedance/seedance-2.0-mini, then a pan on the keyframe) |
| Voiceover | elevenlabs/eleven-flash-v2.5 |
| Music | google/lyria-3-clip-preview, then lyria-3-pro-preview (fallback: a bundled loop) |

Code, not models, owns timing, captions (libass), the end card, music mixing and loudness (-14 LUFS). The trend panel is labelled sample data and the performance results are mocked, by design.

## Also in the prototype

- Brief box: image and document uploads (PDF, Word, TXT, MD, CSV) and store-URL reading.
- Stated assumptions with one-click redo, review comments that become scene edits, a credit balance with insight credits.
- Feedback after launch, checked against results, playbooks and trends, with follow-up questions.
- Demo mode (default) replays a real batch for free; Live calls the models.

## Setup

1. Supabase: open the SQL editor, paste `supabase/schema.sql`, run it. It creates the tables, a public `media` bucket and the demo client.
2. Vercel: import this repo and set env vars:
   - `OPENROUTER_API_KEY`
   - `SUPABASE_URL` (Project settings → API → Project URL)
   - `SUPABASE_SERVICE_ROLE_KEY` (Project settings → API → service_role key; server only)
   - optional `VOICE_ID` (default `jessica`)
3. Deploy. Functions need up to 300s (Vercel Pro, or Hobby with Fluid compute).

Local: `cp .env.example .env.local`, fill in, `npm install`, `npm run dev`.

## How it works

- `src/lib/agent.ts` planning: Opus plan → Haiku critic → one automatic revision if there are must-fix issues → code checks (timing, words per second, CTA, template and angle library) → cost estimate. Checkpoint 1.
- `src/lib/scenes.ts` per scene: keyframe → Haiku vision check (up to 2 retries) → video job → poll → retry, switch model, or fall back to a pan.
- `src/lib/render.ts` per ad: voice (sped up to 1.1× if needed, else captions only) → FFmpeg assembly → Haiku QA on 4 frames. Checkpoint 2 is review by exception.
- Changing one scene rewrites only that shot and re-renders only the ads that use it.
- Approvals, rejections and playbooks become brand memory the next plan reads. Results (mock CSV) feed the next round.
- Every model call logs cost and latency in `events`; the batch page shows measured totals.
