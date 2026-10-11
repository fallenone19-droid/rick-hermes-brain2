/**
 * Market page. Reads the latest report file. Never invents numbers.
 */
import fs from "node:fs";
import { escapeHtml } from "./html.js";
import { businessSubnavHtml } from "./nav.js";

export function marketReportPath() {
  if (process.env.RICK_MARKET_REPORT_PATH) return process.env.RICK_MARKET_REPORT_PATH;
  const vault = process.env.RICK_VAULT || "/mnt/c/Users/falle/OneDrive/Desktop/RickVault";
  return `${vault}/07 Knowledge/Skills/real-market-data-report.json`;
}

export function loadMarketReport() {
  const file = marketReportPath();
  if (!fs.existsSync(file)) {
    return { status: "NO_DATA", reason: "report file missing", generatedAt: null, report: null };
  }
  try {
    const report = JSON.parse(fs.readFileSync(file, "utf8"));
    const live = report?.etsy?.status === "LIVE" || report?.youtube?.status === "LIVE";
    return {
      status: live ? "LIVE" : "NO_DATA",
      reason: live ? "" : report?.etsy?.reason || report?.youtube?.reason || "NO DATA",
      generatedAt: report?.generatedAt || null,
      report,
    };
  } catch {
    return { status: "NO_DATA", reason: "report unreadable", generatedAt: null, report: null };
  }
}

function cell(value) {
  if (!value || value.status !== "LIVE" || value.value == null) return "NO DATA";
  return `${value.value} · ${value.source} @ ${value.observedAt}`;
}

export function marketPageHtml() {
  const loaded = loadMarketReport();
  const report = loaded.report;
  const etsyRows = report?.etsy?.rows || [];
  const ideas = report?.youtube?.ideas || [];
  const trends = report?.trends?.rows || [];
  const etsy = etsyRows.length
    ? etsyRows
        .map(
          (row, index) => `<tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(row.keyword || "")}</td>
            <td>${escapeHtml(cell(row.demandVsCompetition))}</td>
            <td>${escapeHtml(cell(row.listingCount))}</td>
            <td>${escapeHtml(cell(row.medianFavorites))}</td>
            <td>${escapeHtml(row.examples?.[0]?.title || "NO DATA")}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="6">NO DATA${loaded.reason ? ` — ${escapeHtml(loaded.reason)}` : ""}</td></tr>`;
  const videos = ideas.length
    ? ideas
        .map(
          (row, index) => `<tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(row.keyword || "")}</td>
            <td>${escapeHtml(row.title || "NO DATA")}</td>
            <td>${escapeHtml(cell(row.views))}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="4">NO DATA</td></tr>`;
  const trendRows = trends.length
    ? trends
        .map(
          (row) => `<tr>
            <td>${escapeHtml(row.keyword || "")}</td>
            <td>${escapeHtml(row.direction || "NO_DATA")}</td>
            <td>${escapeHtml(cell(row.average))}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="3">NO DATA</td></tr>`;
  return `<div class="page-shell">
  <header class="page-hero">
    <h1>Market</h1>
    <p class="lede">Read-only demand, competition, and trend direction. Sample numbers are not shown.</p>
  </header>
  ${businessSubnavHtml("/market", escapeHtml)}
    <p class="note">Report time: ${escapeHtml(loaded.generatedAt || "NO DATA")}</p>
    <section class="dash-card">
      <h2>Etsy printable and planner niches</h2>
      <table class="data">
        <thead><tr><th>#</th><th>Keyword</th><th>Demand vs competition</th><th>Active listings</th><th>Median favorites</th><th>Example</th></tr></thead>
        <tbody>${etsy}</tbody>
      </table>
    </section>
    <section class="dash-card">
      <h2>YouTube ideas</h2>
      <table class="data">
        <thead><tr><th>#</th><th>Keyword</th><th>Example video</th><th>Views</th></tr></thead>
        <tbody>${videos}</tbody>
      </table>
    </section>
    <section class="dash-card">
      <h2>Trends</h2>
      <table class="data">
        <thead><tr><th>Keyword</th><th>Direction</th><th>Average interest</th></tr></thead>
        <tbody>${trendRows}</tbody>
      </table>
    </section>
    <section class="dash-card">
      <h2>Paid tools</h2>
      <p>${escapeHtml(report?.paidTools || "Paid tools such as eRank and Keepa are not connected. A later spending gate can propose one with an expected value.")}</p>
    </section>
  </div>`;
}
