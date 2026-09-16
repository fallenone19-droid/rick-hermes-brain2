#!/usr/bin/env npx tsx
import { registrationSmoke } from "./_registration-ordinary-smoke";
registrationSmoke(
  "rick-control-center-stage3-task-command-live-execution",
  "CONTROL CENTER STAGE 3",
).catch((e) => {
  console.error(e);
  process.exit(1);
});
