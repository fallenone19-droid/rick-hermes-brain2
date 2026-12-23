/**
 * Guardrails (Michael, 2026-12-23, item 10 of the missing tools). Shared by Rick and Morty.
 *
 *   STOP      Michael can stop a running build from the chat: the Stop button (POST /api/chat/stop) or the word "stop"
 *             as a message. The flag is per tenant; the chat loop checks it before every tool step, runs no more tools,
 *             stops the workers, and the assistant reports where things stand. Cleared when the next normal message starts.
 *   BUDGET    per build (= per open plan, lib/build-plan.js): minutes, tool steps and stronger-model asks; over budget the
 *             tools stop running and the assistant must report. Michael can say "extend" (plan action extend).
 *   SECRETS   secrets(list | put_in_env): the app keys Michael keeps in <data>/app-secrets.env go into a project's .env
 *             file by name; the value is never shown to the assistant, never printed, never in chat. The .env is added to
 *             .gitignore. read_file and friends refuse .env files, so the value stays out of the model's context.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { appRoot, dataDir, rickRoot } from "./env.js";

// ---------- STOP ----------
const stops = new Map(); // tenantBindKey -> { at, by }
export function requestStop(tenantBindKey, by = "michael") { stops.set(String(tenantBindKey || ""), { at: new Date().toISOString(), by }); }
export function stopRequested(tenantBindKey) { return stops.get(String(tenantBindKey || "")) || null; }
export function clearStop(tenantBindKey) { stops.delete(String(tenantBindKey || "")); }
/** "stop", "stop it", "stop rick", "halt", "cancel", "enough" as the whole message. */
export function isStopMessage(text) {
  return /^\s*(stop|stop it|stop now|stop that|stop rick|stop morty|stop please|please stop|halt|cancel|cancel that|enough|abort|stop everything)\s*[.!]*\s*$/i.test(String(text || ""));
}
export const STOP_TOOL_RESULT = "STOPPED: Michael pressed Stop. This step was not run and no more tools will run in this message. Tell him in a few plain lines where things stand: what is done, what is half-done, and what you would do next if he says continue.";

// ---------- SECRETS ----------
export const SECRETS_FILE_NAME = "app-secrets.env";
export function secretsFile() { return path.join(dataDir(), SECRETS_FILE_NAME); }
const NAME_RE = /^[A-Z][A-Z0-9_]{1,63}$/;

/** Names only — values never leave this function. Duplicates once, empty values left out. */
export function listSecretNames(file = secretsFile()) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return null; }
  const names = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(\S.*)?$/.exec(line);
    if (m && m[2] && !line.trim().startsWith("#") && !names.includes(m[1])) names.push(m[1]);
  }
  return names;
}
function readSecretValue(name, file = secretsFile()) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return null; }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (m && m[1] === name && !line.trim().startsWith("#")) {
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      return v;
    }
  }
  return null;
}
/**
 * A .env line value that Node --env-file, dotenv and this server's loadEnvFile all read back unchanged: bare when it is
 * plain, single quotes when it has no single quote (taken literally by all three), double quotes otherwise with nothing
 * escaped. Values with both quote kinds or a newline are refused (null) — they cannot be written safely.
 */
export function quoteEnv(v) {
  if (/[\r\n]/.test(v)) return null;
  if (/^[A-Za-z0-9_./:@+=,-]*$/.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!v.includes('"') && !v.includes("\\")) return `"${v}"`;
  return null;
}
/** Folders whose .env is read by a server process here, or that are not projects at all. */
export function isForbiddenEnvFolder(dir) {
  const d = path.resolve(dir);
  const roots = [appRoot(), rickRoot(), dataDir(), "/home/omni/rick-dev", "/home/omni/rick-canonical-runtime", "/home/omni/morty-center", os.homedir()];
  for (const r of roots) { const rr = path.resolve(r); if (d === rr) return true; }
  for (const r of [appRoot(), rickRoot(), "/home/omni/rick-dev", "/home/omni/rick-canonical-runtime", "/home/omni/morty-center"]) { const rr = path.resolve(r); if (d.startsWith(`${rr}/`)) return true; }
  if (/[/\\](\.ssh|\.gnupg|\.aws|\.config|\.claude|hermes)([/\\]|$)/i.test(d)) return true;
  if (path.basename(d) === "control-center" && fs.existsSync(path.join(d, "server.js"))) return true;
  return false;
}
const SECRET_LIKE_NAME = /(KEY|TOKEN|SECRET|PASS|PASSWORD|API|AUTH|DSN|CREDENTIAL|PRIVATE|CERT)/;

/** Puts one secret into <folder>/.env as AS=value (replacing an existing AS line), keeps .env out of git. */
export function putSecretInEnv({ name, folder, as }, { file = secretsFile(), resolvePath = (p) => p } = {}) {
  const key = String(name || "").trim();
  if (!key) return "error: name is required (secrets list shows the names).";
  const target = String(as || key).trim();
  if (!NAME_RE.test(target)) return `error: "${target}" is not a valid environment variable name (UPPER_CASE letters, digits, _).`;
  if (!SECRET_LIKE_NAME.test(target)) return `error: the variable name should say it is a secret (contain KEY, TOKEN, SECRET, PASSWORD, API, AUTH or DSN) — e.g. ${target}_KEY — so every tool keeps treating it as one.`;
  const rawFolder = String(folder || "").trim();
  if (!/^(\/|[A-Za-z]:[\\/]|~\/|\\\\)/.test(rawFolder)) return "error: folder is required as an absolute path to the project (not a relative path).";
  const dir = resolvePath(rawFolder);
  if (!dir || !path.isAbsolute(dir)) return "error: folder is required (the project folder, absolute path).";
  if (isForbiddenEnvFolder(dir)) return "error: that folder is not a project folder (the assistants' own folders, data and config folders are refused).";
  let st;
  try { st = fs.statSync(dir); } catch { return `error: folder does not exist: ${dir}`; }
  if (!st.isDirectory()) return `error: not a folder: ${dir}`;
  const names = listSecretNames(file);
  if (names === null) return `error: there is no secrets file yet. Michael creates ${file} with KEY=VALUE lines (one per line); nothing in it is ever shown to you.`;
  const value = readSecretValue(key, file);
  if (value === null) return `error: no secret named ${key}. Available names: ${names.length ? names.join(", ") : "(none)"}. Ask Michael to add it to ${path.basename(file)}.`;
  const envPath = path.join(dir, ".env");
  let lines = [];
  try { lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/); } catch { /* new file */ }
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const re = new RegExp(`^\\s*(?:export\\s+)?${target}\\s*=`);
  const idx = lines.findIndex((l) => re.test(l));
  const quoted = quoteEnv(value);
  if (quoted === null) return `error: the value of ${key} cannot be written to a .env file safely (it mixes both quote kinds or spans lines). Ask Michael to store it another way.`;
  const newLine = `${target}=${quoted}`;
  const replaced = idx >= 0;
  if (replaced) lines[idx] = newLine; else lines.push(newLine);
  fs.writeFileSync(envPath, `${lines.join("\n")}\n`, { mode: 0o600 });
  try { fs.chmodSync(envPath, 0o600); } catch { /* not every FS */ }
  // keep it out of git
  let gi = "";
  const giPath = path.join(dir, ".gitignore");
  try { gi = fs.readFileSync(giPath, "utf8"); } catch { /* none yet */ }
  let giNote = "";
  if (!gi.split(/\r?\n/).some((l) => /^\s*\/?\.env(\s|$)/.test(l) || /^\s*\.env\*/.test(l))) {
    fs.writeFileSync(giPath, `${gi.replace(/\n?$/, gi ? "\n" : "")}.env\n`);
    giNote = " .gitignore now lists .env.";
  }
  return `${replaced ? "Updated" : "Added"} ${target} in ${envPath} from the secret ${key} (value not shown).${giNote} The app reads it from process.env.${target} (Node: --env-file=.env or dotenv; Python: python-dotenv). Never print it, never put it in code.`;
}

/** The secrets tool. Never throws. ctx: { resolvePath? }. */
export function runSecretsTool(a, ctx = {}) {
  try {
    const action = String(a?.action || "list");
    if (action === "list") {
      const names = listSecretNames();
      if (names === null) return `No secrets file yet. Michael creates ${secretsFile()} with KEY=VALUE lines; you will then see the names here (never the values).`;
      return names.length ? `Secrets Michael has made available (names only):\n${names.map((n) => `- ${n}`).join("\n")}\nUse secrets(put_in_env, name, folder) to place one in a project's .env file.` : "The secrets file is empty.";
    }
    if (action === "put_in_env") return putSecretInEnv({ name: a.name, folder: a.folder, as: a.as }, { resolvePath: ctx.resolvePath || ((p) => p) });
    return `error: action must be list or put_in_env (got "${action}")`;
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 200)}`;
  }
}

export const SECRETS_TOOL = {
  type: "function",
  function: {
    name: "secrets",
    description: "API keys and other secrets Michael keeps for the apps you build, by NAME only — you never see the values. list: the names available. put_in_env: copy one into a project's .env file (as VAR=value, optionally under another name with 'as') so the app can read it from process.env; the value is written straight to the file and is never shown to you or printed in chat. Use this instead of asking Michael to paste a key into the chat, and never hard-code keys in source.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list", "put_in_env"] },
        name: { type: "string", description: "put_in_env: the secret's name from list" },
        folder: { type: "string", description: "put_in_env: the project folder that gets the .env file" },
        as: { type: "string", description: "put_in_env: the variable name inside .env, if different from name" },
      },
      required: ["action"],
    },
  },
};
