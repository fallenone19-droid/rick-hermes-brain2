
test("Health counts the training examples saved for Rick's own model", async () => {
  const { mkdirSync: mk, writeFileSync: wr } = await import("node:fs");
  const h = home();
  mk(path.join(h, "rick-training-dataset", "good"), { recursive: true });
  mk(path.join(h, "rick-training-dataset", "negative"), { recursive: true });
  wr(path.join(h, "rick-training-dataset", "good", "pr-1.json"), "{}");
  wr(path.join(h, "rick-training-dataset", "good", "pr-2.json"), "{}");
  wr(path.join(h, "rick-training-dataset", "negative", "pr-3.json"), "{}");
  const { readTrainingDatasetSize } = await import("../lib/report-card-health.js");
  assert.deepEqual({ ...readTrainingDatasetSize({ HERMES_HOME: h }), kb: 0 }, { good: 2, negative: 1, kb: 0 });
  assert.match(renderReportCardHtml(readReportCard({ HERMES_HOME: h })), /2 good and 1 negative examples/);
});

test("the Roadmap says honestly when work is done but graded D or F", async () => {
  const { renderRoadmapListBody } = await import("../lib/roadmap-list.js");
  const html = renderRoadmapListBody({ list: { rows: [], pending: [], rejected: [], done: [
    { id: "a", item: "income-x", title: "Product X", grade: "F", improve: "Improve: Michael denied it once." },
    { id: "b", item: "loop-y", title: "Loop Y", grade: "A", improve: "Improve: nothing stands out." },
    { id: "c", item: "z", title: "Z", grade: null, improve: null },
  ] }, csrf: "t" });
  assert.match(html, /Done, but graded F/);
  assert.match(html, /Michael denied it once/);
  assert.match(html, /Graded A/);
  assert.doesNotMatch(html, /Done, but graded A/);
});
