import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import test from "node:test";
import { REFERENCE_AREAS, parseReferences, validateAllReferences, validateReference } from "./references";

const vault = path.resolve(__dirname, "..", "..", "..", "RickVault");
const good = (n = 16) => `# References: x\n\nLinks and Rick's own short notes only.\n\n## Rules for this library\n- a\n\n## Section\n${Array.from({ length: n }, (_, i) => `- [T${i}](https://example.com/${i}) (documentation). A short note long enough to count.`).join("\n")}\n\n## License ledger (code, assets and tools)\n| Item | Link | What | License | May be copied or used by Rick |\n|---|---|---|---|---|\n`;

test("the security library is wired into the checks", () => {
  assert.deepEqual([...REFERENCE_AREAS], ["coding", "websites", "apps", "books", "video", "games", "security"]);
});

test("the real libraries pass: https links, short notes, no duplicates, a license row for every code, asset and tool", () => {
  assert.deepEqual(validateAllReferences(vault), []);
  for (const a of REFERENCE_AREAS) {
    const { entries } = parseReferences(fs.readFileSync(path.join(vault, "07 Knowledge", "References", `${a}.md`), "utf8"));
    assert.ok(entries.length >= 15, `${a} has ${entries.length}`);
  }
});

test("the check catches each way a library can go wrong", () => {
  assert.deepEqual(validateReference("x", good()), []);
  assert.match(validateReference("x", good(3)).join("|"), /only 3 references/);
  assert.match(validateReference("x", good().replace("https://example.com/1)", "http://example.com/1)")).join("|"), /not an https link/);
  assert.match(validateReference("x", good().replace("https://example.com/2)", "https://example.com/1)")).join("|"), /listed twice/);
  assert.match(validateReference("x", good().replace("A short note long enough to count.", "x".repeat(500))).join("|"), /over 420 characters/);
  const withCode = good() + "\n- [Lib](https://example.com/lib) (code to read). Reads well enough to learn from.\n";
  assert.match(validateReference("x", good().replace("## License ledger", "- [Lib](https://example.com/lib) (code to read). Reads well enough to learn from.\n\n## License ledger")).join("|"), /no license row/);
  const row = (lic: string, use: string) => good().replace("## License ledger", "- [Lib](https://example.com/lib) (code to read). Reads well enough to learn from.\n\n## License ledger") + `| Lib | https://example.com/lib | code to read | ${lic} | ${use} |\n`;
  assert.deepEqual(validateReference("x", row("MIT", "yes")), []);
  assert.match(validateReference("x", row("GPL-3.0", "yes")).join("|"), /does not allow/);
  assert.deepEqual(validateReference("x", row("GPL-3.0 (NOT allowed)", "NO")), []);
  assert.match(validateReference("x", row("GPL-3.0 (NOT allowed)", "yes")).join("|"), /use column is not NO/);
  assert.match(validateReference("x", row("Proprietary", "yes")).join("|"), /not one the rule lists/);
  assert.ok(withCode.length > 0);
});

test("the security library keeps its safety rules: authorization first, knowledge and defense only, labs only, and it says deep learning has not started", () => {
  const md = fs.readFileSync(path.join(vault, "07 Knowledge", "References", "security.md"), "utf8");
  assert.match(md, /\*\*Authorization first, always\.\*\*/);
  assert.match(md, /does not own or has not authorized in writing/);
  assert.match(md, /\*\*Knowledge and defense, not weapons\.\*\*/);
  assert.match(md, /deliberately vulnerable labs/);
  assert.match(md, /Nothing here has been studied by Rick yet/);
  const { ledger } = parseReferences(md);
  for (const row of ledger.filter((r) => /NOT allowed/.test(r.license))) assert.equal(row.use, "NO", `${row.item} is not allowed so it is not used`);
});
