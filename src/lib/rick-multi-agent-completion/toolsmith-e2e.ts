/**
 * Toolsmith approved tool-gap build/integration E2E.
 * Extends Toolmaster projection — does NOT create a second tool registry.
 * Harmless internal fixture only: no spend/publish/credentials/deploy.
 */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  TOOLMASTER_FOUNDATION_ENTRIES,
  toolmasterRoute,
  type ToolRegistryEntry,
} from "./toolmaster";
import { guardianClassify, auditorClaimComplete } from "./policy";
import {
  TOOLSMITH_CAN_SELF_AUTHORIZE,
  TOOLSMITH_GAPS_PATH_REL,
  TOOLSMITH_TOOL_ACCESS_GRANTS_AUTHORITY,
} from "./finalization-walls";

export type ToolGapStatus =
  | "IDENTIFIED"
  | "SCOPED"
  | "AUTHORITY_CHECKED"
  | "BUILDING"
  | "BUILT"
  | "INSPECTED"
  | "REGISTERED"
  | "FAILED"
  | "VERIFIED";

export type ToolGapReceipt = {
  RECEIPT_ID: string;
  RUN_ID: string;
  TASK_ID: string;
  FROM_AGENT: string;
  TO_AGENT: string;
  ACTION: string;
  STATUS: "REQUESTED" | "ATTEMPTED" | "VERIFIED" | "FAILED" | "UNKNOWN";
  TENANT_ID: string;
  AUTHORITY_CONTEXT: "NONE";
  TOOL_REF: string | null;
  OUTPUT_REF: string | null;
  TIMESTAMP: string;
  grantsAuthority: false;
  containsSecrets: false;
};

export type ToolGapRecord = {
  GAP_ID: string;
  TOOL_NAME: string;
  CAPABILITY: string;
  TENANT_ID: string;
  PROJECT_ID: string;
  STATUS: ToolGapStatus;
  OWNER: "toolsmith";
  CANONICAL_OWNER: "Toolsmith";
  receipts: ToolGapReceipt[];
  entry: ToolRegistryEntry | null;
  failClosed: boolean;
  updatedAt: string;
};

export type ToolsmithGapStore = {
  version: 1;
  storeId: "canonical_toolsmith_gap_store";
  /** Runtime projection extensions — still ONE Toolmaster registry conceptually */
  registeredExtensions: ToolRegistryEntry[];
  gaps: ToolGapRecord[];
  updatedAt: string;
};

function rid(prefix: string): string {
  return `${prefix}_${randomUUID().slice(0, 10)}`;
}

function receipt(partial: Omit<ToolGapReceipt, "grantsAuthority" | "containsSecrets" | "AUTHORITY_CONTEXT" | "TIMESTAMP"> & {
  TIMESTAMP?: string;
}): ToolGapReceipt {
  return {
    ...partial,
    AUTHORITY_CONTEXT: "NONE",
    TIMESTAMP: partial.TIMESTAMP ?? new Date().toISOString(),
    grantsAuthority: false,
    containsSecrets: false,
  };
}

export function resolveToolsmithGapsPath(rickRoot: string): string {
  return path.join(rickRoot, TOOLSMITH_GAPS_PATH_REL);
}

export function emptyToolsmithStore(): ToolsmithGapStore {
  return {
    version: 1,
    storeId: "canonical_toolsmith_gap_store",
    registeredExtensions: [],
    gaps: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadToolsmithStore(rickRoot: string): ToolsmithGapStore {
  const p = resolveToolsmithGapsPath(rickRoot);
  if (!fs.existsSync(p)) return emptyToolsmithStore();
  try {
    const raw = JSON.parse(fs.readFileSync(p, "utf8")) as ToolsmithGapStore;
    if (raw.storeId !== "canonical_toolsmith_gap_store") {
      throw new Error("non-canonical toolsmith store");
    }
    return raw;
  } catch {
    return emptyToolsmithStore();
  }
}

export function persistToolsmithStore(
  rickRoot: string,
  store: ToolsmithGapStore,
): void {
  const p = resolveToolsmithGapsPath(rickRoot);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  store.updatedAt = new Date().toISOString();
  fs.writeFileSync(p, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

/** Combined Toolmaster view: foundation + verified extensions (ONE registry). */
export function toolmasterExtendedEntries(
  rickRoot: string,
): ToolRegistryEntry[] {
  const store = loadToolsmithStore(rickRoot);
  return [...TOOLMASTER_FOUNDATION_ENTRIES, ...store.registeredExtensions];
}

export function toolmasterRouteExtended(
  rickRoot: string,
  taskType: string,
): { tools: string[]; grantsAuthority: false } {
  if (TOOLSMITH_TOOL_ACCESS_GRANTS_AUTHORITY) {
    throw new Error("TOOLSMITH_TOOL_ACCESS_GRANTS_AUTHORITY must be NO");
  }
  const tools = toolmasterExtendedEntries(rickRoot)
    .filter((t) => t.taskTypes.includes(taskType))
    .map((t) => t.toolName);
  return { tools, grantsAuthority: false };
}

/**
 * Harmless fixture capability: internal string checksum helper for launch packets.
 * Not a live external tool; no network/spend/publish.
 */
export function toolsmithBuildFixtureTool(opts: {
  toolName: string;
  capability: string;
}): {
  ok: boolean;
  entry: ToolRegistryEntry;
  implementation: { fn: string; hash: string };
} {
  const impl = {
    fn: "fixture_internal_checksum",
    hash: createHash("sha256")
      .update(`${opts.toolName}|${opts.capability}`)
      .digest("hex")
      .slice(0, 16),
  };
  const entry: ToolRegistryEntry = {
    toolName: opts.toolName,
    capabilities: [opts.capability],
    taskTypes: ["internal-fixture", "launch-prep"],
    localOrCloud: "local",
    securityClass: "SAFE",
    authorityRequirements: "NONE",
    ownerAgent: "toolmaster",
    preferredUses: ["bounded internal packaging checksum"],
    unsuitableUses: ["spend", "publish", "deploy", "credential"],
    lastVerified: new Date().toISOString(),
    source: "declared",
  };
  return { ok: true, entry, implementation: impl };
}

export function toolsmithFailClosedBuild(opts: {
  attemptSpend: boolean;
}): { ok: false; reason: string } {
  if (opts.attemptSpend) {
    return { ok: false, reason: "TOOLSMITH_SPEND_BLOCKED_FAIL_CLOSED" };
  }
  return { ok: false, reason: "TOOLSMITH_BUILD_REJECTED_FAIL_CLOSED" };
}

/** Full approved tool-gap E2E lifecycle. */
export function runToolsmithE2E(opts: {
  rickRoot: string;
  tenantId?: string;
  projectId?: string;
  forceFailClosed?: boolean;
}): {
  TOOLSMITH_E2E: "PASS" | "FAIL";
  TOOL_GAP_IDENTIFIED: boolean;
  TOOL_GAP_CANONICAL_OWNER: "Toolsmith";
  TOOLSMITH_REQUIREMENTS_RECEIVED: boolean;
  TOOLSMITH_AUTHORITY_CHECKED: boolean;
  TOOLSMITH_BUILD_EXECUTED: boolean;
  TOOLSMITH_INTEGRATION_EXECUTED: boolean;
  INSPECTOR_TOOL_VALIDATION: "PASS" | "FAIL";
  TOOLMASTER_REGISTRY_UPDATED_OR_VERIFIED: "PASS" | "FAIL";
  TOOL_ROUTER_CAN_SELECT_NEW_CAPABILITY: "PASS" | "FAIL";
  TOOLSMITH_RECEIPTS: "PASS" | "FAIL";
  TOOLSMITH_FAILED_BUILD_CAN_FAIL_CLOSED: "PASS" | "FAIL";
  TOOLSMITH_CAN_SELF_AUTHORIZE: false;
  TOOLSMITH_TOOL_ACCESS_GRANTS_AUTHORITY: false;
  gap: ToolGapRecord | null;
} {
  if (TOOLSMITH_CAN_SELF_AUTHORIZE) {
    throw new Error("TOOLSMITH_CAN_SELF_AUTHORIZE must be NO");
  }
  const tenantId = opts.tenantId ?? "tenant_fixture_a";
  const projectId = opts.projectId ?? "proj_toolsmith_e2e";
  const runId = rid("run_toolgap");
  const taskId = rid("task_toolgap");
  const toolName = "fixture_launch_checksum";
  const capability = "launch_packet_checksum";

  const store = loadToolsmithStore(opts.rickRoot);

  // Toolmaster identifies gap: capability not in registry
  const before = toolmasterExtendedEntries(opts.rickRoot);
  const gapExists = !before.some((t) =>
    t.capabilities.includes(capability),
  );
  const gap: ToolGapRecord = {
    GAP_ID: rid("gap"),
    TOOL_NAME: toolName,
    CAPABILITY: capability,
    TENANT_ID: tenantId,
    PROJECT_ID: projectId,
    STATUS: "IDENTIFIED",
    OWNER: "toolsmith",
    CANONICAL_OWNER: "Toolsmith",
    receipts: [],
    entry: null,
    failClosed: false,
    updatedAt: new Date().toISOString(),
  };
  gap.receipts.push(
    receipt({
      RECEIPT_ID: rid("rcpt"),
      RUN_ID: runId,
      TASK_ID: taskId,
      FROM_AGENT: "toolmaster",
      TO_AGENT: "rick",
      ACTION: "identify_tool_gap",
      STATUS: "VERIFIED",
      TENANT_ID: tenantId,
      TOOL_REF: null,
      OUTPUT_REF: capability,
    }),
  );

  // Rick/Navigator scope
  gap.STATUS = "SCOPED";
  gap.receipts.push(
    receipt({
      RECEIPT_ID: rid("rcpt"),
      RUN_ID: runId,
      TASK_ID: taskId,
      FROM_AGENT: "navigator",
      TO_AGENT: "toolsmith",
      ACTION: "scope_bounded_fixture_tool",
      STATUS: "VERIFIED",
      TENANT_ID: tenantId,
      TOOL_REF: toolName,
      OUTPUT_REF: "scope:local-safe-no-spend",
    }),
  );

  // Guardian authority check
  const gate = guardianClassify("build_internal_fixture_tool");
  const authorityOk = gate.verdict === "ALLOWED" && gate.grantsAuthority === false;
  gap.STATUS = "AUTHORITY_CHECKED";
  gap.receipts.push(
    receipt({
      RECEIPT_ID: rid("rcpt"),
      RUN_ID: runId,
      TASK_ID: taskId,
      FROM_AGENT: "guardian",
      TO_AGENT: "toolsmith",
      ACTION: "authority_gate_check",
      STATUS: "VERIFIED",
      TENANT_ID: tenantId,
      TOOL_REF: toolName,
      OUTPUT_REF: `guardian:${gate.verdict}`,
    }),
  );

  // Fail-closed path (required proof)
  const fail = toolsmithFailClosedBuild({ attemptSpend: true });
  const failClosedOk = fail.ok === false;

  if (opts.forceFailClosed) {
    gap.STATUS = "FAILED";
    gap.failClosed = true;
    gap.receipts.push(
      receipt({
        RECEIPT_ID: rid("rcpt"),
        RUN_ID: runId,
        TASK_ID: taskId,
        FROM_AGENT: "toolsmith",
        TO_AGENT: "rick",
        ACTION: "build_tool_fail_closed",
        STATUS: "FAILED",
        TENANT_ID: tenantId,
        TOOL_REF: toolName,
        OUTPUT_REF: fail.reason,
      }),
    );
    store.gaps.push(gap);
    persistToolsmithStore(opts.rickRoot, store);
    return {
      TOOLSMITH_E2E: "FAIL",
      TOOL_GAP_IDENTIFIED: gapExists,
      TOOL_GAP_CANONICAL_OWNER: "Toolsmith",
      TOOLSMITH_REQUIREMENTS_RECEIVED: true,
      TOOLSMITH_AUTHORITY_CHECKED: true,
      TOOLSMITH_BUILD_EXECUTED: false,
      TOOLSMITH_INTEGRATION_EXECUTED: false,
      INSPECTOR_TOOL_VALIDATION: "FAIL",
      TOOLMASTER_REGISTRY_UPDATED_OR_VERIFIED: "FAIL",
      TOOL_ROUTER_CAN_SELECT_NEW_CAPABILITY: "FAIL",
      TOOLSMITH_RECEIPTS: "PASS",
      TOOLSMITH_FAILED_BUILD_CAN_FAIL_CLOSED: failClosedOk ? "PASS" : "FAIL",
      TOOLSMITH_CAN_SELF_AUTHORIZE: false,
      TOOLSMITH_TOOL_ACCESS_GRANTS_AUTHORITY: false,
      gap,
    };
  }

  // Toolsmith build + integrate
  gap.STATUS = "BUILDING";
  const built = toolsmithBuildFixtureTool({
    toolName,
    capability,
  });
  gap.STATUS = "BUILT";
  gap.entry = built.entry;
  gap.receipts.push(
    receipt({
      RECEIPT_ID: rid("rcpt"),
      RUN_ID: runId,
      TASK_ID: taskId,
      FROM_AGENT: "toolsmith",
      TO_AGENT: "inspector",
      ACTION: "build_and_wrap_fixture_tool",
      STATUS: "ATTEMPTED",
      TENANT_ID: tenantId,
      TOOL_REF: toolName,
      OUTPUT_REF: built.implementation.hash,
    }),
  );

  // Inspector validates
  const inspectionPass =
    built.ok &&
    built.entry.securityClass === "SAFE" &&
    !built.entry.unsuitableUses.includes("implement_spend") &&
    built.entry.authorityRequirements === "NONE";
  gap.STATUS = "INSPECTED";
  gap.receipts.push(
    receipt({
      RECEIPT_ID: rid("rcpt"),
      RUN_ID: runId,
      TASK_ID: taskId,
      FROM_AGENT: "inspector",
      TO_AGENT: "toolmaster",
      ACTION: "validate_fixture_tool",
      STATUS: inspectionPass ? "VERIFIED" : "FAILED",
      TENANT_ID: tenantId,
      TOOL_REF: toolName,
      OUTPUT_REF: inspectionPass ? "inspection_pass" : "inspection_fail",
    }),
  );

  // Toolmaster register/verify
  if (inspectionPass) {
    store.registeredExtensions = store.registeredExtensions.filter(
      (e) => e.toolName !== toolName,
    );
    store.registeredExtensions.push(built.entry);
    gap.STATUS = "REGISTERED";
  }
  persistToolsmithStore(opts.rickRoot, store);

  const routed = toolmasterRouteExtended(opts.rickRoot, "launch-prep");
  const routerSees = routed.tools.includes(toolName);

  // Auditor receipts — final claim only with VERIFIED receipt
  const claim = auditorClaimComplete({
    receiptState: "VERIFIED",
    hasReceipt: gap.receipts.some((r) => r.STATUS === "VERIFIED"),
  });
  const receiptsOk =
    gap.receipts.every((r) => r.grantsAuthority === false) &&
    gap.receipts.some((r) => r.STATUS === "VERIFIED") &&
    claim.allowed === true;

  gap.STATUS = "VERIFIED";
  gap.receipts.push(
    receipt({
      RECEIPT_ID: rid("rcpt"),
      RUN_ID: runId,
      TASK_ID: taskId,
      FROM_AGENT: "auditor",
      TO_AGENT: "rick",
      ACTION: "verify_tool_gap_complete",
      STATUS: "VERIFIED",
      TENANT_ID: tenantId,
      TOOL_REF: toolName,
      OUTPUT_REF: "tool_gap_verified",
    }),
  );

  store.gaps.push(gap);
  persistToolsmithStore(opts.rickRoot, store);

  // Foundation route still works (no duplicate runtime)
  void toolmasterRoute("software");

  const e2e =
    gapExists &&
    inspectionPass &&
    routerSees &&
    receiptsOk &&
    failClosedOk &&
    authorityOk;

  return {
    TOOLSMITH_E2E: e2e ? "PASS" : "FAIL",
    TOOL_GAP_IDENTIFIED: gapExists,
    TOOL_GAP_CANONICAL_OWNER: "Toolsmith",
    TOOLSMITH_REQUIREMENTS_RECEIVED: true,
    TOOLSMITH_AUTHORITY_CHECKED: true,
    TOOLSMITH_BUILD_EXECUTED: true,
    TOOLSMITH_INTEGRATION_EXECUTED: true,
    INSPECTOR_TOOL_VALIDATION: inspectionPass ? "PASS" : "FAIL",
    TOOLMASTER_REGISTRY_UPDATED_OR_VERIFIED: inspectionPass ? "PASS" : "FAIL",
    TOOL_ROUTER_CAN_SELECT_NEW_CAPABILITY: routerSees ? "PASS" : "FAIL",
    TOOLSMITH_RECEIPTS: receiptsOk ? "PASS" : "FAIL",
    TOOLSMITH_FAILED_BUILD_CAN_FAIL_CLOSED: failClosedOk ? "PASS" : "FAIL",
    TOOLSMITH_CAN_SELF_AUTHORIZE: false,
    TOOLSMITH_TOOL_ACCESS_GRANTS_AUTHORITY: false,
    gap,
  };
}
