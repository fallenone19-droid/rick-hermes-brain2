/**
 * Cost-efficiency monthly report summary for Health (read-only).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { hermesHome } from "./poll-status.js";

function readJson(file) {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
}

export function readRickCostEfficiencyHealth(env = process.env, now = new Date()) {
  const home = hermesHome(env);
  const dir = path.join(home, "rick-cost-efficiency", "reports");
  let latestPath = null;
  let parsed = null;
  if (existsSync(dir)) {
    const names = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort();
    const last = names[names.length - 1];
    if (last) {
      latestPath = path.join(dir, last);
      parsed = readJson(latestPath);
    }
  }

  if (!parsed || parsed.kind !== "rick_cost_efficiency_monthly_v1") {
    return {
      ok: false,
      month: null,
      productsTracked: 0,
      proposalCount: 0,
      topProposal: null,
      stale: true,
      label:
        "No monthly cost-efficiency report yet — run scripts/rick-cost-efficiency-monthly.mts after ledger entries.",
      path: latestPath,
    };
  }

  const proposals = Array.isArray(parsed.proposals) ? parsed.proposals : [];
  const generated = Date.parse(parsed.generatedAt || "");
  const stale =
    !Number.isFinite(generated) ||
    now.getTime() - generated > 35 * 24 * 60 * 60 * 1000;
  const top = proposals[0] || null;
  const ok = !stale && proposals.length > 0;
  const label = `Month ${parsed.month} — ${parsed.productsTracked} products, ${proposals.length} savings proposals${
    stale ? " (STALE — re-run monthly script)" : ""
  }${top ? ` · top: ${top.title}` : ""}`;

  return {
    ok,
    month: String(parsed.month || ""),
    productsTracked: Number(parsed.productsTracked) || 0,
    proposalCount: proposals.length,
    topProposal: top ? top.title : null,
    stale,
    label,
    path: latestPath,
  };
}

export function renderRickCostEfficiencyHealthHtml(block) {
  const month = block.month || "—";
  return `<h2>Cost efficiency (finished products)</h2>
    <p data-health-rick-cost-efficiency="1">${block.label || "No data"}</p>
    <p class="note">Last report month: ${month}. Record each gate-ready product with <code>scripts/rick-cost-efficiency-record.mts</code>; run <code>scripts/rick-cost-efficiency-monthly.mts</code> for savings proposals. Ships switched OFF until you run the scripts — nothing changes automatically.</p>`;
}
