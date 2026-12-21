/**
 * State screenshots of the Jobs panel on /chat: no jobs, a mix of jobs, and a long list. Run: node ui-states/job-board-1253/take-states.mjs
 * Each state is a temporary shared folder of receipts (RICK_MORTY_SHARED_DIR); the pictures are taken by scripts/rick-ui-check.mjs
 * (a real Control Center and real Chrome) at 1920x1080, 1366x768 and 390x844. Nothing touches the real shared folder or the vault.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { upsertReceipt } from "../../lib/job-receipts.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, "..", "..", "..");
const put = (dir, owner, jobId, name, status, extra = {}) => upsertReceipt({ jobId, name }, { dir, owner, status, vaultDir: null, ...extra });

const STATES = {
  empty: () => {},
  mixed: (dir) => {
    put(dir, "rick", "job_a", "Tip calculator", "completed", { line: "Rick changed 4 files: index.html, app.js, app.test.js, README.md. Tests: 6 passed." });
    put(dir, "morty", "job_b", "Temperature converter web page", "passed", { grade: "A", line: "index.html and app.js give a working converter between Celsius, Fahrenheit and Kelvin that rejects non-numbers." });
    put(dir, "rick", "job_c", "Recipe box with search and a very long name that has to be cut short on a phone", "sent_back", { grade: "C", round: 1, line: "Sent back with 3 things to fix: the test file checks nothing; the search ignores capital letters; no README." });
    put(dir, "rick", "job_d", "Budget tracker", "needs_michael", { grade: "D", round: 3, line: "Still failing after 3 inspections. Stopped so it does not loop." });
    put(dir, "morty", "job_e", "Port scanner report page", "in_progress", { line: "Building." });
    put(dir, "rick", "job_f", "Flash cards", "at_inspector", { round: 1, line: "The Inspector is reading the job's files." });
    fs.writeFileSync(path.join(dir, "receipts", "rick--job_broken.json"), "{ this file is not readable"); // an unreadable receipt is skipped, the rest still show
  },
  long: (dir) => {
    for (let i = 1; i <= 14; i++) put(dir, i % 3 ? "rick" : "morty", `job_${i}`, `Job number ${i}: a small web tool`, i % 4 ? "completed" : "passed", { grade: i % 4 ? null : "B", line: `Changed ${i + 1} files. Tests: ${i + 3} passed. averyveryverylongwordwithoutanyspaces_averyveryverylongwordwithoutanyspaces_${i}` });
  },
};

for (const [state, seed] of Object.entries(STATES)) {
  const shared = fs.mkdtempSync(path.join(os.tmpdir(), `job-board-${state}-`));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), `job-board-shots-${state}-`));
  try {
    fs.mkdirSync(path.join(shared, "receipts"), { recursive: true });
    seed(shared);
    const r = spawnSync(process.execPath, [path.join(REPO, "scripts", "rick-ui-check.mjs"), "--pr", `job-board-${state}`, "--mockup", path.join(HERE, "mockup-approved.png"), "--path", "/chat", "--out", out], { cwd: REPO, encoding: "utf8", env: { ...process.env, RICK_MORTY_SHARED_DIR: shared, ASSISTANT_ID: "rick" } });
    if (!/UI_CHECK_OK/.test(r.stdout)) throw new Error(`${state}: ${(r.stdout + r.stderr).slice(-400)}`);
    for (const size of ["1920x1080", "1366x768", "390x844"]) fs.copyFileSync(path.join(out, `shot-${size}.png`), path.join(HERE, `state-${state}-${size}.png`));
    console.log(`STATE_OK ${state}`);
  } finally {
    fs.rmSync(shared, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
}
