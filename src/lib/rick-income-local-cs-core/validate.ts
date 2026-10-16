import { LOCAL_CS_CORE_SCHEMA, ROADMAP_ITEM } from "./contracts.js";
import type { LocalCsClient, LocalCsClientsBundle } from "./types.js";

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asString(v: unknown, field: string): string {
  if (typeof v !== "string" || !v.trim()) throw new Error(`${field} must be a non-empty string`);
  return v.trim();
}

function validateClient(raw: unknown): LocalCsClient {
  if (!isObject(raw)) throw new Error("client must be an object");
  const brand = raw.brand;
  if (!isObject(brand)) throw new Error("client.brand required");
  for (const key of ["primary", "accent", "surface", "text"] as const) {
    const c = asString(brand[key], `brand.${key}`);
    if (!HEX_COLOR.test(c)) throw new Error(`brand.${key} must be #RRGGBB`);
  }
  const disclosure = raw.disclosure;
  if (!isObject(disclosure)) throw new Error("client.disclosure required");
  const faq = raw.faq;
  if (!Array.isArray(faq) || faq.length < 3) throw new Error("client.faq needs at least 3 entries");
  const flows = raw.flows;
  if (!isObject(flows)) throw new Error("client.flows required");
  for (const key of ["leadCapture", "quoteRequest", "scheduling"] as const) {
    if (!isObject(flows[key])) throw new Error(`client.flows.${key} required`);
  }
  const followUpTemplates = raw.followUpTemplates;
  if (!Array.isArray(followUpTemplates)) throw new Error("client.followUpTemplates must be an array");

  return {
    clientId: asString(raw.clientId, "clientId"),
    displayName: asString(raw.displayName, "displayName"),
    trade: asString(raw.trade, "trade"),
    slug: asString(raw.slug, "slug"),
    serviceArea: asString(raw.serviceArea, "serviceArea"),
    hoursSummary: asString(raw.hoursSummary, "hoursSummary"),
    phoneDisplay: asString(raw.phoneDisplay, "phoneDisplay"),
    contactEmailPlaceholder: asString(raw.contactEmailPlaceholder, "contactEmailPlaceholder"),
    brand: {
      primary: asString(brand.primary, "brand.primary"),
      accent: asString(brand.accent, "brand.accent"),
      surface: asString(brand.surface, "brand.surface"),
      text: asString(brand.text, "brand.text"),
    },
    commercialTerms: isObject(raw.commercialTerms)
      ? {
          setupFeeUsd: typeof raw.commercialTerms.setupFeeUsd === "number" ? raw.commercialTerms.setupFeeUsd : undefined,
          monthlyCareFeeUsd:
            typeof raw.commercialTerms.monthlyCareFeeUsd === "number" ? raw.commercialTerms.monthlyCareFeeUsd : undefined,
          foundingSetupFeeUsd:
            typeof raw.commercialTerms.foundingSetupFeeUsd === "number" ? raw.commercialTerms.foundingSetupFeeUsd : undefined,
          foundingMonthlyCareFeeUsd:
            typeof raw.commercialTerms.foundingMonthlyCareFeeUsd === "number"
              ? raw.commercialTerms.foundingMonthlyCareFeeUsd
              : undefined,
          note: typeof raw.commercialTerms.note === "string" ? raw.commercialTerms.note : undefined,
        }
      : undefined,
    disclosure: {
      shortLabel: asString(disclosure.shortLabel, "disclosure.shortLabel"),
      bannerText: asString(disclosure.bannerText, "disclosure.bannerText"),
      humanHandoffLine: asString(disclosure.humanHandoffLine, "disclosure.humanHandoffLine"),
      noSensitiveDataLine: asString(disclosure.noSensitiveDataLine, "disclosure.noSensitiveDataLine"),
    },
    faq: faq as LocalCsClient["faq"],
    priceRanges: (raw.priceRanges as LocalCsClient["priceRanges"]) ?? [],
    escalation: (raw.escalation as LocalCsClient["escalation"]) ?? [],
    flows: flows as LocalCsClient["flows"],
    followUpTemplates: followUpTemplates as LocalCsClient["followUpTemplates"],
  };
}

export function validateClientsBundle(raw: unknown): { ok: true; bundle: LocalCsClientsBundle } | { ok: false; error: string } {
  try {
    if (!isObject(raw)) return { ok: false, error: "bundle must be an object" };
    if (raw.schemaVersion !== 1) return { ok: false, error: "schemaVersion must be 1" };
    const roadmapItem = asString(raw.roadmapItem, "roadmapItem");
    if (roadmapItem !== ROADMAP_ITEM) {
      return { ok: false, error: `roadmapItem must be ${ROADMAP_ITEM}` };
    }
    const clients = raw.clients;
    if (!Array.isArray(clients) || clients.length < 1) return { ok: false, error: "clients must be a non-empty array" };
    const parsed = clients.map((c, i) => {
      try {
        return validateClient(c);
      } catch (e) {
        throw new Error(`clients[${i}]: ${(e as Error).message}`);
      }
    });
    const slugs = new Set(parsed.map((c) => c.slug));
    if (slugs.size !== parsed.length) return { ok: false, error: "duplicate client slug" };
    return {
      ok: true,
      bundle: {
        schemaVersion: 1,
        roadmapItem,
        taskId: typeof raw.taskId === "string" ? raw.taskId : null,
        updatedAt: asString(raw.updatedAt, "updatedAt"),
        clients: parsed,
      },
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export const FIXTURE_BUNDLE_MARKER = LOCAL_CS_CORE_SCHEMA;
