/**
 * Michael's open-source license rule (2026-10-15), ported from src/lib/rick-asset-library/license-policy.ts so the
 * chat tools can apply it: anything Rick builds may use only MIT, Apache-2.0, BSD, ISC, Zlib, Unlicense, CC0 (and 0BSD,
 * MIT-0, BlueOak, Python-2.0). MPL-2.0 only unmodified (2026-10-16). Copyleft (GPL/LGPL/AGPL), non-commercial, capped or
 * source-available licenses are refused; an unknown license is refused.
 */
const ALLOWED = new Set(["mit", "apache-2.0", "bsd-2-clause", "bsd-3-clause", "isc", "zlib", "unlicense", "cc0-1.0", "0bsd", "mit-0", "blueoak-1.0.0", "python-2.0"]);
const ALLOWED_UNMODIFIED = new Set(["mpl-2.0"]);
const ALIASES = [
  [/^mit( license)?$/, "mit"],
  [/^apache([- ]license)?[- ,]*(version )?2(\.0)?$/, "apache-2.0"],
  [/^apache[- ]2(\.0)?( license)?$/, "apache-2.0"],
  [/^apache software license$/, "apache-2.0"],
  [/^bsd[- ]?2([- ]clause)?( license)?$/, "bsd-2-clause"],
  [/^bsd[- ]?3([- ]clause)?( license)?$/, "bsd-3-clause"],
  [/^bsd( license)?$/, "bsd-3-clause"],
  [/^isc( license)?$/, "isc"],
  [/^zlib(\/libpng)?( license)?$/, "zlib"],
  [/^the unlicense$|^unlicense$/, "unlicense"],
  [/^cc0([- ]1\.0)?( universal)?( public domain dedication)?$/, "cc0-1.0"],
  [/^mpl[- ]?2(\.0)?$|^mozilla public license,? (version )?2(\.0)?( \(mpl 2\.0\))?$/, "mpl-2.0"],
  [/^python software foundation license$/, "python-2.0"],
];
const DISALLOWED = /\b(a?gpl|lgpl)\b|gnu (affero |lesser )?general public|-nc\b|non-?commercial|research[- ]only|\bsspl\b|\bbusl\b|business source|fair-?code|source[- ]available|elastic license|commons clause|community license|ltx|hunyuan|llama|gemma|revenue|polyform|\bmpl[- ]?1|\bepl\b|eclipse public|cddl|gsap/i;
const RANK = { allowed: 3, allowed_unmodified: 2, unknown: 1, disallowed: 0 };
const normalize = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ");

/** "allowed" | "allowed_unmodified" | "disallowed" | "unknown". SPDX "OR" takes the best part, "AND" the worst. */
export function classifyLicense(name) {
  const raw = normalize(name);
  if (!raw) return "unknown";
  // "ISC License (ISCL)", "Mozilla Public License 2.0 (MPL 2.0)": the bracketed short name is a PyPI classifier habit
  const expr = raw.replace(/\s*\((mit|isc|iscl|mpl ?2\.0|gpl ?v?\d|lgpl ?v?\d|agpl ?v?\d|bsd|cc0 ?1\.0|zlib|apache ?2\.0)\)/gi, "").trim().replace(/^\(|\)$/g, "");
  if (/gnu library or lesser general public/i.test(expr)) return "disallowed";
  if (/ or /.test(expr)) return expr.split(/ or /).map(classifyLicense).reduce((best, v) => (RANK[v] > RANK[best] ? v : best), "disallowed");
  if (/ and /.test(expr)) return expr.split(/ and /).map(classifyLicense).reduce((worst, v) => (RANK[v] < RANK[worst] ? v : worst), "allowed");
  if (DISALLOWED.test(expr)) return "disallowed";
  if (ALLOWED.has(expr)) return "allowed";
  if (ALLOWED_UNMODIFIED.has(expr)) return "allowed_unmodified";
  for (const [re, id] of ALIASES) if (re.test(expr)) return ALLOWED.has(id) ? "allowed" : ALLOWED_UNMODIFIED.has(id) ? "allowed_unmodified" : "unknown";
  return "unknown";
}
export const licenseAllowed = (name) => ["allowed", "allowed_unmodified"].includes(classifyLicense(name));
