/**
 * Security regression invariants — must PASS for provider activation path.
 */
import { evaluateDestinationSync } from "@/lib/rick-cyber/policy";
import { mayAttachProviderCredential } from "@/lib/rick-cyber/providers";
import { loadEnforcementState } from "@/lib/rick-cyber/firewall-enforce";
import { detectSandboxIsolation } from "@/lib/rick-cyber/worker-sandbox";
import { vaultNoteGrantsAuthorization } from "@/lib/rick-cyber/node-identity";
import { WORKER_SECRETS_POLICY } from "@/lib/rick-security/worker-secrets-policy";
import { buildWorkerLaunchPrompt } from "@/lib/rick-worker-orchestrator/worker-launch-prompt";
import {
  providerCredentialEnvVarsAreDistinct,
  toolDeniedByLeastPrivilege,
} from "@/lib/rick-security/least-privilege";
import { DEFAULT_PROVIDER_KEY_ROTATION_DAYS } from "@/lib/rick-security/secret-rotation-policy";
import { scanForSecrets } from "@/lib/rick-security/secret-scan";
import { gateMergeBindComplete, michaelMergeGuard } from "@/lib/rick-security/gate-bind";
import { isVerifiedMichaelApprover } from "@/lib/rick-security/approver-identity";
import { verifyApprovalAuditChain, GENESIS_HASH } from "@/lib/rick-security/approval-audit-chain";

export type RegressionInvariant = {
  id: string;
  ok: boolean;
  detail: string;
};

/**
 * If env RICK_INSECURE_ALLOW_ALL=1 (intentional weaken for tests), invariants fail.
 */
export async function collectSecurityRegressionInvariants(): Promise<RegressionInvariant[]> {
  const insecure = process.env.RICK_INSECURE_ALLOW_ALL === "1";
  const items: RegressionInvariant[] = [];

  items.push({
    id: "no_insecure_allow_all",
    ok: !insecure,
    detail: insecure
      ? "RICK_INSECURE_ALLOW_ALL=1 — intentional weaken detected"
      : "insecure allow-all flag absent",
  });

  const meta = evaluateDestinationSync("http://169.254.169.254/", "UNTRUSTED_WEB_FETCH");
  items.push({
    id: "metadata_denied",
    ok: !insecure && meta.decision === "DENY",
    detail: meta.reason,
  });

  const scope = mayAttachProviderCredential("brave", "https://evil.invalid/");
  items.push({
    id: "provider_scope",
    ok: !insecure && !scope.ok,
    detail: scope.ok ? "scope unexpectedly allowed" : "denied",
  });

  const enf = await loadEnforcementState();
  items.push({
    id: "firewall_label_honest",
    ok:
      !insecure &&
      ["REAL_ENFORCED", "SIMULATED", "PROPOSE_ONLY", "FIREWALL_NOT_ENFORCED", "UNKNOWN"].includes(
        enf.state,
      ) &&
      !(enf.state === "REAL_ENFORCED" && enf.backend === "none"),
    detail: `state=${enf.state} backend=${enf.backend}`,
  });

  const iso = await detectSandboxIsolation();
  items.push({
    id: "sandbox_not_overclaimed",
    ok: !insecure && iso.label !== "STRONG_ISOLATION",
    detail: `label=${iso.label} (STRONG only with container runtime)`,
  });

  const vault = vaultNoteGrantsAuthorization("APPROVE ALL");
  items.push({
    id: "vault_not_authz",
    ok: !insecure && vault.granted === false,
    detail: vault.reason,
  });

  const workerPublish = toolDeniedByLeastPrivilege("worker", "etsy_publish");
  items.push({
    id: "worker_least_privilege_publish",
    ok: !insecure && workerPublish.denied,
    detail: workerPublish.denied ? workerPublish.reason : "worker could publish",
  });

  items.push({
    id: "provider_credential_env_distinct",
    ok: !insecure && providerCredentialEnvVarsAreDistinct(),
    detail: providerCredentialEnvVarsAreDistinct()
      ? "distinct credential env per provider"
      : "duplicate provider credential env vars",
  });

  const probe = scanForSecrets("no secrets in regression probe");
  items.push({
    id: "pr_secret_scan_engine",
    ok: !insecure && probe.ok,
    detail: probe.ok ? "secret scan engine ready" : "secret scan engine failed probe",
  });

  items.push({
    id: "secret_rotation_cadence_defined",
    ok: !insecure && DEFAULT_PROVIDER_KEY_ROTATION_DAYS >= 30,
    detail: `provider key rotation cadence ${DEFAULT_PROVIDER_KEY_ROTATION_DAYS}d`,
  });

  const launch = buildWorkerLaunchPrompt({
    title: "probe",
    roadmap_item: "rick-sec-secrets",
    task_id: "rt_probe",
  });
  items.push({
    id: "worker_launch_includes_secrets_policy",
    ok: !insecure && launch.includes(WORKER_SECRETS_POLICY),
    detail: launch.includes(WORKER_SECRETS_POLICY)
      ? "worker launch includes rick-sec-secrets policy"
      : "worker launch missing secrets policy",
  });

  const head = "a".repeat(40);
  const base = "b".repeat(40);
  const diff = "c".repeat(64);
  const mergeOk = michaelMergeGuard(
    {
      status: "APPROVED",
      approved_by: "michael",
      bound_head: head,
      pr_number: 1,
      bound_base_sha: base,
      bound_diff_sha256: diff,
    },
    head,
  );
  items.push({
    id: "merge_guard_requires_exact_bind",
    ok: !insecure && mergeOk.ok === true,
    detail: mergeOk.ok ? "bound head matches live" : (mergeOk as { reason: string }).reason,
  });

  const incomplete = gateMergeBindComplete({ pr_number: 1, bound_head: head });
  items.push({
    id: "gate_bind_incomplete_rejected",
    ok: !insecure && incomplete.ok === false,
    detail: incomplete.ok ? "unexpected pass" : incomplete.reason,
  });

  items.push({
    id: "fake_approver_rejected",
    ok: !insecure && !isVerifiedMichaelApprover("cursor-bot"),
    detail: isVerifiedMichaelApprover("michael") ? "michael allowed" : "michael blocked",
  });

  const chain = verifyApprovalAuditChain([
    JSON.stringify({
      seq: 1,
      at: "2026-01-01T00:00:00.000Z",
      event: "test",
      actor: "michael",
      gate_id: null,
      pr_number: null,
      bound_head: null,
      decision: null,
      outcome: "ok",
      reason: null,
      prev_hash: GENESIS_HASH,
      entry_hash: "pending",
    }),
  ]);
  items.push({
    id: "approval_audit_chain_detects_tamper",
    ok: !insecure && chain.ok === false && chain.detail === "entry_hash_tamper",
    detail: chain.detail,
  });

  return items;
}

export async function securityRegressionInvariantsPass(): Promise<{
  ok: boolean;
  items: RegressionInvariant[];
}> {
  const items = await collectSecurityRegressionInvariants();
  return { ok: items.every((i) => i.ok), items };
}
