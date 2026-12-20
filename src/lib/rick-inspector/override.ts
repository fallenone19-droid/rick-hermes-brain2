/**
 * Michael's password override for one failed Inspector verdict (his decision, 2026-12-20).
 *
 * What it does: with the password, Michael can let ONE patch of ONE pull request past a failed inspection. The doctor then
 * goes on to the Supervisor and publishes the Discord gate, where Michael still has to approve before anything lands.
 * What it never does: merge, approve, or skip the Supervisor or the human gate.
 *
 * Safety rules built in:
 *  - only a salted scrypt hash is stored, outside the repo (RICK_INSPECTOR_OVERRIDE.json in the Hermes folder); the password is
 *    never written anywhere and never taken from an argument or environment variable (the CLI reads it from a terminal).
 *  - an override is bound to the exact patch (git patch-id): any new commit changes the patch and voids it.
 *  - it expires after 24 hours, needs a written reason, and every grant, refusal and use is appended to override-audit.jsonl.
 *  - 5 wrong passwords in 15 minutes lock grants for 15 minutes.
 */
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { inspectorDir } from "./store";
import type { InspectionVerdict } from "./types";

export const OVERRIDE_HOURS = 24;
export const OVERRIDE_MAX_FAILS = 5;
export const OVERRIDE_LOCK_MINUTES = 15;
export const OVERRIDE_MIN_REASON = 10;
export const OVERRIDE_MODEL = "override";

type PasswordFile = { version: 1; algo: "scrypt"; N: number; salt: string; hash: string; setAt: string };
export type OverrideRecord = { pr: number; patchId: string; headSha: string; reason: string; grantedAt: string; expiresAt: string; usedAt?: string };

const passwordFile = (hermes: string) => path.join(hermes, "RICK_INSPECTOR_OVERRIDE.json");
const overrideFile = (hermes: string, pr: number) => path.join(inspectorDir(hermes), "overrides", `pr-${pr}.json`);
const auditFile = (hermes: string) => path.join(inspectorDir(hermes), "override-audit.jsonl");
const attemptsFile = (hermes: string) => path.join(inspectorDir(hermes), "override-attempts.json");
const SCRYPT_N = 2 ** 15;

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")) as T;
  } catch {
    return null;
  }
}
function writeJson(file: string, v: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(v, null, 1)}\n`, "utf8");
}
function audit(hermes: string, event: Record<string, unknown>, now: Date): void {
  fs.mkdirSync(path.dirname(auditFile(hermes)), { recursive: true });
  fs.appendFileSync(auditFile(hermes), `${JSON.stringify({ at: now.toISOString(), ...event })}\n`, "utf8");
}

const derive = (password: string, saltHex: string, N: number): Buffer => scryptSync(password, Buffer.from(saltHex, "hex"), 32, { N, maxmem: 128 * N * 8 * 2 });

/** Store a new password (hash only). The caller has already checked the old one when there is one. */
export function setOverridePassword(hermes: string, password: string, now: Date = new Date()): void {
  if (password.length < 8) throw new Error("OVERRIDE_PASSWORD_TOO_SHORT");
  const salt = randomBytes(16).toString("hex");
  const file: PasswordFile = { version: 1, algo: "scrypt", N: SCRYPT_N, salt, hash: derive(password, salt, SCRYPT_N).toString("hex"), setAt: now.toISOString() };
  writeJson(passwordFile(hermes), file);
  audit(hermes, { event: "password_set" }, now);
}

export const overridePasswordIsSet = (hermes: string): boolean => readJson<PasswordFile>(passwordFile(hermes)) !== null;

export function verifyOverridePassword(hermes: string, password: string): boolean {
  const f = readJson<PasswordFile>(passwordFile(hermes));
  if (!f || f.algo !== "scrypt") return false;
  const got = derive(password, f.salt, f.N);
  const want = Buffer.from(f.hash, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

type Attempts = { fails: string[] };
function lockedUntil(hermes: string, now: Date): Date | null {
  const recent = (readJson<Attempts>(attemptsFile(hermes))?.fails ?? []).map((s) => new Date(s)).filter((d) => now.getTime() - d.getTime() < OVERRIDE_LOCK_MINUTES * 60_000);
  if (recent.length < OVERRIDE_MAX_FAILS) return null;
  return new Date(Math.max(...recent.map((d) => d.getTime())) + OVERRIDE_LOCK_MINUTES * 60_000);
}

export type GrantResult = { ok: true; record: OverrideRecord } | { ok: false; code: "NO_PASSWORD_SET" | "LOCKED" | "WRONG_PASSWORD" | "REASON_TOO_SHORT" | "NO_PATCH"; detail: string };

export function grantOverride(opts: { hermesHome: string; pr: number; patchId: string | null; headSha: string; reason: string; password: string; now?: Date }): GrantResult {
  const now = opts.now ?? new Date();
  const h = opts.hermesHome;
  const refuse = (code: Exclude<GrantResult, { ok: true }>["code"], detail: string): GrantResult => {
    audit(h, { event: "grant_refused", pr: opts.pr, code }, now);
    return { ok: false, code, detail };
  };
  if (!overridePasswordIsSet(h)) return refuse("NO_PASSWORD_SET", "No override password has been set.");
  const lock = lockedUntil(h, now);
  if (lock) return refuse("LOCKED", `Too many wrong passwords. Locked until ${lock.toISOString()}.`);
  if (!verifyOverridePassword(h, opts.password)) {
    const fails = [...(readJson<Attempts>(attemptsFile(h))?.fails ?? []), now.toISOString()].slice(-20);
    writeJson(attemptsFile(h), { fails });
    return refuse("WRONG_PASSWORD", "Wrong password.");
  }
  writeJson(attemptsFile(h), { fails: [] });
  if (!opts.patchId) return refuse("NO_PATCH", "The patch id could not be worked out, so an override cannot be bound to it.");
  const reason = opts.reason.trim();
  if (reason.length < OVERRIDE_MIN_REASON) return refuse("REASON_TOO_SHORT", `Say why in at least ${OVERRIDE_MIN_REASON} characters.`);
  const record: OverrideRecord = { pr: opts.pr, patchId: opts.patchId, headSha: opts.headSha, reason, grantedAt: now.toISOString(), expiresAt: new Date(now.getTime() + OVERRIDE_HOURS * 3_600_000).toISOString() };
  writeJson(overrideFile(h, opts.pr), record);
  audit(h, { event: "granted", pr: opts.pr, patchId: opts.patchId, headSha: opts.headSha, reason }, now);
  return { ok: true, record };
}

export function revokeOverride(hermes: string, pr: number, now: Date = new Date()): boolean {
  const had = fs.existsSync(overrideFile(hermes, pr));
  fs.rmSync(overrideFile(hermes, pr), { force: true });
  if (had) audit(hermes, { event: "revoked", pr }, now);
  return had;
}

/** The live override for this exact patch, or null (none, a different patch, or expired). */
export function validOverride(hermes: string, pr: number, patchId: string | null, now: Date = new Date()): OverrideRecord | null {
  if (!patchId) return null;
  const r = readJson<OverrideRecord>(overrideFile(hermes, pr));
  if (!r || r.pr !== pr || r.patchId !== patchId) return null;
  if (new Date(r.expiresAt).getTime() <= now.getTime()) return null;
  return r;
}

/** The verdict the doctor sees when an override applies. Plainly labelled so nobody reads it as a real Inspector pass. */
export function overrideVerdict(r: OverrideRecord, opts: { branch: string; roadmapItem: string; now: Date }): InspectionVerdict {
  return {
    schemaVersion: 1,
    pr: r.pr,
    branch: opts.branch,
    roadmapItem: opts.roadmapItem,
    verdict: "PASS",
    grade: "B",
    wrong: [],
    fix: [],
    check: [],
    lesson: "none",
    pattern: "override by Michael",
    ran: [`OVERRIDE by Michael (not an Inspector pass) granted ${r.grantedAt}: ${r.reason}`],
    model: OVERRIDE_MODEL,
    tokensIn: 0,
    tokensOut: 0,
    costUsd: 0,
    inspectedAt: opts.now.toISOString(),
    headSha: r.headSha,
  };
}

/** True the first time this override is used (that is the only time it is logged); later doctor passes get false. */
export function noteOverrideUsed(hermes: string, r: OverrideRecord & { usedAt?: string }, now: Date): boolean {
  if (r.usedAt) return false;
  writeJson(overrideFile(hermes, r.pr), { ...r, usedAt: now.toISOString() });
  audit(hermes, { event: "used", pr: r.pr, patchId: r.patchId }, now);
  return true;
}
