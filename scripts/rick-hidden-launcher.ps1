<#
  rick-hidden-launcher.ps1 - dot-source this from any script that registers a Rick Windows scheduled task.

  Why: Task Scheduler starting powershell.exe, cmd.exe or wscript.exe directly shows a console window for a moment, steals focus and
  interrupts Michael's games. Every Rick task is started through RickHidden.exe instead: a Windows-subsystem program (no console, no
  window, no focus) that starts the real command with CREATE_NO_WINDOW and returns its exit code. It does not depend on VBScript
  (being removed from Windows) or on Windows 11 only features.

    . (Join-Path $PSScriptRoot "rick-hidden-launcher.ps1")
    $tr = New-RickHiddenTr -HermesHome $HermesHome -Program "cmd.exe" -Arguments @("/c", $cmdPath)
    schtasks.exe /Create /TN RickX /TR $tr /SC MINUTE /MO 5 /F /RL LIMITED

  The exe is built on this PC by Windows PowerShell (Add-Type, no other tools) into <hermes>\bin\RickHidden.exe and rebuilt only when
  this file's source changes (its SHA-256 is kept next to it). If it cannot be built, the task is registered through
  conhost.exe --headless (Windows 11) and the failure is printed; if that is missing too the registration stops: a task is never
  registered with a visible launcher without saying so.
#>

$script:RickHiddenSource = @'
// RickHidden.exe: starts one program with NO console window, waits for it, and returns its exit code.
// Task Scheduler runs this (a Windows-subsystem program, so it never opens a window itself) instead of powershell.exe or cmd.exe,
// which would flash a console on every run. Built on the PC by rick-hidden-launcher.ps1 (C# 5, no extra tools needed).
//
//   RickHidden.exe [--detach] [--log <file>] [--latest <file>] [--timeout <seconds>] -- <program> [arguments...]
//
//   --log     the program's output (stdout and stderr) goes to this file; {stamp} in the path becomes yyyyMMddHHmmss
//   --latest  after the program ends, the log is copied to this file
//   --detach  start the program and return 0 at once without waiting (what the old wscript.exe //B wrapper did; the program keeps running)
//   --timeout kill the program (and everything it started) after this many seconds; exit code 124
// The child gets RICK_STAMP=yyyyMMddHHmmss in its environment (a timestamp without starting a second process).
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

public static class RickHidden
{
    static int Main(string[] args)
    {
        string log = null, latest = null;
        int timeout = 0;
        bool detach = false;
        string commandLine = Environment.CommandLine;
        int sep = commandLine.IndexOf(" -- ", StringComparison.Ordinal);
        if (sep < 0) return 64;
        string rest = commandLine.Substring(sep + 4).Trim();
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--") break;
            if (args[i] == "--log" && i + 1 < args.Length) log = args[++i];
            else if (args[i] == "--detach") detach = true;
            else if (args[i] == "--latest" && i + 1 < args.Length) latest = args[++i];
            else if (args[i] == "--timeout" && i + 1 < args.Length) int.TryParse(args[++i], out timeout);
            else return 64;
        }
        if (rest.Length == 0) return 64;
        string program, arguments = "";
        if (rest[0] == '"')
        {
            int close = rest.IndexOf('"', 1);
            if (close < 0) return 64;
            program = rest.Substring(1, close - 1);
            arguments = rest.Substring(close + 1).Trim();
        }
        else
        {
            int space = rest.IndexOf(' ');
            program = space < 0 ? rest : rest.Substring(0, space);
            arguments = space < 0 ? "" : rest.Substring(space + 1).Trim();
        }
        string stamp = DateTime.Now.ToString("yyyyMMddHHmmss");
        StreamWriter writer = null;
        if (detach) { log = null; latest = null; timeout = 0; }
        if (log != null)
        {
            log = log.Replace("{stamp}", stamp);
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(log)));
            writer = new StreamWriter(new FileStream(log, FileMode.Create, FileAccess.Write, FileShare.ReadWrite), new UTF8Encoding(false));
            writer.AutoFlush = true;
        }
        ProcessStartInfo psi = new ProcessStartInfo(program, arguments);
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.WindowStyle = ProcessWindowStyle.Hidden;
        psi.EnvironmentVariables["RICK_STAMP"] = stamp;
        if (writer != null)
        {
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
        }
        Process p;
        try { p = Process.Start(psi); }
        catch (Exception e)
        {
            if (writer != null) { writer.WriteLine("RickHidden could not start " + program + ": " + e.Message); writer.Close(); }
            return 127;
        }
        if (detach) return 0;
        object gate = new object();
        if (writer != null)
        {
            DataReceivedEventHandler pipe = delegate (object s, DataReceivedEventArgs d) { if (d.Data != null) lock (gate) { writer.WriteLine(d.Data); } };
            p.OutputDataReceived += pipe;
            p.ErrorDataReceived += pipe;
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
        }
        int code;
        if (timeout > 0 && !p.WaitForExit(timeout * 1000))
        {
            try { Process.Start(new ProcessStartInfo("taskkill.exe", "/PID " + p.Id + " /T /F") { UseShellExecute = false, CreateNoWindow = true }).WaitForExit(15000); } catch { }
            code = 124;
        }
        else
        {
            p.WaitForExit();
            code = p.ExitCode;
        }
        if (writer != null)
        {
            Thread.Sleep(50);
            lock (gate) { writer.Close(); }
            if (latest != null) { try { File.Copy(log, latest, true); } catch { } }
        }
        return code;
    }
}
'@

function Get-RickHiddenSourceHash {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { return ([System.BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($script:RickHiddenSource))) -replace "-", "").ToLowerInvariant() } finally { $sha.Dispose() }
}

# Builds <hermes>\bin\RickHidden.exe when it is missing or older than this source. Returns the path, or $null when it cannot be built.
function Ensure-RickHiddenLauncher {
  param([Parameter(Mandatory = $true)][string]$HermesHome)
  $bin = Join-Path $HermesHome "bin"
  $exe = Join-Path $bin "RickHidden.exe"
  $pin = Join-Path $bin "RickHidden.source.sha256"
  $want = Get-RickHiddenSourceHash
  $tmp = $null
  try {
    if ((Test-Path -LiteralPath $exe) -and (Test-Path -LiteralPath $pin) -and ((Get-Content -LiteralPath $pin -Raw).Trim() -eq $want)) { return $exe }
    New-Item -ItemType Directory -Force -Path $bin | Out-Null
    $tmp = Join-Path $bin ("RickHidden.build-" + [guid]::NewGuid().ToString("N") + ".exe")
    Add-Type -TypeDefinition $script:RickHiddenSource -OutputAssembly $tmp -OutputType WindowsApplication -ErrorAction Stop
    # A running copy cannot be replaced: the move fails and the old (same-behaviour) copy stays until the next registration.
    Move-Item -LiteralPath $tmp -Destination $exe -Force -ErrorAction Stop
    Set-Content -LiteralPath $pin -Value $want -Encoding ASCII
    return $exe
  } catch {
    # Write-Host, never Write-Output: this function RETURNS the path, and anything written to the output stream would become the "path".
    Write-Host ("HIDDEN_LAUNCHER_BUILD_FAILED=" + $_.Exception.Message)
    if ($tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
    if (Test-Path -LiteralPath $exe) { return $exe }
    return $null
  }
}

function ConvertTo-RickTaskArg([string]$Text) {
  if ($Text -match '[\s"]') { return '"' + ($Text -replace '"', '\"') + '"' }
  return $Text
}

# The program and arguments Task Scheduler runs: RickHidden.exe [options] -- <program> <arguments>. Returns "<exe> <arguments>" split in two for
# Register-ScheduledTask, or one string for schtasks /TR (New-RickHiddenTr).
function Get-RickHiddenAction {
  param(
    [Parameter(Mandatory = $true)][string]$HermesHome,
    [Parameter(Mandatory = $true)][string]$Program,
    [string[]]$Arguments = @(),
    [string]$LogPath = "",
    [string]$LatestPath = "",
    [int]$TimeoutSeconds = 0,
    [switch]$Detach
  )
  $inner = (@($Program) + @($Arguments) | ForEach-Object { ConvertTo-RickTaskArg $_ }) -join " "
  $exe = Ensure-RickHiddenLauncher -HermesHome $HermesHome
  if ($exe) {
    $opts = @()
    if ($Detach) { $opts += "--detach" }
    if ($LogPath) { $opts += @("--log", (ConvertTo-RickTaskArg $LogPath)) }
    if ($LatestPath) { $opts += @("--latest", (ConvertTo-RickTaskArg $LatestPath)) }
    if ($TimeoutSeconds -gt 0) { $opts += @("--timeout", [string]$TimeoutSeconds) }
    return @{ Execute = $exe; Arguments = ((@($opts) + @("--", $inner)) -join " "); Via = "RickHidden.exe" }
  }
  $conhost = Join-Path $env:SystemRoot "System32\conhost.exe"
  if ((Test-Path -LiteralPath $conhost) -and [Environment]::OSVersion.Version.Build -ge 22000 -and -not $LogPath -and -not $Detach) {
    Write-Host "HIDDEN_LAUNCHER_FALLBACK=conhost --headless"
    return @{ Execute = $conhost; Arguments = ("--headless " + $inner); Via = "conhost --headless" }
  }
  throw "HIDDEN_LAUNCHER_UNAVAILABLE: RickHidden.exe could not be built and conhost --headless cannot replace it; the task was not registered with a visible launcher."
}

function New-RickHiddenTr {
  param(
    [Parameter(Mandatory = $true)][string]$HermesHome,
    [Parameter(Mandatory = $true)][string]$Program,
    [string[]]$Arguments = @(),
    [string]$LogPath = "",
    [string]$LatestPath = "",
    [int]$TimeoutSeconds = 0,
    [switch]$Detach
  )
  $a = Get-RickHiddenAction -HermesHome $HermesHome -Program $Program -Arguments $Arguments -LogPath $LogPath -LatestPath $LatestPath -TimeoutSeconds $TimeoutSeconds -Detach:$Detach
  return ((ConvertTo-RickTaskArg $a.Execute) + " " + $a.Arguments)
}

# True when a task's action (the Command and Arguments Task Scheduler stores) is the hidden launcher running something that mentions $Target.
function Test-RickHiddenExec {
  param([string]$Command, [string]$Arguments, [string]$Target = "")
  $exe = ([string]$Command).Trim().Trim('"')
  $name = [System.IO.Path]::GetFileName($exe)
  $viaExe = ($name -ieq "RickHidden.exe")
  $viaConhost = ($name -ieq "conhost.exe" -and ([string]$Arguments) -match '^\s*--headless\s')
  if (-not ($viaExe -or $viaConhost)) { return $false }
  if ($Target -and (([string]$Arguments) -replace '"', '').IndexOf(($Target -replace '"', ''), [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { return $false }
  return $true
}

# True when a task's action is the OLD wrapper: wscript.exe (with or without //B) running the .vbs that belongs to $CmdPath (same name, .vbs).
# A task like that still works; it is only visible. A non-admin sync must keep it (the admin-only re-create would fail) until
# Install-RickHiddenTasks.ps1 converts it.
function Test-RickLegacyWscriptExec {
  param([string]$Command, [string]$Arguments, [string]$CmdPath)
  $name = [System.IO.Path]::GetFileName(([string]$Command).Trim().Trim('"'))
  if ($name -ine "wscript.exe") { return $false }
  $vbs = [System.IO.Path]::ChangeExtension(($CmdPath -replace '"', ''), ".vbs")
  $given = (([string]$Arguments) -replace '//[A-Za-z]+', '') -replace '"', ''
  return ($given.Trim() -ieq $vbs)
}

# schtasks.exe /Create /TR takes the whole command as ONE argument. Windows PowerShell 5.1 does not escape quotes inside a native argument,
# so a path with spaces (quoted inside the /TR text) must be escaped by hand there; without any quote this changes nothing.
function ConvertTo-RickSchtasksArg([string]$Text) {
  if ($PSVersionTable.PSVersion.Major -le 5) { return ($Text -replace '"', '\"') }
  return $Text
}
