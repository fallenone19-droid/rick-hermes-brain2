/**
 * "Rick stopped" and "Rick is working again": the two phone pushes that tell Michael whether Rick can launch work.
 * Pure helpers: the doctor writes the rows, the app's push policy decides what buzzes (once, then one "working again").
 */

export type StopNotice = { key: string; title: string; message: string };

/** Reasons that only mean "busy right now" are not a stop: a slot is in use, a gate is being published, approvals are the point. */
const SOFT = /worker slots are in use|being gated this pass|same area|waiting on Michael|inspection capacity/i;

export function isHardStop(reason: string): boolean {
  return Boolean(reason) && !SOFT.test(reason);
}

/** One line on what happened, one line on what to do (plain English, no ids). */
export function stopNoticeForLaunchBlock(reason: string): StopNotice {
  const why = reason.replace(/^./, (c) => c.toUpperCase()).replace(/\.$/, "");
  let todo = "Open Home to see why.";
  if (/paused/i.test(reason)) todo = "Open Home and press Resume when you are ready.";
  else if (/temporary space/i.test(reason)) todo = "Free up disk space on the PC. Rick starts again on its own.";
  else if (/launch limit/i.test(reason)) todo = "Rick starts again after the daily reset. To go sooner, raise the daily launch limit.";
  else if (/spend|credits|bucket|%/i.test(reason)) todo = "Raise the spend cap or wait for the credits to renew, then Rick starts again on its own.";
  return { key: "launch", title: "Rick has stopped", message: `${why}, so Rick cannot start new work.\n${todo}` };
}

export function stopNoticeForLogin(): StopNotice {
  return {
    key: "login",
    title: "Rick has stopped",
    message: "The Inspector lost its Claude login, so nothing new can land.\nOn the PC, open the Ubuntu terminal and run: claude auth login",
  };
}

export const WORKING_AGAIN = { title: "Rick is working again", message: "Rick can start work again.\nNothing for you to do." };

export function gaveUpNotice(item: string, tries: number): { key: string; title: string; message: string } {
  const name = item.replace(/[-_]+/g, " ").trim() || "A task";
  return { key: `gave-up:${item || "task"}`, title: "Rick gave up on a task", message: `"${name}" failed its quality check ${tries} times.\nOpen Approvals or Home to decide what to do next.` };
}

/** What the Rick app's inbox holds now, as { row id: body }. */
export type InboxView = Record<string, string>;
export type AppSend = Record<string, unknown>;

/** Rick cannot launch: one row per cause, written once (the same words again change nothing, so nothing buzzes twice). */
export function stopSends(notice: StopNotice, inbox: InboxView): AppSend[] {
  if (inbox[`stopped:${notice.key}`] === notice.message) return [];
  return [{ kind: "stopped", key: notice.key, title: notice.title, message: notice.message }];
}

/** A cause cleared: its row goes; when no stop is left, one "Rick is working again". */
export function clearSends(key: string, inbox: InboxView, alsoIds: string[] = []): AppSend[] {
  const gone = Object.keys(inbox).filter((id) => id === `stopped:${key}` || alsoIds.includes(id));
  if (!gone.length) return [];
  const sends: AppSend[] = gone.map((id) => ({ kind: "resolve", id }));
  const stillStopped = Object.keys(inbox).some((id) => id.startsWith("stopped:") && !gone.includes(id));
  if (!stillStopped) sends.push({ kind: "working", key: "rick", title: WORKING_AGAIN.title, message: WORKING_AGAIN.message });
  return sends;
}

/** This pass's plan said "no launch" for a hard reason: stopped. It said "launch" or "plan tasks" (nothing blocks it), or only a busy reason: working again. Otherwise nothing changes. */
export function launchStopSends(actions: ReadonlyArray<{ kind: string; reason?: string }>, inbox: InboxView): AppSend[] {
  const blocked = actions.find((a) => a.kind === "no_launch");
  if (blocked && isHardStop(String(blocked.reason || ""))) return stopSends(stopNoticeForLaunchBlock(String(blocked.reason)), inbox);
  if (blocked || actions.some((a) => a.kind === "launch_next" || a.kind === "plan_tasks")) return clearSends("launch", inbox, ["alert:guard-no-progress"]);
  return [];
}

export function gaveUpSend(item: string, tries: number): AppSend {
  const n = gaveUpNotice(item, tries);
  return { kind: "gave-up", key: n.key.replace(/^gave-up:/, ""), title: n.title, message: n.message };
}
