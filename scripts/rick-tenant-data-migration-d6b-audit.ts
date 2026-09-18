#!/usr/bin/env npx tsx
import { auditD6BScope } from "@/lib/rick-tenant-data-migration";

const report = auditD6BScope();
console.log(JSON.stringify(report, null, 2));
if (!report.ok) {
  console.error("AUDIT_FAIL");
  process.exit(1);
}
console.log("D6B_AUDIT=PASS");
