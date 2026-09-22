/**
 * Pure helpers — WSL detection / command construction (no process spawn in pure fns).
 */
"use strict";

const walls = require("./walls");

function buildWslListCommand() {
  return { exe: "wsl.exe", args: ["-l", "-v"] };
}

function buildWslExecCommand(distro, linuxCommand) {
  if (!distro || typeof distro !== "string") {
    throw new Error("WSL_DISTRO_REQUIRED");
  }
  if (!linuxCommand || typeof linuxCommand !== "string") {
    throw new Error("WSL_COMMAND_REQUIRED");
  }
  // -e runs without login shell; command is explicit argv — no shell interpolation from UI.
  return {
    exe: "wsl.exe",
    args: ["-d", distro, "-e", "bash", "-lc", linuxCommand],
  };
}

function parseWslListOutput(raw) {
  const text = String(raw || "")
    .replace(/\u0000/g, "")
    .replace(/\r/g, "");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const distros = [];
  for (const line of lines) {
    if (/^NAME\b/i.test(line) || /^Windows Subsystem/i.test(line)) continue;
    const m = line.match(/^\*?\s*([^\s]+)\s+(\w+)\s+(\d+)/);
    if (!m) continue;
    distros.push({
      name: m[1],
      state: m[2],
      version: Number(m[3]),
      default: line.trimStart().startsWith("*"),
    });
  }
  const ubuntu =
    distros.find((d) => d.name === walls.EXPECTED_WSL_DISTRO) ||
    distros.find((d) => /^Ubuntu/i.test(d.name)) ||
    null;
  return {
    WSL_AVAILABLE: distros.length > 0,
    UBUNTU_AVAILABLE: Boolean(ubuntu),
    distros,
    ubuntu,
  };
}

function validateCanonicalPaths(opts = {}) {
  const runtime = opts.runtimePath || walls.CANONICAL_WSL_RUNTIME;
  const cc = opts.controlCenterPath || walls.CANONICAL_CONTROL_CENTER;
  const reasons = [];
  if (!runtime.startsWith("/home/omni/")) {
    reasons.push("runtime_path_not_under_home_omni");
  }
  if (!cc.startsWith(runtime + "/")) {
    reasons.push("control_center_not_under_runtime");
  }
  if (!cc.endsWith("/control-center")) {
    reasons.push("control_center_path_suffix");
  }
  // Reject traversal / second install invent
  if (runtime.includes("..") || cc.includes("..")) {
    reasons.push("path_traversal");
  }
  return { ok: reasons.length === 0, reasons, runtime, controlCenter: cc };
}

function buildRuntimeProbeCommand(distro) {
  const runtime = walls.CANONICAL_WSL_RUNTIME;
  const cc = walls.CANONICAL_CONTROL_CENTER;
  const cmd = [
    `test -d '${runtime}' && test -f '${cc}/server.js' && echo RICK_RUNTIME_OK || echo RICK_RUNTIME_MISSING`,
  ].join(" ");
  return buildWslExecCommand(distro, cmd);
}

module.exports = {
  buildWslListCommand,
  buildWslExecCommand,
  parseWslListOutput,
  validateCanonicalPaths,
  buildRuntimeProbeCommand,
};
