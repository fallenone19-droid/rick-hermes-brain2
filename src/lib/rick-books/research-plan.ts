import { newBookId } from "./ids";
import type { ResearchRequirement } from "./stage2-contracts";

export function buildResearchPlan(opts: {
  highStakes?: boolean;
  nonfiction?: boolean;
}): ResearchRequirement[] {
  const list: ResearchRequirement[] = [
    {
      id: newBookId("bres"),
      claimOrTopic: "Institutional records / access control basics",
      whyNeeded: "Procedural credibility",
      preferredSourceType: "public docs / expert interviews",
      risk: "medium",
      status: "REQUIRED",
      mustVerifyBeforeDraft: true,
    },
  ];
  if (opts.highStakes || opts.nonfiction) {
    list.push({
      id: newBookId("bres"),
      claimOrTopic: "Health/legal/finance claims (if any)",
      whyNeeded: "Avoid unsupported advice",
      preferredSourceType: "primary guidelines / peer-reviewed",
      risk: "high",
      status: "HIGH_STAKES_REQUIRED",
      mustVerifyBeforeDraft: true,
    });
  }
  return list;
}
