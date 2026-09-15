/**
 * Sync CLI bridge for Control Center → ordered approval pipeline.
 * Reads JSON opts from argv[2], prints HookDecision JSON on stdout.
 */
import { hookControlCenterOrLinearApprove } from "../src/lib/rick-approval-gate-ordering/hooks";

const raw = process.argv[2] || "{}";
let opts: {
  stageId?: string;
  openBusinessOperations?: boolean;
  bypassAttempt?: boolean;
  moneyGate?: boolean;
};
try {
  opts = JSON.parse(raw) as typeof opts;
} catch {
  console.log(
    JSON.stringify({
      allow: false,
      outcome: "BLOCK",
      reason: "ordered_bridge_invalid_json",
      step: "cc_bridge",
      reconcileRequired: false,
      pipelineInvoked: true,
    }),
  );
  process.exit(0);
}

const decision = hookControlCenterOrLinearApprove({
  stageId: String(opts.stageId || "unknown"),
  openBusinessOperations: Boolean(opts.openBusinessOperations),
  bypassAttempt: Boolean(opts.bypassAttempt),
  moneyGate: Boolean(opts.moneyGate),
});
console.log(JSON.stringify(decision));
