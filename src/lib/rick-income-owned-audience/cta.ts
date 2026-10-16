import {
  DEFAULT_FIXTURE_LIST,
  OWNED_AUDIENCE_CTA_MARKER,
  type OwnedAudienceListSpec,
} from "./contracts";

export type ProductCtaRef = {
  productKind: string;
  productId: string;
};

export function buildOwnedAudienceCtaLines(
  opts: ProductCtaRef & { list?: OwnedAudienceListSpec },
): string[] {
  const list = opts.list ?? DEFAULT_FIXTURE_LIST;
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
  const block = buildOwnedAudienceCtaLines(opts).join("\n");
  if (descriptionIncludesOwnedAudienceCta(trimmed)) return trimmed;
  return `${trimmed}\n${block}`;
}

export function appendOwnedAudienceToDescriptionOutline(
  outline: string[],
  opts: ProductCtaRef & { list?: OwnedAudienceListSpec },
): string[] {
  const joined = outline.join("\n");
  if (descriptionIncludesOwnedAudienceCta(joined)) return outline;
  const list = opts.list ?? DEFAULT_FIXTURE_LIST;
  return [
    ...outline,
    `Optional: get free shop tips on the ${list.displayName} list → ${list.signupUrl}`,
    `(${OWNED_AUDIENCE_CTA_MARKER} · ${opts.productKind}/${opts.productId})`,
  ];
}

export function descriptionIncludesOwnedAudienceCta(text: string): boolean {
  const t = text || "";
  const list = DEFAULT_FIXTURE_LIST;
  return t.includes(OWNED_AUDIENCE_CTA_MARKER) && t.includes(list.signupUrl);
}
