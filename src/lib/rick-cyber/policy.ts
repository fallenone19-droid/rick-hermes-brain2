/**
 * Canonical network destination policy evaluator.
 */
import {
  DENIED_SCHEMES,
  UNTRUSTED_ALLOWED_SCHEMES,
  hostnameLooksLocal,
  isIpv4,
  isIpv6Literal,
  isPrivateOrLocalIpv4,
  isPrivateOrLocalIpv6,
} from "@/lib/rick-cyber/ip";
import { assertResolvedIpsPublic, type ResolveFn } from "@/lib/rick-cyber/dns";
import {
  getProvider,
  isProviderHostAllowed,
  mayAttachProviderCredential,
} from "@/lib/rick-cyber/providers";
import type {
  EvaluateDestinationOpts,
  EvaluateDestinationResult,
  NetworkClassification,
} from "@/lib/rick-cyber/types";
import { appendNetworkDecision } from "@/lib/rick-cyber/decision-log";
import { redactUrl } from "@/lib/rick-cyber/redact";

export const NETWORK_POLICY_DENIED_MESSAGE =
  "NETWORK_POLICY_DENIED\nThe requested destination is blocked by Rick's network security policy.\nNo connection was made.";

function deny(
  classification: NetworkClassification,
  reason: string,
): EvaluateDestinationResult {
  return {
    ok: false,
    decision: "DENY",
    classification,
    reason,
    userMessage: NETWORK_POLICY_DENIED_MESSAGE,
  };
}

/**
 * Evaluate whether a destination may be contacted under the given policy class.
 * Fail closed for unknown privileged destinations.
 */
export async function evaluateDestination(
  opts: EvaluateDestinationOpts,
): Promise<EvaluateDestinationResult> {
  const trimmed = (opts.url ?? "").trim();
  if (!trimmed) {
    return deny("DENIED", "Empty URL");
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return deny("DENIED", "URL could not be parsed");
  }

  if (DENIED_SCHEMES.has(url.protocol)) {
    return deny("DENIED", `Scheme denied: ${url.protocol}`);
  }

  const host = url.hostname.toLowerCase();
  if (!host) return deny("DENIED", "Missing hostname");

  // --- TRUSTED_INTERNAL (Ollama local, local Rick) ---
  if (opts.policyClass === "TRUSTED_INTERNAL") {
    const allowedLocal =
      host === "127.0.0.1" ||
      host === "localhost" ||
      host === "::1";
    const allowedCloud =
      host === "ollama.com" && url.protocol === "https:";
    if (!allowedLocal && !allowedCloud) {
      // Also allow explicit provider ollama_cloud
      if (!(host === "ollama.com" && url.protocol === "https:")) {
        return deny(
          "DENIED",
          `TRUSTED_INTERNAL destination not allowed: ${host}`,
        );
      }
    }
    if (allowedLocal && url.protocol !== "http:" && url.protocol !== "https:") {
      return deny("DENIED", `Bad scheme for local service: ${url.protocol}`);
    }
    const result: EvaluateDestinationResult = {
      ok: true,
      decision: "ALLOW",
      classification: "TRUSTED_INTERNAL",
      reason: `Trusted internal destination: ${host}`,
      url,
    };
    await record(opts, result);
    return result;
  }

  // --- APPROVED_PROVIDER ---
  if (opts.policyClass === "APPROVED_PROVIDER") {
    const providerId = opts.providerId;
    if (!providerId || !getProvider(providerId)) {
      return deny("DENIED", "Unknown provider — fail closed");
    }
    const scope = mayAttachProviderCredential(providerId, url.toString());
    if (!scope.ok) {
      const result = deny("DENIED", scope.reason);
      await record(opts, result);
      return result;
    }
    if (!isProviderHostAllowed(providerId, host)) {
      const result = deny(
        "DENIED",
        `Provider host not allowlisted: ${host}`,
      );
      await record(opts, result);
      return result;
    }
    // DNS check for non-loopback providers
    if (!opts.skipDns && host !== "127.0.0.1" && host !== "localhost") {
      const dns = await assertResolvedIpsPublic(host, opts.resolveIps);
      if (!dns.ok) {
        const result = deny("DENIED", dns.reason);
        result.resolvedIps = dns.ips;
        await record(opts, result);
        return result;
      }
      const result: EvaluateDestinationResult = {
        ok: true,
        decision: "ALLOW",
        classification: "APPROVED_PROVIDER",
        reason: `Approved provider ${providerId} → ${host}`,
        url,
        resolvedIps: dns.ips,
      };
      await record(opts, result);
      return result;
    }
    const result: EvaluateDestinationResult = {
      ok: true,
      decision: "ALLOW",
      classification: "APPROVED_PROVIDER",
      reason: `Approved provider ${providerId} → ${host}`,
      url,
    };
    await record(opts, result);
    return result;
  }

  // --- UNTRUSTED_WEB_FETCH (PAGE_FETCH research) ---
  if (!UNTRUSTED_ALLOWED_SCHEMES.has(url.protocol)) {
    return deny("DENIED", `Unsupported scheme for web fetch: ${url.protocol}`);
  }

  if (hostnameLooksLocal(host)) {
    const result = deny("DENIED", `Blocked hostname: ${host}`);
    await record(opts, result);
    return result;
  }

  if (isIpv4(host) && isPrivateOrLocalIpv4(host)) {
    const result = deny("DENIED", `Blocked private/local IPv4: ${host}`);
    await record(opts, result);
    return result;
  }

  if (isIpv6Literal(host) && isPrivateOrLocalIpv6(host)) {
    const result = deny("DENIED", `Blocked private/local IPv6: ${host}`);
    await record(opts, result);
    return result;
  }

  if (url.username || url.password) {
    return deny("DENIED", "URLs with embedded credentials are not allowed");
  }

  if (!opts.skipDns) {
    const resolve: ResolveFn | undefined = opts.resolveIps;
    const dns = await assertResolvedIpsPublic(host, resolve);
    if (!dns.ok) {
      const result = deny("DENIED", dns.reason);
      result.resolvedIps = dns.ips;
      await record(opts, result);
      return result;
    }
    const result: EvaluateDestinationResult = {
      ok: true,
      decision: "ALLOW",
      classification: "UNTRUSTED_WEB",
      reason: `Untrusted web fetch allowed: ${host}`,
      url,
      resolvedIps: dns.ips,
    };
    await record(opts, result);
    return result;
  }

  const result: EvaluateDestinationResult = {
    ok: true,
    decision: "ALLOW",
    classification: "UNTRUSTED_WEB",
    reason: `Untrusted web fetch allowed (sync): ${host}`,
    url,
  };
  await record(opts, result);
  return result;
}

async function record(
  opts: EvaluateDestinationOpts,
  result: EvaluateDestinationResult,
): Promise<void> {
  try {
    let host = "";
    let port: number | undefined;
    let scheme: string | undefined;
    try {
      const u = new URL(opts.url);
      host = u.hostname;
      port = u.port ? Number(u.port) : undefined;
      scheme = u.protocol.replace(":", "");
    } catch {
      host = redactUrl(opts.url).slice(0, 80);
    }
    await appendNetworkDecision({
      operation: opts.operation ?? "GENERIC",
      destinationHost: host,
      destinationPort: port,
      scheme,
      classification: result.classification,
      decision: result.decision,
      reason: result.reason.slice(0, 400),
      detail: redactUrl(opts.url).slice(0, 200),
    });
  } catch {
    /* non-fatal */
  }
}

/** Sync-only check (no DNS) — used by legacy url-safety wrappers. */
export function evaluateDestinationSync(
  urlRaw: string,
  policyClass: "UNTRUSTED_WEB_FETCH" | "TRUSTED_INTERNAL" = "UNTRUSTED_WEB_FETCH",
): EvaluateDestinationResult {
  // Intentionally sync path without DNS — for pre-parse only
  const trimmed = (urlRaw ?? "").trim();
  if (!trimmed) return deny("DENIED", "Empty URL");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return deny("DENIED", "URL could not be parsed");
  }
  if (DENIED_SCHEMES.has(url.protocol)) {
    return deny("DENIED", `Scheme denied: ${url.protocol}`);
  }
  if (policyClass === "TRUSTED_INTERNAL") {
    const host = url.hostname.toLowerCase();
    if (
      host === "127.0.0.1" ||
      host === "localhost" ||
      host === "ollama.com"
    ) {
      return {
        ok: true,
        decision: "ALLOW",
        classification: "TRUSTED_INTERNAL",
        reason: "sync trusted",
        url,
      };
    }
    return deny("DENIED", "Not trusted internal");
  }
  if (!UNTRUSTED_ALLOWED_SCHEMES.has(url.protocol)) {
    return deny("DENIED", `Unsupported scheme: ${url.protocol}`);
  }
  const host = url.hostname.toLowerCase();
  if (hostnameLooksLocal(host)) {
    return deny("DENIED", `Blocked hostname: ${host}`);
  }
  if (isIpv4(host) && isPrivateOrLocalIpv4(host)) {
    return deny("DENIED", `Blocked private/local IPv4: ${host}`);
  }
  if (isIpv6Literal(host) && isPrivateOrLocalIpv6(host)) {
    return deny("DENIED", `Blocked private/local IPv6: ${host}`);
  }
  if (url.username || url.password) {
    return deny("DENIED", "URLs with embedded credentials are not allowed");
  }
  return {
    ok: true,
    decision: "ALLOW",
    classification: "UNTRUSTED_WEB",
    reason: "sync allow (DNS deferred)",
    url,
  };
}
