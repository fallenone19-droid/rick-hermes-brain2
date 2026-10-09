/**
 * Presentation helpers for Control Center / Discord.
 */
import { buildHumanGatePolicyDocument, QUIET_HOURS } from "./policy";
import { snapshotQuietHours } from "./quiet-hours";
import type {
  HumanGateBatch,
  HumanGatePolicyDocument,
  HumanGateQueueItem,
  AloneActivityRecord,
  QuietHoursSnapshot,
} from "./types";

export type HumanGatePolicyCcView = {
  document: HumanGatePolicyDocument;
  quietHours: QuietHoursSnapshot;
  queue: HumanGateQueueItem[];
  batches: HumanGateBatch[];
  aloneActivity: AloneActivityRecord[];
};

export function getPolicyDocument(): HumanGatePolicyDocument {
  return buildHumanGatePolicyDocument();
}

export function renderPolicyDocumentHtml(doc: HumanGatePolicyDocument): string {
  const sections = doc.sections
    .map((s) => {
      const items = s.items.map((i) => `<li>${escape(i)}</li>`).join("");
      return `<section class="dash-card">
        <h2>${escape(s.title)}</h2>
        <p class="note">Verdict: <code>${escape(s.verdict)}</code></p>
        <ol>${items}</ol>
      </section>`;
    })
    .join("\n");
  return `
    <p class="lede">${escape(doc.title)} · policy <code>${escape(doc.policyVersion)}</code> · unknown default <code>${escape(doc.unknownDefault)}</code></p>
    <section class="dash-card">
      <h2>Quiet hours</h2>
      <p>${escape(String(QUIET_HOURS.startHour))}:00–${escape(String(QUIET_HOURS.endHour).padStart(2, "0"))}:00 <code>${escape(QUIET_HOURS.timezone)}</code></p>
      <p class="note">Same-kind batching: one Discord gate listing the set; one Approve covers exactly that set; failed revalidation drops only that item.</p>
    </section>
    ${sections}
  `;
}

export function renderQueueHtml(queue: HumanGateQueueItem[]): string {
  if (!queue.length) {
    return `<p class="note">Quiet-hours queue is empty.</p>`;
  }
  const rows = queue
    .map(
      (q) => `<tr>
      <td><code>${escape(q.queue_id)}</code></td>
      <td><code>${escape(q.gate_id)}</code></td>
      <td>${escape(q.policy_kind)}</td>
      <td>${escape(q.status)}</td>
      <td>${escape(q.enqueued_at)}</td>
      <td>${escape(q.batch_id || "—")}</td>
    </tr>`,
    )
    .join("");
  return `<table class="table">
    <thead><tr><th>Queue</th><th>Gate</th><th>Kind</th><th>Status</th><th>Enqueued</th><th>Batch</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function renderBatchesHtml(batches: HumanGateBatch[]): string {
  if (!batches.length) {
    return `<p class="note">No gate batches yet.</p>`;
  }
  const rows = batches
    .map(
      (b) => `<tr>
      <td><code>${escape(b.batch_id)}</code></td>
      <td>${escape(b.policy_kind)}</td>
      <td>${escape(b.status)}</td>
      <td>${b.member_gate_ids.length}</td>
      <td>${escape(b.discord_message_id || "—")}</td>
      <td>${escape(b.created_at)}</td>
    </tr>`,
    )
    .join("");
  return `<table class="table">
    <thead><tr><th>Batch</th><th>Kind</th><th>Status</th><th>Members</th><th>Discord msg</th><th>Created</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function renderAloneActivityHtml(
  activity: AloneActivityRecord[],
): string {
  if (!activity.length) {
    return `<p class="note">No alone-action activity logged yet.</p>`;
  }
  const rows = activity
    .map(
      (a) => `<tr>
      <td>${escape(a.logged_at)}</td>
      <td>${escape(a.policy_kind)}</td>
      <td>${escape(a.summary)}</td>
      <td><code>${escape(a.activity_id)}</code></td>
    </tr>`,
    )
    .join("");
  return `<table class="table">
    <thead><tr><th>When</th><th>Kind</th><th>Summary</th><th>Id</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function escape(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildQuietHoursBannerHtml(
  quiet: QuietHoursSnapshot = snapshotQuietHours(),
): string {
  if (!quiet.inQuietHours) {
    return `<p class="note">Quiet hours: off · local ${escape(quiet.localTimeLabel)} · next flush ${escape(quiet.nextFlushAtIso)}</p>`;
  }
  return `<p class="badge warn">QUIET HOURS</p>
    <p class="note">Local ${escape(quiet.localTimeLabel)} · gates are queued (not posted) until ${escape(quiet.nextFlushAtIso)} · already-posted gates stay clickable</p>`;
}
