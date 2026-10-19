#!/usr/bin/env -S npx tsx
/**
 * License check for a PACKAGED copy of Rick that is meant to be sold or hosted for others (Michael, 2026-10-19).
 *   npx tsx scripts/rick-license-check-package.mts <folder>
 * Fails (exit 1) when ANY Rick Studio or FFmpeg file, folder or declared dependency is inside the folder, when the folder cannot be read, or when a package.json cannot be parsed.
 * Prints SELLABLE_LICENSE_CHECK=PASS or SELLABLE_LICENSE_CHECK=FAIL and one line per violation.
 */
import fs from "node:fs";
import path from "node:path";
import { checkSellablePackage, scanPackagedFolder } from "../src/lib/rick-asset-library/sellable-package";

const folder = process.argv[2];
if (!folder) {
  console.log("SELLABLE_LICENSE_CHECK=FAIL no folder given (usage: rick-license-check-package.mts <folder>)");
  process.exit(1);
}
const root = path.resolve(folder);
let scanned;
try {
  if (!fs.statSync(root).isDirectory()) throw new Error("not a folder");
  scanned = scanPackagedFolder(root);
} catch (error) {
  console.log(`SELLABLE_LICENSE_CHECK=FAIL cannot read ${root}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const violations = checkSellablePackage({ files: scanned.files, dependencies: scanned.dependencies });
for (const v of violations.slice(0, 50)) console.log(`VIOLATION ${v.rule}: ${v.path} - ${v.why}`);
if (violations.length > 50) console.log(`... and ${violations.length - 50} more`);
for (const bad of scanned.unreadable) console.log(`UNREADABLE ${bad} (a package.json that cannot be parsed fails the check)`);
if (violations.length || scanned.unreadable.length) {
  console.log(`SELLABLE_LICENSE_CHECK=FAIL ${violations.length} violation(s), ${scanned.unreadable.length} unreadable (${scanned.files.length} paths checked)`);
  process.exit(1);
}
console.log(`SELLABLE_LICENSE_CHECK=PASS (${scanned.files.length} paths, ${scanned.dependencies.length} dependencies checked)`);
