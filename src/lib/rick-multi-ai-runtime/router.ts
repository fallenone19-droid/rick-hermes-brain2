import { createHash, randomBytes } from "node:crypto";
import type { TrustedTenantSecurityContext } from "../rick-tenant-isolation-enforcement";
import {
  multiAiRoutingCorrelation,
  requirePropagationContext,
} from "../rick-tenant-isolation-propagation";
import {
  defaultModels,
  defaultProviders,
  emptyUsage,
  MULTI_AI_RUNTIME_POLICY_VERSION,
} from "./registry";
import type {
  CanonicalModel,
  CanonicalProvider,
  MultiAiRuntimeSnapshot,
  RoutingReceipt,
  TaskRequirements,
  UsageAccounting,
} from "./types";

export type RuntimeState = {
  providers: CanonicalProvider[];
  models: CanonicalModel[];
  usage: UsageAccounting;
};

export function createRuntimeState(opts?: {
  openaiKeyPresent?: boolean;
}): RuntimeState {
  return {
    providers: defaultProviders({
      openaiKeyPresent: opts?.openaiKeyPresent,
    }),
    models: defaultModels(),
    usage: emptyUsage(),
  };
}

function capabilityMatch(
  model: CanonicalModel,
  required: TaskRequirements["requiredCapabilities"],
): boolean {
  return required.every((c) => model.capabilities.includes(c));
}

function providerOk(
  providers: CanonicalProvider[],
  providerId: string,
): CanonicalProvider | null {
  const p = providers.find((x) => x.id === providerId) || null;
  if (!p) return null;
  if (p.health === "unavailable") return null;
  if (p.id === "openai" && !p.keyConfigured) return null;
  return p;
}

/**
 * Deterministic task → model routing with fallback provenance.
 * Never grants authority. Never replaces independent supervisor review with a worker.
 */
export function routeTask(opts: {
  state: RuntimeState;
  requirements: TaskRequirements;
  now?: string;
  /** C2A: correlation only — does not grant authority or select tenant. */
  tenantContext?: TrustedTenantSecurityContext;
}): { state: RuntimeState; receipt: RoutingReceipt } {
  const req = opts.requirements;
  const selectionProvenance: string[] = [];
  const failureProvenance: string[] = [];
  const fallbackChain: string[] = [];
  const blockers: string[] = [];

  selectionProvenance.push(`policy=${MULTI_AI_RUNTIME_POLICY_VERSION}`);
  selectionProvenance.push(`taskId=${req.taskId}`);
  selectionProvenance.push(
    `requiredCapabilities=${req.requiredCapabilities.join(",")}`,
  );
  if (opts.tenantContext !== undefined) {
    const reqCtx = requirePropagationContext(opts.tenantContext);
    if (!reqCtx.ok) {
      blockers.push(`tenant_context:${reqCtx.code}`);
      selectionProvenance.push(`tenant_context_rejected=${reqCtx.code}`);
    } else {
      const corr = multiAiRoutingCorrelation(opts.tenantContext);
      if (corr.ok) {
        selectionProvenance.push(`tenantCorrelation=${corr.value.correlationId}`);
        selectionProvenance.push(`tenantId=${corr.value.tenantId}`);
        selectionProvenance.push("routingGrantsAuthority=false");
      }
    }
  }

  // Independent supervisor review must use OpenAI review-capable model — not fixture/worker.
  if (req.requiresIndependentSupervisorReview) {
    selectionProvenance.push(
      "requiresIndependentSupervisorReview=true — worker/fixture models ineligible",
    );
  }

  const candidates = opts.state.models.filter((m) => {
    if (m.availability !== "available") {
      failureProvenance.push(`${m.id}:availability=${m.availability}`);
      return false;
    }
    if (!capabilityMatch(m, req.requiredCapabilities)) {
      failureProvenance.push(`${m.id}:capability_mismatch`);
      return false;
    }
    if (req.requireLocalOnly && !m.privacyLocalOnly) {
      failureProvenance.push(`${m.id}:not_local_only`);
      return false;
    }
    if (req.requireLocalOnly && m.location !== "local") {
      failureProvenance.push(`${m.id}:location_not_local`);
      return false;
    }
    if (req.preferLocal && m.location !== "local" && !req.requireLocalOnly) {
      // keep as fallback candidate
    }
    const prov = providerOk(opts.state.providers, m.providerId);
    if (!prov) {
      failureProvenance.push(`${m.id}:provider_unavailable`);
      return false;
    }
    if (req.requiresIndependentSupervisorReview) {
      if (m.providerId === "fixture" || m.id.includes("fixture")) {
        failureProvenance.push(`${m.id}:fixture_cannot_replace_supervisor`);
        return false;
      }
      if (!m.capabilities.includes("review") || m.providerId !== "openai") {
        failureProvenance.push(`${m.id}:not_independent_supervisor_reviewer`);
        return false;
      }
    }
    return true;
  });

  // Prefer local when requested
  const ordered = [...candidates].sort((a, b) => {
    if (req.preferLocal || req.requireLocalOnly) {
      if (a.location === "local" && b.location !== "local") return -1;
      if (b.location === "local" && a.location !== "local") return 1;
    }
    return a.costEstimateUnits - b.costEstimateUnits;
  });

  for (const m of ordered) fallbackChain.push(m.id);

  let selected: CanonicalModel | null = ordered[0] || null;
  let fallbackUsed = false;

  if (!selected && !req.requireLocalOnly && req.preferLocal) {
    // Retry without local preference already reflected in ordered; no-op
  }

  if (!selected) {
    blockers.push("no_matching_model");
    failureProvenance.push("routing_exhausted");
  } else if (fallbackChain.length > 1 && selected.id !== fallbackChain[0]) {
    fallbackUsed = true;
  }
  // If first choice provider degrades mid-flight simulation: prefer second
  if (selected && ordered.length > 1) {
    const firstProv = providerOk(opts.state.providers, selected.providerId);
    if (!firstProv || firstProv.health === "degraded") {
      const alt = ordered[1];
      if (alt) {
        failureProvenance.push(`${selected.id}:primary_degraded_fallback`);
        fallbackChain.push(`fallback:${alt.id}`);
        selected = alt;
        fallbackUsed = true;
      }
    }
  }

  if (selected) {
    selectionProvenance.push(`selected=${selected.id}`);
    selectionProvenance.push(`provider=${selected.providerId}`);
    selectionProvenance.push(`location=${selected.location}`);
    selectionProvenance.push(
      `matched=${req.requiredCapabilities.filter((c) => selected!.capabilities.includes(c)).join(",")}`,
    );
  }

  const usageDelta: UsageAccounting = selected
    ? {
        calls: 1,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostUnits: selected.costEstimateUnits,
      }
    : emptyUsage();

  const nextUsage: UsageAccounting = {
    calls: opts.state.usage.calls + usageDelta.calls,
    promptTokens: opts.state.usage.promptTokens + usageDelta.promptTokens,
    completionTokens:
      opts.state.usage.completionTokens + usageDelta.completionTokens,
    totalTokens: opts.state.usage.totalTokens + usageDelta.totalTokens,
    estimatedCostUnits:
      opts.state.usage.estimatedCostUnits + usageDelta.estimatedCostUnits,
  };

  const receiptId = `mar_${createHash("sha256")
    .update(`${req.taskId}:${selected?.id || "none"}:${opts.now || ""}`)
    .digest("hex")
    .slice(0, 16)}`;

  const receipt: RoutingReceipt = {
    receiptId,
    createdAt: opts.now || new Date().toISOString(),
    taskId: req.taskId,
    requirements: req,
    decision: {
      selectedModelId: selected?.id || null,
      selectedProviderId: selected?.providerId || null,
      location: selected?.location || null,
      matchedCapabilities: selected
        ? req.requiredCapabilities.filter((c) =>
            selected!.capabilities.includes(c),
          )
        : [],
      fallbackUsed,
      fallbackChain,
      reason: selected
        ? fallbackUsed
          ? "selected_with_fallback"
          : "selected_primary"
        : "blocked_no_match",
      blocked: !selected,
      blockers,
    },
    providerHealthSnapshot: Object.fromEntries(
      opts.state.providers.map((p) => [p.id, p.health]),
    ),
    modelAvailabilitySnapshot: Object.fromEntries(
      opts.state.models.map((m) => [m.id, m.availability]),
    ),
    usageDelta,
    selectionProvenance,
    failureProvenance,
    grantsAuthority: false,
    bypassesApprovalGateOrdering: false,
    bypassesIdentityBoundary: false,
    bypassesMutationScope: false,
    bypassesActionVerification: false,
  };

  return {
    state: { ...opts.state, usage: nextUsage },
    receipt,
  };
}

export function recordTokenUsage(
  state: RuntimeState,
  delta: Pick<UsageAccounting, "promptTokens" | "completionTokens">,
): RuntimeState {
  const total = delta.promptTokens + delta.completionTokens;
  return {
    ...state,
    usage: {
      ...state.usage,
      promptTokens: state.usage.promptTokens + delta.promptTokens,
      completionTokens: state.usage.completionTokens + delta.completionTokens,
      totalTokens: state.usage.totalTokens + total,
    },
  };
}

export function setProviderHealth(
  state: RuntimeState,
  providerId: string,
  health: CanonicalProvider["health"],
): RuntimeState {
  return {
    ...state,
    providers: state.providers.map((p) =>
      p.id === providerId ? { ...p, health } : p,
    ),
  };
}

export function snapshot(state: RuntimeState): MultiAiRuntimeSnapshot {
  return {
    providers: state.providers,
    models: state.models,
    usage: state.usage,
    policyVersion: MULTI_AI_RUNTIME_POLICY_VERSION,
  };
}

/** Assert receipt never claims authority bypass. */
export function assertNoAuthorityGrant(receipt: RoutingReceipt): void {
  if (receipt.grantsAuthority) throw new Error("authority grant forbidden");
  if (receipt.bypassesApprovalGateOrdering) {
    throw new Error("AGO bypass forbidden");
  }
  if (receipt.bypassesIdentityBoundary) {
    throw new Error("identity bypass forbidden");
  }
  if (receipt.bypassesMutationScope) {
    throw new Error("mutation bypass forbidden");
  }
  if (receipt.bypassesActionVerification) {
    throw new Error("action verification bypass forbidden");
  }
}

export function newTaskId(prefix = "task"): string {
  return `${prefix}_${randomBytes(4).toString("hex")}`;
}
