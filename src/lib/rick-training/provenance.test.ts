/**
 * The provenance gate and the tool-use data path (rick/training): what may reach a real training run.
 * The gate tests need only Python; the tool-turn dry run needs the training venv (RICK_TRAIN_PYTHON) and skips without it.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../rick/training");
const VENV_PY = process.env.RICK_TRAIN_PYTHON || path.join(os.homedir(), "rick-train-venv", "bin", "python");
const hasTorch = fs.existsSync(VENV_PY) && spawnSync(VENV_PY, ["-c", "import torch, transformers, peft"], { encoding: "utf8" }).status === 0;
const py = (args: string[], bin = "python3") => spawnSync(bin, args, { encoding: "utf8", timeout: 240_000 });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "prov-"));

// A sentence of "repo prose" that must never appear in training text, and a trajectory builder.
const REPO_SENTENCE = "the inspector refuses any change whose break test does not fail when the guard is removed";
const traj = (o: Record<string, unknown> = {}) => ({
  status: "pass",
  sources: { prompt: "local-open-model", assistant: "local-open-model", tool_results: "objective-test-result", code: "local-open-model" },
  messages: [
    { role: "user", content: "Please make the tests in this little project pass again." },
    { role: "assistant", content: "", thinking: "look at the failing test first", tool_calls: [{ function: { name: "run_tests", arguments: {} } }] },
    { role: "tool", tool_name: "run_tests", content: JSON.stringify({ passed: 3, failed: 1, failures: [{ id: "t::a", expected: "4", got: "5" }] }) },
    { role: "assistant", content: "", tool_calls: [{ function: { name: "edit_file", arguments: { path: "lib/a.py", old: "+ 2", new: "+ 1" } } }] },
    { role: "tool", tool_name: "edit_file", content: JSON.stringify({ ok: true }) },
    { role: "assistant", content: "The suite passes now." },
  ],
  ...o,
});

function setup(lines: unknown[]) {
  const dir = tmp();
  const repo = path.join(dir, "repo");
  fs.mkdirSync(repo);
  fs.writeFileSync(path.join(repo, "NOTES.md"), `# Notes\n\n${REPO_SENTENCE}. More text follows here.\n`);
  fs.writeFileSync(path.join(repo, "a.py"), `# a comment that explains the rule about frozen test sets in detail\ndef f():\n    """Docstring that explains what the function returns to the caller."""\n    return 1\n`);
  const bl = path.join(dir, "blocklist.txt");
  assert.equal(py([path.join(KIT, "provenance.py"), "blocklist", "--repo", repo, "--out", bl]).status, 0);
  const input = path.join(dir, "traj.jsonl");
  fs.writeFileSync(input, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  const out = path.join(dir, "out");
  const run = py([path.join(KIT, "tooluse_data.py"), "--trajectories", input, "--blocklist", bl, "--out", out]);
  return { dir, bl, out, run };
}
const report = (out: string) => JSON.parse(fs.readFileSync(path.join(out, "tooluse-report.json"), "utf8"));

test("the gate keeps a clean passing trajectory and stamps the folder", () => {
  const { out, run } = setup([traj()]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const kept = fs.readFileSync(path.join(out, "sft.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(kept.length, 1);
  assert.equal(kept[0].messages.filter((m: { role: string }) => m.role === "tool").length, 2, "the tool turns are kept");
  assert.ok(fs.existsSync(path.join(out, "provenance.json")));
});

test("each rule drops its own case and names the reason: unknown source, missing source, repo text, a sentence as a tool result, a secret; a failing run is not read", () => {
  const bad = (name: string, t: Record<string, unknown>) => ({ name, t });
  const cases = [
    bad("source_not_allowed", traj({ sources: { prompt: "claude-code", assistant: "local-open-model" } })),
    bad("no_source_tags", traj({ sources: undefined })),
    bad("repeats_repo_text", traj({ messages: [{ role: "user", content: `Please explain this: ${REPO_SENTENCE}.` }, { role: "assistant", content: "Done." }] })),
    bad("tool_result_not_data", traj({ messages: [{ role: "user", content: "Fix the little project." }, { role: "assistant", content: "", tool_calls: [{ function: { name: "run_tests", arguments: {} } }] }, { role: "tool", tool_name: "run_tests", content: "All good, nothing is wrong here." }, { role: "assistant", content: "ok" }] })),
    bad("looks_like_secret_or_private_path", traj({ messages: [{ role: "user", content: "Please fix it, my key is " + ["sk", "abcdefghijklmnop123456"].join("-") }, { role: "assistant", content: "Done." }] })),
  ];
  const { out, run } = setup([traj(), ...cases.map((c) => c.t), traj({ status: "fail" })]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const r = report(out);
  assert.equal(r.kept, 1);
  assert.equal(r.skipped_not_passing, 1);
  for (const c of cases) assert.equal(r.dropped[c.name], 1, `${c.name} in ${JSON.stringify(r.dropped)}`);
});

test("the gate fails closed: a missing part tag, a secret in tool-call arguments or in thinking, and a bare list of tags are all dropped", () => {
  const key = ["sk", "abcdefghijklmnop123456"].join("-");
  const calls = (args: Record<string, unknown>, extra: Record<string, unknown> = {}) => [
    { role: "user", content: "Make the tests pass again." },
    { role: "assistant", content: "", ...extra, tool_calls: [{ function: { name: "edit_file", arguments: args } }] },
    { role: "tool", tool_name: "edit_file", content: JSON.stringify({ ok: true }) },
    { role: "assistant", content: "Done." },
  ];
  const cases = [
    { name: "missing_part_tag", t: traj({ sources: { prompt: "local-open-model", assistant: "local-open-model" } }) },
    { name: "missing_part_tag", t: traj({ sources: ["local-open-model"] }) },
    { name: "looks_like_secret_or_private_path", t: traj({ messages: calls({ path: "lib/a.py", new: `KEY = "${key}"` }) }) },
    { name: "looks_like_secret_or_private_path", t: traj({ messages: calls({ path: "lib/a.py" }, { thinking: `I will paste ${key} into the file` }) }) },
  ];
  const { out, run } = setup([traj(), ...cases.map((c) => c.t)]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const r = report(out);
  assert.equal(r.kept, 1);
  assert.equal(r.dropped.missing_part_tag, 2, JSON.stringify(r.dropped));
  assert.equal(r.dropped.looks_like_secret_or_private_path, 2, JSON.stringify(r.dropped));
});

test("a real training run refuses --critique-fix and --dpo-weight even on a stamped folder, because those files are never gated", () => {
  const { out } = setup([traj()]);
  fs.writeFileSync(path.join(out, "critique_fix.jsonl"), JSON.stringify({ messages: [{ role: "user", content: "x" }, { role: "assistant", content: "y" }] }) + "\n");
  const model = JSON.parse(fs.readFileSync(path.join(KIT, "BASE-MODELS.json"), "utf8")).models.find((m: { license: string }) => /apache|mit/i.test(m.license)).id;
  for (const flag of [["--critique-fix"], ["--dpo-weight", "0.1"]]) {
    const r = py([path.join(KIT, "train_lora.py"), "--base", model, "--data", out, "--out", path.join(tmp(), "o"), ...flag]);
    assert.equal(r.status, 3, r.stdout + r.stderr);
    assert.match(r.stdout, /TRAIN_REFUSED --critique-fix and --dpo-weight read files the provenance gate does not check/);
  }
});

test("a non-string tag and repo text inside a tool result are dropped per example, not a crash; the stamp records the blocklist hash", () => {
  const readResult = JSON.stringify({ path: "NOTES.md", lines: [`${REPO_SENTENCE}. More text follows here.`] });
  const messages = (toolContent: string) => [
    { role: "user", content: "Please make the tests in this little project pass again." },
    { role: "assistant", content: "", tool_calls: [{ function: { name: "read_file", arguments: { path: "NOTES.md" } } }] },
    { role: "tool", tool_name: "read_file", content: toolContent },
    { role: "assistant", content: "The suite passes now." },
  ];
  const { out, run } = setup([traj(), traj({ sources: { prompt: ["local-open-model"], assistant: "local-open-model", tool_results: "objective-test-result" } }), traj({ messages: messages(readResult) })]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const r = report(out);
  assert.equal(r.kept, 1);
  assert.equal(r.dropped.source_not_allowed, 1, JSON.stringify(r.dropped));
  assert.equal(r.dropped.repeats_repo_text, 1, JSON.stringify(r.dropped));
  assert.match(JSON.parse(fs.readFileSync(path.join(out, "provenance.json"), "utf8")).blocklist_sha256, /^[0-9a-f]{64}$/);
});

test("a line in the shape the 3090 practice loops really write (extra keys, no repo text) converts: kept, and only the training keys reach sft.jsonl", () => {
  // Shape copied from a real out/track1 line of 2026-10-28 (trimmed): the loops add project, break, grade, test_runs and so on to the trajectory.
  const real = traj({
    project: "g4fd1a2c9", steps: 9, ended: "finish", edits: 2, fix_after_fail: true, seconds: 61, licence: "model-written", project_version: "generated",
    break: { kind: "off_by_one", function: "union_ranges", line: 23, file: "lib/date_range.py" }, grade: { pass: true, passed: 31, failed: 0, errors: 0 },
    test_runs: [{ passed: 28, failed: 3 }, { passed: 31, failed: 0 }],
  });
  const { out, run } = setup([real]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(report(out).kept, 1);
  const row = JSON.parse(fs.readFileSync(path.join(out, "sft.jsonl"), "utf8").trim().split("\n")[0]);
  assert.deepEqual(Object.keys(row).sort(), ["id", "messages", "sources", "type"]);
  assert.equal(row.messages.filter((m: { role: string }) => m.role === "assistant").length, 3);
});

test("comments in .ps1, .sh and .yml files are in the repo blocklist, and a message that is not an object drops its example instead of crashing", () => {
  const dir = tmp();
  const repo = path.join(dir, "repo");
  fs.mkdirSync(repo);
  fs.writeFileSync(path.join(repo, "run.sh"), `#!/bin/sh\n# the doctor never retries a gate whose head moved after the approval was given\necho hi\n`);
  fs.writeFileSync(path.join(repo, "sync.ps1"), `<# the sync script copies only the files named on the install list to the windows side #>\nWrite-Host hi\n`);
  fs.writeFileSync(path.join(repo, "ci.yml"), `steps:\n  - run: ls  # every pull request needs its own break test before the inspector sees it\n`);
  const bl = path.join(dir, "bl.txt");
  assert.equal(py([path.join(KIT, "provenance.py"), "blocklist", "--repo", repo, "--out", bl]).status, 0);
  const ask = (sentence: string) => traj({ messages: [{ role: "user", content: `Please explain: ${sentence}.` }, { role: "assistant", content: "Done." }] });
  const input = path.join(dir, "t.jsonl");
  const lines = [traj(), ask("the doctor never retries a gate whose head moved after the approval was given"), ask("the sync script copies only the files named on the install list to the windows side"), ask("every pull request needs its own break test before the inspector sees it"), traj({ messages: ["just a string", { role: "assistant", content: "x" }] })];
  fs.writeFileSync(input, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  const out = path.join(dir, "out");
  const run = py([path.join(KIT, "tooluse_data.py"), "--trajectories", input, "--blocklist", bl, "--out", out]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const r = report(out);
  assert.equal(r.kept, 1);
  assert.equal(r.dropped.repeats_repo_text, 3, JSON.stringify(r.dropped));
  assert.equal(r.dropped.bad_message, 1, JSON.stringify(r.dropped));
});

test("encode_example learns only the assistant turn: everything before it is masked, tool results included", () => {
  const code = `
import sys, json
sys.path.insert(0, ${JSON.stringify(KIT)})
import train_lora
class Tok:
    def prompt_ids(self, msgs): return [1000 + i for i in range(sum(len(m["content"]) for m in msgs))]
    def completion_ids(self, text): return [5000 + i for i in range(len(text))]
msgs = [{"role": "user", "content": "fix it"}, {"role": "assistant", "content": "", "tool_calls": [{"function": {"name": "run_tests", "arguments": {}}}]}, {"role": "tool", "tool_name": "run_tests", "content": "{\\"passed\\": 1}"}, {"role": "assistant", "content": "done"}]
rows = train_lora.encode_example(Tok(), msgs, 10000)
print(json.dumps([[len([x for x in lab if x == -100]), len([x for x in lab if x != -100]), len(ids)] for ids, lab in rows]))
`;
  const r = py(["-c", code]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const rows = JSON.parse(r.stdout.trim().split("\n").pop() as string) as number[][];
  assert.equal(rows.length, 2);
  for (const [masked, learned, total] of rows) {
    assert.equal(masked + learned, total);
    assert.ok(masked > 0 && learned > 0);
  }
  assert.ok(rows[1][0] > rows[0][0], "the second turn has more masked context (the first call and its tool result)");
  assert.equal(rows[1][1], "done".length, "only the answer text is learned");
});

test("an empty repo blocklist is refused, so the gate cannot be run without its main check", () => {
  const { dir } = setup([traj()]);
  const empty = path.join(dir, "empty.txt");
  fs.writeFileSync(empty, "");
  const r = py([path.join(KIT, "tooluse_data.py"), "--trajectories", path.join(dir, "traj.jsonl"), "--blocklist", empty, "--out", path.join(dir, "o2")]);
  assert.equal(r.status, 2);
  assert.match(r.stdout, /blocklist is empty/);
});

test("a real training run refuses data with no stamp, data edited after the stamp, and build_data output; a stamped folder passes the check", () => {
  const { out } = setup([traj()]);
  const model = JSON.parse(fs.readFileSync(path.join(KIT, "BASE-MODELS.json"), "utf8")).models.find((m: { license: string }) => /apache|mit/i.test(m.license)).id;
  const real = (data: string) => py([path.join(KIT, "train_lora.py"), "--base", model, "--data", data, "--out", path.join(tmp(), "o")]);
  // stamped: the guard passes (the run then needs torch and a download, so only the guard line is checked)
  assert.match(real(out).stdout, /PROVENANCE_OK stamped: 1 examples kept/);
  // edited after the stamp
  fs.appendFileSync(path.join(out, "sft.jsonl"), JSON.stringify({ messages: [{ role: "user", content: "x" }, { role: "assistant", content: "y" }] }) + "\n");
  const edited = real(out);
  assert.equal(edited.status, 3);
  assert.match(edited.stdout, /TRAIN_REFUSED sft\.jsonl changed after the gate stamped it/);
  // no stamp at all (what build_data.py makes)
  const plain = tmp();
  fs.writeFileSync(path.join(plain, "sft.jsonl"), JSON.stringify(traj()) + "\n");
  const unstamped = real(plain);
  assert.equal(unstamped.status, 3);
  assert.match(unstamped.stdout, /TRAIN_REFUSED no valid provenance\.json/);
});

test("train_lora learns one row per assistant turn of a tool-use trajectory (dry run on the tiny model)", { skip: !hasTorch }, () => {
  const { out } = setup([traj()]);
  const trained = path.join(tmp(), "o");
  const r = py([path.join(KIT, "train_lora.py"), "--dry-run", "--data", out, "--out", trained, "--steps", "4", "--epochs", "2", "--batch", "2", "--max-len", "1500", "--lr", "3e-3"], VENV_PY);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /TRAIN_STEPS=/);
  assert.match(r.stdout, /ADAPTER_RELOAD_OK=YES/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(trained, "run.json"), "utf8")).examples, 3, "three assistant turns became three training rows");
});
