/**
 * Prints where the Inspector's API-credit use stands (never the key).
 * Usage: npx tsx scripts/rick-inspector-credits.mts [hermesHome] [--test-call]
 * --test-call makes ONE cheap call with the key alone (no login) to prove it works; it costs a few cents and counts toward the spend.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { SIGNINS_FILE, cycleSpend, inspectorAuthFromHome, readApiSettings, readKeyState, readSpend, signInLine } from "../src/lib/rick-inspector/api-credits";
import type { SignIn } from "../src/lib/rick-inspector/api-credits";
import { testApiKeyCall } from "../src/lib/rick-inspector/runner";

const args = process.argv.slice(2);
const home = args.find((a) => !a.startsWith("--")) || process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const settings = readApiSettings(home);
const choice = inspectorAuthFromHome(home);
console.log(settings.enabled ? choice.line ?? "Inspector API credits: on" : "Inspector API credits: off (the login is used)");
console.log(`next grading signs in with: ${choice.use === "api" ? "the API key" : "the Max plan login"}`);
const spend = cycleSpend(readSpend(home).rows, new Date(), settings.cycleStartsOn);
console.log(`this credit cycle (renews on day ${settings.cycleStartsOn}): $${spend.usd.toFixed(2)} of $${settings.monthlyBudgetUsd}, ${spend.calls} calls`);
// The last five gradings and which sign-in each used.
try {
  const rows = readFileSync(path.join(home, SIGNINS_FILE), "utf8").split("\n").filter(Boolean).slice(-5);
  if (rows.length) console.log(`last ${rows.length} gradings:\n${rows.map((l) => `  ${signInLine(JSON.parse(l) as SignIn)}`).join("\n")}`);
} catch {
  console.log("no gradings recorded yet");
}
const ks = readKeyState(home);
if (ks) console.log(`key state: ${ks.state} since ${ks.at}`);
if (args.includes("--test-call")) {
  const r = await testApiKeyCall(home);
  console.log(r.ok ? `TEST CALL OK: ${r.detail}${r.costUsd ? ` ($${r.costUsd.toFixed(4)})` : ""}` : `TEST CALL FAILED: ${r.detail}`);
  process.exit(r.ok ? 0 : 1);
}
