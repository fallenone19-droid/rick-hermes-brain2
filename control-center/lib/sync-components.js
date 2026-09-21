/**
 * Stage C Sync & Repair component status UX — read-only semantics preserved.
 */
import { buildRuntimeSyncStatusView } from "./runtime-sync-status.js";
import {
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
} from "./nav.js";

export { SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES, EXTERNAL_RECOVERY_BOOTSTRAPPER };

/**
 * Normalize a component into CURRENT|STALE|UNKNOWN|ERROR|NEEDS_ACTIVATION|NEEDS_HUMAN
 */
function normalizeState(raw, { discord = false, discordDetail = null } = {}) {
  const s = String(raw || "UNKNOWN").toUpperCase();
  if (discord) {
    if (
      discordDetail?.activationState === "NEEDS_ACTIVATION" ||
      (discordDetail && discordDetail.current !== "YES")
    ) {
      if (s.includes("STALE")) return "STALE";
      return "NEEDS_ACTIVATION";
    }
    if (discordDetail?.current === "YES") return "CURRENT";
  }
  if (s === "CURRENT" || s === "YES" || s === "OK") return "CURRENT";
  if (s.includes("STALE")) return "STALE";
  if (s.includes("ERROR") || s.includes("FAIL") || s.includes("MISSING")) return "ERROR";
  if (s.includes("HUMAN") || s.includes("ATTENTION")) return "NEEDS_HUMAN";
  if (s.includes("ACTIVAT")) return "NEEDS_ACTIVATION";
  return "UNKNOWN";
}

export function buildSyncRepairView() {
  const vm = buildRuntimeSyncStatusView({});
  const comps = vm.componentCurrents || {};
  const discordDetail = vm.discordStatusDetail || null;

  const components = [
    {
      id: "canonical_repo",
      label: "Canonical Repo",
      state: normalizeState(comps.canonical || comps.repo || vm.RUNTIME_STATUS),
      detail: comps.canonicalDetail || vm.RUNTIME_STATUS || "UNKNOWN",
    },
    {
      id: "windows_runtime",
      label: "Windows Runtime",
      state: normalizeState(comps.windows || comps.runtime || vm.RUNTIME_STATUS),
      detail: comps.windowsDetail || "—",
    },
    {
      id: "hermes",
      label: "Hermes",
      state: normalizeState(comps.hermes || "UNKNOWN"),
      detail: comps.hermesDetail || "—",
    },
    {
      id: "control_center",
      label: "Control Center",
      state: "CURRENT",
      detail: "This process is serving Control Center",
    },
    {
      id: "discord_rick",
      label: "Discord Rick",
      state: normalizeState(comps.discord || discordDetail?.current, {
        discord: true,
        discordDetail,
      }),
      detail:
        discordDetail?.current === "YES"
          ? "ACTIVE_VERIFIED_CURRENT"
          : "DISCORD NEEDS ACTIVATION — sync alone cannot set CURRENT=YES",
    },
  ];

  return {
    components,
    checkAgain: true,
    mutationAllowed: false,
    syncAloneCanSetDiscordCurrentYes: SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
    recovery: {
      path: EXTERNAL_RECOVERY_BOOTSTRAPPER,
      whatToRun: EXTERNAL_RECOVERY_BOOTSTRAPPER,
      whatItRepairs:
        "Canonical Windows sync / runtime bootstrap (external). Does not paste secrets.",
      lastKnownStatus: vm.RUNTIME_STATUS || "UNKNOWN",
    },
    raw: vm,
  };
}
