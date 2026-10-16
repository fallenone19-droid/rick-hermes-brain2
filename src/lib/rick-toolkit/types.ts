export const RICK_TOOLKIT_CAPABILITIES = [
  "rick-brain",
  "rick-code",
  "rick-evals",
  "rick-games",
  "rick-hear",
  "rick-image",
  "rick-memory",
  "rick-music",
  "rick-research",
  "rick-trace",
  "rick-train",
  "rick-upscale",
  "rick-video",
  "rick-voice",
] as const;

export type RickToolkitCapability = (typeof RICK_TOOLKIT_CAPABILITIES)[number];

/** What the Health / Command Center row shows. */
export type RickToolkitState = "installed" | "waiting_for_gpu" | "error";

export type RickToolkitEngineConfig = {
  pinned: string;
  license: string;
  needsGpu: boolean;
  /** Path (repo-relative or ~/) that exists once the engine is installed. */
  installedAt?: string;
  /** Set when the engine cannot be used because of its dependency licenses. The status row shows it as an error. */
  blocked?: string;
  /** Set for framework-only engines that cannot run here for a non-license reason (needs Docker, a GPU PC, a key). Shown as an error row. */
  unavailable?: string;
};

export type RickToolkitCapabilityConfig = {
  engine: string;
  fallback?: string[];
  /** Capability-level options an engine may read (voice name, model size). */
  settings?: Record<string, string>;
  engines: Record<string, RickToolkitEngineConfig>;
};

export type RickToolkitConfig = {
  schema: "rick-toolkit-config-v1";
  note?: string;
  capabilities: Partial<Record<RickToolkitCapability, RickToolkitCapabilityConfig>>;
};

export type RickToolkitStatusRow = {
  capability: RickToolkitCapability;
  engine: string;
  pinned: string;
  state: RickToolkitState;
  /** True when the row was answered by mock mode, not the real engine. */
  mock: boolean;
  detail: string;
  checkedAt: string;
};

export type RickToolkitStatusFile = {
  kind: "rick_toolkit_status_v1";
  rows: RickToolkitStatusRow[];
};
