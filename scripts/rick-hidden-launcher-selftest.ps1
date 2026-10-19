<#
  rick-hidden-launcher-selftest.ps1 - proves, on this PC, that RickHidden.exe builds and does what Rick's scheduled tasks rely on.
  Run by the doctor once a day (from the scheduled environment) and by hand:
    powershell -NoProfile -ExecutionPolicy Bypass -File rick-hidden-launcher-selftest.ps1
  Prints HIDDEN_LAUNCHER_SELFTEST=PASS or HIDDEN_LAUNCHER_SELFTEST=FAIL <what failed>. Works in a temporary folder and cleans up after itself.
#>
$ErrorActionPreference = "Stop"
$fails = New-Object System.Collections.Generic.List[string]
$work = Join-Path ([IO.Path]::GetTempPath()) ("rick-hidden-selftest-" + [guid]::NewGuid().ToString("N"))
try {
  New-Item -ItemType Directory -Force -Path $work | Out-Null
  . (Join-Path $PSScriptRoot "rick-hidden-launcher.ps1")
  $exe = Ensure-RickHiddenLauncher -HermesHome $work
  if (-not $exe -or -not (Test-Path -LiteralPath $exe)) { throw "RickHidden.exe could not be built" }
  $b = [IO.File]::ReadAllBytes($exe); $pe = [BitConverter]::ToInt32($b, 0x3c)
  if ([BitConverter]::ToUInt16($b, $pe + 24 + 68) -ne 2) { $fails.Add("not a Windows-subsystem program") }
  $p = Start-Process $exe -ArgumentList "--log `"$work\run-{stamp}.log`" -- cmd.exe /c `"echo hi %RICK_STAMP% & exit /b 7`"" -Wait -PassThru -WorkingDirectory $work
  if ($p.ExitCode -ne 7) { $fails.Add("exit code " + $p.ExitCode + " instead of 7") }
  if (-not (Get-ChildItem $work -Filter "run-*.log" | Where-Object { $_.Name -match '^run-\d{14}\.log$' })) { $fails.Add("no timestamped log") }
  Add-Type -Namespace RickSelf -Name K -MemberDefinition '[DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();'
  $q = Start-Process $exe -ArgumentList "--log `"$work\win.log`" -- powershell.exe -NoProfile -Command `"Add-Type -Namespace W -Name U -MemberDefinition '[DllImport(\`"kernel32.dll\`")] public static extern System.IntPtr GetConsoleWindow();'; 'consolehwnd=' + [W.U]::GetConsoleWindow()`"" -Wait -PassThru -WorkingDirectory $work
  if ((Get-Content "$work\win.log" -Raw) -notmatch "consolehwnd=0") { $fails.Add("the program it starts has a console window") }
  # --timeout: the program is stopped and the launcher returns 124 (tasks rely on it to never hang)
  $t1 = Get-Date
  $to = Start-Process $exe -ArgumentList "--timeout 2 -- ping.exe -n 30 127.0.0.1" -Wait -PassThru -WorkingDirectory $work
  if ($to.ExitCode -ne 124) { $fails.Add("--timeout returned " + $to.ExitCode + " instead of 124") }
  elseif (((Get-Date) - $t1).TotalSeconds -gt 15) { $fails.Add("--timeout did not stop the job in time") }
  $t0 = Get-Date
  $d = [Diagnostics.Process]::Start($exe, "--detach -- cmd.exe /c ping -n 3 127.0.0.1 > nul")
  $d.WaitForExit()
  if (((Get-Date) - $t0).TotalSeconds -gt 2) { $fails.Add("--detach waited for the job") }
} catch {
  $fails.Add($_.Exception.Message)
} finally {
  Start-Sleep -Seconds 4
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
if ($fails.Count) { Write-Output ("HIDDEN_LAUNCHER_SELFTEST=FAIL " + ($fails -join "; ")); exit 1 }
Write-Output "HIDDEN_LAUNCHER_SELFTEST=PASS built, exit code kept, timestamped log, no console window, --timeout stops the job, --detach returns at once"
