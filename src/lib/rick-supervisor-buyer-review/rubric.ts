import { BARS, evaluateBar } from "@/lib/rick-product-quality/bars";
import { BARS_PROVISIONAL_NOTE } from "@/lib/rick-product-quality/contracts";
import { inspectProductDir } from "@/lib/rick-product-quality/inspect-product";
import { runListingTrademarkCheck } from "@/lib/rick-trademark-check/screen";
import { runPlatformPolicyPreSubmit } from "@/lib/rick-platform-policy/check";
import type { PlatformId } from "@/lib/rick-platform-policy/contracts";
import type {
  BuyerListingReviewInput,
  BuyerRubricCheck,
  BuyerSupervisorVerdict,
} from "./contracts";

const FAKE_REVIEW_RE =
  /\b(#1\s+seller|bestseller|best\s+seller|thousands\s+of\s+(happy\s+)?customers|5\s*star|five\s*star|\d+\s*reviews|customers\s+love|as\s+seen\s+on)\b/i;

const FILE_TYPE_WORDS =
  /\b(pdf|png|csv|xlsx|spreadsheet|instant\s+download|digital\s+download|printable|a4|us\s+letter|letter\s+size)\b/i;

const DOWNLOAD_EXPLAIN =
  /\b(instant\s+download|digital\s+download|download\s+→|download\s+and\s+print|downloadable)\b/i;

const NOT_INCLUDED_RE =
  /\b(not\s+included|what'?s\s+not\s+included|no\s+physical|personal\s+use|commercial\s+license)\b/i;

function checkClarity(input: BuyerListingReviewInput): BuyerRubricCheck {
  const blob = [input.title, ...input.descriptionLines, ...(input.fileTypes ?? [])].join(
    " ",
  );
  const pass =
    input.title.trim().length >= 12 &&
    (FILE_TYPE_WORDS.test(blob) || (input.fileTypes?.length ?? 0) > 0);
  return {
    id: "clarity",
    pass,
    detail: pass
      ? "Title and copy state product type and file formats before checkout."
      : "Buyer cannot tell file types or format from title/description — add PDF/CSV/etc. in title or first lines.",
  };
}

function checkScope(input: BuyerListingReviewInput): BuyerRubricCheck {
  const blob = [
    ...input.descriptionLines,
    ...(input.whatsNotIncluded ?? []),
  ].join(" ");
  const pass = NOT_INCLUDED_RE.test(blob);
  return {
    id: "scope",
    pass,
    detail: pass
      ? "Honest scope / not-included language present."
      : "Missing clear “what’s not included” (physical item, license limits, no tax advice, etc.).",
  };
}

function checkPlatformPolicy(input: BuyerListingReviewInput): BuyerRubricCheck {
  const platform: PlatformId = input.platform ?? "etsy";
  const blob = [...input.descriptionLines, input.title].join(" ");
  const mentionsAi = /\b(ai|generative|chatgpt|midjourney|dall-?e)\b/i.test(blob);
  const pp = runPlatformPolicyPreSubmit({
    platform,
    title: input.title,
    description: blob,
    tags: input.tags,
    usesAiContent: mentionsAi || Boolean(input.aiDisclosure?.trim()),
    aiDisclosurePresent: Boolean((input.aiDisclosure ?? "").trim().length >= 40),
    now: input.now,
  });
  const pass = pp.status === "PASS";
  return {
    id: "platform_policy",
    pass,
    detail: pass
      ? pp.note
      : pp.status === "BLOCKED"
        ? `Platform policy BLOCKED: ${pp.hits.map((h) => h.ruleId).join(", ") || "rule hit"}`
        : `Platform policy review required: ${pp.hits.map((h) => h.ruleId).join(", ") || pp.note}`,
  };
}

function checkTrademark(input: BuyerListingReviewInput): BuyerRubricCheck {
  const tm = runListingTrademarkCheck({
    title: input.title,
    niche: input.niche ?? null,
    keywords: input.tags,
    now: input.now,
  });
  const pass = tm.status === "PASS";
  return {
    id: "trademark",
    pass,
    detail: pass
      ? tm.note
      : tm.status === "BLOCKED"
        ? `Trademark screen BLOCKED: ${tm.matchedTerms.join(", ") || "mark hit"}`
        : `Trademark screen needs human review: ${tm.note}`,
  };
}

function checkAssets(input: BuyerListingReviewInput): BuyerRubricCheck {
  const note = (input.assetProvenanceNote ?? "").trim();
  const pass =
    note.length > 0 &&
    !/\b(pinterest|scraped|stock\s+photo\s+only|nft\s+pull)\b/i.test(note);
  return {
    id: "assets",
    pass,
    detail: pass
      ? "Provenance note supplied; no scraped/stock-only red flags in note."
      : "Add asset provenance (original, licensed, or shop-made) — buyers punish mystery sources.",
  };
}

function checkAiDisclosure(input: BuyerListingReviewInput): BuyerRubricCheck {
  const blob = [...input.descriptionLines, input.title].join(" ");
  const mentionsAi = /\b(ai|generative|chatgpt|midjourney|dall-?e)\b/i.test(blob);
  const disclosure = (input.aiDisclosure ?? "").trim();
  if (!mentionsAi && !disclosure) {
    return {
      id: "ai_disclosure",
      pass: true,
      detail: "No AI mention in listing copy; disclosure optional.",
    };
  }
  const pass = disclosure.length >= 40;
  return {
    id: "ai_disclosure",
    pass,
    detail: pass
      ? "AI disclosure present for AI-assisted copy or art."
      : "Listing references AI but disclosure is missing or too thin for Etsy shoppers.",
  };
}

function checkDownloads(input: BuyerListingReviewInput): BuyerRubricCheck {
  const blob = [...input.descriptionLines, input.title].join(" ");
  const pass = DOWNLOAD_EXPLAIN.test(blob);
  return {
    id: "downloads",
    pass,
    detail: pass
      ? "Instant digital delivery explained."
      : "Say how the buyer gets files (instant download; browser not app if relevant).",
  };
}

/** The product facts the review will use: read from the real files when a folder is given, never trusted from typed-in facts. */
export function resolveProductFacts(input: BuyerListingReviewInput): {
  facts: BuyerListingReviewInput["productFacts"];
  basis: "product" | "copy_only" | "nothing_inspected";
  findings: string[];
} {
  if (input.copyOnly === true) return { facts: null, basis: "copy_only", findings: [] };
  if (input.productDir && input.productType) {
    const inspected = inspectProductDir(input.productDir, input.productType, {
      title: input.title,
      manifestPuzzleCount: input.manifestPuzzleCount ?? null,
    });
    return { facts: inspected.facts, basis: "product", findings: inspected.findings };
  }
  return { facts: null, basis: "nothing_inspected", findings: [] };
}

function checkBuyerBar(input: BuyerListingReviewInput): BuyerRubricCheck {
  const { facts, basis, findings } = resolveProductFacts(input);
  if (basis === "copy_only") {
    return {
      id: "buyer_bar",
      pass: true,
      detail: "Copy-only review: the listing text was judged, no product was opened. This is NOT a product approval.",
    };
  }
  if (!facts) {
    return {
      id: "buyer_bar",
      pass: false,
      detail: "No product files were inspected. A listing cannot be approved from its text: pass the product folder (productDir and productType) so the files are opened.",
    };
  }
  const hard = evaluateBar(facts).filter((g) => g.hard);
  const pass = hard.length === 0;
  const label = BARS[facts.type]?.label ?? facts.type;
  return {
    id: "buyer_bar",
    pass,
    detail: pass
      ? `Hard buyer bar passed for ${label}, read from the real files. ${BARS_PROVISIONAL_NOTE}`
      : [...hard.map((g) => `[${g.id}] ${g.detail}`), ...findings].join("; "),
  };
}

function checkReviewsHonesty(input: BuyerListingReviewInput): BuyerRubricCheck {
  const blob = [
    input.title,
    ...input.descriptionLines,
    input.aiDisclosure ?? "",
  ].join(" ");
  const pass = !FAKE_REVIEW_RE.test(blob);
  return {
    id: "reviews_honesty",
    pass,
    detail: pass
      ? "No fake social proof or star-count claims in copy."
      : "Remove invented reviews, star counts, or bestseller claims — buyers report shops that lie.",
  };
}

export function runBuyerRubricChecks(
  input: BuyerListingReviewInput,
): BuyerRubricCheck[] {
  return [
    checkClarity(input),
    checkScope(input),
    checkPlatformPolicy(input),
    checkTrademark(input),
    checkAssets(input),
    checkAiDisclosure(input),
    checkDownloads(input),
    checkReviewsHonesty(input),
    checkBuyerBar(input),
  ];
}

export function trademarkStatusFromChecks(
  checks: BuyerRubricCheck[],
): "PASS" | "REVIEW_REQUIRED" | "BLOCKED" {
  const tm = checks.find((c) => c.id === "trademark");
  if (!tm) return "REVIEW_REQUIRED";
  if (!tm.pass && /BLOCKED/i.test(tm.detail)) return "BLOCKED";
  if (!tm.pass) return "REVIEW_REQUIRED";
  return "PASS";
}

export function suggestedVerdictFromChecks(
  checks: BuyerRubricCheck[],
): BuyerSupervisorVerdict {
  const tmStatus = trademarkStatusFromChecks(checks);
  if (tmStatus === "BLOCKED") return "DROP";
  const pp = checks.find((c) => c.id === "platform_policy");
  if (pp && !pp.pass && /BLOCKED/i.test(pp.detail)) return "DROP";
  if (!checks.find((c) => c.id === "reviews_honesty")?.pass) return "DROP";
  const failed = checks.filter((c) => !c.pass);
  if (failed.length === 0) return "APPROVE";
  if (
    failed.some(
      (c) =>
        c.id === "trademark" ||
        c.id === "clarity" ||
        c.id === "buyer_bar",
    )
  ) {
    return "REVISE";
  }
  return "REVISE";
}

export function concernsAndFixesFromChecks(checks: BuyerRubricCheck[]): {
  shopperConcerns: string[];
  requiredFixes: string[];
} {
  const failed = checks.filter((c) => !c.pass);
  return {
    shopperConcerns: failed.map(
      (c) => `A skeptical buyer would worry: ${c.detail}`,
    ),
    requiredFixes: failed.map((c) => `[${c.id}] ${c.detail}`),
  };
}
