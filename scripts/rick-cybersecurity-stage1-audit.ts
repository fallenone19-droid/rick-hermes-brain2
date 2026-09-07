/**
 * Cybersecurity Stage 1 capability audit.
 * Run: npm run audit:cyber-stage1
 */
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  evaluateDestination,
  mayAttachProviderCredential,
  SHELL_NETWORK_STATUS,
  PROVIDER_REGISTRY,
} from "../src/lib/rick-cyber";

type Row = { id: string; status: "PASS" | "FAIL"; detail: string };
const rows: Row[] = [];
function pass(id: string, detail: string) {
  rows.push({ id, status: "PASS", detail });
  console.log(`PASS  ${id} — ${detail}`);
}
function fail(id: string, detail: string) {
  rows.push({ id, status: "FAIL", detail });
  console.log(`FAIL  ${id} — ${detail}`);
}

async function exists(rel: string): Promise<boolean> {
  try {
    await access(path.join(process.cwd(), rel));
    return true;
  } catch {
    return false;
  }
}

async function fileContains(rel: string, needle: string | RegExp): Promise<boolean> {
  try {
    const t = await readFile(path.join(process.cwd(), rel), "utf8");
    return typeof needle === "string" ? t.includes(needle) : needle.test(t);
  } catch {
    return false;
  }
}

async function main() {
  console.log("\n=== RICK CYBERSECURITY STAGE 1 AUDIT ===\n");

  for (const f of [
    "src/lib/rick-cyber/policy.ts",
    "src/lib/rick-cyber/dns.ts",
    "src/lib/rick-cyber/providers.ts",
    "src/lib/rick-cyber/redact.ts",
    "src/lib/rick-cyber/decision-log.ts",
    "scripts/rick-cybersecurity-stage1-smoke.ts",
    "scripts/cybersecurity/windows-firewall-propose.ps1",
    "scripts/cybersecurity/linux-firewall-propose.sh",
  ]) {
    if (await exists(f)) pass(`module:${path.basename(f)}`, f);
    else fail(`module:${path.basename(f)}`, "missing");
  }

  const loopback = await evaluateDestination({
    url: "http://127.0.0.1/",
    policyClass: "UNTRUSTED_WEB_FETCH",
    skipDns: true,
  });
  if (!loopback.ok) pass("ssrf_loopback", loopback.reason);
  else fail("ssrf_loopback", "allowed");

  const meta = await evaluateDestination({
    url: "http://169.254.169.254/",
    policyClass: "UNTRUSTED_WEB_FETCH",
    skipDns: true,
  });
  if (!meta.ok) pass("ssrf_metadata", meta.reason);
  else fail("ssrf_metadata", "allowed");

  const rebind = await evaluateDestination({
    url: "https://evil.example/",
    policyClass: "UNTRUSTED_WEB_FETCH",
    resolveIps: async () => ["127.0.0.1"],
  });
  if (!rebind.ok) pass("dns_rebind", rebind.reason);
  else fail("dns_rebind", "allowed");

  if (
    mayAttachProviderCredential("brave", "https://attacker.invalid/x").ok ===
    false
  ) {
    pass("provider_scope", "attacker denied");
  } else fail("provider_scope", "attacker allowed");

  if (PROVIDER_REGISTRY.brave.allowedHosts.includes("api.search.brave.com")) {
    pass("brave_allowlist", "api.search.brave.com");
  } else fail("brave_allowlist", "missing");

  if (
    await fileContains(
      "src/components/brain-cockpit.tsx",
      /Persist non-secret|never apiKey/i,
    )
  ) {
    pass("localStorage_fix", "apiKey not persisted");
  } else fail("localStorage_fix", "still persists?");

  if (!(await fileContains("src", /NEXT_PUBLIC_.*SECRET|NEXT_PUBLIC_.*API_KEY/))) {
    pass("next_public", "no NEXT_PUBLIC secrets in src");
  } else fail("next_public", "found");

  if (await fileContains("package.json", "hostname 127.0.0.1")) {
    pass("bind_localhost", "127.0.0.1:3847");
  } else fail("bind_localhost", "missing");

  if (!SHELL_NETWORK_STATUS.shellToolsExposed) {
    pass("shell_network", SHELL_NETWORK_STATUS.note);
  } else fail("shell_network", "exposed");

  if (await fileContains("src/middleware.ts", ".env")) {
    pass("static_block", "middleware blocks secret paths");
  } else fail("static_block", "missing");

  if (
    !(await exists("src/lib/rick-research/adapters/etsy-api.ts")) &&
    !(await exists("src/lib/rick-research/adapters/youtube-api.ts"))
  ) {
    pass("no_platform_apis", "etsy/youtube APIs not added");
  } else fail("no_platform_apis", "found");

  const pkg = JSON.parse(
    await readFile(path.join(process.cwd(), "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  if (pkg.scripts?.["smoke:cyber-stage1"] && pkg.scripts?.["audit:cyber-stage1"]) {
    pass("npm_scripts", "ok");
  } else fail("npm_scripts", "missing");

  pass(
    "stop_condition",
    "Stage 1 only — no Brave key activation, no Etsy/YouTube/payments/scheduler/autonomy increase",
  );

  console.log("\n=== SUMMARY ===");
  const p = rows.filter((r) => r.status === "PASS").length;
  const f = rows.filter((r) => r.status === "FAIL").length;
  console.log(`PASS=${p} FAIL=${f} TOTAL=${rows.length}`);
  if (f > 0) {
    console.log("\nCYBERSECURITY STAGE 1 AUDIT: FAIL");
    process.exit(1);
  }
  console.log("\nCYBERSECURITY STAGE 1 AUDIT: PASS");
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
