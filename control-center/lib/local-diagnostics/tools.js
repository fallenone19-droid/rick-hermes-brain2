/**
 * Structured read-only local diagnostic tools.
 * No arbitrary shell / PowerShell / cmd. Fixed schemas only.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { LIMITS, truncateBytes } from "./limits.js";
import { resolveAllowedPath, resolveRepoAlias } from "./path-guard.js";
import {
  isSecretPath,
  secretFileMetadata,
  redactDiagnosticsPayload,
  redactTextSecrets,
} from "./secrets.js";
import { runFixedArgv } from "./fixed-argv.js";
import {
  RUNTIME_SYNC_MANIFEST_FILENAME,
  loadRuntimeSyncManifest,
  deriveRuntimeFreshnessCc,
  tryObserveOriginMainSha,
} from "../runtime-sync-status.js";

export const STRUCTURED_TOOLS = Object.freeze([
  "filesystem.exists",
  "filesystem.stat",
  "filesystem.list",
  "filesystem.read_text",
  "json.read",
  "file.sha256",
  "git.head",
  "git.origin_main",
  "git.status",
  "git.branch",
  "git.is_ancestor",
  "process.status",
  "runtime.manifests",
  "logs.tail",
]);

/** Known Rick process IDs only — no arbitrary process queries. */
export const KNOWN_PROCESS_IDS = Object.freeze([
  "control_center",
  "hermes",
  "discord_gateway",
]);

const KNOWN_PROCESS_MATCHERS = Object.freeze({
  control_center: [/rick-control-center/i, /control-center\/server\.js/i],
  hermes: [/hermes/i, /ollama/i],
  discord_gateway: [/discord.*gateway/i, /rick-discord/i],
});

const DEPLOYED_CC_MANIFEST = "CONTROL_CENTER_DEPLOYED_MANIFEST.json";

function fail(code, message, extra = {}) {
  return {
    ok: false,
    status: "BLOCKED",
    errorCode: code,
    message,
    epistemology: "BLOCKED",
    ...extra,
  };
}

function observed(data, extra = {}) {
  return {
    ok: true,
    status: "OK",
    epistemology: "OBSERVED",
    ...data,
    ...extra,
  };
}

function unknown(message, extra = {}) {
  return {
    ok: true,
    status: "UNKNOWN",
    epistemology: "UNKNOWN",
    message,
    ...extra,
  };
}

function resolveTarget(input, cfg) {
  const alias = input.target || input.repo || input.pathAlias || null;
  const rel = input.relative || input.rel || null;
  const rawPath = input.path || null;

  if (alias && cfg.aliases[alias]) {
    return {
      resolved: resolveAllowedPath(alias, { ...cfg, relative: rel || undefined }),
      targetAlias: alias,
    };
  }
  if (rawPath) {
    // Raw paths only accepted when they already sit under allowlist (no Windows roots).
    return {
      resolved: resolveAllowedPath(rawPath, cfg),
      targetAlias: alias || null,
    };
  }
  if (alias) {
    return {
      resolved: {
        ok: false,
        code: "UNKNOWN_ALIAS",
        message: `unknown alias: ${alias}`,
      },
      targetAlias: alias,
    };
  }
  return {
    resolved: {
      ok: false,
      code: "TARGET_REQUIRED",
      message: "target alias or path required",
    },
    targetAlias: null,
  };
}

export async function toolFilesystemExists(input, cfg) {
  const { resolved, targetAlias } = resolveTarget(input, cfg);
  if (!resolved.ok) return { ...fail(resolved.code, resolved.message), targetAlias };
  return observed({
    targetAlias,
    path: resolved.abs,
    exists: Boolean(resolved.exists),
  });
}

export async function toolFilesystemStat(input, cfg) {
  const { resolved, targetAlias } = resolveTarget(input, cfg);
  if (!resolved.ok) return { ...fail(resolved.code, resolved.message), targetAlias };
  if (!resolved.exists) {
    return observed({ targetAlias, path: resolved.abs, exists: false });
  }
  const st = fs.statSync(resolved.realpath || resolved.abs);
  return observed({
    targetAlias,
    path: resolved.abs,
    exists: true,
    isFile: st.isFile(),
    isDirectory: st.isDirectory(),
    size: st.size,
    mtimeMs: st.mtimeMs,
    mode: st.mode,
  });
}

export async function toolFilesystemList(input, cfg) {
  const { resolved, targetAlias } = resolveTarget(input, cfg);
  if (!resolved.ok) return { ...fail(resolved.code, resolved.message), targetAlias };
  if (!resolved.exists) {
    return observed({ targetAlias, path: resolved.abs, exists: false, entries: [] });
  }
  const abs = resolved.realpath || resolved.abs;
  const st = fs.statSync(abs);
  if (!st.isDirectory()) {
    return fail("NOT_A_DIRECTORY", "path is not a directory", { targetAlias });
  }
  const limit = Math.min(
    Number(input.limit) || LIMITS.MAX_DIR_ENTRIES,
    LIMITS.MAX_DIR_ENTRIES,
  );
  const names = fs.readdirSync(abs).slice(0, limit);
  const entries = names.map((name) => {
    const child = path.join(abs, name);
    let kind = "unknown";
    try {
      const cst = fs.lstatSync(child);
      if (cst.isDirectory()) kind = "dir";
      else if (cst.isSymbolicLink()) kind = "symlink";
      else if (cst.isFile()) kind = "file";
    } catch {
      /* */
    }
    return {
      name,
      kind,
      secretDenied: isSecretPath(child),
    };
  });
  return observed({
    targetAlias,
    path: abs,
    entries,
    truncated: fs.readdirSync(abs).length > limit,
    limit,
  });
}

export async function toolFilesystemReadText(input, cfg) {
  const { resolved, targetAlias } = resolveTarget(input, cfg);
  if (!resolved.ok) return { ...fail(resolved.code, resolved.message), targetAlias };
  if (!resolved.exists) {
    return observed({ targetAlias, path: resolved.abs, exists: false });
  }
  const abs = resolved.realpath || resolved.abs;
  if (isSecretPath(abs)) {
    return {
      ...fail("SECRET_FILE_DENIED", "secret file contents denied", {
        targetAlias,
        ...secretFileMetadata(true),
      }),
      redactionApplied: true,
    };
  }
  const st = fs.statSync(abs);
  if (!st.isFile()) return fail("NOT_A_FILE", "not a regular file", { targetAlias });
  if (st.size > LIMITS.MAX_FILE_BYTES) {
    return fail("FILE_TOO_LARGE", `file exceeds ${LIMITS.MAX_FILE_BYTES} byte limit`, {
      targetAlias,
      size: st.size,
    });
  }
  const buf = fs.readFileSync(abs);
  // Reject obvious binary
  if (buf.includes(0)) {
    return fail("BINARY_DENIED", "binary files denied — text only", { targetAlias });
  }
  const raw = buf.toString("utf8");
  const redacted = redactTextSecrets(raw);
  const cut = truncateBytes(redacted, LIMITS.MAX_TEXT_CHARS);
  return observed({
    targetAlias,
    path: abs,
    text: cut.text,
    truncated: cut.truncated,
    bytes: cut.bytes,
    redactionApplied: redacted !== raw,
  });
}

export async function toolJsonRead(input, cfg) {
  const read = await toolFilesystemReadText(input, cfg);
  if (!read.ok) return read;
  if (read.exists === false) return read;
  let parsed;
  try {
    parsed = JSON.parse(String(read.text || "").replace(/^\uFEFF/, ""));
  } catch (e) {
    return fail("JSON_PARSE_ERROR", e instanceof Error ? e.message : String(e), {
      targetAlias: read.targetAlias,
    });
  }
  const redacted = redactDiagnosticsPayload(parsed);
  return observed({
    targetAlias: read.targetAlias,
    path: read.path,
    json: redacted,
    redactionApplied: true,
  });
}

export async function toolFileSha256(input, cfg) {
  const { resolved, targetAlias } = resolveTarget(input, cfg);
  if (!resolved.ok) return { ...fail(resolved.code, resolved.message), targetAlias };
  if (!resolved.exists) {
    return observed({ targetAlias, path: resolved.abs, exists: false });
  }
  const abs = resolved.realpath || resolved.abs;
  if (isSecretPath(abs)) {
    return {
      ...fail("SECRET_FILE_DENIED", "secret file hash denied", {
        targetAlias,
        ...secretFileMetadata(true),
      }),
      redactionApplied: true,
    };
  }
  const st = fs.statSync(abs);
  if (!st.isFile()) return fail("NOT_A_FILE", "not a regular file", { targetAlias });
  if (st.size > LIMITS.MAX_FILE_BYTES * 4) {
    return fail("FILE_TOO_LARGE", "file too large for sha256 probe", {
      targetAlias,
      size: st.size,
    });
  }
  const hash = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
  return observed({ targetAlias, path: abs, sha256: hash, size: st.size });
}

async function gitRevParse(repoAbs, ref, timeoutMs) {
  return runFixedArgv("git", ["rev-parse", ref], {
    cwd: repoAbs,
    timeoutMs: timeoutMs || LIMITS.GIT_TIMEOUT_MS,
  });
}

export async function toolGitHead(input, cfg) {
  const repoAlias = String(input.repo || input.target || "canonical_repo");
  const resolved = resolveRepoAlias(repoAlias, cfg);
  if (!resolved.ok) {
    return fail(resolved.code, resolved.message, { targetAlias: repoAlias });
  }
  if (!resolved.exists) {
    return unknown("repo path missing", { targetAlias: repoAlias, path: resolved.abs });
  }
  const r = await gitRevParse(resolved.realpath || resolved.abs, "HEAD");
  if (r.timedOut) {
    return fail("TIMEOUT", "git.head timed out", { targetAlias: repoAlias });
  }
  if (!r.ok) {
    return unknown("git.head unavailable", {
      targetAlias: repoAlias,
      detail: (r.stderr || "").slice(0, 200),
    });
  }
  return observed({
    targetAlias: repoAlias,
    head: r.stdout.trim(),
  });
}

export async function toolGitOriginMain(input, cfg) {
  const repoAlias = String(input.repo || input.target || "canonical_repo");
  const resolved = resolveRepoAlias(repoAlias, cfg);
  if (!resolved.ok) {
    return fail(resolved.code, resolved.message, { targetAlias: repoAlias });
  }
  if (!resolved.exists) {
    return unknown("repo path missing", { targetAlias: repoAlias, path: resolved.abs });
  }
  // No fetch in Stage 1 — local refs/remotes/origin/main only.
  const r = await gitRevParse(
    resolved.realpath || resolved.abs,
    "refs/remotes/origin/main",
  );
  if (r.timedOut) {
    return fail("TIMEOUT", "git.origin_main timed out", { targetAlias: repoAlias });
  }
  if (!r.ok) {
    return unknown("origin/main unavailable (no fetch in Stage 1)", {
      targetAlias: repoAlias,
      detail: (r.stderr || "").slice(0, 200),
    });
  }
  return observed({
    targetAlias: repoAlias,
    originMain: r.stdout.trim(),
  });
}

export async function toolGitStatus(input, cfg) {
  const repoAlias = String(input.repo || input.target || "canonical_repo");
  const resolved = resolveRepoAlias(repoAlias, cfg);
  if (!resolved.ok) {
    return fail(resolved.code, resolved.message, { targetAlias: repoAlias });
  }
  if (!resolved.exists) {
    return unknown("repo path missing", { targetAlias: repoAlias, path: resolved.abs });
  }
  const cwd = resolved.realpath || resolved.abs;
  const r = await runFixedArgv(
    "git",
    ["status", "--porcelain=v1", "--branch", "--untracked-files=no"],
    { cwd, timeoutMs: LIMITS.GIT_TIMEOUT_MS },
  );
  if (r.timedOut) {
    return fail("TIMEOUT", "git.status timed out", { targetAlias: repoAlias });
  }
  if (!r.ok) {
    return unknown("git.status unavailable", {
      targetAlias: repoAlias,
      detail: (r.stderr || "").slice(0, 200),
    });
  }
  const lines = r.stdout.split("\n").filter(Boolean);
  const branchLine = lines.find((l) => l.startsWith("## ")) || "";
  const dirtyLines = lines.filter((l) => !l.startsWith("## "));
  const cut = truncateBytes(r.stdout, LIMITS.MAX_TEXT_CHARS);
  return observed({
    targetAlias: repoAlias,
    branchHeader: branchLine.slice(0, 200),
    dirty: dirtyLines.length > 0,
    dirtyCount: dirtyLines.length,
    porcelain: cut.text,
    truncated: cut.truncated,
    worktreeState: dirtyLines.length > 0 ? "DIRTY" : "CLEAN",
  });
}

export async function toolGitBranch(input, cfg) {
  const repoAlias = String(input.repo || input.target || "canonical_repo");
  const resolved = resolveRepoAlias(repoAlias, cfg);
  if (!resolved.ok) {
    return fail(resolved.code, resolved.message, { targetAlias: repoAlias });
  }
  if (!resolved.exists) {
    return unknown("repo path missing", { targetAlias: repoAlias, path: resolved.abs });
  }
  const r = await runFixedArgv("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    cwd: resolved.realpath || resolved.abs,
    timeoutMs: LIMITS.GIT_TIMEOUT_MS,
  });
  if (r.timedOut) {
    return fail("TIMEOUT", "git.branch timed out", { targetAlias: repoAlias });
  }
  if (!r.ok) {
    return unknown("git.branch unavailable", { targetAlias: repoAlias });
  }
  return observed({ targetAlias: repoAlias, branch: r.stdout.trim() });
}

export async function toolGitIsAncestor(input, cfg) {
  const repoAlias = String(input.repo || input.target || "canonical_repo");
  const older = String(input.older || "").trim();
  const newer = String(input.newer || "").trim();
  if (!/^[0-9a-fA-F]{7,40}$/.test(older) || !/^[0-9a-fA-F]{7,40}$/.test(newer)) {
    return fail("INVALID_SHA", "older/newer must be hex SHAs", {
      targetAlias: repoAlias,
    });
  }
  const resolved = resolveRepoAlias(repoAlias, cfg);
  if (!resolved.ok) {
    return fail(resolved.code, resolved.message, { targetAlias: repoAlias });
  }
  if (!resolved.exists) {
    return unknown("repo path missing", { targetAlias: repoAlias, path: resolved.abs });
  }
  const r = await runFixedArgv(
    "git",
    ["merge-base", "--is-ancestor", older, newer],
    {
      cwd: resolved.realpath || resolved.abs,
      timeoutMs: LIMITS.GIT_TIMEOUT_MS,
    },
  );
  if (r.timedOut) {
    return fail("TIMEOUT", "git.is_ancestor timed out", { targetAlias: repoAlias });
  }
  if (r.exitCode === 0) {
    return observed({
      targetAlias: repoAlias,
      isAncestor: true,
      older,
      newer,
    });
  }
  if (r.exitCode === 1) {
    return observed({
      targetAlias: repoAlias,
      isAncestor: false,
      older,
      newer,
    });
  }
  return unknown("git.is_ancestor unavailable", {
    targetAlias: repoAlias,
    detail: (r.stderr || "").slice(0, 200),
  });
}

/**
 * Read-only known-process probe. Never arbitrary PIDs/names from the model.
 */
export async function toolProcessStatus(input, cfg) {
  const id = String(input.known_process_id || input.processId || "").trim();
  if (!KNOWN_PROCESS_IDS.includes(id)) {
    return fail("UNKNOWN_PROCESS_ID", "only known Rick process ids allowed", {
      allowed: [...KNOWN_PROCESS_IDS],
    });
  }
  const matchers = KNOWN_PROCESS_MATCHERS[id] || [];
  // Prefer /proc scan (no shell). Fall back to UNKNOWN.
  try {
    if (fs.existsSync("/proc")) {
      const pids = fs.readdirSync("/proc").filter((n) => /^\d+$/.test(n));
      const hits = [];
      for (const pid of pids.slice(0, 2000)) {
        let cmd = "";
        try {
          cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").replace(/\0/g, " ");
        } catch {
          continue;
        }
        if (matchers.some((re) => re.test(cmd))) {
          hits.push({ pid, cmdline: cmd.slice(0, 160) });
          if (hits.length >= 5) break;
        }
      }
      return observed({
        knownProcessId: id,
        running: hits.length > 0,
        matches: hits,
      });
    }
  } catch {
    /* fall through */
  }
  return unknown("process probe unavailable on this host", {
    knownProcessId: id,
  });
}

function safeManifestSummary(loaded, label, opts = {}) {
  if (!loaded?.manifest) {
    return {
      label,
      present: false,
      path: loaded?.path || null,
      status: "MISSING",
    };
  }
  const m = loaded.manifest;
  const freshness = deriveRuntimeFreshnessCc({
    manifest: m,
    observedCanonicalCommit: tryObserveOriginMainSha({
      rickRoot: opts.rickRoot,
    }),
  });
  return {
    label,
    present: true,
    path: loaded.path,
    schemaVersion: m.schemaVersion ?? null,
    canonicalCommit: m.canonicalCommit ?? null,
    syncedAt: m.syncedAt ?? null,
    windowsRuntimeCurrent: m.windowsRuntimeStatus?.current ?? null,
    hermesCurrent: m.hermesStatus?.current ?? null,
    controlCenterCurrent: m.controlCenterStatus?.current ?? null,
    discordCurrent: m.discordStatus?.current ?? null,
    freshnessStatus: freshness.status,
    freshnessReason: freshness.reason,
    // Keep legacy key for older readers (now may include observed origin/main).
    freshnessWithoutObservedOrigin: freshness.status,
  };
}

export async function toolRuntimeManifests(input, cfg) {
  const summaries = [];

  // Windows / Hermes / WSL sync manifests via existing loader (read-only).
  const primaryRoot = cfg.aliases.canonical_repo || cfg.allowedRoots[0];
  const primary = loadRuntimeSyncManifest({
    rickRoot: primaryRoot,
    includeWindowsWslMounts: true,
    includeDefaultWslRuntime: true,
  });
  summaries.push(
    safeManifestSummary(primary, "runtime_sync_primary", {
      rickRoot: primaryRoot,
    }),
  );

  for (const [alias, label] of [
    ["windows_runtime", "windows_runtime_manifest"],
    ["hermes_home", "hermes_manifest"],
    ["canonical_runtime", "wsl_canonical_runtime_manifest"],
  ]) {
    const root = cfg.aliases[alias];
    if (!root) continue;
    const p = path.join(root, RUNTIME_SYNC_MANIFEST_FILENAME);
    const resolved = resolveAllowedPath(p, cfg);
    if (!resolved.ok) {
      summaries.push({
        label,
        present: false,
        path: p,
        status: "BLOCKED",
        errorCode: resolved.code,
      });
      continue;
    }
    if (!resolved.exists) {
      summaries.push({ label, present: false, path: p, status: "MISSING" });
      continue;
    }
    try {
      const raw = fs
        .readFileSync(resolved.realpath || resolved.abs, "utf8")
        .replace(/^\uFEFF/, "");
      const parsed = redactDiagnosticsPayload(JSON.parse(raw));
      summaries.push(
        safeManifestSummary({ path: resolved.abs, manifest: parsed }, label, {
          rickRoot: root,
        }),
      );
    } catch (e) {
      summaries.push({
        label,
        present: true,
        path: resolved.abs,
        status: "INVALID",
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }

  // Deployed Control Center manifest (packaged identity).
  const ccCandidates = [
    path.join(
      cfg.aliases.canonical_runtime || "",
      "control-center",
      DEPLOYED_CC_MANIFEST,
    ),
    path.join(
      cfg.aliases.canonical_repo || "",
      "control-center",
      DEPLOYED_CC_MANIFEST,
    ),
  ].filter((p) => p && !p.startsWith(path.sep + path.sep) && p.length > DEPLOYED_CC_MANIFEST.length + 2);

  let deployed = null;
  for (const cand of ccCandidates) {
    const resolved = resolveAllowedPath(cand, cfg);
    if (!resolved.ok || !resolved.exists) continue;
    try {
      const raw = fs
        .readFileSync(resolved.realpath || resolved.abs, "utf8")
        .replace(/^\uFEFF/, "");
      const parsed = redactDiagnosticsPayload(JSON.parse(raw));
      deployed = {
        label: "control_center_deployed_manifest",
        present: true,
        path: resolved.abs,
        CONTROL_CENTER_SOURCE_COMMIT:
          parsed.CONTROL_CENTER_SOURCE_COMMIT || parsed.sourceCommit || null,
        payloadHash: parsed.payloadHash || parsed.CONTROL_CENTER_PAYLOAD_HASH || null,
      };
      break;
    } catch {
      /* try next */
    }
  }
  if (!deployed) {
    deployed = {
      label: "control_center_deployed_manifest",
      present: false,
      status: "MISSING",
    };
  }
  summaries.push(deployed);

  return observed({
    manifests: summaries,
    redactionApplied: true,
  });
}

const LOG_COMPONENTS = Object.freeze({
  control_center: [
    { alias: "canonical_runtime", relative: "control-center/data/local-diagnostics-audit.jsonl" },
    { alias: "rick_local", relative: "logs/control-center.log" },
  ],
  hermes: [
    { alias: "hermes_home", relative: "logs/hermes.log" },
    { alias: "hermes_home", relative: "hermes.log" },
  ],
  discord_gateway: [
    { alias: "hermes_home", relative: "discord/gateway.log" },
    { alias: "hermes_home", relative: "logs/discord-gateway.log" },
  ],
  local_diagnostics: [
    { alias: "canonical_repo", relative: "control-center/data/local-diagnostics-audit.jsonl" },
  ],
});

export async function toolLogsTail(input, cfg) {
  const component = String(input.component || "").trim();
  const specs = LOG_COMPONENTS[component];
  if (!specs) {
    return fail("UNKNOWN_LOG_COMPONENT", "only Rick-owned log components allowed", {
      allowed: Object.keys(LOG_COMPONENTS),
    });
  }
  const maxLines = Math.min(
    Number(input.lines) || LIMITS.MAX_LOG_LINES,
    LIMITS.MAX_LOG_LINES,
  );
  for (const spec of specs) {
    const resolved = resolveAllowedPath(spec.alias, {
      ...cfg,
      relative: spec.relative,
    });
    if (!resolved.ok || !resolved.exists) continue;
    const abs = resolved.realpath || resolved.abs;
    if (isSecretPath(abs)) continue;
    const st = fs.statSync(abs);
    if (!st.isFile()) continue;
    const readBytes = Math.min(st.size, LIMITS.MAX_LOG_BYTES);
    const fd = fs.openSync(abs, "r");
    try {
      const buf = Buffer.alloc(readBytes);
      fs.readSync(fd, buf, 0, readBytes, Math.max(0, st.size - readBytes));
      const text = redactTextSecrets(buf.toString("utf8"));
      const lines = text.split(/\r?\n/).filter((l) => l.length).slice(-maxLines);
      return observed({
        component,
        path: abs,
        lines,
        lineCount: lines.length,
        redactionApplied: true,
      });
    } finally {
      fs.closeSync(fd);
    }
  }
  return unknown("no approved log file found for component", { component });
}

export const TOOL_HANDLERS = Object.freeze({
  "filesystem.exists": toolFilesystemExists,
  "filesystem.stat": toolFilesystemStat,
  "filesystem.list": toolFilesystemList,
  "filesystem.read_text": toolFilesystemReadText,
  "json.read": toolJsonRead,
  "file.sha256": toolFileSha256,
  "git.head": toolGitHead,
  "git.origin_main": toolGitOriginMain,
  "git.status": toolGitStatus,
  "git.branch": toolGitBranch,
  "git.is_ancestor": toolGitIsAncestor,
  "process.status": toolProcessStatus,
  "runtime.manifests": toolRuntimeManifests,
  "logs.tail": toolLogsTail,
});
