/**
 * Persist connector records into Control Deck source tables.
 * Dedup by source_ref. Supports ACTIVE / CORRECTED / SUPERSEDED history.
 */
import { getDb, insertSystemEvent } from "../db.js";
import { redactSecretsInText } from "../security.js";
import { randomSecret } from "../security.js";

export function updateConnectionRow(platform, patch) {
  const d = getDb();
  const existing = d.prepare("SELECT platform FROM platform_connections WHERE platform = ?").get(platform);
  if (!existing) {
    d.prepare(
      `INSERT INTO platform_connections
        (platform, status, data_mode, last_attempt, last_success, freshness, last_error, records_received, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      platform,
      patch.status || "NOT_CONNECTED",
      patch.data_mode || "UNAVAILABLE",
      patch.last_attempt || null,
      patch.last_success || null,
      patch.freshness || null,
      patch.last_error || null,
      patch.records_received || 0,
      patch.detail || null,
    );
  } else {
    d.prepare(
      `UPDATE platform_connections SET
        status = COALESCE(?, status),
        data_mode = COALESCE(?, data_mode),
        last_attempt = COALESCE(?, last_attempt),
        last_success = COALESCE(?, last_success),
        freshness = COALESCE(?, freshness),
        last_error = ?,
        records_received = COALESCE(?, records_received),
        detail = COALESCE(?, detail)
       WHERE platform = ?`,
    ).run(
      patch.status ?? null,
      patch.data_mode ?? null,
      patch.last_attempt ?? null,
      patch.last_success ?? null,
      patch.freshness ?? null,
      patch.last_error ?? null,
      patch.records_received ?? null,
      patch.detail ?? null,
      platform,
    );
  }

  // Extended columns from migration 3 (safe if present)
  try {
    if (patch.live_verified != null || patch.account_id || patch.records_accepted != null) {
      d.prepare(
        `UPDATE platform_connections SET
          live_verified = COALESCE(?, live_verified),
          account_id = COALESCE(?, account_id),
          records_accepted = COALESCE(?, records_accepted),
          records_rejected = COALESCE(?, records_rejected),
          records_duplicate = COALESCE(?, records_duplicate),
          cursor = COALESCE(?, cursor),
          last_error_code = ?
         WHERE platform = ?`,
      ).run(
        patch.live_verified ?? null,
        patch.account_id ?? null,
        patch.records_accepted ?? null,
        patch.records_rejected ?? null,
        patch.records_duplicate ?? null,
        patch.cursor ?? null,
        patch.last_error_code ?? null,
        platform,
      );
    }
  } catch {
    /* columns may not exist yet during mid-migrate tests */
  }
}

function upsertBySourceRef(table, sourceRef, insertFn, updateFn) {
  const d = getDb();
  const prior = d.prepare(`SELECT id, source_ref FROM ${table} WHERE source_ref = ?`).get(sourceRef);
  if (!prior) {
    insertFn();
    return { accepted: 1, duplicate: 0, corrected: 0 };
  }
  // Same source_ref → treat as duplicate unless correctable fields change (handled in updateFn)
  const changed = updateFn(prior.id);
  if (changed) return { accepted: 1, duplicate: 0, corrected: 1 };
  return { accepted: 0, duplicate: 1, corrected: 0 };
}

/**
 * @param {import('./types.js').PlatformSyncResult} result
 * @param {{ businessId?: string }} opts
 */
export function persistSyncResult(result, opts = {}) {
  const businessId = opts.businessId || defaultBusinessFor(result.platform);
  let accepted = 0;
  let duplicate = 0;
  let rejected = 0;
  const records = result.records || [];

  for (const rec of records) {
    try {
      if (rec.kind === "content") {
        const r = upsertContent(businessId, result, rec);
        accepted += r.accepted;
        duplicate += r.duplicate;
      } else if (rec.kind === "sale") {
        const r = upsertSale(businessId, result, rec);
        accepted += r.accepted;
        duplicate += r.duplicate;
      } else if (rec.kind === "ad") {
        const r = upsertAd(businessId, result, rec);
        accepted += r.accepted;
        duplicate += r.duplicate;
      } else if (rec.kind === "import_row") {
        const r = upsertSale(businessId, result, { ...rec, kind: "sale" });
        accepted += r.accepted;
        duplicate += r.duplicate;
      } else {
        rejected += 1;
      }
    } catch (e) {
      rejected += 1;
      insertSystemEvent(
        "SYNC_RECORD_REJECTED",
        redactSecretsInText(`${result.platform}: ${e.message}`).slice(0, 200),
      );
    }
  }

  // Observation history rows
  try {
    for (const rec of records) {
      if (!rec.sourceRef) continue;
      writeObservationHistory(result, rec);
    }
  } catch {
    /* optional table */
  }

  return {
    ...result,
    recordsAccepted: accepted,
    recordsDuplicate: duplicate + (result.recordsDuplicate || 0),
    recordsRejected: rejected + (result.recordsRejected || 0),
  };
}

function defaultBusinessFor(platform) {
  const p = String(platform).toLowerCase();
  if (p.includes("etsy") || p.includes("kdp") || p.includes("ads")) return "biz_etsy_print";
  return "biz_wife_creator";
}

function upsertContent(businessId, result, rec) {
  const d = getDb();
  const sourceRef = rec.sourceRef;
  const prior = d.prepare("SELECT id, views, watch_time FROM content_metrics WHERE source_ref = ?").get(sourceRef);
  const now = new Date().toISOString();
  const upstream =
    result.mode === "LIVE" ? "LIVE_PLATFORM_DATA" : result.mode === "IMPORT" ? "IMPORT" : result.mode;

  if (!prior) {
    d.prepare(
      `INSERT INTO content_metrics
        (id, business_id, platform, content_id, date, views, watch_time, engagement, followers_gained,
         creator_revenue_cents, source, source_ref, upstream_source, retrieved_at, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      rec.id || `cm_${randomSecret(6)}`,
      businessId,
      result.platform,
      rec.contentId || null,
      (rec.date || now).slice(0, 10),
      rec.views ?? null,
      rec.watchTime ?? null,
      rec.engagement ?? null,
      rec.followersGained ?? null,
      rec.creatorRevenueCents ?? null,
      result.mode,
      sourceRef,
      upstream,
      now,
      rec.publishedAt || null,
    );
    return { accepted: 1, duplicate: 0 };
  }
  // Correction if values changed
  if (
    (rec.views != null && Number(prior.views) !== Number(rec.views)) ||
    (rec.watchTime != null && Number(prior.watch_time) !== Number(rec.watchTime))
  ) {
    d.prepare(
      `UPDATE content_metrics SET views = ?, watch_time = ?, engagement = ?, followers_gained = ?,
        source = ?, upstream_source = ?, retrieved_at = ? WHERE id = ?`,
    ).run(
      rec.views ?? prior.views,
      rec.watchTime ?? prior.watch_time,
      rec.engagement ?? null,
      rec.followersGained ?? null,
      result.mode,
      upstream,
      now,
      prior.id,
    );
    return { accepted: 1, duplicate: 0 };
  }
  return { accepted: 0, duplicate: 1 };
}

function upsertSale(businessId, result, rec) {
  const d = getDb();
  const sourceRef = rec.sourceRef;
  const prior = d.prepare("SELECT id, revenue_cents FROM sales WHERE source_ref = ?").get(sourceRef);
  const now = new Date().toISOString();
  const upstream =
    result.mode === "LIVE" ? "LIVE_PLATFORM_DATA" : result.mode === "IMPORT" ? "IMPORT" : result.mode;

  if (!prior) {
    d.prepare(
      `INSERT INTO sales
        (id, business_id, platform, date, orders, units, revenue_cents, fees_cents, fulfillment_cents,
         refunds_cents, source, source_ref, upstream_source, upstream_record_id, retrieved_at, product_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      rec.id || `sale_${randomSecret(6)}`,
      businessId,
      result.platform,
      (rec.date || now).slice(0, 10),
      rec.orders ?? 1,
      rec.units ?? null,
      rec.revenueCents ?? null,
      rec.feesCents ?? null,
      rec.fulfillmentCents ?? null,
      rec.refundsCents ?? null,
      result.mode,
      sourceRef,
      upstream,
      rec.sourceRecordId || null,
      now,
      rec.productId || null,
    );
    return { accepted: 1, duplicate: 0 };
  }
  if (rec.revenueCents != null && Number(prior.revenue_cents) !== Number(rec.revenueCents)) {
    d.prepare(
      `UPDATE sales SET revenue_cents = ?, fees_cents = ?, units = ?, source = ?, upstream_source = ?, retrieved_at = ?
       WHERE id = ?`,
    ).run(
      rec.revenueCents,
      rec.feesCents ?? null,
      rec.units ?? null,
      result.mode,
      upstream,
      now,
      prior.id,
    );
    return { accepted: 1, duplicate: 0 };
  }
  return { accepted: 0, duplicate: 1 };
}

function upsertAd(businessId, result, rec) {
  const d = getDb();
  const sourceRef = rec.sourceRef;
  const prior = d
    .prepare("SELECT id, spend_cents, attributed_revenue_cents FROM ad_campaigns WHERE source_ref = ?")
    .get(sourceRef);
  const now = new Date().toISOString();
  const upstream =
    result.mode === "LIVE" ? "LIVE_PLATFORM_DATA" : result.mode === "IMPORT" ? "IMPORT" : result.mode;

  if (!prior) {
    d.prepare(
      `INSERT INTO ad_campaigns
        (id, business_id, platform, name, status, date, spend_cents, impressions, clicks, conversions,
         attributed_revenue_cents, source, source_ref, upstream_source, retrieved_at, campaign_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      rec.id || `ad_${randomSecret(6)}`,
      businessId,
      result.platform === "Meta Ads" || result.platform === "TikTok Ads" || result.platform === "Google Ads"
        ? "Other"
        : result.platform,
      rec.campaignName || null,
      rec.status || "active",
      (rec.date || now).slice(0, 10),
      rec.spendCents ?? null,
      rec.impressions ?? null,
      rec.clicks ?? null,
      rec.conversions ?? null,
      rec.attributedRevenueCents ?? null,
      result.mode,
      sourceRef,
      upstream,
      now,
      rec.campaignId || null,
    );
    return { accepted: 1, duplicate: 0 };
  }
  if (rec.spendCents != null && Number(prior.spend_cents) !== Number(rec.spendCents)) {
    d.prepare(
      `UPDATE ad_campaigns SET spend_cents = ?, attributed_revenue_cents = ?, impressions = ?, clicks = ?,
        source = ?, upstream_source = ?, retrieved_at = ? WHERE id = ?`,
    ).run(
      rec.spendCents,
      rec.attributedRevenueCents ?? prior.attributed_revenue_cents,
      rec.impressions ?? null,
      rec.clicks ?? null,
      result.mode,
      upstream,
      now,
      prior.id,
    );
    return { accepted: 1, duplicate: 0 };
  }
  return { accepted: 0, duplicate: 1 };
}

function writeObservationHistory(result, rec) {
  const d = getDb();
  const now = new Date().toISOString();
  d.prepare(
    `INSERT INTO source_observations
      (id, platform, source_ref, status, payload, retrieved_at, data_mode)
     VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?)`,
  ).run(
    `obs_${randomSecret(8)}`,
    result.platform,
    rec.sourceRef,
    JSON.stringify({
      kind: rec.kind,
      contentId: rec.contentId,
      campaignId: rec.campaignId,
      views: rec.views,
      revenueCents: rec.revenueCents,
      spendCents: rec.spendCents,
    }),
    now,
    result.mode,
  );
}
