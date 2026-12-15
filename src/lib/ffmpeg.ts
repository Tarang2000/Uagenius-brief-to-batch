// FFmpeg helpers. Deterministic assembly: no model decides timing, layout or loudness.
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpegStatic from "ffmpeg-static";

export function ffmpegPath(): string {
  const p = process.env.FFMPEG_PATH || (ffmpegStatic as unknown as string);
  if (!p) throw new Error("ffmpeg binary not found");
  return p;
}

export function assetPath(...p: string[]) {
  return path.join(process.cwd(), "assets", ...p);
}

export async function run(args: string[], timeoutMs = 240_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath(), ["-hide_banner", "-y", ...args]);
    let err = "";
    proc.stderr.on("data", (d) => (err += d.toString()));
    const t = setTimeout(() => { proc.kill("SIGKILL"); reject(new Error("ffmpeg timeout")); }, timeoutMs);
    proc.on("close", (code) => {
      clearTimeout(t);
      if (code === 0) resolve(err); else reject(new Error(`ffmpeg exited ${code}: ${err.slice(-1200)}`));
    });
  });
}

export async function tmpDir(prefix = "ua-") {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix));
}

// Duration in seconds, read from ffmpeg's own probe output.
export async function probeDuration(file: string): Promise<number> {
  const out = await new Promise<string>((resolve) => {
    const proc = spawn(ffmpegPath(), ["-hide_banner", "-i", file]);
    let err = "";
    proc.stderr.on("data", (d) => (err += d.toString()));
    proc.on("close", () => resolve(err));
  });
  const m = out.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

// Fallback clip: slow push-in on the keyframe when every video model fails.
export async function kenBurns(imageFile: string, outFile: string, duration: number, w: number, h: number) {
  const frames = Math.round(duration * 30);
  await run([
    "-loop", "1", "-i", imageFile,
    "-vf", `scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase,crop=${w * 2}:${h * 2},zoompan=z='min(zoom+0.0012,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${w}x${h}:fps=30,format=yuv420p`,
    "-t", String(duration), "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-an", outFile,
  ]);
}

export async function frameAt(file: string, t: number, outFile: string) {
  await run(["-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", outFile]);
}

// ffmpeg filter strings need these escaped.
export function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'").replace(/,/g, "\\,");
}

export function wrap(text: string, maxChars: number) {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    if ((line + " " + w).trim().length > maxChars) { if (line) out.push(line); line = w; }
    else line = (line + " " + w).trim();
  }
  if (line) out.push(line);
  return out.join("\n");
}
