/**
 * Multi-Agent System Completion — Slice A + Slice B public API.
 * Extends existing Multi-AI / permanent-agent / collaboration / workers foundations.
 * Overall MULTI_AGENT_SYSTEM_COMPLETION remains IN_PROGRESS.
 */
export * from "./walls";
export * from "./roster";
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
export { multiAgentSliceAFixtures } from "./fixtures";
export { multiAgentSliceBFixtures } from "./fixtures-slice-b";
export { bootstrapMultiAgentSliceA } from "./bootstrap";
