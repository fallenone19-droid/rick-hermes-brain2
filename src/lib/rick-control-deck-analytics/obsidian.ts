/**
 * Optional Obsidian projection — never writes secrets.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getControlDeckStatus } from "./read-model";

export async function projectControlDeckAnalyticsNote(): Promise<string> {
  const status = await getControlDeckStatus();
  const vaultRoot = path.join(process.cwd(), "vault", "RICK", "Control Deck Analytics");
  await mkdir(vaultRoot, { recursive: true });
  const file = path.join(vaultRoot, "SYNC-STATUS.md");
  const body = [
    "# Control Deck Analytics Sync Status",
    "",
    `Updated: ${new Date().toISOString()}`,
    "",
    "## Connection",
    "",
    `- Overall: ${status.connection.overall}`,
    `- Mode: ${status.connection.mode}`,
    `- Live verified: ${status.connection.liveDataVerified}`,
    "",
    "## Platforms",
    "",
    ...status.connection.platforms.map(
      (p) => `- ${p.platform}: ${p.status}`,
    ),
    "",
    "## Latest sync",
    "",
    status.sync.latest
      ? [
          `- Attempt: ${status.sync.latest.lastAttempt}`,
          `- Success: ${status.sync.latest.lastSuccess ?? "—"}`,
          `- Received: ${status.sync.latest.recordsReceived}`,
          `- Ingested: ${status.sync.latest.recordsIngested}`,
          `- Rejected: ${status.sync.latest.recordsRejected}`,
          `- Duplicates: ${status.sync.latest.recordsDuplicate}`,
          `- Detail: ${status.sync.latest.detail ?? ""}`,
        ].join("\n")
      : "_No sync yet_",
    "",
    "## Safety",
    "",
    "- Control Deck access: READ ONLY",
    "- No OAuth tokens / API keys in this note",
    "",
  ].join("\n");
  await writeFile(file, body, "utf8");
  return file;
}
