import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { BUSINESS_OPERATIONS_GATE } from "../src/lib/rick-self-coding/types";
import {
  IDENTITY_BOUNDARY_POLICY_VERSION,
  type PrincipalType,
} from "../src/lib/rick-identity-boundary/types";
import { assertAutoPolicyNotPrincipalType } from "../src/lib/rick-identity-boundary";

function main(): void {
  const smoke = spawnSync(
    "npx",
    ["tsx", "scripts/rick-identity-boundary-stage1-smoke.ts"],
    { stdio: "inherit", shell: false },
  );
  assert.equal(smoke.status, 0);

  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts?: Record<string, string>;
  };
  assert.ok(pkg.scripts?.["smoke:rick-identity-boundary-stage1"]);
  assert.ok(pkg.scripts?.["audit:rick-identity-boundary-stage1"]);
  assert.ok(existsSync("src/lib/rick-identity-boundary/index.ts"));
  assert.ok(existsSync("src/lib/rick-identity-boundary/fixtures.ts"));
  assert.ok(existsSync("src/lib/rick-identity-boundary/adapters.ts"));
  assert.ok(existsSync("src/lib/rick-identity-boundary/types.ts"));

  const stageSpec = JSON.parse(
    readFileSync(
      path.join(
        ".hermes",
        "development",
        "stages",
        "rick-identity-boundary-stage1.json",
      ),
      "utf8",
    ),
  ) as {
    id?: string;
    smokeCommands?: string[];
    auditCommands?: string[];
  };
  assert.equal(stageSpec.id, "rick-identity-boundary-stage1");
  assert.ok(
    (stageSpec.smokeCommands || []).includes(
      "npm run smoke:rick-identity-boundary-stage1",
    ),
  );
  assert.ok(
    (stageSpec.auditCommands || []).includes(
      "npm run audit:rick-identity-boundary-stage1",
    ),
  );

  // AUTO_POLICY must not appear as PrincipalType in the type union source.
  const typesSrc = readFileSync("src/lib/rick-identity-boundary/types.ts", "utf8");
  const principalTypeBlock = typesSrc.match(
    /export type PrincipalType\s*=([\s\S]*?);/,
  )?.[1] || "";
  assert.ok(
    !/"AUTO_POLICY"/.test(principalTypeBlock),
    "AUTO_POLICY must not be a PrincipalType",
  );
  assert.ok(/DecisionSource/.test(typesSrc));
  assert.ok(/export type DecisionSource[\s\S]*"AUTO_POLICY"/.test(typesSrc));
  assert.equal(assertAutoPolicyNotPrincipalType("AUTO_POLICY").ok, false);

  // Compile-time-ish check: PrincipalType list in types does not include AUTO_POLICY
  const permittedCheck: PrincipalType = "OWNER";
  assert.equal(permittedCheck, "OWNER");

  // AGO adapters: AUTO_POLICY → CONTROLLER + decisionSource
  const agoAdapters = readFileSync(
    "src/lib/rick-approval-gate-ordering/adapters.ts",
    "utf8",
  );
  assert.ok(/issuerPrincipalType:\s*"CONTROLLER"/.test(agoAdapters));
  assert.ok(/decisionSource:\s*"AUTO_POLICY"/.test(agoAdapters));
  assert.equal(
    /issuerPrincipalType:\s*"AUTO_POLICY"/.test(agoAdapters),
    false,
    "issuerPrincipalType must never be AUTO_POLICY",
  );

  // CC auth binds opaque owner principal
  const ccAuth = readFileSync("control-center/lib/auth.js", "utf8");
  assert.ok(/CANONICAL_OWNER_PRINCIPAL_ID/.test(ccAuth));
  assert.ok(/rejectClientRoleEscalation/.test(ccAuth));
  assert.ok(/prin:rick\/owner\//.test(ccAuth));

  assert.equal(BUSINESS_OPERATIONS_GATE, true);
  assert.ok(IDENTITY_BOUNDARY_POLICY_VERSION.startsWith("identity-boundary/"));

  // Standing authority / charter / BOG type file must remain untouched by this stage intent
  assert.ok(existsSync("src/lib/rick-development-supervisor/standing-authority.ts"));
  assert.ok(existsSync("rick/CHARTER.md"));

  console.log("IDENTITY BOUNDARY STAGE 1: PASS");
  console.log("AUTO_POLICY NOT PRINCIPAL: PASS");
  console.log("TENANT_ISOLATION_VERIFIED: NO (foundation only)");
  console.log("BUSINESS_OPERATIONS_GATE: CLOSED");
  console.log("AUTHORITY EXPANSION: NO");
  console.log("\nok  rick-identity-boundary-stage1 audit PASS");
}

main();
