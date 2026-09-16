/**
 * Exposure classifier — localhost vs LAN vs public vs unknown.
 */
import type { ExposureClass } from "./types";
import { KNOWN_RICK_PORTS } from "./types";

export function isLoopbackAddress(addr: string): boolean {
  const a = addr.toLowerCase().replace(/[\[\]]/g, "");
  return (
    a === "127.0.0.1" ||
    a === "localhost" ||
    a === "::1" ||
    a === "0:0:0:0:0:0:0:1"
  );
}

/** 0.0.0.0 and :: are non-loopback exposure. */
export function isNonLoopbackBind(addr: string): boolean {
  const a = addr.toLowerCase().replace(/[\[\]]/g, "");
  return (
    a === "0.0.0.0" ||
    a === "*" ||
    a === "::" ||
    a === "::0" ||
    (!isLoopbackAddress(a) && a.length > 0)
  );
}

export function isWildcardBind(addr: string): boolean {
  const a = addr.toLowerCase().replace(/[\[\]]/g, "");
  return a === "0.0.0.0" || a === "*" || a === "::" || a === "::0";
}

export function classifyBindAddress(addr: string): ExposureClass {
  if (!addr) return "UNKNOWN";
  if (isLoopbackAddress(addr)) return "LOCALHOST";
  if (isWildcardBind(addr)) return "PUBLIC";
  // Private LAN ranges
  if (
    /^10\./.test(addr) ||
    /^192\.168\./.test(addr) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(addr) ||
    /^fc/i.test(addr) ||
    /^fd/i.test(addr) ||
    /^fe80:/i.test(addr)
  ) {
    return "LAN_NON_LOOPBACK";
  }
  if (isNonLoopbackBind(addr)) return "PUBLIC";
  return "UNKNOWN";
}

export function isKnownRickPort(port: number): boolean {
  return (KNOWN_RICK_PORTS as readonly number[]).includes(port);
}

export function classifyListenerExposure(opts: {
  localAddress: string;
  port: number;
  rickRelated?: boolean;
}): ExposureClass {
  const base = classifyBindAddress(opts.localAddress);
  return base;
}

export function worstExposure(
  classes: ExposureClass[],
): ExposureClass {
  const rank: Record<ExposureClass, number> = {
    UNKNOWN: 0,
    LOCALHOST: 1,
    LAN_NON_LOOPBACK: 2,
    PUBLIC: 3,
  };
  let worst: ExposureClass = "UNKNOWN";
  for (const c of classes) {
    if (rank[c] > rank[worst]) worst = c;
  }
  return worst;
}
