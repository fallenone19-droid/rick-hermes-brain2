/**
 * One plain-English Discord alert when self-heal cannot fix a break in 15 minutes.
 * Source: 01 Human/Goals.md · roadmap_item=rick-phone-alerts
 *
 * Cases: Discord down, poll stopped, worker stuck more than 2 hours,
 * spend cap hit, backup failed.
 * One alert per open problem. A repeat waits until that problem clears.
 */

const MIN = 60 * 1000;

export const PHONE_ALERT_LIMITS = {
  selfHealMs: 15 * MIN,
  workerStuckMs: 2 * 60 * MIN,
  pollStaleMs: 3 * MIN,
};

export const PHONE_ALERT_CHANNEL_ID = "1555002829209600060";

export function emptyPhoneAlertState() {
  return { open: {} };
}

function workerName(job) {
  const raw = String(job?.title || job?.roadmap_item || "")
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw || raw.length > 60) return "";
  if (/token|secret|password|bearer|sk-/i.test(raw)) return "";
  return raw;
}

function money(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return "";
  const shown = Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  return `$${shown}`;
}

export function spendCapHit(snapshot) {
  if (snapshot?.spendCapHit === true) return true;
  const note = String(snapshot?.spendLastNote || "");
  if (/SPEND_CAP/.test(note)) return true;
  const spent = Number(snapshot?.spentUsd);
  const cap = Number(snapshot?.spendCapUsd);
  return Number.isFinite(spent) && Number.isFinite(cap) && cap > 0 && spent >= cap;
}

export function detectPhoneProblems(snapshot, now = new Date(), limits = PHONE_ALERT_LIMITS) {
  const problems = [];
  const identity = String(snapshot?.identityState || "");
  const discordDown =
    snapshot?.discordIdentityMissing === true ||
    snapshot?.discordHealBlocked === true ||
    snapshot?.discordReachable === false ||
    (identity !== "" && identity !== "ACTIVE_VERIFIED_CURRENT");
  if (discordDown) {
    problems.push({
      key: "discord-down",
      text: "Discord is down. Rick tried to fix it for 15 minutes and could not.",
    });
  }

  if (snapshot?.pollExpected) {
    const last = new Date(snapshot.pollLastOkAt || "").getTime();
    const stale = !Number.isFinite(last) || now.getTime() - last >= limits.pollStaleMs;
    if (stale) {
      problems.push({
        key: "poll-stopped",
        text: "The gate poll stopped. Rick tried to fix it for 15 minutes and could not.",
      });
    }
  }

  for (const job of snapshot?.jobs || []) {
    if (String(job?.state || "") !== "RUNNING") continue;
    const started = new Date(job.started_at || "").getTime();
    if (!Number.isFinite(started) || now.getTime() - started < limits.workerStuckMs) continue;
    const id = String(job.worker_job_id || job.task_id || "").trim();
    if (!id || /[^A-Za-z0-9._:-]/.test(id)) continue;
    const name = workerName(job);
    const who = name ? `The Cursor worker "${name}"` : "A Cursor worker";
    problems.push({
      key: `worker-stuck:${id}`,
      text: `${who} has been stuck for more than 2 hours. Rick tried to fix it for 15 minutes and could not.`,
    });
  }

  if (spendCapHit(snapshot)) {
    const shown = money(snapshot.spendCapUsd);
    problems.push({
      key: "spend-cap",
      text: shown
        ? `The ${shown} spend cap was hit. Rick tried to fix it for 15 minutes and could not.`
        : "The spend cap was hit. Rick tried to fix it for 15 minutes and could not.",
    });
  }

  if (snapshot?.backup?.present === true && snapshot.backup.ok === false) {
    problems.push({
      key: "backup-failed",
      text: "The backup failed. Rick tried to fix it for 15 minutes and could not.",
    });
  }

  return problems;
}

export function renderPhoneAlert(problem) {
  return ["Rick needs you.", "", problem.text, "", "One alert for this problem."].join("\n");
}

export function planPhoneAlerts(snapshot, state, now = new Date(), limits = PHONE_ALERT_LIMITS) {
  const next = { open: { ...(state?.open || {}) } };
  const problems = detectPhoneProblems(snapshot, now, limits);
  const live = new Set(problems.map((problem) => problem.key));
  const sends = [];
  for (const problem of problems) {
    const prev = next.open[problem.key];
    const seenAt = prev?.seenAt || now.toISOString();
    const alertedAt = prev?.alertedAt || null;
    next.open[problem.key] = { seenAt, alertedAt };
    if (alertedAt) continue;
    const seenMs = new Date(seenAt).getTime();
    if (!Number.isFinite(seenMs) || now.getTime() - seenMs < limits.selfHealMs) continue;
    sends.push({ key: problem.key, content: renderPhoneAlert(problem) });
  }
  for (const key of Object.keys(next.open)) {
    if (!live.has(key)) delete next.open[key];
  }
  return { sends, state: next };
}

export function markPhoneAlertPosted(state, key, now = new Date()) {
  const next = { open: { ...(state?.open || {}) } };
  if (!next.open[key]) return next;
  next.open[key] = { ...next.open[key], alertedAt: now.toISOString() };
  return next;
}
