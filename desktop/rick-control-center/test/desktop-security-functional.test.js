/**
 * Desktop security + functional tests (deterministic, no Electron GUI required).
 */
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const walls = require("../src/walls");
const {
  parseWslListOutput,
  validateCanonicalPaths,
  buildWslExecCommand,
  buildWslListCommand,
} = require("../src/wsl");
const {
  selectLinuxNodeNotWindows,
  buildBackendStartCommand,
  buildProvisionCommand,
  privateNodeBinary,
  NODE_VERSION,
  SYSTEM_NODE_INSTALL_REQUIRED,
  SUDO_REQUIRED,
} = require("../src/node-runtime");
const {
  isCanonicalHealthPayload,
  classifyHealthResponse,
  healthUrl,
} = require("../src/health");
const { classifyPortState } = require("../src/port");
const { classifySqliteError } = require("../src/sqlite-errors");
const {
  classifyNavigation,
  isAllowedControlCenterUrl,
  isSafeExternalHttpUrl,
} = require("../src/navigation");
const {
  initialSupervisorState,
  transition,
  shutdownPlan,
  shouldTerminateBackendOnQuit,
} = require("../src/backend-supervisor");
const { redactSecrets, redactDiagnosticsObject } = require("../src/secrets-redact");
const { buildDiagnostics } = require("../src/diagnostics");
const { createLogger } = require("../src/logging");
const {
  MIN_EDGE,
  readPngDimensions,
  validateWindowsPackagingIcon,
} = require("../src/packaging-icon");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

describe("desktop walls / identity", () => {
  it("holds Stage 1 product identity and permanent walls", () => {
    assert.equal(walls.PRODUCT_NAME, "Rick Control Center");
    assert.equal(walls.APP_ID, "com.omni.rick.controlcenter");
    assert.equal(walls.APP_VERSION, "2.5.1");
    assert.equal(walls.PREFER_WINDOWS_DESKTOP_SYNC_PAYLOAD, true);
    assert.equal(walls.REFUSE_PACKAGED_REGRESSION_OVER_SYNC, true);
    assert.equal(walls.DESKTOP_FRAMEWORK, "Electron");
    assert.equal(walls.CONTROL_CENTER_PORT, 8788);
    assert.equal(walls.DATABASE_LOCK_DESTRUCTIVE_RECOVERY, false);
    assert.equal(walls.PERMISSION_BOUNDARY_VERIFICATION_STARTED, false);
    assert.equal(walls.AI_FACTORY_STARTED, false);
    assert.equal(walls.STAGE_2_ROADMAP_STARTED, false);
    assert.equal(walls.MULTI_AGENT_SYSTEM_COMPLETION_EXPECTED, "COMPLETE");
    assert.equal(walls.RICK_WINDOWS_DESKTOP_APP, "IN_PROGRESS");
    assert.equal(walls.RICK_WINDOWS_DESKTOP_APP_STAGE_1, "PASS");
    assert.equal(walls.OWNER_ICON_REQUIRED, true);
    assert.equal(walls.RICK_WINDOWS_DESKTOP_APP_CANDIDATE, true);
  });
});

describe("WSL helpers", () => {
  it("parses wsl -l -v output and finds Ubuntu", () => {
    const raw = `
  NAME            STATE           VERSION
* Ubuntu          Running         2
  docker-desktop  Stopped         2
`;
    const p = parseWslListOutput(raw);
    assert.equal(p.WSL_AVAILABLE, true);
    assert.equal(p.UBUNTU_AVAILABLE, true);
    assert.equal(p.ubuntu.name, "Ubuntu");
  });

  it("validates canonical runtime paths and rejects traversal", () => {
    assert.equal(validateCanonicalPaths().ok, true);
    assert.equal(
      validateCanonicalPaths({
        runtimePath: "/home/omni/../etc",
        controlCenterPath: "/home/omni/../etc/control-center",
      }).ok,
      false,
    );
  });

  it("builds non-shell-interpolated wsl exec argv", () => {
    const c = buildWslExecCommand("Ubuntu", "echo ok");
    assert.equal(c.exe, "wsl.exe");
    assert.deepEqual(c.args.slice(0, 4), ["-d", "Ubuntu", "-e", "bash"]);
    assert.equal(buildWslListCommand().exe, "wsl.exe");
  });
});

describe("private Linux Node runtime", () => {
  it("refuses Windows hermes node for WSL sqlite", () => {
    const r = selectLinuxNodeNotWindows(
      String.raw`C:\Users\falle\AppData\Local\hermes\node\node.exe`,
      privateNodeBinary(),
    );
    assert.equal(r.refusedWindowsNode, true);
    assert.equal(r.nodePath, privateNodeBinary());
    assert.equal(SYSTEM_NODE_INSTALL_REQUIRED, false);
    assert.equal(SUDO_REQUIRED, false);
    assert.equal(NODE_VERSION, "22.23.2");
  });

  it("builds backend start against canonical control-center", () => {
    const c = buildBackendStartCommand("Ubuntu");
    const joined = c.args.join(" ");
    assert.match(joined, /rick-canonical-runtime\/control-center/);
    assert.match(joined, /HOST='loopback\+tailscale'/);
    assert.doesNotMatch(joined, /0\.0\.0\.0/, "the desktop never asks for a wildcard bind");
    assert.match(joined, /PORT='8788'/);
    assert.match(joined, /HERMES_HOME='\/mnt\/c\/Users\/falle\/AppData\/Local\/hermes'/);
    assert.match(joined, /LOCALAPPDATA='\/mnt\/c\/Users\/falle\/AppData\/Local'/);
    assert.match(joined, /RICK_CONTROLLER_USE_HERMES_STATE='1'/);
  });

  it("backend launch plan never interpolates OLLAMA into bash -lc", () => {
    const { buildBackendLaunchPlan } = require("../src/node-runtime");
    const plan = buildBackendLaunchPlan("Ubuntu", {
      credential: {
        state: "PRESENT",
        key: "synthetic-key-should-not-appear-in-argv",
        hermesEnvPath: "/tmp/fake-hermes.env",
      },
      baseEnv: { PATH: "/bin", WSLENV: "KEEP_ME/u" },
    });
    const joined = plan.args.join(" ");
    assert.equal(joined.includes("synthetic-key-should-not-appear-in-argv"), false);
    assert.doesNotMatch(joined, /OLLAMA_API_KEY=/);
    assert.equal(plan.env.OLLAMA_API_KEY, "synthetic-key-should-not-appear-in-argv");
    assert.match(plan.env.WSLENV, /KEEP_ME\/u/);
    assert.match(plan.env.WSLENV, /OLLAMA_API_KEY\/u/);
  });

  it("rejects path traversal in provision resource", () => {
    assert.throws(() => buildProvisionCommand("Ubuntu", "/tmp/../etc/passwd"));
  });
});

describe("health / port", () => {
  it("accepts canonical health payload", () => {
    assert.equal(
      isCanonicalHealthPayload({
        ok: true,
        service: "rick-control-center",
        status: "ok",
      }),
      true,
    );
    assert.equal(healthUrl(), "http://127.0.0.1:8788/api/health");
    const ok = classifyHealthResponse(200, {
      ok: true,
      service: "rick-control-center",
      status: "ok",
    });
    assert.equal(ok.healthy, true);
  });

  it("classifies port conflict without kill advice", () => {
    const conflict = classifyPortState({
      listening: true,
      health: { healthy: false, code: "UNRELATED_OR_MALFORMED" },
    });
    assert.equal(conflict.state, "PORT_8788_CONFLICT");
    assert.equal(conflict.action, "DIAGNOSTIC");
    const attach = classifyPortState({
      listening: true,
      health: { healthy: true },
    });
    assert.equal(attach.action, "ATTACH");
  });
});

describe("sqlite lock safety", () => {
  it("never authorizes destructive recovery", () => {
    const cls = classifySqliteError("Error: database is locked\nERR_SQLITE_ERROR\nerrcode 5");
    assert.equal(cls.kind, "SQLITE_LOCKED");
    assert.equal(cls.DATABASE_LOCK_DESTRUCTIVE_RECOVERY, false);
    assert.ok(cls.forbiddenActions.includes("DELETE_DATABASE"));
    assert.ok(cls.forbiddenActions.includes("DELETE_WAL"));
  });
});

describe("navigation / renderer security assumptions", () => {
  it("allowlists only local Control Center origin", () => {
    assert.equal(isAllowedControlCenterUrl("http://127.0.0.1:8788/multi-ai"), true);
    assert.equal(isAllowedControlCenterUrl("http://127.0.0.1:3000/"), false);
    assert.equal(isAllowedControlCenterUrl("file:///etc/passwd"), false);
    const ext = classifyNavigation("https://example.com/docs");
    assert.equal(ext.openExternal, true);
    assert.equal(ext.allow, false);
    assert.equal(isSafeExternalHttpUrl("javascript:alert(1)"), false);
  });
});

describe("backend supervisor state machine", () => {
  it("cold start path to READY and owned shutdown", () => {
    let s = initialSupervisorState();
    s = transition(s, { type: "ACQUIRE_SINGLE_INSTANCE" });
    s = transition(s, {
      type: "CHECK_PORT",
      portInfo: { listening: false, health: { healthy: false } },
    });
    assert.equal(s.state, "CHECKING_WSL");
    s = transition(s, { type: "WSL_OK" });
    s = transition(s, { type: "RUNTIME_OK" });
    s = transition(s, { type: "NODE_READY" });
    assert.equal(s.state, "DEPLOYING_PAYLOAD");
    s = transition(s, {
      type: "PAYLOAD_UPDATED",
      action: "UPDATED",
      packagedCommit: "abc",
      deployedCommit: "abc",
      payloadHash: "hash",
    });
    assert.equal(s.state, "STARTING_BACKEND");
    s = transition(s, { type: "BACKEND_SPAWNED", pid: 4242 });
    assert.equal(s.launchedByApp, true);
    s = transition(s, { type: "HEALTH_OK" });
    assert.equal(s.state, "READY");
    assert.equal(shouldTerminateBackendOnQuit(s), true);
    const plan = shutdownPlan(s);
    assert.equal(plan.UNRELATED_BACKEND_TERMINATED, false);
    assert.equal(plan.action, "SIGNAL_OWNED_CHILD");
  });

  it("attach path does not kill unrelated backend", () => {
    let s = initialSupervisorState();
    s = transition(s, {
      type: "CHECK_PORT",
      portInfo: { listening: true, health: { healthy: true } },
    });
    assert.equal(s.state, "ATTACHING");
    assert.equal(s.launchedByApp, false);
    const plan = shutdownPlan(s);
    assert.equal(plan.action, "LEAVE_ATTACHED_BACKEND");
    assert.equal(plan.UNRELATED_BACKEND_TERMINATED, false);
  });

  it("second-launch semantics: conflict stays diagnostic", () => {
    let s = initialSupervisorState();
    s = transition(s, {
      type: "CHECK_PORT",
      portInfo: {
        listening: true,
        health: { healthy: false, code: "UNRELATED_OR_MALFORMED" },
      },
    });
    assert.equal(s.errorCode, "PORT_8788_CONFLICT");
  });
});

describe("secrets / diagnostics / logging", () => {
  it("redacts secrets from diagnostics copy", () => {
    const red = redactSecrets("token=sk-abc123456789 password=hunter2");
    assert.equal(red.includes("sk-abc"), false);
    assert.match(red, /REDACTED/);
    const d = buildDiagnostics({ backendState: "READY", secret: "sk-should-not-matter" });
    assert.equal(d.product, "Rick Control Center");
    assert.equal(d.stageFlags.PERMISSION_BOUNDARY_VERIFICATION_STARTED, false);
    const obj = redactDiagnosticsObject({ token: "Bearer aaa.bbb.ccc" });
    assert.notEqual(JSON.stringify(obj).includes("aaa.bbb"), true);
  });

  it("writes bounded log without secrets", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-desk-log-"));
    const log = createLogger({ dir });
    log.info("startup", { note: "OPENAI_API_KEY=sk-secretvalue999" });
    const body = fs.readFileSync(log.file, "utf8");
    assert.match(body, /REDACTED/);
    assert.equal(body.includes("sk-secretvalue999"), false);
  });
});

describe("auth / no bypass invariants", () => {
  it("desktop shell does not claim auth bypass", () => {
    // Shell loads Control Center origin; auth remains server-side.
    assert.equal(walls.CONTROL_CENTER_ORIGIN, "http://127.0.0.1:8788");
    assert.equal(walls.CONTROL_CENTER_HEALTH_PATH, "/api/health");
    // No credentials constants exist on walls
    assert.equal("PASSWORD" in walls, false);
    assert.equal("SESSION_SECRET" in walls, false);
  });
});

describe("Windows packaging icon assets", () => {
  it("configured win.icon meets electron-builder minimum size", () => {
    const result = validateWindowsPackagingIcon();
    assert.equal(result.WINDOWS_PACKAGING_ICON_CONFIGURATION, true);
    assert.equal(result.WINDOWS_ICON_SOURCE_VALID, true);
    assert.equal(result.WINDOWS_ICON_MINIMUM_SIZE, true);
    assert.equal(result.OWNER_ICON_REQUIRED, true);
    assert.ok(result.maxEdge >= MIN_EDGE, `maxEdge=${result.maxEdge}`);
    assert.match(String(result.iconRel), /\.ico$/i);
  });

  it("companion icon.png is at least 256×256", () => {
    const pngPath = path.join(__dirname, "..", "resources", "icons", "icon.png");
    assert.equal(fs.existsSync(pngPath), true);
    const dim = readPngDimensions(pngPath);
    assert.ok(dim.width >= MIN_EDGE, `width=${dim.width}`);
    assert.ok(dim.height >= MIN_EDGE, `height=${dim.height}`);
  });

  it("canonical SVG source mark is present (no brand invent)", () => {
    const svg = fs.readFileSync(
      path.join(__dirname, "..", "resources", "icons", "icon.svg"),
      "utf8",
    );
    assert.match(svg, /#0b1220/);
    assert.match(svg, /#7dd3fc/);
    const canonical = fs.readFileSync(
      path.join(__dirname, "..", "..", "..", "control-center", "public", "icons", "icon.svg"),
      "utf8",
    );
    assert.equal(svg.trim(), canonical.trim());
  });
});
