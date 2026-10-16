/**
 * Build the three Etsy products into a folder and print whether each meets the buyer bar.
 *   npx tsx src/lib/rick-etsy-products/cli.ts <output folder>
 * Nothing is listed, uploaded or published.
 */
import path from "node:path";
import { buildEtsyProducts } from "./build";

const out = process.argv[2];
if (!out) {
  console.error("Usage: npx tsx src/lib/rick-etsy-products/cli.ts <output folder>");
  process.exit(1);
}
void buildEtsyProducts(path.resolve(out)).then((run) => {
  for (const p of run.products) console.log(`${p.bar.pass ? "PASS" : "FAIL"}  ${p.key}: ${p.bar.detail}`);
  console.log(run.ok ? "ETSY_PRODUCTS=PASS" : "ETSY_PRODUCTS=FAIL");
  process.exit(run.ok ? 0 : 1);
});
