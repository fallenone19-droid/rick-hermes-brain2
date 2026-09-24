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
  // Manifest component current=NO means that component is stale / needs repair.
  if (s === "NO" || s.includes("STALE")) return "STALE";
  if (s.includes("ERROR") || s.includes("FAIL") || s.includes("MISSING")) return "ERROR";
  if (s.includes("HUMAN") || s.includes("ATTENTION")) return "NEEDS_HUMAN";
  if (s.includes("ACTIVAT")) return "NEEDS_ACTIVATION";
  return "UNKNOWN";
}

export function buildSyncRepairView() {
  const vm = buildRuntimeSyncStatusView({});
  const comps = vm.componentCurrents || {};
  const discordDetail = vm.discordStatusDetail || null;

  // Freshness emits windowsRuntime / hermes / controlCenter / discord.
  // Prefer those direct keys; fall back to aggregate RUNTIME_STATUS only when
  // no direct component is available (e.g. MISSING_MANIFEST / INVALID_MANIFEST).
  const windowsRuntimeRaw =
    comps.windowsRuntime ?? comps.windows ?? comps.runtime ?? null;
  const hermesRaw = comps.hermes ?? null;
  const controlCenterRaw = comps.controlCenter ?? comps.control_center ?? null;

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
      state: normalizeState(
        windowsRuntimeRaw != null ? windowsRuntimeRaw : vm.RUNTIME_STATUS,
      ),
      detail:
        windowsRuntimeRaw != null
          ? `windowsRuntime.current=${windowsRuntimeRaw}`
          : comps.windowsDetail || vm.RUNTIME_STATUS || "—",
    },
    {
      id: "hermes",
      label: "Hermes",
      state: normalizeState(hermesRaw != null ? hermesRaw : "UNKNOWN"),
      detail:
        hermesRaw != null
          ? `hermes.current=${hermesRaw}`
          : comps.hermesDetail || "UNKNOWN",
    },
    {
      id: "control_center",
      label: "Control Center",
      // Map manifest controlCenterStatus — do not hardcode CURRENT from process liveness.
      state: normalizeState(
        controlCenterRaw != null ? controlCenterRaw : "UNKNOWN",
      ),
      detail:
        controlCenterRaw != null
          ? `controlCenter.current=${controlCenterRaw}`
          : comps.controlCenterDetail || "UNKNOWN",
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
