/**
 * Michael's password override for one failed Inspector verdict (his decision, 2026-12-20).
 *
 * What it does: with the password, Michael can let ONE patch of ONE pull request past a failed inspection. The doctor then
 * goes on to the Supervisor and publishes the Discord gate, where Michael still has to approve before anything lands.
 * What it never does: merge, approve, or skip the Supervisor or the human gate.
 *
 * Why a record cannot be forged (lesson L-054): the first version trusted any overrides/pr-N.json file, so anything able to write the
 * Hermes folder (Rick's own tools, a worker) could pass the Inspector with no password. Now:
 *  - every record is SIGNED with an Ed25519 private key. That key is stored only encrypted (AES-256-GCM) under a key derived from
 *    the password (scrypt), so signing needs the password. The password itself is stored nowhere, not even as a hash.
 *  - the doctor checks the signature against the PUBLIC key pinned in the repo and read from origin/main only, never from the pull
 *    request being judged and never from the Hermes folder. Changing that key is a pull request Michael has to approve.
 *  - a record is bound to the exact patch (git patch-id), so a new commit voids it; it expires after 24 hours and needs a reason.
 *  - 5 wrong passwords in 15 minutes lock grants for 15 minutes; every grant, refusal, use and revoke goes to override-audit.jsonl.
 *  - nothing is deleted: a revoked record is moved to overrides/revoked/.
 */
import { createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, scryptSync, sign, verify } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { patchIdOf } from "./pass-cache";
import { inspectorDir } from "./store";
import type { InspectionVerdict } from "./types";

export const OVERRIDE_HOURS = 24;
export const OVERRIDE_MAX_FAILS = 5;
export const OVERRIDE_LOCK_MINUTES = 15;
export const OVERRIDE_MIN_REASON = 10;
export const OVERRIDE_MODEL = "override";
/** The pinned public key. Read from origin/main only. */
export const OVERRIDE_PUBLIC_KEY_REL = "rick/inspector-override-public-key.json";

type KeyFile = { version: 2; kdf: "scrypt"; N: number; salt: string; cipher: "aes-256-gcm"; iv: string; tag: string; encryptedPrivateKey: string; setAt: string };
type Signed = { pr: number; patchId: string; headSha: string; reason: string; grantedAt: string; expiresAt: string };
export type OverrideRecord = Signed & { signature: string; usedAt?: string };

const keyFile = (hermes: string) => path.join(hermes, "RICK_INSPECTOR_OVERRIDE.json");
const overrideFile = (hermes: string, pr: number) => path.join(inspectorDir(hermes), "overrides", `pr-${pr}.json`);
const auditFile = (hermes: string) => path.join(inspectorDir(hermes), "override-audit.jsonl");
const attemptsFile = (hermes: string) => path.join(inspectorDir(hermes), "override-attempts.json");
// The key file can be read by anything that reads the Hermes folder, so guessing offline has to be slow: a long password and a costly scrypt.
const SCRYPT_N = 2 ** 17;
export const OVERRIDE_MIN_PASSWORD = 12;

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
/** The exact bytes that are signed: fixed field order, so the same record always signs the same way. */
const signedBytes = (r: Signed): Buffer => Buffer.from(JSON.stringify([r.pr, r.patchId, r.headSha, r.reason, r.grantedAt, r.expiresAt]), "utf8");

/** "none": no key file. "ok": readable. "damaged": there is a file but it cannot be used, which must never be treated as "none". */
export function overrideKeyState(hermes: string): "none" | "ok" | "damaged" {
  if (!fs.existsSync(keyFile(hermes))) return "none";
  const f = readJson<KeyFile>(keyFile(hermes));
  return f && f.version === 2 && f.kdf === "scrypt" && f.salt && f.iv && f.tag && f.encryptedPrivateKey ? "ok" : "damaged";
}

/** The private key, or null when the password is wrong (GCM refuses to decrypt) or there is no usable key file. */
function unlockPrivateKey(hermes: string, password: string): ReturnType<typeof createPrivateKey> | null {
  if (overrideKeyState(hermes) !== "ok") return null;
  const f = readJson<KeyFile>(keyFile(hermes))!;
  try {
    const d = createDecipheriv("aes-256-gcm", derive(password, f.salt, f.N), Buffer.from(f.iv, "hex"));
    d.setAuthTag(Buffer.from(f.tag, "hex"));
    const pem = Buffer.concat([d.update(Buffer.from(f.encryptedPrivateKey, "hex")), d.final()]).toString("utf8");
    return createPrivateKey(pem);
  } catch {
    return null;
  }
}

export const verifyOverridePassword = (hermes: string, password: string): boolean => unlockPrivateKey(hermes, password) !== null;

export type SetPasswordResult = { ok: true; publicKeyPem: string } | { ok: false; code: "KEY_FILE_DAMAGED" | "WRONG_PASSWORD" | "PASSWORD_TOO_SHORT"; detail: string };

/**
 * Set or change the password. Makes a NEW signing key, so the public key it returns has to be committed to
 * OVERRIDE_PUBLIC_KEY_REL through a pull request before any override works. A damaged key file is refused, never treated as "no password yet".
 */
export function setOverridePassword(hermes: string, opts: { oldPassword?: string; newPassword: string }, now: Date = new Date()): SetPasswordResult {
  const state = overrideKeyState(hermes);
  const refuse = (code: Exclude<SetPasswordResult, { ok: true }>["code"], detail: string): SetPasswordResult => {
    audit(hermes, { event: "password_change_refused", code }, now);
    return { ok: false, code, detail };
  };
  if (state === "damaged") return refuse("KEY_FILE_DAMAGED", "The override key file exists but cannot be read. It is not treated as unset; restore it from backup or remove it yourself.");
  if (state === "ok" && !verifyOverridePassword(hermes, opts.oldPassword ?? "")) return refuse("WRONG_PASSWORD", "Wrong current password.");
  if (opts.newPassword.length < OVERRIDE_MIN_PASSWORD) return refuse("PASSWORD_TOO_SHORT", `Use at least ${OVERRIDE_MIN_PASSWORD} characters.`);
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const salt = randomBytes(16).toString("hex");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", derive(opts.newPassword, salt, SCRYPT_N), iv);
  const enc = Buffer.concat([c.update(privateKey.export({ type: "pkcs8", format: "pem" }) as string, "utf8"), c.final()]);
  const file: KeyFile = { version: 2, kdf: "scrypt", N: SCRYPT_N, salt, cipher: "aes-256-gcm", iv: iv.toString("hex"), tag: c.getAuthTag().toString("hex"), encryptedPrivateKey: enc.toString("hex"), setAt: now.toISOString() };
  if (state === "ok") fs.renameSync(keyFile(hermes), `${keyFile(hermes)}.replaced-${now.toISOString().replace(/[:.]/g, "-")}`);
  writeJson(keyFile(hermes), file);
  audit(hermes, { event: "password_set" }, now);
  return { ok: true, publicKeyPem: publicKey.export({ type: "spki", format: "pem" }) as string };
}

/** The pinned public key, from origin/main ONLY. A pull request cannot supply its own key and the Hermes folder cannot either. */
export function pinnedOverridePublicKey(repoDir: string): string | null {
  try {
    const raw = execFileSync("git", ["-C", repoDir, "show", `origin/main:${OVERRIDE_PUBLIC_KEY_REL}`], { encoding: "utf8", timeout: 20_000, stdio: ["ignore", "pipe", "ignore"] });
    const pem = (JSON.parse(raw) as { publicKeyPem?: string }).publicKeyPem;
    return typeof pem === "string" && pem.includes("BEGIN PUBLIC KEY") ? pem : null;
  } catch {
    return null;
  }
}

type Attempts = { fails: string[] };
function lockedUntil(hermes: string, now: Date): Date | null {
  const recent = (readJson<Attempts>(attemptsFile(hermes))?.fails ?? []).map((s) => new Date(s)).filter((d) => now.getTime() - d.getTime() < OVERRIDE_LOCK_MINUTES * 60_000);
  if (recent.length < OVERRIDE_MAX_FAILS) return null;
  return new Date(Math.max(...recent.map((d) => d.getTime())) + OVERRIDE_LOCK_MINUTES * 60_000);
}

export type GrantResult = { ok: true; record: OverrideRecord } | { ok: false; code: "NO_PASSWORD_SET" | "KEY_FILE_DAMAGED" | "LOCKED" | "WRONG_PASSWORD" | "REASON_TOO_SHORT" | "NO_PATCH"; detail: string };

export function grantOverride(opts: { hermesHome: string; pr: number; patchId: string | null; headSha: string; reason: string; password: string; now?: Date }): GrantResult {
  const now = opts.now ?? new Date();
  const h = opts.hermesHome;
  const refuse = (code: Exclude<GrantResult, { ok: true }>["code"], detail: string): GrantResult => {
    audit(h, { event: "grant_refused", pr: opts.pr, code }, now);
    return { ok: false, code, detail };
  };
  const state = overrideKeyState(h);
  if (state === "none") return refuse("NO_PASSWORD_SET", "No override password has been set.");
  if (state === "damaged") return refuse("KEY_FILE_DAMAGED", "The override key file cannot be read.");
  const lock = lockedUntil(h, now);
  if (lock) return refuse("LOCKED", `Too many wrong passwords. Locked until ${lock.toISOString()}.`);
  const privateKey = unlockPrivateKey(h, opts.password);
  if (!privateKey) {
    const fails = [...(readJson<Attempts>(attemptsFile(h))?.fails ?? []), now.toISOString()].slice(-20);
    writeJson(attemptsFile(h), { fails });
    return refuse("WRONG_PASSWORD", "Wrong password.");
  }
  writeJson(attemptsFile(h), { fails: [] });
  if (!opts.patchId) return refuse("NO_PATCH", "The patch id could not be worked out, so an override cannot be bound to it.");
  const reason = opts.reason.trim();
  if (reason.length < OVERRIDE_MIN_REASON) return refuse("REASON_TOO_SHORT", `Say why in at least ${OVERRIDE_MIN_REASON} characters.`);
  const body: Signed = { pr: opts.pr, patchId: opts.patchId, headSha: opts.headSha, reason, grantedAt: now.toISOString(), expiresAt: new Date(now.getTime() + OVERRIDE_HOURS * 3_600_000).toISOString() };
  const record: OverrideRecord = { ...body, signature: sign(null, signedBytes(body), privateKey).toString("base64") };
  writeJson(overrideFile(h, opts.pr), record);
  audit(h, { event: "granted", pr: opts.pr, patchId: opts.patchId, headSha: opts.headSha, reason }, now);
  return { ok: true, record };
}

export type OverrideTarget = { ok: true; headSha: string; repoDir: string; branch: string; patchId: string | null } | { ok: false; code: "NO_JOB_FILE" | "WRONG_REPO" | "HEAD_MISMATCH"; detail: string };

/**
 * Which patch a grant would sign. The job file sits in the Hermes folder, which a worker can write, so it is only a hint:
 * the repository must be the doctor's own (never the one the job file names), and the head must be the branch's real head on origin.
 */
export function resolveOverrideTarget(opts: { hermesHome: string; pr: number; doctorRepo: string }): OverrideTarget {
  const job = readJson<{ headSha?: string; repoDir?: string; branch?: string }>(path.join(inspectorDir(opts.hermesHome), "jobs", `pr-${opts.pr}.job.json`));
  if (!job) return { ok: false, code: "NO_JOB_FILE", detail: `No inspection job file for pull request ${opts.pr}; run the gate once first so the doctor records which patch it judged.` };
  const headSha = String(job.headSha || "");
  const branch = String(job.branch || "");
  const same = (a: string, b: string) => path.resolve(a) === path.resolve(b);
  if (!job.repoDir || !same(job.repoDir, opts.doctorRepo)) return { ok: false, code: "WRONG_REPO", detail: `The job file names the repository ${job.repoDir || "(none)"}, not the doctor's ${opts.doctorRepo}.` };
  let originHead = "";
  try {
    originHead = execFileSync("git", ["-C", opts.doctorRepo, "ls-remote", "origin", `refs/heads/${branch}`], { encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "ignore"] }).split(/\s+/)[0] ?? "";
    if (originHead) execFileSync("git", ["-C", opts.doctorRepo, "fetch", "-q", "origin", branch], { timeout: 60_000, stdio: "ignore" });
  } catch {
    originHead = "";
  }
  if (!branch || !headSha || originHead !== headSha) return { ok: false, code: "HEAD_MISMATCH", detail: `The job file names ${headSha.slice(0, 10) || "no head"} but origin/${branch || "?"} is at ${originHead.slice(0, 10) || "unknown"}. Run the gate again so the doctor records the current head.` };
  return { ok: true, headSha, repoDir: opts.doctorRepo, branch, patchId: patchIdOf(opts.doctorRepo, headSha) };
}

/** Moves the record aside (nothing is deleted). */
export function revokeOverride(hermes: string, pr: number, now: Date = new Date()): boolean {
  const file = overrideFile(hermes, pr);
  if (!fs.existsSync(file)) return false;
  const to = path.join(path.dirname(file), "revoked", `pr-${pr}-${now.toISOString().replace(/[:.]/g, "-")}.json`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(file, to);
  audit(hermes, { event: "revoked", pr, movedTo: to }, now);
  return true;
}

/**
 * The live override for this exact patch, or null. A record counts only when its signature checks out against the pinned public key:
 * no pinned key, no signature, an edited field, a different patch or an expired record all give null.
 */
export function validOverride(hermes: string, pr: number, patchId: string | null, publicKeyPem: string | null, now: Date = new Date()): OverrideRecord | null {
  if (!patchId || !publicKeyPem) return null;
  const r = readJson<OverrideRecord>(overrideFile(hermes, pr));
  if (!r || r.pr !== pr || r.patchId !== patchId || typeof r.signature !== "string") return null;
  if (!(new Date(r.expiresAt).getTime() > now.getTime())) return null;
  try {
    if (!verify(null, signedBytes(r), createPublicKey(publicKeyPem), Buffer.from(r.signature, "base64"))) return null;
  } catch {
    return null;
  }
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
    denials: [],
    inspectedAt: opts.now.toISOString(),
    headSha: r.headSha,
  };
}

/** True the first time this override is used (the only time it is logged); later doctor passes get false. usedAt is not part of what is signed. */
export function noteOverrideUsed(hermes: string, r: OverrideRecord, now: Date): boolean {
  if (r.usedAt) return false;
  writeJson(overrideFile(hermes, r.pr), { ...r, usedAt: now.toISOString() });
  audit(hermes, { event: "used", pr: r.pr, patchId: r.patchId }, now);
  return true;
}
