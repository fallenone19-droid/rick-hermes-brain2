#!/usr/bin/env npx tsx
/**
 * Discord Rick version verify CLI — fail-closed, no auto-update.
 * Usage:
 *   npx tsx scripts/rick-discord-version-verify.ts --identity-root <dir>
 *   npx tsx scripts/rick-discord-version-verify.ts --identity-path <file>
 */
import {
  verifyDiscordRickVersion,
  writeDiscordRickIdentity,
} from "../src/lib/rick-canonical-repo-runtime";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}

async function main() {
  if (process.argv.includes("--write-identity")) {
    const root = arg("--identity-root");
    const commit = arg("--commit");
    if (!root || !commit) {
      console.error("REFUSE: --write-identity requires --identity-root and --commit");
      process.exit(2);
    }
    const path = `${root.replace(/\/$/, "")}/DISCORD_RICK_IDENTITY.json`;
    const id = writeDiscordRickIdentity(path, commit, { source: "cli" });
    console.log(JSON.stringify({ wrote: path, identity: id }, null, 2));
    process.exit(0);
  }

  const result = verifyDiscordRickVersion({
    identityRoot: arg("--identity-root"),
    identityPath: arg("--identity-path"),
    expectedCommit: arg("--expected-commit"),
  });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 2);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
