/**
 * Trademark / brand-term screen for listing titles (shared across income pipelines).
 */
import { scanTextForCopyrightedFranchise } from "./copyright-watch";

export type TrademarkCheckStatus = "PASS" | "BLOCKED" | "REVIEW_REQUIRED";

export type TrademarkCheck = {
  status: TrademarkCheckStatus;
  title: string;
  subtitle: string | null;
  matchedTerms: string[];
  checkedAt: string;
  note: string;
};

export function runTrademarkScreen(opts: {
  title: string;
  subtitle?: string | null;
  now?: Date;
}): TrademarkCheck {
  const scan = scanTextForCopyrightedFranchise(opts.title, opts.subtitle);
  let status: TrademarkCheckStatus = scan.status;
  let note = scan.note;
  if (status === "PASS") {
    note =
      "No watch-term hits; still not a substitute for USPTO / marketplace search.";
  } else if (status === "BLOCKED") {
    note =
      "Matched known brand/watch terms — do not list until counsel or manual clearance.";
  }
  return {
    status,
    title: opts.title,
    subtitle: opts.subtitle ?? null,
    matchedTerms: scan.matchedTerms,
    checkedAt: (opts.now || new Date()).toISOString(),
    note,
  };
}
