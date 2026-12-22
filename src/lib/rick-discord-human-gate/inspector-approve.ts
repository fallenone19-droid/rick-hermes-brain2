/**
 * The Inspector approves its own passed gate (Michael, 2026-12-22: the PR gate is the Inspector; B or better lands with no
 * human step). Writes the gate file the way the app does: status APPROVED, approved_by "inspector", approved_at now, plus the
 * grade and the Supervisor's real answer as notes. Pure file work; the merger (michaelMergeGuard + assertPreMergeExactState)
 * still checks the head bind before anything lands.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { INSPECTOR_APPROVER } from "../rick-security/gate-bind";

export type InspectorApproveResult = { ok: true; file: string; already: boolean } | { ok: false; reason: string };

export function approveGateAsInspector(
  gateDir: string,
  gateId: string,
  info: { grade?: string | null; supervisorOutcome?: string | null; now?: Date } = {},
): InspectorApproveResult {
  if (!/^dhg_[a-f0-9]+$/.test(String(gateId || ""))) return { ok: false, reason: "GATE_ID_INVALID" };
  const file = path.join(gateDir, `${gateId}.json`);
  if (!existsSync(file)) return { ok: false, reason: "GATE_FILE_MISSING" };
  let g: Record<string, unknown>;
  try {
    g = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "GATE_FILE_UNREADABLE" };
  }
  if (g.status === "APPROVED") return { ok: true, file, already: true };
  if (g.status !== "PENDING") return { ok: false, reason: `GATE_STATUS_${String(g.status || "UNKNOWN")}` };
  const now = (info.now ?? new Date()).toISOString();
  if (typeof g.expires_at === "string" && g.expires_at < now) return { ok: false, reason: "GATE_EXPIRED" };
  g.status = "APPROVED";
  g.approved_by = INSPECTOR_APPROVER;
  g.approved_at = now;
  g.inspector_grade = info.grade ?? null;
  g.approval_note =
    `Approved by the Inspector (grade ${info.grade ?? "?"}): the PR gate is the Inspector (Michael, 2026-12-22).` +
    (info.supervisorOutcome ? ` Supervisor said: ${info.supervisorOutcome}` : "");
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(g, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
  return { ok: true, file, already: false };
}
