/**
 * Lightweight trademark / brand-term screen for draft titles (not legal clearance).
 */
import type { TrademarkCheck, TrademarkCheckStatus } from "./contracts";

const WATCH_TERMS = [
  "disney",
  "marvel",
  "pokemon",
  "paw patrol",
  "peppa pig",
  "mickey mouse",
  "frozen",
  "star wars",
  "harry potter",
  "barbie",
  "minecraft",
  "fortnite",
  "nike",
  "adidas",
  "cocomelon",
  "bluey",
];

function haystack(title: string, subtitle?: string | null): string {
  return `${title} ${subtitle || ""}`.toLowerCase();
}

export function runTrademarkScreen(opts: {
  title: string;
  subtitle?: string | null;
  now?: Date;
}): TrademarkCheck {
  const h = haystack(opts.title, opts.subtitle);
  const matchedTerms = WATCH_TERMS.filter((t) => h.includes(t));
  let status: TrademarkCheckStatus = "REVIEW_REQUIRED";
  let note =
    "Automated screen only — Michael must confirm clearance before any listing.";
  if (matchedTerms.length) {
    status = "BLOCKED";
    note =
      "Matched known brand/watch terms — do not list until counsel or manual clearance.";
  } else if (/™|®|\bofficial\b/i.test(opts.title + (opts.subtitle || ""))) {
    status = "REVIEW_REQUIRED";
    note = "Title contains ™/®/“official” — human trademark review required.";
  } else {
    status = "PASS";
    note = "No watch-term hits; still not a substitute for USPTO / marketplace search.";
  }
  return {
    status,
    title: opts.title,
    subtitle: opts.subtitle ?? null,
    matchedTerms,
    checkedAt: (opts.now || new Date()).toISOString(),
    note,
  };
}
