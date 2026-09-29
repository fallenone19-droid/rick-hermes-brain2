/**
 * Roadmap Item #9 Slice-1 — Evidence Browser HTML (READ-ONLY).
 * DESCRIPTIVE_UI copy is labeled; never presented as durable evidence.
 */
import { escapeHtml } from "./html.js";
import { emptyState, kvTable } from "./layout.js";
import {
  CLASSIFICATION,
  SOURCE_TYPES,
  EVIDENCE_BROWSER_WALLS,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from "./evidence-browser.js";

function classificationBadge(classification) {
  const c = String(classification || "");
  const kind =
    c === "LIVE_PROJECTION" ? "warn" : c === "DURABLE_EVIDENCE" ? "ok" : "";
  return `<span class="badge ${kind}" data-evidence-class="${escapeHtml(c)}">${escapeHtml(c)}</span>`;
}

function filterValue(filters, key) {
  return escapeHtml(String(filters?.[key] ?? ""));
}

function buildFilterQuery(filters, overrides = {}) {
  const params = new URLSearchParams();
  const merged = { ...filters, ...overrides };
  for (const key of [
    "source_type",
    "since",
    "until",
    "action",
    "kind",
    "event_type",
    "event_id",
    "wake_intent_id",
    "resource_id",
    "task_id",
    "project_id",
    "tenant_bind_key",
    "state",
    "actor",
    "limit",
    "cursor",
  ]) {
    if (merged[key] != null && merged[key] !== "") {
      params.set(key, String(merged[key]));
    }
  }
  const q = params.toString();
  return q ? `?${q}` : "";
}

function sourceOptions(selected) {
  return [
    `<option value="">(all available)</option>`,
    ...SOURCE_TYPES.map((s) => {
      const sel = selected === s ? " selected" : "";
      return `<option value="${escapeHtml(s)}"${sel}>${escapeHtml(s)} · ${escapeHtml(CLASSIFICATION[s])}</option>`;
    }),
  ].join("");
}

/**
 * @param {{ listResult: object, filters: object }} opts
 */
export function evidenceListPageHtml(opts = {}) {
  const listResult = opts.listResult || {
    items: [],
    pageSize: DEFAULT_PAGE_SIZE,
    nextCursor: null,
    sources: [],
    unavailable: [],
    tenantScopeMode: "LEGACY_SHARED_UNSCOPED",
    tenantBindingWrites: false,
    walls: EVIDENCE_BROWSER_WALLS,
  };
  const filters = opts.filters || {};
  const items = listResult.items || [];

  const sourceMeta = (listResult.sources || [])
    .map((s) => {
      const avail = s.available ? "available" : `unavailable (${s.reason || "?"})`;
      return `<li><code>${escapeHtml(s.sourceType)}</code> ${classificationBadge(s.classification)} · ${escapeHtml(avail)}</li>`;
    })
    .join("");

  const unavailableNote = (listResult.unavailable || []).length
    ? `<p class="note">Adapter notes: ${(listResult.unavailable || [])
        .map(
          (u) =>
            `${escapeHtml(u.sourceType)}=${escapeHtml(u.reason || "n/a")}`,
        )
        .join(" · ")}</p>`
    : "";

  const rows = items.length
    ? items
        .map((e) => {
          const href = `/evidence/${encodeURIComponent(e.sourceType)}/${encodeURIComponent(e.id)}`;
          return `<article class="item" data-source-type="${escapeHtml(e.sourceType)}" data-evidence-id="${escapeHtml(e.id)}">
            <div class="id">${escapeHtml(e.timestamp)} · <a href="${href}"><code>${escapeHtml(e.sourceType)}/${escapeHtml(e.id)}</code></a></div>
            <strong>${escapeHtml(e.summary)}</strong>
            <p class="note">
              ${classificationBadge(e.classification)}
              ${e.kind ? ` · kind <code>${escapeHtml(e.kind)}</code>` : ""}
              ${e.state ? ` · state <code>${escapeHtml(e.state)}</code>` : ""}
              ${e.eventId ? ` · event <code>${escapeHtml(e.eventId)}</code>` : ""}
              ${e.wakeIntentId ? ` · wake <code>${escapeHtml(e.wakeIntentId)}</code>` : ""}
              ${e.resourceId ? ` · resource <code>${escapeHtml(e.resourceId)}</code>` : ""}
              ${e.taskId ? ` · task <code>${escapeHtml(e.taskId)}</code>` : ""}
              ${e.projectId ? ` · project <code>${escapeHtml(e.projectId)}</code>` : ""}
            </p>
          </article>`;
        })
        .join("")
    : emptyState("No evidence rows match these filters.");

  const nextLink = listResult.nextCursor
    ? `<p class="card-actions"><a href="/evidence${buildFilterQuery(filters, { cursor: listResult.nextCursor })}">Next page</a></p>`
    : "";

  const tenantHonesty =
    listResult.tenantBindingWrites === true
      ? `Tenant binding columns present · scope mode <code>${escapeHtml(listResult.tenantScopeMode)}</code>`
      : `LEGACY_SHARED_UNSCOPED — tenant binding writes disabled; Evidence Browser does not invent tenant isolation.`;

  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Evidence</h1>
    <p class="lede" data-ui-class="DESCRIPTIVE_UI">Read-only searchable browser over durable Control Center evidence and labeled live projections. DESCRIPTIVE_UI text is not a receipt.</p>
  </header>

  <div class="dash-grid">
    <article class="dash-card">
      <h2>Authority walls</h2>
      ${kvTable([
        ["BUSINESS_OPERATIONS_GATE", EVIDENCE_BROWSER_WALLS.BUSINESS_OPERATIONS_GATE],
        ["LIVE_AUTHORITY_DECISION_D", EVIDENCE_BROWSER_WALLS.LIVE_AUTHORITY_DECISION_D],
        ["HOURLY_UNATTENDED_POLLING", EVIDENCE_BROWSER_WALLS.HOURLY_UNATTENDED_POLLING],
        ["EVIDENCE_MUTATION", EVIDENCE_BROWSER_WALLS.EVIDENCE_MUTATION],
        ["FTS", EVIDENCE_BROWSER_WALLS.FTS],
      ])}
      <p class="note" data-ui-class="DESCRIPTIVE_UI">GET-only. No edit / delete / repair / approve / wake / spend / publish.</p>
    </article>
    <article class="dash-card">
      <h2>Sources</h2>
      <ul class="link-list">${sourceMeta}</ul>
      <p class="note">${tenantHonesty}</p>
      ${unavailableNote}
    </article>
  </div>

  <article class="dash-card" style="margin-top:1rem">
    <h2>Filters</h2>
    <p class="note" data-ui-class="DESCRIPTIVE_UI">Exact-field filters only. No unbounded free-text. No FTS. Page size default ${DEFAULT_PAGE_SIZE}, max ${MAX_PAGE_SIZE}.</p>
    <form method="get" action="/evidence" class="filter-form">
      <label>source_type
        <select name="source_type">${sourceOptions(filters.source_type)}</select>
      </label>
      <label>since <input name="since" value="${filterValue(filters, "since")}" placeholder="ISO timestamp"/></label>
      <label>until <input name="until" value="${filterValue(filters, "until")}" placeholder="ISO timestamp"/></label>
      <label>action <input name="action" value="${filterValue(filters, "action")}"/></label>
      <label>kind <input name="kind" value="${filterValue(filters, "kind")}"/></label>
      <label>event_type <input name="event_type" value="${filterValue(filters, "event_type")}"/></label>
      <label>event_id <input name="event_id" value="${filterValue(filters, "event_id")}"/></label>
      <label>wake_intent_id <input name="wake_intent_id" value="${filterValue(filters, "wake_intent_id")}"/></label>
      <label>resource_id <input name="resource_id" value="${filterValue(filters, "resource_id")}"/></label>
      <label>task_id <input name="task_id" value="${filterValue(filters, "task_id")}"/></label>
      <label>project_id <input name="project_id" value="${filterValue(filters, "project_id")}"/></label>
      <label>tenant_bind_key <input name="tenant_bind_key" value="${filterValue(filters, "tenant_bind_key")}"/></label>
      <label>state <input name="state" value="${filterValue(filters, "state")}"/></label>
      <label>actor <input name="actor" value="${filterValue(filters, "actor")}"/></label>
      <label>limit <input name="limit" type="number" min="1" max="${MAX_PAGE_SIZE}" value="${escapeHtml(String(filters.limit || DEFAULT_PAGE_SIZE))}"/></label>
      <button type="submit">Search</button>
    </form>
  </article>

  <section style="margin-top:1rem">
    <h2>Results <span class="note">(${escapeHtml(String(items.length))} / page ${escapeHtml(String(listResult.pageSize))})</span></h2>
    <div class="list">${rows}</div>
    ${nextLink}
  </section>
</div>`;
}

/**
 * @param {{ detailResult: object, sourceType: string, id: string }} opts
 */
export function evidenceDetailPageHtml(opts = {}) {
  const sourceType = String(opts.sourceType || "");
  const id = String(opts.id || "");
  const detailResult = opts.detailResult || { notFound: true };
  const walls = detailResult.walls || EVIDENCE_BROWSER_WALLS;

  if (detailResult.unavailable) {
    return `<div class="page-shell">
      <header class="page-hero"><h1>Evidence detail</h1>
        <p class="lede" data-ui-class="DESCRIPTIVE_UI">Source unavailable on this schema.</p>
      </header>
      <p class="bad">${escapeHtml(detailResult.reason || "SOURCE_UNAVAILABLE")} · <code>${escapeHtml(sourceType)}</code></p>
      <p class="card-actions"><a href="/evidence">Back to Evidence</a></p>
      <p class="note">GET-only · ${escapeHtml(walls.BUSINESS_OPERATIONS_GATE)} BOG · Decision D ${escapeHtml(walls.LIVE_AUTHORITY_DECISION_D)}</p>
    </div>`;
  }

  if (detailResult.notFound || !detailResult.record) {
    return `<div class="page-shell">
      <header class="page-hero"><h1>Evidence detail</h1>
        <p class="lede" data-ui-class="DESCRIPTIVE_UI">Not found or tenant-denied (fail closed).</p>
      </header>
      <p class="bad">NOT_FOUND_OR_TENANT_DENIED · <code>${escapeHtml(sourceType)}/${escapeHtml(id)}</code></p>
      <p class="card-actions"><a href="/evidence">Back to Evidence</a></p>
    </div>`;
  }

  const e = detailResult.record;
  const classification = e.classification || CLASSIFICATION[sourceType];
  const liveNote =
    classification === "LIVE_PROJECTION"
      ? `<p class="warn"><strong>LIVE_PROJECTION</strong> — this row is a mutable wake state projection. It is not immutable historical evidence. Reloading may show a different state.</p>`
      : `<p class="note"><strong>DURABLE_EVIDENCE</strong> — append-only / insert-once receipt semantics for this source.</p>`;

  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Evidence detail</h1>
    <p class="lede" data-ui-class="DESCRIPTIVE_UI">Read-only detail. DESCRIPTIVE_UI labels are not receipts.</p>
  </header>
  ${liveNote}
  ${kvTable([
    ["classification", classification],
    ["source_type", e.sourceType],
    ["id", e.id],
    ["timestamp", e.timestamp],
    ["kind", e.kind],
    ["summary", e.summary],
    ["actor", e.actor],
    ["target", e.target],
    ["state", e.state],
    ["event_id", e.eventId],
    ["wake_intent_id", e.wakeIntentId],
    ["resource_id", e.resourceId],
    ["task_id", e.taskId],
    ["project_id", e.projectId],
    ["tenant_id", e.tenantId],
    ["tenant_bind_key", e.tenantBindKey],
    ["tenant_binding_status", e.tenantBindingStatus],
    ["tenant_scope_mode", e.tenantScopeMode],
  ])}
  <h2>Provenance</h2>
  <pre class="note">${escapeHtml(e.provenanceText || "")}</pre>
  <h2>Detail ${e.detailTruncated ? "(truncated)" : ""}</h2>
  <pre class="note">${escapeHtml(e.detailText || "")}</pre>
  <p class="card-actions"><a href="/evidence">Back to Evidence</a></p>
  <p class="note" data-ui-class="DESCRIPTIVE_UI">GET-only · no mutation controls · BOG ${escapeHtml(walls.BUSINESS_OPERATIONS_GATE)} · Decision D ${escapeHtml(walls.LIVE_AUTHORITY_DECISION_D)} · polling ${escapeHtml(walls.HOURLY_UNATTENDED_POLLING)}</p>
</div>`;
}
