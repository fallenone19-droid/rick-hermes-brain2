/**
 * deliver (Michael, 2026-12-22, item 4 of the missing tools): hand a finished build to Michael as ONE thing he can open,
 * not a folder path. One call:
 *   - copies the project into <data>/deliveries/<id>/site (node_modules, .git, build folders left out) and the Control
 *     Center serves it at /deliveries/<id>/ (signed-in, same origin: works on this PC and on his phone through the app or
 *     the Tailscale address), so a web page has a real "Try it" link;
 *   - zips the source and attaches it to the chat (25 MB cap), and for an Android project attaches the debug APK from
 *     build_android (the phone downloads and installs it from the chat);
 *   - writes a record (title, what was tested, files, links) to <data>/deliveries/index.json, so /deliveries lists every
 *     delivery later and "deliver" can be repeated for a new version;
 *   - returns the CARD the assistant puts at the end of its answer, unchanged.
 * The card says what was tested in the assistant's own words (from the `tested` argument) and what the DONE CHECK saw
 * is appended by the chat anyway, so Michael can check and critique with the thing in front of him.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dataDir } from "./env.js";
import { createZip } from "./zip-writer.js";
import { appIdOf, isAndroidProject } from "./android-harness.js";
import { queueJobDoneAlert } from "./app-reports.js";

export const DELIVERY_SKIP_DIRS = new Set(["node_modules", ".git", ".gradle", ".idea", "build", ".next", ".cache", ".rick-out", "__pycache__", ".venv", "venv", "target"]);
const SITE_MAX_BYTES = 200 * 1024 * 1024;
/** Files that never travel in a delivery: env files, keys, certificates, credential files, package-manager auth. */
export const SECRET_FILE_RE = /(^|\/)(\.env(\.[^/]*)?|\.npmrc|\.yarnrc(\.yml)?|\.pypirc|\.htpasswd|\.netrc|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|credentials[^/]*\.json|service[-_]account[^/]*\.json|[^/]*secret[^/]*)$|\.(pem|key|p12|pfx|jks|keystore|kdbx)$/i;
const ZIP_CAP = 25 * 1024 * 1024;

export const deliveriesDir = () => path.join(dataDir(), "deliveries");
const indexFile = () => path.join(deliveriesDir(), "index.json");
export function listDeliveries() {
  let raw = "";
  try { raw = fs.readFileSync(indexFile(), "utf8"); } catch { return []; }
  try {
    const l = JSON.parse(raw);
    return Array.isArray(l) ? l.filter((d) => d && typeof d === "object" && typeof d.id === "string") : [];
  } catch {
    // a half-written or damaged list is kept aside, never silently thrown away
    try { fs.renameSync(indexFile(), `${indexFile()}.corrupt-${Date.now()}`); } catch { /* best effort */ }
    return [];
  }
}
function saveDeliveries(list) {
  fs.mkdirSync(deliveriesDir(), { recursive: true });
  const tmp = `${indexFile()}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, indexFile()); // atomic: a reader never sees a partial file
}

/** The address a link in the chat should use: CC_PUBLIC_URL, else this PC's Tailscale address and port (reachable from the phone too). */
export function publicBase(env = process.env) {
  if (env.CC_PUBLIC_URL) return String(env.CC_PUBLIC_URL).replace(/\/$/, "");
  const port = env.PORT || "8788";
  const ts = env.CC_TAILSCALE_IP || tailscaleIp();
  return `http://${ts || "127.0.0.1"}:${port}`;
}
let tsCache;
function tailscaleIp() {
  if (tsCache !== undefined) return tsCache;
  try {
    for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === "IPv4" && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(i.address)) { tsCache = i.address; return tsCache; }
  } catch { /* no interfaces */ }
  return ""; // not remembered: Tailscale may come up after the server did
}

/** The source files for the zip: DELIVERY_SKIP_DIRS and secret files left out BEFORE anything is read (so a venv does not blow the cap). */
export function collectSourceEntries(root, { maxBytes = ZIP_CAP, maxFiles = 3000 } = {}) {
  const entries = [];
  let total = 0;
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isSymbolicLink()) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (DELIVERY_SKIP_DIRS.has(e.name) || (e.name.startsWith(".") && e.name !== ".github")) continue; walk(path.join(dir, e.name), r); continue; }
      if (!e.isFile() || SECRET_FILE_RE.test(e.name)) continue;
      const data = fs.readFileSync(path.join(dir, e.name));
      total += data.length;
      if (total > maxBytes) throw new Error(`the source is over ${Math.round(maxBytes / 1e6)} MB even without build folders`);
      if (entries.length >= maxFiles) throw new Error(`the source has more than ${maxFiles} files`);
      entries.push({ path: r, data });
    }
  };
  walk(root, "");
  return entries;
}

function copySite(src, dest) {
  let bytes = 0;
  const walk = (from, to) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (DELIVERY_SKIP_DIRS.has(e.name) || (e.name.startsWith(".") && e.name !== ".well-known")) continue; walk(path.join(from, e.name), path.join(to, e.name)); continue; }
      if (!e.isFile() || SECRET_FILE_RE.test(e.name)) continue;
      const st = fs.statSync(path.join(from, e.name));
      bytes += st.size;
      if (bytes > SITE_MAX_BYTES) throw new Error(`the project is over ${SITE_MAX_BYTES / 1e6} MB`);
      fs.copyFileSync(path.join(from, e.name), path.join(to, e.name));
    }
  };
  walk(src, dest);
  return bytes;
}
const countFiles = (dir) => { let n = 0; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : n++; }; walk(dir); return n; };

/** What kind of thing this folder is, for the card and the "how to run it" line. */
export function detectDeliveryKind(folder) {
  if (isAndroidProject(folder)) return "android";
  if (fs.existsSync(path.join(folder, "index.html"))) return "web";
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")); } catch { pkg = null; }
  if (pkg?.scripts?.dev || pkg?.scripts?.start) return "node-app";
  if (fs.existsSync(path.join(folder, "app.py")) || fs.existsSync(path.join(folder, "main.py"))) return "python-app";
  return "files";
}

function runLine(kind, folder, appId) {
  if (kind === "web") return `open index.html in a browser, or the Try it link above`;
  if (kind === "android") return `install the APK on the phone (download it from this chat on the phone and open it)${appId ? `; app id ${appId}` : ""}`;
  if (kind === "node-app") return `in ${folder}: npm install (if needed), then npm start or npm run dev`;
  if (kind === "python-app") return `in ${folder}: python3 app.py (or main.py)`;
  return `the files are in ${folder}`;
}

/**
 * Delivers `folder`. Never throws. Returns { ok, id, card, tryUrl, files, reason }.
 * `saveChatFile({tenantBindKey,name,buffer})` attaches files to the chat; without it (tests) nothing is attached.
 */
export async function deliverProject({ folder, title, tested, apk, version, verified } = {}, { tenantBindKey, saveChatFile, env = process.env, now = () => new Date() } = {}) {
  const dir = path.resolve(String(folder || ""));
  if (!folder || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return { ok: false, reason: `no such folder: ${dir}` };
  const name = String(title || path.basename(dir)).trim().slice(0, 120) || path.basename(dir);
  const what = String(tested || "").trim();
  if (!what) return { ok: false, reason: "tested is required: say in plain words what you ran and what you saw (tests, looks, phone runs). Michael reads it." };
  const kind = detectDeliveryKind(dir);
  const id = `dl_${now().getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const home = path.join(deliveriesDir(), id);
  const files = [];
  const attached = [];
  const attach = (fileName, buffer) => {
    if (typeof saveChatFile !== "function" || !tenantBindKey) return "";
    try { const s = saveChatFile({ tenantBindKey, name: fileName, buffer }); const tok = `[[file:${s.id || s.file_id}|${s.name || fileName}]]`; attached.push(tok); return tok; } catch (e) { files.push(`(could not attach ${fileName}: ${String(e?.message || e).slice(0, 80)})`); return ""; }
  };
  try {
    fs.mkdirSync(home, { recursive: true });
    const siteBytes = kind === "web" ? copySite(dir, path.join(home, "site")) : 0; // only a page is served; other kinds travel as the zip
    const tryUrl = kind === "web" ? `${publicBase(env)}/deliveries/${id}/` : "";
    // the source as a zip
    let zipNote = "";
    try {
      // secrets never travel: .env files and keys are left out of the zip (the site copy skips them too)
      const entries = collectSourceEntries(dir);
      const zip = createZip(entries.length ? entries : [{ path: "README.txt", data: Buffer.from("empty project") }]);
      fs.writeFileSync(path.join(home, `${slug(name)}.zip`), zip);
      const tok = attach(`${slug(name)}.zip`, zip);
      files.push(`${slug(name)}.zip (${(zip.length / 1e6).toFixed(1)} MB, ${entries.length} files)${tok ? ` ${tok}` : ""}`);
    } catch (e) {
      zipNote = `the source zip was not made: ${String(e?.message || e).slice(0, 100)}`;
    }
    // the APK
    let appId = "";
    if (kind === "android") {
      appId = appIdOf(dir) || "";
      const apkPath = apk ? path.resolve(String(apk)) : path.join(dataDir(), "apks", `${path.basename(dir).replace(/[^A-Za-z0-9._-]/g, "_")}-debug.apk`);
      if (fs.existsSync(apkPath)) {
        const buf = fs.readFileSync(apkPath);
        fs.copyFileSync(apkPath, path.join(home, `${slug(name)}-debug.apk`));
        const tok = buf.length <= ZIP_CAP ? attach(`${slug(name)}-debug.apk`, buf) : "";
        files.push(`${slug(name)}-debug.apk (${(buf.length / 1e6).toFixed(1)} MB)${tok ? ` ${tok}` : buf.length > ZIP_CAP ? " (too big for the chat; on this PC at " + apkPath + ")" : ""}`);
      } else {
        files.push("no APK yet: build_android first, then deliver again");
      }
    }
    const checked = String(verified || "").trim().slice(0, 400); // what the chat's delivery gate verified (lib/done-gate.js deliveryCheck), for Michael
    const rec = { id, title: name, kind, folder: dir, tryUrl, tested: what, verified: checked, files: files.map((f) => f.replace(/ \[\[file:[^\]]+\]\]/g, "")), attached, version: version ? String(version) : "", at: now().toISOString(), siteBytes };
    const list = listDeliveries().filter((d) => d && d.id !== id);
    list.unshift(rec);
    saveDeliveries(list.slice(0, 200));
    const card = [
      `📦 **${name}**${version ? ` (${version})` : ""} — delivered ${now().toISOString().slice(0, 16).replace("T", " ")}`,
      tryUrl ? `Try it: [open it](${tryUrl}) (works on this PC and on your phone while you are signed in to the Command Center)` : "",
      `Download: ${files.join("; ") || "(nothing to attach)"}`,
      `What I tested: ${what}`,
      checked ? `Checked by the chat system: ${checked}` : "",
      `Run it yourself: ${runLine(kind, dir, appId)}`,
      `All deliveries: ${publicBase(env)}/deliveries`,
      zipNote,
    ].filter(Boolean).join("\n");
    // Buzz Michael's Command Center phone app that the job is done (2026-12-27). On by default; set
    // RICK_PUSH_JOB_DONE=0 to turn it off. A missed phone alert must never fail or undo a real delivery.
    if (String(env.RICK_PUSH_JOB_DONE ?? "1") !== "0") {
      try { queueJobDoneAlert({ id, title: name, version }, env, now()); } catch { /* best effort */ }
    }
    return { ok: true, id, kind, card, tryUrl, files, attached, home, siteBytes };
  } catch (e) {
    try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* best effort */ }
    return { ok: false, reason: String(e?.message || e).slice(0, 200) };
  }
}
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "delivery";

export function describeDelivery(r) {
  if (!r.ok) return `DELIVERY NOT MADE: ${r.reason}`;
  return `DELIVERED (${r.kind}, ${r.id}). Put this card at the END of your answer, exactly as it is (the links and file tokens render in the chat):\n${r.card}`;
}

export const DELIVER_TOOL = {
  type: "function",
  function: {
    name: "deliver",
    description:
      "Hand a finished build to Michael as one thing he can open: copies the project to the Command Center's deliveries (a web page gets a real Try-it link that works on his PC and phone), zips the source and attaches it to the chat, attaches the debug APK of an Android project (built with build_android), records the delivery for /deliveries, and returns a card to end your answer with. Call it when a build is done and verified (tests, looks, phone run), and again for every new version after his critique.",
    parameters: {
      type: "object",
      properties: {
        folder: { type: "string", description: "The project folder." },
        title: { type: "string", description: "A short name for what was built, e.g. 'Tip calculator'." },
        tested: { type: "string", description: "Plain words: what you ran and what you saw (which tests, how many passed, what the page looked like, the phone run). Required." },
        version: { type: "string", description: "Optional version label, e.g. 'v2 after your notes'." },
        apk: { type: "string", description: "Optional path of the APK to attach (default: the one build_android made for this folder)." },
      },
      required: ["folder", "title", "tested"],
    },
  },
};

/* ------------------------------------------------------------- the routes */

const MIME = { ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".wasm": "application/wasm", ".map": "application/json" };

/**
 * Serves /deliveries (the list) and /deliveries/<id>/<path> (the delivered site). Returns true when it handled the
 * request. The caller has already checked that the browser is signed in. Paths never leave the delivery's site folder.
 */
/** A delivered page runs in a sandboxed (opaque) origin: its scripts cannot act as Michael on the Command Center. */
export const DELIVERY_CSP = "sandbox allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock; frame-ancestors 'self'";
export function serveDelivery(req, res, pathname) {
  try {
    if (pathname === "/deliveries" || pathname === "/deliveries/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(deliveriesPage(listDeliveries()));
      return true;
    }
    const m = /^\/deliveries\/(dl_[a-z0-9]+)\/?(.*)$/.exec(pathname);
    if (!m) return false;
    const site = path.join(deliveriesDir(), m[1], "site");
    let rel = "";
    try { rel = decodeURIComponent(m[2] || ""); } catch { rel = "\u0000"; } // a bad escape is just "not found"
    if (!rel || rel.endsWith("/")) rel += "index.html";
    const file = path.normalize(path.join(site, rel));
    if (rel.includes("\u0000") || !file.startsWith(site + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found in this delivery.");
      return true;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Security-Policy": DELIVERY_CSP,
      // The chat's preview pane (public/chat-preview.js) frames a delivery; applySecurityHeaders set DENY for every page.
      "X-Frame-Options": "SAMEORIGIN",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(fs.readFileSync(file));
    return true;
  } catch (e) {
    try { res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }); res.end(`Could not serve this delivery: ${String(e?.message || e).slice(0, 120)}`); } catch { /* closed */ }
    return true;
  }
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function deliveriesPage(list) {
  const rows = list.filter((d) => d && typeof d === "object").map((d) => `<li><strong>${esc(d.title)}</strong>${d.version ? ` <span class="v">${esc(d.version)}</span>` : ""} <span class="k">${esc(d.kind)}</span> <span class="t">${esc(String(d.at || "").slice(0, 16).replace("T", " "))}</span>
${d.tryUrl ? `<div><a href="/deliveries/${esc(d.id)}/">Try it</a></div>` : ""}
<div class="tested">Tested: ${esc(d.tested)}</div>${d.verified ? `<div class="tested">Checked by the chat system: ${esc(d.verified)}</div>` : ""}
<div class="files">${(d.files || []).map(esc).join(" · ")}</div>
<div class="folder">${esc(d.folder)}</div></li>`).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Deliveries</title>
<style>body{font:16px system-ui,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#111}li{list-style:none;border:1px solid #ddd;border-radius:10px;padding:12px 14px;margin:10px 0}.k,.t,.v{color:#666;font-size:13px;margin-left:6px}.tested{margin-top:6px}.files,.folder{color:#555;font-size:13px;margin-top:4px;word-break:break-all}a{font-weight:600}</style></head>
<body><h1>Deliveries</h1><p>Everything handed over from the chat, newest first. Open a web build with Try it; downloads are in the chat message that delivered it.</p>
<ul>${rows || "<li>Nothing delivered yet.</li>"}</ul></body></html>`;
}
