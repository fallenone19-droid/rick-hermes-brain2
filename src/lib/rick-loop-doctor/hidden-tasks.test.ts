import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { launcherSelfTestIfDue, liveHiddenCheckIfDue, liveTasksNotHidden, windowsPowerShell as winPowerShellPath, parseLiveTasks, visibleTaskRegistrations, visibleTaskRegistrationsInRepo } from "./hidden-tasks";

const root = path.resolve(__dirname, "..", "..", "..");

test("every Rick task registration in the repository starts through the hidden launcher", () => {
  assert.deepEqual(visibleTaskRegistrationsInRepo(root), []);
});

test("a task registered with powershell.exe, cmd.exe or wscript.exe directly is caught, with the file and line", () => {
  const direct = '$tr = "powershell.exe -NoProfile -WindowStyle Hidden -File x.ps1"\n& schtasks.exe /Create /TN RickX /TR $tr /SC MINUTE /MO 5 /F\n';
  const found = visibleTaskRegistrations("scripts/x.ps1", direct);
  assert.equal(found.length, 1);
  assert.equal(found[0]!.line, 2);
  assert.match(found[0]!.why, /not built by New-RickHiddenTr/);
  assert.equal(visibleTaskRegistrations("x.ps1", '& schtasks.exe /Create /TN RickX /TR "wscript.exe //B a.vbs" /SC MINUTE /MO 1 /F').length, 1);
  assert.equal(visibleTaskRegistrations("x.ps1", 'schtasks.exe /create /tn RickX /sc minute /mo 5 /f').length, 1, "no /TR at all");
  assert.equal(visibleTaskRegistrations("x.ps1", "$a = New-ScheduledTaskAction -Execute powershell.exe -Argument 'x'\n").length, 1);
});

test("a task whose action is built by the hidden launcher passes; a variable built by it LATER does not; a comment is not a registration", () => {
  const ok = '$tr = New-RickHiddenTr -HermesHome $h -Program "cmd.exe" -Arguments @("/c", $c)\n& schtasks.exe /Create /TN RickX /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F /RL LIMITED\n';
  assert.deepEqual(visibleTaskRegistrations("x.ps1", ok), []);
  const late = '& schtasks.exe /Create /TN RickX /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F\n$tr = New-RickHiddenTr -HermesHome $h -Program "cmd.exe"\n';
  assert.equal(visibleTaskRegistrations("x.ps1", late).length, 1);
  assert.deepEqual(visibleTaskRegistrations("x.ps1", "# schtasks.exe /Create /TN RickX /TR powershell.exe\n"), []);
  assert.deepEqual(visibleTaskRegistrations("x.ps1", "& schtasks.exe /Create /TN $Name /XML $xmlPath /F | Out-Null\n"), [], "re-registering an exported task keeps its action");
  const installer = '$exe = Ensure-RickHiddenLauncher -HermesHome $h\n$action = New-ScheduledTaskAction -Execute $exe -Argument "-- cmd.exe"\n';
  assert.deepEqual(visibleTaskRegistrations("x.ps1", installer), []);
});

test("a /TR variable built by the hidden launcher and then overwritten with a literal command is caught (the LAST assignment counts)", () => {
  const overwritten = '$tr = New-RickHiddenTr -HermesHome $h -Program "cmd.exe"\n$tr = "powershell.exe -File x.ps1"\n& schtasks.exe /Create /TN RickX /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F\n';
  const found = visibleTaskRegistrations("x.ps1", overwritten);
  assert.equal(found.length, 1);
  assert.equal(found[0]!.line, 3);
  const rebuilt = '$tr = "powershell.exe"\n$tr = New-RickHiddenTr -HermesHome $h -Program "cmd.exe"\n& schtasks.exe /Create /TN RickX /TR (ConvertTo-RickSchtasksArg $tr) /SC MINUTE /MO 5 /F\n';
  assert.deepEqual(visibleTaskRegistrations("x.ps1", rebuilt), [], "a literal that is replaced by the launcher's action before use is fine");
});

test("the helper's value-returning functions never write to the output stream (a message would become the returned path or action)", () => {
  const text = fs.readFileSync(path.join(root, "scripts", "rick-hidden-launcher.ps1"), "utf8");
  for (const fn of ["Ensure-RickHiddenLauncher", "Get-RickHiddenAction", "New-RickHiddenTr", "Get-RickHiddenSourceHash", "Test-RickHiddenExec", "ConvertTo-RickTaskArg", "ConvertTo-RickSchtasksArg"]) {
    const start = text.indexOf(`function ${fn}`);
    assert.ok(start >= 0, `${fn} exists`);
    const next = text.indexOf("\nfunction ", start + 10);
    const body = text.slice(start, next < 0 ? undefined : next).split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    assert.doesNotMatch(body, /Write-Output|Write-Verbose|Out-Default/, `${fn} must use Write-Host for messages`);
  }
  const build = text.slice(text.indexOf("function Ensure-RickHiddenLauncher"), text.indexOf("function ConvertTo-RickTaskArg"));
  assert.match(build, /\$tmp = \$null/, "the temporary file name is set before the try, so the cleanup cannot fail on a missing name");
  assert.match(build, /if \(\$tmp\) \{ Remove-Item/);
});

test("the live check names every task whose stored action is not the hidden launcher", () => {
  const live = [
    { name: "RickA", command: "C:\\Users\\falle\\AppData\\Local\\hermes\\bin\\RickHidden.exe", args: "-- cmd.exe /c a.cmd" },
    { name: "RickB", command: "wscript.exe", args: "//B x.vbs" },
    { name: "RickC", command: "powershell.exe", args: "-NoProfile -File c.ps1" },
    { name: "RickD", command: "C:\\Windows\\System32\\conhost.exe", args: "--headless powershell.exe -File d.ps1" },
  ];
  assert.deepEqual(liveTasksNotHidden(live), ["RickB", "RickC"]);
});

test("the doctor's live check reads Windows' answer, skips expired one-time tasks, names visible ones, always logs a result (or why Windows could not be asked), and retries a failed check within the hour", () => {
  const now = new Date("2026-10-19T20:00:00Z");
  const answer = JSON.stringify([
    { name: "RickPoll", command: "C:\\h\\bin\\RickHidden.exe", args: "--detach -- cmd.exe /c a.cmd", onceOnly: false, next: "" },
    { name: "RickSentinel", command: "powershell.exe", args: "-File s.ps1", onceOnly: false, next: "" },
    { name: "RickControllerWake_old", command: "powershell.exe", args: "-File w.ps1", onceOnly: true, next: "2026-10-18T10:00:00Z" },
    { name: "RickControllerWake_new", command: "powershell.exe", args: "-File w.ps1", onceOnly: true, next: "2026-10-20T10:00:00Z" },
  ]);
  assert.deepEqual(parseLiveTasks(answer, now).map((x) => x.name), ["RickPoll", "RickSentinel", "RickControllerWake_new"]);
  assert.deepEqual(parseLiveTasks(JSON.stringify({ name: "RickOne", command: "powershell.exe", args: "" }), now).map((x) => x.name), ["RickOne"], "one task comes back as an object, not a list");
  const dirs: string[] = [];
  const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "hidden-live-")); dirs.push(d); return d; };
  try {
    const home = mk();
    assert.match(liveHiddenCheckIfDue({ hermesHome: home, now, ask: () => answer })!, /RickSentinel, RickControllerWake_new/);
    assert.equal(liveHiddenCheckIfDue({ hermesHome: home, now: new Date(now.getTime() + 3_600_000), ask: () => answer }), null, "asked again only after six hours");
    assert.match(liveHiddenCheckIfDue({ hermesHome: home, now: new Date(now.getTime() + 7 * 3_600_000), ask: () => answer })!, /RickSentinel/);
    assert.match(liveHiddenCheckIfDue({ hermesHome: mk(), now, ask: () => JSON.stringify([{ name: "RickPoll", command: "RickHidden.exe", args: "-- cmd.exe" }]) })!, /Hidden-task check: 1 Rick task\(s\), all start through the hidden launcher/, "a clean result is logged too: the log shows the check ran");
    const none = mk();
    assert.match(liveHiddenCheckIfDue({ hermesHome: none, now, ask: () => { throw new Error("no powershell"); } })!, /could not ask Windows \(no powershell\); it is tried again within the hour/, "a check that cannot be made says so");
    const record = JSON.parse(fs.readFileSync(path.join(none, "rick-loop-doctor", "hidden-tasks-last.json"), "utf8"));
    assert.equal(record.ok, false, "and is not recorded as done");
    assert.equal(liveHiddenCheckIfDue({ hermesHome: none, now: new Date(now.getTime() + 30 * 60_000), ask: () => { throw new Error("no powershell"); } }), null, "not retried within the hour");
    assert.match(liveHiddenCheckIfDue({ hermesHome: none, now: new Date(now.getTime() + 61 * 60_000), ask: () => "[]" })!, /0 Rick task/, "retried after the hour, and a good answer is recorded");
    assert.equal(liveHiddenCheckIfDue({ hermesHome: none, now: new Date(now.getTime() + 62 * 60_000), ask: () => "[]" }), null);
  } finally {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("the self-test line: PASS is logged and rests a day, FAIL says what failed and is retried within the hour, a run that cannot start says so", () => {
  const now = new Date("2026-10-19T20:00:00Z");
  const dirs: string[] = [];
  const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "selftest-")); dirs.push(d); return d; };
  try {
    const home = mk();
    const pass = () => "HIDDEN_LAUNCHER_SELFTEST=PASS built, exit code kept\r\n";
    assert.match(launcherSelfTestIfDue({ hermesHome: home, repoDir: root, now, run: pass })!, /self-test PASS: built, exit code kept/);
    assert.equal(launcherSelfTestIfDue({ hermesHome: home, repoDir: root, now: new Date(now.getTime() + 3_600_000), run: pass }), null, "rests a day after a pass");
    assert.match(launcherSelfTestIfDue({ hermesHome: home, repoDir: root, now: new Date(now.getTime() + 25 * 3_600_000), run: pass })!, /PASS/);
    const bad = mk();
    const fail = () => "HIDDEN_LAUNCHER_SELFTEST=FAIL the program it starts has a console window\r\n";
    assert.match(launcherSelfTestIfDue({ hermesHome: bad, repoDir: root, now, run: fail })!, /FAILED: the program it starts has a console window/);
    assert.equal(launcherSelfTestIfDue({ hermesHome: bad, repoDir: root, now: new Date(now.getTime() + 30 * 60_000), run: fail }), null);
    assert.match(launcherSelfTestIfDue({ hermesHome: bad, repoDir: root, now: new Date(now.getTime() + 61 * 60_000), run: fail })!, /FAILED/, "a failed self-test is retried within the hour");
    const broken = mk();
    assert.match(launcherSelfTestIfDue({ hermesHome: broken, repoDir: root, now, run: () => { throw new Error("powershell.exe not found"); } })!, /could not run \(powershell\.exe not found\)/);
    assert.match(launcherSelfTestIfDue({ hermesHome: mk(), repoDir: root, now, run: () => "garbage" })!, /gave no verdict/);
  } finally {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("Windows PowerShell is called by full path when it exists (the scheduled doctor's PATH may not have it)", () => {
  assert.equal(winPowerShellPath(() => true), "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe");
  assert.equal(winPowerShellPath(() => false), "powershell.exe");
});

test("every wake-up task script finds the launcher helper from either copy (control-center/lib has none beside it)", () => {
  for (const f of ["scripts/rick-controller-wake-once.ps1", "control-center/lib/rick-controller-wake-once.ps1"]) {
    const text = fs.readFileSync(path.join(root, f), "utf8");
    assert.match(text, /\(Split-Path -Parent \$selfDir\) "scripts\\rick-hidden-launcher\.ps1"/, `${f} also looks in ..\\scripts`);
    assert.match(text, /hermes\\scripts\\rick-hidden-launcher\.ps1/, `${f} also looks in hermes\\scripts`);
  }
  assert.match(fs.readFileSync(path.join(root, "scripts", "rick-sentinel.ps1"), "utf8"), /New-Item -ItemType Directory -Force -Path \(Split-Path -Parent \$hiddenInstalled\)/, "the sentinel makes the folder before it copies the helper");
});

// The launcher itself, run for real. It needs Windows PowerShell (Michael's PC through WSL) and the Inspector's sandbox refuses powershell.exe,
// so it only runs when asked: RICK_TESTS_WINDOWS=1 npx tsx --test src/lib/rick-loop-doctor/hidden-tasks.test.ts
const windowsPowerShell = process.env.RICK_TESTS_WINDOWS === "1";

test("THE REAL LAUNCHER: builds, returns the exit code, logs with a timestamp, kills on timeout, and its child has no console window", { skip: !windowsPowerShell, timeout: 170_000 }, () => {
  const win = (p: string) => execFileSync("wslpath", ["-w", p], { encoding: "utf8" }).trim();
  const winTemp = execFileSync("powershell.exe", ["-NoProfile", "-Command", "[IO.Path]::GetTempPath()"], { encoding: "utf8", timeout: 30_000 }).trim();
  const work = fs.mkdtempSync(path.join(execFileSync("wslpath", ["-u", winTemp], { encoding: "utf8" }).trim(), "rick-hidden-test-"));
  try {
    const script = path.join(work, "run.ps1");
    fs.writeFileSync(
      script,
      [
        `. '${win(path.join(root, "scripts", "rick-hidden-launcher.ps1"))}'`,
        `$h = '${win(work)}'`,
        "$exe = Ensure-RickHiddenLauncher -HermesHome $h",
        '$b = [IO.File]::ReadAllBytes($exe); $pe = [BitConverter]::ToInt32($b, 0x3c); "subsystem=" + [BitConverter]::ToUInt16($b, $pe + 24 + 68)',
        '$p = Start-Process $exe -ArgumentList "--log `"$h\\run-{stamp}.log`" --latest `"$h\\LATEST.log`" -- cmd.exe /c `"echo hello %RICK_STAMP% & exit /b 7`"" -Wait -PassThru',
        '"exit=" + $p.ExitCode',
        '(Get-Content "$h\\LATEST.log" -Raw).Trim()',
        '$t = Start-Process $exe -ArgumentList "--timeout 2 -- ping.exe -n 30 127.0.0.1" -Wait -PassThru; "timeout=" + $t.ExitCode',
        'Add-Type -Namespace W -Name U -MemberDefinition \'[DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();\'',
        '$q = Start-Process $exe -ArgumentList "--log `"$h\\win.log`" -- powershell.exe -NoProfile -Command `"Add-Type -Namespace W -Name U -MemberDefinition \'[DllImport(\\`"kernel32.dll\\`")] public static extern System.IntPtr GetConsoleWindow();\'; \'consolehwnd=\' + [W.U]::GetConsoleWindow()`"" -Wait -PassThru',
        '(Get-Content "$h\\win.log" -Raw).Trim()',
        '$tr = New-RickHiddenTr -HermesHome $h -Program "cmd.exe" -Arguments @("/c", "C:\\a b\\x.cmd")',
        '"tr=" + $tr',
        '$bad = New-RickHiddenTr -HermesHome "Q:\\no such drive" -Program "cmd.exe" -Arguments @("/c", "x.cmd") -ErrorAction SilentlyContinue 2>$null; "failurepath=" + $bad',
        '$w = Get-Date; $d = [Diagnostics.Process]::Start($exe, "--detach -- cmd.exe /c `"ping -n 5 127.0.0.1 > nul & echo late > `"$h\\late.txt`"`""); $d.WaitForExit(); "detach exit=" + $d.ExitCode + " seconds=" + [int]((Get-Date) - $w).TotalSeconds + " earlyfile=" + (Test-Path "$h\\late.txt")',
        'Start-Sleep 8; "latefile=" + (Test-Path "$h\\late.txt")',
      ].join("\r\n"),
    );
    const out = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", win(script)], { encoding: "utf8", timeout: 150_000, cwd: work });
    assert.match(out, /subsystem=2/, "a Windows-subsystem program: it opens no console of its own");
    assert.match(out, /exit=7/);
    assert.match(out, /hello \d{14}/, "RICK_STAMP is a timestamp the program did not need a second process for");
    assert.match(out, /timeout=124/);
    assert.doesNotMatch(out, /failurepath=.*HIDDEN_LAUNCHER_BUILD_FAILED/, "a failed build is never returned as the task action");
    assert.match(out, /consolehwnd=0/, "the program it starts has no console window");
    assert.match(out, /detach exit=0 seconds=[01] earlyfile=False/, "--detach returns at once, as the old wscript wrapper did");
    assert.match(out, /latefile=True/, "and the job it started keeps running after the launcher is gone");
    assert.match(out, /tr="?\S*RickHidden\.exe"? -- cmd\.exe \/c "C:\\a b\\x\.cmd"/);
    assert.ok(fs.readdirSync(work).some((f) => /^run-\d{14}\.log$/.test(f)), "the log file name got the timestamp");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("every PowerShell script that registers a Rick task, and the launcher scripts, parse (Windows PowerShell's own parser)", { skip: !windowsPowerShell_(), timeout: 170_000 }, () => {
  const winPath = (p: string) => execFileSync("wslpath", ["-w", p], { encoding: "utf8" }).trim();
  const files: string[] = [];
  const walk = (dir: string) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const full = path.join(dir, e.name); if (/node_modules|\.git$|backups/.test(full)) continue; if (e.isDirectory()) walk(full); else if (e.name.endsWith(".ps1") && (/hidden|selftest/.test(e.name) || /schtasks|ScheduledTask/.test(fs.readFileSync(full, "utf8")))) files.push(full); } };
  walk(path.join(root, "scripts")); walk(path.join(root, "control-center", "lib"));
  const parser = path.join(os.tmpdir(), `ps-parse-${process.pid}.ps1`);
  fs.writeFileSync(parser, 'foreach ($f in $args) { $e = $null; $t = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($f, [ref]$t, [ref]$e); if ($e.Count) { "PARSE_ERROR $f line " + $e[0].Extent.StartLineNumber + ": " + $e[0].Message } }; "PARSED " + $args.Count');
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", winPath(parser), ...files.map(winPath)], { encoding: "utf8", timeout: 160_000 });
    assert.doesNotMatch(out, /PARSE_ERROR/, out);
    assert.match(out, new RegExp(`PARSED ${files.length}`));
  } finally {
    fs.rmSync(parser, { force: true });
  }
});

function windowsPowerShell_(): boolean {
  return process.env.RICK_TESTS_WINDOWS === "1";
}

test("Register-ScheduledTask -Action $x is accepted only when $x was last built by New-ScheduledTaskAction (itself checked) or the hidden launcher", () => {
  const good = '$exe = Ensure-RickHiddenLauncher -HermesHome $h\n$a = New-ScheduledTaskAction -Execute $exe -Argument "-- cmd.exe /c x.cmd"\nRegister-ScheduledTask -TaskName RickX -Action $a -Trigger $t\n';
  assert.deepEqual(visibleTaskRegistrations("x.ps1", good), []);
  const unknown = 'Register-ScheduledTask -TaskName RickX -Action $a -Trigger $t\n';
  assert.equal(visibleTaskRegistrations("x.ps1", unknown).length, 1, "a variable nothing built is caught");
  const overwritten = good.replace("Register-ScheduledTask", '$a = "powershell.exe"\nRegister-ScheduledTask');
  assert.equal(visibleTaskRegistrations("x.ps1", overwritten).length, 1, "built by the launcher and then overwritten is caught (the last assignment counts)");
  const visible = '$a = New-ScheduledTaskAction -Execute powershell.exe -Argument "-File x.ps1"\nRegister-ScheduledTask -TaskName RickX -Action $a -Trigger $t\n';
  assert.ok(visibleTaskRegistrations("x.ps1", visible).length >= 1, "a visible New-ScheduledTaskAction is still caught on its own line");
});

test("the wake-up task keeps its /TR short (a per-gate .cmd, a length guard, cleaned up on cancel); both copies match", () => {
  const a = fs.readFileSync(path.join(root, "scripts", "rick-controller-wake-once.ps1"), "utf8");
  assert.equal(a, fs.readFileSync(path.join(root, "control-center", "lib", "rick-controller-wake-once.ps1"), "utf8"));
  assert.match(a, /New-RickHiddenTr -HermesHome \$hermesDir -Program "cmd\.exe" -Arguments @\("\/c", \$wakeCmd\)/);
  assert.match(a, /\$tr\.Length -gt 261\) \{ Write-WakeLine "ARM_DEADLINE=FAIL SCHTASKS_TR_TOO_LONG/);
  assert.match(a, /Remove-Item -LiteralPath \(Get-RickWakeCmdPath -Id \$Id\)/);
});

test("THE REAL /TR LENGTHS: every New-RickHiddenTr call in the registration scripts stays within schtasks' 261 characters with the real Windows paths", { skip: !windowsPowerShell, timeout: 120_000 }, () => {
  const win = (p: string) => execFileSync("wslpath", ["-w", p], { encoding: "utf8" }).trim();
  const winTemp = execFileSync("powershell.exe", ["-NoProfile", "-Command", "[IO.Path]::GetTempPath()"], { encoding: "utf8", timeout: 30_000 }).trim();
  const work = fs.mkdtempSync(path.join(execFileSync("wslpath", ["-u", winTemp], { encoding: "utf8" }).trim(), "rick-trlen-test-"));
  try {
    const files = ["rick-sentinel", "rick-survive-reboots", "rick-loop-doctor", "rick-control-center-keepalive", "rick-permanent-watchdog", "rick-controller-wake-once", "rick-nightly-backup", "rick-gates-ref-poll", "sync-hermes", "outside-guard/Install-RickGuard"].map((f) => win(path.join(root, "scripts", `${f}.ps1`)));
    const script = path.join(work, "len.ps1");
    // The real calls are cut out of the real scripts and run with the worst-case values the real PC gives their variables (Michael's real profile paths, long file names, a long gate id).
    fs.writeFileSync(
      script,
      [
        '$ErrorActionPreference = "Stop"',
        `. '${win(path.join(root, "scripts", "rick-hidden-launcher.ps1"))}'`,
        '$h = "C:\\Users\\falle\\AppData\\Local\\hermes"',
        '$HermesHome = $h; $hermesHomeForLaunch = $h; $hermesDir = $h; $dir = "C:\\Users\\falle\\AppData\\Local\\RickGuard"',
        '$cmdPath = "$h\\rick-control-center-keepalive-launch-with-a-long-name.cmd"; $launchCmdPath = $cmdPath; $wakeCmd = "$h\\rick-wake-dhg_0123456789abcdef0123.cmd"',
        '$dest = "$h\\scripts\\rick-a-long-script-name-for-a-task.ps1"; $self = "C:\\Users\\falle\\OneDrive\\Desktop\\rick-hermes-brain\\scripts\\rick-controller-wake-once.ps1"; $Id = "dhg_0123456789abcdef0123"',
        `foreach ($f in @(${files.map((f) => `'${f}'`).join(",")})) {`,
        "  $ast = [Management.Automation.Language.Parser]::ParseFile($f, [ref]$null, [ref]$null)",
        "  $calls = $ast.FindAll({ param($n) $n -is [Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'New-RickHiddenTr' }, $true)",
        '  foreach ($c in $calls) { $tr = Invoke-Expression $c.Extent.Text; "TRLEN|" + (Split-Path $f -Leaf) + "|" + (ConvertTo-RickSchtasksArg $tr).Length }',
        "}",
      ].join("\r\n"),
    );
    const out = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", win(script)], { encoding: "utf8", timeout: 100_000, cwd: work });
    const rows = out.split(/\r?\n/).filter((l) => l.startsWith("TRLEN|")).map((l) => l.split("|"));
    assert.ok(rows.length >= 10, `every registration call was measured: ${out}`);
    for (const [, file, len] of rows) assert.ok(Number(len) <= 261, `${file}: /TR is ${len} characters (limit 261)`);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test("the survive-reboots and nightly-backup scripts find the launcher helper from either copy too", () => {
  for (const f of ["scripts/rick-survive-reboots.ps1", "control-center/lib/rick-survive-reboots.ps1", "scripts/rick-nightly-backup.ps1", "control-center/lib/rick-nightly-backup.ps1"]) {
    const text = fs.readFileSync(path.join(root, f), "utf8");
    assert.match(text, /\(Split-Path -Parent \$PSScriptRoot\) "scripts\\rick-hidden-launcher\.ps1"/, `${f} also looks in ..\\scripts`);
    assert.match(text, /\$HermesHome "scripts\\rick-hidden-launcher\.ps1"/, `${f} also looks in hermes\\scripts`);
  }
});

test("a task still on the OLD wscript wrapper counts as current (a non-admin sync must not try the admin-only re-create), and the .vbs it needs is still written", () => {
  for (const name of ["rick-survive-reboots", "rick-nightly-backup"]) {
    const src = fs.readFileSync(path.join(root, "scripts", `${name}.ps1`), "utf8");
    assert.equal(src, fs.readFileSync(path.join(root, "control-center", "lib", `${name}.ps1`), "utf8"), `${name}: the control-center copy matches`);
    assert.match(src, /Test-RickLegacyWscriptExec/, `${name}: knows the old action`);
    assert.match(src, /NOTE=RUN_Install-RickHiddenTasks/, `${name}: tells Michael to run the installer`);
    assert.match(src, new RegExp(`Join-Path \\$HermesHome "${name}-launch\\.vbs"`), `${name}: keeps writing the .vbs the old action runs`);
    assert.ok(src.indexOf("TASK_ALREADY_CURRENT") < src.indexOf("& schtasks.exe /Create"), `${name}: keeps before it creates`);
  }
});

test("THE REAL STATE CHECKS: hidden and legacy tasks are kept, anything else is replaced", { skip: !windowsPowerShell, timeout: 120_000 }, () => {
  const win = (p: string) => execFileSync("wslpath", ["-w", p], { encoding: "utf8" }).trim();
  const winTemp = execFileSync("powershell.exe", ["-NoProfile", "-Command", "[IO.Path]::GetTempPath()"], { encoding: "utf8", timeout: 30_000 }).trim();
  const work = fs.mkdtempSync(path.join(execFileSync("wslpath", ["-u", winTemp], { encoding: "utf8" }).trim(), "rick-state-test-"));
  try {
    const script = path.join(work, "state.ps1");
    // schtasks.exe is replaced by a function that prints a canned task XML; the real Test-Rick*TaskCurrent functions are cut out of the real scripts.
    fs.writeFileSync(
      script,
      [
        '$ErrorActionPreference = "Stop"',
        `. '${win(path.join(root, "scripts", "rick-hidden-launcher.ps1"))}'`,
        '$script:Xml = ""',
        "function schtasks.exe { $global:LASTEXITCODE = 0; $script:Xml }",
        "function FnText($file, $fn) { $ast = [Management.Automation.Language.Parser]::ParseFile($file, [ref]$null, [ref]$null); $f = $ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $fn }, $true); $f.Extent.Text }",
        `. ([scriptblock]::Create((FnText '${win(path.join(root, "scripts", "rick-survive-reboots.ps1"))}' 'Test-RickSurviveTaskCurrent')))`,
        `. ([scriptblock]::Create((FnText '${win(path.join(root, "scripts", "rick-nightly-backup.ps1"))}' 'Test-RickNightlyTaskCurrent')))`,
        '$TaskName = "RickSurviveReboots"',
        '$cmd = "C:\\h\\x-launch.cmd"',
        'function Xml($trigger, $cmdText, $argText, $enabled = "true") { "<Task><Triggers>$trigger</Triggers><Settings><Enabled>$enabled</Enabled></Settings><Actions><Exec><Command>$cmdText</Command><Arguments>$argText</Arguments></Exec></Actions></Task>" }',
        '$logon = "<LogonTrigger><Enabled>true</Enabled></LogonTrigger>"',
        '$daily = "<CalendarTrigger><StartBoundary>2026-01-01T02:30:00</StartBoundary><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger>"',
        '$cases = @(',
        '  @("hidden", (Xml $logon "C:\\h\\bin\\RickHidden.exe" "-- cmd.exe /c C:\\h\\x-launch.cmd"), "HIDDEN"),',
        '  @("legacy //B", (Xml $logon "wscript.exe" "//B C:\\h\\x-launch.vbs"), "LEGACY"),',
        '  @("legacy quoted", (Xml $logon "wscript.exe" "//B `"C:\\h\\x-launch.vbs`""), "LEGACY"),',
        '  @("legacy someone else vbs", (Xml $logon "wscript.exe" "//B C:\\h\\other.vbs"), ""),',
        '  @("powershell directly", (Xml $logon "powershell.exe" "-File x.ps1"), ""),',
        '  @("disabled", (Xml $logon "wscript.exe" "//B C:\\h\\x-launch.vbs" "false"), ""),',
        '  @("no logon trigger", (Xml "" "wscript.exe" "//B C:\\h\\x-launch.vbs"), "")',
        ')',
        'foreach ($c in $cases) { $script:Xml = $c[1]; "survive|" + $c[0] + "|" + (Test-RickSurviveTaskCurrent -CmdPath $cmd) + "|" + $c[2] }',
        '$cases = @(',
        '  @("hidden", (Xml $daily "C:\\h\\bin\\RickHidden.exe" "-- cmd.exe /c C:\\h\\x-launch.cmd"), "HIDDEN"),',
        '  @("legacy", (Xml $daily "wscript.exe" "C:\\h\\x-launch.vbs"), "LEGACY"),',
        '  @("legacy quoted", (Xml $daily "wscript.exe" "`"C:\\h\\x-launch.vbs`""), "LEGACY"),',
        '  @("not daily 02:30", (Xml "<CalendarTrigger><StartBoundary>2026-01-01T05:00:00</StartBoundary><ScheduleByDay><DaysInterval>1</DaysInterval></ScheduleByDay></CalendarTrigger>" "wscript.exe" "C:\\h\\x-launch.vbs"), "")',
        ')',
        'foreach ($c in $cases) { $script:Xml = $c[1]; "nightly|" + $c[0] + "|" + (Test-RickNightlyTaskCurrent -Name "RickNightlyBackup" -CmdPath $cmd) + "|" + $c[2] }',
      ].join("\r\n"),
    );
    const out = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", win(script)], { encoding: "utf8", timeout: 100_000, cwd: work });
    const rows = out.split(/\r?\n/).filter((l) => /^(survive|nightly)\|/.test(l));
    assert.equal(rows.length, 11, out);
    for (const row of rows) {
      const [which, label, got, want] = row.split("|");
      assert.equal(got, want, `${which} / ${label}`);
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
