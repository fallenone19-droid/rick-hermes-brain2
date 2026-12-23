/**
 * Live check (Michael, 2026-12-23): one real GENERAL_WEB_SEARCH through the
 * Ollama adapter — router → executeResearchSearch → ollama.com. No mocks.
 * Loads the Hermes env the same way as scripts/rick-brave-live-acceptance.ts
 * (loadEnvConfig, never printed). Asserts the answer really came from the
 * Ollama search source — a READY answer from any other provider fails.
 * Never prints the API key.
 */
import { loadEnvConfig } from "@next/env";
import { executeResearchSearch } from "../src/lib/rick-research/execute-search";
import { OLLAMA_SEARCH_SOURCE_ID } from "../src/lib/rick-research/adapters/ollama-search";

loadEnvConfig(process.cwd());

async function main(): Promise<void> {
  const res = await executeResearchSearch({
    query: "Ollama web search API documentation",
    mode: "live",
    requireLive: true,
    maxResults: 5,
  });

  // Router gates the ollama_search source on OLLAMA_API_KEY (registry
  // credentialEnvVars). OLLAMA_SEARCH_API_KEY is an adapter-level alternate;
  // report it separately so the two can never blur into one "key present".
  const routerKeyPresent = Boolean(process.env.OLLAMA_API_KEY);
  const adapterAltKeyPresent = Boolean(process.env.OLLAMA_SEARCH_API_KEY);

  const selectedOllama = res.selectedSourceIds.includes(OLLAMA_SEARCH_SOURCE_ID);
  const providerIsOllama = res.provider === "ollama";
  const liveEvidence = res.evidence.every((e) => e.dataKind === "LIVE");

  console.log(
    JSON.stringify(
      {
        event: "ollama_live_check",
        routerKeyPresent, // OLLAMA_API_KEY — what the router checks
        adapterAltKeyPresent, // OLLAMA_SEARCH_API_KEY — adapter alternate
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
        assertions: {
          selectedOllama,
          providerIsOllama,
          liveEvidence,
        },
      },
      null,
      2,
    ),
  );

  if (
    res.status !== "READY" ||
    res.evidence.length === 0 ||
    !selectedOllama ||
    !providerIsOllama ||
    !liveEvidence
  ) {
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
