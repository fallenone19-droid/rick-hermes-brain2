/**
 * Lightweight franchise / copyrighted-character watch list (not legal clearance).
 */
import type { CopyrightFranchiseScan } from "./contracts";

export const COPYRIGHT_FRANCHISE_WATCH_TERMS: readonly string[] = [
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
  "spider-man",
  "spiderman",
  "hello kitty",
  "sanrio",
  "nintendo",
  "sonic the hedgehog",
  "looney tunes",
  "sesame street",
  "dr seuss",
  "grinch",
  "winnie the pooh",
];

function haystack(...parts: (string | null | undefined)[]): string {
  return parts
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function scanTextForCopyrightedFranchise(
  text: string,
  extra?: string | null,
): CopyrightFranchiseScan {
  const h = haystack(text, extra);
  const matchedTerms = COPYRIGHT_FRANCHISE_WATCH_TERMS.filter((t) => h.includes(t));
  if (matchedTerms.length) {
    return {
      status: "BLOCKED",
      matchedTerms,
      note:
        "Matched known franchise/watch terms — do not use copyrighted characters, music, fonts, or art.",
    };
  }
  if (/™|®|\bofficial\b|\binspired by\b/i.test(text + (extra || ""))) {
    return {
      status: "REVIEW_REQUIRED",
      matchedTerms: [],
      note: "Contains ™/®/“official”/“inspired by” — human copyright review required.",
    };
  }
  return {
    status: "PASS",
    matchedTerms: [],
    note: "No franchise watch-term hits; not a substitute for clearance search.",
  };
}
