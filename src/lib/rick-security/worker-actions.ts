/** Workers cannot merge, publish, spend, or send. Those stay behind Michael's Approve. */

const BLOCKED = new Set(["merge", "publish", "spend", "send"]);

export function workerMay(action: string): boolean {
  return !BLOCKED.has(String(action || "").trim().toLowerCase());
}
