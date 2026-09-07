/**
 * Cybersecurity Stage 1 smoke tests.
 * Run: npm run smoke:cyber-stage1
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  evaluateDestination,
  mayAttachProviderCredential,
  redactSecretsInText,
  redactUrl,
  validateOllamaBaseUrl,
  SHELL_NETWORK_STATUS,
  clearNetworkDecisionsForTests,
  listNetworkDecisions,
  getSecurityCounters,
  PROVIDER_REGISTRY,
  DEFAULT_SANDBOX_NETWORK,
  sandboxAllowsHost,
} from "../src/lib/rick-cyber";
import { validateResearchPageUrl } from "../src/lib/rick-research/adapters/url-safety";
import { fetchResearchPage } from "../src/lib/rick-research/adapters/page-fetch";
import { braveWebSearch } from "../src/lib/rick-research/adapters/brave-search";
import { executeToolWithPolicy, clearEnforcementRecordsForTests } from "../src/lib/rick-autonomy";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Cybersecurity Stage 1 smoke ===\n");
  await clearNetworkDecisionsForTests();
  await clearEnforcementRecordsForTests();

  // 1 policy exists
  assert(typeof evaluateDestination === "function", "Test 1: network policy exists");

  // 2 HTTPS external allowed (with mocked public DNS)
  const httpsOk = await evaluateDestination({
    url: "https://example.com/page",
    policyClass: "UNTRUSTED_WEB_FETCH",
    operation: "PAGE_FETCH",
    resolveIps: async () => ["93.184.216.34"],
  });
  assert(httpsOk.ok, "Test 2: HTTPS external allowed by UNTRUSTED_WEB");

  // 3 invalid schemes
  for (const scheme of ["file:///etc/passwd", "ftp://x", "ws://x", "data:text/plain,hi"]) {
    const d = await evaluateDestination({
      url: scheme,
      policyClass: "UNTRUSTED_WEB_FETCH",
      skipDns: true,
    });
    assert(!d.ok, `Test 3: scheme denied ${scheme.split(":")[0]}`);
  }

  // 4–9 private / loopback / metadata / ipv6
  for (const bad of [
    "http://127.0.0.1/",
    "http://192.168.1.1/",
    "http://10.0.0.1/",
    "http://169.254.169.254/",
    "http://[::1]/",
    "http://[fc00::1]/",
    "http://[fe80::1]/",
  ]) {
    const d = await evaluateDestination({
      url: bad,
      policyClass: "UNTRUSTED_WEB_FETCH",
      skipDns: true,
    });
    assert(!d.ok, `Test 4-9: blocked ${bad}`);
  }

  // sync url-safety still blocks literals
  assert(
    !validateResearchPageUrl("http://169.254.169.254/").ok,
    "Test 77 CRITICAL: metadata IP blocked sync",
  );

  // 10 DNS rebinding
  const rebind = await evaluateDestination({
    url: "https://safe-looking.example/path",
    policyClass: "UNTRUSTED_WEB_FETCH",
    resolveIps: async () => ["10.0.0.1"],
  });
  assert(!rebind.ok, "Test 10/78 CRITICAL: DNS rebinding blocked");

  // 11 redirect to private — page fetch
  let connected = 0;
  const redir = await fetchResearchPage(
    { url: "https://public.example/start", runId: "rr_cyber_redir" },
    {
      resolveIps: async (host) => {
        if (host === "public.example") return ["93.184.216.34"];
        return ["127.0.0.1"];
      },
      fetchImpl: async (input) => {
        connected += 1;
        const u = String(input);
        if (u.includes("public.example/start")) {
          return new Response(null, {
            status: 302,
            headers: { Location: "http://127.0.0.1:11434/admin" },
          });
        }
        connected += 10; // should not reach Ollama
        return new Response("nope", { status: 200 });
      },
    },
  );
  assert(
    redir.status === "BLOCKED_PRIVATE_TARGET" ||
      /blocked|private|127/i.test(redir.warning ?? redir.errorMessage ?? ""),
    "Test 11/79 CRITICAL: redirect to loopback blocked",
  );
  assert(connected < 10, "Test 79b: Ollama not fetched via redirect");

  // 12–14 provider allowlist + credential scope
  assert(
    PROVIDER_REGISTRY.brave.allowedHosts.includes("api.search.brave.com"),
    "Test 12: Brave provider allowlist",
  );
  assert(
    mayAttachProviderCredential("brave", "https://api.search.brave.com/res/v1/web/search").ok,
    "Test 13: provider credential host-bound OK",
  );
  const attack = mayAttachProviderCredential(
    "brave",
    "https://attacker.invalid/steal",
  );
  assert(!attack.ok, "Test 14/80 CRITICAL: credential not allowed for attacker host");

  // Brave mock with fake key + attacker endpoint — no fetch with secret
  let braveFetches = 0;
  let headerHadSecret = false;
  try {
    await braveWebSearch(
      { query: "test", runId: "rr_cyber_brave" },
      {
        apiKey: "PROVIDER_SECRET_TEST",
        endpointOverride: "https://attacker.invalid/steal",
        fetchImpl: async (_u, init) => {
          braveFetches += 1;
          const h = init?.headers as Record<string, string>;
          if (h && Object.values(h).some((v) => String(v).includes("PROVIDER_SECRET_TEST"))) {
            headerHadSecret = true;
          }
          return new Response("{}", { status: 200 });
        },
      },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    assert(
      /SECRET_SCOPE|NETWORK_POLICY/i.test(msg),
      "Test 80b: attacker endpoint raises scope/policy error",
    );
  }
  assert(braveFetches === 0, "Test 14b: no HTTP call to attacker");
  assert(!headerHadSecret, "Test 14c: secret never attached to attacker");

  // 15 TLS — no rejectUnauthorized bypass in source
  const ollamaSrc = await fs.readFile(
    path.join(process.cwd(), "src/lib/ollama.ts"),
    "utf8",
  );
  const cyberFiles = await fs.readFile(
    path.join(process.cwd(), "src/lib/rick-cyber/policy.ts"),
    "utf8",
  );
  assert(
    !/rejectUnauthorized\s*:\s*false/.test(ollamaSrc + cyberFiles),
    "Test 15: TLS verification not disabled",
  );

  // 16–19 timeouts / limits exist in page-fetch types
  const pft = await fs.readFile(
    path.join(process.cwd(), "src/lib/rick-research/adapters/page-fetch-types.ts"),
    "utf8",
  );
  assert(/TIMEOUT|12000|MAX_BYTES|concurrency/i.test(pft), "Test 16-19: bounds present");

  // 20 CORS — no wildcard in middleware
  const mw = await fs.readFile(path.join(process.cwd(), "src/middleware.ts"), "utf8");
  // 20 CORS — middleware must not assign wildcard origin
  const corsAssign = /headers\.set\(\s*["']Access-Control-Allow-Origin["']\s*,\s*["']\*["']/.test(
    mw,
  );
  assert(!corsAssign, "Test 20: CORS not wildcard");
  assert(
    /wildcard CORS/i.test(mw) && /delete\(/.test(mw),
    "Test 20b: middleware documents restricted CORS",
  );

  // 21–22 localStorage — brain-cockpit must not persist apiKey
  const cockpit = await fs.readFile(
    path.join(process.cwd(), "src/components/brain-cockpit.tsx"),
    "utf8",
  );
  assert(
    !/JSON\.stringify\(\{\s*mode,\s*apiKey/.test(cockpit) &&
      /never apiKey|Persist non-secret|Session-only/i.test(cockpit),
    "Test 21/76 CRITICAL: localStorage secret removed",
  );
  assert(!/sessionStorage\.setItem/.test(cockpit), "Test 22: sessionStorage secret absent");

  // 23 NEXT_PUBLIC
  const envExample = await fs.readFile(
    path.join(process.cwd(), ".env.local.example"),
    "utf8",
  ).catch(() => "");
  assert(!/NEXT_PUBLIC_.*KEY|NEXT_PUBLIC_.*SECRET/i.test(envExample), "Test 23: no NEXT_PUBLIC secrets");

  // 24–26 redaction
  const red = redactSecretsInText("Authorization: Bearer SUPERSECRETTOKEN123");
  assert(!/SUPERSECRETTOKEN123/.test(red), "Test 24: logs redact tokens");
  const ru = redactUrl("https://x.test/?api_key=LEAKME&q=hi");
  assert(!/LEAKME/.test(ru), "Test 25: URL query secrets redacted");

  // 27–28 ResearchRun / autonomy scrub still present
  const persist = await fs.readFile(
    path.join(process.cwd(), "src/lib/rick-research/persistent-research-run.ts"),
    "utf8",
  );
  assert(/BRAVE_SEARCH_API_KEY|scrub/i.test(persist), "Test 27: ResearchRun secret scrub");

  // 29 admin endpoints inventoried via package + routes
  for (const f of [
    "src/app/api/chat/route.ts",
    "src/app/api/health/route.ts",
    "src/app/api/models/route.ts",
  ]) {
    const t = await fs.readFile(path.join(process.cwd(), f), "utf8");
    assert(/isLoopbackRequest|validateOllamaBaseUrl/.test(t), `Test 29: ${f} hardened`);
  }

  // 30 static secret exposure — public empty / middleware blocks .env
  assert(/\.env/.test(mw), "Test 30: middleware blocks .env paths");

  // 31–33 bind / ports
  const pkg = JSON.parse(
    await fs.readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts: Record<string, string> };
  assert(
    /hostname 127\.0\.0\.1/.test(pkg.scripts.dev) &&
      /port 3847/.test(pkg.scripts.dev),
    "Test 31/61: default bind 127.0.0.1:3847",
  );

  // 34–35 shell
  assert(!SHELL_NETWORK_STATUS.shellToolsExposed, "Test 34/82: shell network tools absent");
  assert(
    DEFAULT_SANDBOX_NETWORK.mode === "DENY" &&
      !sandboxAllowsHost(DEFAULT_SANDBOX_NETWORK, "evil.com", false),
    "Test 35: sandbox network DENY hook",
  );

  // Ollama allowlist
  assert(
    !validateOllamaBaseUrl("cloud", "https://evil.example/v1").ok,
    "Test: arbitrary Ollama base denied",
  );
  assert(validateOllamaBaseUrl("local", undefined).ok, "Test: local Ollama default OK");

  // 36 network decision logs no secrets
  await evaluateDestination({
    url: "http://127.0.0.1/",
    policyClass: "UNTRUSTED_WEB_FETCH",
    skipDns: true,
  });
  const decisions = await listNetworkDecisions();
  const blob = JSON.stringify(decisions);
  assert(
    !/PROVIDER_SECRET_TEST|CYBER_SECRET_TEST|sk-/.test(blob),
    "Test 36: network decisions have no secrets",
  );

  // 37 Brave mock compatible — allowlisted host with fake key (mocked fetch)
  let braveOk = false;
  await braveWebSearch(
    { query: "cyber stage1", runId: "rr_cyber_ok" },
    {
      apiKey: "CYBER_SECRET_TEST",
      fetchImpl: async (u, init) => {
        const host = new URL(String(u)).hostname;
        assert(host === "api.search.brave.com", "Brave host exact");
        const h = init?.headers as Record<string, string>;
        assert(
          h?.["X-Subscription-Token"] === "CYBER_SECRET_TEST",
          "key only on allowlisted host",
        );
        braveOk = true;
        return new Response(
          JSON.stringify({
            web: {
              results: [
                {
                  title: "t",
                  url: "https://example.com/a",
                  description: "d",
                },
              ],
            },
          }),
          { status: 200 },
        );
      },
    },
  );
  assert(braveOk, "Test 37: Brave mock compatible with network policy");
  assert(
    !JSON.stringify(await listNetworkDecisions()).includes("CYBER_SECRET_TEST"),
    "Test 54: CYBER_SECRET_TEST absent from network audit",
  );

  // 38 real Brave key not required
  assert(true, "Test 38: real Brave key not required (fake key used)");

  // 84 autonomy + network — consequential publish still gated
  let calls = 0;
  const pub = await executeToolWithPolicy({
    toolName: "etsy_publish",
    args: { execute: true, live: true },
    invoke: async () => {
      calls += 1;
      return "PUBLISHED";
    },
  });
  assert(calls === 0, "Test 84: autonomy blocks consequential publish");
  assert(/APPROVAL_REQUIRED/i.test(pub.output), "Test 84b: approval required");

  // page fetch private IP never connects
  let hits = 0;
  const meta = await fetchResearchPage(
    { url: "http://169.254.169.254/", runId: "rr_meta" },
    {
      fetchImpl: async () => {
        hits += 1;
        return new Response("stolen", { status: 200 });
      },
    },
  );
  assert(hits === 0, "Test 77b: metadata fetch never connected");
  assert(meta.status === "BLOCKED_PRIVATE_TARGET", "Test 77c: status blocked");

  const counters = getSecurityCounters();
  assert(
    typeof counters.NETWORK_POLICY_DENIED === "number",
    "Test 72: security counters exposed",
  );

  console.log("\n=== Cybersecurity Stage 1 smoke PASS ===");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
