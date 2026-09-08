import { ensureCanonicalRoadmap } from "../src/lib/rick-dev-orchestrator/roadmap";
import { ensureScorecard } from "../src/lib/rick-dev-orchestrator/scorecard";
import {
  buildCheckpoint,
  writeHumanCheckpoint,
} from "../src/lib/rick-dev-orchestrator/checkpoint";

async function main() {
  const roadmap = await ensureCanonicalRoadmap(true);
  const scorecard = await ensureScorecard();
  await writeHumanCheckpoint(
    buildCheckpoint({ roadmap, scorecard, lastRun: null }),
  );
  console.log("seeded", roadmap.currentStageId);
}

main();
