/**
 * Central IP / hostname private-network detection (SSRF defense).
 * Shared by PAGE_FETCH and Cyber Stage 1 policy.
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google",
  "metadata",
]);

export function isIpv4(host: string): boolean {
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
}

function parseIpv4(host: string): number[] | null {
  if (!isIpv4(host)) return null;
  const parts = host.split(".").map((p) => Number(p));
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts;
}

/** True if IPv4 is loopback, private, link-local, CGNAT, or unspecified. */
export function isPrivateOrLocalIpv4(host: string): boolean {
  const parts = parseIpv4(host);
  if (!parts) return false;
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

export function isIpv6Literal(host: string): boolean {
  return host.includes(":");
}

export function isPrivateOrLocalIpv6(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "::1" || h === "::" || h === "0:0:0:0:0:0:0:1") return true;
  if (h.startsWith("fc") || h.startsWith("fd")) return true;
  if (h.startsWith("fe80")) return true;
  const mapped = h.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped?.[1] && isPrivateOrLocalIpv4(mapped[1])) return true;
  return false;
}

export function isPrivateOrLocalIp(ip: string): boolean {
  const h = ip.replace(/^\[|\]$/g, "").toLowerCase();
  if (isIpv4(h)) return isPrivateOrLocalIpv4(h);
  if (isIpv6Literal(h)) return isPrivateOrLocalIpv6(h);
  return false;
}

export function hostnameLooksLocal(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (BLOCKED_HOSTNAMES.has(h)) return true;
  if (
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  if (h === "metadata" || h.endsWith(".metadata")) return true;
  return false;
}

export const DENIED_SCHEMES = new Set([
  "file:",
  "ftp:",
  "gopher:",
  "data:",
  "javascript:",
  "ws:",
  "wss:",
]);

export const UNTRUSTED_ALLOWED_SCHEMES = new Set(["http:", "https:"]);
