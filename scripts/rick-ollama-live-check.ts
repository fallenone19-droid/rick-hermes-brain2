/**
 * Live check (Michael, 2026-12-23): one real GENERAL_WEB_SEARCH through the
 * Ollama adapter — router → executeResearchSearch → ollama.com. No mocks.
 * Prints status, provider, selected source, and up to 3 result titles/URLs.
 * Never prints the API key.
 */
import { executeResearchSearch } from "../src/lib/rick-research/execute-search";

async function main(): Promise<void> {
  const res = await executeResearchSearch({
    query: "Ollama web search API documentation",
    mode: "live",
    requireLive: true,
    maxResults: 5,
  });

  const hasKey = Boolean(
    process.env.OLLAMA_SEARCH_API_KEY || process.env.OLLAMA_API_KEY,
  );

  console.log(
    JSON.stringify(
      {
        event: "ollama_live_check",
        keyPresent: hasKey,
        status: res.status,
        provider: res.provider ?? null,
        routeStatus: res.routeStatus,
        selectedSourceIds: res.selectedSourceIds,
        rejectedSources: res.rejectedSources,
        evidenceCount: res.evidence.length,
        dataKinds: [...new Set(res.evidence.map((e) => e.dataKind))],
        warnings: res.warnings,
        errorCode: res.errorCode ?? null,
        sample: res.evidence.slice(0, 3).map((e) => ({
          title: e.title,
          url: e.url,
          sourceName: e.sourceName,
          dataKind: e.dataKind,
        })),
      },
      null,
      2,
    ),
  );

  if (res.status !== "READY" || res.evidence.length === 0) {
    process.exitCode = 2;
  }
}

main().catch((err: unknown) => {
  console.error(
    "OLLAMA LIVE CHECK CRASH:",
    err instanceof Error ? err.message : String(err),
  );
  process.exitCode = 1;
});
