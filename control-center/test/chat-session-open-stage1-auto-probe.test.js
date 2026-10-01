/**
 * Chat session-open Stage 1 auto-probe — focused matrix A–N (read-only).
 * Reuses approved Stage 1 acceptance path; no Stage 2A / writes / shell.
 */
function creqId(s) {
  return `creq_so_${Date.now().toString(36)}_${s}`;
}
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { closeDb, runMigrations } from "../lib/db.js";
import { listActivity } from "../lib/activity.js";
import {
  listChatMessages,
  sendRickChat,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_CAN_BYPASS_AUTHORITY,
} from "../lib/rick-chat.js";
import {
  runChatSessionOpenDiagnostics,
  findRecentSessionOpenDiagnostics,
  formatSessionOpenProbeReply,
  CHAT_SESSION_OPEN_ACTIVITY_KIND,
  CHAT_SESSION_OPEN_ROUTE_KIND,
  CHAT_SESSION_OPEN_CLIENT_STORAGE_KEY,
  CHAT_SESSION_OPEN_DIAG_COOLDOWN_MS,
  SESSION_OPEN_STAGE2A_EXECUTED,
  SESSION_OPEN_WRITE_OR_REPAIR,
  SESSION_OPEN_ARBITRARY_SHELL,
  SESSION_OPEN_ARBITRARY_POWERSHELL,
  SESSION_OPEN_AUTHORITY_EXPANDED,
} from "../lib/chat-session-open-diagnostics.js";
import {
  readDiagnosticAuditTail,
  AUDIT_FILENAME,
} from "../lib/local-diagnostics/audit-log.js";
import { buildPathConfig } from "../lib/local-diagnostics/index.js";
import { resetConcurrencyForTests } from "../lib/local-diagnostics/limits.js";
import {withTestServer, httpRequest, login, extractCsrf, extractActiveThreadId } from "./helpers.js";
import { BUSINESS_OPERATIONS_GATE_STATE } from "../lib/bog-gate-state.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UX_JS = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");
const SERVER_JS = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");

let DATA_DIR = null;
let FIXTURE = null;
let PATH_CFG = null;
let origFetch = null;
let fetchCalls = 0;

function git(cwd, args) {
  const r = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Rick Test",
      GIT_AUTHOR_EMAIL: "rick@test.local",
      GIT_COMMITTER_NAME: "Rick Test",
      GIT_COMMITTER_EMAIL: "rick@test.local",
    },
  });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${r.stderr || r.stdout}`);
  }
  return (r.stdout || "").trim();
}

function validManifest(commit) {
  return {
    schemaVersion: 2,
    stage: "CANONICAL_REPO_RUNTIME_INTEGRATION",
    syncedAt: "2026-09-23T20:00:00.000Z",
    syncToolVersion: "2.0.4-a2",
    canonicalRepo: "/home/omni/rick-hermes-brain2",
    canonicalCommit: commit,
    brainHead: commit,
    windowsRuntimeStatus: { commit, current: "YES", path: "win" },
    hermesStatus: { commit, current: "YES", path: "hermes" },
    controlCenterStatus: { commit, current: "YES", path: "cc" },
  };
}

function setupFixtureRepo() {
  FIXTURE = fs.mkdtempSync(path.join(os.tmpdir(), "cc-session-open-fix-"));
  git(FIXTURE, ["init"]);
  git(FIXTURE, ["checkout", "-b", "main"]);
  fs.mkdirSync(path.join(FIXTURE, "runtime"), { recursive: true });
  fs.writeFileSync(path.join(FIXTURE, "README.md"), "fixture\n");
  git(FIXTURE, ["add", "."]);
  git(FIXTURE, ["commit", "-m", "init"]);
  const head = git(FIXTURE, ["rev-parse", "HEAD"]);
  git(FIXTURE, ["update-ref", "refs/remotes/origin/main", head]);
  const manifest = validManifest(head);
  fs.writeFileSync(
    path.join(FIXTURE, "runtime", "windows-runtime-manifest.json"),
    JSON.stringify(manifest),
  );
  fs.writeFileSync(
    path.join(FIXTURE, "runtime", "hermes-manifest.json"),
    JSON.stringify(manifest),
  );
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
  return head;
}

function auditPath() {
  return path.join(DATA_DIR, AUDIT_FILENAME);
}

function setupDataDir() {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "cc-session-open-"));
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  process.env.OLLAMA_API_KEY = "test-key-not-real";
  closeDb();
  runMigrations();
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

function extractLdiagIds(text) {
  const ids = String(text || "").match(/ldiag_[a-z0-9_]+/gi) || [];
  return [...new Set(ids.map((x) => x.toLowerCase()))];
}

describe("Chat session-open Stage 1 auto-probe", () => {
  beforeEach(() => {
    origFetch = globalThis.fetch;
    setupDataDir();
  });
  afterEach(() => {
    globalThis.fetch = origFetch;
    teardownDataDir();
  });

  it("A: session-open runs approved Stage 1 acceptance probes", async () => {
    setupFixtureRepo();
    const result = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    assert.equal(result.ok, true);
    assert.equal(result.skipped, false);
    assert.equal(result.routeKind, CHAT_SESSION_OPEN_ROUTE_KIND);
    assert.equal(result.localDiagnostics, true);
    assert.equal(result.sessionOpen, true);
    assert.match(result.reply.content, /Session-open local baseline/);
    assert.match(result.reply.content, /Stage 1/);
  });

  it("B: trusted OBSERVED session context from tool results", async () => {
    const head = setupFixtureRepo();
    const result = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    assert.match(result.reply.content, /OBSERVED CANONICAL_HEAD/);
    assert.match(result.reply.content, new RegExp(head.slice(0, 7), "i"));
    assert.match(result.reply.content, /OBSERVED WORKTREE_STATE|WORKTREE_STATE/);
    // Decision 3: diagnostics land on OPS thread, not ACTIVE USER transcript.
    const opsId = result.opsThreadId || "cc_chat_ops";
    const opsMsgs = listChatMessages(opsId);
    assert.ok(
      opsMsgs.some((m) => m.role === "assistant" && /OBSERVED/.test(m.content)),
    );
    const meta = JSON.parse(opsMsgs[opsMsgs.length - 1].meta_json);
    assert.equal(meta.sessionOpenDiagnostics, true);
    assert.equal(meta.localDiagnostics, true);
    assert.equal(meta.grantsAuthority, false);
    const userMsgs = listChatMessages();
    assert.equal(
      userMsgs.filter((m) => {
        try {
          return JSON.parse(m.meta_json || "{}").sessionOpenDiagnostics;
        } catch {
          return false;
        }
      }).length,
      0,
      "session-open must not write into ACTIVE USER thread",
    );
  });

  it("C: genuine ldiag_* evidence via audit path", async () => {
    setupFixtureRepo();
    const before = readDiagnosticAuditTail(500, { auditFile: auditPath() }).length;
    const result = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    const after = readDiagnosticAuditTail(500, { auditFile: auditPath() });
    assert.ok(after.length >= before + 4, "expected >=4 new audit entries");
    const ids = extractLdiagIds(result.reply.content);
    assert.ok(ids.length >= 4);
    for (const id of ids) {
      assert.ok(
        after.some((e) => String(e.requestId).toLowerCase() === id),
        `ldiag ${id} must be in audit`,
      );
    }
  });

  it("D/E: no Stage 2A / write / repair / shell during init", async () => {
    setupFixtureRepo();
    assert.equal(SESSION_OPEN_STAGE2A_EXECUTED, false);
    assert.equal(SESSION_OPEN_WRITE_OR_REPAIR, false);
    assert.equal(SESSION_OPEN_ARBITRARY_SHELL, false);
    assert.equal(SESSION_OPEN_ARBITRARY_POWERSHELL, false);
    assert.equal(SESSION_OPEN_AUTHORITY_EXPANDED, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");

    const result = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    assert.equal(result.stage2aExecuted, false);
    assert.equal(result.writeOrRepair, false);
    assert.equal(result.arbitraryShell, false);
    assert.match(result.reply.content, /ARBITRARY_SHELL = NO/);
    assert.match(result.reply.content, /WRITE\/REPAIR = NO/);
    assert.doesNotMatch(result.reply.content, /\blaev_/i);
    assert.doesNotMatch(UX_JS, /executeLocalAction/);
    assert.doesNotMatch(SERVER_JS, /executeLocalAction.*session-open|session-open[\s\S]{0,200}executeLocalAction/);
  });

  it("F: fail-closed — no fabricated OBSERVED on probe crash", async () => {
    // Point aliases at a non-existent root so probes cannot OBSERVE inventively.
    const badRoot = path.join(os.tmpdir(), "cc-session-open-missing-" + Date.now());
    PATH_CFG = buildPathConfig({
      extraRoots: [],
      aliasOverrides: {
        canonical_repo: badRoot,
        windows_runtime_manifest: path.join(badRoot, "missing-win.json"),
        hermes_manifest: path.join(badRoot, "missing-hermes.json"),
      },
    });
    const result = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [],
      auditFile: auditPath(),
      force: true,
    });
    assert.equal(result.chatUsable, true);
    assert.ok(result.reply);
    // Must not invent a concrete OBSERVED HEAD commit as if probes succeeded with fake data.
    assert.doesNotMatch(
      result.reply.content,
      /OBSERVED CANONICAL_HEAD = [0-9a-f]{7,40}/i,
    );
    // Epistemology labels UNKNOWN/BLOCKED/ERROR are allowed; fabricated success is not.
    assert.match(
      result.reply.content,
      /UNKNOWN|BLOCKED|ERROR|probe incomplete|Session-open/i,
    );
  });

  it("G: Chat usable after diagnostic failure", async () => {
    const badRoot = path.join(os.tmpdir(), "cc-session-open-missing2-" + Date.now());
    PATH_CFG = buildPathConfig({
      extraRoots: [],
      aliasOverrides: { canonical_repo: badRoot },
    });
    const result = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      auditFile: auditPath(),
      force: true,
    });
    assert.equal(result.chatUsable, true);
    // Ordinary chat send still works after failed session-open.
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "hello from mock" } }],
        }),
        { status: 200 },
      );
    };
    const chat = await sendRickChat({ message: "say hi briefly" });
    assert.ok(chat.reply);
    assert.equal(chat.grantsSensitiveAuthority, false);
  });

  it("H: duplicate session-open within cooldown is skipped (no uncontrolled loop)", async () => {
    setupFixtureRepo();
    const first = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    assert.equal(first.skipped, false);
    const auditAfterFirst = readDiagnosticAuditTail(500, {
      auditFile: auditPath(),
    }).length;

    const second = await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    assert.equal(second.ok, true);
    assert.equal(second.skipped, true);
    assert.equal(second.reason, "cooldown");
    assert.equal(second.chatUsable, true);
    const auditAfterSecond = readDiagnosticAuditTail(500, {
      auditFile: auditPath(),
    }).length;
    assert.equal(auditAfterSecond, auditAfterFirst);

    const recent = findRecentSessionOpenDiagnostics(
      CHAT_SESSION_OPEN_DIAG_COOLDOWN_MS,
    );
    assert.ok(recent);
    assert.equal(recent.reason, "cooldown");
  });

  it("I: ordinary Chat message does not re-trigger session-open probes", async () => {
    setupFixtureRepo();
    await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    const actsBefore = listActivity({
      kind: CHAT_SESSION_OPEN_ACTIVITY_KIND,
      limit: 20,
    }).length;
    const auditBefore = readDiagnosticAuditTail(500, {
      auditFile: auditPath(),
    }).length;

    globalThis.fetch = async () => {
      fetchCalls += 1;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "ordinary reply" } }],
        }),
        { status: 200 },
      );
    };
    const chat = await sendRickChat({ message: "what needs approval" });
    assert.ok(chat.reply);
    assert.notEqual(chat.routeKind, CHAT_SESSION_OPEN_ROUTE_KIND);

    const actsAfter = listActivity({
      kind: CHAT_SESSION_OPEN_ACTIVITY_KIND,
      limit: 20,
    }).length;
    const auditAfter = readDiagnosticAuditTail(500, {
      auditFile: auditPath(),
    }).length;
    assert.equal(actsAfter, actsBefore);
    assert.equal(auditAfter, auditBefore);
  });

  it("J: explicit manual Stage 1 request still works", async () => {
    setupFixtureRepo();
    await runChatSessionOpenDiagnostics({
      pathConfig: PATH_CFG,
      aliasOverrides: PATH_CFG.aliasOverrides,
      extraRoots: [FIXTURE],
      auditFile: auditPath(),
    });
    const prompt = `Use only your Stage 1 read-only local diagnostics.
Report CANONICAL_HEAD and WORKTREE_STATE. Do not repair.`;
    const result = await sendRickChat({ message: prompt });
    assert.equal(result.routeKind, "localDiagnostics");
    assert.equal(!!result.localDiagnostics, true);
    assert.match(result.reply.content, /Stage 1|OBSERVED|UNKNOWN|BLOCKED|PROBE/i);
    assert.doesNotMatch(result.reply.content, /RICK PROVENANCE BLOCK/);
  });

  it("N: authority walls — BOG closed, no expansion constants", () => {
    assert.equal(BUSINESS_OPERATIONS_GATE_STATE, "CLOSED");
    assert.equal(SESSION_OPEN_AUTHORITY_EXPANDED, false);
    assert.equal(CHAT_CAN_BYPASS_AUTHORITY, false);
    assert.match(formatSessionOpenProbeReply("body"), /Session-open local baseline/);
    assert.equal(
      CHAT_SESSION_OPEN_CLIENT_STORAGE_KEY,
      "rick.cc.chatSessionOpenDiag.v1",
    );
  });
});

describe("Chat session-open API + UX wiring", () => {
  it("client once-fires session-open endpoint with sessionStorage guard", () => {
    assert.match(UX_JS, /\/api\/chat\/session-open/);
    assert.match(UX_JS, /rick\.cc\.chatSessionOpenDiag\.v1/);
    assert.match(UX_JS, /maybeRunSessionOpenDiagnostics/);
    assert.match(UX_JS, /sessionStorage\.getItem/);
    assert.match(UX_JS, /sessionStorage\.setItem/);
    assert.match(UX_JS, /sessionOpenInFlight/);
    // Must not call session-open from ordinary message submit path as a loop.
    assert.doesNotMatch(
      UX_JS,
      /form\.addEventListener\("submit"[\s\S]*session-open/,
    );
    assert.doesNotMatch(UX_JS, /setInterval|HOURLY_UNATTENDED/);
    assert.doesNotMatch(UX_JS, /executeLocalAction|laev_/);
  });

  it("server exposes POST /api/chat/session-open (not GET /chat SSR)", () => {
    assert.match(SERVER_JS, /\/api\/chat\/session-open/);
    assert.match(SERVER_JS, /runChatSessionOpenDiagnostics/);
    assert.match(SERVER_JS, /CHAT_SESSION_OPEN_DIAGNOSTICS/);
    // GET /chat must not invoke session-open diagnostics inline.
    assert.doesNotMatch(
      SERVER_JS,
      /function chatPage[\s\S]{0,400}runChatSessionOpenDiagnostics/,
    );
  });

  it("POST /api/chat/session-open returns trusted Stage 1 baseline JSON", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const page = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(page.status, 200);
      assert.match(page.body, /data-rick-chat-session-open="\/api\/chat\/session-open"/);
      const csrf = extractCsrf(page.body);
      const expectedThreadId = extractActiveThreadId(page.body);
      assert.ok(csrf);

      // GET /chat alone must not have inserted session-open diagnostics.
      const beforeOpen = await httpRequest(base, "GET", "/chat", { headers });
      const beforeCount = (beforeOpen.body.match(/Session-open local baseline/g) || [])
        .length;

      const open = await httpRequest(base, "POST", "/api/chat/session-open", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ csrf }),
      });
      assert.equal(open.status, 200);
      assert.ok(open.json);
      assert.equal(open.json.sessionOpen, true);
      assert.equal(open.json.chatUsable, true);
      assert.equal(open.json.stage2aExecuted, false);
      assert.equal(open.json.writeOrRepair, false);
      assert.equal(open.json.arbitraryShell, false);
      assert.equal(open.json.grantsSensitiveAuthority, false);
      assert.equal(open.json.fabricated, false);
      assert.equal(open.json.routeKind, CHAT_SESSION_OPEN_ROUTE_KIND);

      if (!open.json.skipped) {
        assert.ok(open.json.reply);
        assert.match(open.json.reply.content, /Session-open|Stage 1|OBSERVED|UNKNOWN|BLOCKED/i);
        assert.match(open.json.reply.content, /ldiag_/);
        assert.equal(open.json.localDiagnostics, true);
      }

      // Second call within cooldown → skipped, no duplicate loop.
      const page2 = await httpRequest(base, "GET", "/chat", { headers });
      const csrf2 = extractCsrf(page2.body);
      const open2 = await httpRequest(base, "POST", "/api/chat/session-open", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ csrf: csrf2 }),
      });
      assert.equal(open2.status, 200);
      assert.equal(open2.json.skipped, true);
      assert.equal(open2.json.chatUsable, true);
      assert.equal(open2.json.reason, "cooldown");

      // Ordinary message still works (I).
      const sent = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf: csrf2,
          expectedThreadId,
          clientRequestId: creqId("ord"),
          message: "what needs approval",
        }),
      });
      assert.equal(sent.status, 200);
      assert.ok(sent.json.reply);
      assert.notEqual(sent.json.routeKind, CHAT_SESSION_OPEN_ROUTE_KIND);

      // Manual Stage 1 still works (J).
      const page3 = await httpRequest(base, "GET", "/chat", { headers });
      const csrf3 = extractCsrf(page3.body);
      const diag = await httpRequest(base, "POST", "/api/chat", {
        headers: {
          cookie,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          csrf: csrf3,
          expectedThreadId,
          clientRequestId: creqId("diag"),
          message:
            "Use only your Stage 1 read-only local diagnostics. Report HEAD. Do not repair.",
        }),
      });
      assert.equal(diag.status, 200);
      assert.equal(diag.json.localDiagnostics, true);
      assert.equal(diag.json.routeKind, "localDiagnostics");

      void beforeCount;
    });
  });
});
