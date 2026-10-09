/**
 * Running process commit versus the commit now on disk.
 * Full SHA match only. Empty values do not count as a match.
 */
export function buildHealthIdentity(boot, synced) {
  const runningCommit = normalize(boot && boot.commit);
  const syncedCommit = normalize(synced && synced.commit);
  return {
    runningCommit,
    syncedCommit,
    runningShort: short(runningCommit),
    syncedShort: short(syncedCommit),
    codeMatchesSynced: Boolean(
      runningCommit && syncedCommit && runningCommit === syncedCommit,
    ),
  };
}

function normalize(value) {
  const s = String(value || "").trim().toLowerCase();
  return /^[0-9a-f]{40}$/.test(s) ? s : null;
}

function short(value) {
  return value ? value.slice(0, 12) : null;
}
