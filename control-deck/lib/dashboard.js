/**
 * Dashboard metrics helpers for UI (honesty-preserving).
 */
import { getDb, settingGet } from "./db.js";
import { listMetrics } from "./analytics-api.js";
import { dataMode } from "./seed.js";
import { connectionSummary } from "./platforms.js";

export function overviewModel() {
  const metrics = listMetrics({});
  const byName = (name) => {
    const rows = metrics.filter((m) => m.metricName === name);
    if (!rows.length) return { value: null, source: null };
    // Never mix SAMPLE and LIVE silently — if any non-live, label aggregate as mode
    const mode = dataMode();
    const summable = rows.filter((m) => m.value != null);
    if (!summable.length) return { value: null, source: mode };
    if (name === "contribution_profit" || name === "roas") {
      // If any unknown in set, overall UNKNOWN
      if (rows.some((m) => m.value == null)) return { value: null, source: mode };
    }
    if (name === "roas") {
      return { value: summable[0].value, source: mode };
    }
    const total = summable.reduce((a, m) => a + Number(m.value), 0);
    return { value: total, source: mode };
  };

  const revenue = byName("gross_revenue");
  const orders = byName("orders");
  const profit = byName("contribution_profit");
  const views = byName("views");
  const watch = byName("watch_time");
  const followers = byName("followers_gained");
  const spend = byName("ad_spend");
  const roas = byName("roas");

  const goal = getDb().prepare("SELECT * FROM goals LIMIT 1").get();
  let goalProgress = null;
  if (goal && revenue.value != null) {
    // target stored in cents for revenue goals historically — check unit
    const target =
      goal.metric_name.includes("revenue") && goal.target_value > 1000
        ? goal.target_value / 100
        : goal.target_value;
    goalProgress = {
      metric: goal.metric_name,
      target,
      current: revenue.value,
      pct: target ? Math.min(100, Math.round((revenue.value / target) * 100)) : null,
    };
  }

  return {
    revenue,
    orders,
    profit,
    views,
    watch,
    followers,
    spend,
    roas,
    goalProgress,
    platforms: connectionSummary(),
    dataMode: dataMode(),
    businesses: getDb().prepare("SELECT id, name, type FROM businesses").all(),
  };
}

export function formatMoney(v) {
  if (v == null) return null;
  return `$${Number(v).toFixed(2)}`;
}
