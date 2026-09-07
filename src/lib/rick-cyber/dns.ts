/**
 * DNS resolution + private-IP check (DNS rebinding defense).
 */
import dns from "node:dns/promises";
import { isPrivateOrLocalIp } from "@/lib/rick-cyber/ip";

export type ResolveFn = (hostname: string) => Promise<string[]>;

/** Default: resolve A + AAAA; empty on failure treated as deny by caller. */
export async function resolveHostnameIps(hostname: string): Promise<string[]> {
  const ips = new Set<string>();
  try {
    const v4 = await dns.resolve4(hostname);
    for (const ip of v4) ips.add(ip);
  } catch {
    /* no A */
  }
  try {
    const v6 = await dns.resolve6(hostname);
    for (const ip of v6) ips.add(ip);
  } catch {
    /* no AAAA */
  }
  // Fallback lookup (CNAME / system resolver)
  if (ips.size === 0) {
    try {
      const looked = await dns.lookup(hostname, { all: true });
      for (const e of looked) ips.add(e.address);
    } catch {
      /* unresolved */
    }
  }
  return [...ips];
}

export async function assertResolvedIpsPublic(
  hostname: string,
  resolveIps: ResolveFn = resolveHostnameIps,
): Promise<{ ok: true; ips: string[] } | { ok: false; reason: string; ips: string[] }> {
  // Literal IP hostnames — check directly
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(":")) {
    const ip = hostname.replace(/^\[|\]$/g, "");
    if (isPrivateOrLocalIp(ip)) {
      return {
        ok: false,
        reason: `Resolved/literal private IP blocked: ${ip}`,
        ips: [ip],
      };
    }
    return { ok: true, ips: [ip] };
  }

  const ips = await resolveIps(hostname);
  if (!ips.length) {
    return {
      ok: false,
      reason: `DNS resolution failed for ${hostname}`,
      ips: [],
    };
  }
  for (const ip of ips) {
    if (isPrivateOrLocalIp(ip)) {
      return {
        ok: false,
        reason: `DNS rebinding / private target blocked: ${hostname} → ${ip}`,
        ips,
      };
    }
  }
  return { ok: true, ips };
}
