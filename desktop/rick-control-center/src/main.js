/**
 * Electron main process — secure shell around canonical Control Center.
 * Authorization: APPROVE_RICK_WINDOWS_DESKTOP_APP
 */
"use strict";

const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");

const walls = require("./walls");
const { createLogger } = require("./logging");
const { parseWslListOutput, validateCanonicalPaths, buildWslListCommand, buildWslExecCommand } = require("./wsl");
const {
  buildProvisionCommand,
  buildBackendLaunchPlan,
  privateNodeBinary,
  packagedNodeResourceRel,
  NODE_TARBALL,
} = require("./node-runtime");
const { fetchHealth, waitForHealth, healthUrl } = require("./health");
const { classifyPortState } = require("./port");
const { classifySqliteError } = require("./sqlite-errors");
const { classifyNavigation } = require("./navigation");
const {
  loadControlCenterAfterShellCacheClear,
} = require("./electron-shell-cache");
const {
  initialSupervisorState,
  transition,
  shutdownPlan,
} = require("./backend-supervisor");
const { buildDiagnostics } = require("./diagnostics");
const {
  planRuntimeUpdate,
  planActiveBackendUpdateSafety,
  buildWslDeployScript,
  buildWslStopRickBackendScript,
  resolveControlCenterPayloadSource,
  DEPLOYED_MANIFEST_NAME,
  MANIFEST_NAME,
  describePayloadFailure,
  buildGitManagedRuntimeProbe,
  decideGitManagedRuntime,
} = require("./runtime-payload");
const fs = require("node:fs");
const {
  checkForApprovedUpdate,
  UPDATE_STATUS,
  PRODUCTION_SIGNING,
} = require("./safe-updater");

let app;
let BrowserWindow;
let shell;
let dialog;

try {
  ({ app, BrowserWindow, shell, dialog } = require("electron"));
} catch {
  // Unit tests import helpers without Electron installed in some environments.
}

const logger = createLogger();
let mainWindow = null;
let splashWindow = null;
let supervisor = initialSupervisorState();
let backendChild = null;
let lastPayloadDiagnostics = {};
const gotTheLock = app ? app.requestSingleInstanceLock() : true;

function splashHtmlPath() {
  return path.join(__dirname, "..", "ui", "splash.html");
}

function sendSplash(payload) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.send("rick-desktop:status", payload);
  }
}

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 520,
    height: 360,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: walls.PRODUCT_NAME,
    show: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  splashWindow.loadFile(splashHtmlPath());
}

/**
 * Register ready-to-show BEFORE any loadURL so the event cannot be missed.
 * Reveal only after a successful load — a mid-load ready-to-show on a failing
 * navigation must not show a broken main window.
 * @param {{ once: Function, show: Function }} mainWin
 * @param {{ isDestroyed?: Function, close?: Function } | null} splashWin
 */
function attachMainWindowReadyToShow(mainWin, splashWin) {
  let loadSucceeded = false;
  let pendingReveal = false;
  let revealed = false;

  function reveal() {
    if (revealed) return;
    revealed = true;
    mainWin.show();
    if (splashWin && !splashWin.isDestroyed()) splashWin.close();
  }

  mainWin.once("ready-to-show", () => {
    if (loadSucceeded) reveal();
    else pendingReveal = true;
  });

  return {
    markLoadSucceeded() {
      loadSucceeded = true;
      if (pendingReveal) reveal();
    },
    cancel() {
      // Leave loadSucceeded false so a late ready-to-show never reveals.
      pendingReveal = false;
    },
  };
}

/**
 * Attach ready-to-show first, then clear shell cache + navigate.
 * Preserves clear-before-navigation from PR #337; never shows on load failure.
 */
async function loadAndRevealMainWindow(
  mainWin,
  splashWin,
  loadFn = loadControlCenterAfterShellCacheClear,
) {
  const ready = attachMainWindowReadyToShow(mainWin, splashWin);
  try {
    const result = await loadFn(mainWin);
    ready.markLoadSucceeded();
    return result;
  } catch (err) {
    ready.cancel();
    throw err;
  }
}

async function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: walls.PRODUCT_NAME,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const cls = classifyNavigation(url);
    if (cls.openExternal && shell) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    const cls = classifyNavigation(url);
    if (!cls.allow) {
      event.preventDefault();
      if (cls.openExternal && shell) shell.openExternal(url);
    }
  });

  // Drop Electron-profile stale SW / CacheStorage / HTTP CSS cache for the
  // local Control Center origin BEFORE first navigation. Does not touch Rick
  // SQLite, .env, secrets, or browser/PWA source files.
  // ready-to-show MUST be registered before loadURL begins (missed-event race).
  await loadAndRevealMainWindow(mainWindow, splashWindow);
}

function runCmd(exe, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(exe, args, {
      windowsHide: true,
      shell: false,
      ...opts,
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (d) => (stdout += d.toString()));
    child.stderr?.on("data", (d) => (stderr += d.toString()));
    child.on("error", (err) => resolve({ code: 1, stdout, stderr: String(err), error: err }));
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

function probePortListening() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: walls.CONTROL_CENTER_HOST, port: walls.CONTROL_CENTER_PORT, path: "/", timeout: 800 },
      (res) => {
        res.resume();
        resolve(true);
      },
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureWsl() {
  sendSplash({ phase: "Checking WSL…" });
  const list = buildWslListCommand();
  const res = await runCmd(list.exe, list.args);
  const parsed = parseWslListOutput(res.stdout || res.stderr || "");
  if (!parsed.WSL_AVAILABLE) {
    return { ok: false, code: "WSL_UNAVAILABLE", parsed };
  }
  if (!parsed.UBUNTU_AVAILABLE) {
    return { ok: false, code: "UBUNTU_UNAVAILABLE", parsed };
  }
  return { ok: true, distro: parsed.ubuntu.name, parsed };
}

async function ensureRuntime(distro) {
  sendSplash({ phase: "Checking Rick runtime…" });
  const paths = validateCanonicalPaths();
  if (!paths.ok) return { ok: false, code: "RUNTIME_PATH_INVALID", paths };
  // Ensure approved canonical root exists (not a second install path).
  const mkdir = buildWslExecCommand(
    distro,
    `mkdir -p '${walls.CANONICAL_WSL_RUNTIME}' && test -d '${walls.CANONICAL_WSL_RUNTIME}' && echo RICK_RUNTIME_ROOT_OK || echo RICK_RUNTIME_ROOT_FAIL`,
  );
  const res = await runCmd(mkdir.exe, mkdir.args);
  const out = `${res.stdout || ""}${res.stderr || ""}`;
  if (!/RICK_RUNTIME_ROOT_OK/.test(out)) {
    return { ok: false, code: "RICK_RUNTIME_NOT_FOUND", out };
  }
  return { ok: true };
}

function windowsPathToWsl(winPath) {
  // C:\foo\bar -> /mnt/c/foo/bar
  const m = String(winPath).replace(/\//g, "\\").match(/^([A-Za-z]):\\(.*)$/);
  if (!m) return winPath.replace(/\\/g, "/");
  return `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}`;
}

async function readDeployedManifestViaWsl(distro) {
  const probe = buildWslExecCommand(
    distro,
    `if [ -f '${walls.CANONICAL_CONTROL_CENTER}/${DEPLOYED_MANIFEST_NAME}' ]; then cat '${walls.CANONICAL_CONTROL_CENTER}/${DEPLOYED_MANIFEST_NAME}'; else echo DEPLOYED_MANIFEST_MISSING; fi`,
  );
  const res = await runCmd(probe.exe, probe.args);
  const out = `${res.stdout || ""}`.trim();
  if (!out || /DEPLOYED_MANIFEST_MISSING/.test(out)) return null;
  try {
    return JSON.parse(out);
  } catch {
    return null;
  }
}

async function ensureControlCenterPayload(distro, portInfo) {
  // Git-managed runtime: Rick lands on main and /home/omni/rick-canonical-runtime is a git checkout.
  // Never copy a snapshot over it — just connect (or start the backend from the checkout).
  const gitProbe = buildWslExecCommand(distro, buildGitManagedRuntimeProbe(walls.CANONICAL_WSL_RUNTIME));
  const gitRes = await runCmd(gitProbe.exe, gitProbe.args);
  const gitDecision = decideGitManagedRuntime(`${gitRes.stdout || ""}${gitRes.stderr || ""}`);
  if (gitDecision.gitManaged) {
    sendSplash({ phase: "Connecting to Rick…" });
    const deployedManifest = await readDeployedManifestViaWsl(distro);
    const safety = planActiveBackendUpdateSafety({
      updateNeeded: false,
      listening: Boolean(portInfo?.listening),
      health: portInfo?.health || null,
      launchedByApp: Boolean(supervisor.launchedByApp),
    });
    const plan = { action: "NOOP", reason: "GIT_MANAGED_RUNTIME", updateNeeded: false, packagedHash: null, deployedHash: deployedManifest?.CONTROL_CENTER_PAYLOAD_HASH || null };
    lastPayloadDiagnostics = {
      payloadSource: "git_managed_runtime",
      packagedControlCenterCommit: null,
      deployedControlCenterCommit: deployedManifest?.CONTROL_CENTER_SOURCE_COMMIT || null,
      controlCenterPayloadHash: null,
      runtimeUpdateStatus: plan.action,
      runtimeUpdateAction: safety.action,
    };
    return {
      ok: true,
      action: safety.action === "ATTACH" ? "NOOP_ATTACH" : "NOOP",
      packagedManifest: null,
      deployedManifest,
      plan,
      safety,
      source: "git_managed_runtime",
    };
  }
  sendSplash({ phase: "Updating Control Center…" });
  const deployedManifest = await readDeployedManifestViaWsl(distro);
  const resolved = resolveControlCenterPayloadSource({
    deployedManifest,
    appVersion: walls.APP_VERSION,
  });
  if (!resolved.ok) {
    return {
      ok: false,
      code: resolved.code || "NO_VALID_PAYLOAD_SOURCE",
      userMessage: resolved.userMessage || "Control Center payload missing.",
      modern: resolved.modern || resolved.desktopModern,
    };
  }

  const sourceManifest = resolved.manifest;
  const payloadRoot = resolved.payloadRoot;

  // Desktop sync trees do not ship CONTROL_CENTER_PAYLOAD_MANIFEST.json.
  // Write a transient manifest beside the source when deploying from Desktop.
  let deployRoot = payloadRoot;
  let cleanupTemp = null;
  if (
    resolved.source === "windows_desktop_sync" &&
    payloadRoot &&
    !fs.existsSync(path.join(payloadRoot, MANIFEST_NAME))
  ) {
    const tmp = path.join(
      process.env.TEMP || process.env.TMP || osTmpFallback(),
      `rick-cc-payload-${sourceManifest.CONTROL_CENTER_SOURCE_COMMIT.slice(0, 12)}`,
    );
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    for (const name of ["server.js", "package.json", "lib", "public", "migrations"]) {
      const from = path.join(payloadRoot, name);
      if (!fs.existsSync(from)) continue;
      const to = path.join(tmp, name);
      const st = fs.statSync(from);
      if (st.isDirectory()) fs.cpSync(from, to, { recursive: true });
      else fs.copyFileSync(from, to);
    }
    fs.writeFileSync(
      path.join(tmp, MANIFEST_NAME),
      JSON.stringify(sourceManifest, null, 2) + "\n",
    );
    deployRoot = tmp;
    cleanupTemp = tmp;
  }

  const plan = planRuntimeUpdate({
    packagedManifest: sourceManifest,
    deployedManifest,
    preferKeepDeployed: Boolean(resolved.preferKeepDeployed),
    reason: resolved.reason,
  });
  const safety = planActiveBackendUpdateSafety({
    updateNeeded: plan.updateNeeded,
    listening: Boolean(portInfo?.listening),
    health: portInfo?.health || null,
    launchedByApp: Boolean(supervisor.launchedByApp),
  });

  lastPayloadDiagnostics = {
    payloadSource: resolved.source,
    packagedControlCenterCommit:
      resolved.packagedManifest?.CONTROL_CENTER_SOURCE_COMMIT ||
      sourceManifest.CONTROL_CENTER_SOURCE_COMMIT,
    deployedControlCenterCommit:
      deployedManifest?.CONTROL_CENTER_SOURCE_COMMIT || null,
    controlCenterPayloadHash: sourceManifest.CONTROL_CENTER_PAYLOAD_HASH,
    runtimeUpdateStatus: plan.action,
    runtimeUpdateAction: safety.action,
  };

  try {
    if (safety.action === "BLOCK_UPDATE") {
      return {
        ok: false,
        code: "ACTIVE_UNKNOWN_BACKEND",
        userMessage: safety.userMessage,
        plan,
        safety,
      };
    }

    if (plan.action === "NOOP" && safety.action === "ATTACH") {
      return {
        ok: true,
        action: "NOOP_ATTACH",
        packagedManifest: sourceManifest,
        deployedManifest,
        plan,
        safety,
        source: resolved.source,
      };
    }

    if (plan.action === "NOOP" && !plan.updateNeeded) {
      return {
        ok: true,
        action: "NOOP",
        packagedManifest: sourceManifest,
        deployedManifest,
        plan,
        safety,
        source: resolved.source,
      };
    }

    if (!deployRoot) {
      return {
        ok: false,
        code: "PAYLOAD_ROOT_MISSING",
        userMessage: "Control Center deploy source missing after resolve.",
      };
    }

    // Stop Rick-owned backend before overwriting code
    if (safety.mayStopBackend) {
      sendSplash({ phase: "Stopping previous Control Center…" });
      if (backendChild && !backendChild.killed) {
        try {
          backendChild.kill("SIGTERM");
        } catch {
          /* ignore */
        }
        backendChild = null;
      }
      const stop = buildWslStopRickBackendScript();
      const stopCmd = buildWslExecCommand(distro, stop);
      await runCmd(stopCmd.exe, stopCmd.args);
      for (let i = 0; i < 20; i++) {
        const listening = await probePortListening();
        if (!listening) break;
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    const unixPayload = windowsPathToWsl(deployRoot);
    const script = buildWslDeployScript({
      packagedUnixPath: unixPayload,
      payloadHash: sourceManifest.CONTROL_CENTER_PAYLOAD_HASH,
    });
    const deployCmd = buildWslExecCommand(distro, script);
    const res = await runCmd(deployCmd.exe, deployCmd.args);
    const out = `${res.stdout || ""}${res.stderr || ""}`;
    if (!/RUNTIME_DEPLOY_OK/.test(out) || res.code !== 0) {
      return {
        ok: false,
        code: "RUNTIME_DEPLOY_FAILED",
        userMessage:
          "Control Center runtime update failed. Rick will not launch a partially updated backend.",
        details: out.slice(0, 2000),
      };
    }

    const deployedAfter = await readDeployedManifestViaWsl(distro);
    lastPayloadDiagnostics.deployedControlCenterCommit =
      deployedAfter?.CONTROL_CENTER_SOURCE_COMMIT ||
      sourceManifest.CONTROL_CENTER_SOURCE_COMMIT;
    lastPayloadDiagnostics.runtimeUpdateStatus = "UPDATED";
    lastPayloadDiagnostics.payloadSource = resolved.source;

    return {
      ok: true,
      action: "UPDATED",
      packagedManifest: sourceManifest,
      deployedManifest: deployedAfter || sourceManifest,
      plan,
      safety,
      source: resolved.source,
    };
  } finally {
    if (cleanupTemp) {
      try {
        fs.rmSync(cleanupTemp, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }
}

function osTmpFallback() {
  try {
    return require("node:os").tmpdir();
  } catch {
    return "C:\\Users\\Public";
  }
}

async function ensurePrivateNode(distro) {
  sendSplash({ phase: "Preparing private Linux Node…" });
  const resource = path.join(process.resourcesPath || path.join(__dirname, ".."), "node-linux", NODE_TARBALL);
  const alt = path.join(__dirname, "..", packagedNodeResourceRel());
  const tarball = require("node:fs").existsSync(resource) ? resource : alt;
  if (!require("node:fs").existsSync(tarball)) {
    // Dev mode: try using already-provisioned private node only
    const check = buildWslExecCommand(distro, `test -x '${privateNodeBinary()}' && '${privateNodeBinary()}' -v || echo NODE_MISSING`);
    const res = await runCmd(check.exe, check.args);
    if (/v22\./.test(res.stdout || "")) {
      return { ok: true, version: (res.stdout || "").trim(), provisioned: false };
    }
    return {
      ok: false,
      code: "PRIVATE_NODE_RESOURCE_MISSING",
      userMessage:
        "Private Linux Node runtime package is missing from the app resources. Rebuild/package the desktop app (fetch-node-runtime).",
    };
  }
  const unixTar = windowsPathToWsl(tarball);
  const prov = buildProvisionCommand(distro, unixTar);
  const res = await runCmd(prov.exe, prov.args);
  const ver = `${res.stdout || ""}${res.stderr || ""}`.trim();
  if (!/v22\.23\.2/.test(ver) && res.code !== 0) {
    return { ok: false, code: "NODE_PROVISION_FAILED", details: ver || res.stderr };
  }
  return { ok: true, version: ver.split("\n").pop(), provisioned: true };
}

async function startBackend(distro) {
  sendSplash({ phase: "Starting Control Center…" });
  // Hermes → WSL env inheritance only (no .env write, no argv secret).
  const plan = buildBackendLaunchPlan(distro);
  try {
    logger.info("hermes_credential_bridge", plan.diagnostics || {});
  } catch {
    /* logging must never block launch */
  }
  backendChild = spawn(plan.exe, plan.args, {
    windowsHide: true,
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
    env: plan.env,
  });
  let stderrBuf = "";
  backendChild.stderr?.on("data", (d) => {
    stderrBuf += d.toString();
    const cls = classifySqliteError(stderrBuf);
    if (cls.kind === "SQLITE_LOCKED") {
      logger.warn("sqlite_lock_detected", { redacted: true });
    }
  });
  backendChild.on("exit", (code) => {
    logger.info("backend_exit", { code });
  });
  supervisor = transition(supervisor, {
    type: "BACKEND_SPAWNED",
    pid: backendChild.pid,
  });
  return backendChild;
}

async function reportSafeUpdateStatus() {
  // Fail-closed check only — no download/install in normal boot until
  // PRODUCTION_SIGNING is configured and owner enables auto-install.
  try {
    const result = await checkForApprovedUpdate({
      currentVersion: walls.APP_VERSION,
      channel: "stable",
      // No injected keys → NOT_CONFIGURED path (continue normally).
    });
    sendSplash({
      updateStatus: result.status || UPDATE_STATUS.UP_TO_DATE,
      update: {
        status: result.status,
        code: result.code,
        productionSigning: result.productionSigning || PRODUCTION_SIGNING,
        newer: Boolean(result.newer),
      },
    });
    return result;
  } catch (e) {
    sendSplash({
      updateStatus: UPDATE_STATUS.UPDATE_FAILED,
      update: {
        status: UPDATE_STATUS.UPDATE_FAILED,
        code: "UPDATE_CHECK_THREW",
        message: e instanceof Error ? e.message : String(e),
      },
    });
    return { ok: false, status: UPDATE_STATUS.UPDATE_FAILED };
  }
}

async function boot() {
  sendSplash({ phase: "Starting Rick…" });
  await reportSafeUpdateStatus();
  supervisor = transition(supervisor, { type: "ACQUIRE_SINGLE_INSTANCE" });

  // WSL first — required for payload deploy and backend.
  const wsl = await ensureWsl();
  if (!wsl.ok) {
    supervisor = transition(supervisor, {
      type: "WSL_FAIL",
      code: wsl.code,
      userMessage:
        wsl.code === "UBUNTU_UNAVAILABLE"
          ? "Ubuntu WSL distro was not found."
          : "WSL is unavailable on this PC.",
      details: wsl.parsed,
    });
    sendSplash({
      phase: "Error",
      errorCode: supervisor.errorCode,
      userMessage: supervisor.userMessage,
    });
    return;
  }
  supervisor = transition(supervisor, { type: "WSL_OK" });

  const runtime = await ensureRuntime(wsl.distro);
  if (!runtime.ok) {
    supervisor = transition(supervisor, {
      type: "RUNTIME_MISSING",
      userMessage:
        runtime.code === "RUNTIME_PATH_INVALID"
          ? "Rick runtime path is invalid."
          : undefined,
    });
    sendSplash({
      phase: "Error",
      errorCode: supervisor.errorCode,
      userMessage: supervisor.userMessage,
    });
    return;
  }
  supervisor = transition(supervisor, { type: "RUNTIME_OK" });

  const node = await ensurePrivateNode(wsl.distro);
  if (!node.ok) {
    supervisor = transition(supervisor, {
      type: "WSL_FAIL",
      code: node.code,
      userMessage: node.userMessage || "Private Linux Node runtime failed.",
      details: node.details,
    });
    sendSplash({
      phase: "Error",
      errorCode: node.code,
      userMessage: node.userMessage,
      technicalDetails: node.details,
    });
    return;
  }
  supervisor = transition(supervisor, { type: "NODE_READY" });

  // Port/health before payload decision (stale attach must not win).
  const listening = await probePortListening();
  const health = listening
    ? await fetchHealth()
    : { healthy: false, code: "UNREACHABLE" };
  const portInfo = { listening, health };

  const payload = await ensureControlCenterPayload(wsl.distro, portInfo);
  if (!payload.ok) {
    supervisor = transition(supervisor, {
      type: "PAYLOAD_FAIL",
      code: payload.code,
      userMessage: payload.userMessage,
      details: describePayloadFailure(payload),
    });
    sendSplash({
      phase: "Error",
      errorCode: supervisor.errorCode,
      userMessage: supervisor.userMessage,
      technicalDetails: supervisor.technicalDetails,
    });
    return;
  }

  const packagedCommit =
    payload.packagedManifest?.CONTROL_CENTER_SOURCE_COMMIT || null;
  const deployedCommit =
    payload.deployedManifest?.CONTROL_CENTER_SOURCE_COMMIT || packagedCommit;
  const payloadHash =
    payload.packagedManifest?.CONTROL_CENTER_PAYLOAD_HASH || null;

  if (payload.action === "NOOP_ATTACH") {
    supervisor = transition(supervisor, {
      type: "PAYLOAD_CURRENT",
      action: "NOOP",
      packagedCommit,
      deployedCommit,
      payloadHash,
    });
    // Re-check health after confirming current
    const stillListening = await probePortListening();
    const stillHealth = stillListening
      ? await fetchHealth()
      : { healthy: false };
    if (stillHealth.healthy) {
      supervisor = transition(supervisor, {
        type: "CHECK_PORT",
        portInfo: { listening: true, health: stillHealth },
      });
      if (supervisor.state === "ATTACHING") {
        sendSplash({ phase: "Ready" });
        await createMainWindow();
        return;
      }
    }
  } else {
    supervisor = transition(supervisor, {
      type: payload.action === "UPDATED" ? "PAYLOAD_UPDATED" : "PAYLOAD_CURRENT",
      action: payload.action,
      packagedCommit,
      deployedCommit,
      payloadHash,
    });
  }

  // After update (or noop without attach), start backend.
  const listeningAfter = await probePortListening();
  const healthAfter = listeningAfter
    ? await fetchHealth()
    : { healthy: false, code: "UNREACHABLE" };
  if (healthAfter.healthy && payload.action === "NOOP") {
    supervisor = transition(supervisor, {
      type: "CHECK_PORT",
      portInfo: { listening: true, health: healthAfter },
    });
    if (supervisor.state === "ATTACHING") {
      sendSplash({ phase: "Ready" });
      await createMainWindow();
      return;
    }
  }

  await startBackend(wsl.distro);
  sendSplash({ phase: "Waiting for Rick…" });
  const ready = await waitForHealth({ timeoutMs: 90_000 });
  if (!ready.healthy) {
    const lock = classifySqliteError(ready.last?.error || "");
    if (lock.kind === "SQLITE_LOCKED") {
      supervisor = transition(supervisor, {
        type: "SQLITE_LOCK",
        message: ready.last?.error,
      });
    } else {
      supervisor = transition(supervisor, {
        type: "HEALTH_TIMEOUT",
        details: ready,
      });
    }
    sendSplash({
      phase: "Error",
      errorCode: supervisor.errorCode,
      userMessage: supervisor.userMessage,
      technicalDetails: JSON.stringify(ready),
    });
    return;
  }
  supervisor = transition(supervisor, { type: "HEALTH_OK" });
  sendSplash({ phase: "Ready" });
  await createMainWindow();
}

function wireIpc() {
  const { ipcMain } = require("electron");
  ipcMain.handle("rick-desktop:get-diagnostics", async () =>
    buildDiagnostics({
      backendState: supervisor.state,
      launchedByApp: supervisor.launchedByApp,
      healthState: healthUrl(),
      wslAvailable: null,
      ubuntuAvailable: null,
      ...lastPayloadDiagnostics,
      packagedControlCenterCommit:
        lastPayloadDiagnostics.packagedControlCenterCommit ||
        supervisor.packagedCommit,
      deployedControlCenterCommit:
        lastPayloadDiagnostics.deployedControlCenterCommit ||
        supervisor.deployedCommit,
      controlCenterPayloadHash:
        lastPayloadDiagnostics.controlCenterPayloadHash ||
        supervisor.payloadHash,
      runtimeUpdateAction: supervisor.runtimeUpdateAction,
    }),
  );
  ipcMain.handle("rick-desktop:copy-diagnostics", async () => {
    const d = buildDiagnostics({
      backendState: supervisor.state,
      launchedByApp: supervisor.launchedByApp,
      ...lastPayloadDiagnostics,
    });
    return JSON.stringify(d, null, 2);
  });
}

async function main() {
  if (!app) {
    console.error("Electron not available");
    process.exit(1);
  }
  if (!gotTheLock) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    const win = mainWindow || splashWindow;
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  await app.whenReady();
  wireIpc();
  createSplash();
  try {
    await boot();
  } catch (err) {
    logger.error("boot_failed", { message: String(err && err.message) });
    sendSplash({
      phase: "Error",
      errorCode: "BOOT_FAILED",
      userMessage: "Rick Control Center failed to start.",
      technicalDetails: String(err && err.stack ? err.stack : err),
    });
  }

  app.on("before-quit", () => {
    const plan = shutdownPlan(supervisor);
    logger.info("shutdown_plan", plan);
    if (plan.action === "SIGNAL_OWNED_CHILD" && backendChild && !backendChild.killed) {
      try {
        backendChild.kill("SIGTERM");
      } catch {
        /* ignore */
      }
    }
  });
}

if (require.main === module && app) {
  main();
}

module.exports = {
  walls,
  attachMainWindowReadyToShow,
  loadAndRevealMainWindow,
  bootHelpers: {
    parseWslListOutput,
    validateCanonicalPaths,
    classifyPortState,
    classifySqliteError,
    classifyNavigation,
    shutdownPlan,
    buildDiagnostics,
    windowsPathToWsl,
    loadControlCenterAfterShellCacheClear,
    attachMainWindowReadyToShow,
    loadAndRevealMainWindow,
  },
};
