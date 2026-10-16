import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  DEFAULT_FIXTURE_LIST,
  OWNED_AUDIENCE_CTA_MARKER,
  type OwnedAudienceListSpec,
} from "./contracts";

/** Text that only a fixture signup link contains. It must never appear in finished copy. */
export const FIXTURE_SIGNUP_RE = /rick-owned-audience-signup-fixture/i;

/** A signup address on a reserved `.invalid` host can never be a real list. */
const INVALID_HOST_RE = /^https?:\/\/[^/\s]*\.invalid(?:[:/]|$)/i;

function hermesHome(env: NodeJS.ProcessEnv): string {
  return env.HERMES_HOME || path.join(env.LOCALAPPDATA || "/mnt/c/Users/falle/AppData/Local", "hermes");
}

/**
 * The email list the shop really has: `rick-owned-audience/list.json` in the Hermes folder, written by Michael once a real
 * signup page exists. A list counts only if its signup link is a real https address (not a fixture or `.invalid`).
 * Until then there is no list, and no product copy carries a signup link.
 */
export function activeOwnedAudienceList(env: NodeJS.ProcessEnv = process.env): OwnedAudienceListSpec | null {
  try {
    const file = path.join(hermesHome(env), "rick-owned-audience", "list.json");
    if (!existsSync(file)) return null;
    const raw = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as Partial<OwnedAudienceListSpec>;
    const url = String(raw.signupUrl ?? "");
    if (!/^https:\/\/[^\s/]+\.[^\s/]+/.test(url) || FIXTURE_SIGNUP_RE.test(url) || INVALID_HOST_RE.test(url) || raw.signupUrlKind === "FIXTURE") return null;
    return { ...DEFAULT_FIXTURE_LIST, ...raw, signupUrl: url, signupUrlKind: "LIVE", displayName: String(raw.displayName ?? "").trim() || "Rick shop updates" } as OwnedAudienceListSpec;
  } catch {
    return null;
  }
}

/** Throws when finished copy holds a fixture signup link. Pipelines call this before they write a draft. */
export function assertNoFixtureSignupUrl(label: string, text: string): void {
  if (FIXTURE_SIGNUP_RE.test(text || "")) throw new Error(`FIXTURE_SIGNUP_URL_IN_DRAFT:${label}`);
}

export type ProductCtaRef = {
  productKind: string;
  productId: string;
};

export function buildOwnedAudienceCtaLines(
  opts: ProductCtaRef & { list?: OwnedAudienceListSpec },
): string[] {
  const list = opts.list ?? activeOwnedAudienceList();
  if (!list) return [];
  return [
    "",
    "---",
    `Free updates: join the ${list.displayName} email list (optional).`,
    `Sign up: ${list.signupUrl}`,
    `Product ref: ${opts.productKind}/${opts.productId}`,
    `Marker: ${OWNED_AUDIENCE_CTA_MARKER}`,
    "Unsubscribe anytime. No purchase required for the list.",
  ];
}

export function appendOwnedAudienceCta(
  body: string,
  opts: ProductCtaRef & { list?: OwnedAudienceListSpec },
): string {
  const trimmed = body.replace(/\s+$/, "");
  const lines = buildOwnedAudienceCtaLines(opts);
  // No real list yet: say nothing rather than print a fake link.
  if (!lines.length) return trimmed;
  if (descriptionIncludesOwnedAudienceCta(trimmed, opts.list)) return trimmed;
  return `${trimmed}\n${lines.join("\n")}`;
}

export function appendOwnedAudienceToDescriptionOutline(
  outline: string[],
  opts: ProductCtaRef & { list?: OwnedAudienceListSpec },
): string[] {
  const joined = outline.join("\n");
  const list = opts.list ?? activeOwnedAudienceList();
  if (!list) return outline;
  if (descriptionIncludesOwnedAudienceCta(joined, list)) return outline;
  return [
    ...outline,
    `Optional: get free shop tips on the ${list.displayName} list → ${list.signupUrl}`,
    `(${OWNED_AUDIENCE_CTA_MARKER} · ${opts.productKind}/${opts.productId})`,
  ];
}

export function descriptionIncludesOwnedAudienceCta(text: string, list?: OwnedAudienceListSpec | null): boolean {
  const t = text || "";
  const use = list ?? activeOwnedAudienceList();
  return Boolean(use) && t.includes(OWNED_AUDIENCE_CTA_MARKER) && t.includes(use!.signupUrl);
}
