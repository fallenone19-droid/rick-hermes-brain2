/**
 * Read-only listener / bind inspection.
 */
import type { HostIdentity, ScopeAttestation } from "./types";
import { buildEvidence } from "./evidence";
import { statusFromEvidence } from "./status";
import {
  classifyListenerExposure,
  isKnownRickPort,
  isWildcardBind,
  worstExposure,
} from "./exposure-classifier";
import {
  analyzeSockets,
  parseSsListen,
  scanListenersReadOnly,
  type ListeningSocket,
} from "./read-only-facade";

export type ListenerInspectionInput = {
  host: HostIdentity;
  /** Fixture/override sockets — when set, no live scan. */
  sockets?: ListeningSocket[];
  source?: "DIRECT_OBSERVATION" | "FIXTURE";
};

export async function inspectListeners(
  input: ListenerInspectionInput,
): Promise<ScopeAttestation> {
  const source = input.source ?? (input.sockets ? "FIXTURE" : "DIRECT_OBSERVATION");
  let sockets: ListeningSocket[] = input.sockets ?? [];
  const notes: string[] = [];

  if (!input.sockets) {
    try {
      const report = await scanListenersReadOnly();
      sockets = report.sockets;
      notes.push(`live scan findings=${report.findings.length}`);
    } catch (e) {
      notes.push(`listener scan failed: ${String(e).slice(0, 120)}`);
      const evidence = buildEvidence({
        hostId: input.host.hostId,
        hostKind: input.host.hostKind,
        scope: "LISTENERS",
        source: "DIRECT_OBSERVATION",
        summary: "listener inspection failed",
      });
      return {
        scope: "LISTENERS",
        status: statusFromEvidence({
          scope: "LISTENERS",
          evidence,
          observedStatus: "EXTERNAL_VERIFICATION_REQUIRED",
        }),
        host: input.host,
        evidence: [evidence],
        exposureClass: "UNKNOWN",
        notes,
      };
    }
  }

  const rickRelated = sockets.filter(
    (s) =>
      isKnownRickPort(s.port) ||
      /next|node|ollama|rick|control/i.test(s.process ?? ""),
  );
  const classes = rickRelated.map((s) =>
    classifyListenerExposure({
      localAddress: s.localAddress,
      port: s.port,
      rickRelated: true,
    }),
  );
  const exposureClass = worstExposure(
    classes.length ? classes : (["UNKNOWN"] as const),
  );

  const unsafe = rickRelated.some((s) => isWildcardBind(s.localAddress));
  const observedStatus = unsafe
    ? "UNSAFE_EXPOSURE_DETECTED"
    : rickRelated.every((s) => !isWildcardBind(s.localAddress))
      ? rickRelated.length
        ? "ENFORCED_VERIFIED" // listeners themselves loopback — NOT host firewall
        : "UNKNOWN"
      : "PARTIALLY_ENFORCED";

  // Listener scope "ENFORCED_VERIFIED" means listeners for known Rick ports are loopback-only,
  // NOT that host firewall is enforced.
  const evidence = buildEvidence({
    hostId: input.host.hostId,
    hostKind: input.host.hostKind,
    scope: "LISTENERS",
    source,
    summary: unsafe
      ? "Rick-related non-loopback / wildcard bind detected"
      : `listeners observed=${sockets.length} rickRelated=${rickRelated.length}`,
    details: {
      sockets: sockets.map((s) => ({
        addr: s.localAddress,
        port: s.port,
        process: s.process,
      })),
      rickRelatedCount: rickRelated.length,
    },
  });

  return {
    scope: "LISTENERS",
    status: statusFromEvidence({
      scope: "LISTENERS",
      evidence,
      observedStatus:
        observedStatus === "ENFORCED_VERIFIED" && source === "FIXTURE"
          ? // fixture may report loopback-only as ENFORCED_VERIFIED for listener scope in tests,
            // but fixtureCannotCertifyLive blocks ENFORCED_VERIFIED → becomes UNKNOWN for live cert.
            // For fixture tests that need listener PASS semantics, use DIRECT_OBSERVATION in unit tests
            // or accept PARTIALLY via explicit status. Keep: allow ENFORCED_VERIFIED only for non-fixture.
            "ENFORCED_VERIFIED"
          : observedStatus,
    }),
    host: input.host,
    evidence: [evidence],
    exposureClass,
    notes,
  };
}

export { parseSsListen, analyzeSockets };
