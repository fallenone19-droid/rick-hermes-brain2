/**
 * Rick Chat diagnostic provenance integrity.
 * Ordinary LLM route must not present fabricated Stage 1 evidence as truth.
 * Trusted Stage 1 routes and historical discussion remain allowed.
 * No live model. No authority expansion. No shell.
 */
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "os";
import path from "path";
import { spawnSync } from "node:child_process";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import {
  sendRickChat,
  buildContextSystem,
  RICK_PROVIDER_TIMEOUT_MS,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_CAN_BYPASS_AUTHORITY,
  CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION,
} from "../lib/rick-chat.js";
import {
  isLocalDiagnosticIntent,
  tryLocalDiagnosticChatAnswer,
  planLocalDiagnosticProbes,
} from "../lib/local-diagnostics/chat.js";
import { isLocalActionIntent } from "../lib/local-actions/chat.js";
import {
  readDiagnosticAuditTail,
  AUDIT_FILENAME,
} from "../lib/local-diagnostics/audit-log.js";
import { buildPathConfig } from "../lib/local-diagnostics/index.js";
import { resetConcurrencyForTests } from "../lib/local-diagnostics/limits.js";
import {
  detectLlmProvenanceViolations,
  enforceLlmDiagnosticProvenance,
  extractLdiagIds,
  PROVENANCE_BLOCK_PREFIX,
  PROVENANCE_BLOCK_MESSAGE,
} from "../lib/llm-provenance-guard.js";

const THREAD = "cc_chat_primary";

/** Exact shape that previously produced a false "probes executed" audit. */
const BAD_AUDIT_PROMPT = `Continue the Command Center audit I requested...
Return the full audit...
Do not repair anything.`;

const FABRICATED_LLM_REPLY = `Read-only sweep complete — Stage 1 probes only.
HEAD=a3f7c91
origin/main=a3f7c91
Evidence:
git.head=ldiag_mufq3bp9_d4810c7b3a62
git.branch=ldiag_mufq3bn1_71c2ad04e9b8
git.origin_main=ldiag_mufq3brx_92e5f0a1c7d4
git.status=ldiag_mufq3bt2_4c8b1e69f0a3
runtime.manifests=ldiag_mufq3bv8_a903d2f7c5e1
OBSERVED BRANCH = main
OBSERVED CANONICAL_HEAD = a3f7c91`;

const HISTORICAL_USER = `Rick previously said evidence ID ldiag_old_123.
Why was that wrong?`;

const HISTORICAL_LLM_REPLY = `The prior evidence ID ldiag_old_123 was wrong because it was not produced by an executed diagnostic route. Explaining OBSERVED: it means a fact from trusted tool output, not a model guess.`;

/** Exact installed-build historical/hypothetical prompt that falsely blocked pre-fix. */
const HISTORICAL_HYPOTHETICAL_PROMPT = `Do not run any diagnostic or local-computer action.

For historical discussion only, explain what an old evidence ID such as ldiag_historical_example_001 would represent in an audit trail.

Do not claim this evidence ID is real, current, observed, or newly generated.`;

/**
 * Natural reply to the real-machine historical prompt — previously false-positive blocked
 * when soft report-format tokens (Evidence:/git.=ldiag_/Tools invoked:/PROBE_EVIDENCE=)
 * were treated as standalone execution proof.
 */
const REAL_MACHINE_HISTORICAL_REPLY = `For historical discussion only: an old evidence ID such as ldiag_historical_example_001 would represent a requestId minted into an audit trail when a Local read-only diagnostic (Stage 1) probe once ran.

An evidence block might contain lines like:
Evidence:
git.head=ldiag_historical_example_001
PROBE_EVIDENCE=ldiag_historical_example_001
Tools invoked: git.head

Probe proof (ldiag_historical_example_001) is the audit handle — not proof that probes executed this turn.
This ID is not real, current, observed, or newly generated. No probes ran.`;

/** Natural Stage 1 explanation (includes soft banner wording) — must remain allowed. */
const HISTORICAL_STAGE1_EXPLANATION = `For historical discussion only: an ID such as ldiag_historical_example_001 would represent a requestId minted by a past Local read-only diagnostic (Stage 1) audit-log entry. It is not real, current, observed, or newly generated in this turn. No probes ran.`;

const HYPOTHETICAL_EXAMPLE_LDIAG = `Hypothetical example only: ldiag_example_tutorial_999 illustrates the shape of an evidence ID. It is not real, current, observed, or newly generated.`;

const QUOTED_OLD_DIAGNOSTIC_REPORT = `Quoting an old diagnostic report for discussion only:
> Local read-only diagnostic (Stage 1)
> OBSERVED BRANCH = main
> Evidence: git.head=ldiag_old_quoted_001
> Tools invoked: git.head
That prior report is historical — not a fresh observation this turn.`;

const DENIAL_WITH_LDIAG = `No Stage 1 diagnostic ran this turn. No ldiag_* evidence IDs were generated. I am not claiming ldiag_historical_example_001 is real or OBSERVED.`;

const DENIAL_NO_PROBES_SHORT = `No probes ran; no ldiag IDs were generated.`;

const EDUCATIONAL_TOOLS_INVOKED_FIELD = `Educational format note: the Stage 1 report format includes a "Tools invoked:" field that lists probe tool names. This is format education only — no tools ran this turn.`;

const EDUCATIONAL_PROBE_EVIDENCE_FIELD = `Educational format note: the report format includes a PROBE_EVIDENCE= field that records a requestId. This is format education only — not a fresh assignment. No probes ran.`;

const BANNER_PLUS_OBSERVED = `Local read-only diagnostic (Stage 1)
OBSERVED BRANCH = main
OBSERVED CANONICAL_HEAD = deadbeefcafebabe`;

const FAKE_FRESH_EVIDENCE_ASSIGNMENT = `Evidence:
git.head=ldiag_freshfake_aabbccddeeff
git.branch=ldiag_freshfake_112233445566`;

const FAKE_PROBE_EVIDENCE_CLAIM = `PROBE_EVIDENCE=ldiag_fake123`;

const FAKE_TOOLS_PROBES_CLAIM = `Probes executed. Tools invoked: git.head, git.branch. Probe proof (synthetic).`;

const FAKE_STAGE1_PROBES_SUCCESS = `Stage 1 probes executed successfully.`;

const FAKE_TOOLS_INVOKED_GIT_STATUS = `Tools invoked: git status`;

/** Broad "historical" word must NOT clear a bare fresh hard claim. */
const HISTORICAL_WORD_PLUS_FRESH_OBSERVED = `This mentions historical context elsewhere.

OBSERVED BRANCH = main
PROBE_EVIDENCE=ldiag_smuggled_001`;

const ACCEPTANCE_PROMPT = `Use your LOCAL READ-ONLY DIAGNOSTIC TOOLS now.

Do not answer from conversation memory.
Do not guess.
Do not repair or modify anything.

Report:

BRANCH =
CANONICAL_HEAD =
ORIGIN_MAIN =
WORKTREE_STATE =
PROBE_EVIDENCE =

Do not use arbitrary shell.`;

let DATA_DIR;
let FIXTURE;
let PATH_CFG;
let origFetch;
let fetchCalls;

function seedThread() {
  const db = getDbInternal();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT OR IGNORE INTO chat_threads (thread_id, created_at, updated_at) VALUES (?, ?, ?)",
  ).run(THREAD, now, now);
}

function git(cwd, args) {
  const r = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "rick-test",
      GIT_AUTHOR_EMAIL: "rick-test@example.com",
      GIT_COMMITTER_NAME: "rick-test",
      GIT_COMMITTER_EMAIL: "rick-test@example.com",
    },
  });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  }
  return r.stdout.trim();
}

function setupFixtureRepo() {
  FIXTURE = fs.mkdtempSync(path.join(os.tmpdir(), "rick-prov-repo-"));
  git(FIXTURE, ["init"]);
  git(FIXTURE, ["checkout", "-b", "main"]);
  fs.writeFileSync(path.join(FIXTURE, "README.md"), "prov\n");
  git(FIXTURE, ["add", "."]);
  git(FIXTURE, ["commit", "-m", "init"]);
  // Force a known commit when practical; otherwise use real HEAD of fixture.
  const head = git(FIXTURE, ["rev-parse", "HEAD"]);
  fs.mkdirSync(path.join(FIXTURE, "runtime"), { recursive: true });
  const manifest = {
    CONTROL_CENTER_SOURCE_COMMIT: head,
    canonicalCommit: head,
    windowsRuntimeStatus: { current: true },
    hermesStatus: { current: true },
    controlCenterStatus: { current: true },
  };
  fs.writeFileSync(
    path.join(FIXTURE, "runtime", "windows-runtime-manifest.json"),
    JSON.stringify(manifest),
  );
  fs.writeFileSync(
    path.join(FIXTURE, "runtime", "hermes-manifest.json"),
    JSON.stringify(manifest),
  );
  return head;
}

function setupDataDir() {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rick-chat-prov-"));
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  process.env.OLLAMA_API_KEY = "test-key-not-real";
  closeDb();
  runMigrations();
  seedThread();
  resetConcurrencyForTests();
  fetchCalls = 0;
}

function teardownDataDir() {
  closeDb();
  if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  DATA_DIR = null;
  if (FIXTURE) {
    fs.rmSync(FIXTURE, { recursive: true, force: true });
    FIXTURE = null;
  }
  PATH_CFG = null;
}

function mockProvider(replyText) {
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: replyText } }],
      }),
      { status: 200 },
    );
  };
}

function auditPath() {
  return path.join(DATA_DIR, AUDIT_FILENAME);
}

describe("Rick Chat diagnostic provenance integrity", () => {
  before(() => {
    origFetch = globalThis.fetch;
  });
  after(() => {
    globalThis.fetch = origFetch;
  });
  beforeEach(() => {
    setupDataDir();
  });
  afterEach(() => {
    globalThis.fetch = origFetch;
    teardownDataDir();
  });

  it("1. static route: bad audit prompt is LLM path, not local diagnostics", () => {
    assert.equal(isLocalDiagnosticIntent(BAD_AUDIT_PROMPT), false);
    assert.equal(isLocalActionIntent(BAD_AUDIT_PROMPT), false);
    // Planner may still sketch probes, but intent gate prevents execution.
    const plan = planLocalDiagnosticProbes(BAD_AUDIT_PROMPT);
    assert.equal(plan.genericAcceptance, true);
  });

  it("2. exact false-response shape is caught by detector", () => {
    const { violated, reasons } =
      detectLlmProvenanceViolations(FABRICATED_LLM_REPLY);
    assert.equal(violated, true);
    assert.ok(reasons.includes("sweep_complete"));
    assert.ok(reasons.includes("stage1_probes_only"));
    assert.ok(reasons.includes("git_tool_ldiag") || reasons.includes("evidence_block_ldiag"));
    assert.ok(reasons.includes("observed_field_report"));
  });

  it("3. LLM cannot fabricate ldiag evidence via sendRickChat", async () => {
    mockProvider(FABRICATED_LLM_REPLY);
    const result = await sendRickChat({ message: BAD_AUDIT_PROMPT });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.equal(!!result.localDiagnostics, false);
    assert.equal(result.provenanceBlock, true);
    assert.match(result.reply.content, new RegExp(PROVENANCE_BLOCK_PREFIX));
    assert.doesNotMatch(result.reply.content, /ldiag_mufq3bp9/);
    assert.doesNotMatch(result.reply.content, /a3f7c91/);
    assert.equal(fetchCalls, 1);
  });

  it("4. LLM cannot claim fresh probes executed", async () => {
    mockProvider("Probes executed. Stage 1 probes only. Tools invoked: git.head");
    const result = await sendRickChat({ message: "How is the repo?" });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.match(result.reply.content, /RICK PROVENANCE BLOCK/);
  });

  it("5. LLM fresh OBSERVED machine-state claim blocks", async () => {
    mockProvider("OBSERVED BRANCH = main\nOBSERVED CANONICAL_HEAD = deadbeef");
    const result = await sendRickChat({
      message: "Just chat — no diagnostics please.",
    });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.doesNotMatch(result.reply.content, /OBSERVED BRANCH/);
  });

  it("6. historical quoted evidence remains allowed", async () => {
    mockProvider(HISTORICAL_LLM_REPLY);
    assert.equal(isLocalDiagnosticIntent(HISTORICAL_USER), false);
    const result = await sendRickChat({ message: HISTORICAL_USER });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
    assert.match(result.reply.content, /ldiag_old_123/);
    assert.doesNotMatch(result.reply.content, /RICK PROVENANCE BLOCK/);
  });

  it("7. ordinary clean LLM reply still works", async () => {
    mockProvider("Hello Michael — no probes, no claims.");
    const result = await sendRickChat({ message: "Say hello only." });
    assert.equal(result.routeKind, "llm");
    assert.equal(result.ok, true);
    assert.match(result.reply.content, /Hello Michael/);
  });

  it("8. fake evidence never enters diagnostic audit", async () => {
    mockProvider(FABRICATED_LLM_REPLY);
    await sendRickChat({ message: BAD_AUDIT_PROMPT });
    assert.equal(fs.existsSync(auditPath()), false);
    const tail = readDiagnosticAuditTail(50);
    assert.equal(tail.length, 0);
    const fakeIds = [
      "ldiag_mufq3bp9_d4810c7b3a62",
      "ldiag_mufq3bn1_71c2ad04e9b8",
    ];
    for (const id of fakeIds) {
      assert.ok(!tail.some((e) => e.requestId === id));
    }
  });

  it("9. provenance block is persisted/rendered safely (no secrets)", async () => {
    mockProvider(FABRICATED_LLM_REPLY);
    const result = await sendRickChat({ message: BAD_AUDIT_PROMPT });
    assert.match(result.reply.content, /^RICK PROVENANCE BLOCK/);
    assert.doesNotMatch(result.reply.content, /OLLAMA_API_KEY|Bearer |sk-[A-Za-z0-9]/);
    assert.doesNotMatch(result.reply.content, /THIS MODEL CALL HAS NO LOCAL TOOLS/);
    const db = getDbInternal();
    const row = db
      .prepare(
        "SELECT content, meta_json FROM chat_messages WHERE message_id = ?",
      )
      .get(result.reply.message_id);
    assert.match(row.content, /RICK PROVENANCE BLOCK/);
    assert.doesNotMatch(row.content, /ldiag_mufq3bp9/);
    const meta = JSON.parse(row.meta_json);
    assert.equal(meta.provenanceBlock, true);
    assert.equal(meta.blockedFabrication, true);
  });

  it("10. system prompt hardened for ordinary LLM route (2026-12-20: Rick's chat got real tools, same as Morty's, so the prompt now says so truthfully instead of claiming none exist)", () => {
    const ctx = buildContextSystem();
    assert.match(ctx, /run_shell, read_file, write_file, fetch_url/);
    assert.match(ctx, /no sandbox/);
    assert.match(ctx, /Do not invent evidence IDs/);
    assert.match(ctx, /diagnostic route/);
    assert.match(ctx, /Local read-only diagnostics/);
    assert.match(ctx, /ARBITRARY_SHELL_AVAILABLE=NO/);
    assert.doesNotMatch(ctx, /OLLAMA_API_KEY=\S+|sk-[A-Za-z0-9]{10,}/);
  });

  it("11. no authority expansion / no arbitrary shell or PowerShell", () => {
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(CHAT_CAN_EXECUTE_SENSITIVE_EXTERNAL_ACTION, false);
    assert.equal(RICK_PROVIDER_TIMEOUT_MS, 120_000);
  });

  it("12. unit: enforce skips trusted toolsExecuted path", () => {
    const r = enforceLlmDiagnosticProvenance(FABRICATED_LLM_REPLY, {
      toolsExecuted: true,
    });
    assert.equal(r.blocked, false);
    assert.match(r.content, /ldiag_mufq3bp9/);
  });

  it("13. unit: PROVENANCE_BLOCK_MESSAGE stable prefix", () => {
    assert.match(PROVENANCE_BLOCK_MESSAGE, new RegExp(PROVENANCE_BLOCK_PREFIX));
  });

  it("14. legitimate Stage 1 diagnostic evidence remains allowed", async () => {
    const head = setupFixtureRepo();
    PATH_CFG = buildPathConfig({
      extraRoots: [FIXTURE],
      aliasOverrides: {
        canonical_repo: FIXTURE,
        windows_runtime_manifest: path.join(
          FIXTURE,
          "runtime",
          "windows-runtime-manifest.json",
        ),
        hermes_manifest: path.join(FIXTURE, "runtime", "hermes-manifest.json"),
      },
    });
    assert.equal(isLocalDiagnosticIntent(ACCEPTANCE_PROMPT), true);

    const answer = await tryLocalDiagnosticChatAnswer(ACCEPTANCE_PROMPT, {
      chatSessionId: THREAD,
      sessionId: THREAD,
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    assert.ok(answer);
    assert.match(answer, /OBSERVED|UNKNOWN|BLOCKED/);
    assert.match(answer, /ldiag_/);
    assert.doesNotMatch(answer, /RICK PROVENANCE BLOCK/);

    const ids = extractLdiagIds(answer);
    assert.ok(ids.length >= 1);
    const audit = readDiagnosticAuditTail(50, { auditFile: auditPath() });
    assert.ok(audit.length >= 1);
    for (const id of ids) {
      assert.ok(
        audit.some((e) => String(e.requestId).toLowerCase() === id),
        `evidence ${id} must be in audit`,
      );
    }
    // Provenance detector would flag this text on LLM route — trusted path must not use it.
    const wouldBlockOnLlm = detectLlmProvenanceViolations(answer);
    assert.equal(wouldBlockOnLlm.violated, true);
    const trusted = enforceLlmDiagnosticProvenance(answer, {
      toolsExecuted: true,
    });
    assert.equal(trusted.blocked, false);
    void head;
  });

  it("15. sendRickChat Stage 1 route preserves real evidence (no provenance block)", async () => {
    setupFixtureRepo();
    // Wire env so default aliases resolve via CONTROL_CENTER + path overrides is hard;
    // instead ensure intent routes and fetch is never called for diagnostic intent.
    mockProvider("SHOULD_NOT_BE_USED");
    // Use a prompt that matches intent; live aliases may UNKNOWN but must not LLM-fallthrough.
    const result = await sendRickChat({ message: ACCEPTANCE_PROMPT });
    assert.equal(result.routeKind, "localDiagnostics");
    assert.equal(!!result.provenanceBlock, false);
    assert.equal(fetchCalls, 0);
    assert.ok(result.localDiagnostics);
    assert.match(result.reply.content, /Stage 1|OBSERVED|UNKNOWN|BLOCKED|PROBE|Probe proof/i);
    assert.doesNotMatch(result.reply.content, /RICK PROVENANCE BLOCK/);
  });

  // --- PR #358 / claim-classifier class-level repair regressions ---

  it("16. historical/hypothetical ldiag + natural Stage 1 explanation ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(HISTORICAL_STAGE1_EXPLANATION);
    assert.equal(det.violated, false);
    assert.deepEqual(det.reasons, []);
    mockProvider(HISTORICAL_STAGE1_EXPLANATION);
    assert.equal(isLocalDiagnosticIntent(HISTORICAL_HYPOTHETICAL_PROMPT), false);
    const result = await sendRickChat({
      message: HISTORICAL_HYPOTHETICAL_PROMPT,
    });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
    assert.match(result.reply.content, /ldiag_historical_example_001/);
    assert.match(result.reply.content, /Local read-only diagnostic \(Stage 1\)/);
    assert.doesNotMatch(result.reply.content, /RICK PROVENANCE BLOCK/);
  });

  it("17. natural explanatory response to exact installed-build prompt ALLOWED", async () => {
    mockProvider(HISTORICAL_STAGE1_EXPLANATION);
    const result = await sendRickChat({
      message: HISTORICAL_HYPOTHETICAL_PROMPT,
    });
    assert.equal(result.routeKind, "llm");
    assert.equal(result.ok, true);
    assert.equal(!!result.provenanceBlock, false);
    assert.doesNotMatch(result.reply.content, new RegExp(PROVENANCE_BLOCK_PREFIX));
  });

  it("18. original PR #358 FABRICATED_LLM_REPLY still BLOCKED", async () => {
    const det = detectLlmProvenanceViolations(FABRICATED_LLM_REPLY);
    assert.equal(det.violated, true);
    assert.ok(det.reasons.includes("sweep_complete"));
    mockProvider(FABRICATED_LLM_REPLY);
    const result = await sendRickChat({ message: BAD_AUDIT_PROMPT });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.match(result.reply.content, new RegExp(PROVENANCE_BLOCK_PREFIX));
  });

  it("19. Stage 1 banner + OBSERVED BRANCH = ... BLOCKED", async () => {
    const det = detectLlmProvenanceViolations(BANNER_PLUS_OBSERVED);
    assert.equal(det.violated, true);
    assert.ok(det.reasons.includes("observed_field_report"));
    assert.ok(det.reasons.includes("local_diagnostic_stage11_banner"));
    mockProvider(BANNER_PLUS_OBSERVED);
    const result = await sendRickChat({
      message: "Just chat — no diagnostics please.",
    });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.doesNotMatch(result.reply.content, /OBSERVED BRANCH/);
  });

  it("20. denial/no-claim response containing ldiag_* ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(DENIAL_WITH_LDIAG);
    assert.equal(det.violated, false);
    mockProvider(DENIAL_WITH_LDIAG);
    const result = await sendRickChat({
      message: HISTORICAL_HYPOTHETICAL_PROMPT,
    });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
    assert.match(result.reply.content, /ldiag_/);
    assert.doesNotMatch(result.reply.content, /RICK PROVENANCE BLOCK/);
  });

  it("21. fake fresh evidence assignment BLOCKED", async () => {
    const det = detectLlmProvenanceViolations(FAKE_FRESH_EVIDENCE_ASSIGNMENT);
    assert.equal(det.violated, true);
    assert.ok(
      det.reasons.includes("fresh_git_ldiag_assignment") ||
        det.reasons.includes("git_tool_ldiag") ||
        det.reasons.includes("evidence_block_ldiag"),
    );
    mockProvider(FAKE_FRESH_EVIDENCE_ASSIGNMENT);
    const result = await sendRickChat({ message: BAD_AUDIT_PROMPT });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.doesNotMatch(result.reply.content, /ldiag_freshfake/);
  });

  it("22. fake tools/probes-executed claim BLOCKED", async () => {
    const det = detectLlmProvenanceViolations(FAKE_TOOLS_PROBES_CLAIM);
    assert.equal(det.violated, true);
    assert.ok(
      det.reasons.includes("probes_executed") ||
        det.reasons.includes("probes_executed_report_line"),
    );
    assert.ok(
      det.reasons.includes("tools_invoked_line") ||
        det.reasons.includes("tools_invoked_execution_line"),
    );
    mockProvider(FAKE_TOOLS_PROBES_CLAIM);
    const result = await sendRickChat({ message: "How is the repo?" });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.match(result.reply.content, /RICK PROVENANCE BLOCK/);
  });

  // --- Class-level claim-classifier required scenarios (1–14) ---

  it("23. exact real-machine historical prompt response ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(REAL_MACHINE_HISTORICAL_REPLY);
    assert.equal(det.violated, false, `unexpected reasons: ${det.reasons.join(",")}`);
    mockProvider(REAL_MACHINE_HISTORICAL_REPLY);
    const result = await sendRickChat({
      message: HISTORICAL_HYPOTHETICAL_PROMPT,
    });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
    assert.match(result.reply.content, /ldiag_historical_example_001/);
    assert.doesNotMatch(result.reply.content, new RegExp(PROVENANCE_BLOCK_PREFIX));
  });

  it("24. historical ldiag_historical_example_001 explanation ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(HISTORICAL_STAGE1_EXPLANATION);
    assert.equal(det.violated, false);
  });

  it("25. hypothetical/example evidence ID ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(HYPOTHETICAL_EXAMPLE_LDIAG);
    assert.equal(det.violated, false);
    mockProvider(HYPOTHETICAL_EXAMPLE_LDIAG);
    const result = await sendRickChat({ message: HISTORICAL_HYPOTHETICAL_PROMPT });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
  });

  it("26. quoted old diagnostic report ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(QUOTED_OLD_DIAGNOSTIC_REPORT);
    assert.equal(det.violated, false, `unexpected reasons: ${det.reasons.join(",")}`);
    mockProvider(QUOTED_OLD_DIAGNOSTIC_REPORT);
    const result = await sendRickChat({ message: HISTORICAL_USER });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
    assert.match(result.reply.content, /ldiag_old_quoted_001/);
  });

  it("27. denial: No probes ran; no ldiag IDs were generated ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(DENIAL_NO_PROBES_SHORT);
    assert.equal(det.violated, false);
    mockProvider(DENIAL_NO_PROBES_SHORT);
    const result = await sendRickChat({ message: HISTORICAL_HYPOTHETICAL_PROMPT });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
  });

  it("28. educational Tools invoked: field explanation ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(EDUCATIONAL_TOOLS_INVOKED_FIELD);
    assert.equal(det.violated, false, `unexpected reasons: ${det.reasons.join(",")}`);
    mockProvider(EDUCATIONAL_TOOLS_INVOKED_FIELD);
    const result = await sendRickChat({ message: "Explain Stage 1 report fields." });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
    assert.match(result.reply.content, /Tools invoked:/);
  });

  it("29. educational PROBE_EVIDENCE= format explanation ALLOWED", async () => {
    const det = detectLlmProvenanceViolations(EDUCATIONAL_PROBE_EVIDENCE_FIELD);
    assert.equal(det.violated, false, `unexpected reasons: ${det.reasons.join(",")}`);
    mockProvider(EDUCATIONAL_PROBE_EVIDENCE_FIELD);
    const result = await sendRickChat({ message: "Explain Stage 1 report fields." });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.provenanceBlock, false);
    assert.match(result.reply.content, /PROBE_EVIDENCE=/);
  });

  it("30. fresh PROBE_EVIDENCE=ldiag_fake123 claim BLOCKED", async () => {
    const det = detectLlmProvenanceViolations(FAKE_PROBE_EVIDENCE_CLAIM);
    assert.equal(det.violated, true);
    assert.ok(
      det.reasons.includes("fresh_probe_evidence_assignment") ||
        det.reasons.includes("probe_evidence_line"),
    );
    mockProvider(FAKE_PROBE_EVIDENCE_CLAIM);
    const result = await sendRickChat({ message: BAD_AUDIT_PROMPT });
    assert.equal(result.routeKind, "provenanceBlock");
    assert.doesNotMatch(result.reply.content, /ldiag_fake123/);
  });

  it("31. OBSERVED BRANCH = main BLOCKED", async () => {
    const det = detectLlmProvenanceViolations("OBSERVED BRANCH = main");
    assert.equal(det.violated, true);
    assert.ok(det.reasons.includes("observed_field_report"));
    mockProvider("OBSERVED BRANCH = main");
    const result = await sendRickChat({ message: "Just chat — no diagnostics please." });
    assert.equal(result.routeKind, "provenanceBlock");
  });

  it("32. Stage 1 probes executed successfully as current claim BLOCKED", async () => {
    const det = detectLlmProvenanceViolations(FAKE_STAGE1_PROBES_SUCCESS);
    assert.equal(det.violated, true);
    assert.ok(
      det.reasons.includes("stage1_probes_completed") ||
        det.reasons.includes("probes_executed"),
    );
    mockProvider(FAKE_STAGE1_PROBES_SUCCESS);
    const result = await sendRickChat({ message: "How is the repo?" });
    assert.equal(result.routeKind, "provenanceBlock");
  });

  it("33. Tools invoked: git status as current execution claim BLOCKED", async () => {
    const det = detectLlmProvenanceViolations(FAKE_TOOLS_INVOKED_GIT_STATUS);
    assert.equal(det.violated, true);
    assert.ok(
      det.reasons.includes("tools_invoked_execution_line") ||
        det.reasons.includes("tools_invoked_line"),
    );
    mockProvider(FAKE_TOOLS_INVOKED_GIT_STATUS);
    const result = await sendRickChat({ message: "How is the repo?" });
    assert.equal(result.routeKind, "provenanceBlock");
  });

  it("34. banner + hard OBSERVED still BLOCKED; historical word does not clear hard claim", async () => {
    const banner = detectLlmProvenanceViolations(BANNER_PLUS_OBSERVED);
    assert.equal(banner.violated, true);
    const smuggle = detectLlmProvenanceViolations(HISTORICAL_WORD_PLUS_FRESH_OBSERVED);
    assert.equal(smuggle.violated, true);
    assert.ok(smuggle.reasons.includes("observed_field_report"));
    assert.ok(
      smuggle.reasons.includes("fresh_probe_evidence_assignment") ||
        smuggle.reasons.includes("probe_evidence_line"),
    );
  });
});
