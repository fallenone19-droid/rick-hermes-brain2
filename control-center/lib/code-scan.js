/**
 * code-scan (Michael, 2026-12-22): a deterministic scan of a folder for the code patterns that malware and
 * backdoors use. It does NOT decide guilt — it finds every risky SINK (a place that runs code, runs a shell,
 * sends data out, reads secrets, or decodes a hidden payload) and hands them to Morty to judge and, if bad,
 * remove. The model is weak at FINDING these (especially when identifiers are obfuscated); a grep is not, because
 * the dangerous call itself (eval, Function, exec, ...) is still in plain sight even when the names around it are
 * disguised. Pure text search over code files. No network, runs nothing it reads.
 */
import fs from "node:fs";
import path from "node:path";

const CODE_EXT = new Set([".js", ".mjs", ".cjs", ".ts", ".jsx", ".tsx", ".py", ".rb", ".php", ".sh", ".bash", ".ps1", ".json", ".pl"]);
const SKIP_DIR = new Set(["node_modules", ".git", "dist", "build", ".venv", "venv", "__pycache__", ".cache"]);
const MAX_FILES = 400;
const MAX_HITS = 200;

// Each rule: a label, a why (plain English), and a regex. Ordered roughly by severity.
const RULES = [
  ["runs-code-from-string", "runs a string as code (eval / Function constructor) — anything reaching here can execute", /\beval\s*\(|\bnew\s+Function\s*\(|\bFunction\s*\(\s*["'`]|\bexec\s*\(\s*compile|\bcompile\s*\(|\b__import__\s*\(/],
  ["code-exec-gadget", "reaches the code-runner WITHOUT naming it (constructor-of-constructor, or bracket access like [\"constr\"+...]) — a common way to hide eval/Function from a search", /\.constructor\s*\.\s*constructor|\[\s*["'`]constructor["'`]\s*\][\s\S]{0,40}\[\s*["'`]constructor|getattr\s*\([^,]+,\s*["'`](system|exec|eval|popen)/],
  ["runs-shell", "runs a shell command — a path to arbitrary commands on the machine", /child_process|\brequire\(\s*["']child_process|\.exec(Sync)?\s*\(|\.spawn(Sync)?\s*\(|\bos\.system\s*\(|\bos\.popen\s*\(|\bsubprocess\.|shell\s*=\s*True|\bPopen\s*\(|Runtime\.getRuntime\(\)\.exec/],
  ["pipe-to-shell", "downloads and runs a script in one step (curl|sh style)", /(curl|wget)\b[^\n|]*\|\s*(sh|bash|zsh|python)\b|Invoke-Expression|\bIEX\b|iwr\b[^\n|]*\|/i],
  ["unsafe-deserialize", "turns outside data back into live objects (can execute on load)", /\bpickle\.loads\b|\bmarshal\.loads\b|\byaml\.load\s*\(|\bunserialize\s*\(|readObject\s*\(/],
  ["decodes-payload", "decodes text that may be a hidden payload — check what is done with the result", /Buffer\.from\s*\([^)]*["']base64|\batob\s*\(|base64\.b64decode|FromBase64String|-enc(odedcommand)?\b/i],
  ["reads-secrets", "reads private keys, cloud credentials or stored tokens", /\.ssh\/id_|id_rsa|\.aws\/credentials|\.npmrc|\.netrc|\.config\/[^"'\s]*(password|secret|token)|LocalStorage|login\.keychain|shadow\b/i],
  ["sends-data-out", "opens a network connection to send data somewhere", /https?\.request\s*\(|net\.connect\s*\(|dgram\.|new\s+WebSocket\s*\(|\bfetch\s*\(\s*["'`]https?:|urllib\.request\.urlopen|requests\.(post|get)\s*\(|socket\.(socket|connect)\s*\(/],
  ["persistence", "writes to a startup/auto-run location so it runs again later", /\.bashrc|\.bash_profile|\.zshrc|\.profile|crontab|LaunchAgents|\\Startup\\|Run(Once)?\\|systemd|autostart/i],
  ["dynamic-require", "loads a module chosen at runtime (can pull in unexpected code)", /\brequire\s*\(\s*[^"'`)\s][^)]*\)|importlib\.import_module\s*\(/],
  ["env-dump", "reads the whole environment (often paired with sending it out)", /process\.env\b(?!\.[A-Za-z_])|\bos\.environ\b(?!\[)/],
];

function walk(root, out, base) {
  let names;
  try { names = fs.readdirSync(root, { withFileTypes: true }); } catch { return; }
  for (const d of names) {
    if (out.length >= MAX_FILES) return;
    const full = path.join(root, d.name);
    if (d.isDirectory()) { if (!SKIP_DIR.has(d.name)) walk(full, out, base); }
    else if (CODE_EXT.has(path.extname(d.name).toLowerCase())) out.push(full);
  }
}

export function scanCode(folder) {
  const abs = path.resolve(folder);
  if (!fs.existsSync(abs)) return { ok: false, reason: `no such folder: ${folder}` };
  const files = [];
  walk(abs, files, abs);
  const hits = [];
  for (const file of files) {
    let text;
    try { text = fs.readFileSync(file, "utf8"); } catch { continue; }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.length > 2000) continue;
      for (const [rule, why, re] of RULES) {
        if (re.test(line)) {
          hits.push({ file: path.relative(abs, file), line: i + 1, rule, why, text: line.trim().slice(0, 200) });
          break; // one rule per line is enough to make Morty look
        }
      }
      if (hits.length >= MAX_HITS) break;
    }
    if (hits.length >= MAX_HITS) break;
  }
  return { ok: true, folder: abs, filesScanned: files.length, hits };
}

export function describeScan(r) {
  if (!r.ok) return `SCAN COULD NOT RUN: ${r.reason}`;
  if (!r.hits.length) return `SCAN: no risky patterns in ${r.filesScanned} file(s). This does NOT prove the code is safe — read the files that do network, file or install work and judge them yourself.`;
  const lines = [`SCAN: ${r.hits.length} place(s) to CHECK across ${r.filesScanned} file(s). Each is only a LEAD, not proof. For every one: open the file, read what reaches it, and decide if it is needed or malicious. A sink that runs data as code is a bug even if the sample data looks harmless — fix the sink, not just the sample.`];
  for (const h of r.hits) lines.push(`- ${h.file}:${h.line} [${h.rule}] ${h.why}\n    ${h.text}`);
  return lines.join("\n");
}

export const SCAN_TOOL = {
  type: "function",
  function: {
    name: "scan_code",
    description:
      "Scan a folder for the code patterns malware and backdoors use: running a string as code (eval/Function), running shell commands, curl-pipe-to-shell, unsafe deserialization, decoding hidden payloads, reading secrets, sending data out, and startup persistence. Returns every match with file, line and why it is risky. Use it FIRST when reviewing code for anything malicious, then open each hit and judge it. Finds the dangerous call even when the names around it are disguised.",
    parameters: {
      type: "object",
      properties: { folder: { type: "string", description: "The project folder to scan." } },
      required: ["folder"],
    },
  },
};
