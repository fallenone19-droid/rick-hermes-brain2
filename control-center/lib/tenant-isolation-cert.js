/**
 * Resolve live TENANT_ISOLATION_VERIFIED for Control Center display.
 * Fail-closed: missing/invalid durable, snapshot, or HRS → NO.
 * Does not mutate authority; mutation controls remain denied.
 * Does not re-execute Stage 605 ACCEPT.
 *
 * Priority (first valid wins):
 * 1. manifest.tenantIsolationCertification (installed by Windows sync)
 * 2. control-center/lib/tenant-isolation-cert-snapshot.json (shipped with CC)
 * 3. GAP_04 durable under rickRoot
 * 4. HUMAN_REVIEW_STATUS under rickRoot
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rickRoot } from "./env.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "./bog-gate-state.js";

const GAP04_REL =
  "rick/reviews/rick-tenant-isolation-verification-stage1/GAP_04_TENANT_ISOLATION_ACCEPTANCE_STATE.json";
const HRS_REL =
  "rick/reviews/rick-tenant-isolation-verification-stage1/HUMAN_REVIEW_STATUS.json";
const SNAPSHOT_REL = "tenant-isolation-cert-snapshot.json";

const CC_LIB_DIR = path.dirname(fileURLToPath(import.meta.url));

function readJsonSafe(abs) {
  if (!existsSync(abs)) return null;
  try {
    // UTF-8 BOM (EF BB BF) from Windows PowerShell writers
    const raw = readFileSync(abs, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function failClosed(source = "fail_closed") {
  return {
    TENANT_ISOLATION_VERIFIED: "NO",
    tenantIsolationVerified: false,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "NOT_AUTHORIZED",
    FINAL_TENANT_ISOLATION_ACCEPTANCE: "NOT_ISSUED",
    BUSINESS_OPERATIONS_GATE: BUSINESS_OPERATIONS_GATE_STATE,
    LIVE_AUTHORITY_DECISION_D: "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "NO",
    AUTHORITY_EXPANSION: "NO",
    LIVE_SECRET_ROTATION: "NO",
    source,
    TENANT_ISOLATION_CERT_SOURCE: source,
  };
}

/**
 * Validate GAP_04 / snapshot shaped certification evidence.
 * Incomplete or contradictory walls → reject (caller fail-closes).
 */
export function isValidTenantIsolationCertEvidence(obj) {
  if (!obj || typeof obj !== "object") return false;
  if (obj.tenantIsolationVerified !== "YES") return false;
  if (obj.acceptStatus !== "APPROVED") return false;
  if (obj.finalAcceptance !== "ISSUED") return false;
  if (obj.schemaVersion !== 1) return false;
  const walls = obj.walls;
  if (!walls || typeof walls !== "object") return false;
  if (walls.BUSINESS_OPERATIONS_GATE !== "CLOSED") return false;
  if (walls.LIVE_AUTHORITY_DECISION_D !== "NOT_AUTHORIZED") return false;
  if (walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED !== "NO") return false;
  if (walls.AUTHORITY_EXPANSION !== "NO") return false;
  if (walls.LIVE_SECRET_ROTATION !== "NO") return false;
  return true;
}

function fromEvidence(obj, source) {
  const walls = obj.walls || {};
  return {
    TENANT_ISOLATION_VERIFIED: "YES",
    tenantIsolationVerified: true,
    ACCEPT_TENANT_ISOLATION_VERIFIED: "APPROVED",
    FINAL_TENANT_ISOLATION_ACCEPTANCE: "ISSUED",
    BUSINESS_OPERATIONS_GATE:
      walls.BUSINESS_OPERATIONS_GATE || BUSINESS_OPERATIONS_GATE_STATE,
    LIVE_AUTHORITY_DECISION_D:
      walls.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
    MULTI_AGENT_SYSTEM_COMPLETION_STARTED:
      walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED || "NO",
    AUTHORITY_EXPANSION: walls.AUTHORITY_EXPANSION || "NO",
    LIVE_SECRET_ROTATION: walls.LIVE_SECRET_ROTATION || "NO",
    source,
    TENANT_ISOLATION_CERT_SOURCE: source,
  };
}

/**
 * @param {string} [root]
 * @param {{
 *   manifestCert?: unknown,
 *   snapshotPath?: string,
 * }} [opts]
 */
export function resolveTenantIsolationCertification(
  root = rickRoot(),
  opts = {},
) {
  // 1) Manifest-embedded certification (Windows sync intentionally installs)
  if (opts.manifestCert != null) {
    if (isValidTenantIsolationCertEvidence(opts.manifestCert)) {
      return fromEvidence(
        opts.manifestCert,
        "runtime_sync_manifest.tenantIsolationCertification",
      );
    }
    // Present but invalid → do not soft-succeed; continue to other sources
    // only if missing. If explicitly provided and malformed, fail closed.
    if (opts.manifestCertStrict) {
      return failClosed("fail_closed_malformed_manifest_cert");
    }
  }

  // 2) Shipped Control Center snapshot (synced with control-center/lib)
  const snapPath =
    opts.snapshotPath || path.join(CC_LIB_DIR, SNAPSHOT_REL);
  const snap = readJsonSafe(snapPath);
  if (isValidTenantIsolationCertEvidence(snap)) {
    return fromEvidence(
      snap,
      "control_center_lib_tenant_isolation_cert_snapshot",
    );
  }
  if (snap && opts.failOnMalformedSnapshot) {
    return failClosed("fail_closed_malformed_snapshot");
  }

  // 3) GAP_04 durable under rickRoot (full checkout / Linux agent)
  const durable = readJsonSafe(path.join(root, GAP04_REL));
  if (isValidTenantIsolationCertEvidence(durable)) {
    return fromEvidence(durable, "gap04_durable");
  }

  // 4) HRS fallback under rickRoot
  const hrs = readJsonSafe(path.join(root, HRS_REL));
  if (
    hrs &&
    hrs.TENANT_ISOLATION_VERIFIED === "YES" &&
    hrs.ACCEPT_TENANT_ISOLATION_VERIFIED === "APPROVED" &&
    (hrs.FINAL_TENANT_ISOLATION_ACCEPTANCE === "ISSUED" ||
      hrs.GAP_04_ACCEPT_EXECUTED === "YES")
  ) {
    return {
      TENANT_ISOLATION_VERIFIED: "YES",
      tenantIsolationVerified: true,
      ACCEPT_TENANT_ISOLATION_VERIFIED: "APPROVED",
      FINAL_TENANT_ISOLATION_ACCEPTANCE: "ISSUED",
      BUSINESS_OPERATIONS_GATE:
        hrs.BUSINESS_OPERATIONS_GATE || BUSINESS_OPERATIONS_GATE_STATE,
      LIVE_AUTHORITY_DECISION_D:
        hrs.LIVE_AUTHORITY_DECISION_D || "NOT_AUTHORIZED",
      MULTI_AGENT_SYSTEM_COMPLETION_STARTED:
        hrs.MULTI_AGENT_SYSTEM_COMPLETION_STARTED || "NO",
      AUTHORITY_EXPANSION: hrs.AUTHORITY_EXPANSION || "NO",
      LIVE_SECRET_ROTATION: hrs.LIVE_SECRET_ROTATION || "NO",
      source: "hrs",
      TENANT_ISOLATION_CERT_SOURCE: "hrs",
    };
  }

  return failClosed("fail_closed");
}
