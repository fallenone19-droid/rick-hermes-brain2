/**
 * Single-use approvals — reject replay after consume.
 */

export type ReplayGate = {
  status?: string | null;
  consumed_at?: string | null;
};

export function approvalReplayRejected(gate: ReplayGate | null | undefined): {
  rejected: boolean;
  reason: string;
} {
  const status = String(gate?.status || "").toUpperCase();
  if (status === "CONSUMED") {
    return { rejected: true, reason: "GATE_ALREADY_CONSUMED" };
  }
  if (gate?.consumed_at) {
    return { rejected: true, reason: "GATE_ALREADY_CONSUMED" };
  }
  return { rejected: false, reason: "ok" };
}
