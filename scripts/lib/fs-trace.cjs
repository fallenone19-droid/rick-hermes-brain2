/**
 * Loaded into a Control Center with NODE_OPTIONS="--require <this file>" and RICK_FS_TRACE=<log file>: every synchronous file
 * read, folder listing and stat the server makes is appended to the log as one JSON line (when, how long, which file, how
 * many bytes). The page-time tool reads the log to say which files a slow page read. Measurement only; nothing else changes.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- a --require preload must be CommonJS
const fs = require("node:fs");
const out = process.env.RICK_FS_TRACE;
if (out) {
  const log = (op, p, ms, bytes) => {
    try { fs.appendFileSync(out, `${JSON.stringify({ t: Date.now(), op, path: String(p), ms: Number(ms.toFixed(2)), bytes })}\n`); } catch { /* never break the server */ }
  };
  const wrap = (name, bytesOf) => {
    const real = fs[name];
    fs[name] = function traced(p, ...rest) {
      const t0 = process.hrtime.bigint();
      try {
        const r = real.call(this, p, ...rest);
        log(name, p, Number(process.hrtime.bigint() - t0) / 1e6, bytesOf ? bytesOf(r) : 0);
        return r;
      } catch (e) {
        log(name, p, Number(process.hrtime.bigint() - t0) / 1e6, -1);
        throw e;
      }
    };
  };
  wrap("readFileSync", (r) => (typeof r === "string" ? Buffer.byteLength(r) : r.length));
  wrap("readdirSync", (r) => (Array.isArray(r) ? r.length : 0));
  wrap("statSync", () => 0);
  wrap("existsSync", () => 0);
  // Child processes started synchronously (git and the like) block the server the same way; they are traced as "spawn <cmd>".
  const cp = require("node:child_process");
  for (const name of ["spawnSync", "execFileSync", "execSync"]) {
    const real = cp[name];
    cp[name] = function tracedChild(cmd, ...rest) {
      const t0 = process.hrtime.bigint();
      try {
        return real.call(this, cmd, ...rest);
      } finally {
        log(`child:${name}`, `${String(cmd)} ${Array.isArray(rest[0]) ? rest[0].slice(0, 3).join(" ") : ""}`.trim(), Number(process.hrtime.bigint() - t0) / 1e6, 0);
      }
    };
  }
}
