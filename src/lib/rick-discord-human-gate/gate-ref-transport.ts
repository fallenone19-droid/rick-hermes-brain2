/**
 * Git-ref transport for Discord human gates: refs/rick-gates/<gate_id>
 * Cloud mints → hash-object + update-ref (+ optional push).
 * PC polls every minute → fetch, bind+sha256 verify, ingress + Hermes runtime.
 *
 * HOURLY_UNATTENDED_POLLING=OFF. Notification/dispatch only — never merge.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeAtomicJson } from "@/lib/rick-dev-orchestrator/atomic";
import { isPollMergeRaceStale } from "./gate-currency";
import { enqueuePostApproveAutoSyncSync } from "./post-approve-auto-sync";
import { DISCORD_HUMAN_GATE_SCHEMA, type DiscordHumanGate } from "./types";
import { ingressExactGateBytes } from "./gate-ingress";
import { rickRepoRoot } from "../rick-repo-root";

export const RICK_GATES_REF_PREFIX = "refs/rick-gates/";
export const RICK_GATES_BUNDLE_KIND = "rick.discord_human_gate_ref_v1" as const;
export const RICK_GATES_POLL_INTERVAL_MINUTES = 1;

export type GateRefBundle = {
  schemaVersion: 1;
  kind: typeof RICK_GATES_BUNDLE_KIND;
  gate_id: string;
  gate_sha256: string;
  bound_head: string | null;
  bound_diff_sha256: string | null;
  bound_base_ref: string;
  bound_base_sha: string | null | undefined;
  pr_number: number | null;
  branch: string | null;
  supervisor_review_id: string | null;
  status: string;
  published_at: string;
  gate: DiscordHumanGate;
};

export type PublishGateRefResult = {
  ok: boolean;
  reason: string;
  ref?: string;
  blobSha?: string;
  gateSha256?: string;
  detail?: string;
};

export type MaterializeGateRefResult = {
  ok: boolean;
  reason: string;
  gateId?: string;
  gateSha256?: string;
  ingressPath?: string;
  runtimePath?: string;
  detail?: string;
  markers: Record<string, string>;
};

export type PollRickGatesResult = {
  ok: boolean;
  listed: number;
  materialized: string[];
  skipped: string[];
  superseded: string[];
  /** APPROVED/race-STALE gates consumed because bound_head is on origin/main. */
  reconciled: string[];
  /** PENDING PR_MERGE gates in Hermes with no discord_message_id (retry dispatch). */
  pendingUndispatched: string[];
  /** Union of newly materialized + pendingUndispatched — drives AUTO_DISPATCH_NEEDED. */
  dispatchNeeded: string[];
  failed: Array<{ gateId: string; reason: string }>;
  detail?: string;
};

/**
 * PENDING PR_MERGE gates already in the Hermes runtime store that still need a
 * Discord post (discord_message_id null). Used so later polls retry dispatch
 * even when the gate was skipped as already-materialized.
 */
export function listPendingUndispatchedPrGates(
  hermesHome: string,
): string[] {
  const dir = path.join(hermesHome, "rick-discord-human-gates");
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.startsWith("dhg_") || !name.endsWith(".json")) continue;
    if (name.includes(".BOOTSTRAP") || name.includes(".meta.")) continue;
    try {
      const raw = fs
        .readFileSync(path.join(dir, name), "utf8")
        .replace(/^\uFEFF/, "");
      const g = JSON.parse(raw) as DiscordHumanGate;
      if (
        g &&
        g.status === "PENDING" &&
        g.gate_type === "PR_MERGE" &&
        g.pr_number != null &&
        !g.discord_message_id
      ) {
        out.push(String(g.gate_id));
      }
    } catch {
      /* ignore malformed */
    }
  }
  return [...new Set(out)].sort();
}

export type DeleteGateRefResult = {
  ok: boolean;
  reason: string;
  ref?: string;
  detail?: string;
};

function sha256Buf(buf: string | Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function git(
  args: string[],
  opts: { cwd: string; env?: NodeJS.ProcessEnv },
): { ok: boolean; stdout: string; stderr: string; status: number } {
  try {
    const stdout = execFileSync("git", args, {
      cwd: opts.cwd,
      encoding: "utf8",
      env: opts.env || process.env,
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 16 * 1024 * 1024,
    });
    return { ok: true, stdout: stdout || "", stderr: "", status: 0 };
  } catch (e) {
    const err = e as {
      stdout?: string;
      stderr?: string;
      message?: string;
      status?: number;
    };
    return {
      ok: false,
      stdout: String(err.stdout || ""),
      stderr: String(err.stderr || err.message || ""),
      status: typeof err.status === "number" ? err.status : 1,
    };
  }
}

export function gateRefName(gateId: string): string {
  if (!/^dhg_[a-f0-9]+$/.test(gateId)) {
    throw new Error("GATE_ID_MALFORMED");
  }
  return `${RICK_GATES_REF_PREFIX}${gateId}`;
}

export function buildGateRefBundle(gate: DiscordHumanGate): {
  bundle: GateRefBundle;
  canonicalGateJson: string;
  gateSha256: string;
} {
  const canonicalGateJson = `${JSON.stringify(gate, null, 2)}\n`;
  const gateSha256 = sha256Buf(canonicalGateJson);
  const bundle: GateRefBundle = {
    schemaVersion: 1,
    kind: RICK_GATES_BUNDLE_KIND,
    gate_id: gate.gate_id,
    gate_sha256: gateSha256,
    bound_head: gate.bound_head,
    bound_diff_sha256: gate.bound_diff_sha256,
    bound_base_ref: gate.bound_base_ref || "main",
    bound_base_sha: gate.bound_base_sha,
    pr_number: gate.pr_number,
    branch: gate.branch,
    supervisor_review_id: gate.supervisor_review_id,
    status: gate.status,
    published_at: new Date().toISOString(),
    gate,
  };
  return { bundle, canonicalGateJson, gateSha256 };
}

export function publishGateToRickGatesRef(opts: {
  gate: DiscordHumanGate;
  repoDir?: string;
  remote?: string;
  skipPush?: boolean;
}): PublishGateRefResult {
  const repoDir = opts.repoDir || rickRepoRoot();
  const remote = opts.remote || "origin";
  const gate = opts.gate;
  if (!gate?.gate_id) {
    return { ok: false, reason: "GATE_MISSING" };
  }
  if (gate.kind !== DISCORD_HUMAN_GATE_SCHEMA) {
    return { ok: false, reason: "GATE_SCHEMA_INVALID" };
  }
  if (!/^[0-9a-f]{40}$/.test(gate.bound_head || "")) {
    return { ok: false, reason: "GATE_BOUND_HEAD_INVALID" };
  }
  if (!/^[0-9a-f]{64}$/.test(gate.bound_diff_sha256 || "")) {
    return { ok: false, reason: "GATE_BOUND_DIFF_INVALID" };
  }
  if (!/^[0-9a-f]{40}$/.test(gate.bound_base_sha || "")) {
    return { ok: false, reason: "GATE_BOUND_BASE_SHA_INVALID" };
  }
  let ref: string;
  try {
    ref = gateRefName(gate.gate_id);
  } catch {
    return { ok: false, reason: "GATE_ID_MALFORMED" };
  }
  const { bundle, gateSha256 } = buildGateRefBundle(gate);
  const bundleJson = `${JSON.stringify(bundle, null, 2)}\n`;
  const tmp = path.join(
    os.tmpdir(),
    `rick-gates-${gate.gate_id}-${process.pid}.json`,
  );
  fs.writeFileSync(tmp, bundleJson, "utf8");
  try {
    const hash = git(["hash-object", "-w", tmp], { cwd: repoDir });
    if (!hash.ok) {
      return {
        ok: false,
        reason: "HASH_OBJECT_FAILED",
        detail: hash.stderr.slice(0, 400),
      };
    }
    const blobSha = hash.stdout.trim();
    if (!/^[0-9a-f]{40}$/.test(blobSha)) {
      return { ok: false, reason: "BLOB_SHA_INVALID", detail: blobSha };
    }
    const upd = git(["update-ref", ref, blobSha], { cwd: repoDir });
    if (!upd.ok) {
      return {
        ok: false,
        reason: "UPDATE_REF_FAILED",
        detail: upd.stderr.slice(0, 400),
      };
    }
    if (!opts.skipPush) {
      const push = git(["push", remote, ref], { cwd: repoDir });
      if (!push.ok) {
        return {
          ok: false,
          reason: "PUSH_REF_FAILED",
          ref,
          blobSha,
          gateSha256,
          detail: (push.stderr || push.stdout).slice(0, 600),
        };
      }
    }
    return {
      ok: true,
      reason: opts.skipPush ? "PUBLISHED_LOCAL" : "PUBLISHED",
      ref,
      blobSha,
      gateSha256,
    };
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Delete refs/rick-gates/<gate_id> locally and (unless skipPush) on remote.
 * Call whenever a gate is superseded / consumed / stale so poll cannot
 * rematerialize it as PENDING.
 */
export function deleteRickGatesRef(opts: {
  gateId: string;
  repoDir?: string;
  remote?: string;
  skipPush?: boolean;
}): DeleteGateRefResult {
  const repoDir = opts.repoDir || rickRepoRoot();
  const remote = opts.remote || "origin";
  let ref: string;
  try {
    ref = gateRefName(opts.gateId);
  } catch {
    return { ok: false, reason: "GATE_ID_MALFORMED" };
  }
  // Local delete (ok if missing).
  const delLocal = git(["update-ref", "-d", ref], { cwd: repoDir });
  if (!opts.skipPush) {
    const pushDel = git(["push", remote, `:${ref}`], { cwd: repoDir });
    if (!pushDel.ok) {
      const detail = (pushDel.stderr || pushDel.stdout).slice(0, 600);
      // Remote already gone is success.
      if (/remote ref does not exist|unable to delete|not found/i.test(detail)) {
        return {
          ok: true,
          reason: "DELETED_REMOTE_ALREADY_GONE",
          ref,
          detail,
        };
      }
      return {
        ok: false,
        reason: "PUSH_DELETE_FAILED",
        ref,
        detail,
      };
    }
  }
  return {
    ok: true,
    reason: opts.skipPush
      ? delLocal.ok
        ? "DELETED_LOCAL"
        : "DELETED_LOCAL_MISSING"
      : "DELETED",
    ref,
  };
}

export function listRemoteRickGateRefs(opts: {
  repoDir?: string;
  remote?: string;
}): {
  ok: boolean;
  refs: Array<{ gateId: string; sha: string }>;
  detail?: string;
} {
  const repoDir = opts.repoDir || rickRepoRoot();
  const remote = opts.remote || "origin";
  const ls = git(["ls-remote", remote, `${RICK_GATES_REF_PREFIX}*`], {
    cwd: repoDir,
  });
  if (!ls.ok && !ls.stdout.trim()) {
    return { ok: false, refs: [], detail: ls.stderr.slice(0, 400) };
  }
  const refs: Array<{ gateId: string; sha: string }> = [];
  for (const line of ls.stdout.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    const [sha, ref] = t.split(/\s+/);
    if (!sha || !ref?.startsWith(RICK_GATES_REF_PREFIX)) continue;
    const gateId = ref.slice(RICK_GATES_REF_PREFIX.length);
    if (!/^dhg_[a-f0-9]+$/.test(gateId)) continue;
    refs.push({ gateId, sha: sha.toLowerCase() });
  }
  return { ok: true, refs };
}

function parseBundle(raw: string): GateRefBundle | null {
  try {
    const j = JSON.parse(raw.replace(/^\uFEFF/, "")) as GateRefBundle;
    if (j.kind !== RICK_GATES_BUNDLE_KIND) return null;
    if (!j.gate || j.gate.kind !== DISCORD_HUMAN_GATE_SCHEMA) return null;
    if (j.gate_id !== j.gate.gate_id) return null;
    return j;
  } catch {
    return null;
  }
}

function bindCheckBundle(b: GateRefBundle): string | null {
  if (!/^[0-9a-f]{40}$/.test(b.bound_head || "")) return "BOUND_HEAD_INVALID";
  if (!/^[0-9a-f]{64}$/.test(b.bound_diff_sha256 || "")) {
    return "BOUND_DIFF_INVALID";
  }
  if (!/^[0-9a-f]{40}$/.test(b.bound_base_sha || "")) {
    return "BOUND_BASE_SHA_INVALID";
  }
  if ((b.bound_base_ref || "main") !== "main") return "PR_BASE_REF_NOT_MAIN";
  if (b.bound_head !== b.gate.bound_head) return "BUNDLE_HEAD_MISMATCH";
  if (b.bound_diff_sha256 !== b.gate.bound_diff_sha256) {
    return "BUNDLE_DIFF_MISMATCH";
  }
  if (b.bound_base_sha !== b.gate.bound_base_sha) {
    return "BUNDLE_BASE_SHA_MISMATCH";
  }
  if (String(b.supervisor_review_id) !== String(b.gate.supervisor_review_id)) {
    return "BUNDLE_SUPERVISOR_MISMATCH";
  }
  const { gateSha256 } = buildGateRefBundle(b.gate);
  if (gateSha256 !== b.gate_sha256.toLowerCase()) {
    return "GATE_SHA256_MISMATCH";
  }
  return null;
}

export function fetchVerifyAndMaterializeGateRef(opts: {
  gateId: string;
  repoDir?: string;
  remote?: string;
  hermesHome?: string;
  localOnly?: boolean;
}): MaterializeGateRefResult {
  const markers: Record<string, string> = {
    RICK_GATES_REF_TRANSPORT: "YES",
    BIND_CHECK_REQUIRED: "YES",
    HOURLY_UNATTENDED_POLLING: "OFF",
    MERGE_AUTHORITY: "NO",
    NOTIFICATION_ONLY: "YES",
  };
  const repoDir = opts.repoDir || rickRepoRoot();
  const remote = opts.remote || "origin";
  let ref: string;
  try {
    ref = gateRefName(opts.gateId);
  } catch {
    return { ok: false, reason: "GATE_ID_MALFORMED", markers };
  }
  if (!opts.localOnly) {
    const fetch = git(["fetch", remote, `+${ref}:${ref}`], { cwd: repoDir });
    if (!fetch.ok) {
      return {
        ok: false,
        reason: "FETCH_REF_FAILED",
        gateId: opts.gateId,
        detail: (fetch.stderr || fetch.stdout).slice(0, 600),
        markers: { ...markers, FETCH: "FAIL" },
      };
    }
    markers.FETCH = "PASS";
  }
  const cat = git(["cat-file", "-p", ref], { cwd: repoDir });
  if (!cat.ok) {
    return {
      ok: false,
      reason: "CAT_REF_FAILED",
      gateId: opts.gateId,
      detail: cat.stderr.slice(0, 400),
      markers,
    };
  }
  const bundle = parseBundle(cat.stdout);
  if (!bundle) {
    return {
      ok: false,
      reason: "BUNDLE_PARSE_FAILED",
      gateId: opts.gateId,
      markers: { ...markers, BUNDLE_SCHEMA: "FAIL" },
    };
  }
  markers.BUNDLE_SCHEMA = "PASS";
  const bindFail = bindCheckBundle(bundle);
  if (bindFail) {
    return {
      ok: false,
      reason: bindFail,
      gateId: opts.gateId,
      markers: { ...markers, BIND_CHECK: "FAIL" },
    };
  }
  markers.BIND_CHECK = "PASS";
  const { canonicalGateJson, gateSha256 } = buildGateRefBundle(bundle.gate);
  const tmpGate = path.join(
    os.tmpdir(),
    `rick-gates-mat-${opts.gateId}-${process.pid}.json`,
  );
  fs.writeFileSync(tmpGate, canonicalGateJson, "utf8");
  try {
    const ingress = ingressExactGateBytes({
      gateId: opts.gateId,
      sourcePath: tmpGate,
      expectedSha256: gateSha256,
      repoRoot: repoDir,
    });
    if (!ingress.ok && ingress.reason !== "ALREADY_PRESENT_HASH_MATCH") {
      return {
        ok: false,
        reason: ingress.reason,
        gateId: opts.gateId,
        gateSha256,
        markers: { ...markers, ...ingress.markers, INGRESS: "FAIL" },
      };
    }
    markers.INGRESS = "PASS";
    let runtimePath: string | undefined;
    const hermes =
      opts.hermesHome ||
      process.env.HERMES_HOME ||
      (process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, "hermes")
        : null);
    if (hermes) {
      const runtimeDir = path.join(hermes, "rick-discord-human-gates");
      fs.mkdirSync(runtimeDir, { recursive: true });
      runtimePath = path.join(runtimeDir, `${opts.gateId}.json`);
      if (fs.existsSync(runtimePath)) {
        const existing = sha256Buf(fs.readFileSync(runtimePath));
        if (existing !== gateSha256) {
          return {
            ok: false,
            reason: "RUNTIME_EXISTS_DIFFERENT_HASH",
            gateId: opts.gateId,
            gateSha256,
            ingressPath: ingress.destPath,
            runtimePath,
            markers: {
              ...markers,
              RUNTIME_MATERIALIZE: "FAIL",
              RUNTIME_SHA256_MATCH: "FAIL",
            },
          };
        }
        markers.RUNTIME_MATERIALIZE = "ALREADY_PRESENT";
      } else {
        fs.copyFileSync(tmpGate, runtimePath);
        const destSha = sha256Buf(fs.readFileSync(runtimePath));
        if (destSha !== gateSha256) {
          try {
            fs.unlinkSync(runtimePath);
          } catch {
            /* ignore */
          }
          return {
            ok: false,
            reason: "RUNTIME_SHA256_MISMATCH",
            gateId: opts.gateId,
            markers: { ...markers, RUNTIME_MATERIALIZE: "FAIL" },
          };
        }
        markers.RUNTIME_MATERIALIZE = "COPIED";
      }
    } else {
      markers.RUNTIME_MATERIALIZE = "SKIP_NO_HERMES";
    }
    if (hermes) {
      const receiptDir = path.join(hermes, "rick-gates-ref-poll");
      fs.mkdirSync(receiptDir, { recursive: true });
      const receipt = {
        schemaVersion: 1,
        kind: "rick.gates_ref_poll_receipt_v1",
        gate_id: opts.gateId,
        gate_sha256: gateSha256,
        ref,
        pulled_at: new Date().toISOString(),
        ingress_path: ingress.destPath,
        runtime_path: runtimePath || null,
        bind_check: "PASS",
        status: bundle.status,
      };
      const receiptPath = path.join(receiptDir, `${opts.gateId}.json`);
      void writeAtomicJson(receiptPath, receipt);
      // Sync durability for sync callers (poll / smoke) — same bytes as writeAtomicJson.
      const tmpR = `${receiptPath}.tmp.${process.pid}`;
      fs.writeFileSync(tmpR, `${JSON.stringify(receipt, null, 2)}\n`);
      fs.renameSync(tmpR, receiptPath);
    }
    return {
      ok: true,
      reason: "MATERIALIZED",
      gateId: opts.gateId,
      gateSha256,
      ingressPath: ingress.destPath,
      runtimePath,
      markers: { ...markers, PULL: "PASS" },
    };
  } finally {
    try {
      fs.unlinkSync(tmpGate);
    } catch {
      /* ignore */
    }
  }
}

/** Sync: flip PENDING→STALE with supersede reason across known store dirs. */
export function markGateSupersededOnDisk(opts: {
  gateId: string;
  reason: string;
  gate?: DiscordHumanGate | null;
  hermesHome?: string | null;
}): number {
  const dirs: string[] = [];
  if (process.env.RICK_DISCORD_HUMAN_GATE_DIR) {
    dirs.push(path.resolve(process.env.RICK_DISCORD_HUMAN_GATE_DIR));
  }
  const hermes =
    opts.hermesHome ||
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes) dirs.push(path.join(hermes, "rick-discord-human-gates"));
  dirs.push(
    path.join(rickRepoRoot(), ".hermes", "development", "discord-human-gates"),
  );
  const unique = [...new Set(dirs)];
  let wrote = 0;
  const now = new Date().toISOString();
  for (const dir of unique) {
    const p = path.join(dir, `${opts.gateId}.json`);
    let base: DiscordHumanGate | null = opts.gate || null;
    try {
      if (fs.existsSync(p)) {
        base = JSON.parse(
          fs.readFileSync(p, "utf8").replace(/^\uFEFF/, ""),
        ) as DiscordHumanGate;
      }
    } catch {
      continue;
    }
    if (!base?.gate_id) continue;
    if (base.status === "CONSUMED") continue;
    if (base.status === "APPROVED") continue;
    if (base.status === "STALE" && base.stale_reason === opts.reason) {
      wrote++;
      continue;
    }
    const stale: DiscordHumanGate = {
      ...base,
      status: "STALE",
      stale_at: now,
      stale_reason: opts.reason,
    };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(p, `${JSON.stringify(stale, null, 2)}\n`, "utf8");
    wrote++;
  }
  return wrote;
}

function hermesGatePath(hermesHome: string | null | undefined, gateId: string): string | null {
  if (!hermesHome) return null;
  return path.join(hermesHome, "rick-discord-human-gates", `${gateId}.json`);
}

export function readHermesRuntimeGate(
  hermesHome: string | null | undefined,
  gateId: string,
): DiscordHumanGate | null {
  const p = hermesGatePath(hermesHome, gateId);
  if (!p || !fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "")) as DiscordHumanGate;
  } catch {
    return null;
  }
}

/** APPROVED, or race-STALE, whose bound head already landed → CONSUMED. Never STALE. */
export function reconcileLandedGateOnDisk(opts: {
  gateId: string;
  gate?: DiscordHumanGate | null;
  hermesHome?: string | null;
}): DiscordHumanGate | null {
  const dirs: string[] = [];
  if (process.env.RICK_DISCORD_HUMAN_GATE_DIR) {
    dirs.push(path.resolve(process.env.RICK_DISCORD_HUMAN_GATE_DIR));
  }
  const hermes =
    opts.hermesHome ||
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  if (hermes) dirs.push(path.join(hermes, "rick-discord-human-gates"));
  dirs.push(path.join(rickRepoRoot(), ".hermes", "development", "discord-human-gates"));
  let written: DiscordHumanGate | null = null;
  const now = new Date().toISOString();
  for (const dir of [...new Set(dirs)]) {
    const p = path.join(dir, `${opts.gateId}.json`);
    let base: DiscordHumanGate | null = null;
    try {
      if (fs.existsSync(p)) {
        base = JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "")) as DiscordHumanGate;
      }
    } catch {
      continue;
    }
    if (!base?.gate_id) continue;
    if (base.status !== "APPROVED" && !isPollMergeRaceStale(base)) continue;
    const receiptId = `exr_${createHash("sha256")
      .update(`${base.gate_id}|${base.bound_head}|reconcile-landed`)
      .digest("hex")
      .slice(0, 24)}`;
    const consumed: DiscordHumanGate = {
      ...base,
      status: "CONSUMED",
      consumed_at: base.consumed_at || now,
      execution_receipt_id: base.execution_receipt_id || receiptId,
      stale_at: null,
      stale_reason: null,
    };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(p, `${JSON.stringify(consumed, null, 2)}\n`, "utf8");
    written = consumed;
  }
  return written;
}

function loadGateFromRef(
  gateId: string,
  repoDir: string,
): DiscordHumanGate | null {
  try {
    const ref = gateRefName(gateId);
    const cat = git(["cat-file", "-p", ref], { cwd: repoDir });
    if (!cat.ok) return null;
    return parseBundle(cat.stdout)?.gate || null;
  } catch {
    return null;
  }
}

export function pollRickGatesRefs(opts: {
  repoDir?: string;
  remote?: string;
  hermesHome?: string;
  maxNew?: number;
  /** Inject for tests — skip live origin/main + PR view. */
  assessCurrency?: (gate: DiscordHumanGate) => {
    ok: boolean;
    supersede?: boolean;
    reconcileConsumed?: boolean;
    reason?: string;
    detail?: string;
  };
}): PollRickGatesResult {
  const listed = listRemoteRickGateRefs({
    repoDir: opts.repoDir,
    remote: opts.remote,
  });
  if (!listed.ok) {
    return {
      ok: false,
      listed: 0,
      materialized: [],
      skipped: [],
      superseded: [],
      reconciled: [],
      pendingUndispatched: [],
      dispatchNeeded: [],
      failed: [],
      detail: listed.detail,
    };
  }
  const hermes =
    opts.hermesHome ||
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : null);
  const repoDir = opts.repoDir || rickRepoRoot();
  const remote = opts.remote || "origin";
  const materialized: string[] = [];
  const skipped: string[] = [];
  const superseded: string[] = [];
  const reconciled: string[] = [];
  const failed: Array<{ gateId: string; reason: string }> = [];
  const maxNew = opts.maxNew ?? 20;
  let pulled = 0;

  const { assessPrMergeGateCurrency } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("./gate-currency") as typeof import("./gate-currency");

  for (const r of listed.refs) {
    if (pulled >= maxNew) break;

    // Fetch ref into local repo (no Hermes write yet).
    const fetch = git(["fetch", remote, `+${gateRefName(r.gateId)}:${gateRefName(r.gateId)}`], {
      cwd: repoDir,
    });
    if (!fetch.ok) {
      failed.push({
        gateId: r.gateId,
        reason: "FETCH_REF_FAILED",
      });
      continue;
    }

    const gate = loadGateFromRef(r.gateId, repoDir);
    if (!gate) {
      failed.push({ gateId: r.gateId, reason: "BUNDLE_PARSE_FAILED" });
      continue;
    }

    const bindFail = bindCheckBundle({
      schemaVersion: 1,
      kind: RICK_GATES_BUNDLE_KIND,
      gate_id: gate.gate_id,
      gate_sha256: buildGateRefBundle(gate).gateSha256,
      bound_head: gate.bound_head,
      bound_diff_sha256: gate.bound_diff_sha256,
      bound_base_ref: gate.bound_base_ref || "main",
      bound_base_sha: gate.bound_base_sha,
      pr_number: gate.pr_number,
      branch: gate.branch,
      supervisor_review_id: gate.supervisor_review_id,
      status: gate.status,
      published_at: new Date().toISOString(),
      gate,
    });
    if (bindFail) {
      failed.push({ gateId: r.gateId, reason: bindFail });
      continue;
    }

    if (gate.gate_type === "PR_MERGE") {
      const localGate = readHermesRuntimeGate(hermes, r.gateId);
      const currencyGate =
        localGate &&
        (localGate.status === "APPROVED" || isPollMergeRaceStale(localGate))
          ? localGate
          : gate;
      const cur = opts.assessCurrency
        ? opts.assessCurrency(currencyGate)
        : assessPrMergeGateCurrency({ gate: currencyGate, repoDir });
      if (!cur.ok && cur.reconcileConsumed) {
        const consumed = reconcileLandedGateOnDisk({
          gateId: r.gateId,
          gate: currencyGate,
          hermesHome: hermes,
        });
        if (consumed) {
          enqueuePostApproveAutoSyncSync({
            gate_id: consumed.gate_id,
            pr_number: consumed.pr_number,
            merge_commit: null,
            bound_head: consumed.bound_head,
            execution_receipt_id: consumed.execution_receipt_id,
          });
          reconciled.push(r.gateId);
        }
        continue;
      }
      if (!cur.ok && cur.supersede && currencyGate.status === "APPROVED") {
        skipped.push(r.gateId);
        continue;
      }
      if (!cur.ok && cur.supersede) {
        const reason = cur.reason || "GATE_SUPERSEDED_STALE_BIND";
        markGateSupersededOnDisk({
          gateId: r.gateId,
          reason,
          gate,
          hermesHome: hermes,
        });
        deleteRickGatesRef({ gateId: r.gateId, repoDir, remote });
        superseded.push(r.gateId);
        continue;
      }
      if (!cur.ok && !cur.supersede) {
        failed.push({
          gateId: r.gateId,
          reason: cur.reason || "CURRENCY_CHECK_FAILED",
        });
        continue;
      }
    }

    // Also currency-check existing local PENDING copies even when skipped.
    if (hermes) {
      const runtimePath = path.join(
        hermes,
        "rick-discord-human-gates",
        `${r.gateId}.json`,
      );
      if (fs.existsSync(runtimePath)) {
        try {
          const local = JSON.parse(
            fs.readFileSync(runtimePath, "utf8").replace(/^\uFEFF/, ""),
          ) as DiscordHumanGate;
          if (local.status === "PENDING" && local.gate_type === "PR_MERGE") {
            const cur = opts.assessCurrency
              ? opts.assessCurrency(local)
              : assessPrMergeGateCurrency({ gate: local, repoDir });
            if (!cur.ok && cur.supersede) {
              markGateSupersededOnDisk({
                gateId: r.gateId,
                reason: cur.reason || "GATE_SUPERSEDED_STALE_BIND",
                gate: local,
                hermesHome: hermes,
              });
              deleteRickGatesRef({ gateId: r.gateId, repoDir, remote });
              superseded.push(r.gateId);
              continue;
            }
          }
        } catch {
          /* ignore */
        }
        skipped.push(r.gateId);
        continue;
      }
    }

    const res = fetchVerifyAndMaterializeGateRef({
      gateId: r.gateId,
      repoDir,
      remote,
      hermesHome: hermes || undefined,
      localOnly: true,
    });
    if (res.ok) {
      materialized.push(r.gateId);
      pulled++;
    } else if (res.reason === "RUNTIME_EXISTS_DIFFERENT_HASH") {
      skipped.push(r.gateId);
    } else {
      failed.push({ gateId: r.gateId, reason: res.reason });
    }
  }
  const pendingUndispatched = hermes
    ? listPendingUndispatchedPrGates(hermes)
    : [];
  const dispatchNeeded = [
    ...new Set([...materialized, ...pendingUndispatched]),
  ].sort();
  return {
    ok: failed.length === 0,
    listed: listed.refs.length,
    materialized,
    skipped,
    superseded,
    reconciled,
    pendingUndispatched,
    dispatchNeeded,
    failed,
  };
}
