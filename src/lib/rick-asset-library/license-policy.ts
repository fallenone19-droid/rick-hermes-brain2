/**
 * Open-source license rule (Michael, 2026-10-15). Anything Rick builds, sells or hosts may use only software and models
 * under licenses that let Michael make money and rebrand: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0.
 * Copyleft (GPL/LGPL/AGPL), non-commercial, licenses with revenue or user caps (LTX, Llama, HunyuanVideo, Gemma) and
 * fair-code or source-available licenses (n8n, BUSL, SSPL) are refused. An unknown license is refused.
 * Model weights are checked separately from the code.
 */

export type LicenseVerdict = "allowed" | "disallowed" | "unknown";

const ALLOWED = new Set([
  "mit",
  "apache-2.0",
  "bsd-2-clause",
  "bsd-3-clause",
  "isc",
  "zlib",
  "unlicense",
  "cc0-1.0",
  "0bsd",
]);

const ALIASES: Array<[RegExp, string]> = [
  [/^mit( license)?$/, "mit"],
  [/^apache([- ]license)?[- ,]*(version )?2(\.0)?$/, "apache-2.0"],
  [/^apache[- ]2(\.0)?( license)?$/, "apache-2.0"],
  [/^bsd[- ]?2([- ]clause)?( license)?$/, "bsd-2-clause"],
  [/^bsd[- ]?3([- ]clause)?( license)?$/, "bsd-3-clause"],
  [/^bsd( license)?$/, "bsd-3-clause"],
  [/^isc( license)?$/, "isc"],
  [/^zlib( license)?$/, "zlib"],
  [/^the unlicense$|^unlicense$/, "unlicense"],
  [/^cc0([- ]1\.0)?$/, "cc0-1.0"],
];

const DISALLOWED =
  /\b(a?gpl|lgpl)\b|gnu (affero |lesser )?general public|-nc\b|non-?commercial|research[- ]only|\bsspl\b|\bbusl\b|business source|fair-?code|source[- ]available|elastic license|commons clause|community license|ltx|hunyuan|llama|gemma|revenue|polyform|mpl|mozilla public|epl|eclipse public|cddl/i;

function normalize(name: string): string {
  return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** An SPDX expression such as "(MIT OR Apache-2.0)" is allowed only if every part allowed ("AND") or at least one part allowed ("OR"). */
export function classifyLicense(name: string | null | undefined): LicenseVerdict {
  const raw = normalize(name || "");
  if (!raw) return "unknown";
  if (DISALLOWED.test(raw)) return "disallowed";
  const expr = raw.replace(/^\(|\)$/g, "");
  if (/ or /.test(expr)) return expr.split(/ or /).some((p) => classifyLicense(p) === "allowed") ? "allowed" : "unknown";
  if (/ and /.test(expr)) {
    const parts = expr.split(/ and /).map((p) => classifyLicense(p));
    return parts.every((v) => v === "allowed") ? "allowed" : parts.includes("disallowed") ? "disallowed" : "unknown";
  }
  if (ALLOWED.has(expr)) return "allowed";
  for (const [re, id] of ALIASES) if (re.test(expr)) return ALLOWED.has(id) ? "allowed" : "unknown";
  return "unknown";
}

/** Copyleft or non-commercial wording is refused for every asset kind; only software and models also need a positively allowed license. */
export function licenseIsKnownBad(name: string | null | undefined): boolean {
  return classifyLicense(name) === "disallowed";
}
