export type LaunchChannel =
  | "etsy"
  | "kdp"
  | "youtube"
  | "tiktok"
  | "local_email";

export function launchChecklistMarkdown(channel: LaunchChannel): string {
  const lines = [
    `# Launch playbook (${channel}) — draft checklist`,
    "",
    "Ships **draft-only**. Publish, ads, and sends are RED gates.",
    "",
    "## Pre-launch (T-7 to T-1)",
    "- [ ] Listing/video lint passes (`rick-income-sales-distribution-lint.mts`).",
    "- [ ] Trademark screen saved (`income-trademark-check.md`).",
    "- [ ] A/B variants named (title/thumb/price) with hypothesis in Experiments.",
    "- [ ] Bundle/pricing note reviewed — estimates labelled `[ESTIMATE]`.",
    "",
    "## Launch day (T0)",
    "- [ ] Gate package to Michael: files, metadata, disclosure lines.",
    "- [ ] If local outreach: use `local-sites-proposals` approval markdown only.",
    "",
    "## Post-launch",
    "- [ ] Day 7 (video) or day 14 (listing): record real metrics only.",
    "- [ ] Decision: scale / improve / kill → `/income-experiments`.",
    "- [ ] Winning variant promoted in skill note section 9 when `[RESULT]`.",
    "",
  ];
  if (channel === "local_email") {
    lines.push(
      "## Local outreach only",
      "- [ ] Permission-based; honor `local-business-do-not-contact.csv`.",
      "- [ ] No automated calling, texting, or bulk send.",
      "",
    );
  }
  return lines.join("\n");
}
