import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PolicyCatalog } from "./contracts";
import { ruleFreshnessStatus } from "./catalog";

export function defaultPlatformPolicySkillNotePath(): string {
  const vault =
    process.env.RICK_VAULT ||
    path.join(process.cwd(), "RickVault");
  return path.join(vault, "07 Knowledge", "Skills", "platform-policy.md");
}

export function renderRulesTableMarkdown(catalog: PolicyCatalog, now: Date, changedRuleIds: readonly string[] = []): string {
  const lines = [
    "## Rule catalog (machine-checked)",
    "",
    "| Platform | Rule | Source | Last re-read by a person | Status | Confidence |",
    "|---|---|---|---|---|---|",
  ];
  for (const r of catalog.rules) {
    const status = changedRuleIds.includes(r.id) ? "CHANGED" : ruleFreshnessStatus(r, now);
    lines.push(
      `| ${r.platform} | ${r.summary.replace(/\|/g, "/")} | ${r.source.replace(/\|/g, "/")} | ${r.dateChecked} | ${status} | ${r.confidence} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

/** Merge rule table + update-log row into platform-policy.md without dropping prose above. */
export function patchPlatformPolicySkillNote(opts: {
  skillNotePath: string;
  catalog: PolicyCatalog;
  now: Date;
  who: string;
  changeSummary: string;
  changedRuleIds?: readonly string[];
}): boolean {
  const { skillNotePath, catalog, now, who, changeSummary } = opts;
  let body = readFileSync(skillNotePath, "utf8");
  const table = renderRulesTableMarkdown(catalog, now, opts.changedRuleIds);
  const start = "## Rule catalog (machine-checked)";
  const endMarker = "## Avenue playbooks";
  const startIdx = body.indexOf(start);
  const endIdx = body.indexOf(endMarker);
  if (startIdx >= 0 && endIdx > startIdx) {
    body = body.slice(0, startIdx) + table + body.slice(endIdx);
  } else if (startIdx >= 0) {
    body = body.slice(0, startIdx) + table;
  } else {
    const insertAt = body.indexOf(endMarker);
    if (insertAt < 0) return false;
    body = body.slice(0, insertAt) + table + "\n" + body.slice(insertAt);
  }

  const date = now.toISOString().slice(0, 10);
  const logRow = `| ${date} | ${who} | ${changeSummary} | rick-platform-policy-watch scheduled pass |`;
  if (body.includes("## Update log")) {
    body = body.replace(
      /(\| Date \| Who \| What changed \| Why \|\n\|---\|---\|---\|---\|\n)/,
      `$1${logRow}\n`,
    );
  }

  body = body.replace(
    /status: STARTER[^\n]*/,
    "status: ACTIVE (catalog maintained by rick-platform-policy-watch)",
  );
  body = body.replace(/updated: \d{4}-\d{2}-\d{2}/, `updated: ${date}`);

  writeFileSync(skillNotePath, body, "utf8");
  return true;
}
