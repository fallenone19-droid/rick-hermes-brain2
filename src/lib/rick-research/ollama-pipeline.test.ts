/**
 * End-to-end: runResearch (Scout's deep-research path) in live mode with a
 * mocked Ollama search — proves the pipeline routes to Ollama and produces
 * LIVE evidence without Brave. Mocked HTTP only; no network.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { runResearch } from "@/lib/rick-research/pipeline";

const OLLAMA_KEY = "test-ollama-key-0123456789abcdef";

test("runResearch live mode uses Ollama search and returns LIVE evidence", async () => {
  const prevB = process.env.BRAVE_SEARCH_API_KEY;
  const prevO = process.env.OLLAMA_API_KEY;
  try {
    delete process.env.BRAVE_SEARCH_API_KEY;
    process.env.OLLAMA_API_KEY = OLLAMA_KEY;

    const fetchImpl = (async () =>
      new Response(
        JSON.stringify({
          results: [
            {
              title: "Kids app market 2026",
              url: "https://example.com/kids-market",
              content: "The kids app market grew 12% in 2026.",
            },
            {
              title: "Preschool learning apps",
              url: "https://example.com/preschool",
              content: "Preschool learning apps show strong retention.",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch;

    const run = await runResearch({
      question: "kids app market size 2026",
      mode: "live",
      fetchPages: false,
      ollamaDeps: { apiKey: OLLAMA_KEY, fetchImpl },
    });

    assert.ok(run, "run returned");
    const liveEvidence = (run.evidence ?? []).filter(
      (e) => e.dataKind === "LIVE",
    );
    assert.ok(
      liveEvidence.length > 0,
      "expected LIVE evidence from the Ollama search",
    );
    assert.ok(
      liveEvidence.some(
        (e) => e.metadata?.searchProviderSourceId === "ollama_search",
      ),
      "expected evidence tagged ollama_search",
    );
    assert.equal(run.mode, "live");
  } finally {
    if (prevB === undefined) delete process.env.BRAVE_SEARCH_API_KEY;
    else process.env.BRAVE_SEARCH_API_KEY = prevB;
    if (prevO === undefined) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevO;
  }
});
