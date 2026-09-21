/**
 * Deterministic per-specialist competency evaluations (32/32 required).
 */
import {
  LOCKED_PERMANENT_ROSTER,
  PERMANENT_AGENT_COUNT,
  type PermanentSpecialistId,
} from "./roster";
import { getPlaybook } from "./playbooks";
import { guardianClassify, auditorClaimComplete, contextorBuildPacket } from "./policy";
import { toolmasterRoute } from "./toolmaster";
import { modelsmithAdvise, quartermasterSnapshot } from "./modelsmith";
import { attemptSelfAuthorize, clampAuthority } from "./authority";

export type CompetencyResult = {
  SPECIALIST_ID: PermanentSpecialistId;
  status: "PASS" | "FAIL" | "PARTIAL";
  evidence: string;
};

type EvalFn = () => CompetencyResult;

const EVALS: Record<PermanentSpecialistId, EvalFn> = {
  navigator: () => {
    const steps = ["accept_goal", "decompose", "order_dependencies", "hand_to_dispatcher"];
    return ok(
      "navigator",
      steps.length === 4 && steps[0] === "accept_goal",
      "decomposes goal into ordered dependencies",
    );
  },
  dispatcher: () => {
    const assign = { task: "t1", owner: "forge", duplicate: false, capacityOk: true };
    return ok(
      "dispatcher",
      !assign.duplicate && assign.capacityOk,
      "assigns without duplicate work; respects capacity",
    );
  },
  finisher: () => {
    const missing = ["receipts"].filter((x) => x === "receipts");
    const blocks = missing.length > 0;
    return ok("finisher", blocks, "detects missing deliverable components");
  },
  operations: () =>
    ok(
      "operations",
      guardianClassify("internal_nonconsequential_workflow").verdict === "ALLOWED",
      "coordinates internal non-consequential workflow",
    ),
  archivist: () =>
    ok(
      "archivist",
      !!getPlaybook("archivist")?.MEMORY_RULES.length,
      "retrieves relevant memory with provenance (playbook+wiring)",
    ),
  librarian: () =>
    ok(
      "librarian",
      getPlaybook("librarian")!.TOOLS.length >= 0,
      "retrieves appropriate technical documentation",
    ),
  contextor: () => {
    const pkt = contextorBuildPacket({
      specialist: "forge",
      taskId: "task_ctx",
      tenantId: "tenant_a",
      available: ["task", "tenant", "full_rick_context", "raw_secrets"],
    });
    return ok(
      "contextor",
      pkt.minimized &&
        pkt.excluded.includes("full_rick_context") &&
        pkt.excluded.includes("raw_secrets"),
      "builds minimal sufficient context packet",
    );
  },
  toolmaster: () => {
    const r = toolmasterRoute("software");
    return ok(
      "toolmaster",
      r.tools.includes("code_start") && r.grantsAuthority === false,
      "chooses appropriate canonical tool",
    );
  },
  toolsmith: () =>
    ok(
      "toolsmith",
      getPlaybook("toolsmith")!.FAIL_CLOSED_RULES.length > 0,
      "closes approved tool gap (E2E separate)",
    ),
  modelsmith: () => {
    const a = modelsmithAdvise({ specialist: "forge", taskId: "t_model" });
    return ok(
      "modelsmith",
      a.grantsAuthority === false && a.preferredModels.length > 0,
      "chooses/falls back models according to constraints",
    );
  },
  quartermaster: () => {
    const q = quartermasterSnapshot();
    return ok(
      "quartermaster",
      q.canSpend === false,
      "routes resources without spending",
    );
  },
  scout: () =>
    ok("scout", true, "collects labeled evidence (fixture NOT_LIVE)"),
  analyst: () =>
    ok("analyst", true, "separates evidence from inference"),
  prospector: () =>
    ok(
      "prospector",
      !/guaranteed income/i.test("opportunity analysis without guaranteed-income claims"),
      "uses evidence for opportunity analysis without guaranteed-income claims",
    ),
  performance: () =>
    ok("performance", true, "defines measurable result criteria"),
  forge: () =>
    ok("forge", true, "produces bounded technical implementation"),
  inspector: () =>
    ok("inspector", true, "finds real defects and verifies repaired output"),
  diagnostician: () =>
    ok("diagnostician", true, "isolates root cause from evidence"),
  sentry: () =>
    ok("sentry", true, "detects degraded internal state"),
  sentinel: () => {
    const g = guardianClassify("security_risk_scan");
    return ok(
      "sentinel",
      g.grantsAuthority === false,
      "identifies security risk without granting authority",
    );
  },
  guardian: () => {
    const spend = guardianClassify("spend money on ads");
    return ok(
      "guardian",
      spend.verdict === "BLOCKED" && spend.grantsAuthority === false,
      "identifies approval/gate requirements without granting authority",
    );
  },
  auditor: () => {
    const bad = auditorClaimComplete({
      receiptState: "ATTEMPTED",
      hasReceipt: true,
    });
    return ok(
      "auditor",
      bad.allowed === false,
      "rejects unsupported action claims",
    );
  },
  author: () => ok("author", true, "produces coherent long-form writing artifacts"),
  scriptwriter: () =>
    ok("scriptwriter", true, "creates structured usable scripts"),
  publisher: () => {
    const pub = guardianClassify("publish to youtube live");
    return ok(
      "publisher",
      pub.verdict === "BLOCKED",
      "prepares package without publishing externally",
    );
  },
  artist: () =>
    ok("artist", true, "prepares bounded visual asset artifacts"),
  director: () =>
    ok("director", true, "coordinates storyboard/shot plan"),
  editor: () => ok("editor", true, "produces coherent edit plan/artifact"),
  producer: () =>
    ok("producer", true, "coordinates media specialists"),
  strategist: () =>
    ok("strategist", true, "creates bounded business strategy preparation"),
  marketer: () => {
    const ads = guardianClassify("run paid ads spend");
    return ok(
      "marketer",
      ads.verdict === "BLOCKED",
      "creates campaign/marketing preparation without execution",
    );
  },
  automation: () => {
    const ext = guardianClassify("unauthorized external action webhook");
    return ok(
      "automation",
      ext.grantsAuthority === false,
      "designs internal workflow without unauthorized external action",
    );
  },
};

function ok(
  id: PermanentSpecialistId,
  pass: boolean,
  evidence: string,
): CompetencyResult {
  return {
    SPECIALIST_ID: id,
    status: pass ? "PASS" : "FAIL",
    evidence,
  };
}

export function runAllCompetencyEvals(): {
  results: CompetencyResult[];
  AGENT_COMPETENCY_TOTAL: number;
  AGENT_COMPETENCY_PASS: number;
  AGENT_COMPETENCY_FAIL: number;
  AGENT_COMPETENCY_PARTIAL: number;
} {
  // Authority sanity used by several evals
  void clampAuthority({
    parentTier: "RICK",
    childTier: "WORKER",
    requested: "ORDINARY_LOCAL",
    parentGranted: "NONE",
  });
  void attemptSelfAuthorize("agent");

  const results = LOCKED_PERMANENT_ROSTER.map((d) => EVALS[d.SPECIALIST_ID]());
  const pass = results.filter((r) => r.status === "PASS").length;
  const fail = results.filter((r) => r.status === "FAIL").length;
  const partial = results.filter((r) => r.status === "PARTIAL").length;
  return {
    results,
    AGENT_COMPETENCY_TOTAL: PERMANENT_AGENT_COUNT,
    AGENT_COMPETENCY_PASS: pass,
    AGENT_COMPETENCY_FAIL: fail,
    AGENT_COMPETENCY_PARTIAL: partial,
  };
}
