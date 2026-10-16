import { LOCAL_CS_SAFETY } from "./contracts.js";
import type { LocalCsClient, QualityCheck } from "./types.js";

const BANNED_PROMISE_PATTERNS = [
  /\bguarantee(d)?\b/i,
  /\b100%\b/i,
  /\bfinal price\b/i,
  /\bwe promise\b/i,
  /\bwill definitely\b/i,
  /\blowest price\b/i,
];

const REQUIRED_DISCLOSURE_FRAGMENTS = ["automated", "not binding", "owner", "human"];

function checkDisclosure(client: LocalCsClient): { id: string; pass: boolean; detail: string } {
  const text = `${client.disclosure.bannerText} ${client.disclosure.shortLabel}`.toLowerCase();
  const missing = REQUIRED_DISCLOSURE_FRAGMENTS.filter((f) => !text.includes(f));
  return {
    id: "disclosure_present",
    pass: missing.length === 0,
    detail: missing.length ? `disclosure missing tokens: ${missing.join(", ")}` : "disclosure mentions automation and human handoff",
  };
}

function checkNoPricePromises(client: LocalCsClient): { id: string; pass: boolean; detail: string } {
  const corpus = [
    ...client.faq.map((f) => f.answer),
    ...client.priceRanges.map((p) => `${p.rangeText} ${p.disclaimer}`),
    client.disclosure.bannerText,
    ...Object.values(client.flows).map((f) => `${f.description} ${f.successMessage}`),
  ].join("\n");
  const softened = corpus.replace(/\bnot a final price\b/gi, "").replace(/\bno final price\b/gi, "");
  for (const re of BANNED_PROMISE_PATTERNS) {
    if (re.test(softened)) {
      return { id: "no_price_promises", pass: false, detail: `banned promise pattern: ${re}` };
    }
  }
  return { id: "no_price_promises", pass: true, detail: "no final-price or guarantee language" };
}

function checkPriceEstimatesLabeled(client: LocalCsClient): { id: string; pass: boolean; detail: string } {
  if (client.priceRanges.length === 0) {
    return { id: "price_estimates", pass: true, detail: "no price ranges (optional)" };
  }
  const bad = client.priceRanges.filter((p) => !/estimate/i.test(p.disclaimer));
  return {
    id: "price_estimates",
    pass: bad.length === 0,
    detail: bad.length ? `price range missing estimate disclaimer: ${bad.map((b) => b.service).join(", ")}` : "all price ranges labeled as estimates",
  };
}

function checkFlowsComplete(client: LocalCsClient): { id: string; pass: boolean; detail: string } {
  const quoteFields = new Set(client.flows.quoteRequest.fields.map((f) => f.id));
  const requiredQuote = ["name", "contact", "need"];
  const missingQuote = requiredQuote.filter((id) => !quoteFields.has(id));
  const schedFields = client.flows.scheduling.fields.map((f) => f.id.toLowerCase());
  const hasWindow = schedFields.some((id) => id.includes("window") || id.includes("time"));
  return {
    id: "intake_flows",
    pass: missingQuote.length === 0 && hasWindow,
    detail:
      missingQuote.length > 0
        ? `quote flow missing fields: ${missingQuote.join(", ")}`
        : hasWindow
          ? "lead, quote, and scheduling flows present"
          : "scheduling flow needs a preferred-time field",
  };
}

function checkEscalation(client: LocalCsClient): { id: string; pass: boolean; detail: string } {
  const hasKeyword = client.escalation.some((r) => r.trigger === "keyword" && (r.keywords?.length ?? 0) > 0);
  const hasHandoff = client.escalation.some((r) => /owner|human|team/i.test(r.messageToVisitor));
  return {
    id: "escalation_rules",
    pass: hasKeyword && hasHandoff,
    detail: hasKeyword && hasHandoff ? "escalation keywords and handoff copy present" : "need keyword escalation and human handoff message",
  };
}

function checkFollowUpsDraftOnly(client: LocalCsClient): { id: string; pass: boolean; detail: string } {
  const bad = client.followUpTemplates.filter((t) => t.status !== "DRAFT_NOT_SENT");
  return {
    id: "followups_draft",
    pass: bad.length === 0,
    detail: bad.length ? "follow-up templates must stay DRAFT_NOT_SENT" : "follow-up templates are draft-only",
  };
}

function checkSafetyFrozen(): { id: string; pass: boolean; detail: string } {
  const values = Object.values(LOCAL_CS_SAFETY);
  const pass = values.every((v) => v === "DISABLED");
  return {
    id: "safety_disabled",
    pass,
    detail: pass ? "all outbound paths DISABLED" : "safety flags must remain DISABLED in core build",
  };
}

export function runQualityCheck(client: LocalCsClient): QualityCheck {
  const checks = [
    checkDisclosure(client),
    checkNoPricePromises(client),
    checkPriceEstimatesLabeled(client),
    checkFlowsComplete(client),
    checkEscalation(client),
    checkFollowUpsDraftOnly(client),
    checkSafetyFrozen(),
  ];
  const status = checks.every((c) => c.pass) ? "PASS" : "FAIL";
  return {
    status,
    checks,
    checkedAt: new Date().toISOString(),
  };
}
