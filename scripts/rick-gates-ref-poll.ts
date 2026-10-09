#!/usr/bin/env npx tsx
/**
 * PC poll CLI: list refs/rick-gates/*, fetch+verify+materialize new gates.
 * Prints AUTO_DISPATCH_NEEDED=YES when any gate was newly materialized OR any
 * PENDING PR_MERGE gate in Hermes still has discord_message_id=null (retry).
 *
 * RICK_GATES_REF_POLL_V1=YES
 * NOTIFICATION_ONLY=YES
 * HOURLY_UNATTENDED_POLLING=OFF
 */
import {
  pollRickGatesRefs,
  RICK_GATES_POLL_INTERVAL_MINUTES,
  RICK_GATES_REF_PREFIX,
} from "../src/lib/rick-discord-human-gate/gate-ref-transport";

async function main(): Promise<void> {
  const repoDir = process.argv[2] || process.cwd();
  const hermesHome =
    process.env.HERMES_HOME ||
    (process.env.LOCALAPPDATA
      ? `${process.env.LOCALAPPDATA.replace(/\\/g, "/")}/hermes`
      : undefined);

  console.log("RICK_GATES_REF_POLL_V1=YES");
  console.log("NOTIFICATION_ONLY=YES");
  console.log("HOURLY_UNATTENDED_POLLING=OFF");
  console.log(`RICK_GATES_REF_PREFIX=${RICK_GATES_REF_PREFIX}`);
  console.log(
    `RICK_GATES_POLL_INTERVAL_MINUTES=${RICK_GATES_POLL_INTERVAL_MINUTES}`,
  );
  console.log(`REPO_DIR=${repoDir}`);
  if (hermesHome) console.log(`HERMES_HOME=${hermesHome}`);

  const result = pollRickGatesRefs({
    repoDir,
    hermesHome,
  });

  console.log(
    JSON.stringify({
      ok: result.ok,
      listed: result.listed,
      materialized: result.materialized,
      skipped: result.skipped,
      superseded: result.superseded,
      pendingUndispatched: result.pendingUndispatched,
      dispatchNeeded: result.dispatchNeeded,
      failed: result.failed,
      detail: result.detail || null,
    }),
  );

  if (result.superseded.length > 0) {
    console.log(`GATES_SUPERSEDED=${result.superseded.join(",")}`);
  }
  if (result.pendingUndispatched.length > 0) {
    console.log(
      `PENDING_UNDISPATCHED=${result.pendingUndispatched.join(",")}`,
    );
  }
  // Retry: newly materialized OR already-local PENDING with no discord_message_id.
  if (result.dispatchNeeded.length > 0) {
    console.log("AUTO_DISPATCH_NEEDED=YES");
    console.log(`AUTO_DISPATCH_GATES=${result.dispatchNeeded.join(",")}`);
  } else {
    console.log("AUTO_DISPATCH_NEEDED=NO");
  }

  if (!result.ok && result.failed.length > 0) {
    process.exitCode = 2;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
