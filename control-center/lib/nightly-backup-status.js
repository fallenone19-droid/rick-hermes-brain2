/**
 * Read nightly backup LAST_STATUS.json for Health.
 * Whitelist fields only — never returns secret values.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

export function nightlyBackupStatusPath(env = process.env) {
  if (env.RICK_NIGHTLY_BACKUP_STATUS) {
    return path.resolve(env.RICK_NIGHTLY_BACKUP_STATUS);
  }
  const hermes =
    env.HERMES_HOME ||
    (env.LOCALAPPDATA
      ? path.join(env.LOCALAPPDATA, "hermes")
      : "/mnt/c/Users/falle/AppData/Local/hermes");
  return path.join(hermes, "rick-nightly-backup", "LAST_STATUS.json");
}

/**
 * @returns {{
 *   present: boolean,
 *   ok: boolean|null,
 *   finishedAt: string,
 *   stamp: string,
 *   secondaryCopied: boolean|null,
 *   restoreOk: boolean|null,
 *   retentionDays: number|null,
 *   envKeyCount: number,
 *   label: string,
 *   path: string,
 * }}
 */
export function readNightlyBackupStatus(filePath, env = process.env) {
  const statusPath = filePath || nightlyBackupStatusPath(env);
  const empty = {
    present: false,
    ok: null,
    finishedAt: "",
    stamp: "",
    secondaryCopied: null,
    restoreOk: null,
    retentionDays: null,
    envKeyCount: 0,
    label: "NO_BACKUP_YET",
    path: statusPath,
  };
  try {
    if (!existsSync(statusPath)) {
      return { ...empty, label: withSchedule(empty.label, statusPath) };
    }
    const raw = readFileSync(statusPath, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    const ok = Boolean(parsed && parsed.ok);
    const finishedAt = String((parsed && parsed.finishedAt) || "");
    const stamp = String((parsed && parsed.stamp) || "");
    const restoreOk = Boolean(parsed && parsed.restoreDrill && parsed.restoreDrill.ok);
    const secondaryCopied = Boolean(parsed && parsed.secondaryCopied);
    const retentionDays =
      typeof parsed?.retentionDays === "number" ? parsed.retentionDays : 14;
    const envKeyCount = Array.isArray(parsed?.envKeyNames)
      ? parsed.envKeyNames.length
      : 0;
    const age = finishedAt ? ` · ${finishedAt}` : "";
    const label = ok
      ? `PASS${age} · restore ${restoreOk ? "OK" : "FAIL"} · secondary ${secondaryCopied ? "YES" : "NO"}`
      : finishedAt
        ? `FAIL${age}`
        : "NO_BACKUP_YET";
    return {
      present: true,
      ok,
      finishedAt,
      stamp,
      secondaryCopied,
      restoreOk,
      retentionDays,
      envKeyCount,
      label: withSchedule(label, statusPath),
      path: statusPath,
    };
  } catch {
    return { ...empty, label: withSchedule("STATUS_UNREADABLE", statusPath) };
  }
}

function withSchedule(label, statusPath) {
  try {
    const schedulePath = path.join(path.dirname(statusPath), "SCHEDULE.json");
    if (!existsSync(schedulePath)) {
      return label.includes("NO_BACKUP") ? `${label} · schedule NOT_INSTALLED` : label;
    }
    const parsed = JSON.parse(readFileSync(schedulePath, "utf8").replace(/^\uFEFF/, ""));
    const schedule = String(parsed.schedule || "DAILY 02:30");
    return `${label} · schedule ${schedule}`;
  } catch {
    return label;
  }
}
