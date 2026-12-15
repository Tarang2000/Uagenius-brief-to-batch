// Stated assumptions: when the agent substitutes or infers an input, it says so and says what would
// let it redo the work. Code only, from the plan's inputs and the client's brand kit. Never blocks a run.
import type { Brand } from "./agent";

export type Stated = { text: string; send: string; action?: "brand" | "rerender" | "replan" };

type Inputs = { uploads?: { kind: string }[]; pages?: { ok: boolean; image?: string }[] };
type Critic = { inputs?: Inputs; music_url?: string; music_failed?: string; demo_source?: string } | null;

export function statedAssumptions(brand: Brand, critic: Critic, brief: string, approved: boolean): Stated[] {
  const out: Stated[] = [];
  const inputs = critic?.inputs ?? {};
  const images = (inputs.uploads ?? []).filter((u) => u.kind === "image").length + (brand.references?.length ?? 0) + (inputs.pages ?? []).filter((p) => p.image).length;
  if (!brand.logo)
    out.push({ text: `the end card shows "${brand.game}" as text, because the brand kit has no logo.`, send: "Add a logo in the brand kit and I'll redo the end cards (assembly only, no new video).", action: approved ? "rerender" : "brand" });
  if (!images)
    out.push({ text: "the game's look comes from the brand description alone, because no screenshots, gameplay footage or store images were attached.", send: "Attach gameplay screenshots in the brief box or brand kit and I'll redo the keyframes.", action: "replan" });
  if (!(inputs.pages ?? []).some((p) => p.ok) && !/https?:\/\//.test(brief))
    out.push({ text: "game details come from the brief only, because no store link was given.", send: "Paste the Play Store or App Store link and I'll re-plan with the listing.", action: "replan" });
  if (approved && critic?.music_failed && !critic.music_url)
    out.push({ text: "a stock music bed was used, because the music model was busy.", send: "Re-render later and I'll try the music model again.", action: "rerender" });
  return out;
}
