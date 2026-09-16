import {
  assertNoAuthorityGrant,
  createRuntimeState,
  routeTask,
  setProviderHealth,
  snapshot,
} from "./router";
import { MULTI_AI_RUNTIME_POLICY_VERSION } from "./registry";
import { BUSINESS_OPERATIONS_GATE } from "../rick-self-coding/types";

export function multiAiRuntimeFixtures() {
  const base = createRuntimeState({ openaiKeyPresent: true });

  const ordinary = routeTask({
    state: base,
    requirements: {
      taskId: "t_code",
      requiredCapabilities: ["code"],
      preferLocal: false,
    },
    now: "2026-09-16T12:00:00.000Z",
  });
  assertNoAuthorityGrant(ordinary.receipt);

  const localOnly = routeTask({
    state: base,
    requirements: {
      taskId: "t_local",
      requiredCapabilities: ["fast"],
      requireLocalOnly: true,
    },
    now: "2026-09-16T12:00:01.000Z",
  });

  const supervisor = routeTask({
    state: base,
    requirements: {
      taskId: "t_review",
      requiredCapabilities: ["review"],
      requiresIndependentSupervisorReview: true,
    },
    now: "2026-09-16T12:00:02.000Z",
  });

  const noKey = createRuntimeState({ openaiKeyPresent: false });
  const supervisorNoKey = routeTask({
    state: noKey,
    requirements: {
      taskId: "t_review_nokey",
      requiredCapabilities: ["review"],
      requiresIndependentSupervisorReview: true,
    },
    now: "2026-09-16T12:00:03.000Z",
  });

  const degraded = setProviderHealth(base, "ollama", "degraded");
  const afterDegrade = routeTask({
    state: degraded,
    requirements: {
      taskId: "t_fallback",
      requiredCapabilities: ["code"],
    },
    now: "2026-09-16T12:00:04.000Z",
  });

  const impossible = routeTask({
    state: base,
    requirements: {
      taskId: "t_impossible",
      requiredCapabilities: ["vision", "embed", "review"],
      requireLocalOnly: true,
    },
    now: "2026-09-16T12:00:05.000Z",
  });

  return {
    policyVersion: MULTI_AI_RUNTIME_POLICY_VERSION,
    bogClosed: BUSINESS_OPERATIONS_GATE === true,
    authorityExpansion: false,
    snapshot: snapshot(ordinary.state),
    ordinary,
    localOnly,
    supervisor,
    supervisorNoKey,
    afterDegrade,
    impossible,
  };
}
