import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { buildCards } from "./build";
import { belowC, gradeCard, rollupByArea, type CardFacts, type Grade } from "./grade";
import { parseInspections, readInspections, writeInspections, type WorkInspection } from "./inspections";
import { planLandings } from "./pipeline";
import { buildExample, looksUnsafe, scrub } from "./training";

const facts = (over: Partial<CardFacts> = {}): CardFacts => ({ pr: 100, roadmapItem: "income-x", branch: "cursor/x", area: "income", supervisorApprovedFirstTry: true, gateRefusals: 0, gatesMade: 1, staleGates: 0, michaelDenied: false, minutesToLand: 30, medianMinutesToLand: 60, workerAttempts: 1, followUpFixPr: null, landedAt: "2026-10-15T00:00:00Z", ...over });
const insp = (pr: number, grade: Grade, pattern = "label-only PDF"): WorkInspection => ({ pr, grade, pattern, source: "audit-2026-10-16" });

describe("the grade is the grade of the WORK", () => {
  it("label-only work that sailed through approval first try is NOT an A; it is the inspector's F", () => {
    const smooth = facts({ inspection: { grade: "F", pattern: "label-only PDF, soft quality gate", source: "audit" } });
    const c = gradeCard(smooth);
    assert.equal(c.grade, "F");
    assert.equal(c.basis, "work");
    assert.equal(c.processScore, 100, "the paperwork was perfect and that is shown beside the grade, not instead of it");
    assert.match(c.improve, /label-only PDF/);
    assert.equal(belowC(c), true);
  });

  it("good work that hit three rebase conflicts is not punished as bad work", () => {
    const c = gradeCard(facts({ gateRefusals: 3, staleGates: 2, inspection: { grade: "B", pattern: "clean", source: "audit" } }));
    assert.equal(c.grade, "B");
    assert.equal(belowC(c), false);
    assert.ok((c.processScore ?? 100) < 75, "the messy paperwork still shows");
  });

  it("with no inspection the grade is provisional, and rebase conflicts alone can never send work back", () => {
    const c = gradeCard(facts({ gateRefusals: 3, staleGates: 3 }));
    assert.equal(c.basis, "process_only");
    assert.match(c.didWell, /provisional/);
    assert.equal(belowC(c), false);
  });

  it("a real quality signal without an inspection still counts: Michael denied it and a fix followed", () => {
    assert.equal(belowC(gradeCard(facts({ michaelDenied: true, followUpFixPr: 105 }))), true);
  });
});

describe("it reproduces the audit on the real PRs the earlier version got wrong", () => {
  const gates = (pr: number, item: string) => [{ pr_number: pr, roadmap_item: item, branch: "cursor/x", status: "CONSUMED", created_at: "2026-10-15T10:00:00Z", consumed_at: "2026-10-15T10:20:00Z" }];
  const audited: Array<[number, Grade]> = [[606, "F"], [608, "F"], [630, "D"], [627, "D"], [618, "D"], [603, "B"], [592, "F"], [632, "C"]];
  it("606, 608, 630, 627, 618, 592 are D/F and 603 is a B, whatever the paperwork looked like", () => {
    const cards = buildCards({
      gates: audited.flatMap(([pr]) => gates(pr, `item-${pr}`)),
      logLines: [],
      attemptsByItem: new Map(),
      commits: [],
      inspections: new Map(audited.map(([pr, g]) => [pr, insp(pr, g)])),
    });
    const grade = (pr: number) => cards.find((c) => c.pr === pr)!.grade;
    for (const [pr, g] of audited) assert.equal(grade(pr), g, `PR ${pr}`);
    assert.equal(belowC(cards.find((c) => c.pr === 603)!), false, "603 is a B and must not be reopened (it was a D under the process grade)");
    assert.equal(belowC(cards.find((c) => c.pr === 606)!), true);
  });

  it("the area rollup counts how many cards were actually inspected", () => {
    const cards = [gradeCard(facts({ pr: 1, inspection: { grade: "A", pattern: "clean", source: "x" } })), gradeCard(facts({ pr: 2 }))];
    const r = rollupByArea(cards)[0];
    assert.equal(r.count, 2);
    assert.equal(r.inspected, 1);
  });

  it("the committed audit file covers the audited PRs with valid grades", () => {
    const raw = JSON.parse(fs.readFileSync(new URL("../../../rick/quality/audit-2026-10-16-grades.json", import.meta.url), "utf8"));
    const rows = parseInspections(raw, "audit-2026-10-16");
    assert.ok(rows.length >= 120);
    const by = new Map(rows.map((r) => [r.pr, r.grade]));
    assert.equal(by.get(606), "F");
    assert.equal(by.get(603), "B");
    assert.equal(by.get(541), "A");
    assert.equal(by.get(651), "D");
    assert.equal(rows.length, raw.grades.length, "no row was dropped as invalid");
  });
});

describe("only inspected, passing work is good training data", () => {
  const card = (g: Grade | null) => gradeCard(facts({ inspection: g ? { grade: g, pattern: "p", source: "audit" } : null }));
  const ex = (c: ReturnType<typeof card>) => buildExample({ card: c, title: "t", prDescription: "## Summary\n\nDoes it.", changedFiles: ["a.ts"], supervisorVerdict: "APPROVE" });
  it("A is gold, B is good, C/D/F are negative, uninspected is negative", () => {
    const get = (g: Grade | null) => { const r = ex(card(g)); assert.ok(r.ok); return (r as { example: { label: string; gold: boolean; gradeBasis: string } }).example; };
    assert.deepEqual([get("A").label, get("A").gold], ["good", true]);
    assert.deepEqual([get("B").label, get("B").gold], ["good", false]);
    for (const g of ["C", "D", "F"] as Grade[]) assert.equal(get(g).label, "negative");
    assert.equal(get(null).label, "negative");
    assert.equal(get(null).gradeBasis, "process_only");
  });
});

describe("the scrub fails closed on shapes it used to save raw", () => {
  // Built at run time so this file never holds a key-shaped string.
  const a = (n: number, c = "a") => c.repeat(n);
  const cases: Record<string, string> = {
    aws_secret: "aws_secret_access_key = " + "wJalrXUtnFEMI/K7MDENG/bPxRfiCY" + "EXAMPLEKEY",
    jwt: "token eyJ" + a(12) + ".eyJ" + a(12) + "." + a(12),
    hex32: "id " + "0123456789abcdef".repeat(2),
    stripe: "sk_live_" + a(24),
    huggingface: "hf_" + a(34),
    discord_webhook: "https://discord.com/api/webhooks/" + "1".repeat(18) + "/" + a(30),
    base64: "blob " + Buffer.from("secret-material-" + a(40)).toString("base64"),
    password_phrase: "the password is hunter2hunter2",
    ipv6: "host 2001:0db8:0000:0000:0000:8a2e:0370:7334",
  };
  for (const [name, text] of Object.entries(cases)) {
    it(`${name}: scrubbed away or the example is refused, never saved raw`, () => {
      const out = scrub(text);
      const r = buildExample({ card: gradeCard(facts()), title: text, prDescription: `## Summary\n\n${text}`, changedFiles: [text], supervisorVerdict: "APPROVE" });
      const leaked = JSON.stringify(r).includes(text.split(" ").slice(-1)[0]);
      assert.ok(!r.ok || (!leaked && !looksUnsafe(JSON.stringify(r.example))), `${name} was saved raw`);
      assert.ok(out !== text || !r.ok, `${name} was not changed by the scrub and still saved`);
    });
  }
  it("the final check uses the same key scanner as the gate (a key shape with no digit and under 40 characters)", () => {
    assert.equal(looksUnsafe("note sk-proj-" + "a".repeat(22)), true);
    assert.equal(looksUnsafe("a plain sentence with no key"), false);
  });
  it("ordinary text is saved", () => {
    const r = buildExample({ card: gradeCard(facts()), title: "Add the report page", prDescription: "## Summary\n\nAdds a page that lists the grades by area.", changedFiles: ["src/lib/x.ts"], supervisorVerdict: "APPROVE" });
    assert.ok(r.ok);
  });
});

describe("inspections are stored and re-grade old process-only cards without reopening history", () => {
  it("write then read round-trips and a newer inspection of the same PR wins", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-insp-"));
    try {
      writeInspections(dir, [insp(5, "D")]);
      writeInspections(dir, [{ ...insp(5, "B"), source: "inspector" }, insp(6, "A")]);
      const m = readInspections(dir);
      assert.equal(m.get(5)?.grade, "B");
      assert.equal(m.get(5)?.source, "inspector");
      assert.equal(m.get(6)?.grade, "A");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  const plan = (over: Record<string, unknown>) =>
    planLandings({
      gates: [{ pr_number: 10, roadmap_item: "income-x", branch: "cursor/x", status: "CONSUMED", created_at: "2026-10-10T10:00:00Z", consumed_at: "2026-10-10T11:00:00Z", supervisor_verdict: "APPROVE", changed_files: ["a.ts"] }],
      logLines: [],
      attemptsByItem: new Map(),
      commits: [],
      storedPrs: new Set<number>(),
      tasks: [{ task_id: "rt_1", roadmap_item: "income-x", title: "Make it", state: "DONE", quality_redos: 0, last_error: null }],
      describe: () => "## Summary\n\nDoes the thing.",
      allowReopen: true,
      ...over,
    } as never);

  it("a NEW landing the inspector grades D reopens its task", () => {
    const p = plan({ inspections: new Map([[10, { ...insp(10, "D"), source: "inspector" }]]) });
    assert.equal(p.quality.length, 1);
    assert.match((p.quality[0] as { notes: string }).notes, /the inspector ran and opened the work and found: label-only PDF/);
  });

  it("a NEW landing graded B does not reopen", () => {
    assert.equal(plan({ inspections: new Map([[10, insp(10, "B")]]) }).quality.length, 0);
  });

  it("an OLD stored card re-graded from the audit is updated but never reopens history", () => {
    const p = plan({ storedPrs: new Set([10]), storedWorkPrs: new Set<number>(), inspections: new Map([[10, insp(10, "F")]]) });
    assert.equal(p.newCards.length, 1, "the process-only card is re-graded");
    assert.equal(p.newCards[0].grade, "F");
    assert.equal(p.quality.length, 0, "history is not reopened by the audit seed");
  });

  it("a card already graded on the work is not re-graded again", () => {
    const p = plan({ storedPrs: new Set([10]), storedWorkPrs: new Set([10]), inspections: new Map([[10, insp(10, "F")]]) });
    assert.equal(p.newCards.length, 0);
  });
});
