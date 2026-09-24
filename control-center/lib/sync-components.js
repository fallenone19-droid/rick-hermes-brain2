/**
 * Stage C Sync & Repair component status UX — read-only semantics preserved.
 * Stage 1 "Last probed" ages attach from genuine diagnostic audit evidence.
 */
import { buildRuntimeSyncStatusView } from "./runtime-sync-status.js";
import {
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
} from "./nav.js";
import {
  latestDiagnosticObservation,
  latestObservationForSyncComponent,
  SYNC_SECTION_PROBE_TOOLS,
} from "./local-diagnostics/audit-log.js";
import {
  attachLastProbedMeta,
  lastProbedLabel,
} from "./observation-age.js";
import { escapeHtml } from "./html.js";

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

/**
 * Reusable probe-age note for a status-card component.
 * Title attribute carries exact ISO when available (no redesign required).
 *
 * @param {{ lastProbedAt?: string|null, lastProbedLabel?: string|null }} component
 */
export function statusCardProbeMetaHtml(component) {
  const label =
    component && component.lastProbedLabel
      ? String(component.lastProbedLabel)
      : lastProbedLabel(null);
  const at =
    component && component.lastProbedAt
      ? String(component.lastProbedAt)
      : "";
  const title = at ? ` title="${escapeHtml(at)}"` : "";
  const dataAt = at ? escapeHtml(at) : "";
  return `<p class="note probe-age"${title} data-last-probed-at="${dataAt}">${escapeHtml(label)}</p>`;
}

/**
 * @param {{
 *   auditFile?: string,
 *   now?: number,
 * }} [opts] — opts forwarded to audit lookup (tests may inject auditFile / frozen now)
 */
export function buildSyncRepairView(opts = {}) {
  const vm = buildRuntimeSyncStatusView({});
  const comps = vm.componentCurrents || {};
  const discordDetail = vm.discordStatusDetail || null;
  const now = opts.now;
  const auditOpts = {
    auditFile: opts.auditFile,
    now,
  };

  // Freshness emits windowsRuntime / hermes / controlCenter / discord.
  // Prefer those direct keys; fall back to aggregate RUNTIME_STATUS only when
  // no direct component is available (e.g. MISSING_MANIFEST / INVALID_MANIFEST).
  const windowsRuntimeRaw =
    comps.windowsRuntime ?? comps.windows ?? comps.runtime ?? null;
  const hermesRaw = comps.hermes ?? null;
  const controlCenterRaw = comps.controlCenter ?? comps.control_center ?? null;

  const rawComponents = [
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

  const components = rawComponents.map((c) => {
    let observation = null;
    try {
      observation = latestObservationForSyncComponent(c.id, auditOpts);
    } catch {
      observation = null;
    }
    return attachLastProbedMeta(c, observation, { now });
  });

  let sectionObs = null;
  try {
    sectionObs = latestDiagnosticObservation({
      ...auditOpts,
      toolNames: [...SYNC_SECTION_PROBE_TOOLS],
    });
  } catch {
    sectionObs = null;
  }
  const sectionMeta = attachLastProbedMeta(
    { id: "system_sync_section" },
    sectionObs,
    { now },
  );

  return {
    components,
    lastProbedAt: sectionMeta.lastProbedAt,
    lastProbedLabel: sectionMeta.lastProbedLabel,
    lastProbeRequestId: sectionMeta.lastProbeRequestId,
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
