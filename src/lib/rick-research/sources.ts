/**
 * Phase 2 source API — backed by Eyes Stage 2 capability registry.
 * Prefer routeResearchCapability() for capability-based selection.
 */
export {
  SOURCE_REGISTRY,
  SOURCE_DESCRIPTOR_REGISTRY,
  getSource,
  getSourceDescriptor,
  sourcesForMode,
  listSourceDescriptors,
  getSourcesForCapability,
  sourceSupportsCapability,
  sourceSupportsMode,
  assertRegistryIntegrity,
  RESEARCH_CAPABILITIES,
} from "@/lib/rick-research/registry";
