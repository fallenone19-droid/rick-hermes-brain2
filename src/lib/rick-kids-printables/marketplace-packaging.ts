/**
 * Etsy and Teachers Pay Teachers listing draft JSON (not posted).
 */
import { appendOwnedAudienceCta } from "../rick-income-owned-audience/cta";
import type { EtsyListingDraft, TptListingDraft } from "./contracts";

export function buildEtsyListingDraft(opts: {
  title: string;
  subtitle?: string | null;
  theme: string;
  pageCount: number;
}): EtsyListingDraft {
  const desc = appendOwnedAudienceCta(
    [
      opts.subtitle || "",
      "",
      `Digital printable pack (${opts.pageCount} pages).`,
      "Includes worksheets and activity pages for home or classroom use.",
      "Personal / classroom license — see final listing terms before publish.",
      "",
      "DRAFT — Rick generated; Michael reviews before listing.",
    ]
      .filter(Boolean)
      .join("\n"),
    { productKind: "kids_printables", productId: opts.theme },
  );
  return {
    schemaVersion: 1,
    platform: "etsy",
    title: opts.title.slice(0, 140),
    description: desc,
    tags: [
      "printable",
      "kids",
      "worksheet",
      "activity",
      opts.theme.replace(/_/g, " "),
      "digital download",
    ].slice(0, 13),
    suggestedPriceUsd: 4.99,
    digitalDelivery: true,
    status: "DRAFT_NOT_LISTED",
  };
}

export function buildTptListingDraft(opts: {
  title: string;
  subtitle?: string | null;
  theme: string;
  pageCount: number;
}): TptListingDraft {
  const desc = appendOwnedAudienceCta(
    [
      opts.subtitle || "",
      "",
      `${opts.pageCount}-page printable pack: worksheets (pipeline 1) and activities (pipeline 2).`,
      "DRAFT — not uploaded. Michael approves gate batch before any TPT listing.",
    ]
      .filter(Boolean)
      .join("\n"),
    { productKind: "kids_printables", productId: opts.theme },
  );
  return {
    schemaVersion: 1,
    platform: "teachers_pay_teachers",
    title: opts.title.slice(0, 200),
    description: desc,
    gradeBands: ["PreK", "Kindergarten", "1st"],
    subjectTags: ["Math", "Literacy", "Fine Motor", "Printables"],
    suggestedPriceUsd: 3.5,
    status: "DRAFT_NOT_LISTED",
  };
}
