/**
 * Obsidian projection for Stage 6 Publishing Prep — projection only.
 * canonical: false. Store remains authoritative. No live publish.
 */
import type { PublishingPackage } from "./stage6-contracts";

export function projectPublishingPackageNote(pkg: PublishingPackage): {
  relPath: string;
  content: string;
} {
  const content = [
    "---",
    "canonical: false",
    `bookId: ${pkg.bookId}`,
    `packageId: ${pkg.id}`,
    `readiness: ${pkg.readiness}`,
    "stage: books-stage6",
    "autonomousPublishing: DISABLED",
    "kdpRetailerWrites: DISABLED",
    "---",
    "",
    `# Publishing Prep — ${pkg.title}`,
    "",
    "> PUBLISHING PREP != PUBLISHING. This note is a projection only.",
    "",
    `Author: ${pkg.penName || pkg.authorName}`,
    `Readiness: **${pkg.readiness}**`,
    `Manuscript version: ${pkg.manuscriptVersion}`,
    "",
    "## Safety",
    `- Autonomous publishing: ${pkg.safety.autonomousPublishing}`,
    `- KDP / retailer writes: ${pkg.safety.kdpRetailerWrites}`,
    `- Spend: ${pkg.safety.autonomousSpending}`,
    `- Deploy: ${pkg.safety.productionDeployment}`,
    "",
    "## Metadata",
    pkg.description,
    "",
    `Keywords: ${pkg.keywords.join(", ")}`,
    `Categories: ${pkg.categories.join(", ")}`,
    "",
    "## Pricing (recommendation only)",
    `Ebook: $${pkg.pricingRecommendation.ebookSuggested} — not executed`,
    "",
    "## Checklist",
    ...pkg.checklist.map(
      (c) => `- [${c.done ? "x" : " "}] ${c.label}${c.required ? " (required)" : ""}`,
    ),
    "",
    "## Unresolved issues",
    ...(pkg.unresolvedIssues.length
      ? pkg.unresolvedIssues.map(
          (i) => `- ${i.severity} ${i.code}: ${i.message}`,
        )
      : ["- none"]),
    "",
    "## Hashes",
    `- package: ${pkg.hashes.packageHash.slice(0, 16)}…`,
    `- manuscript: ${pkg.hashes.manuscriptHash.slice(0, 16)}…`,
  ].join("\n");

  return {
    relPath: `RICK/Books/Publishing/${pkg.bookId}/${pkg.id}.md`,
    content,
  };
}
