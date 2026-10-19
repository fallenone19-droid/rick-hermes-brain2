import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { liveTasksNotHidden, visibleTaskRegistrations, visibleTaskRegistrationsInRepo } from "./hidden-tasks";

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

test("the live check names every task whose stored action is not the hidden launcher", () => {
  const live = [
    { name: "RickA", command: "C:\\Users\\falle\\AppData\\Local\\hermes\\bin\\RickHidden.exe", args: "-- cmd.exe /c a.cmd" },
    { name: "RickB", command: "wscript.exe", args: "//B x.vbs" },
    { name: "RickC", command: "powershell.exe", args: "-NoProfile -File c.ps1" },
    { name: "RickD", command: "C:\\Windows\\System32\\conhost.exe", args: "--headless powershell.exe -File d.ps1" },
  ];
  assert.deepEqual(liveTasksNotHidden(live), ["RickB", "RickC"]);
});

// The launcher itself, run for real, when this PC has Windows PowerShell (WSL on Michael's PC): it builds, passes the exit code, the log,
// the timestamp, and has no console window.
const windowsPowerShell = (() => {
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-Command", "exit 0"], { stdio: "ignore", timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
})();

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
      ].join("\r\n"),
    );
    const out = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", win(script)], { encoding: "utf8", timeout: 150_000, cwd: work });
    assert.match(out, /subsystem=2/, "a Windows-subsystem program: it opens no console of its own");
    assert.match(out, /exit=7/);
    assert.match(out, /hello \d{14}/, "RICK_STAMP is a timestamp the program did not need a second process for");
    assert.match(out, /timeout=124/);
    assert.match(out, /consolehwnd=0/, "the program it starts has no console window");
    assert.match(out, /tr="?\S*RickHidden\.exe"? -- cmd\.exe \/c "C:\\a b\\x\.cmd"/);
    assert.ok(fs.readdirSync(work).some((f) => /^run-\d{14}\.log$/.test(f)), "the log file name got the timestamp");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
});
