/**
 * Smoke: buyer supervisor CLI + library (temp proof dir).
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const dir = mkdtempSync(path.join(tmpdir(), "rick-buyer-review-smoke-"));
try {
  const batchJson = path.join(
    process.cwd(),
    "rick/income/etsy-digital/reviews/batch-001-listings.json",
  );
  const cli = spawnSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "scripts/rick-supervisor-buyer-review.mts",
      "--batch-json",
      batchJson,
      "--proof-dir",
      dir,
      "--fixture",
      "--copy-only",
    ],
    { encoding: "utf8", cwd: process.cwd() },
  );
  if (cli.status !== 0) {
    console.error(cli.stdout);
    console.error(cli.stderr);
    throw new Error(`CLI exit ${cli.status}`);
  }
  if (!/OK: buyer supervisor batch APPROVE/.test(cli.stdout)) {
    throw new Error("batch APPROVE line missing");
  }
  const proof = readFileSync(
    path.join(dir, "undated-weekly-planner-a4", "buyer-supervisor-review.json"),
    "utf8",
  );
  const parsed = JSON.parse(proof) as { verdict: string };
  if (parsed.verdict !== "APPROVE") {
    throw new Error(`expected APPROVE got ${parsed.verdict}`);
  }
  // Without a product folder the same listings must NOT be approved (listing text is not a product).
  const noProduct = spawnSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "scripts/rick-supervisor-buyer-review.mts", "--batch-json", batchJson, "--fixture"],
    { encoding: "utf8", cwd: process.cwd() },
  );
  if (noProduct.status === 0 || /OK: buyer supervisor batch APPROVE/.test(noProduct.stdout)) {
    throw new Error("listing without a product folder was approved");
  }
  // The real flow: build the three Etsy products, then the review OPENS those files (--products-root) and approves from them.
  const productsDir = path.join(dir, "products");
  const build = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/lib/rick-etsy-products/cli.ts", productsDir], { encoding: "utf8", cwd: process.cwd() });
  if (build.status !== 0 || !/ETSY_PRODUCTS=PASS/.test(build.stdout)) {
    console.error(build.stdout, build.stderr);
    throw new Error("the Etsy products did not build and pass their bar");
  }
  const real = spawnSync(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "scripts/rick-supervisor-buyer-review.mts", "--batch-json", batchJson, "--products-root", productsDir, "--fixture"],
    { encoding: "utf8", cwd: process.cwd() },
  );
  if (real.status !== 0 || (real.stdout.match(/verdict=APPROVE/g) ?? []).length !== 3) {
    console.error(real.stdout, real.stderr);
    throw new Error("the review did not approve the three listings from the built product files");
  }
  const tests = spawnSync(
    process.execPath,
    [
      "node_modules/tsx/dist/cli.mjs",
      "--test",
      "src/lib/rick-supervisor-buyer-review/evaluate.test.ts",
      "src/lib/rick-supervisor-buyer-review/real-files.test.ts",
      "src/lib/rick-etsy-products/etsy-products.test.ts",
    ],
    { encoding: "utf8", cwd: process.cwd() },
  );
  if (tests.status !== 0) {
    console.error(tests.stdout);
    console.error(tests.stderr);
    throw new Error(`tests exit ${tests.status}`);
  }
  console.log("ok buyer-supervisor-review smoke");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
