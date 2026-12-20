/**
 * Michael's password override for one failed Inspector verdict. Run it yourself in a terminal; it asks for the password there.
 *
 *   npx tsx scripts/rick-inspector-override.mts grant <pr> --reason "why this failed verdict should not block the pull request"
 *   npx tsx scripts/rick-inspector-override.mts revoke <pr>
 *   npx tsx scripts/rick-inspector-override.mts status <pr>
 *   npx tsx scripts/rick-inspector-override.mts set-password
 *
 * It only lets the CURRENT patch of that pull request past the Inspector for 24 hours. The Supervisor and your own Discord approval still
 * have to happen before anything lands. The password is read from the terminal (never an argument, never an environment variable) and
 * is stored nowhere: it unlocks the encrypted signing key in the Hermes folder, and the doctor checks each override against the public key on main.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { patchIdOf } from "../src/lib/rick-inspector/pass-cache";
import { OVERRIDE_PUBLIC_KEY_REL, grantOverride, overrideKeyState, pinnedOverridePublicKey, revokeOverride, setOverridePassword, validOverride } from "../src/lib/rick-inspector/override";

const hermes = process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const [cmd, prArg] = process.argv.slice(2);
const argv = process.argv.slice(2);
const flag = (name: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] ?? "" : "";
};

/** Hidden prompt. Refuses to run without a real terminal, so a script or an AI agent cannot feed it a password. */
async function askHidden(prompt: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error("OVERRIDE_REFUSED: this needs a real terminal; the password cannot be piped in.");
    process.exit(2);
  }
  process.stdout.write(prompt);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  return new Promise((resolve) => {
    let buf = "";
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n" || c === "\u0004") {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(buf);
          return;
        }
        if (c === "\u0003") {
          process.stdout.write("\n");
          process.exit(130);
        }
        if (c === "\u007f" || c === "\b") buf = buf.slice(0, -1);
        else buf += c;
      }
    };
    process.stdin.on("data", onData);
  });
}

function jobFor(pr: number): { headSha: string; repoDir: string; patchId: string | null } {
  const file = path.join(hermes, "rick-inspections", "jobs", `pr-${pr}.job.json`);
  let job: { headSha?: string; repoDir?: string };
  try {
    job = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    console.error(`OVERRIDE_REFUSED: no inspection job file for pull request ${pr}; run the gate once first so the doctor records which patch it judged.`);
    process.exit(2);
  }
  const headSha = String(job.headSha || "");
  const repoDir = String(job.repoDir || "");
  // The job file sits in the Hermes folder, which a worker can write: the head it names must be the pull request's real head on origin.
  const branch = String((job as { branch?: string }).branch || "");
  let originHead = "";
  try {
    execFileSync("git", ["-C", repoDir, "fetch", "-q", "origin", branch], { timeout: 60_000, stdio: "ignore" });
    originHead = execFileSync("git", ["-C", repoDir, "rev-parse", "FETCH_HEAD"], { encoding: "utf8", timeout: 20_000 }).trim();
  } catch {
    originHead = "";
  }
  if (!branch || !originHead || originHead !== headSha) {
    console.error(`OVERRIDE_REFUSED: HEAD_MISMATCH: the job file names ${headSha.slice(0, 10) || "no head"} but origin/${branch || "?"} is at ${originHead.slice(0, 10) || "unknown"}. Run the gate again so the doctor records the current head.`);
    process.exit(2);
  }
  return { headSha, repoDir, patchId: headSha && repoDir ? patchIdOf(repoDir, headSha) : null };
}

const pr = Number(prArg);
if (cmd === "set-password") {
  const state = overrideKeyState(hermes);
  if (state === "damaged") {
    console.error("OVERRIDE_REFUSED: KEY_FILE_DAMAGED: the override key file exists but cannot be read. It is not treated as unset.");
    process.exit(1);
  }
  const oldPassword = state === "ok" ? await askHidden("Current override password: ") : undefined;
  const a = await askHidden("New override password (12+ characters): ");
  const b = await askHidden("Again: ");
  if (a !== b) {
    console.error("OVERRIDE_REFUSED: the two entries differ.");
    process.exit(1);
  }
  const res = setOverridePassword(hermes, { oldPassword, newPassword: a });
  if (!res.ok) {
    console.error(`OVERRIDE_REFUSED: ${res.code}: ${res.detail}`);
    process.exit(1);
  }
  console.log("OVERRIDE_PASSWORD_SET. A new signing key was made. No override works until this public key is on main:");
  console.log(`Put this in ${OVERRIDE_PUBLIC_KEY_REL} through a pull request you approve:`);
  console.log(JSON.stringify({ publicKeyPem: res.publicKeyPem }, null, 1));
} else if ((cmd === "grant" || cmd === "revoke" || cmd === "status") && Number.isInteger(pr) && pr > 0) {
  if (cmd === "status") {
    const { patchId, repoDir } = jobFor(pr);
    const pinned = pinnedOverridePublicKey(repoDir);
    if (!pinned) console.log(`No public key on origin/main yet (${OVERRIDE_PUBLIC_KEY_REL}), so no override can be accepted.`);
    const r = validOverride(hermes, pr, patchId, pinned);
    console.log(r ? `OVERRIDE_ACTIVE until ${r.expiresAt}: ${r.reason}` : "NO_ACTIVE_OVERRIDE for the current patch");
  } else if (cmd === "revoke") {
    console.log(revokeOverride(hermes, pr) ? "OVERRIDE_REVOKED" : "NO_OVERRIDE_TO_REVOKE");
  } else {
    const reason = flag("reason");
    const { headSha, patchId } = jobFor(pr);
    console.log(`Pull request ${pr}, patch ${patchId ?? "unknown"} (head ${headSha.slice(0, 8)}). This lets it past a FAILED inspection for 24 hours.`);
    console.log("The Supervisor and your Discord approval are still required.");
    const password = await askHidden("Override password: ");
    const res = grantOverride({ hermesHome: hermes, pr, patchId, headSha, reason, password });
    if (!res.ok) {
      console.error(`OVERRIDE_REFUSED: ${res.code}: ${res.detail}`);
      process.exit(1);
    }
    console.log(`OVERRIDE_GRANTED until ${res.record.expiresAt}. Run the gate for pull request ${pr} again; a new commit voids it.`);
  }
} else {
  console.error("usage: grant <pr> --reason \"...\" | revoke <pr> | status <pr> | set-password");
  process.exit(2);
}
