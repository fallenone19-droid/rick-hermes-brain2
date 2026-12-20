// "Basic tools to be a normal AI assistant" (Michael, 2026-12-20): memory, reminders, web search, and attaching a
// real file to a chat reply. All four need no new npm dependency and no new credentials, unlike document-reading
// (needs a parser package — a first external dependency for this app) or sending texts/email (needs Michael to set
// up a real account) or image generation (needs a model on the 3090) — those are built separately.
import fs from "node:fs";
import { execFile } from "node:child_process";
import { saveMemory, listMemory, forgetMemory, createReminder, listReminders, cancelReminder } from "./assistant-memory.js";
import { saveChatFile } from "./chat-files.js";

const SSH_HOST = process.env.RICK_SECURITY_SSH_HOST || process.env.MORTY_SSH_HOST || "rick-3090";

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 60_000, maxBuffer: 20 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, stdout: String(stdout || ""), stderr: String(stderr || "") });
    });
  });
}
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

export const ASSISTANT_EXTRA_TOOLS = [
  {
    type: "function",
    function: {
      name: "save_memory",
      description: "Save a short fact or preference so it's remembered in future conversations too, not just this one (e.g. 'Michael's carrier is Verizon', 'he prefers Python for scripts').",
      parameters: { type: "object", properties: { content: { type: "string" } }, required: ["content"] },
    },
  },
  {
    type: "function",
    function: {
      name: "list_memory",
      description: "List everything saved with save_memory, newest first.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "forget_memory",
      description: "Delete one saved memory by its memoryId (from list_memory).",
      parameters: { type: "object", properties: { memoryId: { type: "string" } }, required: ["memoryId"] },
    },
  },
  {
    type: "function",
    function: {
      name: "create_reminder",
      description: "Remind Michael of something later. dueAt is an ISO 8601 timestamp (compute it from the current time given in your instructions, e.g. 'in 2 hours' or 'tomorrow at 9am').",
      parameters: {
        type: "object",
        properties: { message: { type: "string" }, dueAt: { type: "string", description: "ISO 8601 timestamp" } },
        required: ["message", "dueAt"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_reminders",
      description: "List pending reminders (optionally including already-sent ones).",
      parameters: { type: "object", properties: { includeSent: { type: "boolean" } } },
    },
  },
  {
    type: "function",
    function: {
      name: "cancel_reminder",
      description: "Cancel a pending reminder by its reminderId.",
      parameters: { type: "object", properties: { reminderId: { type: "string" } }, required: ["reminderId"] },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the web for something you don't already have a URL for (fetch_url needs a known URL; this finds one). Returns the top results (title, link, short snippet).",
      parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
    },
  },
  {
    type: "function",
    function: {
      name: "attach_file_to_chat",
      description:
        "Attach a real, downloadable file to your reply (what 'put it in the chat' / 'send me the file' actually needs — read_file only gets you the text, this gives Michael something to click and save). Reads the file from local or the 3090, then include the EXACT string this returns (a [[file:...|name]] token) verbatim in your next reply so it renders as a download.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          host: { type: "string", enum: ["local", "3090"] },
          name: { type: "string", description: "Display name with extension, e.g. 'calculator.py'. Defaults to the path's own file name." },
        },
        required: ["path"],
      },
    },
  },
];

async function webSearch(query) {
  const q = String(query || "").trim();
  if (!q) return "error: query is required";
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
  let html;
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(15_000),
    });
    html = await r.text();
  } catch (e) {
    return `error: search request failed (${e.message})`;
  }
  const results = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>(.*?)<\/a>/g;
  const strip = (s) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').trim();
  let m;
  while ((m = re.exec(html)) && results.length < 6) {
    let link = m[1];
    const uddgMatch = /[?&]uddg=([^&]+)/.exec(link);
    if (uddgMatch) link = decodeURIComponent(uddgMatch[1]);
    results.push(`- ${strip(m[2])}\n  ${link}\n  ${strip(m[3])}`);
  }
  if (!results.length) return `No results found for "${q}" (or the search page's HTML shape changed — try fetch_url on the DuckDuckGo URL directly to check).`;
  return results.join("\n\n");
}

async function attachFileToChat(args, ctx) {
  const a = args || {};
  if (typeof a.path !== "string" || !a.path) return "error: path is required";
  const host = a.host === "3090" ? "3090" : "local";
  const tenantBindKey = ctx?.tenantBindKey;
  if (!tenantBindKey) return "error: no tenant context for this chat — can't attach a file here";
  let buffer;
  if (host === "3090") {
    const r = await run("ssh", ["-o", "ConnectTimeout=8", "-o", "BatchMode=yes", SSH_HOST, `base64 -w0 -- ${shq(a.path)}`]);
    if (r.code !== 0) return `error: couldn't read that file on the 3090 (${(r.stderr || r.stdout).slice(0, 500)})`;
    try {
      buffer = Buffer.from(r.stdout.trim(), "base64");
    } catch (e) {
      return `error: couldn't decode file from the 3090 (${e.message})`;
    }
  } else {
    try {
      buffer = fs.readFileSync(a.path);
    } catch (e) {
      return `error: ${e.message}`;
    }
  }
  const name = (typeof a.name === "string" && a.name.trim()) || a.path.split(/[\\/]/).pop() || "file";
  try {
    const file = saveChatFile({ tenantBindKey, name, buffer });
    return `Attached. Put this exact token in your reply so Michael sees a real download link: [[file:${file.id}|${file.name}]]`;
  } catch (e) {
    const code = e?.code || e?.message || "unknown";
    return `error: couldn't attach that file (${code}) — common causes: an unsupported file extension, the file is empty, or it's over the size limit.`;
  }
}

/** ctx: { tenantBindKey } — needed by attach_file_to_chat and the memory/reminder tools. */
export async function executeAssistantExtraTool(name, args, ctx = {}) {
  const a = args && typeof args === "object" ? args : {};
  const tenantBindKey = ctx.tenantBindKey;
  try {
    if (name === "save_memory") {
      if (!tenantBindKey) return "error: no tenant context for this chat";
      const r = saveMemory(tenantBindKey, a.content);
      return `Saved (memoryId ${r.memoryId}).`;
    }
    if (name === "list_memory") {
      if (!tenantBindKey) return "error: no tenant context for this chat";
      const items = listMemory(tenantBindKey);
      if (!items.length) return "Nothing saved yet.";
      return items.map((m) => `${m.memoryId}: ${m.content} (${m.createdAt})`).join("\n");
    }
    if (name === "forget_memory") {
      if (!tenantBindKey) return "error: no tenant context for this chat";
      return forgetMemory(tenantBindKey, a.memoryId) ? "Forgotten." : "Nothing found with that memoryId.";
    }
    if (name === "create_reminder") {
      if (!tenantBindKey) return "error: no tenant context for this chat";
      const r = createReminder(tenantBindKey, a.message, a.dueAt);
      return `Reminder set for ${r.dueAt} (reminderId ${r.reminderId}).`;
    }
    if (name === "list_reminders") {
      if (!tenantBindKey) return "error: no tenant context for this chat";
      const items = listReminders(tenantBindKey, { includeSent: !!a.includeSent });
      if (!items.length) return "No reminders.";
      return items.map((r) => `${r.reminderId}: ${r.message} — due ${r.dueAt} [${r.status}]`).join("\n");
    }
    if (name === "cancel_reminder") {
      if (!tenantBindKey) return "error: no tenant context for this chat";
      return cancelReminder(tenantBindKey, a.reminderId) ? "Cancelled." : "Nothing pending found with that reminderId.";
    }
    if (name === "web_search") return await webSearch(a.query);
    if (name === "attach_file_to_chat") return await attachFileToChat(a, ctx);
    return `error: unknown tool "${name}"`;
  } catch (e) {
    return `error: ${String(e?.message || e).slice(0, 2000)}`;
  }
}
