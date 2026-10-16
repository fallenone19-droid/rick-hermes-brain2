import { LOCAL_CS_SAFETY, ROADMAP_ITEM } from "./contracts.js";
import type { CompiledKnowledgePack, LocalCsClient } from "./types.js";

export function compileKnowledgePack(client: LocalCsClient): CompiledKnowledgePack {
  return {
    schemaVersion: 1,
    roadmapItem: ROADMAP_ITEM,
    clientId: client.clientId,
    slug: client.slug,
    safety: LOCAL_CS_SAFETY,
    business: {
      displayName: client.displayName,
      trade: client.trade,
      serviceArea: client.serviceArea,
      hoursSummary: client.hoursSummary,
      phoneDisplay: client.phoneDisplay,
    },
    disclosure: client.disclosure,
    faq: client.faq,
    priceRanges: client.priceRanges,
    escalation: client.escalation,
    flows: client.flows,
    rateLimitPerMinute: 12,
  };
}
