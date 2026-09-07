/**
 * Approved provider destinations + credential domain binding.
 */
export type ProviderDefinition = {
  id: string;
  displayName: string;
  /** Exact hostnames allowed for credentialed requests */
  allowedHosts: string[];
  /** Env var holding the secret (never attached outside allowedHosts) */
  credentialEnvVar?: string;
  schemes: ("https:" | "http:")[];
  /** Require HTTPS for credentialed calls */
  requireHttps: boolean;
};

export const PROVIDER_REGISTRY: Record<string, ProviderDefinition> = {
  brave: {
    id: "brave",
    displayName: "Brave Search",
    allowedHosts: ["api.search.brave.com"],
    credentialEnvVar: "BRAVE_SEARCH_API_KEY",
    schemes: ["https:"],
    requireHttps: true,
  },
  ollama_cloud: {
    id: "ollama_cloud",
    displayName: "Ollama Cloud",
    allowedHosts: ["ollama.com"],
    credentialEnvVar: "OLLAMA_API_KEY",
    schemes: ["https:"],
    requireHttps: true,
  },
  ollama_local: {
    id: "ollama_local",
    displayName: "Ollama Local",
    allowedHosts: ["127.0.0.1", "localhost"],
    schemes: ["http:"],
    requireHttps: false,
  },
};

export function getProvider(id: string): ProviderDefinition | undefined {
  return PROVIDER_REGISTRY[id];
}

export function isProviderHostAllowed(
  providerId: string,
  hostname: string,
): boolean {
  const p = PROVIDER_REGISTRY[providerId];
  if (!p) return false;
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return p.allowedHosts.some((allowed) => h === allowed.toLowerCase());
}

/**
 * Returns true only if credentials may be attached for this provider + URL.
 * Fail closed if provider unknown or host mismatch.
 */
export function mayAttachProviderCredential(
  providerId: string,
  requestUrl: string,
): { ok: true } | { ok: false; reason: string } {
  const p = PROVIDER_REGISTRY[providerId];
  if (!p) {
    return { ok: false, reason: `Unknown provider: ${providerId}` };
  }
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return { ok: false, reason: "Invalid provider request URL" };
  }
  if (p.requireHttps && url.protocol !== "https:") {
    return {
      ok: false,
      reason: `Provider ${providerId} requires HTTPS; got ${url.protocol}`,
    };
  }
  if (!p.schemes.includes(url.protocol as "https:" | "http:")) {
    return {
      ok: false,
      reason: `Scheme ${url.protocol} not allowed for provider ${providerId}`,
    };
  }
  if (!isProviderHostAllowed(providerId, url.hostname)) {
    return {
      ok: false,
      reason: `SECRET_SCOPE_VIOLATION: host ${url.hostname} not in allowlist for ${providerId}`,
    };
  }
  return { ok: true };
}
