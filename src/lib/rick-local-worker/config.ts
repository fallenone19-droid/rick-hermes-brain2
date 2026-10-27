/**
 * Local workers: a coding agent on this PC thinking with a model on rick-3090 (pilot step 3a, Michael approved 2026-10-26).
 * Everything here ships OFF: RICK_LOCAL_WORKERS.json in the Hermes folder must say "enabled": true.
 */
import fs from "node:fs";
import path from "node:path";

export type LocalWorkerConfig = {
  enabled: boolean;
  /** At most this many attempts on ONE task per calendar day (America/New_York); then the lane moves on to other tasks. There is no limit on launches overall (they cost nothing). */
  maxAttemptsPerTaskPerDay: number;
  /** Local jobs may keep the 3090 busy at most this share of the time (percent, over the last `shareWindowMinutes`); the data factory gets the rest. */
  gpuSharePercent: number;
  shareWindowMinutes: number;
  /** Jobs running at the same time. */
  concurrency: number;
  /** A task is local only when its roadmap item or title contains one of these. Anything touching loop, security, gates or installers is never local, tagged or not. */
  allowTags: string[];
  /** Which coding agent. Aider first: on the first toy comparison (2026-10-26) it got 9 of 9 right and mini-swe-agent 5 of 9. */
  agent: "aider" | "mini-swe-agent";
  model: string;
  apiBase: string;
  stepLimit: number;
  /** GPT-OSS thinks before it answers; on "medium" it sometimes spends the whole reply on thinking and sends no action. */
  reasoningEffort: "low" | "medium" | "high";
  /** Longest single reply in tokens. */
  maxTokens: number;
  maxMinutes: number;
  maxAddedLines: number;
  /** How many times the pre-check's failures are handed back to the agent before the job is given up. */
  fixRounds: number;
  /** This many local failures in a row on one task hand it to Claude Code; 0 = never (practice tasks just try again tomorrow). */
  escalateAfter: number;
  timezone: string;
};

export const LOCAL_WORKER_DEFAULTS: LocalWorkerConfig = {
  enabled: false,
  maxAttemptsPerTaskPerDay: 3,
  gpuSharePercent: 50,
  shareWindowMinutes: 120,
  concurrency: 1,
  allowTags: ["demo-site", "test-first"],
  agent: "aider",
  model: "ollama_chat/gpt-oss-20b-q",
  apiBase: "http://100.66.64.8:11434",
  stepLimit: 30,
  reasoningEffort: "low",
  maxTokens: 4096,
  maxMinutes: 45,
  maxAddedLines: 400,
  fixRounds: 2,
  escalateAfter: 0,
  timezone: "America/New_York",
};

export const localWorkersDir = (hermesHome: string) => path.join(hermesHome, "rick-local-workers");

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.floor(v) : d);

/** Reads RICK_LOCAL_WORKERS.json; a missing or broken file means the defaults, which are OFF. Only `enabled: true` turns it on. */
export function readLocalWorkerConfig(hermesHome: string): LocalWorkerConfig {
  let raw: Partial<LocalWorkerConfig> & Record<string, unknown>;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(hermesHome, "RICK_LOCAL_WORKERS.json"), "utf8").replace(/^﻿/, ""));
  } catch {
    return { ...LOCAL_WORKER_DEFAULTS };
  }
  const d = LOCAL_WORKER_DEFAULTS;
  return {
    enabled: raw.enabled === true,
    // an old `dailyCap` line in the file is ignored: launches are no longer capped, attempts per task and the GPU share are
    maxAttemptsPerTaskPerDay: num(raw.maxAttemptsPerTaskPerDay, 1, 10, d.maxAttemptsPerTaskPerDay),
    gpuSharePercent: num(raw.gpuSharePercent, 10, 100, d.gpuSharePercent),
    shareWindowMinutes: num(raw.shareWindowMinutes, 30, 720, d.shareWindowMinutes),
    concurrency: num(raw.concurrency, 1, 1, d.concurrency),
    allowTags: Array.isArray(raw.allowTags) ? raw.allowTags.filter((t): t is string => typeof t === "string" && t.trim().length > 1).map((t) => t.trim().toLowerCase()) : d.allowTags,
    agent: raw.agent === "mini-swe-agent" ? "mini-swe-agent" : "aider",
    model: typeof raw.model === "string" && /^[\w./:-]+$/.test(raw.model) ? raw.model : d.model,
    apiBase: typeof raw.apiBase === "string" && /^http:\/\/(100\.\d+\.\d+\.\d+|127\.0\.0\.1|localhost)(:\d+)?$/.test(raw.apiBase) ? raw.apiBase : d.apiBase,
    stepLimit: num(raw.stepLimit, 3, 100, d.stepLimit),
    reasoningEffort: raw.reasoningEffort === "medium" || raw.reasoningEffort === "high" ? raw.reasoningEffort : "low",
    maxTokens: num(raw.maxTokens, 256, 16384, d.maxTokens),
    // at most 45: the last start is 21:10, so a job that runs its full time is over before the factory takes the GPU at 22:00
    maxMinutes: num(raw.maxMinutes, 2, 45, d.maxMinutes),
    maxAddedLines: num(raw.maxAddedLines, 20, 2000, d.maxAddedLines),
    fixRounds: num(raw.fixRounds, 0, 4, d.fixRounds),
    escalateAfter: num(raw.escalateAfter, 0, 5, d.escalateAfter),
    timezone: typeof raw.timezone === "string" && /^[A-Za-z_]+\/[A-Za-z_]+$/.test(raw.timezone) ? raw.timezone : d.timezone,
  };
}
