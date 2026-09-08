/**
 * Control Deck — Stage 1 rebuild
 * Self-hosted business dashboard + Rick Command Center (separate from Rick).
 */
import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadEnvFile, appRoot } from "./lib/env.js";
import { runMigrations, getSchemaVersion, settingGet, settingSet, insertSystemEvent, getDb } from "./lib/db.js";
import { applySecurityHeaders, hashPassword, randomSecret, redactSecretsInText } from "./lib/security.js";
import {
  setupState,
  isConfigured,
  isBrowserAuthed,
  issueSession,
  clearSession,
  getCsrf,
  requireCsrf,
  tryLogin,
  isAnalyticsBearerAuthed,
  isRickApiKeyAuthed,
  ensureTrialLicense,
  licenseStatus,
  analyticsToken,
} from "./lib/auth.js";
import { send, redirect, readBody, clientIp } from "./lib/http.js";
import { seedSampleIfEmpty, ensureAnalyticsToken, dataMode } from "./lib/seed.js";
import { listBusinesses, listMetrics, healthPayload, legacyLedgerSummary } from "./lib/analytics-api.js";
import { layout, metricCard, table, emptyState } from "./lib/layout.js";
import { escapeHtml } from "./lib/html.js";
import { overviewModel, formatMoney } from "./lib/dashboard.js";
import { listConnections, connectionSummary } from "./lib/platforms.js";
import {
  isRickIntegrationEnabled,
  getRickOnlineStatus,
  readOverview,
  readTasks,
  readProjects,
  readWorkers,
  readResearch,
  readTrends,
  readOpportunities,
  readAnalytics,
  readApprovals,
  readActivity,
} from "./lib/rick-adapter.js";
import { syncPlatformsReadOnly, syncRickReadOnly, syncConnectorsReadOnly, latestSyncRuns } from "./lib/sync.js";
import { liveVerifiedFlags, ETSY_ADS_STATUS } from "./lib/connectors/index.js";

loadEnvFile();

const ROOT = appRoot();
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3849);
const HOST = process.env.HOST || "127.0.0.1";

function boot() {
  runMigrations();
  settingSet("schema_version_cache", String(getSchemaVersion()));
  if (isConfigured()) {
    ensureTrialLicense();
    ensureAnalyticsToken();
    seedSampleIfEmpty();
  }
  insertSystemEvent("BOOT", `schema=${getSchemaVersion()} setup=${setupState()}`);
}

function staticFile(urlPath) {
  const rel = urlPath.replace(/\?.*$/, "");
  const file = path.normalize(path.join(PUBLIC, rel === "/" ? "" : rel));
  if (!file.startsWith(PUBLIC)) return null;
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  return file;
}

const MIME = {
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".json": "application/json",
  ".map": "application/json",
};

function page(req, res, title, body, flash = "") {
  send(
    res,
    200,
    layout({
      title,
      body,
      csrf: getCsrf(req),
      authed: isBrowserAuthed(req),
      flash,
      pathName: new URL(req.url, "http://local").pathname,
    }),
  );
}

function requireAuth(req, res) {
  if (!isBrowserAuthed(req)) {
    redirect(res, "/login");
    return false;
  }
  return true;
}

function setupWizardGet(req, res) {
  if (isConfigured() && setupState() === "READY") {
    redirect(res, "/");
    return;
  }
  const body = `
    <section class="hero-setup">
      <h1>First-run setup</h1>
      <p>Configure Control Deck without editing <code>.env</code>. Secrets are generated server-side.</p>
      <form method="post" action="/setup" class="form">
        <label>Dashboard password (min 12 chars)
          <input type="password" name="password" minlength="12" required autocomplete="new-password"/>
        </label>
        <label>Confirm password
          <input type="password" name="password2" minlength="12" required autocomplete="new-password"/>
        </label>
        <label>Application URL
          <input type="url" name="app_url" value="${escapeHtml(process.env.APP_BASE_URL || `http://127.0.0.1:${PORT}`)}" required/>
        </label>
        <label>Business name
          <input type="text" name="business_name" value="My Business" required/>
        </label>
        <label>Licensing mode
          <select name="license_mode">
            <option value="OWNER">Owner bypass (Michael)</option>
            <option value="TRIAL">30-day trial</option>
          </select>
        </label>
        <label class="check"><input type="checkbox" name="rick_enabled" value="1" checked/> Enable Rick integration</label>
        <label class="check"><input type="checkbox" name="seed_sample" value="1" checked/> Seed sample/fixture business data (labeled SAMPLE)</label>
        <button type="submit">Complete setup</button>
      </form>
    </section>`;
  page(req, res, "Setup", body);
}

async function setupWizardPost(req, res) {
  settingSet("setup_state", "CONFIGURING");
  const body = await readBody(req);
  const password = String(body.password || "");
  const password2 = String(body.password2 || "");
  if (password.length < 12 || password !== password2) {
    settingSet("setup_state", "ERROR");
    page(req, res, "Setup", `<p class="err">Password must be at least 12 characters and match.</p><p><a href="/setup">Back</a></p>`);
    return;
  }
  if (/^(password|123456|admin)/i.test(password)) {
    settingSet("setup_state", "ERROR");
    page(req, res, "Setup", `<p class="err">Password too weak.</p><p><a href="/setup">Back</a></p>`);
    return;
  }

  const sessionSecret = randomSecret(32);
  const analyticsTok = randomSecret(32);
  settingSet("dashboard_password_hash", hashPassword(password));
  settingSet("session_secret", sessionSecret);
  settingSet("analytics_bearer_token", analyticsTok);
  settingSet("rick_api_key", analyticsTok);
  settingSet("app_base_url", String(body.app_url || ""));
  settingSet("business_identity", String(body.business_name || "My Business"));
  settingSet("rick_integration_enabled", body.rick_enabled ? "1" : "0");
  if (body.license_mode === "OWNER") {
    settingSet("license_bypass", "1");
    getDb()
      .prepare(
        `INSERT INTO licenses (id, status, trial_started_at, updated_at) VALUES (1, 'OWNER', ?, ?)
         ON CONFLICT(id) DO UPDATE SET status='OWNER', updated_at=excluded.updated_at`,
      )
      .run(new Date().toISOString(), new Date().toISOString());
  } else {
    ensureTrialLicense();
  }
  settingSet("data_mode", "SAMPLE");
  if (body.seed_sample) seedSampleIfEmpty({ mode: "SAMPLE" });
  settingSet("setup_state", "READY");
  insertSystemEvent("SETUP_COMPLETE", "first-run wizard");
  issueSession(res, req);
  // Show token once — never again in HTML lists
  const done = `
    <section>
      <h1>Setup complete</h1>
      <p class="ok">Control Deck is READY. Your Rick analytics bearer token was generated server-side.</p>
      <p><strong>Copy now</strong> (shown once):</p>
      <pre class="token-once">CONTROL_DECK_ANALYTICS_TOKEN=${escapeHtml(analyticsTok)}</pre>
      <p>Set this in Rick's environment as <code>CONTROL_DECK_ANALYTICS_TOKEN</code> and point <code>CONTROL_DECK_ANALYTICS_URL</code> at this app.</p>
      <p><a class="btn" href="/">Open dashboard</a></p>
    </section>`;
  page(req, res, "Setup complete", done);
}

function loginGet(req, res) {
  if (!isConfigured()) {
    redirect(res, "/setup");
    return;
  }
  if (isBrowserAuthed(req)) {
    redirect(res, "/");
    return;
  }
  const body = `
    <section class="login">
      <h1>Sign in</h1>
      <form method="post" action="/login" class="form">
        <label>Password
          <input type="password" name="password" required autocomplete="current-password"/>
        </label>
        <button type="submit">Enter Control Deck</button>
      </form>
    </section>`;
  page(req, res, "Login", body);
}

async function loginPost(req, res) {
  const body = await readBody(req);
  const ip = clientIp(req);
  const result = tryLogin(String(body.password || ""), ip);
  if (!result.ok) {
    page(
      req,
      res,
      "Login",
      `<section class="login"><h1>Sign in</h1><p class="err">${result.reason === "LOCKED" ? "Too many failures — locked." : "Invalid password."}</p><p><a href="/login">Try again</a></p></section>`,
    );
    return;
  }
  issueSession(res, req);
  redirect(res, "/");
}

async function logoutPost(req, res) {
  const body = await readBody(req);
  if (!requireCsrf(req, body)) {
    send(res, 403, "CSRF rejected");
    return;
  }
  clearSession(res);
  redirect(res, "/login");
}

function dashboardHome(req, res) {
  if (!requireAuth(req, res)) return;
  const m = overviewModel();
  const body = `
    <section>
      <h1>Overview</h1>
      <p class="lede">Real available metrics only. Missing values show as UNKNOWN — never placeholder zero.</p>
      <div class="metrics">
        ${metricCard("Revenue", formatMoney(m.revenue.value), { source: m.revenue.source })}
        ${metricCard("Orders", m.orders.value, { source: m.orders.source })}
        ${metricCard("Contribution profit", formatMoney(m.profit.value), { source: m.profit.source })}
        ${metricCard("Views", m.views.value, { source: m.views.source })}
        ${metricCard("Watch time (s)", m.watch.value, { source: m.watch.source })}
        ${metricCard("Followers gained", m.followers.value, { source: m.followers.source })}
        ${metricCard("Ad spend", formatMoney(m.spend.value), { source: m.spend.source })}
        ${metricCard("ROAS", m.roas.value, { source: "requires attributed revenue" })}
      </div>
      ${
        m.goalProgress
          ? `<div class="goal"><h2>30-day revenue goal</h2><p>${escapeHtml(String(m.goalProgress.pct))}% · ${escapeHtml(formatMoney(m.goalProgress.current) || "UNKNOWN")} / ${escapeHtml(formatMoney(m.goalProgress.target) || "")}</p></div>`
          : ""
      }
      <h2>Platform health</h2>
      ${table(
        ["Platform", "Status", "Mode", "Live verified"],
        m.platforms.items.map((p) => [p.id, p.status, p.dataMode, p.liveVerified ? "YES" : "NO"]),
      )}
      <h2>Businesses</h2>
      ${table(
        ["ID", "Name", "Type"],
        m.businesses.map((b) => [b.id, b.name, b.type]),
      )}
      ${
        isRickIntegrationEnabled()
          ? (() => {
              const r = getRickOnlineStatus();
              return `<h2>Rick status</h2><p class="pill ${r.online ? "ok" : "bad"}">${escapeHtml(r.status)}</p><p>${escapeHtml(r.detail || "")}</p>`;
            })()
          : ""
      }
    </section>`;
  page(req, res, "Overview", body);
}

function revenuePage(req, res) {
  if (!requireAuth(req, res)) return;
  const metrics = listMetrics({}).filter((m) =>
    ["gross_revenue", "orders", "fees", "contribution_profit"].includes(m.metricName),
  );
  const body = `
    <section>
      <h1>Revenue</h1>
      <p class="lede">Provenance preserved. SAMPLE/FIXTURE never presented as LIVE.</p>
      ${table(
        ["Business", "Metric", "Value", "Platform", "Upstream", "Source ref"],
        metrics.map((m) => [
          m.businessId,
          m.metricName,
          m.value == null ? "UNKNOWN" : m.value,
          m.platform,
          m.upstream?.source,
          m.sourceRef,
        ]),
      )}
    </section>`;
  page(req, res, "Revenue", body);
}

function adsPage(req, res) {
  if (!requireAuth(req, res)) return;
  const metrics = listMetrics({}).filter((m) =>
    ["ad_spend", "attributed_revenue", "roas"].includes(m.metricName),
  );
  const csrf = getCsrf(req);
  const body = `
    <section>
      <h1>Advertising</h1>
      <p class="lede">READ ONLY. ROAS is UNKNOWN unless attributed revenue exists. ETSY_ADS = ${escapeHtml(ETSY_ADS_STATUS)}.</p>
      <div class="actions">
        <form method="post" action="/sync/connectors" class="inline">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <input type="hidden" name="force_fixture" value="1"/>
          <input type="hidden" name="platform" value="Meta Ads"/>
          <button type="submit">Sync Meta Ads (fixture/read)</button>
        </form>
        <form method="post" action="/sync/connectors" class="inline">
          <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
          <input type="hidden" name="force_fixture" value="1"/>
          <input type="hidden" name="platform" value="TikTok Ads"/>
          <button type="submit">Sync TikTok Ads (fixture/read)</button>
        </form>
      </div>
      <p class="note">Not available: Pause · Start · Edit · Change budget · Create/Duplicate campaign</p>
      ${table(
        ["Business", "Metric", "Value", "Campaign", "Upstream"],
        metrics.map((m) => [
          m.businessId,
          m.metricName,
          m.value == null ? "UNKNOWN" : m.value,
          m.campaignId || "—",
          m.upstream?.source,
        ]),
      )}
    </section>`;
  page(req, res, "Ads", body);
}

async function connectionsPage(req, res) {
  if (!requireAuth(req, res)) return;
  const summary = await connectionSummary();
  const items = summary.items;
  const live = summary.livePlatformDataVerified ? "YES" : "NO";
  const csrf = getCsrf(req);
  const body = `
    <section>
      <h1>Connection center</h1>
      <p class="lede">LIVE PLATFORM DATA VERIFIED: <strong>${live}</strong> — Stage 2 read connectors. No platform writes.</p>
      ${table(
        ["Platform", "Status", "Mode", "Last success", "Freshness", "Records", "Live verified", "Detail"],
        items.map((p) => [
          p.id,
          p.status,
          p.dataMode,
          p.lastSuccess || "—",
          p.freshness || "—",
          String(p.recordsAccepted ?? p.recordsReceived ?? 0),
          p.liveVerified ? "YES" : "NO",
          p.detail || p.lastError || "",
        ]),
      )}
      <p class="note">Etsy Ads: ${escapeHtml(ETSY_ADS_STATUS)}</p>
      <form method="post" action="/sync/connectors" class="inline">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
        <input type="hidden" name="force_fixture" value="1"/>
        <button type="submit">Sync all connectors (fixture read-only)</button>
      </form>
      <form method="post" action="/sync/platforms" class="inline">
        <input type="hidden" name="csrf" value="${escapeHtml(csrf)}"/>
        <button type="submit">Refresh status only</button>
      </form>
      <p><a href="/data-health">Data health</a></p>
    </section>`;
  page(req, res, "Connections", body);
}

function dataHealthPage(req, res) {
  if (!requireAuth(req, res)) return;
  const flags = liveVerifiedFlags();
  const health = healthPayload();
  const body = `
    <section>
      <h1>Data health</h1>
      <p class="lede">Modes: LIVE · FIXTURE · IMPORT · MANUAL · UNKNOWN — never silent mix.</p>
      <ul class="kv">
        <li><span>Global LIVE verified</span><span>${flags.global ? "YES" : "NO"}</span></li>
        <li><span>YouTube</span><span>${flags.YouTube ? "LIVE VERIFIED" : "NOT LIVE"}</span></li>
        <li><span>Meta / Facebook</span><span>${flags.Facebook ? "LIVE VERIFIED" : "NOT LIVE"}</span></li>
        <li><span>TikTok</span><span>${flags.TikTok ? "LIVE VERIFIED" : "NOT LIVE"}</span></li>
        <li><span>Etsy</span><span>${flags.Etsy ? "LIVE VERIFIED" : "NOT LIVE"}</span></li>
        <li><span>KDP</span><span>${settingGet("kdp_import_verified") === "1" ? "IMPORT VERIFIED" : "IMPORT PATH READY"}</span></li>
        <li><span>Health mode</span><span>${escapeHtml(health.mode)}</span></li>
      </ul>
      ${table(
        ["Platform", "Status", "Detail"],
        health.platforms.map((p) => [p.platform, p.status, p.detail]),
      )}
    </section>`;
  page(req, res, "Data health", body);
}

function alertsPage(req, res) {
  if (!requireAuth(req, res)) return;
  const analytics = isRickIntegrationEnabled() ? readAnalytics() : { anomalies: [], status: "DISABLED" };
  const body = `
    <section>
      <h1>Alerts / anomalies</h1>
      <p class="lede">From Rick Analytics when connected. No invented alerts.</p>
      ${
        analytics.status !== "CONNECTED"
          ? emptyState(analytics.status || "NOT CONNECTED", analytics.detail || "NO DATA")
          : table(
              ["Type", "Entity", "Status", "Detail"],
              (analytics.anomalies || []).map((a) => [
                a.type || a.kind || a.anomalyType,
                a.entityId || a.entity,
                a.status,
                a.detail || a.message || "",
              ]),
            )
      }
    </section>`;
  page(req, res, "Alerts", body);
}

function activityPage(req, res) {
  if (!requireAuth(req, res)) return;
  const feed = readActivity();
  const body = `
    <section>
      <h1>Activity</h1>
      ${table(
        ["When", "Type", "Source", "Detail"],
        feed.events.map((e) => [e.at, e.type, e.source, e.detail]),
      )}
    </section>`;
  page(req, res, "Activity", body);
}

function diagnosticsPage(req, res) {
  if (!requireAuth(req, res)) return;
  const rick = getRickOnlineStatus();
  const syncs = latestSyncRuns(5);
  const errors = getDb()
    .prepare(`SELECT kind, detail, at FROM security_events ORDER BY id DESC LIMIT 15`)
    .all()
    .map((e) => ({ ...e, detail: redactSecretsInText(e.detail || "") }));
  const body = `
    <section>
      <h1>Diagnostics</h1>
      <ul class="kv">
        <li><span>App version</span><span>1.0.0-stage1</span></li>
        <li><span>Node</span><span>${escapeHtml(process.version)}</span></li>
        <li><span>Database</span><span>ok (sqlite)</span></li>
        <li><span>Schema version</span><span>${escapeHtml(String(getSchemaVersion()))}</span></li>
        <li><span>Setup state</span><span>${escapeHtml(setupState())}</span></li>
        <li><span>Data mode</span><span>${escapeHtml(dataMode())}</span></li>
        <li><span>Rick</span><span>${escapeHtml(rick.status)} — ${escapeHtml(rick.detail || "")}</span></li>
        <li><span>PWA</span><span>manifest + SW (no auth page cache)</span></li>
        <li><span>Licensing</span><span>${escapeHtml(licenseStatus().status)}</span></li>
        <li><span>Live platform data</span><span>NO</span></li>
      </ul>
      <h2>Recent syncs</h2>
      ${table(
        ["Kind", "OK", "Received", "Written", "Duration", "Started"],
        syncs.map((s) => [s.kind, s.ok ? "yes" : "no", s.records_received, s.records_written, s.duration_ms, s.started_at]),
      )}
      <h2>Recent security events (sanitized)</h2>
      ${table(
        ["Kind", "Detail", "At"],
        errors.map((e) => [e.kind, e.detail, e.at]),
      )}
    </section>`;
  page(req, res, "Diagnostics", body);
}

function securityPage(req, res) {
  if (!requireAuth(req, res)) return;
  const https =
    req.headers["x-forwarded-proto"] === "https" || process.env.FORCE_HTTPS === "1";
  const last = getDb()
    .prepare(`SELECT kind, at FROM security_events ORDER BY id DESC LIMIT 1`)
    .get();
  const body = `
    <section>
      <h1>Security</h1>
      <ul class="kv">
        <li><span>HTTPS</span><span>${https ? "yes" : "local/dev"}</span></li>
        <li><span>Session</span><span>HttpOnly · SameSite=Lax · 12h · hashed password</span></li>
        <li><span>Login protection</span><span>lockout after failures</span></li>
        <li><span>Rick analytics auth</span><span>Bearer token (timing-safe)</span></li>
        <li><span>CSRF</span><span>state-changing forms</span></li>
        <li><span>Last security event</span><span>${escapeHtml(last ? `${last.kind} @ ${last.at}` : "none")}</span></li>
        <li><span>Platform credentials</span><span>not verified live</span></li>
      </ul>
      <p class="note">Secret values are never shown on this page.</p>
    </section>`;
  page(req, res, "Security", body);
}

function rickGate(req, res) {
  if (!requireAuth(req, res)) return false;
  if (!isRickIntegrationEnabled()) {
    page(req, res, "Rick", emptyState("Rick integration disabled", "Set RICK_INTEGRATION_ENABLED to enable."));
    return false;
  }
  return true;
}

function rickOverviewPage(req, res) {
  if (!rickGate(req, res)) return;
  const o = readOverview();
  const flags = liveVerifiedFlags();
  const platLine = [
    `YouTube ${flags.YouTube ? "LIVE" : "NOT CONNECTED"}`,
    `Meta ${flags.Facebook ? "LIVE" : "NOT CONNECTED"}`,
    `TikTok ${flags.TikTok ? "LIVE" : flags.TikTok === false ? "AUTH REQUIRED / NOT CONNECTED" : "NOT CONNECTED"}`,
    `Etsy ${flags.Etsy ? "LIVE" : "NOT CONNECTED"}`,
  ].join(" · ");
  if (!o.online) {
    page(
      req,
      res,
      "Rick Overview",
      `<section><h1>Rick Overview</h1>${emptyState("RICK OFFLINE", o.detail || "NOT CONNECTED / NO DATA")}<p>Business dashboard remains available.</p><p class="note">${escapeHtml(platLine)}</p></section>`,
    );
    return;
  }
  const body = `
    <section>
      <h1>Rick Overview</h1>
      <p class="lede">Platform data health: ${escapeHtml(platLine)}</p>
      <div class="metrics">
        ${metricCard("Status", o.status)}
        ${metricCard("Autonomy", o.autonomyMode)}
        ${metricCard("Active tasks", o.activeTasks)}
        ${metricCard("Queued tasks", o.queuedTasks)}
        ${metricCard("Blocked tasks", o.blockedTasks)}
        ${metricCard("Active workers", o.activeWorkers)}
        ${metricCard("Waiting approvals", o.waitingApprovals)}
        ${metricCard("Security", o.securityStatus)}
      </div>
      <ul class="kv">
        <li><span>Latest Scout</span><span>${escapeHtml(o.latestScout ? JSON.stringify(o.latestScout) : "NO DATA")}</span></li>
        <li><span>Latest Research</span><span>${escapeHtml(o.latestResearch ? o.latestResearch.question : "NO DATA")}</span></li>
        <li><span>Latest software project</span><span>${escapeHtml(o.latestSoftwareProject?.name || "NO DATA")}</span></li>
      </ul>
      <form method="post" action="/sync/rick" class="inline">
        <input type="hidden" name="csrf" value="${escapeHtml(getCsrf(req))}"/>
        <button type="submit">Sync Rick read models (read-only)</button>
      </form>
    </section>`;
  page(req, res, "Rick Overview", body);
}

function rickTablePage(req, res, title, headers, rows, status, detail) {
  if (!rickGate(req, res)) return;
  const body = `
    <section>
      <h1>${escapeHtml(title)}</h1>
      <p class="pill">${escapeHtml(status)}</p>
      ${status !== "CONNECTED" || !rows.length ? emptyState(status === "CONNECTED" ? "NO DATA" : status, detail || "NOT CONNECTED / NO DATA") : table(headers, rows)}
      ${title === "Approvals" ? `<p class="note">Stage 1: READ ONLY. Consequential approvals must go through Rick's policy system.</p>` : ""}
    </section>`;
  page(req, res, title, body);
}

async function handleSync(req, res, kind) {
  const body = await readBody(req);
  if (!requireAuth(req, res)) return;
  if (!requireCsrf(req, body)) {
    send(res, 403, "CSRF rejected");
    return;
  }
  if (kind === "platforms") syncPlatformsReadOnly();
  if (kind === "rick") syncRickReadOnly();
  if (kind === "connectors") {
    const r = await syncConnectorsReadOnly({
      forceFixture: body.force_fixture === "1" || body.force_fixture === "true",
      platform: body.platform || undefined,
      backfillDays: Number(body.backfill_days) || 30,
      importText: body.import_text || undefined,
    });
    const kdp = (r.results || []).find((x) => x.platform === "KDP");
    if (kdp && kdp.mode === "IMPORT" && (kdp.recordsAccepted || 0) > 0) {
      settingSet("kdp_import_verified", "1");
    }
  }
  const dest = req.headers.referer?.includes("/rick")
    ? "/rick"
    : req.headers.referer?.includes("/data-health")
      ? "/data-health"
      : req.headers.referer?.includes("/ads")
        ? "/ads"
        : "/connections";
  redirect(res, dest);
}

function analyticsBusinesses(req, res) {
  if (!isAnalyticsBearerAuthed(req)) {
    send(res, 401, { error: "AUTH_REQUIRED" });
    return;
  }
  send(res, 200, { businesses: listBusinesses() });
}

function analyticsMetrics(req, res) {
  if (!isAnalyticsBearerAuthed(req)) {
    send(res, 401, { error: "AUTH_REQUIRED" });
    return;
  }
  const u = new URL(req.url, "http://local");
  const metrics = listMetrics({
    businessId: u.searchParams.get("businessId") || undefined,
    periodStart: u.searchParams.get("periodStart") || undefined,
    periodEnd: u.searchParams.get("periodEnd") || undefined,
    since: u.searchParams.get("since") || undefined,
    limit: u.searchParams.get("limit") || undefined,
    metrics: u.searchParams.get("metrics") || undefined,
  });
  send(res, 200, { metrics });
}

function analyticsHealth(req, res) {
  if (!isAnalyticsBearerAuthed(req)) {
    send(res, 401, { error: "AUTH_REQUIRED" });
    return;
  }
  send(res, 200, healthPayload());
}

function legacyLedger(req, res, platformId) {
  if (!isRickApiKeyAuthed(req)) {
    send(res, 401, { error: "AUTH_REQUIRED" });
    return;
  }
  if (platformId) {
    const metrics = listMetrics({}).filter(
      (m) => String(m.platform).toLowerCase() === String(platformId).toLowerCase(),
    );
    send(res, 200, { platform: platformId, metrics, dataMode: dataMode() });
    return;
  }
  send(res, 200, legacyLedgerSummary());
}

const server = http.createServer(async (req, res) => {
  try {
    applySecurityHeaders(req, res);
    const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
    const p = url.pathname;
    const method = req.method || "GET";

    // Static public assets
    if (method === "GET" && (p.startsWith("/styles") || p.startsWith("/icons") || p.startsWith("/manifest") || p.startsWith("/sw") || p.startsWith("/pwa"))) {
      const file = staticFile(p);
      if (file) {
        const ext = path.extname(file);
        const buf = readFileSync(file);
        send(res, 200, buf, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          "Cache-Control": p.includes("sw") ? "no-cache" : "public, max-age=3600",
        });
        return;
      }
    }

    // Analytics API (Bearer)
    if (p === "/api/analytics/businesses" && method === "GET") return analyticsBusinesses(req, res);
    if (p === "/api/analytics/metrics" && method === "GET") return analyticsMetrics(req, res);
    if (p === "/api/analytics/health" && method === "GET") return analyticsHealth(req, res);

    // Legacy ledger
    if (p === "/api/ledger/summary" && method === "GET") return legacyLedger(req, res);
    if (p.startsWith("/api/ledger/platform/") && method === "GET") {
      return legacyLedger(req, res, p.split("/").pop());
    }

    // Setup gate
    if (!isConfigured() && p !== "/setup" && !p.startsWith("/api/")) {
      redirect(res, "/setup");
      return;
    }

    if (p === "/setup" && method === "GET") return setupWizardGet(req, res);
    if (p === "/setup" && method === "POST") return setupWizardPost(req, res);
    if (p === "/login" && method === "GET") return loginGet(req, res);
    if (p === "/login" && method === "POST") return loginPost(req, res);
    if (p === "/logout" && method === "POST") return logoutPost(req, res);

    if (p === "/" && method === "GET") return dashboardHome(req, res);
    if (p === "/revenue" && method === "GET") return revenuePage(req, res);
    if (p === "/ads" && method === "GET") return adsPage(req, res);
    if (p === "/connections" && method === "GET") return connectionsPage(req, res);
    if (p === "/data-health" && method === "GET") return dataHealthPage(req, res);
    if (p === "/alerts" && method === "GET") return alertsPage(req, res);
    if (p === "/activity" && method === "GET") return activityPage(req, res);
    if (p === "/diagnostics" && method === "GET") return diagnosticsPage(req, res);
    if (p === "/security" && method === "GET") return securityPage(req, res);

    if (p === "/sync/platforms" && method === "POST") return handleSync(req, res, "platforms");
    if (p === "/sync/rick" && method === "POST") return handleSync(req, res, "rick");
    if (p === "/sync/connectors" && method === "POST") return handleSync(req, res, "connectors");
    // Rick Command Center
    if (p === "/rick" && method === "GET") return rickOverviewPage(req, res);
    if (p === "/rick/tasks" && method === "GET") {
      const r = readTasks();
      return rickTablePage(
        req,
        res,
        "Tasks",
        ["Task", "Project", "Owner", "Priority", "Status", "Phase", "Blocked", "Verification"],
        r.tasks.map((t) => [t.title, t.project, t.owner, t.priority, t.status, t.phase, t.blockedReason, t.verification]),
        r.status,
        r.detail,
      );
    }
    if (p === "/rick/projects" && method === "GET") {
      const r = readProjects();
      return rickTablePage(
        req,
        res,
        "Projects",
        ["Name", "Kind", "Status", "Updated"],
        r.projects.map((x) => [x.name, x.kind, x.status, x.updatedAt]),
        r.status,
        r.detail,
      );
    }
    if (p === "/rick/workers" && method === "GET") {
      const r = readWorkers();
      return rickTablePage(
        req,
        res,
        "Workers",
        ["Worker", "Type", "Status", "Task", "Last activity", "Verification", "Reliability", "Location"],
        r.workers.map((w) => [w.name, w.type, w.status, w.currentTask, w.lastActivity, w.verification, w.reliability, w.location]),
        r.status,
        r.detail,
      );
    }
    if (p === "/rick/research" && method === "GET") {
      const r = readResearch();
      return rickTablePage(
        req,
        res,
        "Research",
        ["Question", "Mode", "Sources", "Freshness", "Conflicts", "Claims", "Evidence", "Status"],
        r.runs.map((x) => [x.question, x.mode, x.sourceCount, x.freshness, x.conflicts, x.claims, x.evidence, x.status]),
        r.status,
        r.detail,
      );
    }
    if (p === "/rick/trends" && method === "GET") {
      const r = readTrends();
      return rickTablePage(
        req,
        res,
        "Trends",
        ["Topic", "Direction", "Momentum", "Confidence", "Window", "Quality", "Limitations", "Updated"],
        r.trends.map((t) => [t.topic, t.direction, t.momentum, t.confidence, t.timeWindow, t.sourceQuality, t.limitations, t.lastUpdate]),
        r.status,
        r.detail,
      );
    }
    if (p === "/rick/opportunities" && method === "GET") {
      const r = readOpportunities();
      return rickTablePage(
        req,
        res,
        "Opportunities",
        ["Opportunity", "Category", "Confidence", "Trend", "Status", "Validation", "Automation fit", "Next"],
        r.opportunities.map((o) => [o.title, o.category, o.confidence, o.trend, o.status, o.validation, o.automationFit, o.nextAction]),
        r.status,
        r.detail,
      );
    }
    if (p === "/rick/analytics" && method === "GET") {
      const r = readAnalytics();
      const rows = [
        ...r.snapshots.map((s) => ["snapshot", s.entityId || s.id, s.periodEnd || s.at, JSON.stringify(s.metrics || s).slice(0, 80)]),
        ...r.anomalies.map((a) => ["anomaly", a.type || a.kind, a.entityId, a.detail || ""]),
        ...r.goals.map((g) => ["goal", g.metricName || g.metric, g.entityId, g.targetValue || g.target]),
      ];
      return rickTablePage(req, res, "Analytics", ["Kind", "Key", "Entity/Period", "Detail"], rows, r.status, r.detail);
    }
    if (p === "/rick/approvals" && method === "GET") {
      const r = readApprovals();
      return rickTablePage(
        req,
        res,
        "Approvals",
        ["Title", "Status", "Risk", "Created", "Source"],
        r.approvals.map((a) => [a.title, a.status, a.risk, a.createdAt, a.source]),
        r.status,
        r.detail,
      );
    }
    if (p === "/rick/activity" && method === "GET") return activityPage(req, res);
    if (p === "/rick/security" && method === "GET") return securityPage(req, res);
    if (p === "/rick/system" && method === "GET") return diagnosticsPage(req, res);

    send(res, 404, "Not found");
  } catch (err) {
    insertSystemEvent("ERROR", redactSecretsInText(String(err?.stack || err)).slice(0, 500));
    send(res, 500, "Internal error");
  }
});

boot();

if (process.env.CD_TEST_MODE !== "1") {
  server.listen(PORT, HOST, () => {
    console.log(`Control Deck listening on http://${HOST}:${PORT}`);
    console.log(`Setup state: ${setupState()}`);
    console.log(`LIVE PLATFORM DATA VERIFIED: NO`);
  });
}

export { server, boot, PORT, HOST };
