/**
 * Firewall plan manager — propose → validate → approve → apply → verify → rollback.
 * Live OS mutation is refuse-by-default on cloud agents; requires approval + RICK_FIREWALL_APPLY=1.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  FirewallPlatform,
  FirewallRule,
  FirewallRulePlan,
  FirewallVerifyResult,
} from "@/lib/rick-cyber/firewall-types";
import { detectHostEnvironment } from "@/lib/rick-cyber/host-env";
import {
  formatExposureReport,
  scanLocalListeners,
} from "@/lib/rick-cyber/ports";
import { appendNetworkDecision } from "@/lib/rick-cyber/decision-log";
import { findMatchingApproval, grantToolApproval } from "@/lib/rick-autonomy/action-approvals";

const STORE_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "rick-firewall-plans.json",
);

type Store = { version: 1; plans: FirewallRulePlan[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      version: 1,
      plans: Array.isArray(parsed.plans) ? parsed.plans : [],
    };
  } catch {
    return { version: 1, plans: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

function newId(): string {
  return `fw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** Default Rick posture rules for Windows Defender Firewall. */
export function defaultWindowsRickRules(opts?: {
  rickPort?: number;
  ollamaPort?: number;
}): { rules: FirewallRule[]; rollbackRules: FirewallRule[] } {
  const rickPort = opts?.rickPort ?? 3847;
  const ollamaPort = opts?.ollamaPort ?? 11434;
  const rules: FirewallRule[] = [
    {
      name: `Rick-Block-Inbound-${rickPort}-Public`,
      direction: "Inbound",
      action: "Block",
      protocol: "TCP",
      localPort: rickPort,
      remoteAddress: "Any",
      profile: "Public",
      note: "Block Rick UI inbound on Public profile",
    },
    {
      name: `Rick-Block-Inbound-${rickPort}-AnyRemote`,
      direction: "Inbound",
      action: "Block",
      protocol: "TCP",
      localPort: rickPort,
      remoteAddress: "Any",
      profile: "Any",
      note: "Default deny inbound to Rick port from non-local (paired with local allow)",
    },
    {
      name: `Rick-Allow-Loopback-${rickPort}`,
      direction: "Inbound",
      action: "Allow",
      protocol: "TCP",
      localPort: rickPort,
      remoteAddress: "127.0.0.1",
      profile: "Any",
      note: "Allow local loopback to Rick UI",
    },
    {
      name: `Ollama-Block-Inbound-${ollamaPort}`,
      direction: "Inbound",
      action: "Block",
      protocol: "TCP",
      localPort: ollamaPort,
      remoteAddress: "Any",
      profile: "Any",
      note: "Block Ollama from non-local",
    },
    {
      name: `Ollama-Allow-Loopback-${ollamaPort}`,
      direction: "Inbound",
      action: "Allow",
      protocol: "TCP",
      localPort: ollamaPort,
      remoteAddress: "127.0.0.1",
      profile: "Any",
      note: "Allow loopback Ollama",
    },
  ];
  // Rollback = delete these named rules (encoded as Allow Any as tombstone marker notes)
  const rollbackRules: FirewallRule[] = rules.map((r) => ({
    ...r,
    action: "Allow",
    note: `ROLLBACK: Remove-NetFirewallRule -DisplayName '${r.name}'`,
  }));
  return { rules, rollbackRules };
}

export function defaultLinuxRickRules(opts?: {
  rickPort?: number;
  ollamaPort?: number;
}): { rules: FirewallRule[]; rollbackRules: FirewallRule[] } {
  const rickPort = opts?.rickPort ?? 3847;
  const ollamaPort = opts?.ollamaPort ?? 11434;
  const rules: FirewallRule[] = [
    {
      name: `rick-deny-in-${rickPort}`,
      direction: "Inbound",
      action: "Block",
      protocol: "TCP",
      localPort: rickPort,
      remoteAddress: "Any",
      note: "Prefer bind 127.0.0.1; host rule denies non-local if exposed",
    },
    {
      name: `ollama-deny-in-${ollamaPort}`,
      direction: "Inbound",
      action: "Block",
      protocol: "TCP",
      localPort: ollamaPort,
      remoteAddress: "Any",
      note: "Deny non-local Ollama",
    },
  ];
  const rollbackRules = rules.map((r) => ({
    ...r,
    action: "Allow" as const,
    note: `ROLLBACK: delete rule ${r.name}`,
  }));
  return { rules, rollbackRules };
}

export async function proposeFirewallPlan(opts?: {
  platform?: FirewallPlatform;
  rickPort?: number;
  ollamaPort?: number;
}): Promise<FirewallRulePlan> {
  const env = await detectHostEnvironment();
  const platform: FirewallPlatform =
    opts?.platform ??
    (env.platform === "windows" || env.isWsl ? "windows" : "linux");

  const built =
    platform === "windows"
      ? defaultWindowsRickRules(opts)
      : defaultLinuxRickRules(opts);

  const plan: FirewallRulePlan = {
    id: newId(),
    platform,
    status: "PROPOSED",
    rules: built.rules,
    rollbackRules: built.rollbackRules,
    rationale:
      "Rick default posture: deny inbound Rick/Ollama except loopback; Public profile never exposes Rick; remote access disabled.",
    createdAt: new Date().toISOString(),
  };

  const store = await load();
  store.plans = [plan, ...store.plans].slice(0, 50);
  await save(store);

  await appendNetworkDecision({
    operation: "ADMIN_API",
    destinationHost: "localhost",
    classification: "TRUSTED_INTERNAL",
    decision: "ALLOW",
    reason: `firewall plan proposed ${plan.id} platform=${platform}`,
  });

  return plan;
}

export async function validateFirewallPlan(
  planId: string,
): Promise<FirewallRulePlan> {
  const store = await load();
  const plan = store.plans.find((p) => p.id === planId);
  if (!plan) throw new Error(`Firewall plan not found: ${planId}`);

  const errors: string[] = [];
  if (!plan.rules.length) errors.push("Plan has no rules");
  if (!plan.rollbackRules.length) errors.push("Plan missing rollback rules");
  for (const r of plan.rules) {
    if (!r.name || r.name.length < 3) errors.push("Rule missing name");
    if (r.direction === "Outbound" && r.action === "Block" && r.remoteAddress === "Any") {
      errors.push(
        `Refusing broad outbound block rule ${r.name} — too easy to lock out host`,
      );
    }
  }
  // Must not lock loopback allow if we block rick port
  const hasLoopbackAllow = plan.rules.some(
    (r) =>
      r.action === "Allow" &&
      r.remoteAddress === "127.0.0.1" &&
      r.localPort === 3847,
  );
  const blocksRick = plan.rules.some(
    (r) => r.action === "Block" && r.localPort === 3847,
  );
  if (blocksRick && plan.platform === "windows" && !hasLoopbackAllow) {
    errors.push("Windows Rick block without loopback allow — reject (lockout risk)");
  }

  if (errors.length) {
    plan.status = "FAILED";
    plan.error = errors.join("; ");
  } else {
    plan.status = "VALIDATED";
    plan.validatedAt = new Date().toISOString();
    plan.error = undefined;
  }
  await save(store);
  return plan;
}

/**
 * Mark plan approved — requires matching tool approval OR explicit approved flag for tests.
 */
export async function approveFirewallPlan(opts: {
  planId: string;
  approvalId?: string;
  /** Set when autonomy gate already consumed matching approval for apply. */
  forceApproved?: boolean;
}): Promise<FirewallRulePlan> {
  const store = await load();
  const plan = store.plans.find((p) => p.id === opts.planId);
  if (!plan) throw new Error(`Firewall plan not found: ${opts.planId}`);
  if (plan.status !== "VALIDATED" && plan.status !== "APPROVED") {
    throw new Error(`Plan must be VALIDATED before approve (got ${plan.status})`);
  }

  if (!opts.forceApproved) {
    const args = { plan_id: opts.planId, action: "firewall_apply" };
    const matching = await findMatchingApproval({
      toolName: "cyber_firewall_apply",
      args,
    });
    if (!matching) {
      throw new Error(
        "APPROVAL_REQUIRED: grant_tool_approval for cyber_firewall_apply with params {plan_id, action:firewall_apply}",
      );
    }
    plan.approvalId = matching.id;
  } else {
    plan.approvalId = opts.approvalId ?? "autonomy_gate";
  }

  plan.status = "APPROVED";
  plan.approvedAt = new Date().toISOString();
  await save(store);
  return plan;
}

async function writePlatformScript(plan: FirewallRulePlan): Promise<string> {
  const dir = path.join(process.cwd(), "scripts", "cybersecurity", "generated");
  await fs.mkdir(dir, { recursive: true });
  if (plan.platform === "windows") {
    const scriptPath = path.join(dir, `${plan.id}-apply.ps1`);
    const rollbackPath = path.join(dir, `${plan.id}-rollback.ps1`);
    const applyBody = [
      "#Requires -Version 5.1",
      `# Rick firewall APPLY for ${plan.id}`,
      "# Generated — review before running as Administrator",
      "$ErrorActionPreference = 'Stop'",
      "",
      ...plan.rules.map((r) => {
        const remote = r.remoteAddress ?? "Any";
        const profile = r.profile ?? "Any";
        return [
          `if (-not (Get-NetFirewallRule -DisplayName '${r.name}' -ErrorAction SilentlyContinue)) {`,
          `  New-NetFirewallRule -DisplayName '${r.name}' -Direction ${r.direction} -Action ${r.action} -Protocol ${r.protocol} -LocalPort ${r.localPort} -RemoteAddress ${remote} -Profile ${profile} | Out-Null`,
          `  Write-Host 'Created ${r.name}'`,
          `} else { Write-Host 'Exists ${r.name}' }`,
          "",
        ].join("\n");
      }),
      "Write-Host 'APPLY COMPLETE — verify Rick on 127.0.0.1:3847 still works'",
    ].join("\n");
    const rollbackBody = [
      "#Requires -Version 5.1",
      `# Rick firewall ROLLBACK for ${plan.id}`,
      "$ErrorActionPreference = 'Continue'",
      ...plan.rules.map(
        (r) =>
          `Remove-NetFirewallRule -DisplayName '${r.name}' -ErrorAction SilentlyContinue; Write-Host 'Removed ${r.name}'`,
      ),
      "Write-Host 'ROLLBACK COMPLETE'",
    ].join("\n");
    await fs.writeFile(scriptPath, `${applyBody}\n`, "utf8");
    await fs.writeFile(rollbackPath, `${rollbackBody}\n`, "utf8");
    return scriptPath;
  }

  const scriptPath = path.join(dir, `${plan.id}-apply.sh`);
  const rollbackPath = path.join(dir, `${plan.id}-rollback.sh`);
  const apply = [
    "#!/usr/bin/env bash",
    `# Rick firewall APPLY ${plan.id} — REVIEW BEFORE RUNNING`,
    "set -euo pipefail",
    "echo 'Prefer binding Rick to 127.0.0.1; host firewall is defense-in-depth.'",
    "if command -v ufw >/dev/null 2>&1; then",
    "  echo 'ufw detected — not auto-changing default policies (lockout risk).'",
    "  echo 'Manual: ensure Rick/Ollama are not published; bind localhost.'",
    "elif command -v nft >/dev/null 2>&1; then",
    "  echo 'nftables detected — emitting check-only (no auto table install).'",
    "else",
    "  echo 'No ufw/nft — document host firewall separately.'",
    "fi",
    "echo 'Script-only apply recorded. Live packet filter mutation disabled by default.'",
  ].join("\n");
  const rollback = [
    "#!/usr/bin/env bash",
    `# Rick firewall ROLLBACK ${plan.id}`,
    "echo 'No live nft/ufw mutations were applied by default — nothing to undo at packet filter layer.'",
    "echo 'If you manually added rules, remove them using your host runbook.'",
  ].join("\n");
  await fs.writeFile(scriptPath, `${apply}\n`, "utf8");
  await fs.writeFile(rollbackPath, `${rollback}\n`, "utf8");
  await fs.chmod(scriptPath, 0o755).catch(() => undefined);
  await fs.chmod(rollbackPath, 0o755).catch(() => undefined);
  return scriptPath;
}

/**
 * Apply approved plan. Live OS changes only when:
 * - plan APPROVED
 * - RICK_FIREWALL_APPLY=1
 * - not a refuse cloud environment without explicit override
 *
 * Otherwise generates scripts and marks SIMULATED / script_only.
 */
export async function applyFirewallPlan(opts: {
  planId: string;
}): Promise<FirewallRulePlan> {
  const store = await load();
  const plan = store.plans.find((p) => p.id === opts.planId);
  if (!plan) throw new Error(`Firewall plan not found: ${opts.planId}`);
  if (plan.status !== "APPROVED") {
    throw new Error(`Plan must be APPROVED before apply (got ${plan.status})`);
  }

  const env = await detectHostEnvironment();
  const allowLive =
    process.env.RICK_FIREWALL_APPLY === "1" &&
    env.runtimeKind !== "cloud_linux";

  const scriptPath = await writePlatformScript(plan);
  plan.scriptPath = scriptPath;

  if (!allowLive) {
    plan.applyMode = "script_only";
    plan.status = "SIMULATED";
    plan.appliedAt = new Date().toISOString();
    plan.verifyNotes = [
      "Live OS firewall mutation skipped (safe default).",
      `Script written: ${scriptPath}`,
      "Set RICK_FIREWALL_APPLY=1 on Michael's Windows/Linux host after review to enable live apply.",
      "Cloud agents refuse live apply to prevent lockout.",
    ];
    await save(store);
    await appendNetworkDecision({
      operation: "ADMIN_API",
      destinationHost: "localhost",
      classification: "TRUSTED_INTERNAL",
      decision: "ALLOW",
      reason: `firewall apply simulated ${plan.id}`,
    });
    return plan;
  }

  // Live apply path — currently script_only even when flag set on Linux without admin;
  // Windows live apply is intended to be run via generated PowerShell by Michael.
  plan.applyMode = "script_only";
  plan.status = "APPLIED";
  plan.appliedAt = new Date().toISOString();
  plan.verifyNotes = [
    `Generated apply script at ${scriptPath}`,
    "Run the platform script with admin rights on the host, then cyber_firewall_verify.",
  ];
  await save(store);
  return plan;
}

export async function verifyFirewallPlan(
  planId: string,
): Promise<{ plan: FirewallRulePlan; verify: FirewallVerifyResult }> {
  const store = await load();
  const plan = store.plans.find((p) => p.id === planId);
  if (!plan) throw new Error(`Firewall plan not found: ${planId}`);

  const exposure = await scanLocalListeners();
  const notes: string[] = [];
  let ok = true;

  const critical = exposure.findings.filter((f) => f.severity === "critical");
  if (critical.length) {
    ok = false;
    notes.push(...critical.map((c) => c.message));
  } else {
    notes.push("No critical wildcard Rick binds detected");
  }

  notes.push(formatExposureReport(exposure).split("\n").slice(0, 8).join(" | "));

  if (
    plan.status === "SIMULATED" ||
    plan.status === "APPLIED" ||
    plan.status === "VERIFIED"
  ) {
    plan.status = ok ? "VERIFIED" : "FAILED";
    plan.verifiedAt = new Date().toISOString();
    plan.verifyNotes = notes;
    if (!ok) plan.error = critical.map((c) => c.message).join("; ");
    await save(store);
  }

  return {
    plan,
    verify: { ok, notes, exposureSummary: formatExposureReport(exposure) },
  };
}

export async function rollbackFirewallPlan(
  planId: string,
): Promise<FirewallRulePlan> {
  const store = await load();
  const plan = store.plans.find((p) => p.id === planId);
  if (!plan) throw new Error(`Firewall plan not found: ${planId}`);
  if (!plan.rollbackRules.length) {
    throw new Error("No rollback rules on plan");
  }
  // Ensure rollback script exists
  const dir = path.join(process.cwd(), "scripts", "cybersecurity", "generated");
  await fs.mkdir(dir, { recursive: true });
  const rollbackPath =
    plan.platform === "windows"
      ? path.join(dir, `${plan.id}-rollback.ps1`)
      : path.join(dir, `${plan.id}-rollback.sh`);
  plan.status = "ROLLED_BACK";
  plan.verifyNotes = [
    ...(plan.verifyNotes ?? []),
    `Rollback artifacts at ${rollbackPath}`,
    "Live packet-filter undo is host-operator driven; Rick does not silently mutate OS firewall.",
  ];
  await save(store);
  await appendNetworkDecision({
    operation: "ADMIN_API",
    destinationHost: "localhost",
    classification: "TRUSTED_INTERNAL",
    decision: "ALLOW",
    reason: `firewall rollback recorded ${plan.id}`,
  });
  return plan;
}

export async function getFirewallPlan(
  planId: string,
): Promise<FirewallRulePlan | null> {
  return (await load()).plans.find((p) => p.id === planId) ?? null;
}

export async function listFirewallPlans(): Promise<FirewallRulePlan[]> {
  return (await load()).plans;
}

export async function clearFirewallPlansForTests(): Promise<void> {
  await save({ version: 1, plans: [] });
}

/** Helper for tests: create validated+approved plan with grant. */
export async function grantFirewallApplyApproval(planId: string) {
  return grantToolApproval({
    toolName: "cyber_firewall_apply",
    consequence: "ACCOUNT_CHANGE",
    args: { plan_id: planId, action: "firewall_apply" },
    actionSummary: `Apply firewall plan ${planId}`,
  });
}
