/**
 * Versioned JSON API for the Rick phone app.
 * Auth is a bearer session. The same gate file and the same wake path as the web Approve.
 */
import { readPause, writePause } from "./rick-pause.js";
import { budgetHermesHome, buildBudgetView, saveBudgetReading } from "./budget-view.js";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { send, readBody } from "./http.js";
import { tryLogin, issueAppToken, sessionFromRequest } from "./auth.js";
import { approverActorFromCcSession } from "./approval-security-integrity.js";
import {
  decideDiscordGate,
  listDiscordGateRecords,
  listPendingMichaelGates,
  discordGateToAttentionItem,
  PRODUCTION_MERGE_SCOPE,
  VERIFIED_APPROVALS_CHANNEL_ID,
} from "./discord-gate-inbox.js";
import { plainCardText, shortTitle } from "./plain-card-view.js";
import { approveNightShiftBulk, currentNightShiftReport } from "./night-shift-batch.js";
import { readKillSwitch, killSwitchSince, writeKillSwitch } from "./kill-switch.js";
import { writeAudit } from "./audit.js";
import { listChatMessages } from "./rick-chat.js";
import { resolveActiveUserThread, LEGACY_TENANT_BIND_KEY } from "./chat-threads.js";
import { listJobs, getJob, listJobNotes } from "./chat-jobs.js";
import { gateIdInAlert, readAppAlertRows, readPushState, shapeAppAlert, writePushState } from "./app-alerts.js";
import { applyPushPolicy } from "./phone-push.js";
import { queueTestAlert, recordPhoneSeen, saveAppReport } from "./app-reports.js";
import { rightNowPayload } from "./right-now.js";

export const APP_API_VERSION = 1;

function json(res, status, body) {
  send(res, status, body);
}

function mirrorFile(env) {
  if (env.RICK_LINUX_MIRROR_SNAPSHOT) return env.RICK_LINUX_MIRROR_SNAPSHOT;
  const hermes = env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "");
  return hermes ? path.join(hermes, "rick-linux-mirror", "SNAPSHOT.json") : "";
}

function readSnapshot(env) {
  try {
    return JSON.parse(readFileSync(mirrorFile(env), "utf8"));
  } catch {
    return null;
  }
}

function plainJob(job) {
  if (!job) return "Nothing is running.";
  const name = String(job.roadmap_item || "work").replace(/-/g, " ");
  if (job.state === "RUNNING" || job.state === "LAUNCHING" || job.state === "QUEUED") return `${name} is running.`;
  return `${name} is ${String(job.state || "idle").toLowerCase()}.`;
}

export function homePayload(env = process.env) {
  const snap = readSnapshot(env);
  const jobs = Array.isArray(snap?.jobs) ? snap.jobs : [];
  const running = jobs.find((job) => ["RUNNING", "LAUNCHING", "QUEUED"].includes(job.state));
  const queued = jobs.find((job) => job.state === "READY" || job.state === "QUEUED");
  const last = jobs.find((job) => job.state === "SUCCEEDED" && job.finished_at);
  const pending = listPendingMichaelGates(env);
  const workerRunning = Boolean(running);
  const gateWaiting = pending.length > 0;
  const queueEmpty = !queued && !running;
  // Michael's pause switch (RICK_PAUSE.json): no new workers start. Said on the phone in the fields the app already shows (no app change needed).
  const pause = readPause(env);
  const stopped = readKillSwitch(env);
  const invariant = workerRunning || gateWaiting || queueEmpty || pause.paused || stopped;
  // One plain state for the phone's Home: stopped (the STOP button: everything ended), paused (the gentle switch: running jobs finish) or running.
  const runState = stopped ? "stopped" : pause.paused ? "paused" : "running";
  return {
    needsYou: pending.length,
    needsYouTitles: pending.slice(0, 2).map((g) => plainRoadmapItem(g.roadmap_item)),
    state: runState,
    stateWhy: stopped ? "You pressed Stop. Every worker was ended, nothing is launching, posting or spending. Nothing is lost: the queue is kept." : pause.paused ? `Paused: ${pause.reason}. The running job finishes, then nothing new starts.` : "",
    stateSince: stopped ? killSwitchSince(env) : pause.paused ? pause.since : "",
    version: APP_API_VERSION,
    worker: plainJob(running),
    nextTask: pause.paused ? `Workers are paused: ${pause.reason}. No new work starts.` : queued ? plainJob(queued) : "Nothing is queued.",
    lastLand: last
      ? `${String(last.roadmap_item || "work").replace(/-/g, " ")} landed.`
      : snap?.handoff?.pr
        ? `Pull request ${snap.handoff.pr} is the latest recorded land.`
        : "No land is recorded yet.",
    invariantOk: invariant,
    invariant: pause.paused
      ? `Workers are paused on purpose (${pause.reason}). Rick still checks, inspects and lands what you approve.`
      : invariant
      ? "The loop is healthy. A worker is running, a gate is waiting, or the queue is empty."
      : "The loop is stuck. Nothing is running and nothing is waiting on you.",
    killSwitch: stopped ? "stopped" : "running",
    spend: budgetLines(env).join("\n"),
    budgetPill: buildBudgetView(budgetHermesHome(env), new Date(), env).pill,
  };
}

/** One plain line per service for the phone's older Home text: what is used and when it was last read. Display only. */
function budgetLines(env) {
  const view = buildBudgetView(budgetHermesHome(env), new Date(), env);
  return view.services.map((s) => `${s.title}: ${s.rows.map((r) => `${r.label} ${r.text}`).join(", ")}${s.reading?.live ? "" : s.reading ? ` (last reading ${s.reading.label})` : " (no reading yet)"}`);
}

const APPROVAL_HISTORY_STATUSES = new Set(["PENDING", "APPROVED", "CONSUMED", "STALE"]);
// By default the phone list shows only live approvals (waiting for Michael). Everything else is History.
const APPROVAL_LIVE_STATUSES = new Set(["PENDING"]);
const RISK_DOT = { GREEN: "🟢", AMBER: "🟡", RED: "🔴" };

function plainRoadmapItem(value) {
  const words = String(value || "work").replace(/-/g, " ").trim();
  return words || "work";
}

function isProductionMergeGate(gate) {
  return (
    gate.human_gate_channel_id === VERIFIED_APPROVALS_CHANNEL_ID &&
    gate.human_gate_channel_verified === true &&
    gate.scope === PRODUCTION_MERGE_SCOPE
  );
}

function gateReplacesEarlier(gate, allGates) {
  if (gate.approval_carried_from) return true;
  const pr = gate.pr_number;
  if (!pr) return false;
  const created = String(gate.created_at || "");
  return allGates.some((other) => {
    if (other.gate_id === gate.gate_id) return false;
    if (other.pr_number !== pr) return false;
    if (String(other.status || "").toUpperCase() !== "STALE") return false;
    return String(other.created_at || "") < created;
  });
}

export function approvalCards(env = process.env, opts = {}) {
  const listed = opts.history ? APPROVAL_HISTORY_STATUSES : APPROVAL_LIVE_STATUSES;
  const records = listDiscordGateRecords(env);
  const allGates = records.map((row) => row.gate);
  const cards = [];
  for (const gate of allGates) {
    const status = String(gate.status || "").toUpperCase();
    if (!listed.has(status) || !isProductionMergeGate(gate)) continue;
    const item = discordGateToAttentionItem(gate);
    const plain = item.plainCard;
    const technical = `${item.whatRickWants} ${item.willHappen} ${item.willNotHappen}`.replace(/\s+/g, " ").trim();
    cards.push({
      gateId: gate.gate_id,
      // The phone app shows title and body as they are, so they lead with the plain card.
      // A colour dot (not the colour word) leads the title; the word appears once, in the body's Risk line.
      title: plain ? `${RISK_DOT[plain.risk] || ""} ${item.header}`.trim() : item.header,
      body: plain ? `${plainCardText(plain)}\n\nDetails\n${item.technicalWhat}. ${technical}` : technical,
      risk: plain ? plain.risk : null,
      plain: plain ? { whatItDoes: plain.what_it_does, whyItMatters: plain.why_it_matters, riskReason: plain.risk_reason, whatChanges: plain.what_changes, whatCouldGoWrong: plain.what_could_go_wrong, howToUndo: plain.how_to_undo, businessEffect: plain.business_effect || null } : null,
      status,
      prNumber: gate.pr_number ?? null,
      taskName: plainRoadmapItem(gate.roadmap_item),
      shortTitle: shortTitle(gate.roadmap_item),
      builtBy: item.builtBy,
      header: item.header,
      createdAt: gate.created_at || null,
      approvedAt: gate.approved_at || null,
      consumedAt: gate.consumed_at || null,
      replacesEarlier: gateReplacesEarlier(gate, allGates),
      canDecide: item.actionable === true,
    });
  }
  cards.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  return cards;
}

/**
 * Only via=list (the Alerts list) gets the silent rows. Every other check (the phone's watcher, its 15-minute job, "Check now", the test
 * button, and the installed app's own Alerts tab, which cannot be told apart from "Check now") gets only what may buzz the phone,
 * so a silent row can never be posted as a notification.
 */
const FULL_LIST_VIA = "list";

export function appAlerts(env = process.env, opts = {}) {
  const alerts = [];
  const seen = new Set();
  const push = (row) => {
    const shaped = shapeAppAlert(row);
    if (!shaped || seen.has(shaped.id)) return;
    seen.add(shaped.id);
    alerts.push(shaped);
  };
  if (readKillSwitch(env)) {
    push({
      id: "kill",
      kind: "stop",
      title: "Rick is stopped",
      body: "Press Start again on Home when you are ready.",
      screen: "Home",
      revision: "kill",
    });
  }
  for (const row of readAppAlertRows(env)) push(row);
  const covered = new Set(alerts.map((row) => gateIdInAlert(row.id)).filter(Boolean));
  for (const card of approvalCards(env)) {
    if (!card.canDecide) continue;
    if (covered.has(card.gateId)) continue;
    push({
      id: card.gateId,
      kind: "approval",
      title: "Needs your approval",
      body: card.title,
      screen: "Approvals",
      at: card.createdAt || null,
      revision: card.gateId,
    });
  }
  const pendingGates = new Map();
  for (const card of approvalCards(env)) if (card.canDecide) pendingGates.set(card.gateId, card.prNumber ?? null);
  const now = opts.now instanceof Date ? opts.now : new Date();
  const decided = applyPushPolicy(alerts, { pendingGates }, readPushState(env), now);
  writePushState(decided.state, env);
  const shown = String(opts.via || "") === FULL_LIST_VIA ? decided.rows : decided.rows.filter((row) => row.push);
  if (!shown.length) {
    shown.push({
      id: "quiet",
      kind: "quiet",
      title: "Nothing waiting",
      body: "No approval and no stop.",
      screen: "Alerts",
      at: null,
      revision: "quiet",
      push: false,
    });
  }
  return shown;
}

export function releaseDir(env = process.env) {
  if (env.RICK_APP_RELEASE_DIR) return path.resolve(env.RICK_APP_RELEASE_DIR);
  const hermes =
    env.HERMES_HOME || (env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "hermes") : "");
  return hermes ? path.join(hermes, "rick-android-release") : "";
}

export function updateOffer(installedCode, env = process.env) {
  const dir = releaseDir(env);
  const installed = Number(installedCode || 0);
  if (!dir || !existsSync(dir)) {
    return { version: APP_API_VERSION, updateAvailable: false };
  }
  let best = null;
  for (const name of readdirSync(dir)) {
    const match = /^Rick-(\d+)\.apk$/.exec(name);
    if (!match) continue;
    const versionCode = Number(match[1]);
    if (!best || versionCode > best.versionCode) {
      const file = path.join(dir, name);
      const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
      best = { versionCode, file, sha256, name };
    }
  }
  if (!best || best.versionCode <= installed) {
    return { version: APP_API_VERSION, updateAvailable: false, installedCode: installed };
  }
  return {
    version: APP_API_VERSION,
    updateAvailable: true,
    versionCode: best.versionCode,
    versionName: String(best.versionCode),
    sha256: best.sha256,
    path: `/api/app/v1/releases/${best.name}`,
  };
}

export async function handleAppApi(req, res, ctx) {
  const { p, method } = ctx;
  if (!p.startsWith("/api/app/v1")) return false;
  const env = process.env;

  if (p === "/api/app/v1/login" && method === "POST") {
    const body = await readBody(req);
    const login = tryLogin(req, res, body.password, {});
    if (!login.ok) {
      json(res, 401, { ok: false, reason: "The password did not match." });
      return true;
    }
    const issued = issueAppToken(req, {});
    json(res, 200, {
      ok: true,
      token: issued.token,
      expiresAt: issued.expiresAt,
      version: APP_API_VERSION,
    });
    return true;
  }

  const session = sessionFromRequest(req);
  if (!session) {
    json(res, 401, { ok: false, reason: "Sign in again." });
    return true;
  }

  if (p === "/api/app/v1/right-now" && method === "GET") {
    json(res, 200, { ok: true, ...rightNowPayload(env) });
    return true;
  }
  if (p === "/api/app/v1/home" && method === "GET") {
    json(res, 200, homePayload(env));
    return true;
  }
  if (p === "/api/app/v1/approvals" && method === "GET") {
    const history = new URL(req.url || "/", "http://local").searchParams.get("history") === "1";
    json(res, 200, { version: APP_API_VERSION, history, approvals: approvalCards(env, { history }) });
    return true;
  }
  const decision = p.match(/^\/api\/app\/v1\/approvals\/(dhg_[a-f0-9]+)$/);
  if (decision && method === "POST") {
    const body = await readBody(req);
    const result = decideDiscordGate({
      gateId: decision[1],
      decision: body.decision,
      actor: approverActorFromCcSession(session),
      env,
    });
    if (!result.ok) {
      json(res, 400, { ok: false, reason: "That gate could not be decided." });
      return true;
    }
    json(res, 200, { ok: true, gateId: result.gateId, status: result.status });
    return true;
  }
  if (p === "/api/app/v1/night-shift" && method === "GET") {
    const report = currentNightShiftReport(env);
    json(res, 200, {
      version: APP_API_VERSION,
      enabled: report.enabled,
      headline: report.headline,
      counts: report.counts,
      bulkCount: report.bulkIds.length,
      launches: report.launches,
      michaelTime: report.michaelTime ? { today: report.michaelTime.today, yesterday: report.michaelTime.yesterday, avg7: report.michaelTime.avg7 } : null,
      failures: report.failures.map((f) => ({ item: f.roadmapItem, reason: f.reason })),
      items: report.items.map((i) => ({ gateId: i.gateId, title: i.card ? i.card.what_it_does : null, risk: i.risk, status: i.status, inBulk: i.inBulk })),
    });
    return true;
  }
  if (p === "/api/app/v1/night-shift/approve-bulk" && method === "POST") {
    const out = approveNightShiftBulk({ env, actor: approverActorFromCcSession(session) });
    json(res, 200, { ok: true, approved: out.approved, refused: out.results.filter((r) => !r.ok).length, redLeft: out.skippedRed });
    return true;
  }
  if (p === "/api/app/v1/kill-switch" && method === "GET") {
    const stopped = readKillSwitch(env);
    json(res, 200, {
      version: APP_API_VERSION,
      stopped,
      since: stopped ? killSwitchSince(env) : "",
      label: stopped ? "Rick is stopped." : "Rick is running.",
    });
    return true;
  }
  if (p === "/api/app/v1/kill-switch" && method === "POST") {
    const body = await readBody(req);
    const stopped = body.stopped === true;
    writeKillSwitch(stopped, env);
    writeAudit({
      actor: "michael",
      action: stopped ? "KILL_SWITCH_ON" : "KILL_SWITCH_OFF",
      ip: "app",
    });
    json(res, 200, { ok: true, stopped, label: stopped ? "Rick is stopped." : "Rick is running." });
    return true;
  }
  if (p === "/api/app/v1/pause" && method === "GET") {
    const pause = readPause(env);
    json(res, 200, { version: APP_API_VERSION, paused: pause.paused, reason: pause.reason, since: pause.since, label: pause.paused ? "Rick is paused." : "Rick is not paused." });
    return true;
  }
  if (p === "/api/app/v1/pause" && method === "POST") {
    // The gentle switch (RICK_PAUSE.json): running jobs finish, nothing new starts. The STOP button is /kill-switch.
    const body = await readBody(req);
    const paused = body.paused === true;
    const next = writePause({ paused, reason: paused ? "Paused from the phone" : "" }, env);
    writeAudit({ actor: "michael", action: paused ? "PAUSE_ON" : "PAUSE_OFF", ip: "app" });
    json(res, 200, { ok: true, paused: next.paused, reason: next.reason, label: next.paused ? "Rick is paused." : "Rick is not paused." });
    return true;
  }
  if (p === "/api/app/v1/budget" && method === "GET") {
    json(res, 200, { version: APP_API_VERSION, ...buildBudgetView(budgetHermesHome(env), new Date(), env) });
    return true;
  }
  if (p === "/api/app/v1/budget/reading" && method === "POST") {
    const body = await readBody(req);
    const service = String(body.service || "");
    const saved = saveBudgetReading(budgetHermesHome(env), service, body.values, new Date());
    if (!saved.ok) {
      json(res, 400, { ok: false, error: saved.error, reason: saved.error });
      return true;
    }
    writeAudit({ actor: "michael", action: "BUDGET_READING", detail: service, ip: "app" });
    json(res, 200, { ok: true, version: APP_API_VERSION, ...buildBudgetView(budgetHermesHome(env), new Date(), env) });
    return true;
  }
  if (p === "/api/app/v1/alerts" && method === "GET") {
    // Every alert check is the phone's heartbeat: the Health page shows when the phone last checked in.
    const q = new URL(req.url || "/", "http://local").searchParams;
    recordPhoneSeen({ appVersion: q.get("v"), via: q.get("via"), notifications: q.get("notif") }, env);
    json(res, 200, { version: APP_API_VERSION, alerts: appAlerts(env, { via: q.get("via") }) });
    return true;
  }
  if (p === "/api/app/v1/crash" && method === "POST") {
    // A crash report or a "Report a problem" note from the phone. Scrubbed and saved; one line goes in the doctor log.
    const body = await readBody(req);
    const saved = saveAppReport(body.report, env);
    json(res, saved.ok ? 200 : 400, saved.ok ? { ok: true, id: saved.id } : { ok: false, reason: "The report could not be saved." });
    return true;
  }
  if (p === "/api/app/v1/test-notification" && method === "POST") {
    // Queues a test alert in the same inbox the phone polls, so the whole path is tested.
    const queued = queueTestAlert(env);
    writeAudit({ actor: "michael", action: "APP_TEST_NOTIFICATION", ip: "app" });
    json(res, queued.ok ? 200 : 400, queued.ok ? { ok: true, id: queued.id } : { ok: false, reason: "The test could not be queued." });
    return true;
  }
  if (p === "/api/app/v1/chat" && method === "GET") {
    const thread = resolveActiveUserThread();
    const messages = listChatMessages(thread?.thread_id).slice(-40).map((row) => ({
      messageId: row.message_id,
      role: row.role === "user" ? "you" : "rick",
      text: String(row.content || ""),
      createdAt: row.created_at,
    }));
    json(res, 200, { version: APP_API_VERSION, messages });
    return true;
  }
  if (p === "/api/app/v1/chat" && method === "POST") {
    const body = await readBody(req);
    const { sendRickChat } = await import("./rick-chat.js");
    const thread = resolveActiveUserThread();
    try {
      const result = await sendRickChat({
        message: body.message,
        mintClientRequestIdIfMissing: true,
        expectedThreadId: thread?.thread_id || null,
        userFacingSend: true,
        requireExpectedThreadId: true,
        tenantOpts: {},
      });
      json(res, 200, {
        ok: true,
        reply: String(result?.reply?.content || "Rick got that."),
        jobCreated: result?.jobCreated || null,
      });
    } catch {
      json(res, 400, { ok: false, reason: "Rick could not take that message." });
    }
    return true;
  }
  if (p === "/api/app/v1/jobs" && method === "GET") {
    const jobs = listJobs(LEGACY_TENANT_BIND_KEY).map((job) => ({
      jobId: job.jobId,
      name: job.name,
      status: job.status,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    }));
    json(res, 200, { version: APP_API_VERSION, jobs });
    return true;
  }
  const jobMatch = p.match(/^\/api\/app\/v1\/jobs\/([A-Za-z0-9_]+)$/);
  if (jobMatch && method === "GET") {
    try {
      const job = getJob(jobMatch[1], LEGACY_TENANT_BIND_KEY);
      const notes = listJobNotes(jobMatch[1], LEGACY_TENANT_BIND_KEY).map((n) => ({
        noteId: n.noteId,
        role: n.role,
        content: n.content,
        createdAt: n.createdAt,
      }));
      json(res, 200, {
        version: APP_API_VERSION,
        job: { jobId: job.jobId, name: job.name, status: job.status, createdAt: job.createdAt, updatedAt: job.updatedAt },
        notes,
      });
    } catch {
      json(res, 404, { ok: false, reason: "That job was not found." });
    }
    return true;
  }
  if (p === "/api/app/v1/update" && method === "GET") {
    const url = new URL(req.url || "/", "http://local");
    json(res, 200, updateOffer(url.searchParams.get("versionCode"), env));
    return true;
  }
  const release = p.match(/^\/api\/app\/v1\/releases\/(Rick-\d+\.apk)$/);
  if (release && method === "GET") {
    const root = path.resolve(releaseDir(env));
    const file = path.resolve(root, release[1]);
    if (!file.startsWith(`${root}${path.sep}`) || !existsSync(file)) {
      json(res, 404, { ok: false, reason: "That update is not here." });
      return true;
    }
    send(res, 200, readFileSync(file), { "Content-Type": "application/vnd.android.package-archive" });
    return true;
  }
  json(res, 404, { ok: false, reason: "Unknown app route." });
  return true;
}
