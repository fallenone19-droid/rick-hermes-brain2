// Smoke: a Windows-style path given to Rick's chat file tools is the same file under the drives folder, the
// secrets rule sees the converted path, and a network path is refused. Uses throwaway folders, never the real drive.
//   node scripts/rick-chat-windows-path-smoke.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const base = fs.mkdtempSync(path.join(os.tmpdir(), "chat-windows-path-smoke-"));
const drives = path.join(base, "drives");
const work = path.join(base, "work");
fs.mkdirSync(path.join(drives, "c", "Users", "someone", "AppData", "Local", "hermes"), { recursive: true });
fs.mkdirSync(work);
Object.assign(process.env, {
  CONTROL_CENTER_DATA_DIR: path.join(base, "data"),
  CHAT_WINDOWS_DRIVES_ROOT: drives,
  HERMES_HOME: "C:\\Users\\someone\\AppData\\Local\\hermes",
  // the automatic repo backup is pointed at throwaway folders too, so the smoke never touches the real repos
  RICK_REPO_BACKUP_DIR: path.join(base, "backups"),
  RICK_BACKUP_REPOS: path.join(base, "no-repo-here"),
});
const cwd = process.cwd();
try {
  const { linuxPath } = await import("../control-center/lib/chat-sandbox.js");
  const { executeRickSecurityTool } = await import("../control-center/lib/rick-security-tools.js");
  process.chdir(work);
  assert.equal(linuxPath("C:\\Users\\someone\\a.txt"), `${drives}/c/Users/someone/a.txt`);
  const typed = "C:\\Users\\someone\\a.txt";
  assert.doesNotMatch(await executeRickSecurityTool("write_file", { path: typed, content: "smoke\n" }), /^(error|BLOCKED|Not done)/);
  assert.equal(fs.readFileSync(path.join(drives, "c", "Users", "someone", "a.txt"), "utf8"), "smoke\n");
  assert.equal(await executeRickSecurityTool("read_file", { path: typed }), "smoke\n");
  assert.deepEqual(fs.readdirSync(work), [], "no file named after the whole Windows path");
  fs.writeFileSync(path.join(drives, "c", "Users", "someone", "AppData", "Local", "hermes", "notes.txt"), "in the secrets folder\n");
  assert.match(await executeRickSecurityTool("read_file", { path: "C:\\Users\\someone\\AppData\\Local\\hermes\\notes.txt" }), /^BLOCKED: /);
  assert.match(await executeRickSecurityTool("write_file", { path: "\\\\server\\share\\a.txt", content: "x" }), /^Not done: a Windows network path/);
  console.log("CHAT_WINDOWS_PATH_SMOKE=PASS drive_path=SAME_FILE secrets_rule=APPLIES network_path=REFUSED");
} finally {
  process.chdir(cwd);
  fs.rmSync(base, { recursive: true, force: true });
}
