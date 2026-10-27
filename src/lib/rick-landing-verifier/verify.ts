/**
 * Post-landing verifier: after a pull request lands, read the gate, the merge receipt, git and the doctor log, and check for yourself that what landed is what
 * Michael approved. Read only, no model, nothing written except an optional journal row. It re-derives every fact from the files instead of trusting the receipt.
 *
 * Design credit: the "guard -> journal -> independent verifier" shape follows BOUNDARY (https://github.com/Null007Void/BOUNDARY, MIT, Copyright (c) 2026 Null007Void),
 * whose verifier re-derives a decision and compares each stored field. No code is copied from it.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const LANDING_POLICY_VERSION = "landing-v1";

export type Gate = { approval_carried_from?: string; bound_base_sha?: string; gate_id?: string; status?: string; approved_by?: string; approved_at?: string; consumed_at?: string; execution_receipt_id?: string; pr_number?: number | string; bound_head?: string; changed_files?: string[] };
export type Receipt = { kind?: string; gate_id?: string; pr_number?: number | string; approved_head?: string; bound_head?: string; merge_commit?: string; pr_merged?: boolean | string; post_merge_result?: string; post_merge_tests?: string };
export type Check = { name: string; ok: boolean; detail: string };
export type LandingVerdict = { verdict: "VERIFIED" | "MISMATCH" | "NOT_CONSUMED" | "NOT_FOUND"; checks: Check[]; fingerprint: string; policyVersion: string };

/** What the verifier asks git. A test stands in for it. */
export interface GitReader {
  commitExists(sha: string): boolean;
  onMain(sha: string): boolean;
  /** null when git could not list the files (a missing commit, a failed call): never an empty list in its place. */
  filesChanged(sha: string): string[] | null;
  /** ok=false when git did not answer; id=null when the file is absent at that commit (a deletion). */
  blob(sha: string, file: string): { ok: boolean; id: string | null };
  /** Files that differ between two commits (the approved change), null when git did not answer. */
  filesBetween(base: string, head: string): string[] | null;
}

/** A git call that hangs must not hang the pass that runs this verifier. */
export const GIT_TIMEOUT_MS = 15_000;

export function realGit(repo: string, mainRef = "origin/main", timeoutMs = GIT_TIMEOUT_MS): GitReader {
  const git = (args: string[]): string | null => {
    try {
      return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: timeoutMs }).trim();
    } catch {
      return null;
    }
  };
  return {
    commitExists: (sha) => git(["cat-file", "-e", `${sha}^{commit}`]) !== null,
    onMain: (sha) => {
      try {
        execFileSync("git", ["-C", repo, "merge-base", "--is-ancestor", sha, mainRef], { stdio: "ignore", timeout: timeoutMs });
        return true;
      } catch {
        return false;
      }
    },
    filesChanged: (sha) => {
      const out = git(["diff-tree", "--no-commit-id", "--name-only", "-r", "-m", "--first-parent", sha]);
      return out === null ? null : out.split("\n").filter(Boolean).sort();
    },
    blob: (sha, file) => {
      const out = git(["ls-tree", sha, "--", file]);
      if (out === null) return { ok: false, id: null };
      return { ok: true, id: out ? (out.split(/\s+/)[2] ?? null) : null };
    },
    filesBetween: (base, head) => {
      const out = git(["diff", "--name-only", `${base}...${head}`]);
      return out === null ? null : out.split("\n").filter(Boolean).sort();
    },
  };
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export function verifyLanding(input: { gate: Gate | null; receipt: Receipt | null; git: GitReader; logText: string; allGates?: Gate[] }): LandingVerdict {
  const { gate, receipt, git, logText } = input;
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });
  const fingerprint = createHash("sha256").update(JSON.stringify([gate?.gate_id, gate?.bound_head, receipt?.merge_commit])).digest("hex").slice(0, 16);
  const out = (verdict: LandingVerdict["verdict"]): LandingVerdict => ({ verdict, checks, fingerprint, policyVersion: LANDING_POLICY_VERSION });
  if (!gate) {
    add("gate found", false, "no gate file for this pull request");
    return out("NOT_FOUND");
  }
  if (gate.status !== "CONSUMED") {
    add("gate consumed", false, `the gate is ${gate.status ?? "unknown"}, not CONSUMED`);
    return out("NOT_CONSUMED");
  }
  add("approved by Michael", gate.approved_by === "michael", `approved_by=${gate.approved_by ?? "none"}`);
  add("approval came before consumption", Boolean(gate.approved_at && gate.consumed_at && gate.approved_at < gate.consumed_at), `approved ${gate.approved_at ?? "?"}, consumed ${gate.consumed_at ?? "?"}`);
  if (gate.approval_carried_from) {
    const original = (input.allGates ?? []).find((g) => g.gate_id === gate.approval_carried_from);
    add("a carried approval traces to Michael's approval", Boolean(original && original.approved_by === "michael" && original.approved_at), original ? `original ${original.gate_id}: approved_by=${original.approved_by ?? "none"}` : `the original gate ${gate.approval_carried_from} was not found`);
  }
  add("gate names its receipt", Boolean(gate.execution_receipt_id), gate.execution_receipt_id ?? "no execution_receipt_id");
  if (!receipt) {
    add("receipt found", false, "no merge receipt file for this gate");
    return out("NOT_FOUND");
  }
  add("receipt is for this gate and pull request", receipt.gate_id === gate.gate_id && String(receipt.pr_number) === String(gate.pr_number), `receipt gate ${receipt.gate_id}, pr ${receipt.pr_number}`);
  const head = receipt.approved_head ?? receipt.bound_head;
  add("the record names the bound head", Boolean(gate.bound_head) && head === gate.bound_head, `record head ${String(head).slice(0, 8)} vs bound ${String(gate.bound_head).slice(0, 8)}`);
  // A full merge receipt also says merged and passed; the post-approve record (what the loop writes today) holds only the merge commit, and git decides below.
  if (receipt.kind === "authorized_merge_receipt_v1") add("receipt says merged and passed", String(receipt.pr_merged) === "true" && receipt.post_merge_result === "PASS", `pr_merged=${receipt.pr_merged}, post_merge_result=${receipt.post_merge_result}`);
  const merge = receipt.merge_commit ?? "";
  add("merge commit exists and is on main", Boolean(merge) && git.commitExists(merge) && git.onMain(merge), merge ? merge.slice(0, 8) : "no merge commit");
  if (merge && git.commitExists(merge)) {
    const listedByGate = [...(gate.changed_files ?? [])].sort();
    // A carried gate (an approval moved to a rebased head) lists no files: the approved change is then what git says between its base and its head.
    const derived = listedByGate.length === 0 && gate.bound_base_sha && gate.bound_head ? git.filesBetween(gate.bound_base_sha, gate.bound_head) : null;
    const want = listedByGate.length ? listedByGate : derived ?? [];
    const got = git.filesChanged(merge);
    add("the approved files are known", want.length > 0, listedByGate.length ? `${want.length} files listed by the gate` : derived ? `${want.length} files from git (the gate lists none)` : "the gate lists no files and git could not give them");
    add("git could list the landed files", got !== null && got.length > 0, got === null ? "git could not list the files of the merge commit" : got.length ? `${got.length} files` : "the merge commit changed no file");
    const listed = got ?? [];
    add("the landed files are the approved files", want.length > 0 && same(want, listed), same(want, listed) ? `${listed.length} files` : `approved ${want.length}, landed ${listed.length}${want.filter((f) => !listed.includes(f)).slice(0, 2).map((f) => `; missing ${f}`).join("")}${listed.filter((f) => !want.includes(f)).slice(0, 2).map((f) => `; extra ${f}`).join("")}`);
    const differing: string[] = [];
    let unanswered = 0;
    for (const f of want) {
      const a = git.blob(merge, f);
      const b = git.blob(gate.bound_head ?? "", f);
      if (!a.ok || !b.ok) unanswered += 1;
      else if (a.id !== b.id) differing.push(f);
    }
    add("each landed file equals the approved file", differing.length === 0 && unanswered === 0 && want.length > 0, unanswered ? `git did not answer for ${unanswered} file(s)` : differing.length ? `differs: ${differing.slice(0, 3).join(", ")}` : "all identical");
  }
  add("the doctor log says it landed", new RegExp(`Landed pull request ${gate.pr_number} from gate ${gate.gate_id}`).test(logText), `looked for "Landed pull request ${gate.pr_number} from gate ${gate.gate_id}"`);
  const others = (input.allGates ?? []).filter((g) => String(g.pr_number) === String(gate.pr_number) && g.status === "CONSUMED" && g.gate_id !== gate.gate_id);
  add("only one gate landed this pull request", others.length === 0, others.length ? `also consumed: ${others.map((g) => g.gate_id).join(", ")}` : "one");
  return out(checks.every((c) => c.ok) ? "VERIFIED" : "MISMATCH");
}

/* ---------- reading the real files ---------- */

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch {
    return null;
  }
};

export function findGates(hermesHome: string): Gate[] {
  const dir = path.join(hermesHome, "rick-discord-human-gates");
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => /^dhg_[a-f0-9]+\.json$/.test(n));
  } catch {
    return [];
  }
  return names.map((n) => readJson(path.join(dir, n)) as Gate | null).filter((g): g is Gate => Boolean(g));
}

/** The merge receipt when there is one; else the loop's post-approve record for the same gate (it holds the merge commit). */
export function readReceipt(hermesHome: string, id: string | undefined, gateId?: string): Receipt | null {
  if (id && /^exr_[a-f0-9]+$/.test(id)) {
    const full = readJson(path.join(hermesHome, "rick-merge-receipts", `${id}.json`)) as Receipt | null;
    if (full) return full;
  }
  const dir = path.join(hermesHome, "rick-post-approve-auto-sync");
  try {
    for (const n of fs.readdirSync(dir).filter((x) => /^paas_[a-f0-9]+\.json$/.test(x))) {
      const r = readJson(path.join(dir, n)) as (Receipt & { execution_receipt_id?: string }) | null;
      if (r && r.gate_id === gateId && (!id || r.execution_receipt_id === id)) return r;
    }
  } catch {
    /* no such folder */
  }
  return null;
}

export function verifyPullRequest(opts: { hermesHome: string; pr: number; git: GitReader }): LandingVerdict & { gateId: string | null } {
  const gates = findGates(opts.hermesHome);
  const mine = gates.filter((g) => String(g.pr_number) === String(opts.pr)).sort((a, b) => String(b.consumed_at ?? b.approved_at ?? "").localeCompare(String(a.consumed_at ?? a.approved_at ?? "")));
  const gate = mine.find((g) => g.status === "CONSUMED") ?? mine[0] ?? null;
  let logText = "";
  try {
    logText = fs.readFileSync(path.join(opts.hermesHome, "rick-loop-doctor", "LOG.txt"), "utf8");
  } catch {
    logText = "";
  }
  const v = verifyLanding({ gate, receipt: readReceipt(opts.hermesHome, gate?.execution_receipt_id, gate?.gate_id), git: opts.git, logText, allGates: gates });
  return { ...v, gateId: gate?.gate_id ?? null };
}

/** One row per check run, appended to the journal. Missing folder is created. */
export function appendLandingRow(hermesHome: string, pr: number, v: LandingVerdict & { gateId: string | null }, now: Date = new Date()): void {
  const file = path.join(hermesHome, "rick-loop-doctor", "landing-verifier.jsonl");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify({ at: now.toISOString(), pr, gateId: v.gateId, verdict: v.verdict, policyVersion: v.policyVersion, fingerprint: v.fingerprint, failed: v.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`) })}\n`);
}

export function summaryLine(pr: number, v: LandingVerdict): string {
  const bad = v.checks.filter((c) => !c.ok);
  return v.verdict === "VERIFIED" ? `Landing check for pull request ${pr}: VERIFIED (${v.checks.length} checks).` : `Landing check for pull request ${pr}: ${v.verdict}${bad.length ? ` (${bad.map((c) => `${c.name}: ${c.detail}`).join("; ")})` : ""}.`;
}
