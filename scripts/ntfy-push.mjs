/**
 * Plans phone alerts for approvals and urgent problems.
 * inApp plans stay on the phone and carry no Open link.
 * The ntfy publisher remains for the smoke. The phone watch does not call it.
 * The only ntfy action is Open. It never calls approve or deny, and it never carries a token.
 */
import { existsSync } from "node:fs";

const MIN = 60 * 1000;

export const NTFY_LIMITS = {
  identityMs: 15 * MIN,
  gatePostMs: 10 * MIN,
  approvedMergeMs: 15 * MIN,
  workerMs: 2 * 60 * MIN,
  quietMs: 3 * 60 * MIN,
  reminderMs: 30 * MIN,
  // One push per item, never repeated (Michael, 2026-10-18). The Approvals tab is where a waiting item stays visible.
  maxReminders: 0,
  ccStaleMs: 3 * MIN,
};

export function plainEnglishWhat(gate) {
  // The Supervisor's plain-English card leads: its colour and one plain sentence.
  const card = gate?.plain_summary;
  if (card && typeof card === "object" && card.what_it_does && ["GREEN", "AMBER", "RED"].includes(String(card.risk))) {
    const base = `[${card.risk}] ${String(card.what_it_does).trim()}`;
    return card.risk === "RED" && card.business_effect ? `${base} ${String(card.business_effect).trim()}` : base;
  }
  const action = String(gate?.requested_action || "");
  const title = String(gate?.pr_title || gate?.roadmap_item || "").trim();
  const short = title.length > 80 ? String(gate?.roadmap_item || "an item").trim() : title;
  if (gate?.pr_number) {
    return short ? `pull request ${gate.pr_number}, ${short}` : `pull request ${gate.pr_number}`;
  }
  if (gate?.spend_amount != null || /spend|payment/i.test(action)) {
    const amount = String(gate.spend_amount ?? gate.amount ?? "").trim();
    const shown = amount ? (amount.startsWith("$") ? amount : `$${amount}`) : "";
    const spendFor = String(gate.spend_for || short || "").trim();
    if (shown && spendFor) return `spending ${shown} for ${spendFor}`;
    if (shown) return `spending ${shown}`;
    return spendFor ? `a spend for ${spendFor}` : "a spend";
  }
  if (gate?.listing_name || /listing/i.test(action)) {
    return `the listing ${gate.listing_name || short || "Rick prepared"}`;
  }
  return short || "an item Rick prepared";
}

export function approvalText(gate, reminder = false) {
  const what = plainEnglishWhat(gate);
  return reminder
    ? `Still waiting. Rick needs you to approve: ${what}`
    : `Rick needs you to approve: ${what}`;
}

export function discordMessageUrl(guildId, channelId, messageId) {
  const guild = String(guildId || "");
  const channel = String(channelId || "");
  const message = String(messageId || "");
  if (!/^\d{5,22}$/.test(guild) || !/^\d{5,22}$/.test(channel) || !/^\d{5,22}$/.test(message)) {
    return "";
  }
  return `https://discord.com/channels/${guild}/${channel}/${message}`;
}

function isTailscaleHost(host) {
  const parts = String(host || "").split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return nums[0] === 100 && nums[1] >= 64 && nums[1] <= 127;
}

export function phoneApprovalsUrl(origin) {
  const raw = String(origin || "").trim();
  if (!raw) return "";
  let url;
  try {
    url = new URL(raw);
  } catch {
    return "";
  }
  const host = url.hostname.toLowerCase();
  const magicDns = url.protocol === "https:" && host.endsWith(".ts.net");
  const tailscaleIp = url.protocol === "http:" && isTailscaleHost(host) && url.port === "8788";
  if (!magicDns && !tailscaleIp) return "";
  if (url.username || url.password) return "";
  url.pathname = "/approvals";
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function openUrlForGate(gate, opts = {}) {
  const phone = phoneApprovalsUrl(opts.phoneOrigin);
  if (phone) return phone;
  return discordMessageUrl(opts.guildId, gate?.human_gate_channel_id, gate?.discord_message_id);
}

export function assertOpenActionOnly(action, publishToken = "") {
  if (!action || action.action !== "view" || action.label !== "Open") {
    throw new Error("NTFY_ACTION_NOT_OPEN");
  }
  if (action.method || action.headers || action.body) throw new Error("NTFY_ACTION_HAS_REQUEST");
  const url = new URL(action.url);
  const host = url.hostname.toLowerCase();
  const discord = host === "discord.com";
  const phone =
    url.pathname === "/approvals" &&
    ((url.protocol === "https:" && host.endsWith(".ts.net")) ||
      (url.protocol === "http:" && isTailscaleHost(host) && url.port === "8788"));
  if (!discord && !phone) throw new Error("NTFY_OPEN_HOST");
  if (url.search || url.hash) throw new Error("NTFY_QUERY");
  if (discord && !/^\/channels\/\d+\/\d+\/\d+$/.test(url.pathname)) throw new Error("NTFY_DISCORD_PATH");
  const blob = JSON.stringify(action);
  if (/\/approve|\/deny|token=|bearer /i.test(blob)) throw new Error("NTFY_ACTION_AUTHORIZES");
  if (publishToken && blob.includes(publishToken)) throw new Error("NTFY_TOKEN_IN_ACTION");
  return true;
}

export function buildNtfyMessage({ title, message, openUrl, publishToken = "" }) {
  const notice = {
    title: String(title || "Rick").slice(0, 200),
    message: String(message || ""),
    actions: [],
    actionsHeader: "",
  };
  if (openUrl) {
    const action = { action: "view", label: "Open", url: openUrl, clear: true };
    assertOpenActionOnly(action, publishToken);
    notice.actions = [action];
    notice.actionsHeader = `view, Open, ${openUrl}, clear=true`;
  }
  return notice;
}

export function emptyNtfyState() {
  return { approvals: {}, alerts: {}, queued: {}, morningDate: "", alertStreak: {}, clearStreak: {} };
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state || emptyNtfyState()));
}

function localParts(now, timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "numeric",
      hourCycle: "h23",
    }).formatToParts(now).map((part) => [part.type, part.value]),
  );
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  return {
    hour,
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function resolveWorkerJobsDir(env = process.env) {
  const candidates = [
    env.RICK_WORKER_JOBS_DIR,
    "/home/omni/rick-hermes-brain2/.hermes/development/worker-jobs",
    "\\\\wsl$\\Ubuntu\\home\\omni\\rick-hermes-brain2\\.hermes\\development\\worker-jobs",
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) return candidate;
    } catch {
      /* try the next path */
    }
  }
  return candidates[0] || "";
}

export function inPhoneQuietHours(now, timeZone = "America/New_York", endHour = 7, startHour = 22) {
  const { hour } = localParts(now, timeZone);
  return startHour > endHour ? hour >= startHour || hour < endHour : hour >= startHour && hour < endHour;
}

function hourInWindow(now, timeZone) {
  const { hour } = localParts(now, timeZone);
  return hour >= 8 && hour <= 22;
}

function sameLandedWork(left, right) {
  if (left?.pr_number != null && right?.pr_number != null && Number(left.pr_number) === Number(right.pr_number)) {
    return true;
  }
  if (left?.branch && right?.branch && left.branch === right.branch) return true;
  if (left?.task_id && right?.task_id && left.task_id === right.task_id) return true;
  return false;
}

function landedGateExists(gates, gate) {
  return (gates || []).some(
    (other) => String(other.status || "") === "CONSUMED" && sameLandedWork(other, gate),
  );
}

function ageMs(iso, now) {
  const t = new Date(iso || "").getTime();
  if (!Number.isFinite(t)) return 0;
  return now.getTime() - t;
}

export function detectProblems(snapshot, now, limits = NTFY_LIMITS) {
  const problems = [];
  // Discord is retired: no identity or "not posted to Discord" checks. A stale approval is re-gated by Rick itself, so
  // it is not an alert either; the new approval is what needs Michael (and a closed pull request never alerts).
  for (const gate of snapshot.gates || []) {
    const status = String(gate.status || "");
    if (status === "APPROVED" && ageMs(gate.approved_at, now) >= limits.approvedMergeMs) {
      problems.push({
        key: `approved-not-merged:${gate.pr_number ?? gate.gate_id}`,
        message: "An approved change has not merged for more than 15 minutes. Rick is retrying.",
        recovered: "",
      });
    }
  }
  for (const job of snapshot.jobs || []) {
    if (String(job.state) === "RUNNING" && ageMs(job.started_at, now) >= limits.workerMs) {
      problems.push({
        key: `worker-stuck:${job.worker_job_id}`,
        message: `A Cursor worker (${job.roadmap_item || "a job"}) has been running for more than 2 hours.`,
        recovered: "",
      });
    }
  }
  if (
    snapshot.lastActivityAt &&
    ageMs(snapshot.lastActivityAt, now) >= limits.quietMs &&
    hourInWindow(now, snapshot.timeZone)
  ) {
    problems.push({
      key: "no-activity",
      message: "Nothing has happened for 3 hours.",
      recovered: "",
    });
  }
  const ccAge = ageMs(snapshot.ccUpdatedAt, now);
  const ccDown = snapshot.ccListening === false || !snapshot.ccUpdatedAt || ccAge >= limits.ccStaleMs;
  if (ccDown) {
    problems.push({
      key: "cc-down",
      message: "Command Center is down. Rick keeps running; the PC screens may not load.",
      recovered: "",
    });
  }
  return problems;
}

function approvalMessageId(gate, snapshot) {
  if (snapshot.inApp === true) return `app:${gate.gate_id}`;
  return String(gate.discord_message_id || "");
}

function approvalNotice(gate, snapshot, reminder, publishToken) {
  const title = reminder ? "Rick still needs your approval" : "Rick needs your approval";
  const message = approvalText(gate, reminder);
  if (snapshot.inApp === true) {
    return { title, message, actions: [], actionsHeader: "" };
  }
  const openUrl = openUrlForGate(gate, snapshot);
  if (!openUrl) return null;
  return buildNtfyMessage({ title, message, openUrl, publishToken });
}

export function planNtfy(snapshot, state, now = new Date(), limits = NTFY_LIMITS) {
  const next = cloneState(state);
  if (!next.queued) next.queued = {};
  const sends = [];
  const token = snapshot.publishToken || "";
  const zone = snapshot.timeZone || "America/New_York";
  const quiet = inPhoneQuietHours(now, zone, snapshot.quietEndHour ?? 7, snapshot.quietStartHour ?? 22);
  const pending = (snapshot.gates || []).filter((gate) => {
    if (String(gate.status) !== "PENDING" || !gate.gate_id) return false;
    if (snapshot.inApp === true) return true;
    return Boolean(gate.discord_message_id);
  });
  // One row per approval, written the moment it waits. The phone side decides whether it buzzes: once per pull request,
  // never repeated, held for the morning summary at night.
  for (const gate of pending) {
    const messageId = approvalMessageId(gate, snapshot);
    if (!messageId) continue;
    if (next.approvals[gate.gate_id]?.messageId === messageId) continue;
    const built = approvalNotice(gate, snapshot, false, token);
    if (!built) continue;
    sends.push({ kind: "approval", key: gate.gate_id, ...built });
    next.approvals[gate.gate_id] = { messageId, reminders: 0, lastAt: now.toISOString() };
  }
  const problems = detectProblems(snapshot, now, limits);
  const openKeys = new Set(problems.map((p) => p.key));
  if (!next.alertStreak) next.alertStreak = {};
  if (!next.clearStreak) next.clearStreak = {};
  for (const problem of problems) {
    next.clearStreak[problem.key] = 0;
    next.alertStreak[problem.key] = (next.alertStreak[problem.key] || 0) + 1;
    const prev = next.alerts[problem.key];
    if (prev?.open) continue;
    if (next.alertStreak[problem.key] < 2) continue;
    sends.push({
      kind: "alert",
      key: problem.key,
      ...buildNtfyMessage({ title: "Rick", message: problem.message, publishToken: token }),
    });
    next.alerts[problem.key] = { open: true, sentAt: now.toISOString() };
  }
  if (!quiet) {
    for (const [key, prev] of Object.entries(next.alerts)) {
      if (!prev?.open || openKeys.has(key)) continue;
      next.alertStreak[key] = 0;
      next.clearStreak[key] = (next.clearStreak[key] || 0) + 1;
      if (next.clearStreak[key] < 2) continue;
      // The problem cleared: its row goes quietly (no "recovered" row, no second buzz).
      sends.push({ kind: "resolve", id: `alert:${key}` });
      next.alerts[key] = { open: false, sentAt: now.toISOString() };
    }
  }
  return { sends, state: next };
}

export async function publishNtfy(notice, env, fetchImpl = globalThis.fetch) {
  const topic = String(env.RICK_NTFY_TOPIC || "").trim();
  if (!topic) return { ok: false, reason: "NTFY_NOT_CONFIGURED" };
  const server = String(env.RICK_NTFY_SERVER || "https://ntfy.sh").replace(/\/$/, "");
  const headers = {
    Title: notice.title,
    Priority: notice.priority || (notice.title.includes("alert") ? "urgent" : "high"),
    Tags: "rick",
    "Content-Type": "text/plain",
  };
  if (notice.actionsHeader) headers.Actions = notice.actionsHeader;
  if (env.RICK_NTFY_TOKEN) headers.Authorization = `Bearer ${env.RICK_NTFY_TOKEN}`;
  // A failed or slow alert must never crash the caller (it once aborted a whole doctor pass:
  // "TypeError: fetch failed"). Limit the wait and report the plain reason instead of throwing.
  const timeoutMs = Number(env.RICK_NTFY_TIMEOUT_MS) || 10000;
  // An explicit, referenced timer (AbortSignal.timeout is unreferenced and cannot keep a script alive).
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("ntfy timeout", "TimeoutError")), timeoutMs);
  try {
    const res = await fetchImpl(`${server}/${encodeURIComponent(topic)}`, {
      method: "POST",
      headers,
      body: notice.message,
      signal: controller.signal,
    });
    return { ok: Boolean(res.ok), status: res.status, reason: res.ok ? "SENT" : `HTTP_${res.status}` };
  } catch (error) {
    const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
    const reason = name === "TimeoutError" || name === "AbortError" ? "NTFY_TIMEOUT" : "NTFY_NETWORK_ERROR";
    return { ok: false, status: 0, reason };
  } finally {
    clearTimeout(timer);
  }
}

export function buildTestPush(publishToken = "") {
  return buildNtfyMessage({
    title: "Rick test",
    message: "Rick test: phone alerts are working. No approval is attached.",
    publishToken,
  });
}
