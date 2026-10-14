/**
 * After a land the merger writes LATEST_QUEUED.json. Only the Discord wake
 * used to drain it, so a doctor land left the PC on the old commit.
 * The doctor reads the queue each pass and decides what to do.
 */

/** The drain kills the Windows sync after this long. */
export const POST_LAND_SYNC_LIMIT_MIN = 25;
/** A RUNNING row older than this lost its drain process. */
export const POST_LAND_SYNC_STUCK_MS = (POST_LAND_SYNC_LIMIT_MIN + 10) * 60 * 1000;

export type PostLandRequest = {
  request_id?: string;
  pr_number?: number | null;
  merge_commit?: string | null;
  status?: string;
  drain_started_at?: string;
  drain_detail?: string;
  /** The exact error lines the sync printed (INSTRUCTION_SCRIPT_NOT_INSTALLED=..., ERROR: BLOCKED - ...). */
  drain_error?: string;
  /** Full output of the sync: drain-logs\\drain-<stamp>.out.txt */
  drain_log?: string;
};

export type PostLandStep =
  | { kind: "none" }
  | { kind: "start"; requestId: string }
  | { kind: "alert"; requestId: string; alertKey: string; message: string }
  /** The install is right; only a later step failed or ran slow. Log it, no phone alert. */
  | { kind: "note"; requestId: string; alertKey: string; message: string };

export function postLandSyncStep(
  req: PostLandRequest | null,
  now: Date,
  alerted: Record<string, boolean>,
  installedCommit?: string | null,
): PostLandStep {
  if (!req || !req.request_id) return { kind: "none" };
  const id = req.request_id;
  const pr = req.pr_number ? `PR ${req.pr_number}` : id;
  const alertKey = `post-land-sync-failed:${id}`;
  if (req.status === "QUEUED") return { kind: "start", requestId: id };
  let failed = "";
  if (req.status === "FAIL" || req.status === "TIMEOUT") {
    failed = req.drain_detail || req.status;
  } else if (req.status === "RUNNING") {
    const started = Date.parse(req.drain_started_at || "");
    if (Number.isFinite(started) && now.getTime() - started > POST_LAND_SYNC_STUCK_MS) {
      failed = "the sync never finished";
    }
  }
  if (!failed || alerted[alertKey]) return { kind: "none" };
  // RICK_INSTALLED_COMMIT decides first. If the PC has the landed merge, the install worked.
  const merge = (req.merge_commit || "").trim().toLowerCase();
  if (merge && (installedCommit || "").trim().toLowerCase() === merge) {
    return {
      kind: "note",
      requestId: id,
      alertKey,
      message: `${pr}: install OK, a later step was slow (${failed}).`,
    };
  }
  return {
    kind: "alert",
    requestId: id,
    alertKey,
    message: `${pr} landed, but the PC did not install it (${failed}).${exactErrorText(req)}`,
  };
}

/** " Exact error: ... Log: <path>" when the drain kept them, so a failure is never just "exit=1". */
export function exactErrorText(req: PostLandRequest): string {
  const err = (req.drain_error || "").replace(/\s+/g, " ").trim().slice(0, 300);
  const log = (req.drain_log || "").trim();
  return `${err ? ` Exact error: ${err}` : ""}${log ? ` Log: ${log}` : ""}`;
}
