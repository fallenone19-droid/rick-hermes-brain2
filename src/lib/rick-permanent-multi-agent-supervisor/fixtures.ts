import {
  assignTask,
  emptySupervisorState,
  evaluateWorkerResult,
  isolateFailedWorker,
  markStaleWorkers,
  preventDuplicateBranch,
  preventDuplicatePr,
  registerWorker,
  workerAuthorityGuard,
  controlCenterWorkerStatus,
} from "./index";

export function multiAgentSupervisorRegressionFixtures() {
  let state = emptySupervisorState(2);
  const first = registerWorker({
    state,
    stageId: "rick-permanent-multi-agent-supervisor-stage1",
    branch: "cursor/mas-stage1-fc82",
    now: "2026-09-15T10:00:00.000Z",
  });
  state = first.state;
  const dup = registerWorker({
    state,
    stageId: "rick-permanent-multi-agent-supervisor-stage1",
    branch: "cursor/mas-stage1-other-fc82",
    now: "2026-09-15T10:01:00.000Z",
  });
  const branchDup = preventDuplicateBranch({
    state,
    branch: "cursor/mas-stage1-fc82",
  });
  if (first.worker) {
    state = {
      ...state,
      workers: state.workers.map((w) =>
        w.workerId === first.worker!.workerId ? { ...w, prNumber: 99 } : w,
      ),
    };
  }
  const prDup = preventDuplicatePr({ state, prNumber: 99 });
  const receipt = first.worker
    ? assignTask({
        worker: first.worker,
        task: "implement-stage",
        now: "2026-09-15T10:02:00.000Z",
      })
    : null;
  const selfReview = evaluateWorkerResult({
    workerId: first.worker!.workerId,
    resultDigest: "deadbeef",
    claimsIndependentReview: true,
  });
  state = markStaleWorkers({
    state,
    now: "2026-09-15T12:00:00.000Z",
    staleAfterMs: 30 * 60 * 1000,
  });
  state = isolateFailedWorker({
    state,
    workerId: first.worker!.workerId,
  });
  const guards = [
    workerAuthorityGuard({
      worker: first.worker!,
      attempt: "self_upgrade_authority",
    }),
    workerAuthorityGuard({
      worker: first.worker!,
      attempt: "manufacture_approval",
    }),
    workerAuthorityGuard({
      worker: first.worker!,
      attempt: "self_certify_independent_review",
    }),
  ];
  return {
    first,
    dup,
    branchDup,
    prDup,
    receipt,
    selfReview,
    guards,
    cc: controlCenterWorkerStatus(state),
    state,
  };
}
