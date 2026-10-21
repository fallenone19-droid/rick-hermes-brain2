/**
 * Auto-revert, the safe way (Michael 2026-10-19): when a landing seems to have broken Rick, Rick PREPARES the revert (a branch with the revert commit and a pull
 * request) and sends it through the normal gate, so Michael gets an urgent one-tap approval. Rick never merges or reverts anything by itself.
 *
 * Signals (any one, and only while fresh):
 *   - the watchdog's note rick-loop-doctor/breakage.json: the newest loop code did not parse ("syntax", with the files), or the doctor failed
 *     three passes in a row ("fail-streak");
 *   - Michael's request file RICK_REVERT_REQUEST.json: {"pr": 803, "reason": "..."} (one tap from the app writes it).
 * The culprit is picked by pure rules (pickCulprit); the git work is done by `prepareRevert` through an injected runner so it is tested without a repository.
 */
import fs from "node:fs";
import path from "node:path";

export type Signal = { kind: "syntax" | "fail-streak" | "requested"; detail: string; files?: string[]; pr?: number; at: string };
export type Landing = { sha: string; subject: string; landedAt: string; files: string[] };
export type Culprit = { pr: number; sha: string; subject: string; landedAt: string; why: string };

export const SIGNAL_FRESH_MINUTES = 60;
export const LANDING_WINDOW_MINUTES = 120;
export const MAX_REVERTS_PER_DAY = 2;

/** The pull request number a squash commit carries in its subject: "Title (#803)". */
export function prOfSubject(subject: string): number | null {
  const m = /\(#(\d+)\)\s*$/.exec(subject.trim());
  return m ? Number(m[1]) : null;
}

const minutesBetween = (a: string, b: Date) => (b.getTime() - Date.parse(a)) / 60_000;

/** Pure. Which landing most probably broke Rick, or null. Never a revert commit, never one older than the window, and for "syntax" only one that touched a bad file. */
export function pickCulprit(opts: { signal: Signal; landings: readonly Landing[]; now: Date }): Culprit | null {
  const { signal, now } = opts;
  if (!Number.isFinite(Date.parse(signal.at)) || minutesBetween(signal.at, now) > SIGNAL_FRESH_MINUTES) return null;
  const candidates = opts.landings
    .filter((l) => prOfSubject(l.subject) != null && !/^revert\b/i.test(l.subject.trim()) && minutesBetween(l.landedAt, now) <= LANDING_WINDOW_MINUTES && Date.parse(l.landedAt) <= now.getTime())
    .sort((a, b) => Date.parse(b.landedAt) - Date.parse(a.landedAt));
  if (signal.kind === "requested") {
    // Michael named the pull request: any landing of it that is still on main, whatever its age.
    const named = opts.landings.find((l) => prOfSubject(l.subject) === signal.pr && !/^revert\b/i.test(l.subject.trim()));
    return named ? { pr: signal.pr!, sha: named.sha, subject: named.subject, landedAt: named.landedAt, why: `Michael asked for it${signal.detail ? `: ${signal.detail}` : ""}` } : null;
  }
  let pick: Landing | undefined;
  let why = "";
  if (signal.kind === "syntax") {
    const bad = (signal.files ?? []).map((f) => f.trim()).filter(Boolean);
    pick = candidates.find((l) => l.files.some((f) => bad.includes(f)));
    why = `the newest loop code did not parse (${bad.join(", ") || "unknown file"}) and this landing changed it`;
  } else {
    pick = candidates[0];
    why = `the doctor failed three passes in a row after this landing`;
  }
  return pick ? { pr: prOfSubject(pick.subject)!, sha: pick.sha, subject: pick.subject, landedAt: pick.landedAt, why } : null;
}

export type RevertState = { reverts: Array<{ pr: number; at: string; revertPr: number | null; status: "prepared" | "conflict" | "failed" | "gated"; /** The branch, kept so the gate can be retried while the Inspector is still checking. */ branch?: string }>; };

export function readRevertState(file: string): RevertState {
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8")) as RevertState;
    return Array.isArray(j.reverts) ? j : { reverts: [] };
  } catch {
    return { reverts: [] };
  }
}

/** Pure. May a revert of this pull request be prepared now? Once per pull request (a conflict or a failure is told to a person once, not retried every pass) and at most MAX_REVERTS_PER_DAY a day. */
export function mayPrepare(state: RevertState, pr: number, now: Date): { ok: boolean; why: string } {
  if (state.reverts.some((r) => r.pr === pr)) return { ok: false, why: `a revert of pull request ${pr} was already prepared or tried` };
  const today = state.reverts.filter((r) => now.getTime() - Date.parse(r.at) < 24 * 3_600_000).length;
  return today >= MAX_REVERTS_PER_DAY ? { ok: false, why: `${MAX_REVERTS_PER_DAY} reverts were already prepared in the last 24 hours` } : { ok: true, why: "" };
}

export const revertBranch = (pr: number) => `rick/revert-pr-${pr}`;
export const revertTitle = (c: Culprit) => `Revert pull request ${c.pr}: ${c.subject.replace(/\s*\(#\d+\)\s*$/, "").slice(0, 80)}`;
export function revertBody(c: Culprit): string {
  return [
    "## Files in this PR",
    "| Path | Why it is part of the task |",
    "|---|---|",
    "| (the files pull request " + c.pr + " changed) | undone by the revert commit |",
    "",
    `## Why (prepared by Rick, needs Michael)`,
    `Rick thinks pull request ${c.pr} broke him: ${c.why}. This pull request undoes exactly that landing (commit ${c.sha.slice(0, 8)}).`,
    "",
    "## What happens next",
    "It goes through the Inspector and the Supervisor like any change, and Michael gets an urgent approval. Nothing is reverted until Michael approves it.",
  ].join("\n");
}

export type Runner = (cmd: string, args: string[], opts?: { cwd?: string }) => { ok: boolean; out: string };

/**
 * The git work, in a throwaway worktree off origin/main: revert the commit, push the branch. A conflict is aborted and reported ("conflict"), never forced.
 * Returns the branch on success.
 */
export function prepareRevert(opts: { repo: string; culprit: Culprit; run: Runner; workDir: string }): { status: "prepared" | "conflict" | "failed"; branch: string; detail: string } {
  const { repo, culprit: c, run, workDir } = opts;
  const branch = revertBranch(c.pr);
  const git = (args: string[], cwd = repo) => run("git", args, { cwd });
  const fetched = git(["fetch", "origin", "main", "--quiet"]);
  if (!fetched.ok) return { status: "failed", branch, detail: "could not fetch origin main" };
  // The commit must still be on main (not already reverted by someone) and the branch name must be free.
  if (!git(["merge-base", "--is-ancestor", c.sha, "origin/main"]).ok) return { status: "failed", branch, detail: "that commit is not on main (already reverted or replaced)" };
  git(["worktree", "remove", "--force", workDir]);
  const added = git(["worktree", "add", "-B", branch, workDir, "origin/main"]);
  if (!added.ok) return { status: "failed", branch, detail: "could not make the throwaway copy" };
  try {
    // A landing is a MERGE commit (the merger lands with a merge commit); git refuses to revert one without saying which side is main ("-m 1" = the first parent).
    // This was missing on 2026-10-20 (pull request 870): the revert failed at once and was reported as a conflict that did not exist.
    const parents = run("git", ["rev-list", "--parents", "-n", "1", c.sha], { cwd: repo });
    const isMerge = parents.ok && parents.out.trim().split(/\s+/).length > 2;
    const rev = run("git", ["-c", "user.name=Rick Loop", "-c", "user.email=rick-loop@local", "revert", "--no-edit", ...(isMerge ? ["-m", "1"] : []), c.sha], { cwd: workDir });
    if (!rev.ok) {
      // Only a real conflict (files left unmerged) is called one; any other refusal says what git said, so a person is not sent to look for a later landing that is not there.
      const unmerged = run("git", ["diff", "--name-only", "--diff-filter=U"], { cwd: workDir });
      run("git", ["revert", "--abort"], { cwd: workDir });
      if (unmerged.ok && unmerged.out.trim()) return { status: "conflict", branch, detail: "the revert does not apply cleanly on main (a later landing touched the same lines): a person must do it" };
      return { status: "failed", branch, detail: `git could not revert it: ${rev.out.replace(/\s+/g, " ").trim().slice(0, 160) || "no reason given"}` };
    }
    const pushed = run("git", ["push", "origin", `${branch}:${branch}`], { cwd: workDir });
    return pushed.ok ? { status: "prepared", branch, detail: "revert commit pushed" } : { status: "failed", branch, detail: "could not push the branch" };
  } finally {
    git(["worktree", "remove", "--force", workDir]);
  }
}

/** The recent landings on origin/main (newest first, first-parent squash commits) with the files each changed. */
export function readLandings(run: Runner, repo: string, limit = 15): Landing[] {
  const log = run("git", ["log", "origin/main", "--first-parent", `-n${limit}`, "--format=%H%x1f%cI%x1f%s"], { cwd: repo });
  if (!log.ok) return [];
  const out: Landing[] = [];
  for (const line of log.out.split("\n").filter(Boolean)) {
    const [sha, landedAt, subject] = line.split("\x1f");
    if (!sha || !landedAt || subject == null) continue;
    // `-m --first-parent` also lists a merge commit's files (plain `git show` prints nothing for a merge).
    const files = run("git", ["show", "--name-only", "--format=", "-m", "--first-parent", sha], { cwd: repo });
    out.push({ sha, landedAt, subject, files: files.ok ? files.out.split("\n").map((f) => f.trim()).filter(Boolean) : [] });
  }
  return out;
}

const readJson = (file: string): Record<string, unknown> | null => { try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return null; } };

/** The fresh, unhandled signals: the watchdog's breakage note and Michael's request. Handled ones carry `handled_at` and are skipped. */
export function readSignals(hermes: string, logDir: string): Array<{ signal: Signal; file: string }> {
  const out: Array<{ signal: Signal; file: string }> = [];
  const b = path.join(logDir, "breakage.json");
  const bj = readJson(b);
  if (bj && !bj.handled_at && (bj.kind === "syntax" || bj.kind === "fail-streak") && typeof bj.at === "string") out.push({ file: b, signal: { kind: bj.kind, detail: String(bj.detail || ""), files: Array.isArray(bj.files) ? bj.files.map(String) : [], at: bj.at } });
  const r = path.join(hermes, "RICK_REVERT_REQUEST.json");
  const rj = readJson(r);
  if (rj && !rj.handled_at && typeof rj.pr === "number" && Number.isInteger(rj.pr) && rj.pr > 0) out.push({ file: r, signal: { kind: "requested", detail: String(rj.reason || ""), pr: rj.pr, at: typeof rj.at === "string" ? rj.at : new Date(fs.statSync(r).mtimeMs).toISOString() } });
  return out;
}

function markHandled(file: string, note: string, now: Date): void {
  try {
    const j = readJson(file) ?? {};
    fs.writeFileSync(file, `${JSON.stringify({ ...j, handled_at: now.toISOString(), handled_note: note }, null, 1)}\n`, "utf8");
  } catch { /* the signal then goes stale by itself (SIGNAL_FRESH_MINUTES) */ }
}

export type StepDeps = {
  hermes: string;
  logDir: string;
  repo: string;
  now: Date;
  run: Runner;
  workDir: string;
  /** Opens the pull request and returns its number, or null. */
  createPr: (branch: string, title: string, body: string) => number | null;
  /**
   * Sends the pull request through the normal Inspector + Supervisor gate (the same call as `--gate-pr`).
   * "gated": a gate was published (Michael gets the approval). "queued": the Inspector or Supervisor is not done yet (try again next pass). "failed": it will not be gated (detail says why).
   */
  gate: (pr: number, branch: string, item: string) => Promise<{ state: "gated" | "queued" | "failed"; detail: string }>;
  /** Urgent message to Michael for the cases where no gate (and so no approval push) will follow. */
  tell: (message: string) => Promise<void>;
  say: (line: string) => void;
};

/** A revert pull request that is prepared but not gated yet (the Inspector was still checking) is sent to the gate again each pass, for up to 48 hours. */
async function retryPendingGates(deps: StepDeps, stateFile: string): Promise<void> {
  const state = readRevertState(stateFile);
  let changed = false;
  for (const r of state.reverts) {
    if (r.status !== "prepared" || r.revertPr == null || !r.branch) continue;
    if (deps.now.getTime() - Date.parse(r.at) > 48 * 3_600_000) { r.status = "failed"; changed = true; deps.say(`The revert of pull request ${r.pr} (pull request ${r.revertPr}) was never gated in 48 hours; it is left for a person.`); await deps.tell(`The revert Rick prepared for pull request ${r.pr} (pull request ${r.revertPr}) could not be gated in 48 hours. Ask Claude Code.`); continue; }
    let res: { state: "gated" | "queued" | "failed"; detail: string };
    try { res = await deps.gate(r.revertPr, r.branch, `loop-revert-pr-${r.pr}`); } catch (e) { res = { state: "queued", detail: e instanceof Error ? e.message.slice(0, 120) : "error" }; }
    if (res.state === "gated") { r.status = "gated"; changed = true; deps.say(`The revert of pull request ${r.pr} (pull request ${r.revertPr}) is gated: its approval is waiting for Michael.`); }
    else if (res.state === "failed") { r.status = "failed"; changed = true; deps.say(`The revert of pull request ${r.pr} (pull request ${r.revertPr}) will not be gated: ${res.detail}.`); await deps.tell(`The revert Rick prepared for pull request ${r.pr} (pull request ${r.revertPr}) did not pass its checks: ${res.detail}. Ask Claude Code.`); }
  }
  if (changed) fs.writeFileSync(stateFile, `${JSON.stringify(state, null, 1)}\n`, "utf8");
}

/** One doctor pass of the auto-revert. Never merges, never forces, never throws; at most one revert prepared per pass. */
export async function runAutoRevertStep(deps: StepDeps): Promise<{ handled: number; prepared: number }> {
  const stateFile = path.join(deps.logDir, "auto-revert.json");
  await retryPendingGates(deps, stateFile);
  const signals = readSignals(deps.hermes, deps.logDir);
  let handled = 0;
  let prepared = 0;
  for (const { signal, file } of signals) {
    handled += 1;
    const landings = readLandings(deps.run, deps.repo);
    const culprit = pickCulprit({ signal, landings, now: deps.now });
    if (!culprit) {
      deps.say(`A breakage signal arrived (${signal.kind}: ${signal.detail || "no detail"}) but no landing on main in the last ${LANDING_WINDOW_MINUTES} minutes matches it, so no revert was prepared.`);
      markHandled(file, "no matching landing", deps.now);
      continue;
    }
    const state = readRevertState(stateFile);
    const may = mayPrepare(state, culprit.pr, deps.now);
    if (!may.ok) {
      deps.say(`Pull request ${culprit.pr} looks like the cause (${culprit.why}), but ${may.why}.`);
      markHandled(file, may.why, deps.now);
      continue;
    }
    if (prepared >= 1) break; // one per pass; the next pass takes the next signal
    const res = prepareRevert({ repo: deps.repo, culprit, run: deps.run, workDir: deps.workDir });
    const entry: RevertState["reverts"][number] = { pr: culprit.pr, at: deps.now.toISOString(), revertPr: null, status: res.status };
    if (res.status !== "prepared") {
      fs.writeFileSync(stateFile, `${JSON.stringify({ reverts: [...state.reverts, entry] }, null, 1)}\n`, "utf8");
      deps.say(`Pull request ${culprit.pr} looks like the cause (${culprit.why}), but the revert could not be prepared: ${res.detail}.`);
      await deps.tell(`Rick thinks pull request ${culprit.pr} broke him (${culprit.why}) but could not prepare the revert: ${res.detail}. Ask Claude Code to look.`);
      markHandled(file, res.detail, deps.now);
      continue;
    }
    const prNo = deps.createPr(res.branch, revertTitle(culprit), revertBody(culprit));
    entry.revertPr = prNo;
    if (prNo == null) {
      entry.status = "failed";
      fs.writeFileSync(stateFile, `${JSON.stringify({ reverts: [...state.reverts, entry] }, null, 1)}\n`, "utf8");
      deps.say(`The revert branch for pull request ${culprit.pr} was pushed (${res.branch}) but its pull request could not be opened.`);
      await deps.tell(`Rick prepared the revert branch ${res.branch} for pull request ${culprit.pr} but could not open its pull request. Ask Claude Code.`);
      markHandled(file, "pull request not opened", deps.now);
      continue;
    }
    prepared += 1;
    entry.branch = res.branch;
    let gateRes: { state: "gated" | "queued" | "failed"; detail: string };
    try { gateRes = await deps.gate(prNo, res.branch, `loop-revert-pr-${culprit.pr}`); } catch (e) { gateRes = { state: "queued", detail: e instanceof Error ? e.message.slice(0, 120) : "error" }; }
    entry.status = gateRes.state === "gated" ? "gated" : gateRes.state === "failed" ? "failed" : "prepared";
    fs.writeFileSync(stateFile, `${JSON.stringify({ reverts: [...state.reverts, entry] }, null, 1)}\n`, "utf8");
    const when = gateRes.state === "gated" ? "; its approval is waiting for Michael" : gateRes.state === "queued" ? `; it is not gated yet (${gateRes.detail || "the Inspector is checking"}), Rick tries again every pass` : `; it could NOT be gated (${gateRes.detail})`;
    deps.say(`Rick prepared the revert of pull request ${culprit.pr} (${culprit.why}) as pull request ${prNo}${when}. Nothing is reverted until Michael approves.`);
    if (gateRes.state === "queued") await deps.tell(`Rick prepared the revert of pull request ${culprit.pr} (pull request ${prNo}). It is being checked; you get one approval as soon as it passes.`);
    if (gateRes.state === "failed") await deps.tell(`Rick prepared the revert of pull request ${culprit.pr} (pull request ${prNo}) but it could not be gated: ${gateRes.detail}. Ask Claude Code.`);
    markHandled(file, `revert pull request ${prNo}`, deps.now);
  }
  return { handled, prepared };
}
