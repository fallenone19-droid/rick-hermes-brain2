/** The Night shift page: one report for the whole night, a bulk button for GREEN and AMBER, one tap each for the rest. */
import { renderReportCardSectionHtml } from "./report-card-health.js";
import { michaelTimeLine } from "./michael-time.js";
import { escapeHtml as esc } from "./html.js";
import { plainCardHtml } from "./plain-card-view.js";

function when(iso, tz) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  } catch {
    return String(iso || "");
  }
}

function itemHtml(item, csrf) {
  const status = item.status === "CONSUMED" ? "Landed" : item.status === "APPROVED" ? "Approved, landing next" : item.status === "DENIED" ? "Denied" : item.status === "STALE" ? "Needs re-approval (code changed)" : item.pending ? "Waiting for you" : item.status;
  const title = item.card ? item.card.what_it_does : `Change ${item.prNumber ?? ""} (no plain-English card yet)`;
  const buttons = item.pending
    ? `<div class="btn-row">
        <form method="post" action="/night-shift/decide" class="inline"><input type="hidden" name="csrf" value="${esc(csrf)}"/><input type="hidden" name="gate_id" value="${esc(item.gateId)}"/><input type="hidden" name="decision" value="APPROVE"/><button class="btn" type="submit">Approve this one</button></form>
        <form method="post" action="/night-shift/decide" class="inline"><input type="hidden" name="csrf" value="${esc(csrf)}"/><input type="hidden" name="gate_id" value="${esc(item.gateId)}"/><input type="hidden" name="decision" value="DENY"/><button class="btn" type="submit">Deny</button></form>
      </div>`
    : "";
  const note = item.pending && item.risk === "RED"
    ? `<p class="ns-note bad">RED: this one needs its own tap. It is never part of "Approve all".</p>`
    : item.pending && !item.card
      ? `<p class="ns-note warn">No plain-English card was written for this one, so it is not part of "Approve all".</p>`
      : "";
  return `<article class="dash-card ns-item" id="${esc(item.gateId)}" data-risk="${esc(item.risk || "NONE")}" data-status="${esc(item.status)}">
      <h2>${item.header ? esc(item.header) : esc(title)}</h2>
      <p class="ns-meta">${esc(status)}${item.card ? "" : ` · ${esc(title)}`}</p>
      ${note}
      ${item.card ? plainCardHtml(item.card, esc) : ""}
      ${buttons}
    </article>`;
}

export function nightShiftPageHtml(report, opts = {}) {
  const csrf = opts.csrf || "";
  const cfg = opts.cfg || {};
  const tz = cfg.timezone || "America/New_York";
  const state = cfg.enabled
    ? `<p class="ns-state"><span class="badge ok">ON</span> Rick works through the night (${esc(cfg.quietStartHour)}:00 to ${esc(cfg.reportHour)}:00). Gates wait quietly and you get this one report.</p>`
    : `<p class="ns-state"><span class="badge warn">OFF</span> Night shift is built but switched off. It goes live when Cursor renews. Until then Rick behaves as before.</p>`;
  const flip = cfg.enabled
    ? `<form method="post" action="/night-shift/switch" class="inline"><input type="hidden" name="csrf" value="${esc(csrf)}"/><input type="hidden" name="enabled" value="0"/><button class="btn" type="submit">Turn night shift OFF</button></form>`
    : `<form method="post" action="/night-shift/switch" class="inline"><input type="hidden" name="csrf" value="${esc(csrf)}"/><input type="hidden" name="enabled" value="1"/><button class="btn" type="submit">Turn night shift ON (go live)</button></form><p class="ns-note">Turn it on when Cursor has renewed. Gates then wait quietly overnight and you get one report at ${esc(cfg.reportHour ?? 8)}:00.</p>`;
  const bulk = report.bulkIds.length
    ? `<form method="post" action="/night-shift/approve-bulk" class="ns-bulk"><input type="hidden" name="csrf" value="${esc(csrf)}"/><button class="btn" type="submit">Approve all GREEN and AMBER (${esc(report.bulkIds.length)})</button><p class="ns-note">Each one is approved on its own, exactly as if you tapped it. RED items and items without a card are never included.</p></form>`
    : `<p class="ns-note">Nothing GREEN or AMBER is waiting for a bulk approval.</p>`;
  const failures = report.failures.length || report.skipped.length
    ? `<section class="dash-card"><h2>What failed or was skipped, and why</h2><ul>${report.failures.map((f) => `<li><strong>${esc(f.roadmapItem)}</strong>${f.count > 1 ? ` (${esc(f.count)} tries)` : ""}: ${esc(f.reason)}</li>`).join("")}${report.skipped.map((s) => `<li><strong>${esc(s.roadmapItem)}</strong> was stopped: ${esc(s.reason)}</li>`).join("")}</ul></section>`
    : `<section class="dash-card"><h2>What failed or was skipped</h2><p>Nothing failed.</p></section>`;
  const lessons = `<section class="dash-card"><h2>Lessons learned</h2>${report.lessons.length ? `<ul>${report.lessons.map((l) => `<li><strong>${esc(l.title)}</strong>${l.rule ? `: ${esc(l.rule)}` : ""}</li>`).join("")}</ul>` : "<p>None recorded yet.</p>"}</section>`;
  const reportCard = report.reportCard ? renderReportCardSectionHtml(report.reportCard) : "";
  const l = report.launches;
  const launches = `<p class="ns-meta">Cursor launches this night: ${esc(l.count)} of ${esc(l.cap)} allowed per day${l.failedLaunches ? ` (${esc(l.failedLaunches)} more failed to start)` : ""}. The limit can be raised.</p>`;
  const earlier = report.earlier.length
    ? `<section><h2>Still waiting from earlier nights</h2>${report.earlier.map((i) => itemHtml(i, csrf)).join("")}</section>`
    : "";
  return `<h1>Night shift report</h1>
    ${state}
    ${flip}
    <section class="dash-card ns-summary" data-night-shift-report="1">
      <h2>${esc(report.headline)}</h2>
      <p class="ns-meta">${esc(when(report.window.startIso, tz))} to ${esc(when(report.window.endIso, tz))}${report.window.inProgress ? " (the night is still running)" : ""}</p>
      ${launches}
      ${report.michaelTime ? `<p class="ns-meta" data-michael-time="1">${esc(michaelTimeLine(report.michaelTime))}</p>` : ""}
      ${bulk}
    </section>
    <section><h2>Built overnight</h2>${report.items.length ? report.items.map((i) => itemHtml(i, csrf)).join("") : "<p>Nothing was built overnight.</p>"}</section>
    ${earlier}
    ${failures}
    ${lessons}
    ${reportCard}`;
}
