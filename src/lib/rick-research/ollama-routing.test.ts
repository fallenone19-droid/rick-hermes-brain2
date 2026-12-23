/**
 * Registry + routing tests for the Ollama search source (Brave retired 2026-12-23).
 * Mocked HTTP only — no network.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  getSourceDescriptor,
  listSourceDescriptors,
  assertRegistryIntegrity,
  assertLegacyRegistryDerived,
} from "@/lib/rick-research/registry";
import { routeResearchCapability } from "@/lib/rick-research/router";
import { executeResearchSearch } from "@/lib/rick-research/execute-search";
import { OLLAMA_SEARCH_SOURCE_ID } from "@/lib/rick-research/adapters/ollama-search";
import { BRAVE_SOURCE_ID } from "@/lib/rick-research/adapters/brave-search";

const OLLAMA_KEY = "test-ollama-key-0123456789abcdef";

test("registry contains ollama_search as a live GENERAL_WEB_SEARCH source", () => {
  assertRegistryIntegrity();
  assertLegacyRegistryDerived();
  const d = getSourceDescriptor(OLLAMA_SEARCH_SOURCE_ID);
  assert.ok(d, "ollama_search descriptor missing");
  assert.equal(d.enabled, true);
  assert.deepEqual(d.capabilities, ["GENERAL_WEB_SEARCH"]);
  assert.ok(d.outputDataKinds.includes("LIVE"));
  assert.equal(d.requiresCredentials, true);
  assert.deepEqual(d.credentialEnvVars, ["OLLAMA_API_KEY"]);
});

test("ollama_search sorts before brave_search in the registry", () => {
  const ids = listSourceDescriptors().map((d) => d.id);
  const o = ids.indexOf(OLLAMA_SEARCH_SOURCE_ID);
  const b = ids.indexOf(BRAVE_SOURCE_ID);
  assert.ok(o >= 0 && b >= 0, "both sources must be registered");
  assert.ok(o < b, "ollama_search must sort before brave_search");
});

test("router prefers ollama_search when only OLLAMA_API_KEY is set", () => {
  const prevB = process.env.BRAVE_SEARCH_API_KEY;
  const prevO = process.env.OLLAMA_API_KEY;
  try {
    delete process.env.BRAVE_SEARCH_API_KEY;
    process.env.OLLAMA_API_KEY = OLLAMA_KEY;
    const route = routeResearchCapability({
      capability: "GENERAL_WEB_SEARCH",
      mode: "live",
      requireLive: true,
    });
    assert.equal(route.status, "READY");
    assert.equal(route.selectedSources[0]?.id, OLLAMA_SEARCH_SOURCE_ID);
  } finally {
    if (prevB === undefined) delete process.env.BRAVE_SEARCH_API_KEY;
    else process.env.BRAVE_SEARCH_API_KEY = prevB;
    if (prevO === undefined) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevO;
  }
});

test("router still selects brave_search when only the Brave key is set", () => {
  const prevB = process.env.BRAVE_SEARCH_API_KEY;
  const prevO = process.env.OLLAMA_API_KEY;
  try {
    process.env.BRAVE_SEARCH_API_KEY = "test-brave-key";
    delete process.env.OLLAMA_API_KEY;
    const route = routeResearchCapability({
      capability: "GENERAL_WEB_SEARCH",
      mode: "live",
      requireLive: true,
    });
    assert.equal(route.status, "READY");
    assert.equal(route.selectedSources[0]?.id, BRAVE_SOURCE_ID);
  } finally {
    if (prevB === undefined) delete process.env.BRAVE_SEARCH_API_KEY;
    else process.env.BRAVE_SEARCH_API_KEY = prevB;
    if (prevO === undefined) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevO;
  }
});

test("executeResearchSearch routes to the Ollama adapter (mocked HTTP)", async () => {
  const prevB = process.env.BRAVE_SEARCH_API_KEY;
  const prevO = process.env.OLLAMA_API_KEY;
  try {
    delete process.env.BRAVE_SEARCH_API_KEY;
    process.env.OLLAMA_API_KEY = OLLAMA_KEY;
    const res = await executeResearchSearch({
      query: "kids app market size 2026",
      mode: "live",
      requireLive: true,
      maxResults: 4,
      runId: "rr_test",
      ollamaDeps: {
        apiKey: OLLAMA_KEY,
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              results: [
                { title: "A", url: "https://a.com/1", content: "c" },
                { title: "B", url: "https://b.com/2", content: "d" },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          )) as typeof fetch,
      },
    });
    assert.equal(res.status, "READY");
    assert.equal(res.provider, "ollama");
    assert.deepEqual(res.selectedSourceIds, [OLLAMA_SEARCH_SOURCE_ID]);
    assert.equal(res.evidence.length, 2);
    assert.equal(res.evidence[0].dataKind, "LIVE");
  } finally {
    if (prevB === undefined) delete process.env.BRAVE_SEARCH_API_KEY;
    else process.env.BRAVE_SEARCH_API_KEY = prevB;
    if (prevO === undefined) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevO;
  }
});

test("executeResearchSearch reports UNAVAILABLE with no keys (no fixture fallback)", async () => {
  const prevB = process.env.BRAVE_SEARCH_API_KEY;
  const prevO = process.env.OLLAMA_API_KEY;
  try {
    delete process.env.BRAVE_SEARCH_API_KEY;
    delete process.env.OLLAMA_API_KEY;
    const res = await executeResearchSearch({
      query: "anything",
      mode: "live",
      requireLive: true,
      runId: "rr_test",
    });
    assert.equal(res.status, "UNAVAILABLE");
    assert.ok(res.evidence.length === 0);
    assert.ok(res.warnings.some((w) => /LIVE RESEARCH UNAVAILABLE/i.test(w)));
  } finally {
    if (prevB === undefined) delete process.env.BRAVE_SEARCH_API_KEY;
    else process.env.BRAVE_SEARCH_API_KEY = prevB;
    if (prevO === undefined) delete process.env.OLLAMA_API_KEY;
    else process.env.OLLAMA_API_KEY = prevO;
  }
});
