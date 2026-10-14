/**
 * Multi-Agent System Completion — Slice A + Slice B public API.
 * Extends existing Multi-AI / permanent-agent / collaboration / workers foundations.
 * Overall MULTI_AGENT_SYSTEM_COMPLETION remains IN_PROGRESS.
 */
export * from "./walls";
export * from "./roster";
export * from "./income-manager-wiring";
export * from "./capabilities";
export * from "./registry";
export * from "./authority";
export * from "./workers";
export * from "./toolmaster";
export * from "./modelsmith";
export * from "./policy";
export * from "./slice-b-walls";
export * from "./collaboration-store";
export * from "./collaboration-runs";
export * from "./dod-audit";
export * from "./finalization-walls";
export * from "./dod-audit-canonical";
export * from "./archivist-vault";
export * from "./toolsmith-e2e";
export * from "./playbooks";
export * from "./competency";
export * from "./readiness";
export * from "./teamwork-final";
export { multiAgentSliceAFixtures } from "./fixtures";
export { multiAgentSliceBFixtures } from "./fixtures-slice-b";
export { multiAgentFinalizationFixtures } from "./fixtures-finalization";
export { bootstrapMultiAgentSliceA } from "./bootstrap";
