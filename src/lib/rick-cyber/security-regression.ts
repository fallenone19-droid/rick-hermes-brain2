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

  return items;
}

export async function securityRegressionInvariantsPass(): Promise<{
  ok: boolean;
  items: RegressionInvariant[];
}> {
  const items = await collectSecurityRegressionInvariants();
  return { ok: items.every((i) => i.ok), items };
}
