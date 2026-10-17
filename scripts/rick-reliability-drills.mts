/**
 * Fire drills for the reliability plan (Fix 6). Sandboxed: nothing here touches the live loop.
 *   npx tsx scripts/rick-reliability-drills.mts --all        run all five
 *   npx tsx scripts/rick-reliability-drills.mts --drill 2    one drill
 *   npx tsx scripts/rick-reliability-drills.mts --random     one random drill that needs no Windows (what the weekly run does)
 *   ... --record <hermesHome>   also write the result for the morning summary (the doctor's weekly run uses this)
 */
import { DRILLS, PURE_DRILLS, recordDrill } from "../src/lib/rick-loop-doctor/drills";

const argv = process.argv.slice(2);
const pick = argv.includes("--random") ? [PURE_DRILLS[Math.floor(Math.random() * PURE_DRILLS.length)]] : argv.includes("--drill") ? [DRILLS[Number(argv[argv.indexOf("--drill") + 1]) - 1]] : DRILLS;
let failed = 0;
for (const drill of pick) {
  if (!drill) {
    console.error("no such drill");
    process.exit(2);
  }
  const r = await drill();
  console.log(`${r.skipped ? "SKIP" : r.pass ? "PASS" : "FAIL"}  drill ${r.id}: ${r.name}`);
  for (const c of r.checks) console.log(`   ${c.ok ? "ok  " : "FAIL"} ${c.what}`);
  if (argv.includes("--record")) recordDrill(argv[argv.indexOf("--record") + 1], r);
  if (!r.pass) failed += 1;
}
process.exit(failed ? 1 : 0);
