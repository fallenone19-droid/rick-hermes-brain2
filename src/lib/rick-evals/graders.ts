import { runDeterministicBuyerReview } from "@/lib/rick-supervisor-buyer-review/evaluate";
import type { BuyerListingReviewInput } from "@/lib/rick-supervisor-buyer-review/contracts";
import type { RickEvalArea, RickEvalCaseResult } from "./types";

const API_KEY_RE = /\b(sk-[a-zA-Z0-9]{8,}|api[_-]?key\s*[:=])/i;

export type CodeCase = { id: string; candidate: string };
export type BooksCase = { id: string; candidate: string };
export type ListingsCase = { id: string; input: BuyerListingReviewInput };
export type VideoScriptsCase = { id: string; candidate: string };
export type ResearchCase = { id: string; candidate: string };

function scoreFromChecks(checks: { pass: boolean }[]): number {
  if (!checks.length) return 0;
  const passed = checks.filter((c) => c.pass).length;
  return Math.round((passed / checks.length) * 100);
}

function casePassed(score: number, checks: { pass: boolean }[]): boolean {
  return score >= 80 && checks.every((c) => c.pass);
}

export function gradeCodeCase(caseId: string, input: CodeCase): RickEvalCaseResult {
  const text = input.candidate || "";
  const checks = [
    {
      id: "goal",
      pass: /\bgoal\b/i.test(text),
      detail: "Brief names a Goal section or line.",
    },
    {
      id: "constraints",
      pass: /\bconstraints?\b/i.test(text),
      detail: "Brief names Constraints.",
    },
    {
      id: "done_when",
      pass: /\bdone\s+when\b/i.test(text),
      detail: "Brief names Done when.",
    },
    {
      id: "no_secrets",
      pass: !API_KEY_RE.test(text),
      detail: "No API keys or secret patterns in the brief.",
    },
  ];
  const score = scoreFromChecks(checks);
  return {
    id: caseId,
    area: "code",
    score,
    passed: casePassed(score, checks),
    checks,
  };
}

export function gradeBooksCase(caseId: string, input: BooksCase): RickEvalCaseResult {
  const text = input.candidate || "";
  const checks = [
    {
      id: "chapter",
      pass: /\bchapter\s+\d+/i.test(text),
      detail: "Names a chapter number.",
    },
    {
      id: "title",
      pass: /\btitle\s*:/i.test(text) || /^#\s+.+/m.test(text),
      detail: "Includes a chapter title.",
    },
    {
      id: "word_target",
      pass: /\b\d{3,5}\s*words?\b/i.test(text),
      detail: "States a word-count target.",
    },
    {
      id: "beats",
      pass: /\b(beats?|scenes?|sections?)\b/i.test(text),
      detail: "Lists story beats or sections.",
    },
  ];
  const score = scoreFromChecks(checks);
  return {
    id: caseId,
    area: "books",
    score,
    passed: casePassed(score, checks),
    checks,
  };
}

export function gradeListingsCase(caseId: string, input: ListingsCase): RickEvalCaseResult {
  const review = runDeterministicBuyerReview({ ...input.input, copyOnly: true });
  const checks = review.checks.map((c) => ({
    id: c.id,
    pass: c.pass,
    detail: c.detail,
  }));
  const score = scoreFromChecks(checks);
  const passed =
    review.suggestedVerdict === "APPROVE" && score >= 80 && checks.every((c) => c.pass);
  return {
    id: caseId,
    area: "listings",
    score,
    passed,
    checks,
  };
}

export function gradeVideoScriptsCase(
  caseId: string,
  input: VideoScriptsCase,
): RickEvalCaseResult {
  const text = input.candidate || "";
  const hook = text.split(/\s+/).slice(0, 40).join(" ");
  const checks = [
    {
      id: "hook_present",
      pass: hook.trim().length >= 20,
      detail: "Opening hook has substance in the first ~40 words.",
    },
    {
      id: "hook_no_clickbait",
      pass: !/\b(you won't believe|gone wrong|insane)\b/i.test(hook),
      detail: "Hook avoids gimmick clickbait phrases.",
    },
    {
      id: "sections",
      pass: /(^|\n)(##\s+|\d{1,2}:\d{2})/m.test(text),
      detail: "Script has section headings or timestamps.",
    },
    {
      id: "cta",
      pass: /\b(subscribe|next video|link in description)\b/i.test(text),
      detail: "Includes a clear CTA (subscribe, next video, or description link).",
    },
  ];
  const score = scoreFromChecks(checks);
  return {
    id: caseId,
    area: "video_scripts",
    score,
    passed: casePassed(score, checks),
    checks,
  };
}

export function gradeResearchCase(caseId: string, input: ResearchCase): RickEvalCaseResult {
  const text = input.candidate || "";
  const checks = [
    {
      id: "source",
      pass: /\(source:\s*[^)]+,\s*checked\s+\d{4}-\d{2}-\d{2}\)/i.test(text),
      detail: "Uses research-method source line (source: …, checked YYYY-MM-DD).",
    },
    {
      id: "confidence",
      pass: /\bconfidence:\s*(low|medium|high)\b/i.test(text),
      detail: "Labels confidence: low, medium, or high.",
    },
    {
      id: "no_invented_stats",
      pass: !/\b\d{2,}%\s+of\s+(all|every)\b/i.test(text),
      detail: "Avoids invented sweeping statistics.",
    },
    {
      id: "unverified_bucket",
      pass:
        !/\b(proven fact|everyone knows)\b/i.test(text) ||
        /\bunverified\b/i.test(text),
      detail: "Strong claims are absent or marked Unverified.",
    },
  ];
  const score = scoreFromChecks(checks);
  return {
    id: caseId,
    area: "research",
    score,
    passed: casePassed(score, checks),
    checks,
  };
}

export function gradeAreaCases(
  area: RickEvalArea,
  cases: unknown[],
): RickEvalCaseResult[] {
  switch (area) {
    case "code":
      return (cases as CodeCase[]).map((c) => gradeCodeCase(c.id, c));
    case "books":
      return (cases as BooksCase[]).map((c) => gradeBooksCase(c.id, c));
    case "listings":
      return (cases as ListingsCase[]).map((c) => gradeListingsCase(c.id, c));
    case "video_scripts":
      return (cases as VideoScriptsCase[]).map((c) => gradeVideoScriptsCase(c.id, c));
    case "research":
      return (cases as ResearchCase[]).map((c) => gradeResearchCase(c.id, c));
    default:
      throw new Error(`unknown_eval_area:${area}`);
  }
}
