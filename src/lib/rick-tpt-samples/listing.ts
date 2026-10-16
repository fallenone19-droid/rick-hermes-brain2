import { appendOwnedAudienceCta } from "../rick-income-owned-audience/cta";
import type { DefaultProductSpec, TptListingDraft, TptProductKind } from "./contracts";

function resourceTypeFor(kind: TptProductKind): string {
  switch (kind) {
    case "worksheets":
      return "Worksheets";
    case "homeschool_pack":
      return "Homeschool Curricula";
    case "flashcards":
      return "Flash Cards";
    case "teacher_organizer":
      return "Teacher Tools";
    default:
      return "Printables";
  }
}

function gradesFor(kind: TptProductKind): string[] {
  switch (kind) {
    case "worksheets":
      return ["3rd", "4th", "5th"];
    case "homeschool_pack":
      return ["Not Grade Specific"];
    case "flashcards":
      return ["4th", "5th", "6th"];
    default:
      return ["Not Grade Specific"];
  }
}

function subjectsFor(kind: TptProductKind): string[] {
  switch (kind) {
    case "worksheets":
      return ["Math", "Fractions", "Printables"];
    case "homeschool_pack":
      return ["Homeschool", "Life Skills", "Organization"];
    case "flashcards":
      return ["Vocabulary", "English Language Arts", "Prefixes"];
    default:
      return ["Classroom Management", "Organization"];
  }
}

export function buildTptListingDraft(opts: {
  spec: DefaultProductSpec;
  pageCount: number;
}): TptListingDraft {
  const desc = appendOwnedAudienceCta(
    [
      opts.spec.subtitle || "",
      "",
      `${opts.pageCount}-page printable resource for classroom or homeschool.`,
      "Original procedural layouts — no licensed characters.",
      "DRAFT — not uploaded. Michael approves gate batch before any TPT listing.",
    ]
      .filter(Boolean)
      .join("\n"),
    { productKind: "tpt_samples", productId: opts.spec.theme },
  );
  return {
    schemaVersion: 1,
    platform: "teachers_pay_teachers",
    title: opts.spec.title.slice(0, 200),
    description: desc,
    gradeBands: gradesFor(opts.spec.productKind),
    subjectTags: subjectsFor(opts.spec.productKind),
    resourceType: resourceTypeFor(opts.spec.productKind),
    suggestedPriceUsd: opts.spec.productKind === "homeschool_pack" ? 5.5 : 4.25,
    status: "DRAFT_NOT_LISTED",
  };
}
