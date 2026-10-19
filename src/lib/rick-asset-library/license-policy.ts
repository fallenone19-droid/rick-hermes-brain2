/**
 * Open-source license rule (Michael, 2026-10-15). Anything Rick builds, sells or hosts may use only software and models
 * under licenses that let Michael make money and rebrand: MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0.
 * Copyleft (GPL/LGPL/AGPL), non-commercial, licenses with revenue or user caps (LTX, Llama, HunyuanVideo, Gemma) and
 * fair-code or source-available licenses (n8n, BUSL, SSPL) are refused. An unknown license is refused.
 * One exception (Michael, 2026-10-16): MPL-2.0 is allowed only when the package is used unmodified (record modifiedByUs=false).
 * Model weights are checked separately from the code.
 * Rick Studio (personal use only) and FFmpeg (LGPL, only unmodified inside Rick Studio) are banned from any sellable copy of Rick: see sellable-package.ts (Michael, 2026-10-19).
 */

export type LicenseVerdict = "allowed" | "allowed_unmodified" | "disallowed" | "unknown";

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
  "mit-0",
  "blueoak-1.0.0",
  "python-2.0",
]);

/** Allowed only when we use the package exactly as published (Michael, 2026-10-16): MPL-2.0 is file-level copyleft, so our own edits to its files would have to be published. */
const ALLOWED_UNMODIFIED = new Set(["mpl-2.0"]);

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
  [/^mpl[- ]?2(\.0)?$|^mozilla public license,? (version )?2(\.0)?$/, "mpl-2.0"],
];

const DISALLOWED =
  /\b(a?gpl|lgpl)\b|gnu (affero |lesser )?general public|-nc\b|non-?commercial|research[- ]only|\bsspl\b|\bbusl\b|business source|fair-?code|source[- ]available|elastic license|commons clause|community license|ltx|hunyuan|llama|gemma|revenue|polyform|\bmpl[- ]?1|\bepl\b|eclipse public|cddl|gsap/i;

function normalize(name: string): string {
  return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

const RANK: Record<LicenseVerdict, number> = { allowed: 3, allowed_unmodified: 2, unknown: 1, disallowed: 0 };

/**
 * An SPDX expression such as "(MIT OR Apache-2.0)" takes the best part for "OR" and the worst part for "AND".
 * MPL-2.0 alone is "allowed_unmodified"; "(MPL-2.0 OR Apache-2.0)" is plain "allowed".
 */
export function classifyLicense(name: string | null | undefined): LicenseVerdict {
  const raw = normalize(name || "");
  if (!raw) return "unknown";
  const expr = raw.replace(/^\(|\)$/g, "");
  if (/ or /.test(expr)) {
    return expr.split(/ or /).map((p) => classifyLicense(p)).reduce((best, v) => (RANK[v] > RANK[best] ? v : best), "disallowed" as LicenseVerdict);
  }
  if (/ and /.test(expr)) {
    return expr.split(/ and /).map((p) => classifyLicense(p)).reduce((worst, v) => (RANK[v] < RANK[worst] ? v : worst), "allowed" as LicenseVerdict);
  }
  if (DISALLOWED.test(expr)) return "disallowed";
  if (ALLOWED.has(expr)) return "allowed";
  if (ALLOWED_UNMODIFIED.has(expr)) return "allowed_unmodified";
  for (const [re, id] of ALIASES) {
    if (re.test(expr)) return ALLOWED.has(id) ? "allowed" : ALLOWED_UNMODIFIED.has(id) ? "allowed_unmodified" : "unknown";
  }
  return "unknown";
}

/** Copyleft or non-commercial wording is refused for every asset kind; only software and models also need a positively allowed license. */
export function licenseIsKnownBad(name: string | null | undefined): boolean {
  return classifyLicense(name) === "disallowed";
}
