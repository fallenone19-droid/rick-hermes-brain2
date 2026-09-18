/**
 * Approved port baseline + local service exposure scanner (Rick-scoped).
 * Does NOT scan the LAN — only local listening sockets.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { bumpSecurityCounter } from "@/lib/rick-cyber/decision-log";

const execFileAsync = promisify(execFile);

export type ApprovedPort = {
  name: string;
  port: number;
  bind: "loopback" | "any";
  required: boolean;
};

/** Rick-approved local listeners. */
export const APPROVED_PORTS: ApprovedPort[] = [
  { name: "rick_web", port: 3847, bind: "loopback", required: false },
  { name: "ollama_local", port: 11434, bind: "loopback", required: false },
];

export type ListeningSocket = {
  protocol: string;
  localAddress: string;
  port: number;
  process?: string;
  pid?: number;
};

export type PortFinding = {
  severity: "info" | "warning" | "critical";
  code:
    | "OK_LOOPBACK"
    | "UNEXPECTED_PUBLIC_BIND"
    | "UNKNOWN_PORT"
    | "APPROVED_MISSING"
    | "PARSE_LIMIT";
  message: string;
  socket?: ListeningSocket;
};

export type ExposureScanReport = {
  scannedAt: string;
  sockets: ListeningSocket[];
  findings: PortFinding[];
  rickRelatedFindings: PortFinding[];
};

function isLoopbackAddr(addr: string): boolean {
  const a = addr.toLowerCase().replace(/[\[\]]/g, "");
  return (
    a === "127.0.0.1" ||
    a === "localhost" ||
    a === "::1" ||
    a === "0:0:0:0:0:0:0:1"
  );
}

function isWildcardBind(addr: string): boolean {
  const a = addr.toLowerCase().replace(/[\[\]]/g, "");
  return a === "0.0.0.0" || a === "*" || a === "::" || a === "::0";
}

/** Parse `ss -tlnp` / `ss -tulnp` style output. */
export function parseSsListen(output: string): ListeningSocket[] {
  const out: ListeningSocket[] = [];
  for (const line of output.split("\n")) {
    if (!/\bLISTEN\b/i.test(line) && !line.includes("LISTEN")) continue;
    // eg: LISTEN 0 511 127.0.0.1:3847 0.0.0.0:* users:(("next-server",pid=1,fd=22))
    const m = line.match(
      /(?:tcp|udp|tcp6|udp6)\s+\S+\s+\S+\s+(\S+):(\d+)\s+/i,
    );
    // ss without protocol first column variants
    const m2 =
      m ??
      line.match(/\s(\d{1,3}(?:\.\d{1,3}){3}|\[?[\da-f:]+\]?|\*|::):(\d+)\s+/i);
    if (!m2) continue;
    const localAddress = m2[1]!.replace(/^\[|\]$/g, "");
    const port = Number(m2[2]);
    if (!Number.isFinite(port)) continue;
    const proc =
      line.match(/users:\(\("([^"]+)"/i)?.[1] ??
      line.match(/"([^"]+)",pid=/i)?.[1];
    const pid = Number(line.match(/pid=(\d+)/i)?.[1] ?? NaN);
    out.push({
      protocol: /udp/i.test(line) ? "udp" : "tcp",
      localAddress,
      port,
      process: proc,
      pid: Number.isFinite(pid) ? pid : undefined,
    });
  }
  return out;
}

function looksRickRelated(sock: ListeningSocket): boolean {
  const p = (sock.process ?? "").toLowerCase();
  if (
    APPROVED_PORTS.some((a) => a.port === sock.port) ||
    /next|node|ollama|rick/i.test(p)
  ) {
    return true;
  }
  return false;
}

export function analyzeSockets(sockets: ListeningSocket[]): PortFinding[] {
  const findings: PortFinding[] = [];
  const seenApproved = new Set<number>();

  for (const sock of sockets) {
    const approved = APPROVED_PORTS.find((a) => a.port === sock.port);
    if (approved) {
      seenApproved.add(sock.port);
      if (isWildcardBind(sock.localAddress)) {
        findings.push({
          severity: "critical",
          code: "UNEXPECTED_PUBLIC_BIND",
          message: `Rick-related port ${sock.port} (${approved.name}) listens on ${sock.localAddress} — expected loopback only`,
          socket: sock,
        });
        bumpSecurityCounter("NETWORK_POLICY_DENIED");
      } else if (isLoopbackAddr(sock.localAddress)) {
        findings.push({
          severity: "info",
          code: "OK_LOOPBACK",
          message: `${approved.name} on ${sock.localAddress}:${sock.port} (loopback OK)`,
          socket: sock,
        });
      } else {
        findings.push({
          severity: "warning",
          code: "UNEXPECTED_PUBLIC_BIND",
          message: `${approved.name} bound to non-loopback ${sock.localAddress}:${sock.port}`,
          socket: sock,
        });
      }
      continue;
    }

    if (looksRickRelated(sock) && isWildcardBind(sock.localAddress)) {
      findings.push({
        severity: "critical",
        code: "UNEXPECTED_PUBLIC_BIND",
        message: `Unexpected Rick-related wildcard bind ${sock.localAddress}:${sock.port} process=${sock.process ?? "?"}`,
        socket: sock,
      });
    } else if (looksRickRelated(sock)) {
      findings.push({
        severity: "warning",
        code: "UNKNOWN_PORT",
        message: `Rick-related process listening on non-baseline port ${sock.localAddress}:${sock.port}`,
        socket: sock,
      });
    }
  }

  return findings;
}

export async function scanLocalListeners(): Promise<ExposureScanReport> {
  const scannedAt = new Date().toISOString();
  let sockets: ListeningSocket[] = [];
  try {
    const { stdout } = await execFileAsync("ss", ["-tlnp"], {
      timeout: 5000,
      maxBuffer: 2_000_000,
    });
    sockets = parseSsListen(stdout);
  } catch {
    try {
      const { stdout } = await execFileAsync("sh", ["-c", "ss -tlnp 2>/dev/null || netstat -tln 2>/dev/null"], {
        timeout: 5000,
      });
      sockets = parseSsListen(stdout);
    } catch {
      return {
        scannedAt,
        sockets: [],
        findings: [
          {
            severity: "warning",
            code: "PARSE_LIMIT",
            message: "Could not enumerate listeners (ss/netstat unavailable)",
          },
        ],
        rickRelatedFindings: [],
      };
    }
  }

  const findings = analyzeSockets(sockets);
  const rickRelatedFindings = findings.filter(
    (f) =>
      f.code === "UNEXPECTED_PUBLIC_BIND" ||
      f.code === "UNKNOWN_PORT" ||
      f.code === "OK_LOOPBACK" ||
      (f.socket && looksRickRelated(f.socket)),
  );

  return { scannedAt, sockets, findings, rickRelatedFindings };
}

export function formatExposureReport(report: ExposureScanReport): string {
  const lines = [
    "=== Rick local service exposure scan ===",
    `scannedAt=${report.scannedAt}`,
    `sockets=${report.sockets.length}`,
    "",
    "Approved baseline:",
    ...APPROVED_PORTS.map(
      (p) => `  - ${p.name}: ${p.bind} :${p.port}`,
    ),
    "",
    "Findings:",
  ];
  if (!report.findings.length) lines.push("  (none)");
  for (const f of report.findings) {
    lines.push(`  [${f.severity}] ${f.code}: ${f.message}`);
  }
  lines.push("");
  lines.push("NOTE: LAN scanning is intentionally unsupported.");
  return lines.join("\n");
}
