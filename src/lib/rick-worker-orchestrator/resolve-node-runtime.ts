/**
 * Deterministic Node/npm/npx discovery for noninteractive worker launch.
 * No bash -lc, no npx --yes, no silent internet install.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export type RuntimeResolution = {
  method: string;
  resolved_path: string | null;
  version: string | null;
};

export type NodeRuntimeEvidence = {
  NODE_RESOLUTION_METHOD: string;
  NODE_RESOLVED_PATH: string | null;
  NODE_VERSION: string | null;
  NPM_RESOLUTION_METHOD: string;
  NPM_RESOLVED_PATH: string | null;
  NPM_VERSION: string | null;
  NPX_RESOLUTION_METHOD: string;
  NPX_RESOLVED_PATH: string | null;
  NPX_VERSION: string | null;
  NODE_RUNTIME_NOT_INSTALLED: boolean;
};

function isExecutableFile(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    const st = fs.statSync(p);
    return st.isFile();
  } catch {
    return false;
  }
}

function versionOf(bin: string, flag = "-v"): string | null {
  try {
    const r = spawnSync(bin, [flag], {
      encoding: "utf8",
      shell: false,
      timeout: 5000,
      env: process.env,
    });
    if (r.status !== 0) return null;
    const out = `${r.stdout || ""}${r.stderr || ""}`.trim().split(/\r?\n/)[0];
    return out || null;
  } catch {
    return null;
  }
}

function candidateNodePaths(): Array<{ method: string; path: string }> {
  const out: Array<{ method: string; path: string }> = [];
  const pin = process.env.RICK_NODE_BIN?.trim();
  if (pin) out.push({ method: "RICK_NODE_BIN", path: path.resolve(pin) });
  if (process.execPath) {
    out.push({ method: "PROCESS_EXEC_PATH", path: process.execPath });
  }
  const filesystem = [
    "/exec-daemon/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
    path.join(
      process.env.HOME || "",
      ".nvm/versions/node/v22.22.2/bin/node",
    ),
    path.join(
      process.env.HOME || "",
      ".nvm/versions/node/v22.14.0/bin/node",
    ),
  ].filter(Boolean);
  for (const p of filesystem) {
    out.push({ method: "FILESYSTEM_CANDIDATES", path: p });
  }
  return out;
}

export function resolveNodeExecutable(): RuntimeResolution {
  for (const c of candidateNodePaths()) {
    if (isExecutableFile(c.path)) {
      return {
        method: c.method,
        resolved_path: c.path,
        version: versionOf(c.path, "-v") || versionOf(c.path, "--version"),
      };
    }
  }
  return {
    method: "NODE_RUNTIME_NOT_INSTALLED",
    resolved_path: null,
    version: null,
  };
}

function resolveBesideNode(
  nodePath: string | null,
  name: string,
): RuntimeResolution {
  if (!nodePath) {
    return {
      method: "not-required",
      resolved_path: null,
      version: null,
    };
  }
  const sibling = path.join(path.dirname(nodePath), name);
  if (isExecutableFile(sibling)) {
    return {
      method: "SIBLING_OF_NODE",
      resolved_path: sibling,
      version: versionOf(sibling, "-v") || versionOf(sibling, "--version"),
    };
  }
  // npm often lives under nvm while node is /exec-daemon/node
  const nvmNpm = path.join(
    process.env.HOME || "",
    ".nvm/versions/node/v22.22.2/bin",
    name,
  );
  if (isExecutableFile(nvmNpm)) {
    return {
      method: "FILESYSTEM_CANDIDATES",
      resolved_path: nvmNpm,
      version: versionOf(nvmNpm, "-v") || versionOf(nvmNpm, "--version"),
    };
  }
  const execDaemon = path.join("/exec-daemon", name);
  if (isExecutableFile(execDaemon)) {
    return {
      method: "FILESYSTEM_CANDIDATES",
      resolved_path: execDaemon,
      version: versionOf(execDaemon, "-v") || versionOf(execDaemon, "--version"),
    };
  }
  return {
    method: "not-required",
    resolved_path: null,
    version: null,
  };
}

export function collectNodeRuntimeEvidence(): NodeRuntimeEvidence {
  const node = resolveNodeExecutable();
  const npm = resolveBesideNode(node.resolved_path, "npm");
  const npx = resolveBesideNode(node.resolved_path, "npx");
  return {
    NODE_RESOLUTION_METHOD: node.method,
    NODE_RESOLVED_PATH: node.resolved_path,
    NODE_VERSION: node.version,
    NPM_RESOLUTION_METHOD: npm.resolved_path ? npm.method : "not-required",
    NPM_RESOLVED_PATH: npm.resolved_path || "not-required",
    NPM_VERSION: npm.version || "not-required",
    NPX_RESOLUTION_METHOD: npx.resolved_path ? npx.method : "not-required",
    NPX_RESOLVED_PATH: npx.resolved_path || "not-required",
    NPX_VERSION: npx.version || "not-required",
    NODE_RUNTIME_NOT_INSTALLED: !node.resolved_path,
  };
}
