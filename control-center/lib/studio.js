/**
 * Rick Studio inside the Command Center (Michael 2026-10-16): a Create panel, a queue and a gallery.
 * This file is the Command Center's half of one shared contract: a folder of job files, one JSON file per job.
 * The Rick Studio side (rick-studio repo, packages/rick-control, queue-runner) picks jobs up, runs the pipeline
 * (draft, score, final, upscale/interpolate) and writes the result back into the same file.
 *
 *   <studio dir>/queue/<id>.json    the job (status: waiting_for_gpu | queued | running | done | failed)
 *   <studio dir>/out/               finished files (only files inside this folder can be downloaded)
 *   <studio dir>/GPU_READY          created when the 3090 PC can generate; until then jobs wait
 *
 * Personal mode: everything Michael makes for himself stays private. Nothing here publishes, posts or lists anything;
 * going public is a separate RED gate somewhere else.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

export const STUDIO_KINDS = ["video", "image"];
export const STUDIO_MODES = ["quick", "best"];
export const PROMPT_MAX = 800;
export const VIDEO_SECONDS_MAX = 10;

/** Sizes are multiples of 16 (the video model needs that). */
export const STUDIO_SIZES = {
  video: {
    landscape: { width: 1280, height: 704, label: "Landscape 16:9" },
    portrait: { width: 704, height: 1280, label: "Portrait 9:16" },
    square: { width: 768, height: 768, label: "Square" },
  },
  image: {
    square: { width: 1024, height: 1024, label: "Square" },
    landscape: { width: 1344, height: 768, label: "Landscape" },
    portrait: { width: 768, height: 1344, label: "Portrait" },
  },
};

const SECRET_LIKE = /(sk-[A-Za-z0-9]{16,}|api[_-]?key\s*[:=]|password\s*[:=]|BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,})/i;

export function studioDir(env = process.env) {
  if (env.RICK_STUDIO_DIR) return path.resolve(env.RICK_STUDIO_DIR);
  const base = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "/mnt/c/Users/falle/AppData/Local/hermes";
  return path.join(base, "rick-studio");
}
export const queueDir = (env = process.env) => path.join(studioDir(env), "queue");
export const outDir = (env = process.env) => path.join(studioDir(env), "out");

/** Can generation run now? Not until the dual-3090 PC exists (Michael sets RICK_STUDIO_GPU_READY=1 or creates GPU_READY). */
export function gpuStatus(env = process.env) {
  if (env.RICK_STUDIO_GPU_READY === "1" || existsSync(path.join(studioDir(env), "GPU_READY"))) {
    return { ready: true, text: "Ready: generation runs on this PC's GPUs." };
  }
  return { ready: false, text: "Waiting for GPU: requests are saved and run as soon as the 3090 PC is ready. You can still edit in Rick Studio." };
}

function clean(value, max) {
  return String(value ?? "").replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Chat requests: "make me a 5-second video of a fox in snow", "make an image of a red barn",
 * "create a quick video of ...", "generate me a best-quality image of ...". Anything else is ordinary talk.
 */
export function parseStudioRequest(text) {
  const t = String(text ?? "").trim();
  if (!t || t.length > 1200 || /\bdo not\b/i.test(t)) return null;
  const m = t.match(
    /^(?:please\s+)?(?:can you\s+)?(?:make|create|generate|render)\s+(?:me\s+)?(?:an?\s+|one\s+)?(?:(quick|draft|best|high[- ]quality)\s+)?(?:(\d{1,2})[-\s]?(?:seconds?|secs?|s)\s+)?(?:(quick|draft|best|high[- ]quality)\s+)?(video|clip|image|picture|photo)\s+(?:of|showing|about|with)\s+(.{3,})$/i,
  );
  if (!m) return null;
  const modeWord = (m[1] || m[3] || "").toLowerCase();
  const kind = /^(video|clip)$/i.test(m[4]) ? "video" : "image";
  return {
    kind,
    mode: /^(best|high)/.test(modeWord) ? "best" : "quick",
    seconds: m[2] ? Math.min(VIDEO_SECONDS_MAX, Math.max(1, Number(m[2]))) : undefined,
    prompt: clean(m[5].replace(/[.!?]+$/, ""), PROMPT_MAX),
  };
}

function writeJob(env, job) {
  const dir = queueDir(env);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${job.id}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(job, null, 2));
  renameSync(tmp, file);
}

/** @returns {{ok: true, job: object} | {ok: false, error: string}} */
export function createStudioJob(input = {}, env = process.env, now = new Date()) {
  const kind = STUDIO_KINDS.includes(input.kind) ? input.kind : null;
  if (!kind) return { ok: false, error: "Pick Video or Image." };
  const prompt = clean(input.prompt, PROMPT_MAX);
  if (prompt.length < 3) return { ok: false, error: "Describe what you want (at least a few words)." };
  if (SECRET_LIKE.test(prompt)) return { ok: false, error: "That text looks like a password or key. Remove it and try again." };
  const mode = STUDIO_MODES.includes(input.mode) ? input.mode : "quick";
  const sizes = STUDIO_SIZES[kind];
  const sizeKey = sizes[input.size] ? input.size : kind === "video" ? "landscape" : "square";
  const size = sizes[sizeKey];
  let seconds;
  if (kind === "video") {
    seconds = Number(input.seconds ?? 5);
    if (!Number.isFinite(seconds)) seconds = 5;
    seconds = Math.min(VIDEO_SECONDS_MAX, Math.max(1, Math.round(seconds * 10) / 10));
  }
  const gpu = gpuStatus(env);
  const job = {
    id: `sj_${randomBytes(6).toString("hex")}`,
    kind,
    prompt,
    mode,
    size: sizeKey,
    width: size.width,
    height: size.height,
    ...(seconds !== undefined ? { seconds } : {}),
    personal: true,
    requestedBy: ["michael", "chat", "rick"].includes(input.requestedBy) ? input.requestedBy : "michael",
    status: gpu.ready ? "queued" : "waiting_for_gpu",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    result: null,
    error: null,
  };
  writeJob(env, job);
  return { ok: true, job };
}

export function listStudioJobs(env = process.env) {
  const dir = queueDir(env);
  if (!existsSync(dir)) return [];
  const jobs = [];
  for (const name of readdirSync(dir)) {
    if (!/^sj_[0-9a-f]{12}\.json$/.test(name)) continue;
    try {
      jobs.push(JSON.parse(readFileSync(path.join(dir, name), "utf8")));
    } catch {
      /* a half-written or damaged file is skipped, never fatal */
    }
  }
  return jobs.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function getStudioJob(id, env = process.env) {
  if (!/^sj_[0-9a-f]{12}$/.test(String(id))) return null;
  return listStudioJobs(env).find((j) => j.id === id) || null;
}

/** The file for a finished job, only if it really sits inside the studio out folder. */
export function studioResultFile(id, env = process.env) {
  const job = getStudioJob(id, env);
  const p = job?.status === "done" ? job.result?.path : null;
  if (!p || typeof p !== "string") return null;
  const root = path.resolve(outDir(env));
  const resolved = path.resolve(p);
  if (!resolved.startsWith(root + path.sep)) return null;
  try {
    if (!statSync(resolved).isFile()) return null;
  } catch {
    return null;
  }
  return { path: resolved, name: path.basename(resolved), mock: Boolean(job.result?.mock), job };
}

export function studioGallery(env = process.env) {
  return listStudioJobs(env).filter((j) => j.status === "done" && studioResultFile(j.id, env));
}

export const STATUS_TEXT = {
  waiting_for_gpu: "Waiting for GPU",
  queued: "In line",
  running: "Making it now",
  done: "Done",
  failed: "Did not work",
};

/** The one sentence Rick says in chat after queuing a request. */
export function studioChatReply(job, env = process.env) {
  const what = job.kind === "video" ? `${job.seconds}-second video` : "image";
  const how = job.mode === "best" ? "best quality (full pipeline)" : "quick (draft)";
  const when = gpuStatus(env).ready
    ? "It is in line and will show up in the Studio tab when it is done."
    : "The GPU PC is not ready yet, so it is saved as 'waiting for GPU' and will run as soon as it is. It is private to you and never published.";
  return `Queued a ${what}, ${how}: "${job.prompt}" (${job.id}). ${when} Open Studio in the Command Center to see it.`;
}
