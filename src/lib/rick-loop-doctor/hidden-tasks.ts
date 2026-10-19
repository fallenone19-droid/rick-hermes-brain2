/**
 * No Rick Windows scheduled task may start a visible window (Michael, 2026-10-19: tasks flashed windows over his games).
 * Task Scheduler starting powershell.exe, cmd.exe or wscript.exe directly shows a console for a moment, even with -WindowStyle Hidden. Every task
 * is registered through the hidden launcher (scripts/rick-hidden-launcher.ps1: New-RickHiddenTr / Ensure-RickHiddenLauncher).
 * This reads the PowerShell registration scripts and names every task registration that does not use it. Used by the test and by drill 10.
 */
import fs from "node:fs";
import path from "node:path";

export type VisibleTaskProblem = { file: string; line: number; why: string };

const CREATE = /schtasks(?:\.exe)?\s+\/create\b/i;
const HIDDEN_BUILDERS = /New-RickHiddenTr|Get-RickHiddenAction/;

/** Pure: the problems in one PowerShell file. Comment lines are ignored. */
export function visibleTaskRegistrations(file: string, text: string): VisibleTaskProblem[] {
  const out: VisibleTaskProblem[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const code = lines.map((l) => (/^\s*#/.test(l) ? "" : l));
  const builtBefore = (variable: string, upTo: number): boolean => {
    const assign = new RegExp(`\\$${variable}\\s*=\\s*(?:\\(\\s*)?(?:${HIDDEN_BUILDERS.source})`);
    return code.slice(0, upTo).some((l) => assign.test(l));
  };
  code.forEach((line, i) => {
    const at = line.search(CREATE);
    // A mention inside a quoted message (a throw or a log line) is not a registration: an odd number of quotes before it means it is inside one.
    if (at >= 0 && (line.slice(0, at).match(/"/g) ?? []).length % 2 === 0) {
      // A /XML create re-registers a task exported from the live one: its action is whatever was already registered (the installer fixes that one).
      if (/\/xml\b/i.test(line)) return;
      const tr = /\/tr\s+(\S.*?)(?=\s+\/[a-z]+\b|\s*\||\s*2>&1|$)/i.exec(line);
      if (!tr) {
        out.push({ file, line: i + 1, why: "a task is registered without a /TR action Rick can check" });
        return;
      }
      const arg = /^\(ConvertTo-RickSchtasksArg\s+\$(\w+)\)$/.exec(tr[1]!.trim()) ?? /^\$(\w+)$/.exec(tr[1]!.trim());
      if (!arg) out.push({ file, line: i + 1, why: `the task action is written out (${tr[1]!.trim().slice(0, 60)}) instead of built by New-RickHiddenTr` });
      else if (!builtBefore(arg[1]!, i)) out.push({ file, line: i + 1, why: `the task action $${arg[1]} is not built by New-RickHiddenTr (the hidden launcher)` });
    }
    if (/\b(?:Register-ScheduledTask|New-ScheduledTaskAction)\b/.test(line)) {
      const exe = /-Execute\s+\$(\w+)/.exec(line);
      const assigned = exe ? new RegExp(`\\$${exe[1]}\\s*=\\s*Ensure-RickHiddenLauncher`).test(code.join("\n")) : false;
      if (!assigned && !/Register-ScheduledTask\b.*-Action\s+\$/.test(line)) out.push({ file, line: i + 1, why: "a task action does not start through Ensure-RickHiddenLauncher" });
    }
  });
  return out;
}

const SKIP_DIR = /(^|[\\/])(node_modules|\.git|backups|rick-nightly-backup)([\\/]|$)/;

function walk(dir: string, found: string[]): void {
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (SKIP_DIR.test(full)) continue;
    if (e.isDirectory()) walk(full, found);
    else if (e.isFile() && /\.ps1$/i.test(e.name)) found.push(full);
  }
}

/** Every PowerShell script in the places Rick registers tasks from. The launcher helper itself is not a registration. */
export function visibleTaskRegistrationsInRepo(root: string): VisibleTaskProblem[] {
  const files: string[] = [];
  for (const sub of ["scripts", "control-center/lib", "desktop"]) walk(path.join(root, sub), files);
  const out: VisibleTaskProblem[] = [];
  for (const f of files) {
    if (/rick-hidden-launcher\.ps1$/i.test(f)) continue;
    const text = fs.readFileSync(f, "utf8");
    if (!/schtasks|ScheduledTask/i.test(text)) continue;
    out.push(...visibleTaskRegistrations(path.relative(root, f).replace(/\\/g, "/"), text));
  }
  return out;
}

/** Pure: do the stored actions of the live tasks (Windows `Get-ScheduledTask`) all start through the hidden launcher? */
export function liveTasksNotHidden(tasks: ReadonlyArray<{ name: string; command: string; args: string }>): string[] {
  return tasks
    .filter((t) => {
      const exe = path.win32.basename(t.command.trim().replace(/^"|"$/g, "")).toLowerCase();
      return !(exe === "rickhidden.exe" || (exe === "conhost.exe" && /^\s*--headless\s/.test(t.args)));
    })
    .map((t) => t.name);
}
