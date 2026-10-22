/**
 * Command Center view of the tamper-evident approval security audit chain.
 */
import { escapeHtml } from "./html.js";
import {
  approvalSecurityAuditSummary,
  readApprovalSecurityAudit,
} from "./approval-security-audit.js";

export function approvalSecurityAuditSectionHtml(env = process.env) {
  const summary = approvalSecurityAuditSummary(env);
  const rows = readApprovalSecurityAudit({ env, limit: 8 }).reverse();
  const chainLabel = summary.chainOk
    ? "Chain verified"
    : `Chain broken: ${summary.detail}`;
  const chainClass = summary.chainOk ? "ok" : "warn";
  const list = rows.length
    ? rows
        .map(
          (r) =>
            `<tr><td>${escapeHtml(String(r.seq))}</td><td>${escapeHtml(r.at || "")}</td><td>${escapeHtml(r.event || "")}</td><td>${escapeHtml(r.decision || "—")}</td><td>${escapeHtml(r.outcome || "")}</td><td>${escapeHtml(r.reason || "—")}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="6">No approval security events yet.</td></tr>`;
  return `<section class="dash-card" data-approval-security-audit="1">
  <h2>Approval security audit</h2>
  <p class="note">Hash-chained log of Approve/Deny decisions. Gates stay bound to the exact pull request and commit; replay after consume is refused.</p>
  <p class="${chainClass}">${escapeHtml(chainLabel)} · ${summary.entries} event(s)</p>
  <table class="data-table">
    <thead><tr><th>#</th><th>When</th><th>Event</th><th>Decision</th><th>Outcome</th><th>Reason</th></tr></thead>
    <tbody>${list}</tbody>
  </table>
  <p class="note">The log is kept on this PC, in Rick's memory folder.</p>
</section>`;
}
