#!/usr/bin/env npx tsx
import { registrationSmoke } from "./_registration-ordinary-smoke";
registrationSmoke(
  "rick-agent-collaboration-stage1",
  "AGENT COLLABORATION STAGE 1",
).catch((e) => {
  console.error(e);
  process.exit(1);
});
