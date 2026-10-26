/** The local lane's hand-offs to Claude Code, in plain English for the first-try report. */
import type { Escalation } from "./joblog";

export function renderEscalations(list: Escalation[]): string {
  if (list.length === 0) return "Local workers handed nothing to Claude Code.";
  const lines = [`Local workers handed ${list.length} task${list.length === 1 ? "" : "s"} to Claude Code after repeated failures:`];
  for (const e of list.slice(-10)) lines.push(`- ${e.roadmapItem} (${e.at.slice(0, 16).replace("T", " ")}): ${e.failures} failure${e.failures === 1 ? "" : "s"} in a row. Last reason: ${e.lastReason}`);
  return lines.join("\n");
}
