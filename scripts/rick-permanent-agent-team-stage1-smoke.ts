#!/usr/bin/env npx tsx
import { registrationSmoke } from "./_registration-ordinary-smoke";
registrationSmoke(
  "rick-permanent-agent-team-stage1",
  "PERMANENT AGENT TEAM STAGE 1",
).catch((e) => {
  console.error(e);
  process.exit(1);
});
