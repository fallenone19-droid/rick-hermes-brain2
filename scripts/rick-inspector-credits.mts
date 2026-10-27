/**
 * Prints where the Inspector's API-credit use stands (never the key).
 * Usage: npx tsx scripts/rick-inspector-credits.mts [hermesHome] [--test-call]
 * --test-call makes ONE cheap call with the key alone (no login) to prove it works; it costs a few cents and counts toward the spend.
 */
import { cycleSpend, inspectorAuthFromHome, readApiSettings, readKeyState, readSpend } from "../src/lib/rick-inspector/api-credits";
import { testApiKeyCall } from "../src/lib/rick-inspector/runner";

const args = process.argv.slice(2);
const home = args.find((a) => !a.startsWith("--")) || process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const settings = readApiSettings(home);
const choice = inspectorAuthFromHome(home);
console.log(settings.enabled ? choice.line ?? "Inspector API credits: on" : "Inspector API credits: off (the login is used)");
console.log(`next grading signs in with: ${choice.use === "api" ? "the API key" : "the Max plan login"}`);
const spend = cycleSpend(readSpend(home).rows, new Date(), settings.cycleStartsOn);
console.log(`this credit cycle (renews on day ${settings.cycleStartsOn}): $${spend.usd.toFixed(2)} of $${settings.monthlyBudgetUsd}, ${spend.calls} calls`);
const ks = readKeyState(home);
if (ks) console.log(`key state: ${ks.state} since ${ks.at}`);
if (args.includes("--test-call")) {
  const r = await testApiKeyCall(home);
  console.log(r.ok ? `TEST CALL OK: ${r.detail}${r.costUsd ? ` ($${r.costUsd.toFixed(4)})` : ""}` : `TEST CALL FAILED: ${r.detail}`);
  process.exit(r.ok ? 0 : 1);
}
