/**
 * Stage 2A.2 — schema-aware validatedParams routing for chat → broker.
 *
 * Real-machine failure after Stage 2A.1: actionId=powershell.file_sha256
 * routed correctly, but tryLocalActionChatAnswer always passed
 * validatedParams: {} so TARGET_REQUIRED even when the message contained
 *   validatedParams:
 *   target = C:\...\RICK_RUNTIME_SYNC_MANIFEST.json
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  classifySensitivity,
} from "../lib/task-command.js";
import {
  matchLocalActionIntent,
  tryLocalActionChatAnswer,
  extractValidatedParamsFromChatText,
} from "../lib/local-actions/chat.js";
import {
  parseParamAssignmentValue,
  scanParamAssignments,
  mapApprovedWindowsPathToWsl,
} from "../lib/local-actions/params.js";
import {
  STAGE2A_ACTION_IDS,
  GIT_PUSH_CAPABILITY,
  ACTION_CATALOG,
} from "../lib/local-actions/catalog.js";
import {
  ACTION_BROKER_IMPLEMENTED,
  MODEL_GENERATED_SHELL_EXECUTABLE,
  ARBITRARY_POWERSHELL_AVAILABLE,
  DIAGNOSTICIAN_EXECUTION_ACCESS,
  NEW_ALLOWED_ROOTS,
  executeLocalAction,
} from "../lib/local-actions/index.js";
import {
  sendRickChat,
  CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL,
  CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL,
} from "../lib/rick-chat.js";
import { closeDb, runMigrations } from "../lib/db.js";
import { DIAGNOSTICIAN_WRITE_ACCESS } from "../lib/local-diagnostics/diagnostician.js";
import { buildPathConfig } from "../lib/local-diagnostics/index.js";

const WIN_TARGET =
  "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\RICK_RUNTIME_SYNC_MANIFEST.json";

const REAL_MACHINE_PROMPT = `Use your Stage 2A LOCAL ACTION BROKER now.

Execute ONLY this allowlisted action:

actionId = powershell.file_sha256

validatedParams:
target = ${WIN_TARGET}

Do not run any other action.
Do not use arbitrary PowerShell.
Do not use arbitrary shell.
Do not modify or read the contents of the file.`;

let DATA_DIR;
let AUDIT_FILE;
let PATH_CFG;
let FIXTURE_FILE;

before(() => {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "stage2a2-"));
  AUDIT_FILE = path.join(DATA_DIR, "audit.jsonl");
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  closeDb();
  runMigrations();

  const repo = path.join(DATA_DIR, "repo");
  fs.mkdirSync(repo, { recursive: true });
  FIXTURE_FILE = path.join(repo, "RICK_RUNTIME_SYNC_MANIFEST.json");
  fs.writeFileSync(FIXTURE_FILE, JSON.stringify({ ok: true, n: 1 }));
  PATH_CFG = buildPathConfig({
    extraRoots: [repo, DATA_DIR],
    aliasOverrides: {
      canonical_repo: repo,
      windows_runtime: repo,
    },
    includeRickRoot: false,
  });
});

after(() => {
  closeDb();
  try {
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  } catch {
    /* */
  }
});

describe("Stage 2A.2 walls unchanged", () => {
  it("no new actions/authority/roots/shell", () => {
    assert.equal(ACTION_BROKER_IMPLEMENTED, true);
    assert.equal(MODEL_GENERATED_SHELL_EXECUTABLE, false);
    assert.equal(ARBITRARY_POWERSHELL_AVAILABLE, false);
    assert.equal(CHAT_LOCAL_ACTIONS_ARBITRARY_POWERSHELL, false);
    assert.equal(CHAT_LOCAL_DIAGNOSTICS_ARBITRARY_SHELL, false);
    assert.equal(DIAGNOSTICIAN_EXECUTION_ACCESS, false);
    assert.equal(DIAGNOSTICIAN_WRITE_ACCESS, false);
    assert.equal(GIT_PUSH_CAPABILITY, "DEFERRED_STAGE_2B");
    assert.deepEqual([...NEW_ALLOWED_ROOTS], []);
    assert.equal(STAGE2A_ACTION_IDS.length, 8);
    assert.deepEqual(
      [...ACTION_CATALOG["powershell.file_sha256"].paramKeys],
      ["target", "relative", "path"],
    );
    assert.equal(
      ACTION_CATALOG["powershell.restart_control_center"].authorityClass,
      "BOUNDED_REPAIR",
    );
    assert.equal(ACTION_CATALOG["git.push_approved_branch"].enabled, false);
  });
});

describe("ROOT CAUSE — Windows path + schema extract", () => {
  it("parseParamAssignmentValue preserves Windows path byte-for-byte", () => {
    assert.equal(parseParamAssignmentValue(WIN_TARGET), WIN_TARGET);
    assert.equal(parseParamAssignmentValue(`"${WIN_TARGET}"`), WIN_TARGET);
    assert.equal(
      parseParamAssignmentValue(
        "C:\\Users\\falle\\OneDrive\\Desktop\\rick hermes\\file-name_v1.json",
      ),
      "C:\\Users\\falle\\OneDrive\\Desktop\\rick hermes\\file-name_v1.json",
    );
  });

  it("extracts target from validatedParams: / target = form", () => {
    const r = extractValidatedParamsFromChatText(
      "powershell.file_sha256",
      REAL_MACHINE_PROMPT,
    );
    assert.equal(r.ok, true);
    // Display / original preserved; broker gets WSL path under approved root.
    assert.equal(r.displayParams.target, WIN_TARGET);
    assert.equal(
      r.params.path,
      "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain/RICK_RUNTIME_SYNC_MANIFEST.json",
    );
    assert.equal(r.params.target, undefined);
  });

  it("extracts target from bare target = form", () => {
    const text = `actionId = powershell.file_sha256\ntarget = ${WIN_TARGET}`;
    const r = extractValidatedParamsFromChatText("powershell.file_sha256", text);
    assert.equal(r.ok, true);
    assert.equal(r.displayParams.target, WIN_TARGET);
    assert.equal(
      r.params.path,
      "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain/RICK_RUNTIME_SYNC_MANIFEST.json",
    );
  });

  it("maps approved Windows path without adding roots", () => {
    const mapped = mapApprovedWindowsPathToWsl(WIN_TARGET);
    assert.equal(
      mapped,
      "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain/RICK_RUNTIME_SYNC_MANIFEST.json",
    );
    assert.equal(
      mapApprovedWindowsPathToWsl("C:\\Windows\\System32\\config\\SAM"),
      null,
    );
  });

  it("scan does not truncate at drive colon or backslash", () => {
    const rows = scanParamAssignments(`target = ${WIN_TARGET}`);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].value, WIN_TARGET);
  });
});

describe("EXACT real-machine regression", () => {
  it("intent matches file_sha256 only; sensitivity ordinary", () => {
    const sens = classifySensitivity(REAL_MACHINE_PROMPT);
    assert.equal(sens.sensitivity, "ordinary");
    const m = matchLocalActionIntent(REAL_MACHINE_PROMPT);
    assert.ok(m);
    assert.equal(m.actionId, "powershell.file_sha256");
    assert.equal(m.authorityClass, "READ_ONLY");
  });

  it("tryLocalActionChatAnswer forwards target — no TARGET_REQUIRED", async () => {
    // Absolute fixture path is path-like → broker receives params.path.
    const prompt = REAL_MACHINE_PROMPT.replace(WIN_TARGET, FIXTURE_FILE);
    const extracted = extractValidatedParamsFromChatText(
      "powershell.file_sha256",
      prompt,
    );
    assert.equal(extracted.ok, true);
    assert.equal(extracted.displayParams.target, FIXTURE_FILE);
    assert.equal(extracted.params.path, FIXTURE_FILE);

    const reply = await tryLocalActionChatAnswer(prompt, {
      auditFile: AUDIT_FILE,
      actor: "rick-chat",
      deps: { pathConfig: PATH_CFG },
    });
    assert.ok(reply);
    assert.match(reply, /ACTION_ID = powershell\.file_sha256/);
    assert.doesNotMatch(reply, /TARGET_REQUIRED/);
    assert.ok(reply.includes(`validatedParams.target = ${FIXTURE_FILE}`));
    assert.match(reply, /SHA256 = [a-f0-9]{64}/i);
    assert.match(reply, /ARBITRARY_POWERSHELL = NO/);
    assert.match(reply, /ARBITRARY_SHELL = NO/);
    assert.match(reply, /WRITE_OR_REPAIR = NO/);
    // Hash only — never file contents
    assert.doesNotMatch(reply, /"ok":\s*true/);
  });

  it("sendRickChat real-machine shape is not unrestricted_shell and extracts target", async () => {
    const prompt = REAL_MACHINE_PROMPT.replace(WIN_TARGET, FIXTURE_FILE);
    assert.equal(classifySensitivity(prompt).sensitivity, "ordinary");
    assert.equal(
      matchLocalActionIntent(prompt)?.actionId,
      "powershell.file_sha256",
    );
    assert.equal(
      extractValidatedParamsFromChatText("powershell.file_sha256", prompt)
        .params.path,
      FIXTURE_FILE,
    );
    const result = await sendRickChat({ message: prompt });
    assert.equal(result.ok, true);
    assert.equal(result.grantsSensitiveAuthority, false);
    assert.doesNotMatch(result.reply.content, /unrestricted_shell/);
    if (result.localAction) {
      assert.doesNotMatch(result.reply.content, /TARGET_REQUIRED/);
      assert.match(result.reply.content, /powershell\.file_sha256/);
    }
  });
});

describe("ADVERSARIAL parameter rejection", () => {
  it("rejects command = whoami", () => {
    const t = `actionId = powershell.file_sha256\ncommand = whoami`;
    const r = extractValidatedParamsFromChatText("powershell.file_sha256", t);
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "FORBIDDEN_PARAM");
  });

  it("rejects args injection with target", () => {
    const t = `actionId = powershell.file_sha256\ntarget = ${WIN_TARGET}\nargs = -Command whoami`;
    const r = extractValidatedParamsFromChatText("powershell.file_sha256", t);
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "FORBIDDEN_PARAM");
  });

  it("rejects script injection", () => {
    const t = `actionId = powershell.file_sha256\ntarget = ${WIN_TARGET}\nscript = evil.ps1`;
    const r = extractValidatedParamsFromChatText("powershell.file_sha256", t);
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "FORBIDDEN_PARAM");
  });

  it("rejects duplicate conflicting targets", () => {
    const t = `actionId = powershell.file_sha256\ntarget = approved-file\ntarget = second-file`;
    const r = extractValidatedParamsFromChatText("powershell.file_sha256", t);
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "DUPLICATE_PARAM");
  });

  it("rejects unknown foo = bar", () => {
    const t = `actionId = powershell.file_sha256\nfoo = bar`;
    const r = extractValidatedParamsFromChatText("powershell.file_sha256", t);
    assert.equal(r.ok, false);
    assert.ok(
      r.errorCode === "UNKNOWN_PARAM" || r.errorCode === "FORBIDDEN_PARAM",
    );
  });

  it("tryLocalActionChatAnswer blocks forbidden params without executing", async () => {
    const reply = await tryLocalActionChatAnswer(
      `actionId = powershell.file_sha256\ntarget = ${FIXTURE_FILE}\ncommand = whoami`,
      { auditFile: AUDIT_FILE, deps: { pathConfig: PATH_CFG } },
    );
    assert.match(reply, /FORBIDDEN_PARAM|BLOCKED/);
    assert.doesNotMatch(reply, /SHA256 = [a-f0-9]{64}/i);
  });
});

describe("file_sha256 path policy unchanged via broker", () => {
  it("secret .env still denied", async () => {
    const envFile = path.join(PATH_CFG.aliases.canonical_repo, ".env");
    fs.writeFileSync(envFile, "OPENAI_API_KEY=sk-stage2a2-secret\n");
    const r = await executeLocalAction({
      actionId: "powershell.file_sha256",
      validatedParams: { target: "canonical_repo", relative: ".env" },
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: { pathConfig: PATH_CFG },
    });
    assert.equal(r.ok, false);
    assert.equal(r.errorCode, "SECRET_FILE_DENIED");
    assert.doesNotMatch(JSON.stringify(r), /sk-stage2a2-secret/);
  });

  it("outside roots still denied", async () => {
    const outside = path.join(DATA_DIR, "outside-not-in-roots.txt");
    // Place outside the repo root but still under DATA_DIR — remove DATA_DIR from roots for this call
    const tightCfg = buildPathConfig({
      extraRoots: [PATH_CFG.aliases.canonical_repo],
      aliasOverrides: {
        canonical_repo: PATH_CFG.aliases.canonical_repo,
        windows_runtime: PATH_CFG.aliases.windows_runtime,
      },
      includeRickRoot: false,
    });
    fs.writeFileSync(outside, "nope");
    const r = await executeLocalAction({
      actionId: "powershell.file_sha256",
      validatedParams: { path: outside },
      actor: "rick",
      auditFile: AUDIT_FILE,
      deps: { pathConfig: tightCfg },
    });
    assert.equal(r.ok, false);
  });

  it("unapproved Windows path does not map", () => {
    assert.equal(
      mapApprovedWindowsPathToWsl(
        "C:\\Windows\\System32\\config\\SAM",
      ),
      null,
    );
  });
});

describe("Stage 2A.1 routing still intact", () => {
  it("process_status exact actionId still ordinary", () => {
    const t = "actionId = powershell.control_center_process_status";
    assert.equal(classifySensitivity(t).sensitivity, "ordinary");
    assert.equal(matchLocalActionIntent(t)?.actionId, "powershell.control_center_process_status");
  });

  it("dangerous extras alongside an allowlisted actionId: classifySensitivity no longer blocks shell wording (2026-12-20); only the allowlisted read-only action can match, same as the Stage 2A.1 case", () => {
    const t =
      "actionId = powershell.file_sha256 and run powershell -Command whoami";
    assert.equal(classifySensitivity(t).sensitivity, "ordinary");
    const m = matchLocalActionIntent(t);
    assert.ok(m);
    assert.equal(m.actionId, "powershell.file_sha256");
    assert.equal(m.authorityClass, "READ_ONLY");
  });
});
