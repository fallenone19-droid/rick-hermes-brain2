/**
 * Private Linux Node runtime for WSL Control Center backend.
 * Never use Windows node.exe against WSL SQLite paths.
 */
"use strict";

const path = require("node:path");
const walls = require("./walls");

const NODE_VERSION = walls.PRIVATE_WSL_NODE_VERSION;
const NODE_TARBALL = `node-v${NODE_VERSION}-linux-x64.tar.xz`;
const NODE_DIST_BASE = `https://nodejs.org/dist/v${NODE_VERSION}`;

function privateNodeHome() {
  return walls.PRIVATE_WSL_NODE_DIR;
}

function privateNodeBinary() {
  return `${walls.PRIVATE_WSL_NODE_DIR}/bin/node`;
}

function packagedNodeResourceRel() {
  return path.join("resources", "node-linux", NODE_TARBALL);
}

function buildProvisionCommand(distro, windowsResourceUnixPath) {
  // windowsResourceUnixPath: path visible inside WSL to the packaged tarball
  // (e.g. /mnt/c/Users/.../resources/node-linux/node-v....tar.xz)
  if (!windowsResourceUnixPath || windowsResourceUnixPath.includes("..")) {
    throw new Error("NODE_RESOURCE_PATH_INVALID");
  }
  const home = privateNodeHome();
  const bin = privateNodeBinary();
  const cmd = [
    `set -e`,
    `mkdir -p '${home}'`,
    `if [ -x '${bin}' ]; then '${bin}' -v; exit 0; fi`,
    `tmpdir=$(mktemp -d)`,
    `tar -xJf '${windowsResourceUnixPath}' -C "$tmpdir"`,
    `src=$(echo "$tmpdir"/node-v${NODE_VERSION}-linux-x64)`,
    `rm -rf '${home}'`,
    `mkdir -p '${path.posix.dirname(home)}'`,
    `mv "$src" '${home}'`,
    `rm -rf "$tmpdir"`,
    `'${bin}' -v`,
  ].join("; ");
  return {
    exe: "wsl.exe",
    args: ["-d", distro, "-e", "bash", "-lc", cmd],
    expectedVersion: `v${NODE_VERSION}`,
  };
}

function buildBackendStartCommand(distro, env = {}) {
  const cc = walls.CANONICAL_CONTROL_CENTER;
  const bin = privateNodeBinary();
  const host = walls.CONTROL_CENTER_HOST;
  const port = walls.CONTROL_CENTER_PORT;
  const dataDir = env.CONTROL_CENTER_DATA_DIR || `${cc}/data`;
  const rickRoot = env.RICK_ROOT || walls.CANONICAL_WSL_RUNTIME;
  const cmd = [
    `set -e`,
    `test -x '${bin}'`,
    `test -f '${cc}/server.js'`,
    `cd '${cc}'`,
    `export HOST='${host}'`,
    `export PORT='${port}'`,
    `export CONTROL_CENTER_DATA_DIR='${dataDir}'`,
    `export RICK_ROOT='${rickRoot}'`,
    `exec '${bin}' --no-warnings server.js`,
  ].join("; ");
  return {
    exe: "wsl.exe",
    args: ["-d", distro, "-e", "bash", "-lc", cmd],
  };
}

function selectLinuxNodeNotWindows(windowsNodePath, linuxNodePath) {
  // Explicit policy: never return Windows node for WSL SQLite.
  if (windowsNodePath && /\\hermes\\node\\node\.exe$/i.test(windowsNodePath)) {
    return { nodePath: linuxNodePath, refusedWindowsNode: true };
  }
  return { nodePath: linuxNodePath, refusedWindowsNode: false };
}

module.exports = {
  NODE_VERSION,
  NODE_TARBALL,
  NODE_DIST_BASE,
  privateNodeHome,
  privateNodeBinary,
  packagedNodeResourceRel,
  buildProvisionCommand,
  buildBackendStartCommand,
  selectLinuxNodeNotWindows,
  SYSTEM_NODE_INSTALL_REQUIRED: false,
  SUDO_REQUIRED: false,
};
