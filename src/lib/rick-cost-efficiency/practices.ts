/** Free-first tool hints (no spend). */
export const FREE_TOOL_HINTS = [
  "ffmpeg",
  "local TTS",
  "procedural code generation",
  "svg",
  "sqlite fixtures",
] as const;

const HEAVY_RE =
  /\b(batch|bulk|render|transcode|full catalog|deep research|scrape all|reindex|nightly|overnight)\b/i;

const ONE_OFF_RE =
  /\b(one[- ]?off|adhoc|quick script|throwaway|tmp[-_]|scratch)\b/i;

const CACHEABLE_PREFIX_MIN = 400;

export function classifyNightBatch(task: string): {
  eligible: boolean;
  reason: string;
} {
  const t = task.trim();
  if (!t) {
    return { eligible: false, reason: "empty task" };
  }
  if (HEAVY_RE.test(t)) {
    return {
      eligible: true,
      reason: "Heavy/bulk work — schedule on Night Shift batch window",
    };
  }
  return {
    eligible: false,
    reason: "Interactive or light work — run in daytime lane",
  };
}

export function classifyPipelineReuse(opts: {
  pipelineId?: string | null;
  task: string;
}): { reusable: boolean; reason: string } {
  if (opts.pipelineId?.trim()) {
    return {
      reusable: true,
      reason: `Registered pipeline ${opts.pipelineId.trim()}`,
    };
  }
  if (ONE_OFF_RE.test(opts.task)) {
    return {
      reusable: false,
      reason: "Looks like a one-off — extract a template before repeating",
    };
  }
  return {
    reusable: true,
    reason: "Default: prefer reusable pipeline/template over ad-hoc scripts",
  };
}

export function promptCacheAdvice(opts: {
  staticPrefixChars: number;
  variableTailChars: number;
}): { shouldCache: boolean; reason: string } {
  const { staticPrefixChars, variableTailChars } = opts;
  if (staticPrefixChars >= CACHEABLE_PREFIX_MIN && variableTailChars > 0) {
    return {
      shouldCache: true,
      reason: `Static prefix ${staticPrefixChars} chars — cache prefix; only send ${variableTailChars} char tail per call`,
    };
  }
  if (staticPrefixChars < CACHEABLE_PREFIX_MIN) {
    return {
      shouldCache: false,
      reason: "Prefix too small for cache win — keep prompt compact instead",
    };
  }
  return {
    shouldCache: false,
    reason: "No variable tail — single-shot prompt",
  };
}

export function suggestFreeTools(task: string): string[] {
  const t = task.toLowerCase();
  const hits: string[] = [];
  if (/video|audio|transcode|clip|mux/.test(t)) hits.push("ffmpeg");
  if (/tts|voiceover|narrat/.test(t)) hits.push("local TTS");
  if (/puzzle|maze|sudoku|planner|pdf page|layout/.test(t)) {
    hits.push("procedural code generation");
  }
  if (/icon|preview|thumbnail/.test(t)) hits.push("svg");
  return hits.length ? hits : ["procedural code generation"];
}
