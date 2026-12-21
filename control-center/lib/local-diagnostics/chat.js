/**
 * Chat integration — deterministic local diagnostic answers for Rick Chat.
 * Distinguishes OBSERVED / INFERRED / UNKNOWN / BLOCKED.
 * Does not dump raw tool payloads into conversation unless needed.
 *
 * Stage 1.1: field-aware multi-tool composition — do not collapse detailed
 * requests into a single canned presence/freshness summary.
 */

import { invokeLocalDiagnosticTool, localDiagnosticsCapabilitySummary } from "./index.js";

/**
 * A negation shortly before the action phrase cancels the intent — "I don't
 * want you to run a diagnostic" must not fire Stage 1.
 */
const NEGATED_CAPABILITY_REQUEST =
  /\b(don'?t|do\s+not|never|stop|shouldn'?t|should\s+not|won'?t|will\s+not)\b[^.?!]{0,25}\b(run\s+a\s+diagnostic|check\s+(your|my)\s+(own\s+)?status|see\s+(your\s+)?tools?|use\s+(your\s+)?tools?|tool\s+access)\b/i;

/**
 * Natural-language questions asking whether Rick has live tool access, as
 * opposed to a specific canonical-repo/manifest field request. Each pattern
 * requires a clear self-reference AND a direct question shape, so ordinary
 * unrelated chat ("what can you see right now" alone, "give rick access to
 * my calendar", "the user should have tool access in the settings page",
 * "can you use your tools to check my email", "can you use your tools to
 * draft a listing", "do you have access to Gmail / the shared drive / the
 * internet") does not fire Stage 1. "access" only counts as a capability
 * question when it is about Rick's own tools/diagnostics or the chat
 * itself — any other object ("access to Gmail") is an ordinary task and
 * must reach the model, not the canned tool list. "your tools" only
 * counts when nothing follows it ("to <verb>" or "and <verb>" means it is
 * a task continuation, not a capability question).
 *
 * Deliberately does NOT match connectivity questions Stage 1 cannot answer
 * (Ollama / internet / GPU) — those fall through to the ordinary LLM reply
 * with `diagnosticToolsSystemHint()`, not a canonical-repo git report.
 * "Connected to" is scoped to rick-3090 only, the one target Stage 1's
 * runtime manifests can actually speak to.
 *
 * @param {string} text
 */
export function isCapabilityPhrase(text) {
  const t = String(text || "").trim();
  if (!t) return false;
  if (NEGATED_CAPABILITY_REQUEST.test(t)) return false;
  return (
    /\b(can\s+you\s+|do\s+you\s+)?(see|have|get|use|call|run|access)\b[^.?!]{0,20}\byour\s+(own\s+)?tools?\b(?!\s*(to|and)\s+\w+)/i.test(
      t,
    ) ||
    /what\s+tools?\s+(do\s+you\s+have|can\s+you\s+(use|run|call|access))\b/i.test(t) ||
    /\b(do\s+you\s+have|you\s+have|give\s+(you|rick))\s+(tool\s+)?access\b(?=\s*(from\s+(this\s+)?chat|now|\?|$|to\s+(your\s+)?(own\s+)?(tools?|diagnostics?))\b)/i.test(
      t,
    ) ||
    /\bdo\s+you\s+have\s+(tool|shell|diagnostic)\s+access\b/i.test(t) ||
    /\bcheck\s+your\s+(own\s+)?status\b/i.test(t) ||
    /\b(can\s+you\s+)?run\s+a\s+diagnostic\b/i.test(t) ||
    /\bare\s+you\s+connected\s+to\s+rick-3090\b/i.test(t) ||
    /what('?s|\s+is)\s+running\s+(right\s+now\s+)?on\s+(my\s+pc|your\s+(own\s+)?(end|side|machine)|rick-3090)\b/i.test(
      t,
    ) ||
    /what\s+can\s+you\s+(check|see|verify)\s+from\s+(this\s+)?chat\b/i.test(t) ||
    /what\s+can\s+you\s+(check|see|verify)\s+(right\s+now|yourself)\b[^.?!]{0,20}\b(tool|diagnostic|pc|machine|system)/i.test(
      t,
    ) ||
    /\bcan\s+you\s+see\s+(your\s+)?tools?\b/i.test(t) ||
    /\bsee\s+or\s+call\s+(any\s+)?tools?\b/i.test(t)
  );
}

/**
 * Detect diagnostic / self-health intent from chat text.
 * @param {string} text
 */
export function isLocalDiagnosticIntent(text) {
  const t = String(text || "").trim();
  if (!t) return false;
  return (
    /canonical\s+repo/i.test(t) ||
    /origin\/main/i.test(t) ||
    /\bHEAD\b/.test(t) ||
    /worktree|dirty\s+repo|repo\s+dirty|is\s+my\s+repo/i.test(t) ||
    /runtime\s+manifest|hermes\s+(current|manifest)|windows\s+runtime/i.test(t) ||
    /control\s+center\s+(commit|deployed|manifest)/i.test(t) ||
    /why\s+.*UNKNOWN|check\s+why\s+canonical/i.test(t) ||
    /diagnose\s+(yourself|rick|canonical|runtime|sync)/i.test(t) ||
    /local\s+diagnostic|read-?only\s+diagnostic/i.test(t) ||
    /are\s+(expected\s+)?rick\s+processes\s+running/i.test(t) ||
    /what\s+do\s+my\s+own\s+recent\s+logs\s+say/i.test(t) ||
    /stale\s+state|is\s+hermes\s+current|is\s+windows\s+runtime\s+current/i.test(t) ||
    /\bBRANCH\s*=/i.test(t) ||
    /WINDOWS_MANIFEST_COMMIT|HERMES_MANIFEST_COMMIT|WSL_MANIFEST_COMMIT/i.test(t) ||
    /DEPLOYED_CONTROL_CENTER_COMMIT|ALL_COMMITS_MATCH|PROBE_EVIDENCE/i.test(t) ||
    /\bgit\.branch\b|\bjson\.read\b|\bruntime\.manifests\b/i.test(t) ||
    isCapabilityPhrase(t)
  );
}

function line(kind, label, value) {
  return `${kind} ${label} = ${value}`;
}

/**
 * Plan which structured probes a diagnostic chat request needs.
 * Field-aware requests compose multiple tools; vague requests keep the
 * Stage 1 acceptance probe set.
 *
 * @param {string} text
 * @returns {{
 *   diagnostician: boolean,
 *   fieldReport: boolean,
 *   genericAcceptance: boolean,
 *   gitBranch: boolean,
 *   gitHead: boolean,
 *   gitOriginMain: boolean,
 *   gitStatus: boolean,
 *   runtimeManifests: boolean,
 *   tools: string[],
 * }}
 */
export function planLocalDiagnosticProbes(text) {
  const t = String(text || "");
  const plan = {
    diagnostician: false,
    fieldReport: false,
    genericAcceptance: false,
    capabilityCheck: false,
    gitBranch: false,
    gitHead: false,
    gitOriginMain: false,
    gitStatus: false,
    runtimeManifests: false,
  };

  if (/diagnostician/i.test(t) && /diagnos|check|probe|inspect/i.test(t)) {
    plan.diagnostician = true;
    plan.tools = [];
    return plan;
  }

  // "Can you see your tools" style questions are about Rick's own live
  // capability, not a canonical-repo/manifest field — answer with the
  // capability summary plus one live probe, never the bare git dump.
  if (isCapabilityPhrase(t)) {
    plan.capabilityCheck = true;
    plan.tools = ["process.status"];
    return plan;
  }

  const multiFieldList =
    /\bBRANCH\s*=/i.test(t) ||
    /WINDOWS_MANIFEST_COMMIT\s*=/i.test(t) ||
    /HERMES_MANIFEST_COMMIT\s*=/i.test(t) ||
    /WSL_MANIFEST_COMMIT\s*=/i.test(t) ||
    /DEPLOYED_CONTROL_CENTER_COMMIT\s*=/i.test(t) ||
    /ALL_COMMITS_MATCH/i.test(t) ||
    /PROBE_EVIDENCE/i.test(t);

  const wantsBranch =
    multiFieldList ||
    /\bBRANCH\b/i.test(t) ||
    /\bgit\.branch\b/i.test(t) ||
    /current\s+branch|what\s+branch|which\s+branch/i.test(t);

  const wantsManifestCommit =
    multiFieldList ||
    /MANIFEST_COMMIT|canonicalCommit/i.test(t) ||
    /WINDOWS_MANIFEST|HERMES_MANIFEST|WSL_MANIFEST/i.test(t) ||
    /actual\s+canonicalCommit/i.test(t);

  const wantsRuntimeCurrent =
    multiFieldList ||
    /RUNTIME_CURRENT|WINDOWS_RUNTIME_CURRENT|HERMES_CURRENT|CONTROL_CENTER_CURRENT/i.test(
      t,
    ) ||
    /windowsRuntimeStatus\.current|hermesStatus\.current|controlCenterStatus\.current/i.test(
      t,
    ) ||
    /actual\s+(windowsRuntimeStatus|hermesStatus|controlCenterStatus)/i.test(t);

  const wantsDeployed =
    multiFieldList ||
    /DEPLOYED_CONTROL_CENTER|CONTROL_CENTER_SOURCE_COMMIT/i.test(t) ||
    /deployed\s+Control\s+Center\s+source\s+commit/i.test(t) ||
    /deployed\s+control\s+center/i.test(t);

  const wantsAllMatch = /ALL_COMMITS_MATCH/i.test(t) || multiFieldList;
  const wantsHead =
    /\bCANONICAL_HEAD\b/i.test(t) ||
    /\bgit\.head\b/i.test(t) ||
    (/\bHEAD\b/.test(t) && !/abbrev-ref/i.test(t));
  const wantsOrigin =
    /ORIGIN_MAIN|origin\/main|\bgit\.origin_main\b/i.test(t);
  const wantsStatus =
    /WORKTREE|git\.status|dirty\s+repo|worktree/i.test(t);
  const wantsVerdict = /CANONICAL_REPO_VERDICT|canonical_repo\s*=/i.test(t);

  const fieldAware =
    multiFieldList ||
    wantsBranch ||
    wantsManifestCommit ||
    wantsRuntimeCurrent ||
    wantsDeployed ||
    wantsAllMatch ||
    wantsVerdict;

  if (fieldAware) {
    plan.fieldReport = true;
    plan.gitBranch = wantsBranch;
    plan.gitHead = wantsHead || wantsAllMatch || wantsVerdict;
    plan.gitOriginMain = wantsOrigin || wantsAllMatch || wantsVerdict;
    plan.gitStatus = wantsStatus || wantsVerdict;
    plan.runtimeManifests =
      wantsManifestCommit ||
      wantsRuntimeCurrent ||
      wantsDeployed ||
      wantsAllMatch ||
      multiFieldList;
    plan.tools = composeToolList(plan);
    return plan;
  }

  // Vague diagnostic questions → Stage 1 acceptance probe set.
  plan.genericAcceptance = true;
  plan.gitHead = true;
  plan.gitOriginMain = true;
  plan.gitStatus = true;
  plan.runtimeManifests = true;
  plan.tools = composeToolList(plan);
  return plan;
}

function composeToolList(plan) {
  const tools = [];
  if (plan.gitBranch) tools.push("git.branch");
  if (plan.gitHead) tools.push("git.head");
  if (plan.gitOriginMain) tools.push("git.origin_main");
  if (plan.gitStatus) tools.push("git.status");
  if (plan.runtimeManifests) tools.push("runtime.manifests");
  return tools;
}

/**
 * Run the acceptance-oriented canonical repo probe set and format for chat.
 * @param {{
 *   sessionId?: string,
 *   chatSessionId?: string,
 *   extraRoots?: string[],
 *   aliasOverrides?: Record<string, string>,
 *   auditFile?: string,
 *   pathConfig?: object,
 * }} [opts]
 */
export async function runCanonicalRepoAcceptanceProbe(opts = {}) {
  const common = {
    sessionId: opts.sessionId,
    chatSessionId: opts.chatSessionId,
    chatRequestId: opts.chatRequestId,
    clientRequestId: opts.clientRequestId,
    extraRoots: opts.extraRoots,
    aliasOverrides: opts.aliasOverrides,
    pathConfig: opts.pathConfig,
    auditFile: opts.auditFile,
  };

  const head = await invokeLocalDiagnosticTool({
    ...common,
    tool: "git.head",
    input: { repo: "canonical_repo" },
  });
  const origin = await invokeLocalDiagnosticTool({
    ...common,
    tool: "git.origin_main",
    input: { repo: "canonical_repo" },
  });
  const status = await invokeLocalDiagnosticTool({
    ...common,
    tool: "git.status",
    input: { repo: "canonical_repo" },
  });
  const manifests = await invokeLocalDiagnosticTool({
    ...common,
    tool: "runtime.manifests",
    input: {},
  });

  const headVal =
    head.epistemology === "OBSERVED" && head.head
      ? head.head
      : head.epistemology === "BLOCKED"
        ? "BLOCKED"
        : "UNKNOWN";
  const originVal =
    origin.epistemology === "OBSERVED" && origin.originMain
      ? origin.originMain
      : origin.epistemology === "BLOCKED"
        ? "BLOCKED"
        : "UNKNOWN";
  const worktree =
    status.epistemology === "OBSERVED" && status.worktreeState
      ? status.worktreeState
      : status.epistemology === "BLOCKED"
        ? "BLOCKED"
        : "UNKNOWN";

  let verdict = "UNKNOWN";
  let verdictKind = "UNKNOWN";
  if (headVal === "UNKNOWN" || originVal === "UNKNOWN") {
    verdict = "UNKNOWN — probe could not observe both HEAD and origin/main";
    verdictKind = "UNKNOWN";
  } else if (headVal === "BLOCKED" || originVal === "BLOCKED") {
    verdict = "BLOCKED — diagnostic wall prevented observation";
    verdictKind = "BLOCKED";
  } else {
    const same =
      String(headVal).toLowerCase().startsWith(String(originVal).toLowerCase().slice(0, 7)) ||
      String(originVal).toLowerCase().startsWith(String(headVal).toLowerCase().slice(0, 7)) ||
      String(headVal).toLowerCase() === String(originVal).toLowerCase();
    if (!same) {
      verdict = "STALE — HEAD differs from origin/main";
      verdictKind = "OBSERVED";
    } else if (worktree === "DIRTY") {
      verdict = "CURRENT tip but DIRTY worktree";
      verdictKind = "OBSERVED";
    } else {
      verdict = "CURRENT — HEAD matches origin/main";
      verdictKind = "OBSERVED";
    }
  }

  const probeProof = {
    git_head: head.requestId,
    git_origin_main: origin.requestId,
    git_status: status.requestId,
    runtime_manifests: manifests.requestId,
  };

  return {
    CANONICAL_HEAD: headVal,
    ORIGIN_MAIN: originVal,
    WORKTREE_STATE: worktree,
    VERDICT: verdict,
    VERDICT_KIND: verdictKind,
    manifests: manifests.manifests || null,
    probeProof,
    raw: { head, origin, status, manifests },
  };
}

function findManifest(manifests, label) {
  if (!Array.isArray(manifests)) return null;
  return manifests.find((m) => m.label === label) || null;
}

function epiFromManifest(m, fieldPresent) {
  if (!m) return "UNKNOWN";
  if (m.status === "BLOCKED" || m.errorCode) return "BLOCKED";
  if (!m.present) return "UNKNOWN";
  if (m.status === "INVALID" || m.status === "MISSING") return "UNKNOWN";
  if (fieldPresent) return "OBSERVED";
  return "UNKNOWN";
}

function fieldOrUnknown(value) {
  if (value === null || value === undefined || value === "") return "UNKNOWN";
  return String(value);
}

/**
 * Compose structured probes from a plan and extract labeled fields.
 * Each requested field is backed by a tool result (OBSERVED / UNKNOWN / BLOCKED / ERROR).
 *
 * @param {ReturnType<typeof planLocalDiagnosticProbes>} plan
 * @param {object} [opts]
 */
export async function runStructuredFieldDiagnostic(plan, opts = {}) {
  const common = {
    sessionId: opts.sessionId,
    chatSessionId: opts.chatSessionId,
    chatRequestId: opts.chatRequestId,
    clientRequestId: opts.clientRequestId,
    extraRoots: opts.extraRoots,
    aliasOverrides: opts.aliasOverrides,
    pathConfig: opts.pathConfig,
    auditFile: opts.auditFile,
  };

  const invoked = [];
  const evidence = {};
  const raw = {};

  async function runTool(tool, input) {
    const result = await invokeLocalDiagnosticTool({
      ...common,
      tool,
      input,
    });
    invoked.push(tool);
    evidence[tool] = result.requestId || "UNKNOWN";
    raw[tool] = result;
    return result;
  }

  let branchResult = null;
  let headResult = null;
  let originResult = null;
  let statusResult = null;
  let manifestsResult = null;

  if (plan.gitBranch) {
    branchResult = await runTool("git.branch", { target: "canonical_repo" });
  }
  if (plan.gitHead) {
    headResult = await runTool("git.head", { repo: "canonical_repo" });
  }
  if (plan.gitOriginMain) {
    originResult = await runTool("git.origin_main", { repo: "canonical_repo" });
  }
  if (plan.gitStatus) {
    statusResult = await runTool("git.status", { repo: "canonical_repo" });
  }
  if (plan.runtimeManifests) {
    manifestsResult = await runTool("runtime.manifests", {});
  }

  const manifests = manifestsResult?.manifests || [];
  const win = findManifest(manifests, "windows_runtime_manifest");
  const hermes = findManifest(manifests, "hermes_manifest");
  const wsl = findManifest(manifests, "wsl_canonical_runtime_manifest");
  const deployed = findManifest(manifests, "control_center_deployed_manifest");

  function gitField(result, valueKey) {
    if (!result) {
      return { kind: "UNKNOWN", value: "UNKNOWN" };
    }
    if (result.epistemology === "BLOCKED" || result.status === "BLOCKED") {
      return { kind: "BLOCKED", value: "BLOCKED" };
    }
    if (result.epistemology === "ERROR" || result.status === "ERROR") {
      return { kind: "ERROR", value: "ERROR" };
    }
    if (result.epistemology === "OBSERVED" && result[valueKey]) {
      return { kind: "OBSERVED", value: String(result[valueKey]) };
    }
    return { kind: "UNKNOWN", value: "UNKNOWN" };
  }

  function manifestField(m, getter) {
    if (!manifestsResult) {
      return { kind: "UNKNOWN", value: "UNKNOWN" };
    }
    if (
      manifestsResult.epistemology === "BLOCKED" ||
      manifestsResult.status === "BLOCKED"
    ) {
      return { kind: "BLOCKED", value: "BLOCKED" };
    }
    if (
      manifestsResult.epistemology === "ERROR" ||
      manifestsResult.status === "ERROR"
    ) {
      return { kind: "ERROR", value: "ERROR" };
    }
    if (!m) {
      return { kind: "UNKNOWN", value: "UNKNOWN" };
    }
    if (m.status === "BLOCKED" || m.errorCode) {
      return { kind: "BLOCKED", value: "BLOCKED" };
    }
    const rawVal = getter(m);
    const present = rawVal !== null && rawVal !== undefined && rawVal !== "";
    return {
      kind: epiFromManifest(m, present),
      value: fieldOrUnknown(rawVal),
    };
  }

  const fields = {
    BRANCH: gitField(branchResult, "branch"),
    CANONICAL_HEAD: gitField(headResult, "head"),
    ORIGIN_MAIN: gitField(originResult, "originMain"),
    WORKTREE_STATE: gitField(statusResult, "worktreeState"),
    WINDOWS_MANIFEST_COMMIT: manifestField(win, (m) => m.canonicalCommit),
    WINDOWS_RUNTIME_CURRENT: manifestField(win, (m) => m.windowsRuntimeCurrent),
    HERMES_MANIFEST_COMMIT: manifestField(hermes, (m) => m.canonicalCommit),
    HERMES_CURRENT: manifestField(hermes, (m) => m.hermesCurrent),
    WSL_MANIFEST_COMMIT: manifestField(wsl, (m) => m.canonicalCommit),
    WSL_WINDOWS_RUNTIME_CURRENT: manifestField(wsl, (m) => m.windowsRuntimeCurrent),
    WSL_HERMES_CURRENT: manifestField(wsl, (m) => m.hermesCurrent),
    WSL_CONTROL_CENTER_CURRENT: manifestField(wsl, (m) => m.controlCenterCurrent),
    DEPLOYED_CONTROL_CENTER_COMMIT: manifestField(
      deployed,
      (m) => m.CONTROL_CENTER_SOURCE_COMMIT,
    ),
  };

  // ALL_COMMITS_MATCH — only claim YES when every compared commit is OBSERVED
  // and equal. Differing OBSERVED values → NO. Partial set → UNKNOWN (or NO
  // if the observed subset already disagrees). Never invent.
  const commitKeys = [
    "WINDOWS_MANIFEST_COMMIT",
    "HERMES_MANIFEST_COMMIT",
    "WSL_MANIFEST_COMMIT",
    "DEPLOYED_CONTROL_CENTER_COMMIT",
  ];
  const observedCommits = commitKeys
    .map((k) => fields[k])
    .filter((f) => f.kind === "OBSERVED");
  let allMatch = { kind: "UNKNOWN", value: "UNKNOWN" };
  if (observedCommits.length === 0) {
    const anyBlocked = commitKeys.some((k) => fields[k].kind === "BLOCKED");
    allMatch = {
      kind: anyBlocked ? "BLOCKED" : "UNKNOWN",
      value: anyBlocked ? "BLOCKED" : "UNKNOWN",
    };
  } else {
    const vals = observedCommits.map((f) => f.value.toLowerCase());
    const same = vals.every((v) => v === vals[0]);
    if (!same) {
      allMatch = { kind: "OBSERVED", value: "NO" };
    } else if (observedCommits.length < commitKeys.length) {
      allMatch = { kind: "UNKNOWN", value: "UNKNOWN" };
    } else {
      allMatch = { kind: "OBSERVED", value: "YES" };
    }
  }
  fields.ALL_COMMITS_MATCH = allMatch;

  // CANONICAL_REPO_VERDICT — derived only from OBSERVED git probes; never invented.
  const headF = fields.CANONICAL_HEAD;
  const originF = fields.ORIGIN_MAIN;
  const wtF = fields.WORKTREE_STATE;
  let verdict = { kind: "UNKNOWN", value: "UNKNOWN" };
  if (headF.kind === "BLOCKED" || originF.kind === "BLOCKED") {
    verdict = {
      kind: "BLOCKED",
      value: "BLOCKED — diagnostic wall prevented observation",
    };
  } else if (headF.kind !== "OBSERVED" || originF.kind !== "OBSERVED") {
    verdict = {
      kind: "UNKNOWN",
      value: "UNKNOWN — probe could not observe both HEAD and origin/main",
    };
  } else {
    const same =
      String(headF.value).toLowerCase() === String(originF.value).toLowerCase() ||
      String(headF.value)
        .toLowerCase()
        .startsWith(String(originF.value).toLowerCase().slice(0, 7)) ||
      String(originF.value)
        .toLowerCase()
        .startsWith(String(headF.value).toLowerCase().slice(0, 7));
    if (!same) {
      verdict = { kind: "OBSERVED", value: "STALE — HEAD differs from origin/main" };
    } else if (wtF.kind === "OBSERVED" && wtF.value === "DIRTY") {
      verdict = { kind: "OBSERVED", value: "CURRENT tip but DIRTY worktree" };
    } else {
      verdict = { kind: "OBSERVED", value: "CURRENT — HEAD matches origin/main" };
    }
  }
  fields.CANONICAL_REPO_VERDICT = verdict;

  return {
    plan,
    invokedTools: invoked,
    evidence,
    fields,
    manifests,
    raw,
  };
}

/**
 * Decide which labeled fields to emit for a structured reply.
 * @param {string} text
 * @returns {string[]}
 */
export function selectStructuredFieldKeys(text) {
  const t = String(text || "");
  const multi =
    /\bBRANCH\s*=/i.test(t) ||
    /WINDOWS_MANIFEST_COMMIT\s*=/i.test(t) ||
    /HERMES_MANIFEST_COMMIT\s*=/i.test(t) ||
    /WSL_MANIFEST_COMMIT\s*=/i.test(t) ||
    /DEPLOYED_CONTROL_CENTER_COMMIT\s*=/i.test(t) ||
    /ALL_COMMITS_MATCH/i.test(t) ||
    /PROBE_EVIDENCE/i.test(t);

  /** @type {string[]} */
  const keys = [];
  const add = (k) => {
    if (!keys.includes(k)) keys.push(k);
  };

  if (multi) {
    // Real acceptance case — emit the full labeled set the user asked for.
    for (const k of [
      "BRANCH",
      "WINDOWS_MANIFEST_COMMIT",
      "WINDOWS_RUNTIME_CURRENT",
      "HERMES_MANIFEST_COMMIT",
      "HERMES_CURRENT",
      "WSL_MANIFEST_COMMIT",
      "WSL_WINDOWS_RUNTIME_CURRENT",
      "WSL_HERMES_CURRENT",
      "WSL_CONTROL_CENTER_CURRENT",
      "DEPLOYED_CONTROL_CENTER_COMMIT",
      "ALL_COMMITS_MATCH",
    ]) {
      add(k);
    }
    if (/\bCANONICAL_HEAD\b|\bgit\.head\b/.test(t)) add("CANONICAL_HEAD");
    if (/ORIGIN_MAIN|origin\/main/i.test(t)) add("ORIGIN_MAIN");
    if (/WORKTREE|git\.status/i.test(t)) add("WORKTREE_STATE");
    if (/CANONICAL_REPO_VERDICT/i.test(t)) add("CANONICAL_REPO_VERDICT");
    return keys;
  }

  if (/\bBRANCH\b|\bgit\.branch\b|current\s+branch|what\s+branch|which\s+branch/i.test(t)) {
    add("BRANCH");
  }
  if (/\bCANONICAL_HEAD\b|\bgit\.head\b/.test(t) || (/\bHEAD\b/.test(t) && !/abbrev-ref/i.test(t))) {
    add("CANONICAL_HEAD");
  }
  if (/ORIGIN_MAIN|origin\/main|\bgit\.origin_main\b/i.test(t)) add("ORIGIN_MAIN");
  if (/WORKTREE|git\.status|dirty\s+repo/i.test(t)) add("WORKTREE_STATE");
  if (/CANONICAL_REPO_VERDICT/i.test(t)) add("CANONICAL_REPO_VERDICT");
  if (/WINDOWS_MANIFEST_COMMIT|windows_runtime_manifest.*canonicalCommit|canonicalCommit.*windows/i.test(t)) {
    add("WINDOWS_MANIFEST_COMMIT");
  }
  if (/WINDOWS_RUNTIME_CURRENT|windowsRuntimeStatus\.current|actual\s+windowsRuntimeStatus/i.test(t)) {
    add("WINDOWS_RUNTIME_CURRENT");
  }
  if (/HERMES_MANIFEST_COMMIT|hermes_manifest.*canonicalCommit/i.test(t)) {
    add("HERMES_MANIFEST_COMMIT");
  }
  if (/HERMES_CURRENT|hermesStatus\.current|actual\s+hermesStatus/i.test(t)) {
    add("HERMES_CURRENT");
  }
  if (/WSL_MANIFEST_COMMIT|wsl_canonical.*canonicalCommit/i.test(t)) {
    add("WSL_MANIFEST_COMMIT");
  }
  if (/WSL_WINDOWS_RUNTIME_CURRENT/i.test(t)) add("WSL_WINDOWS_RUNTIME_CURRENT");
  if (/WSL_HERMES_CURRENT/i.test(t)) add("WSL_HERMES_CURRENT");
  if (
    /WSL_CONTROL_CENTER_CURRENT|controlCenterStatus\.current|actual\s+controlCenterStatus/i.test(
      t,
    )
  ) {
    add("WSL_CONTROL_CENTER_CURRENT");
  }
  if (
    /DEPLOYED_CONTROL_CENTER|CONTROL_CENTER_SOURCE_COMMIT|deployed\s+Control\s+Center/i.test(
      t,
    )
  ) {
    add("DEPLOYED_CONTROL_CENTER_COMMIT");
  }
  // Broad "canonicalCommit from all runtime manifests" without specific labels
  if (
    /canonicalCommit/i.test(t) &&
    !keys.some((k) => k.endsWith("_COMMIT") && k !== "DEPLOYED_CONTROL_CENTER_COMMIT")
  ) {
    add("WINDOWS_MANIFEST_COMMIT");
    add("HERMES_MANIFEST_COMMIT");
    add("WSL_MANIFEST_COMMIT");
  }
  if (/ALL_COMMITS_MATCH/i.test(t)) add("ALL_COMMITS_MATCH");

  // If nothing matched narrowly but fieldReport ran, emit what was probed.
  if (keys.length === 0) {
    add("BRANCH");
    add("WINDOWS_MANIFEST_COMMIT");
    add("WINDOWS_RUNTIME_CURRENT");
    add("HERMES_MANIFEST_COMMIT");
    add("HERMES_CURRENT");
    add("WSL_MANIFEST_COMMIT");
    add("WSL_WINDOWS_RUNTIME_CURRENT");
    add("WSL_HERMES_CURRENT");
    add("WSL_CONTROL_CENTER_CURRENT");
    add("DEPLOYED_CONTROL_CENTER_COMMIT");
  }
  return keys;
}

/**
 * Format the Stage 1.1 structured field report for Chat.
 * @param {Awaited<ReturnType<typeof runStructuredFieldDiagnostic>>} report
 * @param {string} [text] original user text — controls which lines to emit
 */
export function formatStructuredFieldReply(report, text = "") {
  const t = String(text || "");
  const keys = selectStructuredFieldKeys(t);
  const lines = [
    "Local read-only diagnostic (Stage 1.1) — each field backed by a structured tool result.",
  ];

  for (const key of keys) {
    const f = report.fields[key];
    if (!f) continue;
    lines.push(line(f.kind, key, f.value));
  }

  const evidenceBits = Object.entries(report.evidence)
    .map(([tool, id]) => `${tool}=${id}`)
    .join(" ");
  if (
    /PROBE_EVIDENCE/i.test(t) ||
    /\bBRANCH\s*=/i.test(t) ||
    /WINDOWS_MANIFEST_COMMIT/i.test(t)
  ) {
    lines.push(`OBSERVED PROBE_EVIDENCE = ${evidenceBits || "UNKNOWN"}`);
  } else {
    lines.push(`Probe proof (request ids): ${evidenceBits || "none"}`);
  }

  lines.push(`Tools invoked: ${report.invokedTools.join(", ") || "(none)"}`);
  lines.push(
    "ARBITRARY_SHELL = NO · WRITE/REPAIR = NO · BOG = CLOSED · Decision D = NOT_AUTHORIZED",
    READ_ONLY_ROUTE_NOTE,
  );
  return lines.join("\n");
}

/**
 * Format a chat reply from an acceptance probe — includes safe parsed
 * manifest fields (Stage 1.1), not presence/freshness alone.
 */
export function formatCanonicalProbeReply(probe) {
  const lines = [
    "Local read-only diagnostic (Stage 1) — facts below are labeled by epistemology.",
    line(
      probe.raw.head.epistemology || "UNKNOWN",
      "CANONICAL_HEAD",
      probe.CANONICAL_HEAD,
    ),
    line(
      probe.raw.origin.epistemology || "UNKNOWN",
      "ORIGIN_MAIN",
      probe.ORIGIN_MAIN,
    ),
    line(
      probe.raw.status.epistemology || "UNKNOWN",
      "WORKTREE_STATE",
      probe.WORKTREE_STATE,
    ),
    line(probe.VERDICT_KIND, "canonical_repo", probe.VERDICT),
    "Note: Control Center STATUS may still show UNKNOWN until it receives an observed origin/main — Chat probes do not silently rewrite that panel.",
    `Probe proof (request ids): head=${probe.probeProof.git_head} origin=${probe.probeProof.git_origin_main} status=${probe.probeProof.git_status} manifests=${probe.probeProof.runtime_manifests}`,
    "ARBITRARY_SHELL = NO · WRITE/REPAIR = NO · BOG = CLOSED · Decision D = NOT_AUTHORIZED",
    READ_ONLY_ROUTE_NOTE,
  ];

  const m = probe.manifests;
  if (Array.isArray(m) && m.length) {
    lines.push("OBSERVED runtime manifests (safe fields):");
    for (const x of m.slice(0, 8)) {
      if (x.label === "control_center_deployed_manifest") {
        const epi = x.present && x.CONTROL_CENTER_SOURCE_COMMIT ? "OBSERVED" : "UNKNOWN";
        lines.push(
          `  - ${epi} ${x.label}: present=${x.present ? "YES" : "NO"} CONTROL_CENTER_SOURCE_COMMIT=${x.CONTROL_CENTER_SOURCE_COMMIT || "UNKNOWN"}`,
        );
        continue;
      }
      const epi = x.present && x.canonicalCommit ? "OBSERVED" : x.present ? "UNKNOWN" : "UNKNOWN";
      lines.push(
        `  - ${epi} ${x.label}: present=${x.present ? "YES" : "NO"}` +
          ` canonicalCommit=${x.canonicalCommit || "UNKNOWN"}` +
          ` windowsRuntimeStatus.current=${x.windowsRuntimeCurrent ?? "UNKNOWN"}` +
          ` hermesStatus.current=${x.hermesCurrent ?? "UNKNOWN"}` +
          ` controlCenterStatus.current=${x.controlCenterCurrent ?? "UNKNOWN"}` +
          ` freshness=${x.freshnessWithoutObservedOrigin || x.status || "n/a"}`,
      );
    }
  }

  return lines.join("\n");
}

/**
 * Deterministic chat handler for diagnostic questions.
 * Returns null when the message is not a diagnostic intent.
 *
 * Stage 1.1: detailed field requests compose git.branch + runtime.manifests
 * (and peers) instead of collapsing into the generic acceptance summary.
 *
 * @param {string} text
 * @param {object} [opts]
 * @returns {Promise<string|null>}
 */
export async function tryLocalDiagnosticChatAnswer(text, opts = {}) {
  if (!isLocalDiagnosticIntent(text)) return null;

  const plan = planLocalDiagnosticProbes(text);

  if (plan.diagnostician) {
    const { runDiagnosticianReadOnly } = await import("./diagnostician.js");
    const report = await runDiagnosticianReadOnly({
      focus: "canonical_repo",
      sessionId: opts.sessionId,
      chatSessionId: opts.chatSessionId,
      chatRequestId: opts.chatRequestId,
      clientRequestId: opts.clientRequestId,
      extraRoots: opts.extraRoots,
      aliasOverrides: opts.aliasOverrides,
      pathConfig: opts.pathConfig,
      auditFile: opts.auditFile,
    });
    return report.chatText;
  }

  if (plan.fieldReport) {
    const report = await runStructuredFieldDiagnostic(plan, opts);
    return formatStructuredFieldReply(report, text);
  }

  if (plan.capabilityCheck) {
    const cap = localDiagnosticsCapabilitySummary();
    const live = await invokeLocalDiagnosticTool({
      sessionId: opts.sessionId,
      chatSessionId: opts.chatSessionId,
      chatRequestId: opts.chatRequestId,
      clientRequestId: opts.clientRequestId,
      extraRoots: opts.extraRoots,
      aliasOverrides: opts.aliasOverrides,
      pathConfig: opts.pathConfig,
      auditFile: opts.auditFile,
      tool: "process.status",
      input: { known_process_id: "control_center" },
    });
    return formatCapabilityCheckReply(cap, live);
  }

  const probe = await runCanonicalRepoAcceptanceProbe(opts);
  return formatCanonicalProbeReply(probe);
}

/**
 * Said under every Stage 1 reply. The line above it ("ARBITRARY_SHELL = NO · WRITE/REPAIR = NO") is about this
 * read-only route. Since Rick's chat has real tools, on its own it reads as "Rick has no shell", which is false.
 */
export const READ_ONLY_ROUTE_NOTE =
  "Those limits are for this read-only diagnostics route only. Rick's chat tools (run a command, read and write files) are separate: ask him in an ordinary message.";

/**
 * True only for a question about what Rick himself can do: his TOOLS, SHELL or ACCESS ("can you use your
 * tools", "what tools do you have", "do you have tool access", "do you have shell access", "how can we give
 * you access from this chat"). Chat sends these to the model, which holds the real tools. The other
 * capability phrases ("run a diagnostic", "check your status", "are you connected to rick-3090",
 * "what is running on my pc") ask for evidence and stay on the read-only diagnostics route.
 */
export function isOwnToolsQuestion(text) {
  const t = String(text || "");
  if (!isCapabilityPhrase(t)) return false;
  if (!/\b(tools?|shell|access)\b/i.test(t)) return false;
  return !/\b(diagnostics?|status|connected|running)\b/i.test(t);
}

/**
 * Format a reply to "can you see your tools" style questions: the real
 * Stage 1 capability list plus one live probe result (never a bare
 * no-tools disclaimer, never the unrelated canonical-repo git dump).
 */
export function formatCapabilityCheckReply(cap, live) {
  const running = live.epistemology === "OBSERVED" ? (live.running ? "yes" : "no") : "UNKNOWN";
  const lines = [
    "Local read-only diagnostics (Stage 1) just ran for this question — real structured tools, executed now, not just described.",
    `Tools: ${cap.tools.join(", ")}`,
    `Aliases: ${cap.aliases.join(", ")}`,
    line(live.epistemology || "UNKNOWN", "control_center running", running),
    `Probe proof (request id): ${live.requestId || "none"}`,
    "ARBITRARY_SHELL = NO · WRITE/REPAIR = NO · BOG = CLOSED · Decision D = NOT_AUTHORIZED",
    READ_ONLY_ROUTE_NOTE,
  ];
  return lines.join("\n");
}

export function diagnosticToolsSystemHint() {
  const cap = localDiagnosticsCapabilitySummary();
  return [
    "Local read-only diagnostics (Stage 1) exist as structured server tools, but THIS ordinary LLM call does not execute them.",
    `Known tool names (not callable here): ${cap.tools.join(", ")}`,
    `Aliases (not callable here): ${cap.aliases.join(", ")}`,
    "Never claim a probe ran, never invent ldiag_* evidence IDs, and never label local machine facts OBSERVED without trusted tool output in this conversation.",
    "If the user needs real local verification, say a diagnostic route is required — do not fabricate Stage 1 results.",
    "ARBITRARY_SHELL_AVAILABLE=NO. No write/repair/fetch/pull.",
  ].join(" ");
}
