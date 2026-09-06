import type { ModelLane, ModelRoute } from "@/lib/rick-core/types";
import type { ProviderMode } from "@/lib/types";

const DEFAULTS: Record<ModelLane, { cloud: string; local: string }> = {
  cloud_reason: { cloud: "glm-5.3", local: "gemma4:31b" },
  cloud_code: { cloud: "kimi-k2.7-code", local: "qwen3.6" },
  cloud_craft: { cloud: "glm-5.3", local: "gemma4:31b" },
  local_reason: { cloud: "glm-5.3", local: "gemma4:31b" },
  local_code: { cloud: "kimi-k2.7-code", local: "qwen3.6" },
  local_fast: { cloud: "deepseek-v4-flash", local: "gemma4:31b" },
};

export function routeModel(opts: {
  mode: ProviderMode;
  intentKind?: string;
  preferredModel?: string;
}): ModelRoute {
  if (opts.preferredModel?.trim()) {
    return {
      lane: opts.mode === "local" ? "local_reason" : "cloud_reason",
      model: opts.preferredModel.trim(),
      reason: "Preferred model override",
    };
  }

  let lane: ModelLane =
    opts.mode === "local" ? "local_reason" : "cloud_reason";

  if (opts.intentKind === "command") {
    lane = opts.mode === "local" ? "local_code" : "cloud_code";
  } else if (opts.intentKind === "brainstorm" || opts.intentKind === "plan") {
    lane = opts.mode === "local" ? "local_reason" : "cloud_reason";
  } else if (opts.intentKind === "status") {
    lane = "local_fast";
  }

  const pair = DEFAULTS[lane];
  return {
    lane,
    model: opts.mode === "local" ? pair.local : pair.cloud,
    reason: `Phase 0 router: intent=${opts.intentKind ?? "unknown"} mode=${opts.mode}`,
  };
}
