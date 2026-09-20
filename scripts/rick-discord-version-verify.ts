#!/usr/bin/env npx tsx
/**
 * Discord Rick version verify CLI — fail-closed, no auto-update.
 *
 * Verify (read-only):
 *   npx tsx scripts/rick-discord-version-verify.ts --identity-root <dir> --expected-commit <sha>
 *   npx tsx scripts/rick-discord-version-verify.ts --identity-root <dir> --from-manifest
 *
 * Install pending identity only (NOT CURRENT):
 *   npx tsx scripts/rick-discord-version-verify.ts --write-installed --identity-root <dir> --commit <sha>
 *
 * Promote CURRENT requires verification evidence JSON (future live activation):
 *   npx tsx scripts/rick-discord-version-verify.ts --promote-current --identity-root <dir> --evidence-file <path>
 *
 * Blind CURRENT stamp is refused.
 */
import fs from "node:fs";
import {
  verifyDiscordRickVersion,
  writeDiscordRickIdentityInstalled,
  promoteDiscordRickIdentityCurrent,
  discordRickIdentityPath,
  type DiscordGatewayVerificationEvidence,
} from "../src/lib/rick-canonical-repo-runtime";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i === -1) return undefined;
  return process.argv[i + 1];
}

function has(name: string): boolean {
  return process.argv.includes(name);
}

async function main() {
  if (has("--write-identity")) {
    console.error(
      "REFUSE: BLIND_CURRENT_STAMP_ALLOWED=NO — use --write-installed (pending) or --promote-current with evidence",
    );
    process.exit(2);
  }

  if (has("--write-installed")) {
    const root = arg("--identity-root");
    const commit = arg("--commit");
    if (!root || !commit) {
      console.error(
        "REFUSE: --write-installed requires --identity-root and --commit",
      );
      process.exit(2);
    }
    const path = discordRickIdentityPath(root);
    const id = writeDiscordRickIdentityInstalled(path, commit, {
      source: "cli_write_installed",
      identityRoot: root,
    });
    console.log(
      JSON.stringify(
        {
          wrote: path,
          activationState: id.activationState,
          isCurrent: false,
          identity: id,
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }

  if (has("--promote-current")) {
    const root = arg("--identity-root");
    const evidenceFile = arg("--evidence-file");
    const expected = arg("--expected-commit");
    if (!root || !evidenceFile) {
      console.error(
        "REFUSE: --promote-current requires --identity-root and --evidence-file",
      );
      process.exit(2);
    }
    if (!fs.existsSync(evidenceFile)) {
      console.error("REFUSE: evidence file missing");
      process.exit(2);
    }
    const evidence = JSON.parse(
      fs.readFileSync(evidenceFile, "utf8"),
    ) as DiscordGatewayVerificationEvidence;
    const path = discordRickIdentityPath(root);
    const id = promoteDiscordRickIdentityCurrent(path, evidence, {
      expectedCommit: expected,
    });
    console.log(
      JSON.stringify(
        {
          wrote: path,
          activationState: id.activationState,
          isCurrent: true,
          identity: id,
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }

  const identityRoot = arg("--identity-root");
  const fromManifest = has("--from-manifest");
  const result = verifyDiscordRickVersion({
    identityRoot,
    identityPath: arg("--identity-path"),
    expectedCommit: arg("--expected-commit"),
    manifestRoot: fromManifest ? identityRoot : arg("--manifest-root"),
    disallowGitFallback: has("--no-git") || fromManifest,
  });
  console.log(JSON.stringify(result, null, 2));
  // Exit 0 only for CURRENT; PENDING exits 3; FAIL_CLOSED exits 2
  if (result.state === "CURRENT" && result.ok) process.exit(0);
  if (result.state === "INSTALLED_PENDING_VERIFICATION") process.exit(3);
  process.exit(2);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
