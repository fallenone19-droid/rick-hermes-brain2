/**
 * Ollama base URL allowlist — prevents open proxy / SSRF via client baseUrl.
 * Constants duplicated (not imported from ollama.ts) to avoid circular deps.
 */
import { evaluateDestination } from "@/lib/rick-cyber/policy";
import { redactUrl } from "@/lib/rick-cyber/redact";

const OLLAMA_TIMEOUT_MS = 30_000;
const CLOUD_BASE = "https://ollama.com/v1";
const LOCAL_BASE = "http://127.0.0.1:11434/v1";

export { OLLAMA_TIMEOUT_MS };

const ALLOWED_EXACT = new Set([
  CLOUD_BASE,
  LOCAL_BASE,
  "http://localhost:11434/v1",
  "https://ollama.com/v1",
]);

export type OllamaBaseValidation =
  | { ok: true; base: string }
  | { ok: false; reason: string };

/**
 * Validate client-supplied Ollama base URL.
 * Only allowlisted cloud or loopback Ollama endpoints.
 */
export function validateOllamaBaseUrl(
  mode: "demo" | "cloud" | "local",
  override?: string,
): OllamaBaseValidation {
  if (mode === "demo") {
    return { ok: true, base: CLOUD_BASE };
  }
  const raw = (override ?? "").trim().replace(/\/$/, "");
  if (!raw) {
    return {
      ok: true,
      base: mode === "local" ? LOCAL_BASE : CLOUD_BASE,
    };
  }

  let url: URL;
  try {
    url = new URL(raw.endsWith("/v1") ? raw : raw);
  } catch {
    return { ok: false, reason: "Invalid Ollama base URL" };
  }

  const normalized = raw.replace(/\/$/, "");
  if (ALLOWED_EXACT.has(normalized)) {
    return { ok: true, base: normalized };
  }

  // Allow only loopback :11434/v1 or ollama.com/v1 variants
  const host = url.hostname.toLowerCase();
  const port = url.port || (url.protocol === "https:" ? "443" : "80");

  if (host === "ollama.com" && url.protocol === "https:") {
    const base = `https://ollama.com${url.pathname.replace(/\/$/, "") || "/v1"}`;
    if (base.endsWith("/v1") || base.includes("/v1")) {
      return { ok: true, base: normalized.includes("/v1") ? normalized : `${normalized}/v1`.replace(/\/v1\/v1$/, "/v1") };
    }
  }

  if (
    (host === "127.0.0.1" || host === "localhost") &&
    url.protocol === "http:" &&
    (port === "11434" || url.port === "11434")
  ) {
    return { ok: true, base: normalized.includes("/v1") ? normalized : `${normalized}/v1` };
  }

  return {
    ok: false,
    reason: `NETWORK_POLICY_DENIED: Ollama base URL not allowlisted (${redactUrl(raw)}). Use ${CLOUD_BASE} or ${LOCAL_BASE}.`,
  };
}

export async function assertOllamaDestinationAllowed(
  base: string,
): Promise<OllamaBaseValidation> {
  const host = (() => {
    try {
      return new URL(base).hostname;
    } catch {
      return "";
    }
  })();
  const policyClass =
    host === "127.0.0.1" || host === "localhost"
      ? "TRUSTED_INTERNAL"
      : "APPROVED_PROVIDER";
  const ev = await evaluateDestination({
    url: base.startsWith("http") ? base : `https://${base}`,
    policyClass,
    operation: "OLLAMA",
    providerId: host === "ollama.com" ? "ollama_cloud" : "ollama_local",
    skipDns: host === "127.0.0.1" || host === "localhost",
  });
  if (!ev.ok) {
    return { ok: false, reason: ev.reason };
  }
  return { ok: true, base };
}
