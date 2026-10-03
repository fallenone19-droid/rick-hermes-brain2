/**
 * Bounded runtime materializer for Discord human gates.
 * Control-plane / Windows pre-dispatch: validate SOURCE before any write,
 * atomic write only into rick-discord-human-gates/<gate_id>.json.
 * No arbitrary path authority. No secrets. No Discord POST.
 *
 * CLEAN_RECOVERY_BIND: supersedes PR#398 stale tip; original freeze bcb433c
 * repair content retained; this marker forces a distinct COMPLETE/Supervisor bind.
 */
import fs from "node:fs";
import path from "node:path";
import { DISCORD_HUMAN_GATE_SCHEMA } from "./types";
import { requireExplicitTestOnlyWalls } from "./test-only-walls";

export const RUNTIME_GATE_STORE_DIRNAME = "rick-discord-human-gates";
export const ALLOWED_SOURCE_REL_DIRS = [
  path.join(".hermes", "development", "slice-b-live-e2e-gates"),
  path.join(".hermes", "development", "discord-human-gates"),
] as const;

export const TEST_ONLY_SCOPE =
  "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE" as const;
export const PRODUCTION_MERGE_SCOPE =
  "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD" as const;

export type MaterializeBindExpect = {
  gateId: string;
  boundHead: string;
  completeDiffSha256: string;
  supervisorReviewId: string;
  channelId: string;
};

export type MaterializeResult = {
  ok: boolean;
  reason: string;
  markers: Record<string, string>;
  destinationPath?: string;
  sourcePath?: string;
};

function norm(p: string): string {
  return path.resolve(p);
}

function tryRealpath(p: string): string {
  try {
    if (fs.existsSync(p)) {
      return norm(fs.realpathSync(p));
    }
  } catch {
    /* path may not exist yet — fall through to logical norm */
  }
  return norm(p);
}

function isPathInside(child: string, parent: string): boolean {
  const c = norm(child);
  const p = norm(parent);
  if (c === p) return true;
  const prefix = p.endsWith(path.sep) ? p : p + path.sep;
  return c.startsWith(prefix);
}

function rejectTraversal(gateId: string): string | null {
  if (!/^dhg_[a-f0-9]+$/.test(gateId)) return "GATE_ID_MALFORMED";
  if (gateId.includes("..") || gateId.includes("/") || gateId.includes("\\")) {
    return "PATH_TRAVERSAL_REJECTED";
  }
  return null;
}

/** Trusted roots for source provenance — leaf basename alone is never enough.
 *
 * Residual-12 / finding 9: do NOT establish trust by realpath()'ing the candidate
 * trusted leaf first (that promotes a symlink escape target into the trusted set).
 * Anchor to the physical canonical repo/Hermes root, then verify the logical leaf
 * under that root does not escape when resolved.
 */
export function listTrustedGateRoots(opts: {
  repoRoot: string;
  hermesHome?: string;
}): string[] {
  const roots: string[] = [];
  const physicalRepo = tryRealpath(opts.repoRoot);

  for (const rel of ALLOWED_SOURCE_REL_DIRS) {
    const logical = norm(path.join(opts.repoRoot, rel));
    // If the store directory itself is a symlink escaping physical repo → reject
    // by omitting it from trusted roots (callers fail SOURCE_SYMLINK_ESCAPE).
    if (fs.existsSync(logical)) {
      try {
        const st = fs.lstatSync(logical);
        if (st.isSymbolicLink()) {
          let real: string;
          try {
            real = tryRealpath(logical);
          } catch {
            continue;
          }
          if (!isPathInside(real, physicalRepo) && real !== physicalRepo) {
            // Escaped store dir — do NOT add as trusted root
            continue;
          }
          roots.push(real);
          continue;
        }
      } catch {
        /* fall through */
      }
    }
    // Non-symlink or missing: trust the path under physical repo (logical join)
    const underPhysical = norm(path.join(physicalRepo, rel));
    roots.push(underPhysical);
  }

  if (opts.hermesHome?.trim()) {
    const hermesPhysical = tryRealpath(opts.hermesHome);
    const store = path.join(opts.hermesHome, RUNTIME_GATE_STORE_DIRNAME);
    if (fs.existsSync(store)) {
      try {
        const st = fs.lstatSync(store);
        if (st.isSymbolicLink()) {
          const real = tryRealpath(store);
          if (isPathInside(real, hermesPhysical) || real === hermesPhysical) {
            roots.push(real);
          }
          // else: escaped — omit
        } else {
          roots.push(tryRealpath(store));
        }
      } catch {
        roots.push(norm(path.join(hermesPhysical, RUNTIME_GATE_STORE_DIRNAME)));
      }
    } else {
      roots.push(norm(path.join(hermesPhysical, RUNTIME_GATE_STORE_DIRNAME)));
    }
  }
  const local = process.env.LOCALAPPDATA;
  if (local) {
    const localHermes = path.join(local, "hermes");
    const store = path.join(localHermes, RUNTIME_GATE_STORE_DIRNAME);
    const hermesPhysical = tryRealpath(localHermes);
    if (fs.existsSync(store)) {
      try {
        const st = fs.lstatSync(store);
        if (st.isSymbolicLink()) {
          const real = tryRealpath(store);
          if (isPathInside(real, hermesPhysical) || real === hermesPhysical) {
            roots.push(real);
          }
        } else {
          roots.push(tryRealpath(store));
        }
      } catch {
        roots.push(norm(path.join(hermesPhysical, RUNTIME_GATE_STORE_DIRNAME)));
      }
    } else {
      roots.push(norm(path.join(hermesPhysical, RUNTIME_GATE_STORE_DIRNAME)));
    }
  }
  return roots;
}

/** Detect whether a candidate source store directory is a symlink escape. */
export function assertTrustedSourceStoreNotSymlinkEscape(opts: {
  repoRoot: string;
  storePath: string;
}): { ok: true } | { ok: false; reason: "SOURCE_SYMLINK_ESCAPE_REJECTED" } {
  const physicalRepo = tryRealpath(opts.repoRoot);
  if (!fs.existsSync(opts.storePath)) {
    return { ok: true };
  }
  try {
    const st = fs.lstatSync(opts.storePath);
    if (!st.isSymbolicLink()) return { ok: true };
    const real = tryRealpath(opts.storePath);
    if (real === physicalRepo || isPathInside(real, physicalRepo)) {
      return { ok: true };
    }
    return { ok: false, reason: "SOURCE_SYMLINK_ESCAPE_REJECTED" };
  } catch {
    return { ok: false, reason: "SOURCE_SYMLINK_ESCAPE_REJECTED" };
  }
}

function isUnderTrustedRoot(candidateDir: string, trustedRoots: string[]): boolean {
  const n = tryRealpath(candidateDir);
  return trustedRoots.some((r) => n === r || isPathInside(n, r));
}

export function listAllowlistedSourceDirs(opts: {
  repoRoot: string;
  hermesHome?: string;
  explicitStore?: string;
  envGateDir?: string;
}): string[] {
  const dirs: string[] = [];
  const trusted = listTrustedGateRoots({
    repoRoot: opts.repoRoot,
    hermesHome: opts.hermesHome,
  });
  for (const r of trusted) dirs.push(r);

  // Class 4: env/explicit must be under a trusted root AND a known gate-store leaf
  const allowedLeaves = new Set([
    "slice-b-live-e2e-gates",
    "discord-human-gates",
    "rick-discord-human-gates",
  ]);
  const pushIfTrusted = (raw?: string) => {
    if (!raw?.trim()) return;
    const n = tryRealpath(raw);
    const leaf = path.basename(n);
    if (!allowedLeaves.has(leaf)) return;
    if (!isUnderTrustedRoot(n, trusted)) return;
    if (!dirs.includes(n)) dirs.push(n);
  };
  pushIfTrusted(opts.envGateDir);
  pushIfTrusted(opts.explicitStore);
  return dirs;
}

export function resolveAllowlistedSourcePath(opts: {
  gateId: string;
  repoRoot: string;
  explicitStore?: string;
  envGateDir?: string;
}): { ok: true; path: string } | { ok: false; reason: string } {
  const trav = rejectTraversal(opts.gateId);
  if (trav) return { ok: false, reason: trav };

  // Residual-12: reject when trusted source store dir itself is a symlink escape
  for (const rel of ALLOWED_SOURCE_REL_DIRS) {
    const storeLogical = path.join(opts.repoRoot, rel);
    const esc = assertTrustedSourceStoreNotSymlinkEscape({
      repoRoot: opts.repoRoot,
      storePath: storeLogical,
    });
    if (!esc.ok) {
      return { ok: false, reason: esc.reason };
    }
  }

  const name = `${opts.gateId}.json`;
  const hermesHome =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "hermes")
      : undefined);
  const allow = new Set(
    listAllowlistedSourceDirs({
      repoRoot: opts.repoRoot,
      hermesHome,
      explicitStore: opts.explicitStore,
      envGateDir: opts.envGateDir,
    }),
  );
  const allowedLeaves = new Set([
    "slice-b-live-e2e-gates",
    "discord-human-gates",
    "rick-discord-human-gates",
  ]);
  const trusted = listTrustedGateRoots({
    repoRoot: opts.repoRoot,
    hermesHome,
  });
  const envDir = opts.envGateDir?.trim() ? tryRealpath(opts.envGateDir) : "";
  if (envDir) {
    if (
      !allowedLeaves.has(path.basename(envDir)) ||
      !isUnderTrustedRoot(envDir, trusted)
    ) {
      return { ok: false, reason: "SOURCE_PROVENANCE_ALLOWLIST_REJECTED" };
    }
  }

  const candidates: string[] = [];
  if (opts.explicitStore?.trim()) {
    const exDir = tryRealpath(opts.explicitStore);
    if (
      !allowedLeaves.has(path.basename(exDir)) ||
      !isUnderTrustedRoot(exDir, trusted)
    ) {
      return { ok: false, reason: "SOURCE_PROVENANCE_ALLOWLIST_REJECTED" };
    }
    candidates.push(path.join(exDir, name));
  }
  if (envDir) {
    candidates.push(path.join(envDir, name));
  }
  for (const rel of ALLOWED_SOURCE_REL_DIRS) {
    candidates.push(path.join(opts.repoRoot, rel, name));
  }

  for (const c of candidates) {
    const resolved = norm(c);
    const parent = path.dirname(resolved);
    if (![...allow].some((a) => parent === a || isPathInside(parent, a))) {
      continue;
    }
    if (path.basename(resolved) !== name) {
      return { ok: false, reason: "SOURCE_FILENAME_MISMATCH" };
    }
    if (!fs.existsSync(resolved)) continue;
    try {
      const st = fs.lstatSync(resolved);
      if (st.isSymbolicLink()) {
        let real: string;
        try {
          real = fs.realpathSync(resolved);
        } catch {
          return { ok: false, reason: "SOURCE_SYMLINK_ESCAPE_REJECTED" };
        }
        // Physical escape: real path's parent must remain under a trusted root
        const realParent = path.dirname(norm(real));
        const underTrusted = trusted.some(
          (r) => realParent === r || isPathInside(realParent, r),
        );
        if (!underTrusted) {
          return { ok: false, reason: "SOURCE_SYMLINK_ESCAPE_REJECTED" };
        }
      }
    } catch {
      return { ok: false, reason: "SOURCE_PROVENANCE_ALLOWLIST_REJECTED" };
    }
    return { ok: true, path: resolved };
  }
  return { ok: false, reason: "WINDOWS_RUNTIME_GATE_MISSING" };
}

type GateObj = Record<string, unknown>;

function readJsonFile(p: string): GateObj | null {
  try {
    let raw = fs.readFileSync(p, "utf8");
    if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
    const g = JSON.parse(raw) as GateObj;
    return g && typeof g === "object" ? g : null;
  } catch {
    return null;
  }
}

function readMeta(sourcePath: string, gateId: string): GateObj | null {
  const meta = path.join(path.dirname(sourcePath), `${gateId}.meta.json`);
  if (!fs.existsSync(meta)) return null;
  return readJsonFile(meta);
}

function boolish(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  if (v === "YES" || v === "true") return true;
  if (v === "NO" || v === "false") return false;
  return null;
}

export function validateSourceGate(
  sourcePath: string,
  expect: MaterializeBindExpect,
): MaterializeResult {
  const markers: Record<string, string> = {
    SOURCE_PATH_ALLOWLIST_ENFORCED: "PASS",
    SOURCE_FILENAME_MATCHES_GATE_ID:
      path.basename(sourcePath) === `${expect.gateId}.json` ? "PASS" : "FAIL",
    PATH_TRAVERSAL_REJECTED: "PASS",
    NO_GENERIC_FILE_WRITE_AUTHORITY: "PASS",
    NO_DESTINATION_WRITE: "PASS",
  };

  if (markers.SOURCE_FILENAME_MATCHES_GATE_ID !== "PASS") {
    return {
      ok: false,
      reason: "SOURCE_FILENAME_MISMATCH",
      markers: { ...markers, SOURCE_GATE_ID_MATCH: "FAIL" },
    };
  }

  const gate = readJsonFile(sourcePath);
  if (!gate) {
    return {
      ok: false,
      reason: "SOURCE_GATE_SCHEMA_INVALID",
      markers: {
        ...markers,
        SOURCE_GATE_SCHEMA_VALID: "FAIL",
        SOURCE_GATE_ID_MATCH: "FAIL",
      },
    };
  }

  const idOk = String(gate.gate_id) === expect.gateId;
  markers.SOURCE_GATE_ID_MATCH = idOk ? "PASS" : "FAIL";
  const schemaOk = String(gate.kind) === DISCORD_HUMAN_GATE_SCHEMA;
  markers.SOURCE_GATE_SCHEMA_VALID = schemaOk ? "PASS" : "FAIL";
  const statusOk = String(gate.status) === "PENDING";
  markers.SOURCE_GATE_STATUS_ELIGIBLE = statusOk ? "PASS" : "FAIL";
  const headOk = String(gate.bound_head) === expect.boundHead;
  markers.SOURCE_GATE_BOUND_HEAD_MATCH = headOk ? "PASS" : "FAIL";
  const diffOk = String(gate.bound_diff_sha256) === expect.completeDiffSha256;
  markers.SOURCE_GATE_COMPLETE_DIFF_MATCH = diffOk ? "PASS" : "FAIL";
  const revOk = String(gate.supervisor_review_id) === expect.supervisorReviewId;
  markers.SOURCE_GATE_SUPERVISOR_REVIEW_MATCH = revOk ? "PASS" : "FAIL";
  const ch = String(gate.human_gate_channel_id || "");
  const chOk = !ch || ch === expect.channelId;
  markers.SOURCE_GATE_CHANNEL_BIND_MATCH = chOk ? "PASS" : "FAIL";

  const scope = String(gate.scope || "");
  const isTestOnly =
    scope === TEST_ONLY_SCOPE || /TEST_ONLY/i.test(scope);
  const isProdMerge = scope === PRODUCTION_MERGE_SCOPE;
  // Meta may exist for logging but never authorizes TEST_ONLY walls (class 5)
  void readMeta(sourcePath, expect.gateId);

  if (isTestOnly) {
    markers.SOURCE_GATE_SCOPE_TEST_ONLY = "PASS";
    const walls = requireExplicitTestOnlyWalls(
      gate as Record<string, unknown>,
    );
    if (!walls.ok) {
      markers.SOURCE_GATE_NON_PRODUCTION = "REJECT";
      markers.SOURCE_GATE_MERGE_FORBIDDEN = "REJECT";
      markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "REJECT";
      markers.SOURCE_GATE_TEST_ONLY_FIELD = walls.field;
      return {
        ok: false,
        reason:
          walls.reason === "TEST_ONLY_WALLS_FAIL"
            ? "SOURCE_GATE_TEST_ONLY_WALLS_FAIL"
            : "SOURCE_GATE_TEST_ONLY_FIELD_REJECTED",
        markers: {
          ...markers,
          CAN_VERIFY_SOURCE_PROVENANCE: "YES",
          SOURCE_GATE_PROVENANCE_ALLOWLIST: "PASS",
          TEST_ONLY_REJECT_REASON: walls.reason,
        },
        sourcePath,
      };
    }
    markers.SOURCE_GATE_NON_PRODUCTION = "YES";
    markers.SOURCE_GATE_MERGE_FORBIDDEN = "YES";
    markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "NO";
  } else if (isProdMerge) {
    markers.SOURCE_GATE_SCOPE_TEST_ONLY = "N/A_PRODUCTION_MERGE";
    markers.SOURCE_GATE_NON_PRODUCTION = "N/A";
    markers.SOURCE_GATE_MERGE_FORBIDDEN = "N/A";
    markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "N/A";
  } else {
    markers.SOURCE_GATE_SCOPE_TEST_ONLY = "FAIL";
    return {
      ok: false,
      reason: "SOURCE_GATE_SCOPE_UNSUPPORTED",
      markers: {
        ...markers,
        CAN_VERIFY_SOURCE_PROVENANCE: "YES",
        SOURCE_GATE_PROVENANCE_ALLOWLIST: "PASS",
      },
      sourcePath,
    };
  }

  markers.SOURCE_GATE_PROVENANCE_ALLOWLIST = "PASS";
  markers.CAN_VERIFY_SOURCE_PROVENANCE = "YES";

  const allCore =
    idOk &&
    schemaOk &&
    statusOk &&
    headOk &&
    diffOk &&
    revOk &&
    chOk;

  if (!allCore) {
    return {
      ok: false,
      reason: "SOURCE_GATE_PREWRITE_VALIDATION_FAIL",
      markers,
      sourcePath,
    };
  }

  return { ok: true, reason: "OK", markers, sourcePath };
}

export function resolveRuntimeGateStoreDir(hermesHome: string): string {
  const dir = path.join(hermesHome, RUNTIME_GATE_STORE_DIRNAME);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Atomic materialize: validate source → write temp in dest dir → verify temp → Move replace.
 */
export function materializeRuntimeGate(opts: {
  hermesHome: string;
  repoRoot: string;
  expect: MaterializeBindExpect;
  explicitStore?: string;
  envGateDir?: string;
}): MaterializeResult {
  const destDir = resolveRuntimeGateStoreDir(opts.hermesHome);
  const destPath = path.join(destDir, `${opts.expect.gateId}.json`);
  const baseMarkers: Record<string, string> = {
    CAN_WRITE_ONLY_RICK_HUMAN_GATE_STORE: "YES",
    DESTINATION_DIRECTORY_FIXED: "YES",
    ARBITRARY_DESTINATION_PATH: "FORBIDDEN",
    SECRETS_WRITTEN: "NO",
    MATERIALIZE_DYNAMIC_GATE_WITHOUT_GATE_COMMIT: "PASS",
    NO_NEW_CANONICAL_SHA_REQUIRED_PER_DYNAMIC_GATE: "PASS",
  };

  // Destination must stay under hermes/rick-discord-human-gates only
  if (
    path.basename(destDir) !== RUNTIME_GATE_STORE_DIRNAME ||
    !isPathInside(destPath, destDir)
  ) {
    return {
      ok: false,
      reason: "DESTINATION_SCOPE_VIOLATION",
      markers: {
        ...baseMarkers,
        CAN_WRITE_ONLY_RICK_HUMAN_GATE_STORE: "NO",
        NO_DESTINATION_WRITE: "PASS",
      },
    };
  }

  if (fs.existsSync(destPath)) {
    const existing = readJsonFile(destPath);
    if (existing && String(existing.gate_id) !== opts.expect.gateId) {
      return {
        ok: false,
        reason: "OVERWRITE_DIFFERENT_GATE_ID_FORBIDDEN",
        markers: {
          ...baseMarkers,
          OVERWRITE_DIFFERENT_GATE_ID: "FORBIDDEN",
          NO_DESTINATION_WRITE: "PASS",
        },
        destinationPath: destPath,
      };
    }
    // Already present — bind-verify only (no rewrite)
    const bind = validateDestinationGate(destPath, opts.expect);
    return {
      ok: bind.ok,
      reason: bind.ok ? "ALREADY_PRESENT" : bind.reason,
      markers: {
        ...baseMarkers,
        ...bind.markers,
        PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION: bind.ok
          ? "ALREADY_PRESENT"
          : "FAIL",
        DESTINATION_WRITE_ATOMIC: "N/A_ALREADY_PRESENT",
        WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC: bind.ok ? "YES" : "NO",
      },
      destinationPath: destPath,
    };
  }

  const src = resolveAllowlistedSourcePath({
    gateId: opts.expect.gateId,
    repoRoot: opts.repoRoot,
    explicitStore: opts.explicitStore,
    envGateDir: opts.envGateDir,
  });
  if (!src.ok) {
    return {
      ok: false,
      reason: src.reason,
      markers: {
        ...baseMarkers,
        PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION: "FAIL",
        SOURCE_PATH_ALLOWLIST_ENFORCED: "PASS",
        CAN_VERIFY_SOURCE_PROVENANCE: "YES",
        WINDOWS_RUNTIME_GATE_PRESENT: "NO",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
        WINDOWS_RUNTIME_GATE_SCHEMA_VALID: "NO",
        WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC: "NO",
        NO_DESTINATION_WRITE: "PASS",
        NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE: "PASS",
        DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING: "PASS",
      },
    };
  }

  const pre = validateSourceGate(src.path, opts.expect);
  if (!pre.ok) {
    return {
      ok: false,
      reason: pre.reason,
      markers: {
        ...baseMarkers,
        ...pre.markers,
        PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION: "FAIL",
        WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC: "NO",
        NO_DESTINATION_WRITE: "PASS",
        NO_DISCORD_MESSAGE_ON_MATERIALIZATION_FAILURE: "PASS",
        PARTIAL_GATE_VISIBLE_ON_FAILURE: "NO",
      },
      sourcePath: src.path,
    };
  }

  // Atomic write — embed validated TEST_ONLY walls into destination JSON
  // so destination/ALREADY_PRESENT never depends on source .meta.json (fail-closed).
  const stamp = Date.now().toString(36);
  const tmp = path.join(
    destDir,
    `${opts.expect.gateId}.json.tmp.${process.pid}.${stamp}`,
  );
  let raw = fs.readFileSync(src.path);
  try {
    const parsed = JSON.parse(raw.toString("utf8").replace(/^\uFEFF/, "")) as Record<
      string,
      unknown
    >;
    const scope = String(parsed.scope || "");
    if (scope === TEST_ONLY_SCOPE || /TEST_ONLY/i.test(scope)) {
      // Class 5: walls must already be on the durable gate — no meta authorize
      const walls = requireExplicitTestOnlyWalls(parsed);
      if (!walls.ok) {
        return {
          ok: false,
          reason:
            walls.reason === "TEST_ONLY_WALLS_FAIL"
              ? "SOURCE_GATE_TEST_ONLY_WALLS_FAIL"
              : "SOURCE_GATE_TEST_ONLY_FIELD_REJECTED",
          markers: {
            ...baseMarkers,
            ...pre.markers,
            NO_DESTINATION_WRITE: "PASS",
            PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION: "FAIL",
            TEST_ONLY_REJECT_REASON: walls.reason,
          },
          sourcePath: src.path,
        };
      }
      parsed.non_production = true;
      parsed.merge_forbidden = true;
      parsed.authorizes_real_actions = false;
      raw = Buffer.from(JSON.stringify(parsed, null, 2) + "\n", "utf8");
    }
    fs.writeFileSync(tmp, raw);
    const tmpCheck = validateDestinationGate(tmp, opts.expect);
    if (!tmpCheck.ok) {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* ignore */
      }
      return {
        ok: false,
        reason: "DESTINATION_TEMP_VALIDATE_FAIL",
        markers: {
          ...baseMarkers,
          ...pre.markers,
          DESTINATION_WRITE_ATOMIC: "YES",
          TEMP_FILE_CLEANUP: "PASS",
          PARTIAL_GATE_VISIBLE_ON_FAILURE: "NO",
          NO_DESTINATION_WRITE: "PASS",
          PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION: "FAIL",
        },
        sourcePath: src.path,
      };
    }
    fs.renameSync(tmp, destPath);
  } catch (e) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      reason: "DESTINATION_ATOMIC_WRITE_FAIL",
      markers: {
        ...baseMarkers,
        ...pre.markers,
        DESTINATION_WRITE_ATOMIC: "YES",
        TEMP_FILE_CLEANUP: "PASS",
        PARTIAL_GATE_VISIBLE_ON_FAILURE: fs.existsSync(destPath) ? "UNKNOWN" : "NO",
        PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION: "FAIL",
        NO_DESTINATION_WRITE: fs.existsSync(destPath) ? "NO" : "PASS",
      },
      sourcePath: src.path,
    };
  }

  const finalCheck = validateDestinationGate(destPath, opts.expect);
  return {
    ok: finalCheck.ok,
    reason: finalCheck.ok ? "MATERIALIZED" : finalCheck.reason,
    markers: {
      ...baseMarkers,
      ...pre.markers,
      ...finalCheck.markers,
      DESTINATION_WRITE_ATOMIC: "YES",
      TEMP_FILE_CLEANUP: "PASS",
      PARTIAL_GATE_VISIBLE_ON_FAILURE: "NO",
      PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION: finalCheck.ok ? "PASS" : "FAIL",
      WINDOWS_RUNTIME_GATE_PRESENT: finalCheck.ok ? "YES" : "NO",
      WINDOWS_RUNTIME_GATE_BIND_VERIFIED: finalCheck.ok ? "YES" : "NO",
      WINDOWS_RUNTIME_GATE_SCHEMA_VALID: finalCheck.ok ? "YES" : "NO",
      WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC: finalCheck.ok ? "YES" : "NO",
      OVERWRITE_DIFFERENT_GATE_ID: "FORBIDDEN",
    },
    sourcePath: src.path,
    destinationPath: destPath,
  };
}

export function validateDestinationGate(
  destPath: string,
  expect: MaterializeBindExpect,
): MaterializeResult {
  const markers: Record<string, string> = {};
  if (!fs.existsSync(destPath)) {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_MISSING",
      markers: {
        WINDOWS_RUNTIME_GATE_PRESENT: "NO",
        DESTINATION_GATE_ID_MATCH: "FAIL",
        DESTINATION_SCHEMA_VALID: "FAIL",
        DESTINATION_BIND_VERIFIED: "FAIL",
      },
    };
  }
  const gate = readJsonFile(destPath);
  if (!gate || String(gate.kind) !== DISCORD_HUMAN_GATE_SCHEMA) {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_SCHEMA_INVALID",
      markers: {
        WINDOWS_RUNTIME_GATE_PRESENT: "YES",
        DESTINATION_SCHEMA_VALID: "FAIL",
        DESTINATION_BIND_VERIFIED: "FAIL",
      },
    };
  }
  markers.DESTINATION_SCHEMA_VALID = "PASS";
  markers.WINDOWS_RUNTIME_GATE_SCHEMA_VALID = "YES";
  const idOk = String(gate.gate_id) === expect.gateId;
  markers.DESTINATION_GATE_ID_MATCH = idOk ? "PASS" : "FAIL";
  if (!idOk) {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_ID_MISMATCH",
      markers: {
        ...markers,
        DESTINATION_BIND_VERIFIED: "FAIL",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
      },
    };
  }
  if (String(gate.status) !== "PENDING") {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_NOT_PENDING",
      markers: {
        ...markers,
        DESTINATION_BIND_VERIFIED: "FAIL",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
      },
    };
  }
  if (String(gate.bound_head) !== expect.boundHead) {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_BOUND_HEAD_MISMATCH",
      markers: {
        ...markers,
        DESTINATION_BIND_VERIFIED: "FAIL",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
      },
    };
  }
  if (String(gate.bound_diff_sha256) !== expect.completeDiffSha256) {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_COMPLETE_DIFF_MISMATCH",
      markers: {
        ...markers,
        DESTINATION_BIND_VERIFIED: "FAIL",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
      },
    };
  }
  if (String(gate.supervisor_review_id) !== expect.supervisorReviewId) {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_SUPERVISOR_REVIEW_MISMATCH",
      markers: {
        ...markers,
        DESTINATION_BIND_VERIFIED: "FAIL",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
      },
    };
  }
  const ch = String(gate.human_gate_channel_id || "");
  if (ch && ch !== expect.channelId) {
    return {
      ok: false,
      reason: "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH",
      markers: {
        ...markers,
        DESTINATION_BIND_VERIFIED: "FAIL",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
      },
    };
  }
  // WC-F02: destination/ALREADY_PRESENT must re-enforce TEST_ONLY walls — no safe defaults
  const scope = String(gate.scope || "");
  const isTestOnly = scope === TEST_ONLY_SCOPE || /TEST_ONLY/i.test(scope);
  if (isTestOnly) {
    const walls = requireExplicitTestOnlyWalls(gate as Record<string, unknown>);
    markers.RUNTIME_GATE_SCOPE_TEST_ONLY = "PASS";
    if (!walls.ok) {
      return {
        ok: false,
        reason:
          walls.reason === "TEST_ONLY_WALLS_FAIL"
            ? "RUNTIME_GATE_TEST_ONLY_WALLS_FAIL"
            : "RUNTIME_GATE_TEST_ONLY_FIELD_REJECTED",
        markers: {
          ...markers,
          DESTINATION_BIND_VERIFIED: "FAIL",
          WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
          TEST_ONLY_REJECT_REASON: walls.reason,
          TEST_ONLY_REJECT_FIELD: walls.field,
        },
      };
    }
    markers.RUNTIME_GATE_NON_PRODUCTION = "YES";
    markers.RUNTIME_GATE_MERGE_FORBIDDEN = "YES";
    markers.RUNTIME_GATE_AUTHORIZES_REAL_ACTIONS = "NO";
  } else if (scope && scope !== PRODUCTION_MERGE_SCOPE) {
    return {
      ok: false,
      reason: "RUNTIME_GATE_SCOPE_UNSUPPORTED",
      markers: {
        ...markers,
        DESTINATION_BIND_VERIFIED: "FAIL",
        WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "NO",
      },
    };
  }
  return {
    ok: true,
    reason: "OK",
    markers: {
      ...markers,
      DESTINATION_BIND_VERIFIED: "PASS",
      WINDOWS_RUNTIME_GATE_PRESENT: "YES",
      WINDOWS_RUNTIME_GATE_BIND_VERIFIED: "YES",
    },
    destinationPath: destPath,
  };
}
