/**
 * Income experiments page — track product/video/listing experiments and decide on check date.
 */
import { escapeHtml } from "./html.js";
import { businessSubnavHtml } from "./nav.js";
import { CHECK_DAYS_BY_KIND } from "./income-experiment-core.js";
import {
  listDueIncomeExperiments,
  listIncomeExperiments,
} from "./income-experiment-tracker.js";

function statusLabel(exp, today) {
  if (exp.status !== "ACTIVE") return exp.status;
  if (exp.checkOn <= today) return "DUE";
  return "ACTIVE";
}

export function incomeExperimentsPageHtml(opts = {}) {
  const csrf = opts.csrf || "";
  const flash = opts.flash ? `<div class="banner">${escapeHtml(opts.flash)}</div>` : "";
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const all = listIncomeExperiments();
  const due = listDueIncomeExperiments(today);

  const dueRows = due.length
    ? due
        .map(
          (exp) => `<tr>
        <td>${escapeHtml(exp.title)}</td>
        <td>${escapeHtml(exp.kind)}</td>
        <td>${escapeHtml(exp.avenue)}</td>
        <td>${escapeHtml(exp.checkOn)}</td>
        <td>
          <form method="post" action="/income-experiments/decide" class="inline-form">
            <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
            <input type="hidden" name="experiment_id" value="${escapeHtml(exp.experimentId)}"/>
            <select name="decision" required aria-label="Decision">
              <option value="">—</option>
              <option value="scale">scale</option>
              <option value="improve">improve</option>
              <option value="kill">kill</option>
            </select>
            <input name="notes" maxlength="500" placeholder="Notes" aria-label="Notes"/>
            <button type="submit" class="primary">Record</button>
          </form>
        </td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="5">No experiments due for check today.</td></tr>`;

  const allRows = all.length
    ? all
        .map(
          (exp) => `<tr>
        <td>${escapeHtml(exp.title)}</td>
        <td>${escapeHtml(exp.kind)}</td>
        <td>${escapeHtml(exp.avenue)}</td>
        <td>${escapeHtml(exp.startedOn)}</td>
        <td>${escapeHtml(exp.checkOn)}</td>
        <td>${escapeHtml(statusLabel(exp, today))}</td>
        <td>${escapeHtml(exp.decision || "—")}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="7">No experiments yet.</td></tr>`;

  return `<div class="page-shell">
  ${flash}
  <header class="page-hero">
    <h1>Income experiments</h1>
    <p class="lede">Every product, video, and listing is an experiment with a check date. Listings and products: ${CHECK_DAYS_BY_KIND.listing} days. Videos: ${CHECK_DAYS_BY_KIND.video} days. On the check date choose scale, improve, or kill — the decision is appended to that avenue&apos;s vault skill note.</p>
  </header>
  ${businessSubnavHtml("/income-experiments")}
  <section class="dash-card">
    <h2>Due for decision</h2>
    <table class="kv">
      <thead><tr><th>Title</th><th>Kind</th><th>Avenue</th><th>Check</th><th>Decide</th></tr></thead>
      <tbody>${dueRows}</tbody>
    </table>
  </section>
  <section class="dash-card">
    <h2>Track new experiment</h2>
    <form method="post" action="/income-experiments" class="form">
      <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
      <label>Title <input name="title" required maxlength="200" autocomplete="off"/></label>
      <label>Kind
        <select name="kind" required>
          <option value="listing">listing (${CHECK_DAYS_BY_KIND.listing}d)</option>
          <option value="video">video (${CHECK_DAYS_BY_KIND.video}d)</option>
          <option value="product">product (${CHECK_DAYS_BY_KIND.product}d)</option>
        </select>
      </label>
      <label>Avenue <input name="avenue" required maxlength="40" placeholder="etsy, youtube, kdp, …" autocomplete="off"/></label>
      <label>Started on <input name="started_on" type="date" required/></label>
      <label>Ref URL <input name="ref_url" type="url" maxlength="500" placeholder="optional"/></label>
      <button class="primary" type="submit">Track experiment</button>
    </form>
  </section>
  <section class="dash-card">
    <h2>All experiments</h2>
    <table class="kv">
      <thead><tr><th>Title</th><th>Kind</th><th>Avenue</th><th>Started</th><th>Check</th><th>Status</th><th>Decision</th></tr></thead>
      <tbody>${allRows}</tbody>
    </table>
  </section>
</div>`;
}
