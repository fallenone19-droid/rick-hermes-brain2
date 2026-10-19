/**
 * No Rick Windows scheduled task may start a visible window (Michael, 2026-10-19: tasks flashed windows over his games).
 * Task Scheduler starting powershell.exe, cmd.exe or wscript.exe directly shows a console for a moment, even with -WindowStyle Hidden. Every task
 * is registered through the hidden launcher (scripts/rick-hidden-launcher.ps1: New-RickHiddenTr / Ensure-RickHiddenLauncher).
 * This reads the PowerShell registration scripts and names every task registration that does not use it. Used by the test and by drill 10.
 */
import { execFileSync } from "node:child_process";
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
  // The LAST assignment to the variable before the schtasks line decides: built by the launcher and then overwritten with a literal is a visible task.
  const builtBefore = (variable: string, upTo: number): boolean => {
    const assign = new RegExp(`\\$${variable}\\s*=`);
    const builder = new RegExp(`\\$${variable}\\s*=\\s*(?:\\(\\s*)?(?:${HIDDEN_BUILDERS.source})`);
    const last = code.slice(0, upTo).filter((l) => assign.test(l)).pop();
    return Boolean(last && builder.test(last));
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
      // Register-ScheduledTask -Action $x is fine only when the last $x before it came from New-ScheduledTaskAction (checked on its own line) or the hidden launcher.
      const actionVar = /Register-ScheduledTask\b.*-Action\s+\$(\w+)/.exec(line)?.[1];
      if (actionVar) {
        const last = code.slice(0, i).filter((l) => new RegExp(`\\$${actionVar}\\s*=`).test(l)).pop();
        if (!last || !/New-ScheduledTaskAction|Get-RickHiddenAction/.test(last)) out.push({ file, line: i + 1, why: `the task action $${actionVar} is not built by New-ScheduledTaskAction through Ensure-RickHiddenLauncher` });
      } else if (!assigned) out.push({ file, line: i + 1, why: "a task action does not start through Ensure-RickHiddenLauncher" });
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

const LIVE_QUERY =
  "Get-ScheduledTask | Where-Object { $_.TaskName -like 'Rick*' } | ForEach-Object { $a = @($_.Actions)[0]; [pscustomobject]@{ name = $_.TaskName; command = [string]$a.Execute; args = [string]$a.Arguments; onceOnly = ((@($_.Triggers).Count -gt 0) -and (@($_.Triggers | Where-Object { $_.CimClass.CimClassName -ne 'MSFT_TaskTimeTrigger' }).Count -eq 0)); next = [string](Get-ScheduledTaskInfo -TaskName $_.TaskName -TaskPath $_.TaskPath).NextRunTime } } | ConvertTo-Json -Compress";

/** Pure: the tasks in the Windows answer that can still start a program: one-time tasks that already ran or expired never start again, so they are left out. */
export function parseLiveTasks(json: string, now: Date): Array<{ name: string; command: string; args: string }> {
  const parsed = JSON.parse(json.trim() || "[]") as unknown;
  const rows = (Array.isArray(parsed) ? parsed : [parsed]) as Array<{ name: string; command: string; args: string; onceOnly?: boolean; next?: string }>;
  return rows
    .filter((r) => r && r.name && r.command)
    .filter((r) => !r.onceOnly || (Date.parse(String(r.next)) > now.getTime()))
    .map((r) => ({ name: r.name, command: r.command, args: r.args ?? "" }));
}

/** Windows PowerShell by full path: the scheduled doctor runs with a bare PATH that may not have the Windows folders. */
export function windowsPowerShell(exists: (p: string) => boolean = fs.existsSync): string {
  const full = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe";
  return exists(full) ? full : "powershell.exe";
}

const SIX_HOURS = 6 * 3_600_000;
const RETRY_MS = 3_600_000;

/**
 * Every six hours the doctor asks Windows (read-only: Get-ScheduledTask) which Rick tasks would still flash a window, so a task that goes back to a
 * visible launcher is noticed, not only caught at registration. It ALWAYS leaves a line in the pass log when it is due: the result, or why Windows could
 * not be asked (then it is not recorded as done and is tried again within the hour). Null only when nothing is due yet.
 */
export function liveHiddenCheckIfDue(opts: { hermesHome: string; now?: Date; ask?: () => string }): string | null {
  const now = opts.now ?? new Date();
  const file = path.join(opts.hermesHome, "rick-loop-doctor", "hidden-tasks-last.json");
  try {
    const last = JSON.parse(fs.readFileSync(file, "utf8")) as { at: string; attemptAt?: string; ok?: boolean };
    if (last.ok !== false && now.getTime() - Date.parse(last.at) < SIX_HOURS) return null;
    if (last.ok === false && now.getTime() - Date.parse(last.attemptAt ?? last.at) < RETRY_MS) return null;
  } catch {
    /* never checked */
  }
  const write = (record: Record<string, unknown>) => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(record, null, 1)}\n`, "utf8");
    } catch {
      /* the line below is still logged */
    }
  };
  let tasks: Array<{ name: string; command: string; args: string }>;
  try {
    const ask = opts.ask ?? (() => execFileSync(windowsPowerShell(), ["-NoProfile", "-NonInteractive", "-Command", LIVE_QUERY], { encoding: "utf8", timeout: 45_000 }));
    tasks = parseLiveTasks(ask(), now);
  } catch (error) {
    const why = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").slice(0, 100);
    write({ at: "", attemptAt: now.toISOString(), ok: false, error: why });
    return `Hidden-task check could not ask Windows (${why}); it is tried again within the hour.`;
  }
  const visible = liveTasksNotHidden(tasks);
  write({ at: now.toISOString(), attemptAt: now.toISOString(), ok: true, tasks: tasks.length, visible });
  return visible.length
    ? `Rick task(s) that would flash a window over a game: ${visible.join(", ")}. Run Install-RickHiddenTasks.ps1 (Claude Handoff\\hidden-tasks).`
    : `Hidden-task check: ${tasks.length} Rick task(s), all start through the hidden launcher.`;
}

const DAY = 24 * 3_600_000;

/**
 * Once a day the doctor runs scripts/rick-hidden-launcher-selftest.ps1 from the scheduled environment (WSL, bare PATH, Windows PowerShell by full
 * path): it builds RickHidden.exe in a temporary folder and proves the exit code, the log, no console window and --detach. Always leaves a line in the
 * log when due: PASS, FAIL with what failed, or why it could not run (then tried again within the hour). Null when nothing is due.
 */
export function launcherSelfTestIfDue(opts: { hermesHome: string; repoDir: string; now?: Date; run?: (scriptWindowsPath: string) => string }): string | null {
  const now = opts.now ?? new Date();
  const file = path.join(opts.hermesHome, "rick-loop-doctor", "hidden-launcher-selftest.json");
  try {
    const last = JSON.parse(fs.readFileSync(file, "utf8")) as { at: string; attemptAt?: string; ok?: boolean };
    if (last.ok === true && now.getTime() - Date.parse(last.at) < DAY) return null;
    if (last.ok !== true && now.getTime() - Date.parse(last.attemptAt ?? last.at) < RETRY_MS) return null;
  } catch {
    /* never run */
  }
  const write = (record: Record<string, unknown>) => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(record, null, 1)}\n`, "utf8");
    } catch {
      /* the line below is still logged */
    }
  };
  let out: string;
  try {
    const script = path.join(opts.repoDir, "scripts", "rick-hidden-launcher-selftest.ps1");
    const run = opts.run ?? ((windowsPath: string) => {
      try {
        return execFileSync(windowsPowerShell(), ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", windowsPath], { encoding: "utf8", timeout: 120_000 });
      } catch (error) {
        // A FAIL exits 1 but still printed its verdict: use what it printed.
        const stdout = (error as { stdout?: string }).stdout;
        if (stdout && /HIDDEN_LAUNCHER_SELFTEST=/.test(stdout)) return stdout;
        throw error;
      }
    });
    const windowsPath = opts.run ? script : execFileSync("wslpath", ["-w", script], { encoding: "utf8", timeout: 10_000 }).trim();
    out = run(windowsPath);
  } catch (error) {
    const why = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").slice(0, 100);
    write({ at: "", attemptAt: now.toISOString(), ok: false, error: why });
    return `Hidden launcher self-test could not run (${why}); it is tried again within the hour.`;
  }
  const verdict = /HIDDEN_LAUNCHER_SELFTEST=(PASS|FAIL)([^\r\n]*)/.exec(out);
  if (!verdict) {
    write({ at: "", attemptAt: now.toISOString(), ok: false, error: "no verdict" });
    return "Hidden launcher self-test gave no verdict; it is tried again within the hour.";
  }
  const ok = verdict[1] === "PASS";
  write({ at: ok ? now.toISOString() : "", attemptAt: now.toISOString(), ok, detail: verdict[2]!.trim() });
  return `Hidden launcher self-test ${ok ? "PASS" : "FAILED"}: ${verdict[2]!.trim().slice(0, 160)}`;
}
