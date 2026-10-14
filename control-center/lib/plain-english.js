/**
 * Plain English for every page. Michael is a business owner, not a developer, so a machine code such as
 * NOT_AUTHORIZED, WAITING_FOR_HUMAN or BLOCKED_DEPENDENCY must never be the thing he reads.
 *
 *  - plainenglishHtml() rewrites the TEXT of a page (never attributes, links, forms, scripts, code or anything inside a
 *    folded <details>), so the page keeps working and the raw words are still one click away.
 *  - Technical pages (troubleshooting, raw evidence) open with a plain "what is this / do I need to act" card and keep
 *    the full original underneath a "Technical details" fold.
 */
import { plainCode, plainText } from "./approval-words.js";

/** One-word statuses that appear on their own in a table cell or badge. */
const STATUS_WORDS = {
  READY: "Ready",
  RUNNING: "Running",
  STOPPED: "Stopped",
  FAILED: "Failed",
  UNSUPPORTED: "Not supported",
  UNKNOWN: "Unknown",
  UNAVAILABLE: "Not available",
  UNSET: "Not set",
  PENDING: "Waiting",
  BLOCKED: "Blocked",
  ESCALATED: "Needs you",
  PARKED: "Paused",
  DONE: "Done",
  OK: "OK",
  BACKLOG: "Backlog",
  WORKING: "Working",
  REVIEW: "In review",
  CANCELLED: "Cancelled",
};

const MORE_WORDS = {
  ACTIVE_VERIFIED_CURRENT: "Up to date",
  NEEDS_ACTIVATION: "Needs to be switched on",
  CURRENT: "Up to date",
  LISTENER_UP: "Running",
  WORKERS_OK: "Workers are fine",
  POLL_FRESH: "Checked recently",
  SYNC_CURRENT: "Installed and up to date",
  DISCORD_CURRENT: "Discord is up to date",
  NO_DATA: "No data yet",
  NOT_AVAILABLE: "Not available yet",
  NOT_CONNECTED: "Not connected yet",
  MANUAL_ONLY: "Tracked by hand",
  WAITING_FOR_HUMAN: "Waiting for you",
  WAITING_FOR_YOU: "Waiting for you",
  WAITING_FOR_HUMAN_CONFIGURATION: "Waiting for you to set it up",
  BLOCKED_DEPENDENCY: "Waiting on another task",
  RECONCILE_REQUIRED: "Needs a check",
  LAUNCH_FAILURE: "Could not start",
  LAUNCH_FA: "Could not start",
  RUNNING_OVER_90_MIN: "Running for over 90 minutes",
  HTTP_400: "The service refused the request",
  READY_TO_POST: "Ready to post",
  LAND_ON_MAIN: "Put into the live code",
  PR_MERGE: "Putting a change into the live code",
  REQUIRES_GATE: "Needs your approval",
  MERGE_AUTHORIZED: "Allowed to put changes into the live code",
  ORCHESTRATOR_AI: "Rick (the coordinator)",
  BUILD_ONLY: "Builds things, nothing else",
  DECISION_D_NOT_AUTHORIZED: "The live-money decision has not been approved",
  LIVE_AUTHORITY_DECISION_D: "The live-money decision",
  BOG_CLOSED: "Business actions are locked",
  NOT_AUTHORIZED: "Not allowed yet",
  TENANT_ISOLATION_VERIFIED: "Customer separation checked",
  TENANT_ISOLATION_NOT_VERIFIED: "Customer separation not checked yet",
  LEGACY_SHARED_UNSCOPED: "Older shared history",
  LEGACY_UNBOUND: "Older history",
  HOURLY_UNATTENDED_POLLING: "Hourly automatic checking",
  HOURLY_POLLING_OFF: "Hourly checking is off",
  EVIDENCE_MUTATION: "Changing saved evidence",
  DURABLE_EVIDENCE: "Saved evidence",
  MULTI_AGENT_SYSTEM_COMPLETION: "Finishing the agent team",
  MULTI_AGENT_SYSTEM_COMPLETION_STARTED: "Started finishing the agent team",
  MULTI_AGENT_SYSTEM_COMPLETION_FINALIZATION: "Final step of finishing the agent team",
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES: "An install by itself can mark Discord up to date",
  FORECAST_PRESENTED_AS_GUARANTEE: "A forecast shown as a promise",
  REPORT_SNAPSHOT_OVERRIDES_LIVE_CANON: "A saved report overrides the live numbers",
  INCOME_SOURCE: "Where the income came from",
  INCOME_OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION: "Finding opportunities lets Rick act on them",
  INCOME_OPPORTUNITY_WEEKLY_ENABLED: "Weekly opportunity search is on",
  OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY: "Adding an opportunity lets Rick act on it",
  OPPORTUNITY_INTAKE_CREATED: "Opportunity added",
  LOGIN_OK: "Signed in",
  WAKE_CLAIMED: "Rick picked up a wake-up call",
  WAKE_STARTED: "Rick started a wake-up task",
  WAKE_COMPLETED: "Rick finished a wake-up task",
  WAKE_PROJECTED: "Rick planned a wake-up task",
  WAKE_RECONCILE_PASS: "Wake-up check passed",
  NIGHT_SHIFT_MERGE: "Night shift change put into the live code",
  NTFY_PUBLISH: "Phone alert sent",
  APP_ALERT_WATCH: "Watching for app alerts",
  PHONE_ALERT_WATCH: "Watching for phone alerts",
  AUTO_DISPATCH: "Automatic hand-off of approved changes",
  AUTO_DISPATCH_DETAIL: "Details of the automatic hand-off",
  GATE_AUTO_DISPATCH_EXIT: "Automatic hand-off finished",
  LOOP_DOCTOR_ONCE: "Rick's loop check ran",
  POLL_HEARTBEAT: "Approval check is alive",
  RICK_GATES_REF_POLL: "Approval check",
  RUNTIME_STATUS: "Install status",
  NO_PENDING_GATE_READY: "Nothing waiting for approval",
  PASS_NOTHING_PENDING: "Passed, nothing waiting",
  LEDGER_REDIRECTED: "Task list location corrected",
  RUN_OPP_COLLECT: "Collecting opportunities",
  SYNC_RECOVERY_RERUN: "Install repair, run again",
  LIVE_PROJECTION: "Live view of the numbers",
};

/** Names of settings or secrets are shown on purpose (they are what to set); leave them exactly as they are. */
const SETTING_NAME = /(?:_KEY|_TOKEN|_ID|_SECRET|_HOME|_PATH|_ENABLED|_DISABLED)$/;

export function plainWord(code) {
  const raw = String(code || "").trim();
  return MORE_WORDS[raw] || STATUS_WORDS[raw] || plainCode(raw);
}

/** A worker's stored error is a JSON blob; say in one sentence what happened. */
export function plainWorkerNote(error) {
  const raw = String(error ?? "").trim();
  if (!raw) return "—";
  let data = null;
  if (raw.startsWith("{")) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }
  const msg = String((data && (data.error_message || data.summary || data.message)) || raw);
  let out;
  if (/hard limit|spend(ing)? limit|remaining until/i.test(msg)) out = "Cursor had run out of spending allowance.";
  else if (/not available or invalid|model .* not/i.test(msg)) out = "The chosen AI model was not available.";
  else if (/closed after repeated publish failures/i.test(msg)) out = msg.replace(/^./, (c) => c.toUpperCase()).replace(/\.?$/, ".");
  else out = msg.length > 160 ? `${msg.slice(0, 157)}…` : msg;
  const why = data && data.fallback_reason ? plainWord(String(data.fallback_reason)) : "";
  return why && !out.includes(why) ? `${out} (${why.toLowerCase()})` : out;
}

const CAPS_TOKEN = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b(?!=)/g;
const FLAG = /\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+) ?= ?(YES|NO)\b/g;
const SKIP_TAGS = new Set(["script", "style", "pre", "code", "textarea", "select", "option", "details", "a", "button", "title", "svg"]);

const SPACED = [
  [/requires INCOME_OPPORTUNITY_WEEKLY_ENABLED=1 or force from this page/g, "needs the weekly search switched on, or use the force button on this page"],
  [/has been ([A-Z]+) for (\d+) min \(limit (\d+)\)/g, (_m, st, n, lim) => `has been ${plainWord(st).toLowerCase()} for ${n} minutes (it should be under ${lim})`],
  [/Next: refresh the gate on top of main \((\w+)\)/g, (_m, who) => `Next step (${who[0].toUpperCase()}${who.slice(1)} does it): refresh the approval so it sits on the latest code`],
  [/Next: start a worker on it \((\w+)\)/g, (_m, who) => `Next step (${who[0].toUpperCase()}${who.slice(1)} does it): start a worker on it`],
  [/Phase 9 Opportunity Engine · [^<]*/g, "Rick's weekly search for money-making ideas. It only suggests ideas to you; it never spends or publishes anything."],
  [/Ranked heuristic pool · top 3 proposed to Michael each scan · approve one at a time to create an income experiment with budget and check date\. [^<]*/g, "Each week Rick ranks the ideas he found and suggests the best three. You approve one at a time, and each approval starts a small income experiment with a budget and a check date."],
  [/Durable SQLite tasks\. Planned · Active · Waiting · Completed — no second authority system\./g, "Your task list: planned, active, waiting and completed."],
  [/Sensitive language auto-routes to REQUIRES APPROVAL \/ WAITING FOR YOU\. Creating a task does not grant spend\/publish\./g, "Anything that sounds like spending or publishing automatically waits for your approval. Creating a task never lets Rick spend or publish."],
  [/\bREQUIRES APPROVAL\b/g, "Needs your approval"],
  [/\bWAITING FOR YOU\b/g, "Waiting for you"],
  [/Create SQLite project/g, "Create project"],
  [/Distinguish RECOMMENDED vs AUTHORIZED/g, "Suggestions are kept separate from approved actions"],
  [/Set a goal to guide ALLOWED prioritization only/g, "A goal only helps Rick choose what to work on first"],
  [/Grants spend\? false/g, "Can it spend money? No"],
  [/\bREGISTERED\b/g, "Ready"],
  [/\bNOT CONNECTED\b/g, "Not connected yet"],
  [/\bNO DATA\b/g, "No data yet"],
  [/\bHUMAN CONFIGURATION REQUIRED\b/g, "Needs you to set it up"],
  [/\bSSR command shell · Electron compatible\b/g, "The main control screen"],
  [/Provider capability matrix · fake data = NO · estimated→actual = false · pending→actual = false · MANUAL≠verified = NO/g, "Where each income source stands. Only real numbers are shown; nothing is estimated or made up."],
  [/Hermes \/ Ollama Cloud · model status on Home/g, "Rick's chat brain (its status is on Home)"],
  [/(\d+) permanent specialists · single Multi-AI runtime/g, "$1 specialist helpers working as one team"],
  [/Progress uses settled only \(YES\)\.[^<]*/g, "Progress counts only money that has actually arrived. Setting a goal never lets Rick spend or publish anything."],
  [/authority from chat = NO/g, "chatting can't approve spending or publishing"],
  [/Snapshot is historical evidence only \([^)]*\)\./g, "A saved report is only a record of that day; it never changes the live numbers."],
];

function words(text) {
  let out = text;
  for (const [re, to] of SPACED) out = out.replace(re, to);
  out = out.replace(/^\s*([A-Z]{4,})\s*$/, (m, w) => (STATUS_WORDS[w] ? m.replace(w, STATUS_WORDS[w]) : m));
  out = out.replace(FLAG, (_m, name, yn) => `${plainWord(name)}: ${yn === "YES" ? "yes" : "no"}`);
  out = out.replace(CAPS_TOKEN, (tok) => (SETTING_NAME.test(tok) ? tok : plainWord(tok)));
  return plainText(out);
}

/** Rewrites the text between tags. Skips anything inside code, links, forms controls and folded details. */
export function plainEnglishHtml(html) {
  const parts = String(html ?? "").split(/(<[^>]*>)/);
  const stack = [];
  let skip = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith("<")) {
      const m = p.match(/^<(\/?)([a-zA-Z][a-zA-Z0-9]*)/);
      if (!m) continue;
      const tag = m[2].toLowerCase();
      if (!SKIP_TAGS.has(tag)) continue;
      if (m[1]) {
        const at = stack.lastIndexOf(tag);
        if (at >= 0) {
          skip -= stack.length - at;
          stack.length = at;
        }
      } else if (!/\/>$/.test(p)) {
        stack.push(tag);
        skip += 1;
      }
    } else if (!skip && p.trim()) {
      parts[i] = words(p);
    }
  }
  return parts.join("");
}

/** Pages that exist for troubleshooting. They open with a plain card and keep the raw page under a fold. */
export const TECHNICAL_PAGES = {
  "/runtime-sync": "Lab Equipment shows which parts of Rick are installed and up to date on this PC. It is for troubleshooting.",
  "/system/sync": "Sync & Repair shows whether the latest version of Rick has been installed on this PC, and lets you repair it. It is for troubleshooting.",
  "/evidence": "Evidence is the saved record of what Rick checked and decided, kept so it can be looked back at. It is for auditing.",
  "/ops": "Live Ops shows what the loop controller is doing right now. It is for troubleshooting.",
  "/human-gate-policy": "This page lists which kinds of action Rick may do alone and which always need your approval. It is a reference.",
  "/logs": "Logs are a history of what happened, newest first. They are for troubleshooting.",
};

const OPEN_BY_DEFAULT = new Set(["/system/sync"]); // it has the repair buttons; do not hide them

export function technicalPageHtml(path, body, title = "") {
  const intro = TECHNICAL_PAGES[path];
  if (!intro) return body;
  return `${title ? `<h1>${title}</h1>` : ""}<section class="dash-card plain-card"><h2>What is this page?</h2><p>${intro}</p><p>Nothing here needs your action unless the <a href="/health">Health</a> page says something is wrong.</p></section>
<details class="tech-details"${OPEN_BY_DEFAULT.has(path) ? " open" : ""}><summary>Technical details</summary>${body}</details>`;
}

/** Pages that already speak plain English or must keep their exact text. */
const LEAVE_ALONE = ["/approvals", "/multi-ai", "/chat"];

export function plainPageBody(path, body, title = "") {
  if (LEAVE_ALONE.some((p) => path === p || path.startsWith(`${p}/`))) return body;
  const base = Object.keys(TECHNICAL_PAGES).find((p) => path === p || path.startsWith(`${p}/`));
  // The plain card is rewritten; the folded technical details keep the original words on purpose.
  return plainEnglishHtml(base && path === base ? technicalPageHtml(base, body, String(title).replace(/[<>&]/g, "")) : body);
}
