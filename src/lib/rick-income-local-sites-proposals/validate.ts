import type { OutreachBatchSpec, SenderProfile } from "./types.js";

const TIER_SETUP = new Set(["starter", "standard", "premium"]);
const TIER_CARE = new Set(["monitor", "care", "plus"]);

export function validateSenderProfile(raw: unknown): { ok: true; profile: SenderProfile } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Sender profile is not an object" };
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== 1) return { ok: false, error: "sender schemaVersion must be 1" };
  const senderName = String(o.senderName ?? "").trim();
  const senderEmail = String(o.senderEmail ?? "").trim();
  const senderPhone = String(o.senderPhone ?? "").trim();
  const optOutLine = String(o.optOutLine ?? "").trim();
  const lines = Array.isArray(o.physicalAddressLines)
    ? o.physicalAddressLines.map((l) => String(l).trim()).filter(Boolean)
    : [];
  if (!senderName) return { ok: false, error: "senderName is required" };
  if (!senderEmail.includes("@")) return { ok: false, error: "senderEmail must look like an email" };
  if (!senderPhone) return { ok: false, error: "senderPhone is required" };
  if (lines.length < 1) return { ok: false, error: "physicalAddressLines must have at least one line" };
  if (!optOutLine.toLowerCase().includes("not follow up") && !optOutLine.toLowerCase().includes("opt out")) {
    return { ok: false, error: "optOutLine must mention opt-out or not following up" };
  }
  return {
    ok: true,
    profile: {
      schemaVersion: 1,
      senderName,
      senderEmail,
      senderPhone,
      physicalAddressLines: lines,
      optOutLine,
    },
  };
}

export function validateOutreachBatch(raw: unknown): { ok: true; batch: OutreachBatchSpec } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Outreach batch is not an object" };
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== 1) return { ok: false, error: "batch schemaVersion must be 1" };
  if (!o.batchId || typeof o.batchId !== "string") return { ok: false, error: "batchId is required" };
  if (!Array.isArray(o.targets) || o.targets.length === 0) return { ok: false, error: "targets must be non-empty" };
  const targets: OutreachBatchSpec["targets"] = [];
  for (let i = 0; i < o.targets.length; i++) {
    const t = o.targets[i] as Record<string, unknown>;
    const prospectId = String(t.prospectId ?? "").trim();
    const recipientName = String(t.recipientName ?? "").trim();
    const recipientEmail = String(t.recipientEmail ?? "").trim();
    const siteObservation = String(t.siteObservation ?? "").trim();
    const setup = String(t.recommendedSetupTierId ?? "");
    const care = String(t.recommendedCareTierId ?? "");
    if (!prospectId) return { ok: false, error: `targets[${i}].prospectId is required` };
    if (!recipientName) return { ok: false, error: `targets[${i}].recipientName is required` };
    if (!recipientEmail) return { ok: false, error: `targets[${i}].recipientEmail is required` };
    if (!siteObservation) return { ok: false, error: `targets[${i}].siteObservation is required` };
    if (!TIER_SETUP.has(setup)) return { ok: false, error: `targets[${i}].recommendedSetupTierId invalid` };
    if (!TIER_CARE.has(care)) return { ok: false, error: `targets[${i}].recommendedCareTierId invalid` };
    targets.push({
      prospectId,
      recipientName,
      recipientEmail,
      siteObservation,
      recommendedSetupTierId: setup as OutreachBatchSpec["targets"][0]["recommendedSetupTierId"],
      recommendedCareTierId: care as OutreachBatchSpec["targets"][0]["recommendedCareTierId"],
    });
  }
  return {
    ok: true,
    batch: {
      schemaVersion: 1,
      roadmapItem: String(o.roadmapItem ?? "income-local-sites-proposals"),
      batchId: o.batchId,
      status: "draft_for_michael_approval",
      sendPolicy: "michael_sends_manually_only",
      targets,
    },
  };
}
