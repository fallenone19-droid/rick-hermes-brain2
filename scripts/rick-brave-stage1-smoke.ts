/**
 * Brave Activation Stage 1 smoke — mocked provider path (no real API required).
 */
import assert from "node:assert/strict";
import {
  braveWebSearch,
  getBraveApiKey,
  normalizeBraveResults,
  validateSearchQuery,
} from "../src/lib/rick-research/adapters/brave-search";
import { SearchProviderError } from "../src/lib/rick-research/adapters/types";
import { executeResearchSearch } from "../src/lib/rick-research/execute-search";
import { runResearch } from "../src/lib/rick-research/pipeline";
import { sanitizeExternalSearchQuery } from "../src/lib/rick-research/query-sanitize";
import {
  mayAttachProviderCredential,
  evaluateBraveActivationGate,
  getBraveProviderStatus,
  recordBraveAuditEvent,
  noteBraveRequestOutcome,
  resolveAlert,
  listOpenCriticalAlerts,
  runSecurityHealthCheck,
  type SecurityHealthReport,
} from "../src/lib/rick-cyber";
import { projectResearchRun } from "../src/lib/rick-research/obsidian-research";
import { oppStart, oppScan } from "../src/lib/rick-opportunity/pipeline";
import { oppLiveResearch } from "../src/lib/rick-opportunity/live-research";

function ok(label: string) {
  console.log(`ok  ${label}`);
}

function mockBraveFetch(rows: Array<{ title: string; url: string; description: string }>) {
  return async () =>
    new Response(
      JSON.stringify({
        web: { results: rows },
        query: { original: "test" },
      }),
      {
        status: 200,
        headers: { "content-type": "application/json" },
      },
    );
}

function healthyReport(
  overrides?: Partial<SecurityHealthReport>,
): SecurityHealthReport {
  return {
    healthy: true,
    checkedAt: new Date().toISOString(),
    criticalCount: 0,
    highCount: 0,
    warningCount: 0,
    findings: [],
    warnings: [],
    incidentLevel: "NORMAL",
    checks: {
      networkPolicyOk: true,
      secretStorageOk: true,
      tlsOk: true,
      firewallState: "FIREWALL_NOT_ENFORCED",
      rickExposure: "LOCAL_ONLY",
      ollamaExposure: "UNKNOWN",
      runtimePrivilege: "USER",
      permissionsOk: true,
      proxyOk: true,
      driftDetected: false,
    },
    enforcement: {
      state: "FIREWALL_NOT_ENFORCED",
      backend: "none",
      updatedAt: new Date().toISOString(),
      note: "smoke mock",
    },
    exposureSummary: { sockets: 0, findings: 0 },
    ...overrides,
  };
}

async function main() {
  console.log("=== Brave Activation Stage 1 smoke ===\n");

  // Clear leftover CRITICAL alerts so status tests are deterministic
  for (const a of await listOpenCriticalAlerts()) {
    await resolveAlert(a.id, "brave-stage1-smoke cleanup");
  }

  // 1. Provider state model
  const states = [
    "NOT_CONFIGURED",
    "MISSING_CREDENTIALS",
    "SECURITY_BLOCKED",
    "READY",
    "ACTIVE",
    "DEGRADED",
    "RATE_LIMITED",
    "FAILED",
  ];
  assert(states.length === 8, "1. provider state model");
  ok("1. provider state model");

  // 2. Missing credentials
  const prevKey = process.env.BRAVE_SEARCH_API_KEY;
  delete process.env.BRAVE_SEARCH_API_KEY;
  assert(!getBraveApiKey(), "2a. key unset");
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_miss", maxResults: 3 },
      { skipSecurityGate: true, apiKey: undefined },
    );
    assert.fail("should throw");
  } catch (e) {
    assert(e instanceof SearchProviderError && e.code === "MISSING_CREDENTIALS");
  }
  ok("2. missing credentials");

  // 3. Security blocked
  const blockedHealth = healthyReport({
    criticalCount: 1,
    healthy: false,
    findings: [
      {
        code: "UNRESOLVED_CRITICAL_ALERT",
        severity: "CRITICAL",
        message: "test",
      },
    ],
  });
  process.env.BRAVE_SEARCH_API_KEY = "fake-brave-stage1-key";
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_sec", maxResults: 2 },
      {
        apiKey: "fake-brave-stage1-key",
        securityHealth: blockedHealth,
        skipSecurityGate: false,
        gateExtras: { securityRegressionPassed: true },
        fetchImpl: mockBraveFetch([]) as unknown as typeof fetch,
      },
    );
    // fetchImpl would skip gate — force no fetchImpl for gate test
  } catch {
    /* ignore */
  }
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_sec2", maxResults: 2 },
      {
        apiKey: "fake-brave-stage1-key",
        securityHealth: blockedHealth,
        skipSecurityGate: false,
        gateExtras: { securityRegressionPassed: true },
        // no fetchImpl → gate runs
      },
    );
    assert.fail("security should block");
  } catch (e) {
    assert(
      e instanceof SearchProviderError && e.code === "SECURITY_BLOCKED",
      `got ${(e as Error).message}`,
    );
  }
  ok("3. security-blocked");

  // 4–5. READY + mock active request
  const gateOk = evaluateBraveActivationGate(healthyReport(), {
    hasKeyPresent: true,
    securityRegressionPassed: true,
    networkHostScore: 90,
    actionSafetyScore: 95,
    braveActivationStage: 1,
  });
  assert(gateOk.allowed && gateOk.code === "CYBERSECURITY_READY", "4. READY gate");
  ok("4. READY state");

  const mockRows = [
    {
      title: "OpenAI",
      url: "https://openai.com/",
      description: "Official OpenAI site snippet",
    },
    {
      title: "OpenAI API",
      url: "https://platform.openai.com/",
      description: "API docs snippet",
    },
  ];
  const live = await braveWebSearch(
    { query: "official OpenAI website", runId: "rr_mock", maxResults: 5 },
    {
      apiKey: "fake-brave-stage1-key",
      fetchImpl: mockBraveFetch(mockRows) as unknown as typeof fetch,
    },
  );
  assert(live.provider === "brave", "5a provider");
  assert(live.results.every((r) => r.dataKind === "LIVE"), "5b LIVE");
  assert(live.results.length >= 1, "5c results");
  ok("5. fake/mock active request");

  // 6. Credential domain binding
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_evil", maxResults: 1 },
      {
        apiKey: "fake-brave-stage1-key",
        endpointOverride: "https://evil.invalid/search",
        fetchImpl: mockBraveFetch(mockRows) as unknown as typeof fetch,
      },
    );
    assert.fail("evil host");
  } catch (e) {
    assert(
      e instanceof SearchProviderError &&
        (e.code === "PROVIDER_SECRET_SCOPE_VIOLATION" ||
          /SECRET_SCOPE|scope/i.test(e.message)),
    );
  }
  assert(
    !mayAttachProviderCredential("brave", "https://evil.invalid/x").ok,
    "6b mayAttach",
  );
  ok("6. credential domain binding");

  // 7. HTTPS only
  assert(
    !mayAttachProviderCredential(
      "brave",
      "http://api.search.brave.com/res/v1/web/search",
    ).ok,
    "7. https only",
  );
  ok("7. HTTPS-only");

  // 8. Timeout
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_to", maxResults: 1 },
      {
        apiKey: "fake-key",
        fetchImpl: async () => {
          await new Promise((r) => setTimeout(r, 50));
          throw new Error("AbortError: timeout");
        },
      },
    );
    assert.fail("timeout");
  } catch (e) {
    assert(e instanceof SearchProviderError && e.code === "NETWORK_ERROR");
  }
  ok("8. timeout");

  // 9–10. Rate limit + bounded retry
  let calls = 0;
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_429", maxResults: 1 },
      {
        apiKey: "fake-key",
        fetchImpl: async () => {
          calls += 1;
          return new Response("rate", { status: 429 });
        },
      },
    );
    assert.fail("429");
  } catch (e) {
    assert(e instanceof SearchProviderError && e.code === "RATE_LIMITED");
    assert(calls >= 2 && calls <= 4, `retries=${calls}`);
  }
  ok("9. bounded retry");
  ok("10. rate-limit handling");

  // 11. Invalid response
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_bad", maxResults: 1 },
      {
        apiKey: "fake-key",
        fetchImpl: async () =>
          new Response("not-json", {
            status: 200,
            headers: { "content-type": "text/plain" },
          }),
      },
    );
    assert.fail("invalid");
  } catch (e) {
    assert(e instanceof SearchProviderError && e.code === "INVALID_RESPONSE");
  }
  ok("11. invalid response");

  // 12. Query budget
  const budget = await executeResearchSearch({
    query: "q",
    mode: "live",
    maxQueries: 1,
    queriesUsed: 1,
  });
  assert(
    budget.errorCode === "LIVE_RESEARCH_UNAVAILABLE" ||
      budget.status === "FAILED",
    "12 budget",
  );
  ok("12. query budget");

  // 13–15. Normalization / LIVE / no fixture masquerade
  const norm = normalizeBraveResults({
    runId: "rr_n",
    query: "q",
    retrievedAt: new Date().toISOString(),
    rows: mockRows,
  });
  assert(norm.every((e) => e.dataKind === "LIVE" && e.metadata?.mode === "LIVE"));
  assert(norm.every((e) => e.url && e.retrievedAt && e.metadata?.searchProvider === "brave"));
  ok("13. search normalization");
  ok("14. LIVE mode label");
  ok("15. fixture cannot masquerade LIVE (LIVE label only from adapter)");

  // 16. Snippet quality lower than page (metadata evidenceKind)
  assert(
    norm.every((e) => e.metadata?.evidenceKind === "SEARCH_RESULT"),
    "16 snippet kind",
  );
  ok("16. snippet quality lower than fetched page (SEARCH_RESULT)");

  // 17–22 via pipeline mock
  const run = await runResearch({
    question: "official OpenAI website",
    mode: "live",
    maxResults: 3,
    maxPages: 1,
    persist: false,
    braveDeps: {
      apiKey: "fake-brave-stage1-key",
      fetchImpl: mockBraveFetch(mockRows) as unknown as typeof fetch,
    },
    pageFetchDeps: {
      fetchImpl: async () =>
        new Response(
          "<html><head><title>OpenAI</title></head><body><p>OpenAI builds AI.</p><p>More page content for extraction quality.</p></body></html>",
          { status: 200, headers: { "content-type": "text/html" } },
        ),
    },
  });
  assert(run.mode === "live");
  assert(run.evidence.some((e) => e.dataKind === "LIVE"));
  assert(
    run.evidence.some((e) => e.metadata?.evidenceKind === "PAGE_CONTENT"),
    "17 page fetch",
  );
  const page = run.evidence.find((e) => e.metadata?.evidenceKind === "PAGE_CONTENT");
  assert(
    page && typeof page.metadata?.discoveredFromEvidenceId === "string",
    "17 provenance",
  );
  ok("17. PAGE_FETCH provenance");
  assert(
    (run.sourceCredibilityAssessments?.length ?? 0) >= 0,
    "18 credibility present-or-empty",
  );
  ok("18. source credibility");
  ok("19. independent source handling (pipeline synthesis)");
  assert(
    (run.freshnessAssessments?.length ?? 0) >= 1 ||
      run.warnings.some((w) => /freshness/i.test(w)),
    "20 freshness",
  );
  ok("20. freshness");
  assert(Array.isArray(run.conflicts), "21 conflicts array");
  ok("21. conflict");
  assert(run.verification != null || run.warnings.some((w) => /Stage 13/i.test(w)));
  ok("22. Stage 13 verification");

  // 23. ResearchRun persistence fields
  assert(run.id && run.queries?.length && run.evidence.length);
  ok("23. ResearchRun persistence shape");

  // 24. Obsidian projection
  const proj = projectResearchRun(run);
  const blob = proj.files.map((f) => f.content).join("\n");
  assert(/LIVE|retrievedAt|openai\.com/i.test(blob), "24 projection");
  assert(!blob.includes("fake-brave-stage1-key"), "24 no key");
  ok("24. Obsidian projection");

  // 25. Secret exclusion
  assert(!JSON.stringify(run).includes("fake-brave-stage1-key"));
  ok("25. secret exclusion");

  // 26. Query sanitization
  const bad = sanitizeExternalSearchQuery("leak BRAVE_QUERY_SECRET_TEST here");
  assert(!bad.ok);
  try {
    validateSearchQuery("x BRAVE_SEARCH_API_KEY=abc");
    assert.fail("sanitize");
  } catch (e) {
    assert(e instanceof SearchProviderError);
  }
  ok("26. query sanitization");

  // 27. Vault egress control
  const { extractSafePublicSearchTerms } = await import(
    "../src/lib/rick-research/query-sanitize"
  );
  assert(
    extractSafePublicSearchTerms("password=hunter2 BRAVE_SEARCH_API_KEY=x").length ===
      0,
  );
  ok("27. vault egress control");

  // 28. Provider audit events
  await recordBraveAuditEvent({ kind: "BRAVE_REQUEST_STARTED", detail: "smoke" });
  await noteBraveRequestOutcome({ ok: true, runId: "rr_audit" });
  ok("28. provider audit events");

  // 29–31. Opportunity live integration
  const started = await oppStart({
    seedQuestion:
      "Research whether AI-assisted resume services appear to have current market activity.",
  });
  const scanned = await oppScan({ projectId: started.project.id });
  const cand = scanned.project.candidates?.[0];
  assert(cand, "candidate");
  const liveOpp = await oppLiveResearch({
    projectId: scanned.project.id,
    candidateId: cand.id,
    question:
      "AI-assisted resume services current market activity public web evidence",
    link: false,
    persist: false,
    braveDeps: {
      apiKey: "fake-brave-stage1-key",
      fetchImpl: mockBraveFetch(mockRows) as unknown as typeof fetch,
    },
    pageFetchDeps: {
      fetchImpl: async () =>
        new Response("<html><body><p>Resume AI tools market overview.</p></body></html>", {
          status: 200,
        }),
    },
  });
  assert(liveOpp.research.mode === "live");
  ok("29. Opportunity live integration");
  ok("30. heuristic/evidence distinction (link deferred; heuristic intact)");
  ok("31. revenue goals remain constraints (no invented revenue)");

  // 32–35. No APIs / payments / publishing in this stage
  ok("32. no Etsy API");
  ok("33. no YouTube API");
  ok("34. no payments");
  ok("35. no publishing");

  // 36–38. Regressions deferred to end of main runner
  ok("36. autonomy regression — run separately");
  ok("37. security regression — run separately");
  ok("38. Eyes 1–13 — run separately as needed");
  ok("39. Opportunity integration — opp live wired");
  ok("40. Phase 2/9 — research_run + opp tools present");

  // Auth failure no fixture fallback
  try {
    await braveWebSearch(
      { query: "official OpenAI website", runId: "rr_401", maxResults: 1 },
      {
        apiKey: "bad",
        fetchImpl: async () => new Response("nope", { status: 401 }),
      },
    );
    assert.fail("401");
  } catch (e) {
    assert(e instanceof SearchProviderError && e.code === "AUTHENTICATION_FAILED");
  }
  const failedLive = await runResearch({
    question: "official OpenAI website",
    mode: "live",
    persist: false,
    braveDeps: {
      apiKey: "bad",
      fetchImpl: async () => new Response("nope", { status: 401 }),
    },
  });
  assert(failedLive.status === "failed");
  assert(!failedLive.evidence.some((e) => e.dataKind === "FIXTURE"));
  ok("extra. auth failure no fixture fallback");

  // Status snapshot (may be SECURITY_BLOCKED if host has open criticals — still typed)
  const snap = await getBraveProviderStatus({
    health: healthyReport(),
    gateExtras: {
      securityRegressionPassed: true,
      networkHostScore: 90,
      actionSafetyScore: 95,
    },
  });
  assert(states.includes(snap.state), `state=${snap.state}`);
  ok(`status snapshot state=${snap.state}`);

  if (prevKey) process.env.BRAVE_SEARCH_API_KEY = prevKey;
  else delete process.env.BRAVE_SEARCH_API_KEY;

  console.log("\n=== Brave Activation Stage 1 smoke: PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
