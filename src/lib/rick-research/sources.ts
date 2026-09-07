/**
 * Phase 2 source API — backed by Eyes Stage 2 capability registry.
 * Prefer routeResearchCapability() for capability-based selection.
 *
 * Canonical truth: SOURCE_DESCRIPTOR_REGISTRY (see registry.ts ownership model).
 * SOURCE_REGISTRY is a derived Proxy view — never edit it independently.
 */
export {
  SOURCE_REGISTRY,
  SOURCE_DESCRIPTOR_REGISTRY,
  getSource,
  getSourceDescriptor,
  sourcesForMode,
  listSourceDescriptors,
  listLegacySources,
  getSourcesForCapability,
  sourceSupportsCapability,
  sourceSupportsMode,
  assertRegistryIntegrity,
  assertLegacyRegistryDerived,
  RESEARCH_CAPABILITIES,
} from "@/lib/rick-research/registry";
