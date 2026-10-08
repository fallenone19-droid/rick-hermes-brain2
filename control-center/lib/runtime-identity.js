/**
 * Visible Control Center build identity (version @ commit).
 * Prefer deployed manifest commit; never invent UNKNOWN as success.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CC_ROOT = path.resolve(__dirname, "..");

const DEPLOYED_MANIFEST = "CONTROL_CENTER_DEPLOYED_MANIFEST.json";

function readJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function shortSha(sha) {
  const s = String(sha || "").trim().toLowerCase();
  if (!/^[0-9a-f]{7,40}$/.test(s)) return null;
  return s.slice(0, 12);
}

/**
 * Resolve version + commit for UI /api/health.
 */
export function readRuntimeIdentity(opts = {}) {
  const ccRoot = opts.controlCenterRoot || process.env.RICK_CONTROL_CENTER_ROOT || CC_ROOT;
  const pkg = readJson(path.join(ccRoot, "package.json")) || {};
  const version = String(pkg.version || "0.0.0");

  const candidates = [
    path.join(ccRoot, DEPLOYED_MANIFEST),
    path.join(ccRoot, "CONTROL_CENTER_PAYLOAD_MANIFEST.json"),
  ];
  let commit = null;
  let deploySource = null;
  let desktopAppVersion = null;
  for (const p of candidates) {
    const m = readJson(p);
    if (!m) continue;
    const c = shortSha(m.CONTROL_CENTER_SOURCE_COMMIT);
    if (c) {
      commit = String(m.CONTROL_CENTER_SOURCE_COMMIT).toLowerCase();
      deploySource = m.deploySource || m.PACKAGED_CONTROL_CENTER_PAYLOAD || null;
      desktopAppVersion = m.DESKTOP_APP_VERSION || null;
      break;
    }
  }
  if (!commit && process.env.RICK_CANONICAL_COMMIT) {
    commit = String(process.env.RICK_CANONICAL_COMMIT).trim().toLowerCase();
  }
  if (!commit && process.env.CONTROL_CENTER_SOURCE_COMMIT) {
    commit = String(process.env.CONTROL_CENTER_SOURCE_COMMIT).trim().toLowerCase();
  }

  const short = shortSha(commit);
  const shellVersion = desktopAppVersion || version;
  const label = short
    ? `v${shellVersion} @ ${short}`
    : `v${shellVersion} @ unknown-commit`;

  return {
    version: shellVersion,
    controlCenterPackageVersion: version,
    desktopAppVersion: desktopAppVersion || null,
    commit: commit || null,
    shortCommit: short,
    deploySource,
    label,
    staleHint: !short,
  };
}

export function runtimeIdentityFooterHtml(escapeHtml) {
  const id = readRuntimeIdentity();
  const esc = typeof escapeHtml === "function" ? escapeHtml : (s) => String(s);
  return `<p class="runtime-build-id" data-stale="${id.staleHint ? "yes" : "no"}" title="Control Center build identity">
  <span class="runtime-build-id-label">Build</span>
  <code class="runtime-build-id-value">${esc(id.label)}</code>
</p>`;
}
