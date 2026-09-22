/**
 * Bounded Windows per-user logging (works on Linux for tests via override).
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { redactSecrets } = require("./secrets-redact");

function defaultLogDir() {
  if (process.env.RICK_DESKTOP_LOG_DIR) {
    return process.env.RICK_DESKTOP_LOG_DIR;
  }
  const base =
    process.env.LOCALAPPDATA ||
    process.env.XDG_STATE_HOME ||
    path.join(os.homedir(), ".local", "state");
  return path.join(base, "Rick Control Center", "logs");
}

function rotateIfNeeded(file, maxBytes = 512 * 1024) {
  try {
    const st = fs.statSync(file);
    if (st.size < maxBytes) return;
    const rotated = `${file}.1`;
    if (fs.existsSync(rotated)) fs.unlinkSync(rotated);
    fs.renameSync(file, rotated);
  } catch {
    /* ignore */
  }
}

function createLogger(opts = {}) {
  const dir = opts.dir || defaultLogDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "desktop.log");
  function write(level, message, extra) {
    rotateIfNeeded(file);
    const line = redactSecrets(
      JSON.stringify({
        ts: new Date().toISOString(),
        level,
        message: String(message),
        ...(extra && typeof extra === "object" ? { extra } : {}),
      }),
    );
    fs.appendFileSync(file, `${line}\n`, "utf8");
  }
  return {
    dir,
    file,
    info: (m, e) => write("info", m, e),
    warn: (m, e) => write("warn", m, e),
    error: (m, e) => write("error", m, e),
  };
}

module.exports = { defaultLogDir, createLogger };
