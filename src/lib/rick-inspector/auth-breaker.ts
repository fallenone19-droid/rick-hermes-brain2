/**
 * "Inspector ready" used to mean "claude --version ran and a login FILE exists". The file was there for hours after the login had
 * expired, so Health said ready while every inspection failed and a doomed background job was started on every pass.
 *
 * Ready now means: one cheap AUTHENTICATED Claude call worked in this (scheduled) environment within the last 5 minutes. A failure
 * overwrites the answer at once. After 3 auth failures in a row the circuit opens: no inspections are started (nothing passes
 * uninspected, builds continue) and a real probe is tried again after 1, 5, 15, 30 minutes. The circuit closes only on a real probe
 * success. One alert when it opens, one when it closes; never one per pass. The state lives in a file the checked thing cannot edit.
 */
import fs from "node:fs";
import path from "node:path";
import { inspectorDir } from "./store";

export const READY_FRESH_MS = 5 * 60_000;
export const BREAKER_OPEN_AFTER = 3;
export const PROBE_BACKOFF_MINUTES = [1, 5, 15, 30] as const;

export type ProbeResult = { ok: true } | { ok: false; reason: "NOT_SIGNED_IN" | "LIMIT" | "ERROR"; detail: string };

export type Breaker = {
  state: "closed" | "open";
  consecutiveAuthFailures: number;
  openedAt: string | null;
  nextProbeAt: string | null;
  probeAttempts: number;
  lastProbeAt: string | null;
  lastProbeOk: boolean | null;
  lastReason: string | null;
  alerted: boolean;
};

export type LoginCheck = { ready: boolean; line: string; transition: "none" | "lost" | "recovered"; breaker: Breaker };

const file = (hermesHome: string) => path.join(inspectorDir(hermesHome), "breaker.json");
const fresh = (): Breaker => ({ state: "closed", consecutiveAuthFailures: 0, openedAt: null, nextProbeAt: null, probeAttempts: 0, lastProbeAt: null, lastProbeOk: null, lastReason: null, alerted: false });

export function readBreaker(hermesHome: string): Breaker {
  try {
    return { ...fresh(), ...(JSON.parse(fs.readFileSync(file(hermesHome), "utf8")) as Partial<Breaker>) };
  } catch {
    return fresh();
  }
}

function writeBreaker(hermesHome: string, b: Breaker): void {
  fs.mkdirSync(path.dirname(file(hermesHome)), { recursive: true });
  const tmp = `${file(hermesHome)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(b, null, 1)}\n`, "utf8");
  fs.renameSync(tmp, file(hermesHome));
}

/** Pure, read-only: may an inspection be STARTED now? Used where a job would be spawned; it never probes. */
export function loginGate(hermesHome: string, now: Date = new Date()): { ready: boolean; detail: string } {
  const b = readBreaker(hermesHome);
  if (b.state === "open") return { ready: false, detail: `the Claude login is lost (circuit open since ${b.openedAt}); the next check is ${b.nextProbeAt}` };
  if (b.lastProbeOk === false) return { ready: false, detail: `the last Claude login check failed (${b.lastReason ?? "unknown"})` };
  if (b.lastProbeOk === true && b.lastProbeAt && now.getTime() - Date.parse(b.lastProbeAt) > 3 * READY_FRESH_MS) return { ready: false, detail: "the Claude login has not been checked recently" };
  return { ready: true, detail: "ok" };
}

/** Once per doctor pass. `probe` makes one real, cheap, authenticated Claude call. */
export async function checkInspectorLogin(opts: { hermesHome: string; probe: () => Promise<ProbeResult>; now?: Date }): Promise<LoginCheck> {
  const now = opts.now ?? new Date();
  const b = readBreaker(opts.hermesHome);
  const t = now.getTime();

  if (b.state === "closed" && b.lastProbeOk === true && b.lastProbeAt && t - Date.parse(b.lastProbeAt) < READY_FRESH_MS) {
    return { ready: true, line: `Inspector ready (an authenticated Claude call worked at ${b.lastProbeAt}).`, transition: "none", breaker: b };
  }
  if (b.state === "open" && b.nextProbeAt && t < Date.parse(b.nextProbeAt)) {
    return { ready: false, line: `Inspector blind: the Claude login is lost. No inspections start; builds continue. Next login check ${b.nextProbeAt}.`, transition: "none", breaker: b };
  }

  let result: ProbeResult;
  try {
    result = await opts.probe();
  } catch (e) {
    result = { ok: false, reason: "ERROR", detail: e instanceof Error ? e.message.slice(0, 160) : String(e).slice(0, 160) };
  }
  b.lastProbeAt = now.toISOString();

  if (result.ok) {
    const recovered = b.state === "open" || b.alerted;
    Object.assign(b, fresh(), { lastProbeAt: now.toISOString(), lastProbeOk: true });
    writeBreaker(opts.hermesHome, b);
    return { ready: true, line: recovered ? "Inspector ready again: an authenticated Claude call worked, the circuit is closed." : `Inspector ready (an authenticated Claude call worked at ${b.lastProbeAt}).`, transition: recovered ? "recovered" : "none", breaker: b };
  }

  b.lastProbeOk = false;
  b.lastReason = `${result.reason}: ${result.detail}`.slice(0, 240);
  let transition: LoginCheck["transition"] = "none";
  if (result.reason === "NOT_SIGNED_IN") {
    b.consecutiveAuthFailures += 1;
    if (b.state === "open" || b.consecutiveAuthFailures >= BREAKER_OPEN_AFTER) {
      if (b.state !== "open") {
        b.state = "open";
        b.openedAt = now.toISOString();
        b.probeAttempts = 0;
      }
      b.probeAttempts += 1;
      b.nextProbeAt = new Date(t + PROBE_BACKOFF_MINUTES[Math.min(b.probeAttempts - 1, PROBE_BACKOFF_MINUTES.length - 1)] * 60_000).toISOString();
      if (!b.alerted) {
        b.alerted = true;
        transition = "lost";
      }
    }
  }
  writeBreaker(opts.hermesHome, b);
  const why = result.reason === "NOT_SIGNED_IN" ? "the Claude login is not working" : result.reason === "LIMIT" ? "the Claude limit is reached" : "the Claude check failed";
  return { ready: false, line: `Inspector blind: ${why} (${result.detail.slice(0, 100)}). Nothing passes without inspection; builds continue.${b.state === "open" ? ` Next login check ${b.nextProbeAt}.` : ""}`, transition, breaker: b };
}
