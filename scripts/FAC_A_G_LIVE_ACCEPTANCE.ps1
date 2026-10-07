#Requires -Version 5.1
# =============================================================================
# FAC_A_G_LIVE_ACCEPTANCE.ps1  -  Windows live acceptance harness, phases A-G + CC + REPLACEABILITY
# Repaired harness (ACC-001 .. ACC-020). HARNESS ONLY - no FAC production TS/Python is touched.
#
# Paste-runnable as ONE block in Windows PowerShell 5.1, or run as a file.
# ASCII only. No param() block (so it can be pasted). Options are env vars FAC_ACC_*.
#
# Hard rules honoured here:
#   * Native calls: System.Diagnostics.Process + RedirectStandard* + ReadToEndAsync on BOTH
#     streams immediately after Start + WaitForExit(timeout). ExitCode is the ONLY authority.
#     No DataReceived handlers, no BeginOutputReadLine, no Start-Process, no ArgumentList API.
#   * Gate is written ONLY to Desktop\.hermes\development\discord-human-gates.
#   * Waiting ledger is written ONLY at HermesHome\rick-waiting-tasks\WAITING_TASKS.json.
#   * Phases D and G NEVER invoke the wake consumer (MANUAL_WAKE=NO). Wake is event-driven.
#   * Cursor launch is BLOCKED_HUMAN (incremental spend). Observe is a real GET. Key never logged.
#   * Exit code is derived from the verdict. There is no unconditional success exit.
#
# Env options (all optional):
#   FAC_ACC_SKIP_SYNC=1                 verify-only for phase A (do not run canonical sync)
#   FAC_ACC_DISTRO=Ubuntu               WSL distro
#   FAC_ACC_RUN_ID=<id>                 override acceptance run id
#   FAC_ACC_D_POLL_SEC=180              phase D human-approve poll window
#   FAC_ACC_G_GRACE_SEC=180             grace added to the 10 minute park deadline
#   FAC_ACC_G_LATE_APPROVE_WAIT_SEC=600 window for the human late approval
#   FAC_ACC_G_RESUME_WAIT_SEC=240       window for the controller resume chain after late approve
#   FAC_ACC_CONTINUE_ON_FAIL=1          DEFAULT: keep running live phases after an A/B failure (set 0 to stop)
#   FAC_ACC_KEEP_ROWS=1                 DEFAULT: keep acceptance evidence rows (set 0 to opt-in cleanup)
#   FAC_ACC_ROADMAP_TASKS_PATH=<path>   acceptance roadmap ledger path
# =============================================================================

$script:FacPriorEap = $ErrorActionPreference
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$script:FacConst = [ordered]@{
  # After product repair land: resolve from FAC_ACC_EXPECTED_COMMIT or sync stamps / WSL origin/main.
  # Do NOT hardcode a stale merge SHA (PR424 6c0d0a25 is SUPERSEDED once this repair lands).
  ExpectedCommit      = ""
  CanonicalSync       = "C:\Users\falle\AppData\Local\Rick\rick-canonical-sync.ps1"
  Desktop             = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
  CanonicalLinuxRepo  = "/home/omni/rick-hermes-brain2"
  CanonicalWslRuntime = "/home/omni/rick-canonical-runtime"
  CursorAgentId       = "bc-d76fcb4f-44a3-4612-8599-9389ed284b54"
  CursorApiBase       = "https://api.cursor.com/v1"
  ApprovalsChannelId  = "1555002829209600060"
  ApprovalsChannel    = "#ricks-approvals"
  AcceptanceScope     = "FAC_LIVE_ACCEPTANCE_TEST_ONLY_NOOP"
  CcPort              = 8788
  PermanentAiCount    = 32
  ForegroundWaitSec   = 600
}

$script:FacKv = New-Object System.Collections.ArrayList
$script:FacKvMap = @{}
$script:FacFailures = New-Object System.Collections.ArrayList
$script:FacPhases = [ordered]@{}
$script:FacSecrets = New-Object System.Collections.ArrayList
$script:FacManualWakeCount = 0
$script:FacLogPath = $null
$script:FacJsonSer = $null
$script:FacDistro = "Ubuntu"
$script:P = $null
$script:FacRunId = ""
$script:FacRunSuffix = ""
$script:FacStartUtc = [datetime]::UtcNow
$script:FacBefore = $null
$script:FacAcceptance = [ordered]@{ gates = (New-Object System.Collections.ArrayList); taskIds = (New-Object System.Collections.ArrayList) }
$script:FacExtra = [ordered]@{}
$script:FacDispatchedGates = New-Object System.Collections.ArrayList

# ----------------------------------------------------------------------------
# Generic helpers
# ----------------------------------------------------------------------------
function Get-FacUtcNow {
  return [datetime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
}

function Get-FacEnvText {
  param([string]$Name, [string]$Default = "")
  $v = [Environment]::GetEnvironmentVariable($Name)
  if ([string]::IsNullOrWhiteSpace($v)) { return $Default }
  return $v.Trim()
}

function Get-FacEnvInt {
  param([string]$Name, [int]$Default)
  $v = Get-FacEnvText -Name $Name -Default ""
  if ($v -match '^\d+$') { return [int]$v }
  return $Default
}

function Protect-FacText {
  param([string]$Text)
  if ($null -eq $Text) { return "" }
  $t = $Text
  foreach ($s in $script:FacSecrets) {
    if ($s -and ([string]$s).Length -ge 6) { $t = $t.Replace([string]$s, "[REDACTED]") }
  }
  $t = [regex]::Replace($t, '(?i)\b(CURSOR_API_KEY|DISCORD_BOT_TOKEN|OPENAI_API_KEY|HERMES_API_KEY)\s*[=:]\s*\S+', '$1=[REDACTED]')
  $t = [regex]::Replace($t, '(?i)(Authorization:\s*)(Basic|Bearer)\s+\S+', '$1$2 [REDACTED]')
  $t = [regex]::Replace($t, '(?i)\b(Basic|Bearer)\s+[A-Za-z0-9+/=._\-]{16,}', '$1 [REDACTED]')
  $t = [regex]::Replace($t, '\b(crsr|key|sk|ghp|xoxb|xoxp|xoxa)[_\-][A-Za-z0-9_\-]{16,}', '[REDACTED]')
  return $t
}

function Write-FacLog {
  param([string]$Line)
  $t = Protect-FacText -Text $Line
  Write-Host $t
  if ($script:FacLogPath) {
    try {
      [System.IO.File]::AppendAllText($script:FacLogPath, ($t + "`n"), (New-Object System.Text.UTF8Encoding $false))
    } catch { }
  }
}

function Add-FacKv {
  param([string]$Key, [string]$Value)
  $v = Protect-FacText -Text ([string]$Value)
  [void]$script:FacKv.Add(($Key + "=" + $v))
  $script:FacKvMap[$Key] = $v
  Write-FacLog -Line ($Key + "=" + $v)
}

function Get-FacKvValue {
  param([string]$Key)
  if ($script:FacKvMap.ContainsKey($Key)) { return [string]$script:FacKvMap[$Key] }
  return ""
}

function Add-FacFailure {
  param([string]$Phase, [string]$Code, [string]$Detail = "")
  $row = [ordered]@{
    phase  = $Phase
    code   = $Code
    detail = (Protect-FacText -Text $Detail)
    at     = (Get-FacUtcNow)
  }
  [void]$script:FacFailures.Add($row)
  Write-FacLog -Line ("FAILURE phase=" + $Phase + " code=" + $Code + " detail=" + $row.detail)
}

function Add-FacCheck {
  param([string]$Phase, [string]$Key, [bool]$Ok, [string]$Detail = "", [string]$FailCode = "")
  if ($Ok) {
    Add-FacKv -Key $Key -Value "PASS"
  } else {
    Add-FacKv -Key $Key -Value "FAIL"
    $code = $FailCode
    if (-not $code) { $code = $Key }
    Add-FacFailure -Phase $Phase -Code $code -Detail $Detail
  }
}

function Get-FacPhaseFailureCount {
  param([string]$Phase)
  $n = 0
  foreach ($f in $script:FacFailures) { if ([string]$f.phase -eq $Phase) { $n++ } }
  return $n
}

function Set-FacPhase {
  param([string]$Phase, [string]$Status, [string]$Reason = "")
  $script:FacPhases[$Phase] = [ordered]@{
    phase  = $Phase
    status = $Status
    reason = $Reason
    at     = (Get-FacUtcNow)
  }
  Add-FacKv -Key ("PHASE_" + $Phase) -Value $Status
  if ($Reason) { Add-FacKv -Key ("PHASE_" + $Phase + "_REASON") -Value $Reason }
}

function Complete-FacPhase {
  param([string]$Phase, [string]$NonPassStatus = "", [string]$NonPassReason = "")
  $n = Get-FacPhaseFailureCount -Phase $Phase
  if ($n -gt 0) {
    Set-FacPhase -Phase $Phase -Status "FAIL" -Reason ("failures=" + $n)
  } elseif ($NonPassStatus) {
    Set-FacPhase -Phase $Phase -Status $NonPassStatus -Reason $NonPassReason
  } else {
    Set-FacPhase -Phase $Phase -Status "PASS"
  }
}

function Get-FacPhaseStatus {
  param([string]$Phase)
  if ($script:FacPhases.Contains($Phase)) { return [string]$script:FacPhases[$Phase].status }
  return "NOT_RUN"
}

function Get-FacList {
  param($Value)
  $l = New-Object System.Collections.ArrayList
  if ($null -eq $Value) { return ,$l }
  if (($Value -is [string]) -or ($Value -is [System.Collections.IDictionary])) {
    [void]$l.Add($Value)
    return ,$l
  }
  if ($Value -is [System.Collections.IEnumerable]) {
    foreach ($x in $Value) { [void]$l.Add($x) }
    return ,$l
  }
  [void]$l.Add($Value)
  return ,$l
}

function Test-FacIsArray {
  param($Value)
  if ($null -eq $Value) { return $false }
  if ($Value -is [string]) { return $false }
  if ($Value -is [System.Collections.IDictionary]) { return $false }
  return ($Value -is [System.Collections.IEnumerable])
}

# ----------------------------------------------------------------------------
# JSON (ACC-015/016): own serializer so arrays are ALWAYS arrays (PS 5.1 ConvertTo-Json
# unwraps single-element arrays and turns empty arrays into null) and strict booleans.
# ----------------------------------------------------------------------------
function ConvertTo-FacJsonString {
  param([string]$S)
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  foreach ($ch in $S.ToCharArray()) {
    $c = [int]$ch
    if ($c -eq 34) {
      [void]$sb.Append('\"')
    } elseif ($c -eq 92) {
      [void]$sb.Append('\\')
    } elseif ($c -eq 10) {
      [void]$sb.Append('\n')
    } elseif ($c -eq 13) {
      [void]$sb.Append('\r')
    } elseif ($c -eq 9) {
      [void]$sb.Append('\t')
    } elseif ($c -eq 8) {
      [void]$sb.Append('\b')
    } elseif ($c -eq 12) {
      [void]$sb.Append('\f')
    } elseif (($c -lt 32) -or ($c -gt 126)) {
      [void]$sb.Append(('\u{0:x4}' -f $c))
    } else {
      [void]$sb.Append($ch)
    }
  }
  [void]$sb.Append('"')
  return $sb.ToString()
}

function ConvertTo-FacJson {
  param($Value, [int]$Level = 0)
  $pad = ''.PadLeft(2 * ($Level + 1))
  $padEnd = ''.PadLeft(2 * $Level)
  $inv = [System.Globalization.CultureInfo]::InvariantCulture
  if ($null -eq $Value) { return "null" }
  if ($Value -is [string]) { return (ConvertTo-FacJsonString -S $Value) }
  if ($Value -is [char]) { return (ConvertTo-FacJsonString -S ([string]$Value)) }
  if ($Value -is [bool]) { if ($Value) { return "true" } else { return "false" } }
  if ($Value -is [datetime]) {
    return (ConvertTo-FacJsonString -S ($Value.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")))
  }
  if (($Value -is [double]) -or ($Value -is [single])) {
    $d = [double]$Value
    if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { return "null" }
    return ([System.Convert]::ToString($d, $inv))
  }
  if (($Value -is [int]) -or ($Value -is [long]) -or ($Value -is [int16]) -or ($Value -is [byte]) -or
      ($Value -is [uint16]) -or ($Value -is [uint32]) -or ($Value -is [uint64]) -or ($Value -is [decimal])) {
    return ([System.Convert]::ToString($Value, $inv))
  }
  if ($Value -is [System.Collections.IDictionary]) {
    if ($Value.Count -eq 0) { return "{}" }
    $parts = New-Object System.Collections.ArrayList
    foreach ($k in $Value.Keys) {
      $kv = ConvertTo-FacJson -Value $Value[$k] -Level ($Level + 1)
      [void]$parts.Add($pad + (ConvertTo-FacJsonString -S ([string]$k)) + ": " + $kv)
    }
    return ("{`n" + ($parts -join ",`n") + "`n" + $padEnd + "}")
  }
  if ($Value -is [System.Management.Automation.PSCustomObject]) {
    $props = New-Object System.Collections.ArrayList
    foreach ($p in $Value.PSObject.Properties) {
      if ($p.MemberType -eq 'NoteProperty') { [void]$props.Add($p) }
    }
    if ($props.Count -eq 0) { return "{}" }
    $parts = New-Object System.Collections.ArrayList
    foreach ($p in $props) {
      $kv = ConvertTo-FacJson -Value $p.Value -Level ($Level + 1)
      [void]$parts.Add($pad + (ConvertTo-FacJsonString -S ([string]$p.Name)) + ": " + $kv)
    }
    return ("{`n" + ($parts -join ",`n") + "`n" + $padEnd + "}")
  }
  if ($Value -is [System.Collections.IEnumerable]) {
    $items = New-Object System.Collections.ArrayList
    foreach ($x in $Value) {
      $xv = ConvertTo-FacJson -Value $x -Level ($Level + 1)
      [void]$items.Add($pad + $xv)
    }
    if ($items.Count -eq 0) { return "[]" }
    return ("[`n" + ($items -join ",`n") + "`n" + $padEnd + "]")
  }
  return (ConvertTo-FacJsonString -S ([string]$Value))
}

function Read-FacJsonText {
  param([string]$Text)
  if ($null -eq $Text) { return $null }
  $t = $Text.TrimStart([char]0xFEFF)
  if ([string]::IsNullOrWhiteSpace($t)) { return $null }
  if ($null -eq $script:FacJsonSer) {
    try {
      Add-Type -AssemblyName System.Web.Extensions -ErrorAction Stop
      $ser = New-Object System.Web.Script.Serialization.JavaScriptSerializer
      $ser.MaxJsonLength = [int]::MaxValue
      $ser.RecursionLimit = 200
      $script:FacJsonSer = $ser
    } catch {
      $script:FacJsonSer = "UNAVAILABLE"
    }
  }
  if (($script:FacJsonSer -is [string])) {
    try { $r2 = ($t | ConvertFrom-Json); return ,$r2 } catch { return $null }
  }
  try {
    $r = $script:FacJsonSer.DeserializeObject($t)
    return ,$r
  } catch {
    return $null
  }
}

function Read-FacJsonFile {
  param([string]$Path)
  if (-not $Path) { return $null }
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $null }
  $text = $null
  for ($i = 0; $i -lt 4; $i++) {
    try {
      $text = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
      break
    } catch {
      Start-Sleep -Milliseconds 150
    }
  }
  if ($null -eq $text) { return $null }
  $r = Read-FacJsonText -Text $text
  return ,$r
}

function Write-FacTextLf {
  param([string]$Path, [string]$Text)
  $dir = [System.IO.Path]::GetDirectoryName($Path)
  if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $norm = ($Text -replace "`r`n", "`n") -replace "`r", "`n"
  if (-not $norm.EndsWith("`n")) { $norm = $norm + "`n" }
  [System.IO.File]::WriteAllText($Path, $norm, (New-Object System.Text.UTF8Encoding $false))
}

function Write-FacJsonFile {
  param([string]$Path, $Obj)
  $dir = [System.IO.Path]::GetDirectoryName($Path)
  if ($dir -and -not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $json = ConvertTo-FacJson -Value $Obj
  $tmp = $Path + ".tmp." + [System.Diagnostics.Process]::GetCurrentProcess().Id + "." + [guid]::NewGuid().ToString("n").Substring(0, 8)
  $norm = (($json + "`n") -replace "`r`n", "`n")
  [System.IO.File]::WriteAllText($tmp, $norm, (New-Object System.Text.UTF8Encoding $false))
  $moved = $false
  for ($i = 0; $i -lt 5; $i++) {
    try {
      Move-Item -LiteralPath $tmp -Destination $Path -Force
      $moved = $true
      break
    } catch {
      Start-Sleep -Milliseconds 200
    }
  }
  if (-not $moved) {
    try { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue } catch { }
    throw ("WRITE_JSON_MOVE_FAILED " + $Path)
  }
}

function Test-FacJsonRoundtrip {
  param($Obj, [string]$ArrayField = "")
  $json = ConvertTo-FacJson -Value $Obj
  $back = Read-FacJsonText -Text $json
  $r = [ordered]@{ ok = $false; reason = ""; json_length = $json.Length }
  if ($null -eq $back) { $r.reason = "PARSE_BACK_FAILED"; return $r }
  $again = ConvertTo-FacJson -Value $back
  if ($again -ne $json) { $r.reason = "REPARSE_SERIALIZE_MISMATCH"; return $r }
  if ($ArrayField) {
    $orig = Get-FacProp -Obj $Obj -Name $ArrayField
    $got = Get-FacProp -Obj $back -Name $ArrayField
    if (-not (Test-FacIsArray -Value $got)) { $r.reason = "ARRAY_FIELD_NOT_ARRAY"; return $r }
    $a = Get-FacList -Value $orig
    $b = Get-FacList -Value $got
    if ($a.Count -ne $b.Count) { $r.reason = "ARRAY_COUNT_MISMATCH"; return $r }
  }
  $r.ok = $true
  return $r
}

function Get-FacProp {
  param($Obj, [string]$Name)
  if ($null -eq $Obj) { return $null }
  if ($Obj -is [System.Collections.IDictionary]) {
    foreach ($k in $Obj.Keys) {
      if ([string]$k -eq $Name) { return ,$Obj[$k] }
    }
    return $null
  }
  if ($Obj -is [string]) { return $null }
  $p = $Obj.PSObject.Properties[$Name]
  if ($null -ne $p) { return ,$p.Value }
  return $null
}

function Get-FacPath {
  param($Obj, [string]$Path)
  $cur = $Obj
  foreach ($seg in $Path.Split('.')) {
    if ($null -eq $cur) { return $null }
    $cur = Get-FacProp -Obj $cur -Name $seg
  }
  return $cur
}

function ConvertTo-FacUtc {
  param($Value)
  if ($null -eq $Value) { return $null }
  if ($Value -is [datetime]) { return $Value.ToUniversalTime() }
  $s = [string]$Value
  if ([string]::IsNullOrWhiteSpace($s)) { return $null }
  $dt = [datetime]::MinValue
  $ok = [datetime]::TryParse($s, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::RoundtripKind, [ref]$dt)
  if ($ok) { return $dt.ToUniversalTime() }
  return $null
}

function Get-FacFileSha256 {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return "" }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $fs = [System.IO.File]::OpenRead($Path)
    try { $h = $sha.ComputeHash($fs) } finally { $fs.Dispose() }
  } finally { $sha.Dispose() }
  return (($h | ForEach-Object { $_.ToString("x2") }) -join "")
}

function Get-FacStringSha256 {
  param([string]$Text)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { $h = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($Text)) } finally { $sha.Dispose() }
  return (($h | ForEach-Object { $_.ToString("x2") }) -join "")
}

function Get-FacRandomHex {
  param([int]$Bytes)
  $b = New-Object byte[] $Bytes
  $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  try { $rng.GetBytes($b) } finally { $rng.Dispose() }
  return (($b | ForEach-Object { $_.ToString("x2") }) -join "")
}

function Get-FacMarker {
  param([string]$Text, [string]$Key)
  if ([string]::IsNullOrEmpty($Text)) { return $null }
  $pattern = '(?m)^\s*' + [regex]::Escape($Key) + '\s*=\s*(.*?)\s*$'
  $ms = [regex]::Matches($Text, $pattern)
  if ($ms.Count -eq 0) { return $null }
  return [string]$ms[$ms.Count - 1].Groups[1].Value
}

function Test-FacMarkerValue {
  param([string]$Text, [string]$Key, [string]$Expected)
  $v = Get-FacMarker -Text $Text -Key $Key
  if ($null -eq $v) { return $false }
  return ($v.Trim().ToUpperInvariant() -eq $Expected.ToUpperInvariant())
}

# ----------------------------------------------------------------------------
# ACC-001: native process capture (ExitCode is the ONLY authority)
# ----------------------------------------------------------------------------
function ConvertTo-FacNativeArg {
  param([string]$Arg)
  if ($null -eq $Arg) { return '""' }
  if ($Arg.Length -eq 0) { return '""' }
  if ($Arg -notmatch '[\s"]') { return $Arg }
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append([char]34)
  $bs = 0
  foreach ($ch in $Arg.ToCharArray()) {
    $c = [int]$ch
    if ($c -eq 92) { $bs++; continue }
    if ($c -eq 34) {
      [void]$sb.Append([char]92, ($bs * 2 + 1))
      [void]$sb.Append([char]34)
      $bs = 0
      continue
    }
    if ($bs -gt 0) { [void]$sb.Append([char]92, $bs); $bs = 0 }
    [void]$sb.Append($ch)
  }
  if ($bs -gt 0) { [void]$sb.Append([char]92, ($bs * 2)) }
  [void]$sb.Append([char]34)
  return $sb.ToString()
}

function Join-FacNativeArgs {
  param([string[]]$NativeArgs)
  $q = New-Object System.Collections.ArrayList
  foreach ($a in $NativeArgs) { [void]$q.Add((ConvertTo-FacNativeArg -Arg ([string]$a))) }
  return ($q -join ' ')
}

function Stop-FacProcessTree {
  param([int]$ProcessId)
  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "taskkill.exe"
    $psi.Arguments = "/T /F /PID " + $ProcessId
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $tk = New-Object System.Diagnostics.Process
    $tk.StartInfo = $psi
    [void]$tk.Start()
    $o = $tk.StandardOutput.ReadToEndAsync()
    $e = $tk.StandardError.ReadToEndAsync()
    [void]$tk.WaitForExit(15000)
    try { [void]$o.Wait(2000) } catch { }
    try { [void]$e.Wait(2000) } catch { }
    try { $tk.Dispose() } catch { }
  } catch { }
}

function Invoke-FacNativeCapture {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [string[]]$NativeArgs = @(),
    [int]$TimeoutSec = 120,
    [hashtable]$ChildEnv = $null,
    [string]$WorkingDirectory = "",
    [string]$Kind = "NATIVE",
    [string]$Name = ""
  )
  $argLine = Join-FacNativeArgs -NativeArgs $NativeArgs
  $r = [ordered]@{
    Kind                  = $Kind
    FilePath              = $FilePath
    ArgumentLine          = $argLine
    ArgumentMode          = "PROCESSSTARTINFO_ARGUMENTS_STRING"
    Started               = $false
    StartExceptionType    = $null
    StartExceptionMessage = $null
    TimedOut              = $false
    State                 = "NOT_STARTED"
    ExitCode              = $null
    Stdout                = ""
    Stderr                = ""
    StreamsComplete       = $false
    Pid                   = $null
    DurationMs            = 0
    KillException         = $null
  }
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $FilePath
  $psi.Arguments = $argLine
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardInput = $true
  $psi.CreateNoWindow = $true
  $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
  $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
  if ($WorkingDirectory) { $psi.WorkingDirectory = $WorkingDirectory }
  if ($null -ne $ChildEnv) {
    foreach ($k in $ChildEnv.Keys) {
      $val = $ChildEnv[$k]
      if ($null -eq $val) {
        if ($psi.EnvironmentVariables.ContainsKey([string]$k)) { [void]$psi.EnvironmentVariables.Remove([string]$k) }
      } else {
        $psi.EnvironmentVariables[[string]$k] = [string]$val
      }
    }
  }
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  $outTask = $null
  $errTask = $null
  try {
    $startedOk = $p.Start()
    if (-not $startedOk) {
      $r.State = "START_EXCEPTION"
      $r.StartExceptionType = "System.InvalidOperationException"
      $r.StartExceptionMessage = "Process.Start returned false"
    } else {
      $r.Started = $true
    }
  } catch {
    $r.State = "START_EXCEPTION"
    $r.StartExceptionType = $_.Exception.GetType().FullName
    $r.StartExceptionMessage = [string]$_.Exception.Message
  }
  if ($r.Started) {
    try { $r.Pid = $p.Id } catch { }
    $outTask = $p.StandardOutput.ReadToEndAsync()
    $errTask = $p.StandardError.ReadToEndAsync()
    try { $p.StandardInput.Close() } catch { }
    $exited = $p.WaitForExit([int]($TimeoutSec * 1000))
    if (-not $exited) {
      $r.TimedOut = $true
      $r.State = "TIMEOUT"
      if ($null -ne $r.Pid) { Stop-FacProcessTree -ProcessId ([int]$r.Pid) }
      try { $p.Kill() } catch { $r.KillException = $_.Exception.GetType().FullName + ": " + $_.Exception.Message }
      [void]$p.WaitForExit(15000)
    } else {
      $r.State = "EXITED"
    }
    $complete = $true
    try { if (-not $outTask.Wait(15000)) { $complete = $false } } catch { $complete = $false }
    try { if (-not $errTask.Wait(15000)) { $complete = $false } } catch { $complete = $false }
    $r.StreamsComplete = $complete
    try { if ($outTask.IsCompleted) { $r.Stdout = [string]$outTask.Result } } catch { }
    try { if ($errTask.IsCompleted) { $r.Stderr = [string]$errTask.Result } } catch { }
    try { $r.ExitCode = [int]$p.ExitCode } catch { $r.ExitCode = $null }
  }
  try { $p.Dispose() } catch { }
  $sw.Stop()
  $r.DurationMs = [int]$sw.ElapsedMilliseconds
  $r.Stdout = ([string]$r.Stdout).Replace([string][char]0, "")
  $r.Stderr = ([string]$r.Stderr).Replace([string][char]0, "")
  if ($Name -and $script:P -and $script:P.ArtifactDir) {
    try {
      Write-FacTextLf -Path (Join-Path $script:P.ArtifactDir ($Name + ".out.txt")) -Text (Protect-FacText -Text $r.Stdout)
      Write-FacTextLf -Path (Join-Path $script:P.ArtifactDir ($Name + ".err.txt")) -Text (Protect-FacText -Text $r.Stderr)
      $meta = [ordered]@{
        kind = $r.Kind; file = $r.FilePath; arguments = (Protect-FacText -Text $r.ArgumentLine)
        state = $r.State; started = $r.Started; exit_code = $r.ExitCode; timed_out = $r.TimedOut
        streams_complete = $r.StreamsComplete; start_exception_type = $r.StartExceptionType
        start_exception_message = (Protect-FacText -Text ([string]$r.StartExceptionMessage)); duration_ms = $r.DurationMs
      }
      Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir ($Name + ".meta.json")) -Obj $meta
    } catch { }
  }
  return $r
}

function Test-FacNativeOk {
  param($R)
  if ($null -eq $R) { return $false }
  if ($R.State -ne "EXITED") { return $false }
  if ($null -eq $R.ExitCode) { return $false }
  return ([int]$R.ExitCode -eq 0)
}

function Write-FacNativeSummary {
  param([string]$Label, $R)
  Add-FacKv -Key ($Label + "_NATIVE_STATE") -Value ([string]$R.State)
  Add-FacKv -Key ($Label + "_EXIT_CODE") -Value ([string]$R.ExitCode)
  if ($R.State -eq "START_EXCEPTION") {
    Add-FacKv -Key ($Label + "_START_EXCEPTION_TYPE") -Value ([string]$R.StartExceptionType)
    Add-FacKv -Key ($Label + "_START_EXCEPTION_MESSAGE") -Value ([string]$R.StartExceptionMessage)
  }
  if ($R.TimedOut) {
    Add-FacKv -Key ($Label + "_TIMEOUT") -Value "YES"
    Add-FacKv -Key ($Label + "_STREAMS_RETAINED_COMPLETE") -Value $(if ($R.StreamsComplete) { "YES" } else { "NO" })
  }
}

function Get-FacPowerShellExe {
  $p = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
  if (Test-Path -LiteralPath $p) { return $p }
  return "powershell.exe"
}

function Invoke-FacPsFile {
  param([string]$ScriptPath, [string[]]$ScriptArgs = @(), [int]$TimeoutSec = 300, [string]$Kind = "PS_FILE", [string]$Name = "", [hashtable]$ChildEnv = $null)
  $a = New-Object System.Collections.ArrayList
  foreach ($x in @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $ScriptPath)) { [void]$a.Add($x) }
  foreach ($x in $ScriptArgs) { [void]$a.Add([string]$x) }
  return (Invoke-FacNativeCapture -FilePath (Get-FacPowerShellExe) -NativeArgs ([string[]]$a.ToArray()) -TimeoutSec $TimeoutSec -Kind $Kind -Name $Name -ChildEnv $ChildEnv)
}

function Invoke-FacWsl {
  param([string[]]$WslArgs, [int]$TimeoutSec = 120, [string]$Kind = "WSL", [string]$Name = "")
  $all = New-Object System.Collections.ArrayList
  foreach ($x in @("-d", $script:FacDistro, "-e")) { [void]$all.Add($x) }
  foreach ($x in $WslArgs) { [void]$all.Add([string]$x) }
  return (Invoke-FacNativeCapture -FilePath "wsl.exe" -NativeArgs ([string[]]$all.ToArray()) -TimeoutSec $TimeoutSec -Kind $Kind -Name $Name)
}

function Convert-FacToWslPath {
  param([string]$WinPath)
  $r = Invoke-FacWsl -WslArgs @("wslpath", "-a", $WinPath) -TimeoutSec 60 -Kind "WSL_PATH_BRIDGE"
  if (-not (Test-FacNativeOk -R $r)) { return $null }
  $t = ([string]$r.Stdout).Trim()
  if (-not $t) { return $null }
  return $t
}

function Invoke-FacWslScript {
  param([string]$Name, [string[]]$Lines, [int]$TimeoutSec = 300, [string]$Kind = "WSL_SCRIPT")
  $win = Join-Path $script:P.ArtifactDir ($Name + ".sh")
  Write-FacTextLf -Path $win -Text ($Lines -join "`n")
  $wsl = Convert-FacToWslPath -WinPath $win
  if (-not $wsl) {
    $stub = [ordered]@{
      Kind = $Kind; FilePath = "wsl.exe"; ArgumentLine = ""; ArgumentMode = "PROCESSSTARTINFO_ARGUMENTS_STRING"
      Started = $false; StartExceptionType = "FacHarness.WslPathBridgeFailed"; StartExceptionMessage = "wslpath failed for harness script"
      TimedOut = $false; State = "START_EXCEPTION"; ExitCode = $null; Stdout = ""; Stderr = ""; StreamsComplete = $true
      Pid = $null; DurationMs = 0; KillException = $null
    }
    return $stub
  }
  return (Invoke-FacWsl -WslArgs @("bash", $wsl) -TimeoutSec $TimeoutSec -Kind $Kind -Name $Name)
}

# ----------------------------------------------------------------------------
# Paths / run init (ACC-002 / ACC-003)
# ----------------------------------------------------------------------------
$script:FacSeq = 0

function Get-FacSeq {
  $script:FacSeq = $script:FacSeq + 1
  return ("{0:d3}" -f $script:FacSeq)
}

function Initialize-FacRun {
  $c = $script:FacConst
  $hh = Join-Path $env:LOCALAPPDATA "hermes"
  $desk = [string]$c.Desktop
  $rickLocal = Join-Path $env:LOCALAPPDATA "Rick"
  $script:FacDistro = Get-FacEnvText -Name "FAC_ACC_DISTRO" -Default "Ubuntu"
  $script:FacStartUtc = [datetime]::UtcNow
  $rid = Get-FacEnvText -Name "FAC_ACC_RUN_ID" -Default ""
  if (-not ($rid -match '^[A-Za-z0-9_\-]{6,64}$')) {
    $rid = "acc_" + [datetime]::UtcNow.ToString("yyyyMMddTHHmmssZ") + "_" + (Get-FacRandomHex -Bytes 2)
  }
  $script:FacRunId = $rid
  $script:FacRunSuffix = (Get-FacRandomHex -Bytes 3)
  $roadmapOverride = Get-FacEnvText -Name "FAC_ACC_ROADMAP_TASKS_PATH" -Default ""
  $roadmapPath = Join-Path (Join-Path $hh "rick-roadmap-tasks") "ROADMAP_TASKS.json"
  if ($roadmapOverride) { $roadmapPath = $roadmapOverride }
  $art = Join-Path (Join-Path $rickLocal "fac-a-g-acceptance") $rid
  $script:P = [ordered]@{
    HermesHome      = $hh
    Desktop         = $desk
    RickLocal       = $rickLocal
    ArtifactDir     = $art
    Arms            = (Join-Path $hh "rick-controller-deadline-arms")
    Launches        = (Join-Path $hh "rick-controller-wake-launches")
    Inbox           = (Join-Path $hh "rick-controller-wake-inbox")
    Processed       = (Join-Path $hh "rick-controller-wake-processed")
    Logs            = (Join-Path $hh "rick-controller-wake-logs")
    WaitingDir      = (Join-Path $hh "rick-waiting-tasks")
    WaitingFile     = (Join-Path (Join-Path $hh "rick-waiting-tasks") "WAITING_TASKS.json")
    RuntimeGates    = (Join-Path $hh "rick-discord-human-gates")
    SourceGates     = (Join-Path $desk ".hermes\development\discord-human-gates")
    Identity        = (Join-Path $hh "DISCORD_RICK_IDENTITY.json")
    Controller      = (Join-Path $hh "AUTONOMOUS_CONTROLLER.json")
    PluginProof     = (Join-Path $hh "runtime-proofs\rick-human-gate-discord\LATEST.json")
    HermesEnv       = (Join-Path $hh ".env")
    RoadmapTasks    = $roadmapPath
    WakeOnceDesktop = (Join-Path $desk "scripts\rick-controller-wake-once.ps1")
    ActivateDesktop = (Join-Path $desk "scripts\rick-discord-live-activate.ps1")
    DispatchDesktop = (Join-Path $desk "scripts\rick-discord-human-gate-live-dispatch.ps1")
    StampSync       = (Join-Path $rickLocal "RICK_LAST_SYNC_COMMIT.txt")
    StampInstalled  = (Join-Path $hh "RICK_INSTALLED_COMMIT.txt")
  }
  New-Item -ItemType Directory -Force -Path $art | Out-Null
  $script:FacLogPath = Join-Path $art "harness.log"
  [System.IO.File]::WriteAllText($script:FacLogPath, "", (New-Object System.Text.UTF8Encoding $false))
  Write-FacLog -Line "FAC_A_G_LIVE_ACCEPTANCE harness start"
  # Resolve ExpectedCommit dynamically (post-land origin/main / sync stamps)
  $exp = Get-FacEnvText -Name "FAC_ACC_EXPECTED_COMMIT" -Default ""
  if (-not ($exp -match '^[0-9a-f]{40}$')) {
    foreach ($stamp in @((Join-Path $rickLocal "RICK_LAST_SYNC_COMMIT.txt"), (Join-Path $hh "RICK_INSTALLED_COMMIT.txt"))) {
      if (Test-Path -LiteralPath $stamp) {
        $raw = ((Get-Content -LiteralPath $stamp -Raw) -replace '\s', '').ToLowerInvariant()
        if ($raw -match '^[0-9a-f]{40}$') { $exp = $raw; break }
      }
    }
  }
  if (-not ($exp -match '^[0-9a-f]{40}$')) {
    try {
      $om = Invoke-FacWsl -WslArgs @("bash", "-lc", ("git -C " + $c.CanonicalLinuxRepo + " rev-parse refs/remotes/origin/main")) -TimeoutSec 60 -Kind "WSL_ORIGIN_MAIN" -Name "resolve-expected-commit"
      $cand = (($om.Stdout -split '\s+') | Where-Object { $_ -match '^[0-9a-f]{40}$' } | Select-Object -First 1)
      if ($cand) { $exp = [string]$cand }
    } catch { }
  }
  if ($exp -match '^[0-9a-f]{40}$') {
    $script:FacConst.ExpectedCommit = $exp.ToLowerInvariant()
  } else {
    $script:FacConst.ExpectedCommit = ""
  }
  Add-FacKv -Key "EXPECTED_COMMIT_RESOLVED" -Value $(if ($script:FacConst.ExpectedCommit) { [string]$script:FacConst.ExpectedCommit } else { "UNRESOLVED" })
  Add-FacKv -Key "EXPECTED_COMMIT_HARDCODED_STALE_FORBIDDEN" -Value "YES"
  Add-FacKv -Key "ACCEPTANCE_RUN_ID" -Value $script:FacRunId
  Add-FacKv -Key "STARTED_AT" -Value (Get-FacUtcNow)
  Add-FacKv -Key "PS_VERSION" -Value ($PSVersionTable.PSVersion.ToString())
  Add-FacKv -Key "ARTIFACT_DIR" -Value $art
  Add-FacKv -Key "HERMES_HOME" -Value $hh
  Add-FacKv -Key "DESKTOP_RUNTIME" -Value $desk
  Add-FacKv -Key "GATE_SOURCE_DIR" -Value $script:P.SourceGates
  Add-FacKv -Key "WAITING_LEDGER_SINGLE_PATH" -Value $script:P.WaitingFile
  Add-FacKv -Key "ROADMAP_ACCEPTANCE_LEDGER_PATH" -Value $roadmapPath
  Add-FacKv -Key "WSL_DISTRO" -Value $script:FacDistro
  Add-FacKv -Key "MANUAL_WAKE_POLICY" -Value "NEVER_INVOKE_WAKE_CONSUMER_FROM_HARNESS"
  Add-FacKv -Key "MANUAL_WAKE_PROOF" -Value "BY_CONSTRUCTION_NO_WAKE_CONSUMER_CALL_SITE_IN_HARNESS_SEE_STATIC_REVIEW"
  Add-FacKv -Key "SAFE_DISPOSABLE_GATE_MECHANISM" -Value "ROADMAP_TRANSITION+FAC_LIVE_ACCEPTANCE_TEST_ONLY_NOOP+live-dispatch materialize (createRoadmapTransitionGate shape; walls non_production/merge_forbidden/authorizes_real_actions=false)"
  Add-FacKv -Key "CANONICAL_DEADLINE_ARM_STORE" -Value $script:P.Arms
  Add-FacKv -Key "CANONICAL_WAKE_LAUNCH_STORE" -Value $script:P.Launches
  Add-FacKv -Key "CANONICAL_WAKE_INBOX_STORE" -Value $script:P.Inbox
  Add-FacKv -Key "CANONICAL_WAKE_LOG_STORE" -Value $script:P.Logs
  Write-Host ("CANONICAL_DEADLINE_ARM_STORE=" + $script:P.Arms)
  Write-Host ("CANONICAL_WAKE_LAUNCH_STORE=" + $script:P.Launches)
  Write-Host ("CANONICAL_WAKE_INBOX_STORE=" + $script:P.Inbox)
  Write-Host ("CANONICAL_WAKE_LOG_STORE=" + $script:P.Logs)
  Write-Host ("SAFE_DISPOSABLE_GATE_MECHANISM=" + (Get-FacKvValue -Key "SAFE_DISPOSABLE_GATE_MECHANISM"))
  Write-Host ("MANUAL_WAKE_DURING_PHASE_G=NO")
}

function Confirm-FacStoreDirs {
  $map = [ordered]@{}
  $items = @(
    @("ARMS", $script:P.Arms),
    @("LAUNCHES", $script:P.Launches),
    @("INBOX", $script:P.Inbox),
    @("LOGS", $script:P.Logs),
    @("WAITING_DIR", $script:P.WaitingDir)
  )
  foreach ($it in $items) {
    $name = [string]$it[0]
    $dir = [string]$it[1]
    if (Test-Path -LiteralPath $dir -PathType Container) {
      $map[$name] = "PRESENT"
    } else {
      try {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        $map[$name] = "CREATED_BY_HARNESS"
      } catch {
        $map[$name] = "UNAVAILABLE"
      }
    }
  }
  return $map
}

# ----------------------------------------------------------------------------
# Acceptance gate (ACC-005): written ONLY to Desktop source dir
# ----------------------------------------------------------------------------
function New-FacAcceptanceGate {
  param([string]$Tag, [string]$TaskId)
  $gid = "dhg_" + (Get-FacRandomHex -Bytes 8)
  $from = "FAC_ACCEPTANCE_NOOP_FROM_" + $script:FacRunSuffix + "_" + $Tag
  $to = "FAC_ACCEPTANCE_NOOP_TO_" + $script:FacRunSuffix + "_" + $Tag
  $gate = [ordered]@{
    schemaVersion                = 1
    kind                         = "discord_human_gate_v1"
    gate_id                      = $gid
    gate_type                    = "ROADMAP_TRANSITION"
    roadmap_item                 = $to
    stage_id                     = "fac-live-acceptance-test-only"
    task_id                      = $TaskId
    run_id                       = $script:FacRunId
    requested_action             = "ADVANCE_ROADMAP"
    scope                        = $script:FacConst.AcceptanceScope
    pr_number                    = $null
    branch                       = $null
    bound_head                   = $null
    bound_diff_sha256            = $null
    bound_base_ref               = $null
    bound_base_sha               = $null
    advance_from                 = $from
    advance_to                   = $to
    completed_evidence           = $null
    supervisor_review_id         = $null
    supervisor_verdict           = $null
    raw_external_verdict         = $null
    normalized_internal_verdict  = $null
    created_at                   = (Get-FacUtcNow)
    expires_at                   = $null
    status                       = "PENDING"
    approved_by                  = $null
    approved_at                  = $null
    denied_at                    = $null
    stale_at                     = $null
    stale_reason                 = $null
    consumed_at                  = $null
    execution_receipt_id         = $null
    discord_message_id           = $null
    human_gate_channel_id        = $script:FacConst.ApprovalsChannelId
    human_gate_channel_name      = $script:FacConst.ApprovalsChannel
    human_gate_channel_verified  = $true
    non_production               = $true
    merge_forbidden              = $true
    authorizes_real_actions      = $false
    walls                        = [ordered]@{
      businessOperationsGate  = "CLOSED"
      liveAuthorityDecisionD  = "NOT_AUTHORIZED"
      authorityExpansion      = "NO"
      autoUpdate              = "NO"
      hourlyUnattendedPolling = "OFF"
    }
    acceptance_run_id            = $script:FacRunId
  }
  return $gate
}

function Get-FacGateBindHash {
  param($Gate)
  $b = [ordered]@{
    gate_id                 = [string](Get-FacProp -Obj $Gate -Name "gate_id")
    gate_type               = [string](Get-FacProp -Obj $Gate -Name "gate_type")
    scope                   = [string](Get-FacProp -Obj $Gate -Name "scope")
    requested_action        = [string](Get-FacProp -Obj $Gate -Name "requested_action")
    advance_from            = [string](Get-FacProp -Obj $Gate -Name "advance_from")
    advance_to              = [string](Get-FacProp -Obj $Gate -Name "advance_to")
    run_id                  = [string](Get-FacProp -Obj $Gate -Name "run_id")
    task_id                 = [string](Get-FacProp -Obj $Gate -Name "task_id")
    non_production          = (Get-FacProp -Obj $Gate -Name "non_production")
    merge_forbidden         = (Get-FacProp -Obj $Gate -Name "merge_forbidden")
    authorizes_real_actions = (Get-FacProp -Obj $Gate -Name "authorizes_real_actions")
    acceptance_run_id       = [string](Get-FacProp -Obj $Gate -Name "acceptance_run_id")
    channel_id              = [string](Get-FacProp -Obj $Gate -Name "human_gate_channel_id")
  }
  return (Get-FacStringSha256 -Text (ConvertTo-FacJson -Value $b))
}

function Publish-FacAcceptanceGate {
  param($Gate)
  $gid = [string]$Gate.gate_id
  if ($gid -notmatch '^dhg_[a-f0-9]{16}$') { throw "ACCEPTANCE_GATE_ID_MALFORMED" }
  $dest = Join-Path $script:P.SourceGates ($gid + ".json")
  $full = [System.IO.Path]::GetFullPath($dest)
  $want = [System.IO.Path]::GetFullPath($script:P.SourceGates).TrimEnd('\') + "\" + $gid + ".json"
  if ($full -ne $want) { throw "ACCEPTANCE_GATE_PATH_NOT_SOURCE_DIR" }
  if (Test-Path -LiteralPath $full) { throw "ACCEPTANCE_GATE_ALREADY_EXISTS" }
  Write-FacJsonFile -Path $full -Obj $Gate
  [void]$script:FacAcceptance.gates.Add($gid)
  return $full
}

function Get-FacSourceGate {
  param([string]$GateId)
  return (Read-FacJsonFile -Path (Join-Path $script:P.SourceGates ($GateId + ".json")))
}

function Get-FacRuntimeGate {
  param([string]$GateId)
  return (Read-FacJsonFile -Path (Join-Path $script:P.RuntimeGates ($GateId + ".json")))
}

# ----------------------------------------------------------------------------
# Waiting ledger (ACC-005): ONLY HermesHome\rick-waiting-tasks\WAITING_TASKS.json
# ----------------------------------------------------------------------------
function New-FacWaitingLedgerObject {
  param($Tasks)
  return ([ordered]@{
    schemaVersion             = 1
    kind                      = "waiting_task_ledger_v1"
    tasks                     = $Tasks
    roadmap_exhausted         = $false
    hourly_unattended_polling = "OFF"
    updated_at                = (Get-FacUtcNow)
  })
}

function Get-FacWaitingTasks {
  $ledger = Read-FacJsonFile -Path $script:P.WaitingFile
  if ($null -eq $ledger) { return $null }
  $t = Get-FacProp -Obj $ledger -Name "tasks"
  $l = Get-FacList -Value $t
  return ,$l
}

function Get-FacWaitingRowByGate {
  param([string]$GateId)
  $tasks = Get-FacWaitingTasks
  if ($null -eq $tasks) { return $null }
  foreach ($t in $tasks) {
    if ([string](Get-FacProp -Obj $t -Name "gate_id") -eq $GateId) { return $t }
  }
  return $null
}

function Get-FacWaitingRowByTask {
  param([string]$TaskId)
  $tasks = Get-FacWaitingTasks
  if ($null -eq $tasks) { return $null }
  foreach ($t in $tasks) {
    if ([string](Get-FacProp -Obj $t -Name "task_id") -eq $TaskId) { return $t }
  }
  return $null
}

function Set-FacWaitingRow {
  param($Row)
  $path = $script:P.WaitingFile
  if ([System.IO.Path]::GetFullPath($path) -ne [System.IO.Path]::GetFullPath((Join-Path (Join-Path $script:P.HermesHome "rick-waiting-tasks") "WAITING_TASKS.json"))) {
    throw "WAITING_PATH_NOT_CANONICAL"
  }
  $kept = New-Object System.Collections.ArrayList
  if (Test-Path -LiteralPath $path -PathType Leaf) {
    $ledger = Read-FacJsonFile -Path $path
    if ($null -eq $ledger) { throw "WAITING_LEDGER_UNPARSEABLE_REFUSING_TO_OVERWRITE" }
    $existing = Get-FacList -Value (Get-FacProp -Obj $ledger -Name "tasks")
    foreach ($t in $existing) {
      if ([string](Get-FacProp -Obj $t -Name "task_id") -ne [string]$Row.task_id) { [void]$kept.Add($t) }
    }
  }
  [void]$kept.Add($Row)
  Write-FacJsonFile -Path $path -Obj (New-FacWaitingLedgerObject -Tasks $kept)
  $back = Get-FacWaitingRowByTask -TaskId ([string]$Row.task_id)
  return ($null -ne $back)
}

function Remove-FacAcceptanceWaitingRows {
  $path = $script:P.WaitingFile
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return 0 }
  $ledger = Read-FacJsonFile -Path $path
  if ($null -eq $ledger) { return 0 }
  $existing = Get-FacList -Value (Get-FacProp -Obj $ledger -Name "tasks")
  $kept = New-Object System.Collections.ArrayList
  $removed = 0
  foreach ($t in $existing) {
    $tid = [string](Get-FacProp -Obj $t -Name "task_id")
    $arid = [string](Get-FacProp -Obj $t -Name "acceptance_run_id")
    if (($arid -eq $script:FacRunId) -or ($script:FacAcceptance.taskIds.Contains($tid))) {
      $removed++
    } else {
      [void]$kept.Add($t)
    }
  }
  if ($removed -gt 0) { Write-FacJsonFile -Path $path -Obj (New-FacWaitingLedgerObject -Tasks $kept) }
  return $removed
}

# ----------------------------------------------------------------------------
# Acceptance roadmap ledger (independent / gated roadmap tasks for phase G)
# ----------------------------------------------------------------------------
function New-FacRoadmapTaskObject {
  param([string]$TaskId, [string]$Title, [string]$State, [string]$GateId = "", [int]$Priority = 100)
  $now = Get-FacUtcNow
  return ([ordered]@{
    schemaVersion            = 1
    kind                     = "roadmap_task_v1"
    task_id                  = $TaskId
    roadmap_item             = "FAC_LIVE_ACCEPTANCE_TEST_ONLY_NOOP"
    title                    = $Title
    state                    = $State
    priority                 = $Priority
    depends_on               = (New-Object System.Collections.ArrayList)
    blocked_reason           = $null
    active_worker_job_id     = $null
    gate_id                  = $(if ($GateId) { $GateId } else { $null })
    repair_cycles            = 0
    input_hash               = $null
    assigned_permanent_ai_id = $null
    created_at               = $now
    updated_at               = $now
    finished_at              = $null
    last_error               = $null
    idempotency_key          = ("acc:" + $script:FacRunId + ":" + $TaskId)
    acceptance_run_id        = $script:FacRunId
  })
}

function Get-FacRoadmapTasks {
  $ledger = Read-FacJsonFile -Path $script:P.RoadmapTasks
  if ($null -eq $ledger) { return $null }
  $l = Get-FacList -Value (Get-FacProp -Obj $ledger -Name "tasks")
  return ,$l
}

function Get-FacRoadmapTask {
  param([string]$TaskId)
  $tasks = Get-FacRoadmapTasks
  if ($null -eq $tasks) { return $null }
  foreach ($t in $tasks) {
    if ([string](Get-FacProp -Obj $t -Name "task_id") -eq $TaskId) { return $t }
  }
  return $null
}

function Set-FacRoadmapTask {
  param($Task)
  $path = $script:P.RoadmapTasks
  $kept = New-Object System.Collections.ArrayList
  if (Test-Path -LiteralPath $path -PathType Leaf) {
    $ledger = Read-FacJsonFile -Path $path
    if ($null -eq $ledger) { throw "ROADMAP_LEDGER_UNPARSEABLE_REFUSING_TO_OVERWRITE" }
    foreach ($t in (Get-FacList -Value (Get-FacProp -Obj $ledger -Name "tasks"))) {
      if ([string](Get-FacProp -Obj $t -Name "task_id") -ne [string]$Task.task_id) { [void]$kept.Add($t) }
    }
  }
  [void]$kept.Add($Task)
  $obj = [ordered]@{
    schemaVersion                = 1
    kind                         = "roadmap_task_ledger_v1"
    tasks                        = $kept
    hourly_unattended_polling    = "OFF"
    liveness_invariant_enforced  = "YES"
    updated_at                   = (Get-FacUtcNow)
  }
  Write-FacJsonFile -Path $path -Obj $obj
  return ($null -ne (Get-FacRoadmapTask -TaskId ([string]$Task.task_id)))
}

# ----------------------------------------------------------------------------
# Arms, wake events, launch receipts, schtasks, wake runs
# ----------------------------------------------------------------------------
function Get-FacArmId {
  param([string]$GateId)
  return ("cda_" + (Get-FacStringSha256 -Text ("deadline|" + $GateId)).Substring(0, 16))
}

function Get-FacArm {
  param([string]$GateId)
  $id = Get-FacArmId -GateId $GateId
  $p = Join-Path $script:P.Arms ($id + ".json")
  $exists = Test-Path -LiteralPath $p -PathType Leaf
  $arm = $null
  if ($exists) { $arm = Read-FacJsonFile -Path $p }
  return @{ arm_id = $id; path = $p; exists = $exists; arm = $arm }
}

function Get-FacArmProblems {
  param($Arm, [string]$GateId)
  $problems = New-Object System.Collections.ArrayList
  if ($null -eq $Arm) { [void]$problems.Add("ARM_UNPARSEABLE_OR_ABSENT"); return ,$problems }
  if ([string](Get-FacProp -Obj $Arm -Name "kind") -ne "controller_deadline_arm_v1") { [void]$problems.Add("KIND") }
  if ([string](Get-FacProp -Obj $Arm -Name "arm_id") -ne (Get-FacArmId -GateId $GateId)) { [void]$problems.Add("ARM_ID") }
  if ([string](Get-FacProp -Obj $Arm -Name "gate_id") -ne $GateId) { [void]$problems.Add("GATE_ID") }
  if ([string](Get-FacProp -Obj $Arm -Name "authority") -ne "NOTIFICATION_ONLY_NOT_AUTHORITY") { [void]$problems.Add("AUTHORITY") }
  if ($null -eq (ConvertTo-FacUtc -Value (Get-FacProp -Obj $Arm -Name "foreground_wait_deadline_at"))) { [void]$problems.Add("DEADLINE_AT") }
  if ($null -eq (ConvertTo-FacUtc -Value (Get-FacProp -Obj $Arm -Name "dispatched_at"))) { [void]$problems.Add("DISPATCHED_AT") }
  $st = [string](Get-FacProp -Obj $Arm -Name "status")
  if (@("ARMED", "FIRED", "ACKED", "CANCELLED", "SUPERSEDED") -notcontains $st) { [void]$problems.Add("STATUS") }
  if ([string](Get-FacPath -Obj $Arm -Path "walls.hourlyUnattendedPolling") -ne "OFF") { [void]$problems.Add("WALL_POLLING") }
  if ([string](Get-FacPath -Obj $Arm -Path "walls.sleep600Forbidden") -ne "YES") { [void]$problems.Add("WALL_SLEEP600") }
  return ,$problems
}

function Read-FacGateJsonFilesInto {
  param([string]$Dir, [string]$Filter, [string]$GateId, [string]$Location, $Out)
  if (-not (Test-Path -LiteralPath $Dir -PathType Container)) { return }
  foreach ($f in (Get-ChildItem -LiteralPath $Dir -Filter $Filter -File -ErrorAction SilentlyContinue)) {
    $o = Read-FacJsonFile -Path $f.FullName
    if ($null -eq $o) { continue }
    if ([string](Get-FacProp -Obj $o -Name "gate_id") -eq $GateId) {
      [void]$Out.Add([ordered]@{ location = $Location; path = $f.FullName; obj = $o; written_utc = $f.LastWriteTimeUtc })
    }
  }
}

function Find-FacWakeEvents {
  param([string]$GateId)
  $out = New-Object System.Collections.ArrayList
  Read-FacGateJsonFilesInto -Dir $script:P.Inbox -Filter "cwe_*.json" -GateId $GateId -Location "INBOX" -Out $out
  Read-FacGateJsonFilesInto -Dir $script:P.Processed -Filter "cwe_*.json" -GateId $GateId -Location "PROCESSED" -Out $out
  return ,$out
}

function Find-FacLaunchReceipts {
  param([string]$GateId)
  $out = New-Object System.Collections.ArrayList
  Read-FacGateJsonFilesInto -Dir $script:P.Launches -Filter "cwl_*.json" -GateId $GateId -Location "LAUNCH" -Out $out
  return ,$out
}

function Find-FacNeutralizationReceipts {
  param([string]$GateId)
  $out = New-Object System.Collections.ArrayList
  Read-FacGateJsonFilesInto -Dir $script:P.Launches -Filter "cdn_*.json" -GateId $GateId -Location "NEUTRALIZATION" -Out $out
  return ,$out
}

function Get-FacSchtaskName {
  param([string]$GateId)
  return ("RickControllerWake_" + ($GateId -replace '[^a-zA-Z0-9_]', '_'))
}

function Format-FacSchtaskTime {
  param($Value)
  if ($null -eq $Value) { return "" }
  if ($Value -is [datetime]) {
    if ($Value.Year -lt 2000) { return "" }
    return $Value.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
  }
  return [string]$Value
}

function Get-FacSchtaskInfo {
  param([string]$GateId)
  $name = Get-FacSchtaskName -GateId $GateId
  $info = [ordered]@{
    task_name = $name; exists = $false; source = ""; state = ""
    last_run_time = ""; last_task_result = ""; next_run_time = ""; query_exit = ""
  }
  $haveCmdlet = $null -ne (Get-Command -Name Get-ScheduledTask -ErrorAction SilentlyContinue)
  if ($haveCmdlet) {
    $t = $null
    try { $t = Get-ScheduledTask -TaskName $name -ErrorAction Stop } catch { $t = $null }
    if ($null -ne $t) {
      $info.exists = $true
      $info.source = "Get-ScheduledTaskInfo"
      $info.state = [string]$t.State
      try {
        $ti = Get-ScheduledTaskInfo -TaskName $name -ErrorAction Stop
        $info.last_run_time = Format-FacSchtaskTime -Value $ti.LastRunTime
        $info.last_task_result = [string]$ti.LastTaskResult
        $info.next_run_time = Format-FacSchtaskTime -Value $ti.NextRunTime
      } catch { }
      return $info
    }
  }
  $r = Invoke-FacNativeCapture -FilePath "schtasks.exe" -NativeArgs @("/Query", "/TN", $name, "/V", "/FO", "LIST") -TimeoutSec 60 -Kind "SCHTASKS_QUERY"
  $info.source = "schtasks.exe"
  $info.query_exit = [string]$r.ExitCode
  if (Test-FacNativeOk -R $r) {
    $info.exists = $true
    $txt = [string]$r.Stdout
    $m1 = [regex]::Match($txt, '(?m)^\s*Last Run Time:\s*(.*?)\s*$')
    $m2 = [regex]::Match($txt, '(?m)^\s*Last Result:\s*(.*?)\s*$')
    $m3 = [regex]::Match($txt, '(?m)^\s*Next Run Time:\s*(.*?)\s*$')
    $m4 = [regex]::Match($txt, '(?m)^\s*Status:\s*(.*?)\s*$')
    if ($m1.Success) { $info.last_run_time = $m1.Groups[1].Value }
    if ($m2.Success) { $info.last_task_result = $m2.Groups[1].Value }
    if ($m3.Success) { $info.next_run_time = $m3.Groups[1].Value }
    if ($m4.Success) { $info.state = $m4.Groups[1].Value }
  }
  return $info
}

function Get-FacCliJson {
  param([string]$Text)
  if ([string]::IsNullOrEmpty($Text)) { return $null }
  $lines = $Text -split "`r?`n"
  $start = -1
  $end = -1
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -eq "{") { $start = $i; break }
  }
  for ($i = $lines.Count - 1; $i -ge 0; $i--) {
    if ($lines[$i] -eq "}") { $end = $i; break }
  }
  if (($start -lt 0) -or ($end -lt $start)) { return $null }
  $blob = ($lines[$start..$end] -join "`n")
  $j = Read-FacJsonText -Text $blob
  return ,$j
}

function Get-FacWakeRuns {
  param([datetime]$SinceUtc)
  $runs = New-Object System.Collections.ArrayList
  if (-not (Test-Path -LiteralPath $script:P.Logs -PathType Container)) { return ,$runs }
  $files = Get-ChildItem -LiteralPath $script:P.Logs -Filter "wake-*.out.txt" -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTimeUtc
  foreach ($f in $files) {
    if ($f.LastWriteTimeUtc -lt $SinceUtc) { continue }
    $text = ""
    try { $text = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8) } catch { $text = "" }
    $errPath = ($f.FullName -replace '\.out\.txt$', '.err.txt')
    [void]$runs.Add([ordered]@{
      path = $f.FullName; err_path = $errPath; written_utc = $f.LastWriteTimeUtc
      text = $text; json = (Get-FacCliJson -Text $text)
    })
  }
  return ,$runs
}

function Get-FacWakeOnceLogHits {
  param([string]$GateId, [datetime]$SinceUtc)
  $hits = New-Object System.Collections.ArrayList
  $p = Join-Path $script:P.Logs "wake-once.log"
  if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { return ,$hits }
  $lines = $null
  try { $lines = [System.IO.File]::ReadAllLines($p, [System.Text.Encoding]::UTF8) } catch { return ,$hits }
  foreach ($ln in $lines) {
    if ($ln.IndexOf($GateId, [System.StringComparison]::Ordinal) -ge 0) { [void]$hits.Add($ln) }
  }
  return ,$hits
}

function Get-FacRunsForGate {
  param($Runs, [string]$GateId)
  $out = New-Object System.Collections.ArrayList
  foreach ($r in $Runs) {
    $j = $r.json
    if ($null -eq $j) { continue }
    if ([string](Get-FacProp -Obj $j -Name "gate_id") -eq $GateId) { [void]$out.Add($r) }
  }
  return ,$out
}

# ----------------------------------------------------------------------------
# Controller / gate / origin snapshots (ACC-013 / ACC-014)
# ----------------------------------------------------------------------------
function Get-FacOriginMain {
  param([string]$Tag = "x")
  $repo = [string]$script:FacConst.CanonicalLinuxRepo
  $res = [ordered]@{ fetch_exit = ""; rev_exit = ""; sha = ""; fetch_ok = $false }
  $seq = Get-FacSeq
  $f = Invoke-FacWsl -WslArgs @("git", "-C", $repo, "fetch", "-q", "origin", "main") -TimeoutSec 240 -Kind "GIT_FETCH" -Name ("git_fetch_" + $Tag + "_" + $seq)
  $res.fetch_exit = [string]$f.ExitCode
  $res.fetch_ok = (Test-FacNativeOk -R $f)
  $v = Invoke-FacWsl -WslArgs @("git", "-C", $repo, "rev-parse", "refs/remotes/origin/main") -TimeoutSec 60 -Kind "GIT_REVPARSE" -Name ("git_revparse_" + $Tag + "_" + $seq)
  $res.rev_exit = [string]$v.ExitCode
  if (Test-FacNativeOk -R $v) {
    $sha = ([string]$v.Stdout).Trim().ToLowerInvariant()
    if ($sha -match '^[0-9a-f]{40}$') { $res.sha = $sha }
  }
  return $res
}

function Get-FacControllerSnapshot {
  param([string]$Tag)
  $s = [ordered]@{
    tag = $Tag; at = (Get-FacUtcNow); controller_exists = $false; controller_sha256 = ""
    phase = ""; activeStageId = ""; activeRunId = ""; activePr = ""; lastPassStageId = ""
    lastDecision = ""; updatedAt = ""; usage_json = ""; gates = [ordered]@{}; origin_main = ""; origin_fetch_ok = $false
  }
  if (Test-Path -LiteralPath $script:P.Controller -PathType Leaf) {
    $s.controller_exists = $true
    $s.controller_sha256 = Get-FacFileSha256 -Path $script:P.Controller
    $c = Read-FacJsonFile -Path $script:P.Controller
    if ($null -ne $c) {
      $s.phase = [string](Get-FacProp -Obj $c -Name "phase")
      $s.activeStageId = [string](Get-FacProp -Obj $c -Name "activeStageId")
      $s.activeRunId = [string](Get-FacProp -Obj $c -Name "activeRunId")
      $s.activePr = [string](Get-FacProp -Obj $c -Name "activePr")
      $s.lastPassStageId = [string](Get-FacProp -Obj $c -Name "lastPassStageId")
      $s.lastDecision = [string](Get-FacProp -Obj $c -Name "lastDecision")
      $s.updatedAt = [string](Get-FacProp -Obj $c -Name "updatedAt")
      $s.usage_json = ConvertTo-FacJson -Value (Get-FacProp -Obj $c -Name "usage")
    }
  }
  if (Test-Path -LiteralPath $script:P.RuntimeGates -PathType Container) {
    foreach ($f in (Get-ChildItem -LiteralPath $script:P.RuntimeGates -Filter "dhg_*.json" -File -ErrorAction SilentlyContinue)) {
      if ($f.Name -like "*.meta.json") { continue }
      $g = Read-FacJsonFile -Path $f.FullName
      if ($null -eq $g) { continue }
      $gid = [string](Get-FacProp -Obj $g -Name "gate_id")
      if (-not $gid) { continue }
      $s.gates[$gid] = [ordered]@{
        status               = [string](Get-FacProp -Obj $g -Name "status")
        consumed_at          = [string](Get-FacProp -Obj $g -Name "consumed_at")
        execution_receipt_id = [string](Get-FacProp -Obj $g -Name "execution_receipt_id")
        approved_by          = [string](Get-FacProp -Obj $g -Name "approved_by")
        acceptance_run_id    = [string](Get-FacProp -Obj $g -Name "acceptance_run_id")
      }
    }
  }
  $om = Get-FacOriginMain -Tag ("snap_" + $Tag)
  $s.origin_main = [string]$om.sha
  $s.origin_fetch_ok = [bool]$om.fetch_ok
  return $s
}

function Get-FacGateStatusRank {
  param([string]$Status)
  switch ($Status) {
    "PENDING"   { return 0 }
    "APPROVED"  { return 1 }
    "DENIED"    { return 1 }
    "STALE"     { return 1 }
    "CONSUMED"  { return 2 }
    "CANCELLED" { return 2 }
    default     { return -1 }
  }
}

function Get-FacRowKindRank {
  param([string]$Kind)
  switch ($Kind) {
    "WAITING_HUMAN_FOREGROUND" { return 0 }
    "WAITING_HUMAN"            { return 0 }
    "PARKED_AWAITING_HUMAN"    { return 1 }
    "APPROVED_PENDING_RESUME"  { return 2 }
    default                    { return -1 }
  }
}

function Get-FacDurableSnapshot {
  $snap = [ordered]@{ at = (Get-FacUtcNow); gates = [ordered]@{}; rows = [ordered]@{} }
  foreach ($gid in $script:FacAcceptance.gates) {
    $rg = Get-FacRuntimeGate -GateId $gid
    $sg = Get-FacSourceGate -GateId $gid
    $armInfo = Get-FacArm -GateId $gid
    $armStatus = ""
    if ($armInfo.exists -and ($null -ne $armInfo.arm)) { $armStatus = [string](Get-FacProp -Obj $armInfo.arm -Name "status") }
    $approvedEvents = 0
    foreach ($e in (Find-FacWakeEvents -GateId $gid)) {
      if ([string](Get-FacProp -Obj $e.obj -Name "wake_reason") -eq "HUMAN_GATE_APPROVED") { $approvedEvents++ }
    }
    $snap.gates[$gid] = [ordered]@{
      runtime_exists = ($null -ne $rg)
      source_exists  = ($null -ne $sg)
      status         = $(if ($null -ne $rg) { [string](Get-FacProp -Obj $rg -Name "status") } else { "" })
      arm_exists     = [bool]$armInfo.exists
      arm_status     = $armStatus
      approved_wake_events = $approvedEvents
    }
    $row = Get-FacWaitingRowByGate -GateId $gid
    if ($null -ne $row) {
      $snap.rows[$gid] = [ordered]@{ task_id = [string](Get-FacProp -Obj $row -Name "task_id"); kind = [string](Get-FacProp -Obj $row -Name "kind") }
    }
  }
  return $snap
}

function Compare-FacDurableSnapshot {
  param($Before, $After)
  $problems = New-Object System.Collections.ArrayList
  foreach ($gid in $Before.gates.Keys) {
    $b = $Before.gates[$gid]
    if (-not $After.gates.Contains($gid)) { [void]$problems.Add("GATE_MISSING_AFTER:" + $gid); continue }
    $a = $After.gates[$gid]
    if ($b.runtime_exists -and -not $a.runtime_exists) { [void]$problems.Add("RUNTIME_GATE_LOST:" + $gid) }
    if ($b.source_exists -and -not $a.source_exists) { [void]$problems.Add("SOURCE_GATE_LOST:" + $gid) }
    $rb = Get-FacGateStatusRank -Status ([string]$b.status)
    $ra = Get-FacGateStatusRank -Status ([string]$a.status)
    if (($b.runtime_exists) -and ($ra -lt $rb)) { [void]$problems.Add("GATE_STATUS_REGRESSED:" + $gid + ":" + $b.status + "->" + $a.status) }
    if ($b.arm_exists -and -not $a.arm_exists) { [void]$problems.Add("ARM_LOST:" + $gid) }
    $cap = [Math]::Max([int]$b.approved_wake_events, 1)
    if ([int]$a.approved_wake_events -gt $cap) { [void]$problems.Add("DUPLICATE_APPROVED_WAKE_EVENT:" + $gid) }
  }
  foreach ($gid in $Before.rows.Keys) {
    if (-not $After.rows.Contains($gid)) {
      $afterStatus = ""
      if ($After.gates.Contains($gid)) { $afterStatus = [string]$After.gates[$gid].status }
      if ($afterStatus -ne "CONSUMED") { [void]$problems.Add("WAITING_ROW_LOST:" + $gid) }
      continue
    }
    $kb = Get-FacRowKindRank -Kind ([string]$Before.rows[$gid].kind)
    $ka = Get-FacRowKindRank -Kind ([string]$After.rows[$gid].kind)
    if ($ka -lt $kb) { [void]$problems.Add("WAITING_ROW_REGRESSED:" + $gid + ":" + $Before.rows[$gid].kind + "->" + $After.rows[$gid].kind) }
  }
  return ,$problems
}

# ----------------------------------------------------------------------------
# PHASE A - canonical sync + exact commit identity (ACC-002 / ACC-003)
# ----------------------------------------------------------------------------
function Invoke-FacPhaseA {
  $ph = "A"
  $c = $script:FacConst
  Write-FacLog -Line "==== PHASE A: canonical sync + exact commit identity ===="
  Add-FacKv -Key "A_EXPECTED_COMMIT" -Value $c.ExpectedCommit
  Add-FacKv -Key "A_UBUNTU_HOME_REPO_PROBED" -Value "NO"
  Add-FacKv -Key "A_RUNTIME_SYNC_MANIFEST_REQUIRED" -Value "NO"

  $syncPresent = Test-Path -LiteralPath $c.CanonicalSync -PathType Leaf
  Add-FacCheck -Phase $ph -Key "A_CANONICAL_SYNC_PRESENT" -Ok $syncPresent -Detail $c.CanonicalSync
  $deskPresent = Test-Path -LiteralPath $c.Desktop -PathType Container
  Add-FacCheck -Phase $ph -Key "A_DESKTOP_RUNTIME_PRESENT" -Ok $deskPresent -Detail $c.Desktop

  $skip = ((Get-FacEnvText -Name "FAC_ACC_SKIP_SYNC" -Default "0") -eq "1")
  if ($skip) {
    Add-FacKv -Key "A_SYNC_MODE" -Value "VERIFY_ONLY"
  } elseif ($syncPresent) {
    Add-FacKv -Key "A_SYNC_MODE" -Value "CANONICAL_SYNC_RUN"
    $r = Invoke-FacPsFile -ScriptPath $c.CanonicalSync -TimeoutSec 1800 -Kind "CANONICAL_SYNC" -Name "A_canonical_sync"
    Write-FacNativeSummary -Label "A_SYNC" -R $r
    Add-FacCheck -Phase $ph -Key "A_SYNC_EXIT_ZERO" -Ok (Test-FacNativeOk -R $r) -Detail ("exit=" + $r.ExitCode + " state=" + $r.State) -FailCode "A_SYNC_NONZERO_EXIT"
    $resultMarker = Get-FacMarker -Text $r.Stdout -Key "SYNC_RESULT"
    Add-FacKv -Key "A_SYNC_RESULT_MARKER_INFO" -Value $(if ($null -ne $resultMarker) { $resultMarker } else { "ABSENT" })
    $cm = Get-FacMarker -Text $r.Stdout -Key "CANONICAL_COMMIT"
    $cmOk = (($null -ne $cm) -and ($cm.Trim().ToLowerInvariant() -eq $c.ExpectedCommit))
    Add-FacKv -Key "A_SYNC_CANONICAL_COMMIT_MARKER" -Value $(if ($null -ne $cm) { $cm } else { "ABSENT" })
    Add-FacCheck -Phase $ph -Key "A_SYNC_COMMIT_EQ_EXPECTED" -Ok $cmOk -Detail ("marker=" + $cm) -FailCode "A_SYNC_COMMIT_MISMATCH"
  }

  $stampSeen = 0
  $stampBad = 0
  $stamps = [ordered]@{ LAST_SYNC = $script:P.StampSync; INSTALLED = $script:P.StampInstalled }
  foreach ($k in $stamps.Keys) {
    $p = [string]$stamps[$k]
    if (Test-Path -LiteralPath $p -PathType Leaf) {
      $raw = ([System.IO.File]::ReadAllText($p) -replace '\s', '').ToLowerInvariant()
      Add-FacKv -Key ("A_STAMP_" + $k) -Value $raw
      $stampSeen++
      if ($raw -ne $c.ExpectedCommit) { $stampBad++ }
    } else {
      Add-FacKv -Key ("A_STAMP_" + $k) -Value "ABSENT"
    }
  }
  Add-FacCheck -Phase $ph -Key "A_COMMIT_STAMPS_EQ_EXPECTED" -Ok (($stampSeen -ge 1) -and ($stampBad -eq 0)) -Detail ("seen=" + $stampSeen + " bad=" + $stampBad) -FailCode "A_COMMIT_STAMP_MISMATCH"

  $repo = [string]$c.CanonicalLinuxRepo
  $rt = [string]$c.CanonicalWslRuntime
  $t1 = Invoke-FacWsl -WslArgs @("test", "-d", $repo) -TimeoutSec 90 -Kind "WSL_TEST_REPO" -Name "A_wsl_test_repo"
  Write-FacNativeSummary -Label "A_WSL_REPO_PROBE" -R $t1
  Add-FacCheck -Phase $ph -Key "A_WSL_CANONICAL_REPO_PRESENT" -Ok (Test-FacNativeOk -R $t1) -Detail $repo -FailCode "A_WSL_REPO_ABSENT"
  $t2 = Invoke-FacWsl -WslArgs @("test", "-d", $rt) -TimeoutSec 90 -Kind "WSL_TEST_RUNTIME" -Name "A_wsl_test_runtime"
  Write-FacNativeSummary -Label "A_WSL_RUNTIME_PROBE" -R $t2
  Add-FacCheck -Phase $ph -Key "A_WSL_CANONICAL_RUNTIME_PRESENT" -Ok (Test-FacNativeOk -R $t2) -Detail $rt -FailCode "A_WSL_RUNTIME_ABSENT"

  $om = Get-FacOriginMain -Tag "A"
  Add-FacKv -Key "A_ORIGIN_MAIN" -Value ([string]$om.sha)
  Add-FacCheck -Phase $ph -Key "A_ORIGIN_FETCH_OK" -Ok ([bool]$om.fetch_ok) -Detail ("fetch_exit=" + $om.fetch_exit) -FailCode "A_ORIGIN_FETCH_FAILED"
  Add-FacCheck -Phase $ph -Key "A_ORIGIN_MAIN_EQ_EXPECTED" -Ok ([string]$om.sha -eq [string]$c.ExpectedCommit) -Detail ("origin_main=" + $om.sha) -FailCode "A_ORIGIN_MAIN_MISMATCH"

  $need = @(
    "scripts\rick-controller-wake-once.ps1",
    "scripts\rick-discord-live-activate.ps1",
    "scripts\rick-discord-human-gate-live-dispatch.ps1",
    "control-center\server.js",
    "control-center\lib\fac-orchestrator.js"
  )
  $missing = New-Object System.Collections.ArrayList
  foreach ($rel in $need) {
    if (-not (Test-Path -LiteralPath (Join-Path $c.Desktop $rel) -PathType Leaf)) { [void]$missing.Add($rel) }
  }
  Add-FacCheck -Phase $ph -Key "A_DESKTOP_RUNTIME_FILES_PRESENT" -Ok ($missing.Count -eq 0) -Detail ("missing=" + ($missing -join ",")) -FailCode "A_DESKTOP_RUNTIME_FILE_MISSING"
  Complete-FacPhase -Phase $ph
}

# ----------------------------------------------------------------------------
# PHASE B - runtime identity, plugin proof, stores, activation precheck
# ----------------------------------------------------------------------------
function Invoke-FacPhaseB {
  $ph = "B"
  $c = $script:FacConst
  Write-FacLog -Line "==== PHASE B: runtime identity + stores + activation precheck ===="

  $id = Read-FacJsonFile -Path $script:P.Identity
  $idState = [string](Get-FacProp -Obj $id -Name "activationState")
  $idVerified = [string](Get-FacProp -Obj $id -Name "verifiedCommit")
  Add-FacKv -Key "B_IDENTITY_PATH" -Value $script:P.Identity
  Add-FacKv -Key "B_IDENTITY_ACTIVATION_STATE" -Value $idState
  Add-FacKv -Key "B_IDENTITY_VERIFIED_COMMIT" -Value $idVerified
  Add-FacCheck -Phase $ph -Key "B_IDENTITY_ACTIVE_VERIFIED_CURRENT" -Ok (($null -ne $id) -and ($idState -eq "ACTIVE_VERIFIED_CURRENT")) -Detail ("state=" + $idState) -FailCode "B_IDENTITY_NOT_ACTIVE_VERIFIED"
  Add-FacCheck -Phase $ph -Key "B_IDENTITY_VERIFIED_COMMIT_EQ_EXPECTED" -Ok ($idVerified.ToLowerInvariant() -eq [string]$c.ExpectedCommit) -Detail ("verified=" + $idVerified) -FailCode "B_IDENTITY_COMMIT_MISMATCH"

  $proof = Read-FacJsonFile -Path $script:P.PluginProof
  $proofBad = New-Object System.Collections.ArrayList
  if ($null -eq $proof) {
    [void]$proofBad.Add("PROOF_ABSENT_OR_UNPARSEABLE")
  } else {
    foreach ($m in @("PLUGIN_MANIFEST_PARSED", "PLUGIN_MODULE_IMPORTED", "PLUGIN_REGISTER_ENTRYPOINT_EXECUTED", "PLUGIN_HANDLER_FACTORY_REGISTERED", "RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY")) {
      $mv = ([string](Get-FacProp -Obj $proof -Name $m)).Trim().ToUpperInvariant()
      if (($mv -ne "PASS") -and ($mv -ne "YES")) { [void]$proofBad.Add($m) }
    }
    if (([string](Get-FacProp -Obj $proof -Name "SIMULATE")).Trim().ToUpperInvariant() -eq "YES") { [void]$proofBad.Add("SIMULATED_PROOF") }
    $pc = ([string](Get-FacProp -Obj $proof -Name "INSTALLED_COMMIT")).Trim().ToLowerInvariant()
    if ($pc -and ($pc -ne [string]$c.ExpectedCommit)) { [void]$proofBad.Add("PROOF_COMMIT_MISMATCH") }
  }
  Add-FacCheck -Phase $ph -Key "B_PLUGIN_RUNTIME_PROOF" -Ok ($proofBad.Count -eq 0) -Detail ($proofBad -join ",") -FailCode "B_PLUGIN_PROOF_INVALID"

  $stores = Confirm-FacStoreDirs
  $storeBad = New-Object System.Collections.ArrayList
  foreach ($k in $stores.Keys) {
    Add-FacKv -Key ("B_STORE_" + $k) -Value ([string]$stores[$k])
    if ([string]$stores[$k] -eq "UNAVAILABLE") { [void]$storeBad.Add($k) }
  }
  Add-FacCheck -Phase $ph -Key "B_STORES_USABLE" -Ok ($storeBad.Count -eq 0) -Detail ($storeBad -join ",") -FailCode "B_STORE_UNAVAILABLE"

  $extraWaiting = 0
  foreach ($alt in @(
      (Join-Path $script:P.HermesHome "WAITING_TASKS.json"),
      (Join-Path $c.Desktop ".hermes\WAITING_TASKS.json"),
      (Join-Path $c.Desktop ".hermes\development\WAITING_TASKS.json")
    )) {
    if (Test-Path -LiteralPath $alt -PathType Leaf) { $extraWaiting++ }
  }
  Add-FacKv -Key "B_WAITING_NONCANONICAL_COPIES_INFO" -Value ([string]$extraWaiting)
  Add-FacKv -Key "B_WAITING_CANONICAL_PATH" -Value $script:P.WaitingFile

  $srcOk = $false
  try {
    New-Item -ItemType Directory -Force -Path $script:P.SourceGates | Out-Null
    $srcOk = (Test-Path -LiteralPath $script:P.SourceGates -PathType Container)
  } catch { $srcOk = $false }
  Add-FacCheck -Phase $ph -Key "B_GATE_SOURCE_DIR_READY" -Ok $srcOk -Detail $script:P.SourceGates -FailCode "B_GATE_SOURCE_DIR_UNAVAILABLE"

  $tokenPresent = $false
  if (Test-Path -LiteralPath $script:P.HermesEnv -PathType Leaf) {
    try {
      foreach ($ln in [System.IO.File]::ReadAllLines($script:P.HermesEnv)) {
        if ($ln -match '^\s*DISCORD_BOT_TOKEN\s*=\s*\S') { $tokenPresent = $true }
      }
    } catch { $tokenPresent = $false }
  }
  Add-FacKv -Key "B_DISCORD_BOT_TOKEN_PRESENT" -Value $(if ($tokenPresent) { "YES" } else { "NO" })
  Add-FacCheck -Phase $ph -Key "B_DISCORD_TOKEN_AVAILABLE_FOR_DISPATCH" -Ok $tokenPresent -Detail "Hermes .env lacks DISCORD_BOT_TOKEN (value never logged)" -FailCode "B_DISCORD_TOKEN_ABSENT"

  if (Test-Path -LiteralPath $script:P.ActivateDesktop -PathType Leaf) {
    $r = Invoke-FacPsFile -ScriptPath $script:P.ActivateDesktop -ScriptArgs @("-PrecheckOnly", "-ExpectedCommit", [string]$c.ExpectedCommit) -TimeoutSec 600 -Kind "ACTIVATE_PRECHECK" -Name "B_activate_precheck"
    Write-FacNativeSummary -Label "B_ACTIVATE_PRECHECK" -R $r
    Add-FacCheck -Phase $ph -Key "B_ACTIVATE_PRECHECK_EXIT_ZERO" -Ok (Test-FacNativeOk -R $r) -Detail ("exit=" + $r.ExitCode + " state=" + $r.State) -FailCode "B_ACTIVATE_PRECHECK_FAILED"
    $pre = Get-FacMarker -Text $r.Stdout -Key "LIVE_ACTIVATION_RESULT"
    Add-FacKv -Key "B_ACTIVATE_PRECHECK_RESULT_MARKER_INFO" -Value $(if ($null -ne $pre) { $pre } else { "ABSENT" })
  } else {
    Add-FacCheck -Phase $ph -Key "B_ACTIVATE_SCRIPT_PRESENT" -Ok $false -Detail $script:P.ActivateDesktop -FailCode "B_ACTIVATE_SCRIPT_ABSENT"
  }
  Complete-FacPhase -Phase $ph
}

# ----------------------------------------------------------------------------
# PHASE C (before half) - controller / gate / origin snapshot (ACC-013 / ACC-014)
# ----------------------------------------------------------------------------
function Invoke-FacPhaseCBefore {
  Write-FacLog -Line "==== PHASE C (before): controller + gate + origin snapshot ===="
  $script:FacBefore = Get-FacControllerSnapshot -Tag "BEFORE"
  Add-FacKv -Key "C_BEFORE_CONTROLLER_STATE_PRESENT" -Value $(if ($script:FacBefore.controller_exists) { "YES" } else { "NO" })
  Add-FacKv -Key "C_BEFORE_CONTROLLER_PHASE" -Value ([string]$script:FacBefore.phase)
  Add-FacKv -Key "C_BEFORE_CONTROLLER_SHA256" -Value ([string]$script:FacBefore.controller_sha256)
  Add-FacKv -Key "C_BEFORE_RUNTIME_GATE_COUNT" -Value ([string]$script:FacBefore.gates.Count)
  Add-FacKv -Key "C_BEFORE_ORIGIN_MAIN" -Value ([string]$script:FacBefore.origin_main)
  Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "C_before_snapshot.json") -Obj $script:FacBefore
}

# ----------------------------------------------------------------------------
# PHASE E - Cursor observe (real GET), FAC smoke (structural), launch BLOCKED_HUMAN
# ----------------------------------------------------------------------------
function Get-FacCursorApiKey {
  $src = "NONE"
  $key = [Environment]::GetEnvironmentVariable("CURSOR_API_KEY", "Process")
  if (-not [string]::IsNullOrWhiteSpace($key)) { $src = "PROCESS_ENV" }
  if ([string]::IsNullOrWhiteSpace($key)) {
    $key = [Environment]::GetEnvironmentVariable("CURSOR_API_KEY", "User")
    if (-not [string]::IsNullOrWhiteSpace($key)) { $src = "USER_ENV" }
  }
  if ([string]::IsNullOrWhiteSpace($key) -and (Test-Path -LiteralPath $script:P.HermesEnv -PathType Leaf)) {
    try {
      foreach ($ln in [System.IO.File]::ReadAllLines($script:P.HermesEnv)) {
        if ($ln -match '^\s*CURSOR_API_KEY\s*=\s*(.+?)\s*$') {
          $key = $Matches[1].Trim().Trim('"').Trim("'")
          if ($key) { $src = "HERMES_ENV_FILE" }
        }
      }
    } catch { }
  }
  if ([string]::IsNullOrWhiteSpace($key)) { return [ordered]@{ found = $false; source = "NONE"; key = "" } }
  $key = $key.Trim()
  [void]$script:FacSecrets.Add($key)
  return [ordered]@{ found = $true; source = $src; key = $key }
}

function Invoke-FacCursorObserve {
  param([string]$ApiKey)
  $res = [ordered]@{
    attempted = $true; http_status = ""; ok = $false; agent_id = ""; agent_status = ""
    latest_run_id = ""; error_type = ""; error_message = ""
  }
  try {
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12
    $url = [string]$script:FacConst.CursorApiBase + "/agents/" + [uri]::EscapeDataString([string]$script:FacConst.CursorAgentId)
    $req = [System.Net.HttpWebRequest]::Create($url)
    $req.Method = "GET"
    $req.Timeout = 30000
    $req.ReadWriteTimeout = 30000
    $req.Accept = "application/json"
    $req.UserAgent = "rick-fac-acceptance/1.0"
    $basic = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($ApiKey + ":"))
    [void]$script:FacSecrets.Add($basic)
    $req.Headers.Add("Authorization", ("Basic " + $basic))
    $resp = $null
    try {
      $resp = $req.GetResponse()
    } catch [System.Net.WebException] {
      $we = $_.Exception
      if ($null -ne $we.Response) {
        $resp = $we.Response
      } else {
        $res.error_type = $we.GetType().FullName
        $res.error_message = [string]$we.Message
      }
    }
    if ($null -ne $resp) {
      try {
        $res.http_status = [string][int]$resp.StatusCode
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
        try { $body = $sr.ReadToEnd() } finally { $sr.Dispose() }
        if ($res.http_status -eq "200") {
          $j = Read-FacJsonText -Text $body
          if ($null -ne $j) {
            $res.agent_id = [string](Get-FacProp -Obj $j -Name "id")
            $res.agent_status = [string](Get-FacProp -Obj $j -Name "status")
            $res.latest_run_id = [string](Get-FacProp -Obj $j -Name "latestRunId")
            $res.ok = ($res.agent_id -eq [string]$script:FacConst.CursorAgentId)
          }
        }
      } finally {
        try { $resp.Close() } catch { }
      }
    }
  } catch {
    $res.error_type = $_.Exception.GetType().FullName
    $res.error_message = [string]$_.Exception.Message
  }
  return $res
}

function Invoke-FacPhaseE {
  $ph = "E"
  $c = $script:FacConst
  Write-FacLog -Line "==== PHASE E: Cursor observe + FAC smoke + launch gate ===="
  $blockedHuman = $false
  $blockedReason = ""

  $k = Get-FacCursorApiKey
  Add-FacKv -Key "E_CURSOR_API_KEY_PRESENT" -Value $(if ($k.found) { "YES" } else { "NO" })
  Add-FacKv -Key "E_CURSOR_API_KEY_SOURCE" -Value ([string]$k.source)
  Add-FacKv -Key "E_CURSOR_API_KEY_LOGGED" -Value "NEVER"
  if ($k.found) {
    $obs = Invoke-FacCursorObserve -ApiKey ([string]$k.key)
    Add-FacKv -Key "E_CURSOR_OBSERVE_REAL_GET" -Value "YES"
    Add-FacKv -Key "E_CURSOR_OBSERVE_URL" -Value ([string]$c.CursorApiBase + "/agents/" + [string]$c.CursorAgentId)
    Add-FacKv -Key "E_CURSOR_OBSERVE_HTTP_STATUS" -Value ([string]$obs.http_status)
    Add-FacKv -Key "E_CURSOR_AGENT_ID" -Value ([string]$obs.agent_id)
    Add-FacKv -Key "E_CURSOR_AGENT_STATUS" -Value ([string]$obs.agent_status)
    Add-FacKv -Key "E_CURSOR_LATEST_RUN_ID" -Value ([string]$obs.latest_run_id)
    if ($obs.error_type) {
      Add-FacKv -Key "E_CURSOR_OBSERVE_ERROR_TYPE" -Value ([string]$obs.error_type)
      Add-FacKv -Key "E_CURSOR_OBSERVE_ERROR_MESSAGE" -Value ([string]$obs.error_message)
    }
    Add-FacCheck -Phase $ph -Key "E_CURSOR_OBSERVE_OK" -Ok ([bool]$obs.ok) -Detail ("http=" + $obs.http_status + " id=" + $obs.agent_id + " err=" + $obs.error_type) -FailCode "E_CURSOR_OBSERVE_FAILED"
  } else {
    Add-FacKv -Key "E_CURSOR_OBSERVE_REAL_GET" -Value "NOT_ATTEMPTED_NO_KEY"
    $blockedHuman = $true
    $blockedReason = "CURSOR_API_KEY_ABSENT_HUMAN_MUST_PROVIDE_IN_WINDOWS_ENV"
  }

  Add-FacKv -Key "E_CURSOR_LAUNCH" -Value "BLOCKED_HUMAN"
  Add-FacKv -Key "E_CURSOR_LAUNCH_REASON" -Value "INCREMENTAL_SPEND_REQUIRES_EXPLICIT_HUMAN_AUTHORIZATION"
  Add-FacKv -Key "E_CURSOR_LAUNCH_EXECUTED_BY_HARNESS" -Value "NO"
  Add-FacKv -Key "E_AUTO_CHAIN" -Value "NOT_PROVEN_BLOCKED_BEHIND_LAUNCH"
  if (-not $blockedReason) { $blockedReason = "E_CURSOR_LAUNCH_BLOCKED_HUMAN_INCREMENTAL_SPEND" }
  $blockedHuman = $true

  $lines = @(
    'set -u',
    ('RT="' + [string]$c.CanonicalWslRuntime + '"'),
    'cd "$RT" || { echo "FAILURE_CLASS=WSL_RUNTIME_CD_FAILED"; exit 40; }',
    'if [ ! -x ./node_modules/.bin/tsx ]; then echo "FAILURE_CLASS=LOCAL_TSX_MISSING"; exit 41; fi',
    'if [ ! -f scripts/rick-worker-orchestrator-fac-smoke.ts ]; then echo "FAILURE_CLASS=FAC_SMOKE_SCRIPT_MISSING"; exit 42; fi',
    'unset CURSOR_API_KEY',
    'unset RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED',
    'unset RICK_GLOBAL_SAFETY_STOP',
    'echo "FAC_SMOKE_LOCAL_TSX=$(pwd)/node_modules/.bin/tsx"',
    './node_modules/.bin/tsx scripts/rick-worker-orchestrator-fac-smoke.ts'
  )
  $sm = Invoke-FacWslScript -Name "E_fac_smoke" -Lines $lines -TimeoutSec 900 -Kind "FAC_SMOKE_WSL"
  Write-FacNativeSummary -Label "E_FAC_SMOKE" -R $sm
  Add-FacKv -Key "E_FAC_SMOKE_USES_NPX" -Value "NO"
  Add-FacKv -Key "E_FAC_SMOKE_KIND" -Value "STRUCTURAL_NOT_LIVE"
  $passedMatch = [regex]::Match([string]$sm.Stdout, '(?m)^\s*FAC_SMOKE_PASSED=(\d+)\s*$')
  $passedCount = -1
  if ($passedMatch.Success) { $passedCount = [int]$passedMatch.Groups[1].Value }
  Add-FacKv -Key "E_FAC_SMOKE_PASSED_COUNT" -Value ([string]$passedCount)
  $failClass = Get-FacMarker -Text $sm.Stdout -Key "FAILURE_CLASS"
  if ($null -ne $failClass) { Add-FacKv -Key "E_FAC_SMOKE_FAILURE_CLASS" -Value $failClass }
  Add-FacCheck -Phase $ph -Key "E_FAC_SMOKE_EXIT_ZERO_AND_COUNT" -Ok ((Test-FacNativeOk -R $sm) -and ($passedCount -ge 13)) -Detail ("exit=" + $sm.ExitCode + " state=" + $sm.State + " passed=" + $passedCount + " class=" + $failClass) -FailCode "E_FAC_SMOKE_FAILED"

  Add-FacKv -Key "E_LIVE_CRITERIA_MET" -Value "NO"
  if ((Get-FacPhaseFailureCount -Phase $ph) -gt 0) {
    Complete-FacPhase -Phase $ph
  } else {
    Complete-FacPhase -Phase $ph -NonPassStatus "BLOCKED_HUMAN" -NonPassReason $blockedReason
  }
}

# ----------------------------------------------------------------------------
# Live dispatch helper (shared by D and G). Banner is printed ONLY on LIVE_GATE_DISPATCH=PASS.
# ----------------------------------------------------------------------------
function Invoke-FacLiveDispatch {
  param($Gate, [string]$Tag)
  $gid = [string]$Gate.gate_id
  $args2 = @(
    "-GateId", $gid,
    "-RunId", [string]$Gate.run_id,
    "-StageId", [string]$Gate.stage_id,
    "-GateType", "ROADMAP_TRANSITION",
    "-RequestedAction", "ADVANCE_ROADMAP",
    "-AdvanceFrom", [string]$Gate.advance_from,
    "-AdvanceTo", [string]$Gate.advance_to,
    "-RoadmapItem", [string]$Gate.roadmap_item
  )
  $startUtc = [datetime]::UtcNow
  $r = Invoke-FacPsFile -ScriptPath $script:P.DispatchDesktop -ScriptArgs $args2 -TimeoutSec 300 -Kind "LIVE_DISPATCH" -Name ($Tag + "_live_dispatch")
  Write-FacNativeSummary -Label ($Tag + "_LIVE_DISPATCH") -R $r
  $out = [string]$r.Stdout
  $disp = Get-FacMarker -Text $out -Key "LIVE_GATE_DISPATCH"
  $msgId = Get-FacMarker -Text $out -Key "MESSAGE_ID"
  $attach = Get-FacMarker -Text $out -Key "ATTACH_DISCORD_MESSAGE_ID"
  $dispAt = Get-FacMarker -Text $out -Key "DISPATCHED_AT"
  $dlAt = Get-FacMarker -Text $out -Key "FOREGROUND_WAIT_DEADLINE_AT"
  $armed = Get-FacMarker -Text $out -Key "FOREGROUND_WAIT_DEADLINE_ARMED"
  $blocker = Get-FacMarker -Text $out -Key "BLOCKER"
  $fclass = Get-FacMarker -Text $out -Key "FAILURE_CLASS"
  $dispText = $(if ($null -ne $disp) { $disp } else { "MISSING" })
  Add-FacKv -Key ($Tag + "_LIVE_GATE_DISPATCH") -Value $dispText
  if ($msgId) { Add-FacKv -Key ($Tag + "_DISPATCH_MESSAGE_ID") -Value $msgId }
  if ($attach) { Add-FacKv -Key ($Tag + "_DISPATCH_ATTACH_DISCORD_MESSAGE_ID") -Value $attach }
  if ($armed) { Add-FacKv -Key ($Tag + "_DISPATCH_DEADLINE_ARMED") -Value $armed }
  if ($blocker) { Add-FacKv -Key ($Tag + "_DISPATCH_BLOCKER") -Value $blocker }
  if ($fclass) { Add-FacKv -Key ($Tag + "_DISPATCH_FAILURE_CLASS") -Value $fclass }
  $pass = ((Test-FacNativeOk -R $r) -and ($dispText.Trim().ToUpperInvariant() -eq "PASS") -and
           ($null -ne $msgId) -and ($msgId -match '^\d+$') -and
           ($null -ne $attach) -and ($attach.Trim().ToUpperInvariant() -eq "PASS"))
  if ($pass) { [void]$script:FacDispatchedGates.Add($gid) }
  return [ordered]@{
    pass = $pass; native = $r; start_utc = $startUtc; message_id = $msgId
    dispatched_at = $dispAt; deadline_at = $dlAt; deadline_armed = $armed
    blocker = $blocker; failure_class = $fclass; dispatch_marker = $dispText
  }
}

function Write-FacHumanBanner {
  param([string[]]$Lines)
  Write-FacLog -Line "============================================================"
  foreach ($l in $Lines) { Write-FacLog -Line $l }
  Write-FacLog -Line "============================================================"
}

function Get-FacApprovalChainEvidence {
  param([string]$GateId, [string]$TaskId, $DispatchUtc, [datetime]$SinceUtc, [string]$BaselineBindHash, [string]$BaselineMessageId)
  $ev = [ordered]@{}
  $rg = Get-FacRuntimeGate -GateId $GateId
  $status = [string](Get-FacProp -Obj $rg -Name "status")
  $approvedBy = [string](Get-FacProp -Obj $rg -Name "approved_by")
  $approvedAt = ConvertTo-FacUtc -Value (Get-FacProp -Obj $rg -Name "approved_at")
  $humanOk = ($null -ne $rg) -and (($status -eq "APPROVED") -or ($status -eq "CONSUMED")) -and $approvedBy -and ($null -ne $approvedAt)
  if ($humanOk -and ($null -ne $DispatchUtc)) { $humanOk = ($approvedAt -ge $DispatchUtc) }
  $ev["HUMAN_APPROVED"] = [ordered]@{ ok = [bool]$humanOk; detail = ("status=" + $status + " approved_by_present=" + [bool]$approvedBy) }

  $events = Find-FacWakeEvents -GateId $GateId
  $approvedEvents = New-Object System.Collections.ArrayList
  foreach ($e in $events) {
    if (([string](Get-FacProp -Obj $e.obj -Name "wake_reason") -eq "HUMAN_GATE_APPROVED") -and
        ([string](Get-FacProp -Obj $e.obj -Name "authority") -eq "NOTIFICATION_ONLY_NOT_AUTHORITY")) { [void]$approvedEvents.Add($e) }
  }
  $eventIds = New-Object System.Collections.ArrayList
  foreach ($e in $approvedEvents) { [void]$eventIds.Add([string](Get-FacProp -Obj $e.obj -Name "event_id")) }
  $ev["WAKE_EVENT"] = [ordered]@{ ok = ($approvedEvents.Count -ge 1); detail = ("approved_events=" + $approvedEvents.Count) }

  $launches = Find-FacLaunchReceipts -GateId $GateId
  $launchOk = $false
  $launchDetail = "launch_receipts=" + $launches.Count
  foreach ($l in $launches) {
    $lo = $l.obj
    if (([string](Get-FacProp -Obj $lo -Name "wake_reason") -eq "HUMAN_GATE_APPROVED") -and
        ((Get-FacProp -Obj $lo -Name "launch_attempted") -eq $true) -and
        ((Get-FacProp -Obj $lo -Name "launch_succeeded") -eq $true)) {
      $launchOk = $true
    } else {
      $launchDetail = $launchDetail + " err=" + [string](Get-FacProp -Obj $lo -Name "error_type")
    }
  }
  $ev["WAKE_LAUNCH"] = [ordered]@{ ok = $launchOk; detail = $launchDetail }

  $armInfo = Get-FacArm -GateId $GateId
  $armStatus = ""
  $armReason = ""
  if ($armInfo.exists -and ($null -ne $armInfo.arm)) {
    $armStatus = [string](Get-FacProp -Obj $armInfo.arm -Name "status")
    $armReason = [string](Get-FacProp -Obj $armInfo.arm -Name "cancel_reason")
  }
  $ev["ARM_CANCELLED"] = [ordered]@{ ok = (($armStatus -eq "CANCELLED") -and ($armReason -like "*APPROVAL*")); detail = ("arm_status=" + $armStatus + " reason=" + $armReason) }

  $st = Get-FacSchtaskInfo -GateId $GateId
  $neut = Find-FacNeutralizationReceipts -GateId $GateId
  $ev["SCHTASK_NEUTRALIZED"] = [ordered]@{ ok = (-not [bool]$st.exists); detail = ("task=" + $st.task_name + " exists=" + $st.exists + " neutralization_receipts=" + $neut.Count) }

  $runs = Get-FacWakeRuns -SinceUtc $SinceUtc
  $gateRuns = Get-FacRunsForGate -Runs $runs -GateId $GateId
  $procOk = $false
  $resumeSeen = $false
  $mergeOk = $false
  $mergeRefused = $false
  foreach ($gr in $gateRuns) {
    $tick = Get-FacProp -Obj $gr.json -Name "tick"
    foreach ($row in (Get-FacList -Value (Get-FacProp -Obj $tick -Name "approved_pending_resume"))) {
      if ([string](Get-FacProp -Obj $row -Name "gate_id") -eq $GateId) { $procOk = $true }
    }
    if (([string](Get-FacProp -Obj $tick -Name "next_action") -eq "ENTER_APPROVED_RESUME") -and
        ([string](Get-FacPath -Obj $tick -Path "selection.selected.task_id") -eq $TaskId)) { $resumeSeen = $true }
    foreach ($ma in (Get-FacList -Value (Get-FacProp -Obj $gr.json -Name "merge_attempts"))) {
      if ([string](Get-FacProp -Obj $ma -Name "gate_id") -eq $GateId) {
        if ((Get-FacProp -Obj $ma -Name "ok") -eq $true) { $mergeOk = $true }
        if ([string](Get-FacProp -Obj $ma -Name "reason") -eq "NOT_MERGE_ACTION") { $mergeRefused = $true }
      }
    }
  }
  $ev["CONTROLLER_PROCESSED"] = [ordered]@{ ok = $procOk; detail = ("gate_bound_wake_runs=" + $gateRuns.Count + " resume_task_selected=" + $resumeSeen) }

  $row2 = Get-FacWaitingRowByGate -GateId $GateId
  $rowKind = [string](Get-FacProp -Obj $row2 -Name "kind")
  $rowWake = [string](Get-FacProp -Obj $row2 -Name "approved_wake_event_id")
  $rowOk = (($rowKind -eq "APPROVED_PENDING_RESUME") -and $rowWake -and ($eventIds.Contains($rowWake)))
  $ev["WAITING_ROW_RESUME"] = [ordered]@{ ok = [bool]$rowOk; detail = ("kind=" + $rowKind + " approved_wake_event_id=" + $rowWake) }

  $execReceipt = [string](Get-FacProp -Obj $rg -Name "execution_receipt_id")
  $ev["NO_REAL_ACTION"] = [ordered]@{ ok = ((-not $mergeOk) -and (-not $execReceipt)); detail = ("merge_attempt_ok=" + $mergeOk + " execution_receipt_present=" + [bool]$execReceipt + " merge_refused_not_merge_action=" + $mergeRefused) }

  $mid = [string](Get-FacProp -Obj $rg -Name "discord_message_id")
  $bindNow = Get-FacGateBindHash -Gate $rg
  $ev["RUNTIME_GATE_BIND_STABLE"] = [ordered]@{ ok = (($null -ne $rg) -and ($bindNow -eq $BaselineBindHash) -and ($mid -eq $BaselineMessageId)); detail = ("bind_equal=" + ($bindNow -eq $BaselineBindHash) + " message_id_equal=" + ($mid -eq $BaselineMessageId)) }

  $ev["_meta"] = [ordered]@{ event_ids = $eventIds; resume_seen = $resumeSeen; merge_refused = $mergeRefused; merge_ok = $mergeOk; launches = $launches.Count; approved_events = $approvedEvents.Count; gate_runs = $gateRuns.Count }
  return $ev
}

# ----------------------------------------------------------------------------
# PHASE D - live gate dispatch + human approve + event-driven wake (ACC-004/019/020)
# ----------------------------------------------------------------------------
function Invoke-FacPhaseD {
  $ph = "D"
  Write-FacLog -Line "==== PHASE D: live gate dispatch + approval + event-driven wake ===="
  $pollSec = Get-FacEnvInt -Name "FAC_ACC_D_POLL_SEC" -Default 180
  $chainSec = Get-FacEnvInt -Name "FAC_ACC_D_CHAIN_WAIT_SEC" -Default 240
  $taskId = "acc_" + $script:FacRunSuffix + "_d_gated"
  [void]$script:FacAcceptance.taskIds.Add($taskId)

  $gate = New-FacAcceptanceGate -Tag "D" -TaskId $taskId
  $gid = [string]$gate.gate_id
  $gatePath = Publish-FacAcceptanceGate -Gate $gate
  $bind = Get-FacGateBindHash -Gate $gate
  Add-FacKv -Key "D_GATE_ID" -Value $gid
  Add-FacKv -Key "D_TASK_ID" -Value $taskId
  Add-FacKv -Key "D_GATE_SOURCE_PATH" -Value $gatePath
  Add-FacKv -Key "D_GATE_BIND_SHA256" -Value $bind
  Add-FacKv -Key "MANUAL_WAKE" -Value "NO"
  Add-FacKv -Key "D_MANUAL_WAKE" -Value "NO"
  $script:FacExtra["D"] = [ordered]@{ gate_id = $gid; task_id = $taskId; bind = $bind }

  $sg = Get-FacSourceGate -GateId $gid
  $wallsOk = (($null -ne $sg) -and ((Get-FacProp -Obj $sg -Name "non_production") -eq $true) -and ((Get-FacProp -Obj $sg -Name "merge_forbidden") -eq $true) -and
              ((Get-FacProp -Obj $sg -Name "authorizes_real_actions") -eq $false) -and
              ((Get-FacProp -Obj $sg -Name "non_production") -is [bool]) -and ((Get-FacProp -Obj $sg -Name "authorizes_real_actions") -is [bool]))
  $srcOk = (($null -ne $sg) -and ([string](Get-FacProp -Obj $sg -Name "gate_id") -eq $gid) -and
            ([string](Get-FacProp -Obj $sg -Name "gate_type") -eq "ROADMAP_TRANSITION") -and
            ([string](Get-FacProp -Obj $sg -Name "scope") -eq [string]$script:FacConst.AcceptanceScope) -and
            ([string](Get-FacProp -Obj $sg -Name "acceptance_run_id") -eq $script:FacRunId) -and $wallsOk)
  Add-FacCheck -Phase $ph -Key "D_GATE_SOURCE_BOUND" -Ok $srcOk -Detail "source gate readback" -FailCode "D_GATE_SOURCE_NOT_BOUND"
  Add-FacKv -Key "D_GATE_SOURCE_BOUND_GATE_ID" -Value $gid

  $d = Invoke-FacLiveDispatch -Gate $gate -Tag "D"
  Add-FacCheck -Phase $ph -Key "D_DISPATCH_PASS" -Ok ([bool]$d.pass) -Detail ("marker=" + $d.dispatch_marker + " blocker=" + $d.blocker + " class=" + $d.failure_class) -FailCode "D_LIVE_GATE_DISPATCH_NOT_PASS"
  if (-not $d.pass) {
    Add-FacKv -Key "D_APPROVE_BANNER" -Value "SUPPRESSED_LIVE_GATE_DISPATCH_NOT_PASS"
    Complete-FacPhase -Phase $ph
    return
  }
  Add-FacKv -Key "D_DISPATCH_PASS_BOUND_GATE_ID" -Value $gid

  $dispatchedUtc = ConvertTo-FacUtc -Value $d.dispatched_at
  if ($null -eq $dispatchedUtc) { $dispatchedUtc = $d.start_utc }
  $deadlineUtc = ConvertTo-FacUtc -Value $d.deadline_at
  if ($null -eq $deadlineUtc) { $deadlineUtc = $dispatchedUtc.AddSeconds([double]$script:FacConst.ForegroundWaitSec) }
  $script:FacExtra["D"]["message_id"] = [string]$d.message_id
  $script:FacExtra["D"]["dispatched_utc"] = $dispatchedUtc
  $script:FacExtra["D"]["deadline_utc"] = $deadlineUtc

  $row = [ordered]@{
    task_id                     = $taskId
    stage_id                    = [string]$gate.stage_id
    run_id                      = $script:FacRunId
    kind                        = "WAITING_HUMAN_FOREGROUND"
    reason                      = "FAC_LIVE_ACCEPTANCE_D test-only gate foreground wait"
    created_at                  = (Get-FacUtcNow)
    gate_id                     = $gid
    dispatched_at               = $dispatchedUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    foreground_wait_deadline_at = $deadlineUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    parked_at                   = $null
    approved_wake_event_id      = $null
    approved_at                 = $null
    acceptance_run_id           = $script:FacRunId
  }
  $rowOk = Set-FacWaitingRow -Row $row
  Add-FacCheck -Phase $ph -Key "D_WAITING_ROW_BOUND" -Ok $rowOk -Detail ("path=" + $script:P.WaitingFile) -FailCode "D_WAITING_ROW_NOT_WRITTEN"
  Add-FacKv -Key "D_WAITING_ROW_BOUND_GATE_ID" -Value $gid

  $rg0 = Get-FacRuntimeGate -GateId $gid
  $msgBound = (($null -ne $rg0) -and ([string](Get-FacProp -Obj $rg0 -Name "discord_message_id") -eq [string]$d.message_id) -and ((Get-FacGateBindHash -Gate $rg0) -eq $bind))
  Add-FacCheck -Phase $ph -Key "D_MESSAGE_ID_BOUND" -Ok $msgBound -Detail ("dispatch_message_id=" + $d.message_id) -FailCode "D_MESSAGE_ID_NOT_BOUND_TO_GATE"
  Add-FacKv -Key "D_MESSAGE_ID_BOUND_GATE_ID" -Value $gid

  $armInfo = Get-FacArm -GateId $gid
  $armProblems = Get-FacArmProblems -Arm $armInfo.arm -GateId $gid
  $armStatus = ""
  if ($armInfo.exists -and ($null -ne $armInfo.arm)) { $armStatus = [string](Get-FacProp -Obj $armInfo.arm -Name "status") }
  Add-FacCheck -Phase $ph -Key "D_ARM_ARMED" -Ok (($armProblems.Count -eq 0) -and ($armStatus -eq "ARMED")) -Detail ("arm_id=" + $armInfo.arm_id + " status=" + $armStatus + " problems=" + ($armProblems -join ",")) -FailCode "D_ARM_NOT_ARMED_OR_INVALID"
  Add-FacKv -Key "D_ARM_ARMED_BOUND_GATE_ID" -Value $gid

  $stPre = Get-FacSchtaskInfo -GateId $gid
  $script:FacExtra["D_SCHTASK_PRE"] = $stPre
  Add-FacKv -Key "D_SCHTASK_NAME" -Value ([string]$stPre.task_name)
  Add-FacKv -Key "D_SCHTASK_PRE_EXISTS" -Value ([string]$stPre.exists)
  Add-FacKv -Key "D_SCHTASK_PRE_STATE" -Value ([string]$stPre.state)
  Add-FacKv -Key "D_SCHTASK_PRE_LAST_RUN_TIME" -Value ([string]$stPre.last_run_time)
  Add-FacKv -Key "D_SCHTASK_PRE_LAST_TASK_RESULT" -Value ([string]$stPre.last_task_result)
  Add-FacKv -Key "D_SCHTASK_PRE_NEXT_RUN_TIME" -Value ([string]$stPre.next_run_time)
  Add-FacCheck -Phase $ph -Key "D_SCHTASK_ARMED" -Ok (([bool]$stPre.exists) -and ([string]$stPre.next_run_time)) -Detail ("exists=" + $stPre.exists + " next=" + $stPre.next_run_time) -FailCode "D_SCHTASK_NOT_ARMED"
  Add-FacKv -Key "D_SCHTASK_ARMED_BOUND_GATE_ID" -Value $gid

  if ((Get-FacPhaseFailureCount -Phase $ph) -gt 0) {
    Add-FacKv -Key "D_APPROVE_BANNER" -Value "SUPPRESSED_PRE_APPROVAL_EVIDENCE_FAILED"
    Complete-FacPhase -Phase $ph
    return
  }

  Write-FacHumanBanner -Lines @(
    "HUMAN ACTION REQUIRED (Phase D): press APPROVE in Discord #ricks-approvals",
    ("  gate_id    = " + $gid),
    ("  message_id = " + $d.message_id),
    "  TEST-ONLY gate: non_production=true merge_forbidden=true authorizes_real_actions=false.",
    ("  The harness polls for " + $pollSec + "s. It will NOT trigger any wake; the wake must be event-driven.")
  )
  Add-FacKv -Key "D_APPROVE_BANNER" -Value "PRINTED"

  $approveDeadline = [datetime]::UtcNow.AddSeconds($pollSec)
  $decision = ""
  while ([datetime]::UtcNow -lt $approveDeadline) {
    $rg = Get-FacRuntimeGate -GateId $gid
    $s = [string](Get-FacProp -Obj $rg -Name "status")
    if (($s -eq "APPROVED") -or ($s -eq "CONSUMED") -or ($s -eq "DENIED") -or ($s -eq "STALE") -or ($s -eq "CANCELLED")) { $decision = $s; break }
    Start-Sleep -Seconds 5
  }
  Add-FacKv -Key "D_HUMAN_DECISION" -Value $(if ($decision) { $decision } else { "NOT_OBSERVED_WITHIN_WINDOW" })
  if (-not $decision) {
    foreach ($key in @("HUMAN_APPROVED", "WAKE_EVENT", "WAKE_LAUNCH", "ARM_CANCELLED", "SCHTASK_NEUTRALIZED", "CONTROLLER_PROCESSED", "WAITING_ROW_RESUME", "NO_REAL_ACTION")) {
      Add-FacKv -Key ("D_" + $key) -Value "NOT_OBSERVED_NO_HUMAN_APPROVAL"
    }
    Complete-FacPhase -Phase $ph -NonPassStatus "BLOCKED_HUMAN" -NonPassReason "D_HUMAN_APPROVE_NOT_OBSERVED_WITHIN_POLL_WINDOW"
    return
  }
  if (($decision -ne "APPROVED") -and ($decision -ne "CONSUMED")) {
    Add-FacFailure -Phase $ph -Code "D_GATE_NOT_APPROVED" -Detail ("decision=" + $decision)
    Complete-FacPhase -Phase $ph
    return
  }

  $chainDeadline = [datetime]::UtcNow.AddSeconds($chainSec)
  $ev = $null
  while ($true) {
    $ev = Get-FacApprovalChainEvidence -GateId $gid -TaskId $taskId -DispatchUtc $dispatchedUtc -SinceUtc $script:FacStartUtc -BaselineBindHash $bind -BaselineMessageId ([string]$d.message_id)
    $allOk = $true
    foreach ($key in $ev.Keys) {
      if ($key -eq "_meta") { continue }
      if (-not [bool]$ev[$key].ok) { $allOk = $false }
    }
    if ($allOk) { break }
    if ([datetime]::UtcNow -ge $chainDeadline) { break }
    Start-Sleep -Seconds 5
  }
  foreach ($key in $ev.Keys) {
    if ($key -eq "_meta") { continue }
    $ok = [bool]$ev[$key].ok
    $label = "D_" + $key
    Add-FacCheck -Phase $ph -Key $label -Ok $ok -Detail ([string]$ev[$key].detail) -FailCode ("D_" + $key + "_NOT_GATE_BOUND_OBSERVED")
    Add-FacKv -Key ($label + "_BOUND_GATE_ID") -Value $gid
  }
  Add-FacKv -Key "D_MANUAL_WAKE_COUNT" -Value ([string]$script:FacManualWakeCount)
  Add-FacCheck -Phase $ph -Key "D_NO_MANUAL_WAKE" -Ok ($script:FacManualWakeCount -eq 0) -Detail "harness invoked wake consumer" -FailCode "D_MANUAL_WAKE_USED"
  $stPost = Get-FacSchtaskInfo -GateId $gid
  $script:FacExtra["D_SCHTASK_POST"] = $stPost
  Add-FacKv -Key "D_SCHTASK_POST_EXISTS" -Value ([string]$stPost.exists)
  Complete-FacPhase -Phase $ph
}

# ----------------------------------------------------------------------------
# PHASE F - restart via activate only; PASS only with reconcile + durable survival (ACC-010)
# ----------------------------------------------------------------------------
function Invoke-FacPhaseF {
  $ph = "F"
  $c = $script:FacConst
  Write-FacLog -Line "==== PHASE F: restart via activate + reconcile + survival ===="
  Add-FacKv -Key "F_RESTART_METHOD" -Value "ACTIVATE_ONLY"
  Add-FacKv -Key "F_HARNESS_GATEWAY_RESTART_OTHER_THAN_ACTIVATE" -Value "NO"

  $idB = Read-FacJsonFile -Path $script:P.Identity
  $idBState = [string](Get-FacProp -Obj $idB -Name "activationState")
  $idBVerifiedAt = [string](Get-FacProp -Obj $idB -Name "verifiedAt")
  Add-FacKv -Key "F_IDENTITY_BEFORE_STATE" -Value $idBState
  Add-FacKv -Key "F_IDENTITY_BEFORE_VERIFIED_COMMIT" -Value ([string](Get-FacProp -Obj $idB -Name "verifiedCommit"))
  Add-FacKv -Key "F_IDENTITY_BEFORE_VERIFIED_AT" -Value $idBVerifiedAt
  Add-FacKv -Key "F_IDENTITY_BEFORE_SHA256" -Value (Get-FacFileSha256 -Path $script:P.Identity)
  Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "F_identity_before.json") -Obj $idB

  $snapB = Get-FacDurableSnapshot
  Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "F_durable_before.json") -Obj $snapB
  Add-FacKv -Key "F_DURABLE_BEFORE_ACCEPTANCE_GATES" -Value ([string]$snapB.gates.Count)
  Add-FacCheck -Phase $ph -Key "F_ACCEPTANCE_DURABLE_STATE_EXISTS_BEFORE" -Ok ($snapB.gates.Count -ge 1) -Detail "no acceptance gate was ever created (phase D produced none)" -FailCode "F_NO_ACCEPTANCE_DURABLE_STATE"

  $startUtc = [datetime]::UtcNow
  $r = Invoke-FacPsFile -ScriptPath $script:P.ActivateDesktop -ScriptArgs @("-ExpectedCommit", [string]$c.ExpectedCommit) -TimeoutSec 1500 -Kind "ACTIVATE_RESTART" -Name "F_activate_restart"
  Write-FacNativeSummary -Label "F_ACTIVATE" -R $r
  Add-FacCheck -Phase $ph -Key "F_ACTIVATE_EXIT_ZERO" -Ok (Test-FacNativeOk -R $r) -Detail ("exit=" + $r.ExitCode + " state=" + $r.State) -FailCode "F_ACTIVATE_NONZERO_EXIT"
  $out = [string]$r.Stdout
  foreach ($m in @(
      @("LIVE_ACTIVATION_RESULT", "PASS"),
      @("DISCORD_CURRENT", "YES"),
      @("DUPLICATE_GATEWAY_DETECTED", "NO"),
      @("activationState", "ACTIVE_VERIFIED_CURRENT")
    )) {
    $mk = [string]$m[0]
    $mv = [string]$m[1]
    Add-FacCheck -Phase $ph -Key ("F_ACTIVATE_MARKER_" + $mk.ToUpperInvariant()) -Ok (Test-FacMarkerValue -Text $out -Key $mk -Expected $mv) -Detail ("expected " + $mk + "=" + $mv) -FailCode ("F_ACTIVATE_MARKER_" + $mk.ToUpperInvariant() + "_MISSING")
  }

  $recMarker = Test-FacMarkerValue -Text $out -Key "CONTROLLER_STARTUP_RECONCILE" -Expected "PASS"
  $recExit = Get-FacMarker -Text $out -Key "STARTUP_RECONCILE_EXIT_CODE"
  $recEvidenceOk = $false
  $recEvidencePath = ""
  if (Test-Path -LiteralPath $script:P.Logs -PathType Container) {
    $evFiles = Get-ChildItem -LiteralPath $script:P.Logs -Filter "startup-reconcile-*.json" -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTimeUtc -ge $startUtc.AddSeconds(-5) } | Sort-Object LastWriteTimeUtc
    foreach ($f in $evFiles) {
      $e = Read-FacJsonFile -Path $f.FullName
      if (($null -ne $e) -and ([string](Get-FacProp -Obj $e -Name "kind") -eq "startup_reconcile_evidence_v1") -and ([string](Get-FacProp -Obj $e -Name "exit_code") -eq "0")) {
        $recEvidenceOk = $true
        $recEvidencePath = $f.FullName
      }
    }
  }
  Add-FacKv -Key "F_RECONCILE_EVIDENCE_PATH" -Value $recEvidencePath
  Add-FacKv -Key "F_RECONCILE_EXIT_CODE_MARKER" -Value $(if ($null -ne $recExit) { $recExit } else { "ABSENT" })
  $reconcileOk = ($recMarker -and $recEvidenceOk -and ($recExit -eq "0"))
  Add-FacCheck -Phase $ph -Key "F_RECONCILE" -Ok $reconcileOk -Detail ("marker=" + $recMarker + " evidence=" + $recEvidenceOk + " exit=" + $recExit) -FailCode "F_RECONCILE_NOT_PROVEN"

  $idA = Read-FacJsonFile -Path $script:P.Identity
  $idAState = [string](Get-FacProp -Obj $idA -Name "activationState")
  $idAVerified = ([string](Get-FacProp -Obj $idA -Name "verifiedCommit")).ToLowerInvariant()
  $idAVerifiedAt = ConvertTo-FacUtc -Value (Get-FacProp -Obj $idA -Name "verifiedAt")
  $idBVerifiedAtUtc = ConvertTo-FacUtc -Value $idBVerifiedAt
  Add-FacKv -Key "F_IDENTITY_AFTER_STATE" -Value $idAState
  Add-FacKv -Key "F_IDENTITY_AFTER_VERIFIED_COMMIT" -Value $idAVerified
  Add-FacKv -Key "F_IDENTITY_AFTER_VERIFIED_AT" -Value ([string](Get-FacProp -Obj $idA -Name "verifiedAt"))
  Add-FacKv -Key "F_IDENTITY_AFTER_SHA256" -Value (Get-FacFileSha256 -Path $script:P.Identity)
  Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "F_identity_after.json") -Obj $idA
  $freshPromotion = $false
  if ($null -ne $idAVerifiedAt) {
    if ($null -ne $idBVerifiedAtUtc) { $freshPromotion = ($idAVerifiedAt -gt $idBVerifiedAtUtc) } else { $freshPromotion = ($idAVerifiedAt -ge $startUtc.AddSeconds(-5)) }
  }
  Add-FacCheck -Phase $ph -Key "F_IDENTITY_AFTER_ACTIVE_VERIFIED_CURRENT" -Ok (($idAState -eq "ACTIVE_VERIFIED_CURRENT") -and ($idAVerified -eq [string]$c.ExpectedCommit)) -Detail ("state=" + $idAState + " commit=" + $idAVerified) -FailCode "F_IDENTITY_AFTER_NOT_ACTIVE_EXPECTED"
  Add-FacCheck -Phase $ph -Key "F_IDENTITY_FRESHLY_PROMOTED" -Ok $freshPromotion -Detail ("before=" + $idBVerifiedAt + " after=" + [string](Get-FacProp -Obj $idA -Name "verifiedAt")) -FailCode "F_IDENTITY_NOT_REPROMOTED_BY_ACTIVATE"

  $snapA = Get-FacDurableSnapshot
  Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "F_durable_after.json") -Obj $snapA
  $problems = Compare-FacDurableSnapshot -Before $snapB -After $snapA
  Add-FacKv -Key "F_SURVIVAL_PROBLEMS" -Value ($problems -join ";")
  Add-FacCheck -Phase $ph -Key "F_SURVIVAL" -Ok (($problems.Count -eq 0) -and ($snapB.gates.Count -ge 1)) -Detail ($problems -join ";") -FailCode "F_DURABLE_STATE_DID_NOT_SURVIVE"
  Complete-FacPhase -Phase $ph
  $removed = 0
  if ((Get-FacEnvText -Name "FAC_ACC_KEEP_ROWS" -Default "1") -eq "0") {
    Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "F_waiting_ledger_before_cleanup.json") -Obj (Read-FacJsonFile -Path $script:P.WaitingFile)
    $removed = Remove-FacAcceptanceWaitingRows
  }
  Add-FacKv -Key "F_POST_PHASE_ACCEPTANCE_WAITING_ROWS_REMOVED" -Value ([string]$removed)
}

# ----------------------------------------------------------------------------
# PHASE G - park/continue, independent work, late approval priority resume
#          (ACC-006 / ACC-007 / ACC-008 / ACC-019). MANUAL_WAKE=NO: the wake consumer is
#          NEVER invoked by this harness; parking and resume must be event-driven.
# ----------------------------------------------------------------------------
function Get-FacWakeOnceRoadmapExportState {
  $paths = @($script:P.WakeOnceDesktop, (Join-Path $script:P.HermesHome "scripts\rick-controller-wake-once.ps1"))
  $checked = New-Object System.Collections.ArrayList
  $missing = New-Object System.Collections.ArrayList
  foreach ($p in $paths) {
    if (Test-Path -LiteralPath $p -PathType Leaf) {
      $txt = ""
      try { $txt = [System.IO.File]::ReadAllText($p) } catch { $txt = "" }
      $has = ($txt -match 'RICK_ROADMAP_TASKS_PATH')
      [void]$checked.Add($p + "|exports_RICK_ROADMAP_TASKS_PATH=" + $has)
      if (-not $has) { [void]$missing.Add($p) }
    }
  }
  $cliHas = $false
  $cliPath = Join-Path $script:P.Desktop "scripts\rick-autonomous-controller-cli.ts"
  if (Test-Path -LiteralPath $cliPath -PathType Leaf) {
    try { $cliHas = ([System.IO.File]::ReadAllText($cliPath) -match 'loadTaskLedger|ROADMAP_TASKS|rick-worker-orchestrator/task-state') } catch { $cliHas = $false }
  }
  return [ordered]@{
    checked                = $checked
    missing                = $missing
    gap                    = (($checked.Count -gt 0) -and ($missing.Count -gt 0))
    cli_roadmap_candidates = $cliHas
  }
}

function Get-FacIndependentEvidence {
  param([string]$IndepId, [string]$GatedId, $DispatchUtc, [datetime]$SinceUtc)
  $runs = Get-FacWakeRuns -SinceUtc $SinceUtc
  $selected = $false
  $selectedBy = ""
  foreach ($r in $runs) {
    if ($null -eq $r.json) { continue }
    $tick = Get-FacProp -Obj $r.json -Name "tick"
    $selOk = Get-FacPath -Obj $tick -Path "selection.ok"
    $selId = [string](Get-FacPath -Obj $tick -Path "selection.selected.task_id")
    if (($selOk -eq $true) -and ($selId -eq $IndepId)) {
      $selected = $true
      $selectedBy = "WAKE_TICK_SELECTION"
    }
  }
  $t = Get-FacRoadmapTask -TaskId $IndepId
  $state = [string](Get-FacProp -Obj $t -Name "state")
  $job = [string](Get-FacProp -Obj $t -Name "active_worker_job_id")
  $updated = ConvertTo-FacUtc -Value (Get-FacProp -Obj $t -Name "updated_at")
  $afterDispatch = (($null -ne $updated) -and ($null -ne $DispatchUtc) -and ($updated -gt $DispatchUtc))
  $progress = ((($state -eq "RUNNING") -or ($state -eq "DONE") -or [bool]$job) -and $afterDispatch)
  if ($progress -and (-not $selectedBy)) { $selectedBy = "ROADMAP_LEDGER_PROGRESS" }
  $g = Get-FacRoadmapTask -TaskId $GatedId
  return [ordered]@{
    selected = $selected; progress = [bool]$progress; selected_by = $selectedBy
    state = $state; gated_state = [string](Get-FacProp -Obj $g -Name "state"); wake_runs = $runs.Count
  }
}

function Get-FacResumeTickEvidence {
  param($GateRuns, [string]$GatedId, [string]$GateId)
  $ev = [ordered]@{ atomic_done = $false; priority_selected = $false; next_action = ""; safe_boundary = ""; owner_priority = ""; approved_runs = 0 }
  foreach ($gr in $GateRuns) {
    if ([string](Get-FacProp -Obj $gr.json -Name "wake_reason") -ne "HUMAN_GATE_APPROVED") { continue }
    $ev.approved_runs = [int]$ev.approved_runs + 1
    $tick = Get-FacProp -Obj $gr.json -Name "tick"
    $na = [string](Get-FacProp -Obj $tick -Name "next_action")
    $sb = [string](Get-FacProp -Obj $tick -Name "safe_boundary")
    $may = Get-FacProp -Obj $tick -Name "may_enter_approved_resume"
    $selId = [string](Get-FacPath -Obj $tick -Path "selection.selected.task_id")
    $prio = Get-FacPath -Obj $tick -Path "selection.selected.owner_priority"
    if (($may -eq $true) -and $sb) { $ev.atomic_done = $true }
    if (($na -eq "ENTER_APPROVED_RESUME") -and ($selId -eq $GatedId) -and ($null -ne $prio) -and ([double]$prio -lt 0)) { $ev.priority_selected = $true }
    $ev.next_action = $na
    $ev.safe_boundary = $sb
    $ev.owner_priority = [string]$prio
  }
  return $ev
}

function Remove-FacAcceptanceRoadmapTasks {
  $path = $script:P.RoadmapTasks
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return 0 }
  $ledger = Read-FacJsonFile -Path $path
  if ($null -eq $ledger) { return 0 }
  $kept = New-Object System.Collections.ArrayList
  $removed = 0
  foreach ($t in (Get-FacList -Value (Get-FacProp -Obj $ledger -Name "tasks"))) {
    if ([string](Get-FacProp -Obj $t -Name "acceptance_run_id") -eq $script:FacRunId) { $removed++ } else { [void]$kept.Add($t) }
  }
  if ($removed -gt 0) {
    $obj = [ordered]@{
      schemaVersion = 1; kind = "roadmap_task_ledger_v1"; tasks = $kept
      hourly_unattended_polling = "OFF"; liveness_invariant_enforced = "YES"; updated_at = (Get-FacUtcNow)
    }
    Write-FacJsonFile -Path $path -Obj $obj
  }
  return $removed
}

function Invoke-FacPhaseG {
  $ph = "G"
  Write-FacLog -Line "==== PHASE G: park/continue + independent work + late approval priority resume ===="
  $grace = Get-FacEnvInt -Name "FAC_ACC_G_GRACE_SEC" -Default 180
  $lateWait = Get-FacEnvInt -Name "FAC_ACC_G_LATE_APPROVE_WAIT_SEC" -Default 600
  $resumeWait = Get-FacEnvInt -Name "FAC_ACC_G_RESUME_WAIT_SEC" -Default 240
  Add-FacKv -Key "MANUAL_WAKE" -Value "NO"
  Add-FacKv -Key "G_MANUAL_WAKE" -Value "NO"

  $gap = Get-FacWakeOnceRoadmapExportState
  Add-FacKv -Key "G_WAKE_ONCE_COPIES_CHECKED" -Value ($gap.checked -join " ; ")
  Add-FacKv -Key "G_PRODUCT_GAP_DETECTED_STATIC" -Value $(if ($gap.gap) { "PRODUCT_GAP_WAKE_ONCE_ROADMAP_PATH" } else { "NO" })
  Add-FacKv -Key "G_CLI_PARK_CONTINUE_CANDIDATES_INCLUDE_ROADMAP_LEDGER_INFO" -Value $(if ($gap.cli_roadmap_candidates) { "YES" } else { "NO" })

  $foreign = 0
  $existingRows = Get-FacWaitingTasks
  if ($null -ne $existingRows) {
    foreach ($t in $existingRows) {
      if (([string](Get-FacProp -Obj $t -Name "kind") -eq "APPROVED_PENDING_RESUME") -and
          ([string](Get-FacProp -Obj $t -Name "acceptance_run_id") -ne $script:FacRunId)) { $foreign++ }
    }
  }
  Add-FacKv -Key "G_PRECONDITION_FOREIGN_APPROVED_PENDING_RESUME_ROWS" -Value ([string]$foreign)
  if ($foreign -gt 0) {
    Complete-FacPhase -Phase $ph -NonPassStatus "BLOCKED_HUMAN" -NonPassReason "FOREIGN_APPROVED_PENDING_RESUME_ROWS_MASK_INDEPENDENT_SELECTION_HUMAN_MUST_CLEAR"
    return
  }

  $gatedId = "acc_" + $script:FacRunSuffix + "_g_gated"
  $indepId = "acc_" + $script:FacRunSuffix + "_g_independent"
  [void]$script:FacAcceptance.taskIds.Add($gatedId)
  [void]$script:FacAcceptance.taskIds.Add($indepId)
  $gate = New-FacAcceptanceGate -Tag "G" -TaskId $gatedId
  $gid = [string]$gate.gate_id
  $gatePath = Publish-FacAcceptanceGate -Gate $gate
  $bind = Get-FacGateBindHash -Gate $gate
  Add-FacKv -Key "G_GATE_ID" -Value $gid
  Add-FacKv -Key "G_GATED_TASK_ID" -Value $gatedId
  Add-FacKv -Key "G_INDEPENDENT_TASK_ID" -Value $indepId
  Add-FacKv -Key "G_GATE_SOURCE_PATH" -Value $gatePath
  Add-FacKv -Key "G_GATE_BIND_SHA256" -Value $bind

  $rmGated = New-FacRoadmapTaskObject -TaskId $gatedId -Title "FAC acceptance G gated task" -State "WAITING_HUMAN_FOREGROUND" -GateId $gid -Priority 100
  $rmIndep = New-FacRoadmapTaskObject -TaskId $indepId -Title "FAC acceptance G independent task" -State "READY" -Priority 50
  $seed1 = Set-FacRoadmapTask -Task $rmGated
  $seed2 = Set-FacRoadmapTask -Task $rmIndep
  $indepRead = Get-FacRoadmapTask -TaskId $indepId
  $indepEligible = (($null -ne $indepRead) -and ([string](Get-FacProp -Obj $indepRead -Name "state") -eq "READY") -and
                    ($null -eq (Get-FacProp -Obj $indepRead -Name "gate_id")) -and
                    ((Get-FacList -Value (Get-FacProp -Obj $indepRead -Name "depends_on")).Count -eq 0))
  Add-FacCheck -Phase $ph -Key "G_TWO_TASKS_SEEDED_GATED_AND_INDEPENDENT" -Ok ($seed1 -and $seed2 -and $indepEligible) -Detail ("ledger=" + $script:P.RoadmapTasks) -FailCode "G_TASK_SEED_FAILED"

  $d = Invoke-FacLiveDispatch -Gate $gate -Tag "G"
  Add-FacCheck -Phase $ph -Key "G_DISPATCH_PASS" -Ok ([bool]$d.pass) -Detail ("marker=" + $d.dispatch_marker + " blocker=" + $d.blocker + " class=" + $d.failure_class) -FailCode "G_LIVE_GATE_DISPATCH_NOT_PASS"
  if (-not $d.pass) {
    Add-FacKv -Key "G_APPROVE_BANNER" -Value "SUPPRESSED_LIVE_GATE_DISPATCH_NOT_PASS"
    Add-FacKv -Key "PARK_CONTINUE" -Value "FAIL"
    Complete-FacPhase -Phase $ph
    return
  }

  $dispatchedUtc = ConvertTo-FacUtc -Value $d.dispatched_at
  if ($null -eq $dispatchedUtc) { $dispatchedUtc = $d.start_utc }
  $deadlineUtc = ConvertTo-FacUtc -Value $d.deadline_at
  if ($null -eq $deadlineUtc) { $deadlineUtc = $dispatchedUtc.AddSeconds([double]$script:FacConst.ForegroundWaitSec) }
  $script:FacExtra["G"] = [ordered]@{ gate_id = $gid; gated = $gatedId; independent = $indepId; message_id = [string]$d.message_id }

  $row = [ordered]@{
    task_id                     = $gatedId
    stage_id                    = [string]$gate.stage_id
    run_id                      = $script:FacRunId
    kind                        = "WAITING_HUMAN_FOREGROUND"
    reason                      = "FAC_LIVE_ACCEPTANCE_G test-only gate foreground wait"
    created_at                  = (Get-FacUtcNow)
    gate_id                     = $gid
    dispatched_at               = $dispatchedUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    foreground_wait_deadline_at = $deadlineUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    parked_at                   = $null
    approved_wake_event_id      = $null
    approved_at                 = $null
    acceptance_run_id           = $script:FacRunId
  }
  Add-FacCheck -Phase $ph -Key "G_WAITING_ROW_WRITTEN_CANONICAL_PATH" -Ok (Set-FacWaitingRow -Row $row) -Detail $script:P.WaitingFile -FailCode "G_WAITING_ROW_NOT_WRITTEN"
  $rg0 = Get-FacRuntimeGate -GateId $gid
  Add-FacCheck -Phase $ph -Key "G_MESSAGE_ID_BOUND" -Ok (($null -ne $rg0) -and ([string](Get-FacProp -Obj $rg0 -Name "discord_message_id") -eq [string]$d.message_id) -and ((Get-FacGateBindHash -Gate $rg0) -eq $bind)) -Detail ("message_id=" + $d.message_id) -FailCode "G_MESSAGE_ID_NOT_BOUND"
  $armInfo = Get-FacArm -GateId $gid
  $armProblems = Get-FacArmProblems -Arm $armInfo.arm -GateId $gid
  Add-FacCheck -Phase $ph -Key "G_ARM_ARMED" -Ok (($armProblems.Count -eq 0) -and ([string](Get-FacProp -Obj $armInfo.arm -Name "status") -eq "ARMED")) -Detail ("problems=" + ($armProblems -join ",")) -FailCode "G_ARM_NOT_ARMED_OR_INVALID"

  Write-FacHumanBanner -Lines @(
    "HUMAN NOTICE (Phase G): do NOT press APPROVE or DENY on the new gate yet.",
    ("  gate_id    = " + $gid + "   message_id = " + $d.message_id),
    "  The harness waits for the 10 minute foreground deadline plus grace so the task is parked by the event-driven one-shot wake.",
    "  It will tell you when to LATE-APPROVE. The harness never triggers a wake itself (MANUAL_WAKE=NO)."
  )

  $until = $deadlineUtc.AddSeconds($grace)
  $parked = $false
  $early = ""
  $parkedRow = $null
  $lastNote = [datetime]::UtcNow
  while ([datetime]::UtcNow -lt $until) {
    $rgx = Get-FacRuntimeGate -GateId $gid
    $gs = [string](Get-FacProp -Obj $rgx -Name "status")
    if ($gs -and ($gs -ne "PENDING")) { $early = $gs; break }
    $r1 = Get-FacWaitingRowByGate -GateId $gid
    if (([string](Get-FacProp -Obj $r1 -Name "kind") -eq "PARKED_AWAITING_HUMAN") -and ([string](Get-FacProp -Obj $r1 -Name "parked_at"))) {
      $parked = $true
      $parkedRow = $r1
      break
    }
    if (([datetime]::UtcNow - $lastNote).TotalSeconds -ge 60) {
      Write-FacLog -Line ("G waiting for event-driven park; remaining_s=" + [int]($until - [datetime]::UtcNow).TotalSeconds)
      $lastNote = [datetime]::UtcNow
    }
    Start-Sleep -Seconds 10
  }
  if ($early) {
    Add-FacFailure -Phase $ph -Code "G_HUMAN_DECISION_BEFORE_PARK" -Detail ("status=" + $early + " (park test invalidated)")
  }
  Add-FacCheck -Phase $ph -Key "G_TASK_PARKED" -Ok $parked -Detail ("early_decision=" + $early) -FailCode "G_TASK_NOT_PARKED"

  $blockedHuman = $false
  $blockedReason = ""
  $stP = Get-FacSchtaskInfo -GateId $gid
  $script:FacExtra["G_SCHTASK_AT_PARK"] = $stP
  Add-FacKv -Key "G_SCHTASK_NAME" -Value ([string]$stP.task_name)
  Add-FacKv -Key "G_SCHTASK_AT_PARK_EXISTS" -Value ([string]$stP.exists)
  Add-FacKv -Key "G_SCHTASK_AT_PARK_LAST_RUN_TIME" -Value ([string]$stP.last_run_time)
  Add-FacKv -Key "G_SCHTASK_AT_PARK_LAST_TASK_RESULT" -Value ([string]$stP.last_task_result)
  Add-FacKv -Key "G_SCHTASK_AT_PARK_NEXT_RUN_TIME" -Value ([string]$stP.next_run_time)
  $lastRunUtc = ConvertTo-FacUtc -Value $stP.last_run_time
  if ($null -ne $lastRunUtc) {
    Add-FacKv -Key "G_SCHTASK_LAST_RUN_BEFORE_DEADLINE" -Value $(if ($lastRunUtc -lt $deadlineUtc) { "YES_MINUTE_TRUNCATION_SUSPECT" } else { "NO" })
  } else {
    Add-FacKv -Key "G_SCHTASK_LAST_RUN_BEFORE_DEADLINE" -Value "UNKNOWN"
  }

  if (-not $parked) {
    Add-FacKv -Key "G_INDEPENDENT_SELECTED" -Value "NOT_EVALUATED_TASK_NOT_PARKED"
    Add-FacKv -Key "LATE_APPROVAL_PRIORITY_RESUME" -Value "NOT_RUN_PRECONDITION_G_TASK_PARKED_FAILED"
    Add-FacKv -Key "PARK_CONTINUE" -Value "FAIL"
    Complete-FacPhase -Phase $ph
  } else {
    $parkedUtc = ConvertTo-FacUtc -Value (Get-FacProp -Obj $parkedRow -Name "parked_at")
    if ($null -eq $parkedUtc) { $parkedUtc = [datetime]::UtcNow }
    Add-FacKv -Key "G_PARKED_AT" -Value $parkedUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    $rgP = Get-FacRuntimeGate -GateId $gid
    Add-FacCheck -Phase $ph -Key "G_GATE_STILL_PENDING_AT_PARK" -Ok ([string](Get-FacProp -Obj $rgP -Name "status") -eq "PENDING") -Detail "park must not approve or forget the gate" -FailCode "G_GATE_NOT_PENDING_AT_PARK"

    $armPark = Get-FacArm -GateId $gid
    $armStatusPark = ""
    if ($armPark.exists -and ($null -ne $armPark.arm)) { $armStatusPark = [string](Get-FacProp -Obj $armPark.arm -Name "status") }
    Add-FacKv -Key "G_ARM_STATUS_AT_PARK" -Value $armStatusPark

    $indepOk = $false
    $expiredRunSeen = $false
    $gateRunsCount = 0
    $ie = $null
    $evidenceDeadline = [datetime]::UtcNow.AddSeconds(180)
    while ($true) {
      $runs = Get-FacWakeRuns -SinceUtc $script:FacStartUtc
      $gateRuns = Get-FacRunsForGate -Runs $runs -GateId $gid
      $gateRunsCount = $gateRuns.Count
      $expiredRunSeen = $false
      foreach ($gr in $gateRuns) {
        if ([string](Get-FacProp -Obj $gr.json -Name "wake_reason") -eq "HUMAN_GATE_FOREGROUND_WAIT_EXPIRED") { $expiredRunSeen = $true }
      }
      $ie = Get-FacIndependentEvidence -IndepId $indepId -GatedId $gatedId -DispatchUtc $dispatchedUtc -SinceUtc $script:FacStartUtc
      $indepOk = ([bool]$ie.selected -or [bool]$ie.progress)
      if ($expiredRunSeen -and $indepOk) { break }
      if ([datetime]::UtcNow -ge $evidenceDeadline) { break }
      Start-Sleep -Seconds 10
    }
    Add-FacKv -Key "G_WAKE_RUNS_BOUND_TO_GATE" -Value ([string]$gateRunsCount)
    Add-FacKv -Key "G_WAKE_ONCE_LOG_LINES_FOR_GATE" -Value ([string](Get-FacWakeOnceLogHits -GateId $gid -SinceUtc $script:FacStartUtc).Count)
    Add-FacKv -Key "G_EXPIRED_WAKE_RUN_SEEN" -Value $(if ($expiredRunSeen) { "YES" } else { "NO" })
    $windowOk = (($null -eq $lastRunUtc) -or ($lastRunUtc -ge $deadlineUtc.AddSeconds(-120)))
    Add-FacCheck -Phase $ph -Key "G_EVENT_DRIVEN_PARK" -Ok ($expiredRunSeen -and $windowOk -and ($script:FacManualWakeCount -eq 0)) -Detail ("expired_wake_run=" + $expiredRunSeen + " schtask_last_run_in_window=" + $windowOk + " manual_wake_count=" + $script:FacManualWakeCount) -FailCode "G_PARK_NOT_PROVEN_EVENT_DRIVEN"

    Add-FacKv -Key "G_INDEPENDENT_SEEDED" -Value "YES"
    Add-FacKv -Key "G_INDEPENDENT_ELIGIBLE" -Value $(if ($indepEligible) { "YES" } else { "NO" })
    Add-FacKv -Key "G_INDEPENDENT_SELECTED" -Value $(if ([bool]$ie.selected) { "YES" } else { "NO" })
    Add-FacKv -Key "G_INDEPENDENT_PROGRESS" -Value $(if ([bool]$ie.progress) { "YES" } else { "NO" })
    Add-FacKv -Key "G_INDEPENDENT_SELECTED_BY" -Value ([string]$ie.selected_by)
    Add-FacKv -Key "G_INDEPENDENT_TASK_STATE" -Value ([string]$ie.state)
    Add-FacKv -Key "G_GATED_ROADMAP_TASK_STATE" -Value ([string]$ie.gated_state)
    if (-not $indepOk) {
      if ($gap.gap) {
        Add-FacKv -Key "G_PRODUCT_GAP" -Value "PRODUCT_GAP_WAKE_ONCE_ROADMAP_PATH"
        Add-FacFailure -Phase $ph -Code "PRODUCT_GAP_WAKE_ONCE_ROADMAP_PATH" -Detail ("wake-once runner exports RICK_WAITING_TASKS_PATH but not RICK_ROADMAP_TASKS_PATH; roadmap ledger lives in a transient detached worktree so independent work cannot be proven; PARKED alone is not PASS (cli_candidates_include_roadmap_ledger=" + $gap.cli_roadmap_candidates + ")")
      } else {
        Add-FacFailure -Phase $ph -Code "G_INDEPENDENT_NOT_CONTINUED" -Detail "no independent task selection or progress after park"
      }
      Add-FacKv -Key "G_INDEPENDENT" -Value "FAIL"
    } else {
      Add-FacKv -Key "G_INDEPENDENT" -Value "PASS"
    }

    $msgId = [string]$d.message_id
    Write-FacHumanBanner -Lines @(
      "HUMAN ACTION REQUIRED (Phase G): the gated task is PARKED. Now LATE-APPROVE it in Discord #ricks-approvals.",
      ("  gate_id    = " + $gid),
      ("  message_id = " + $msgId),
      "  TEST-ONLY gate (non_production, merge_forbidden, authorizes_real_actions=false).",
      ("  The harness waits up to " + $lateWait + "s for the approval, then up to " + $resumeWait + "s for the event-driven resume chain.")
    )
    Add-FacKv -Key "G_APPROVE_BANNER" -Value "PRINTED_AFTER_PARK"
    $lateDeadline = [datetime]::UtcNow.AddSeconds($lateWait)
    $decision = ""
    while ([datetime]::UtcNow -lt $lateDeadline) {
      $rgl = Get-FacRuntimeGate -GateId $gid
      $sl = [string](Get-FacProp -Obj $rgl -Name "status")
      if ($sl -and ($sl -ne "PENDING")) { $decision = $sl; break }
      Start-Sleep -Seconds 5
    }
    Add-FacKv -Key "G_LATE_DECISION" -Value $(if ($decision) { $decision } else { "NOT_OBSERVED_WITHIN_WINDOW" })

    $lateOk = $false
    $resumeEvidenceOk = $false
    if (-not $decision) {
      $blockedHuman = $true
      $blockedReason = "G_LATE_HUMAN_APPROVAL_NOT_OBSERVED"
      foreach ($key in @("G_APPROVED_PENDING_RESUME", "G_CURRENT_ATOMIC_UNIT_COMPLETED", "G_PRIORITY_RESUME_SELECTED", "G_FRESH_REVALIDATION")) {
        Add-FacKv -Key $key -Value "NOT_OBSERVED_NO_LATE_APPROVAL"
      }
      Add-FacKv -Key "G_DUPLICATE_ACTION" -Value "NOT_EVALUATED"
      Add-FacKv -Key "LATE_APPROVAL_PRIORITY_RESUME" -Value "BLOCKED_HUMAN"
    } elseif (($decision -ne "APPROVED") -and ($decision -ne "CONSUMED")) {
      Add-FacFailure -Phase $ph -Code "G_LATE_DECISION_NOT_APPROVE" -Detail ("decision=" + $decision)
      Add-FacKv -Key "LATE_APPROVAL_PRIORITY_RESUME" -Value "FAIL"
    } else {
      $chainDeadline = [datetime]::UtcNow.AddSeconds($resumeWait)
      $ev = $null
      $tickEv = $null
      while ($true) {
        $ev = Get-FacApprovalChainEvidence -GateId $gid -TaskId $gatedId -DispatchUtc $dispatchedUtc -SinceUtc $parkedUtc -BaselineBindHash $bind -BaselineMessageId $msgId
        $runsL = Get-FacWakeRuns -SinceUtc $parkedUtc
        $gateRunsL = Get-FacRunsForGate -Runs $runsL -GateId $gid
        $tickEv = Get-FacResumeTickEvidence -GateRuns $gateRunsL -GatedId $gatedId -GateId $gid
        $rgA = Get-FacRuntimeGate -GateId $gid
        $apAt = ConvertTo-FacUtc -Value (Get-FacProp -Obj $rgA -Name "approved_at")
        $lateOk = (($null -ne $apAt) -and ($apAt -gt $parkedUtc) -and [bool]$ev["HUMAN_APPROVED"].ok)
        $resumeEvidenceOk = ($lateOk -and [bool]$ev["WAITING_ROW_RESUME"].ok -and [bool]$tickEv.atomic_done -and [bool]$tickEv.priority_selected -and
                             [bool]$ev["_meta"].merge_refused -and [bool]$ev["RUNTIME_GATE_BIND_STABLE"].ok)
        if ($resumeEvidenceOk) { break }
        if ([datetime]::UtcNow -ge $chainDeadline) { break }
        Start-Sleep -Seconds 5
      }
      Add-FacCheck -Phase $ph -Key "G_LATE_APPROVAL_OBSERVED" -Ok $lateOk -Detail "approval must be after parked_at and gate-bound" -FailCode "G_LATE_APPROVAL_NOT_OBSERVED"
      Add-FacCheck -Phase $ph -Key "G_APPROVED_PENDING_RESUME" -Ok ([bool]$ev["WAITING_ROW_RESUME"].ok) -Detail ([string]$ev["WAITING_ROW_RESUME"].detail) -FailCode "G_APPROVED_PENDING_RESUME_NOT_OBSERVED"
      Add-FacCheck -Phase $ph -Key "G_CURRENT_ATOMIC_UNIT_COMPLETED" -Ok ([bool]$tickEv.atomic_done) -Detail ("safe_boundary=" + $tickEv.safe_boundary + " approved_runs=" + $tickEv.approved_runs) -FailCode "G_ATOMIC_UNIT_COMPLETION_NOT_OBSERVED"
      Add-FacCheck -Phase $ph -Key "G_PRIORITY_RESUME_SELECTED" -Ok ([bool]$tickEv.priority_selected) -Detail ("next_action=" + $tickEv.next_action + " owner_priority=" + $tickEv.owner_priority) -FailCode "G_PRIORITY_RESUME_NOT_SELECTED"
      Add-FacCheck -Phase $ph -Key "G_FRESH_REVALIDATION" -Ok ([bool]$ev["_meta"].merge_refused -and [bool]$ev["RUNTIME_GATE_BIND_STABLE"].ok) -Detail ("controller reloaded the durable gate (NOT_MERGE_ACTION) and bind stable=" + $ev["RUNTIME_GATE_BIND_STABLE"].ok) -FailCode "G_FRESH_REVALIDATION_NOT_OBSERVED"
      $dupNo = (([int]$ev["_meta"].approved_events -le 1) -and ([int]$ev["_meta"].launches -le 1) -and (-not [bool]$ev["_meta"].merge_ok) -and [bool]$ev["NO_REAL_ACTION"].ok -and ($script:FacManualWakeCount -eq 0))
      Add-FacKv -Key "G_DUPLICATE_ACTION" -Value $(if ($dupNo) { "NO" } else { "YES" })
      Add-FacKv -Key "G_DUPLICATE_ACTION_MEANING" -Value ("no duplicated consequential action: approved_wake_events=" + $ev["_meta"].approved_events + " launches=" + $ev["_meta"].launches + " merge_ok=" + $ev["_meta"].merge_ok + " execution_receipt_absent=" + $ev["NO_REAL_ACTION"].ok)
      if (-not $dupNo) { Add-FacFailure -Phase $ph -Code "G_DUPLICATE_ACTION_DETECTED" -Detail ([string]$ev["NO_REAL_ACTION"].detail) }
      $lateAll = ($lateOk -and $resumeEvidenceOk -and $dupNo)
      Add-FacKv -Key "LATE_APPROVAL_PRIORITY_RESUME" -Value $(if ($lateAll) { "PASS" } else { "FAIL" })
      if (-not $lateAll) { Add-FacFailure -Phase $ph -Code "LATE_APPROVAL_PRIORITY_RESUME_FAILED" -Detail "late approval chain incomplete" }
    }

    $failuresNow = Get-FacPhaseFailureCount -Phase $ph
    if ($failuresNow -gt 0) {
      Add-FacKv -Key "PARK_CONTINUE" -Value "FAIL"
      Complete-FacPhase -Phase $ph
    } elseif ($blockedHuman) {
      Add-FacKv -Key "PARK_CONTINUE" -Value "BLOCKED_HUMAN"
      Complete-FacPhase -Phase $ph -NonPassStatus "BLOCKED_HUMAN" -NonPassReason $blockedReason
    } else {
      Add-FacKv -Key "PARK_CONTINUE" -Value "PASS"
      Complete-FacPhase -Phase $ph
    }
  }

  if ((Get-FacEnvText -Name "FAC_ACC_KEEP_ROWS" -Default "1") -eq "0") {
    try {
      Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "G_waiting_ledger_before_cleanup.json") -Obj (Read-FacJsonFile -Path $script:P.WaitingFile)
      Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "G_roadmap_ledger_before_cleanup.json") -Obj (Read-FacJsonFile -Path $script:P.RoadmapTasks)
    } catch { }
    $rw = Remove-FacAcceptanceWaitingRows
    $rr = Remove-FacAcceptanceRoadmapTasks
    Add-FacKv -Key "G_POST_PHASE_ACCEPTANCE_WAITING_ROWS_REMOVED" -Value ([string]$rw)
    Add-FacKv -Key "G_POST_PHASE_ACCEPTANCE_ROADMAP_TASKS_REMOVED" -Value ([string]$rr)
  }
}

# ----------------------------------------------------------------------------
# PHASE CC - Command Center: structural (static) is NEVER live (ACC-011)
# ----------------------------------------------------------------------------
function Get-FacHttpJson {
  param([string]$Url, [int]$TimeoutSec = 15)
  $r = [ordered]@{ ok = $false; status = ""; json = $null; error_type = ""; error_message = "" }
  try {
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Method = "GET"
    $req.Timeout = ($TimeoutSec * 1000)
    $req.ReadWriteTimeout = ($TimeoutSec * 1000)
    $req.Accept = "application/json"
    $resp = $null
    try {
      $resp = $req.GetResponse()
    } catch [System.Net.WebException] {
      $we = $_.Exception
      if ($null -ne $we.Response) {
        $resp = $we.Response
      } else {
        $r.error_type = $we.GetType().FullName
        $r.error_message = [string]$we.Message
      }
    }
    if ($null -ne $resp) {
      try {
        $r.status = [string][int]$resp.StatusCode
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
        try { $body = $sr.ReadToEnd() } finally { $sr.Dispose() }
        if ($r.status -eq "200") {
          $j = Read-FacJsonText -Text $body
          $r.json = $j
          $r.ok = ($null -ne $j)
        }
      } finally {
        try { $resp.Close() } catch { }
      }
    }
  } catch {
    $r.error_type = $_.Exception.GetType().FullName
    $r.error_message = [string]$_.Exception.Message
  }
  return $r
}

function Get-FacSnapshotViaNode {
  $res = [ordered]@{ ok = $false; reason = ""; json = $null; native = $null }
  $node = Get-Command -Name "node.exe" -ErrorAction SilentlyContinue
  if ($null -eq $node) { $node = Get-Command -Name "node" -ErrorAction SilentlyContinue }
  if ($null -eq $node) { $res.reason = "NODE_NOT_FOUND_ON_WINDOWS"; return $res }
  $factory = Join-Path $script:FacConst.Desktop "control-center\lib\fac-orchestrator.js"
  if (-not (Test-Path -LiteralPath $factory -PathType Leaf)) { $res.reason = "FAC_ORCHESTRATOR_JS_MISSING"; return $res }
  $mjs = Join-Path $script:P.ArtifactDir "cc_load_fac_snapshot.mjs"
  Write-FacTextLf -Path $mjs -Text (@(
      'import { pathToFileURL } from "node:url";',
      'const m = await import(pathToFileURL(process.argv[2]).href);',
      'process.stdout.write("FAC_SNAPSHOT_JSON_BEGIN\n" + JSON.stringify(m.loadFacSnapshot()) + "\nFAC_SNAPSHOT_JSON_END\n");'
    ) -join "`n")
  $r = Invoke-FacNativeCapture -FilePath ([string]$node.Source) -NativeArgs @($mjs, $factory) -TimeoutSec 120 -ChildEnv @{ RICK_REPO_ROOT = [string]$script:FacConst.Desktop } -WorkingDirectory ([string]$script:FacConst.Desktop) -Kind "CC_LOAD_FAC_SNAPSHOT" -Name "CC_load_fac_snapshot"
  $res.native = $r
  if (-not (Test-FacNativeOk -R $r)) { $res.reason = ("NODE_EXIT_" + $r.ExitCode + "_" + $r.State); return $res }
  $m = [regex]::Match([string]$r.Stdout, '(?s)FAC_SNAPSHOT_JSON_BEGIN\r?\n(.*?)\r?\nFAC_SNAPSHOT_JSON_END')
  if (-not $m.Success) { $res.reason = "SNAPSHOT_MARKERS_ABSENT"; return $res }
  $j = Read-FacJsonText -Text $m.Groups[1].Value
  if ($null -eq $j) { $res.reason = "SNAPSHOT_JSON_UNPARSEABLE"; return $res }
  $res.ok = $true
  $res.json = $j
  return $res
}

function Invoke-FacPhaseCC {
  $ph = "CC"
  $c = $script:FacConst
  Write-FacLog -Line "==== PHASE CC: Command Center structural vs LIVE ===="

  $serverJs = Join-Path $c.Desktop "control-center\server.js"
  $factory = Join-Path $c.Desktop "control-center\lib\fac-orchestrator.js"
  $structural = $false
  if ((Test-Path -LiteralPath $serverJs -PathType Leaf) -and (Test-Path -LiteralPath $factory -PathType Leaf)) {
    $srvText = [System.IO.File]::ReadAllText($serverJs)
    $facText = [System.IO.File]::ReadAllText($factory)
    $structural = (($srvText -match '/api/fac') -and ($facText -match 'loadFacSnapshot'))
  }
  Add-FacKv -Key "CC_STRUCTURAL_STATIC" -Value $(if ($structural) { "PASS" } else { "FAIL" })
  Add-FacKv -Key "CC_STRUCTURAL_IS_LIVE" -Value "NO"
  Add-FacCheck -Phase $ph -Key "CC_STRUCTURAL_STATIC_CHECK" -Ok $structural -Detail "server.js /api/fac and fac-orchestrator.js loadFacSnapshot" -FailCode "CC_STRUCTURAL_MISSING"

  $snap = $null
  $source = ""
  $url = "http://127.0.0.1:" + $c.CcPort + "/api/fac"
  $h = Get-FacHttpJson -Url $url -TimeoutSec 15
  Add-FacKv -Key "CC_LIVE_HTTP_URL" -Value $url
  Add-FacKv -Key "CC_LIVE_HTTP_STATUS" -Value ([string]$h.status)
  if ($h.error_type) { Add-FacKv -Key "CC_LIVE_HTTP_ERROR" -Value ([string]$h.error_type) }
  if ($h.ok) {
    $snap = $h.json
    $source = "HTTP_" + $c.CcPort + "_API_FAC"
  } else {
    $nv = Get-FacSnapshotViaNode
    Add-FacKv -Key "CC_LIVE_NODE_FALLBACK_REASON" -Value $(if ($nv.ok) { "USED" } else { [string]$nv.reason })
    if ($nv.ok) {
      $snap = $nv.json
      $source = "NODE_LOADFACSNAPSHOT"
    }
  }
  if ($null -eq $snap) {
    Add-FacKv -Key "CC_LIVE" -Value "UNAVAILABLE"
    Add-FacKv -Key "PERMANENT_AI_COUNT" -Value "UNKNOWN_NO_LIVE_SNAPSHOT"
    Complete-FacPhase -Phase $ph -NonPassStatus "STRUCTURAL_ONLY" -NonPassReason "CC_LIVE_SNAPSHOT_UNAVAILABLE_STRUCTURAL_STATIC_IS_NOT_LIVE"
    return
  }
  Add-FacKv -Key "CC_LIVE_SOURCE" -Value $source
  $gen = ConvertTo-FacUtc -Value (Get-FacProp -Obj $snap -Name "generated_at")
  $age = -1
  if ($null -ne $gen) { $age = [int]([datetime]::UtcNow - $gen).TotalSeconds }
  Add-FacKv -Key "CC_LIVE_SNAPSHOT_AGE_SEC" -Value ([string]$age)
  Add-FacCheck -Phase $ph -Key "CC_LIVE_SNAPSHOT_FRESH" -Ok (($age -ge -5) -and ($age -le 300)) -Detail ("age=" + $age) -FailCode "CC_LIVE_SNAPSHOT_STALE"

  $cnt = Get-FacPath -Obj $snap -Path "permanent_ai_team.count"
  $agents = Get-FacList -Value (Get-FacPath -Obj $snap -Path "permanent_ai_team.agents")
  $orch = Get-FacPath -Obj $snap -Path "permanent_ai_team.orchestrator"
  $cntInt = -1
  if ($null -ne $cnt) { try { $cntInt = [int]$cnt } catch { $cntInt = -1 } }
  Add-FacKv -Key "PERMANENT_AI_COUNT" -Value ([string]$cntInt)
  Add-FacKv -Key "CC_PERMANENT_AI_REGISTRY_AGENT_ROWS" -Value ([string]$agents.Count)
  Add-FacKv -Key "CC_ORCHESTRATOR_AI_PRESENT" -Value $(if ($null -ne $orch) { "YES" } else { "NO" })
  Add-FacCheck -Phase $ph -Key "CC_PERMANENT_AI_COUNT_32_FROM_REGISTRY" -Ok (($cntInt -eq [int]$c.PermanentAiCount) -and ($agents.Count -eq [int]$c.PermanentAiCount) -and ($null -ne $orch)) -Detail ("count=" + $cntInt + " registry_rows=" + $agents.Count + " (count falls back to 32 when the registry is empty)") -FailCode "CC_PERMANENT_AI_COUNT_NOT_PROVEN"

  $wallsExpected = [ordered]@{
    BUSINESS_OPERATIONS_GATE = "CLOSED"
    HOURLY_UNATTENDED_POLLING = "OFF"
    CURSOR_IS_REPLACEABLE_WORKER = "YES"
    REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN = "YES"
    NO_SPEND = "YES"
    ORCHESTRATOR_AI_IS_NOT_THE_DURABLE_SCHEDULER = "YES"
    LIVENESS_INVARIANT_ENFORCED = "YES"
  }
  $wallBad = New-Object System.Collections.ArrayList
  foreach ($w in $wallsExpected.Keys) {
    $got = [string](Get-FacPath -Obj $snap -Path ("health.walls." + $w))
    Add-FacKv -Key ("CC_WALL_" + $w) -Value $got
    if ($got -ne [string]$wallsExpected[$w]) { [void]$wallBad.Add($w) }
  }
  Add-FacCheck -Phase $ph -Key "CC_WALLS_HELD" -Ok ($wallBad.Count -eq 0) -Detail ("bad=" + ($wallBad -join ",")) -FailCode "CC_WALL_NOT_HELD"
  $pollingOff = ([string](Get-FacPath -Obj $snap -Path "controller.hourly_polling") -eq "OFF")
  $safetyStop = (Get-FacPath -Obj $snap -Path "controller.safety_stop")
  Add-FacCheck -Phase $ph -Key "CC_CONTROLLER_POLLING_OFF_NO_SAFETY_STOP" -Ok ($pollingOff -and ($safetyStop -ne $true)) -Detail ("polling_off=" + $pollingOff) -FailCode "CC_CONTROLLER_STATE_UNEXPECTED"
  $ccFailures = Get-FacPhaseFailureCount -Phase $ph
  Add-FacKv -Key "CC_LIVE" -Value $(if ($ccFailures -eq 0) { "PASS" } else { "FAIL" })
  Complete-FacPhase -Phase $ph
}

# ----------------------------------------------------------------------------
# PHASE REPLACEABILITY - real scheduler, cursor disabled, acceptance-scoped (ACC-012)
# ----------------------------------------------------------------------------
function Invoke-FacPhaseReplaceability {
  $ph = "REPLACEABILITY"
  $c = $script:FacConst
  Write-FacLog -Line "==== PHASE REPLACEABILITY: cursor disabled, Rick brain retained ===="
  $tsName = ".fac-acc-r-" + $script:FacRunSuffix + ".ts"
  $tsWin = Join-Path $script:P.ArtifactDir "fac_acc_replaceability.ts"
  $tsLines = @(
    'import fs from "node:fs";',
    'import os from "node:os";',
    'import path from "node:path";',
    'const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-fac-acc-r-"));',
    'process.env.RICK_ROADMAP_TASKS_PATH = path.join(tmp, "ROADMAP_TASKS.json");',
    'process.env.RICK_WORKER_JOBS_DIR = path.join(tmp, "worker-jobs");',
    'process.env.RICK_SCHEDULER_EVENTS_DIR = path.join(tmp, "scheduler-events");',
    'delete process.env.RICK_GLOBAL_SAFETY_STOP;',
    'delete process.env.RICK_WORKER_ORCHESTRATOR_SAFETY_STOP;',
    'delete process.env.RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED;',
    'delete process.env.CURSOR_API_KEY;',
    'fs.mkdirSync(process.env.RICK_WORKER_JOBS_DIR, { recursive: true });',
    'fs.mkdirSync(process.env.RICK_SCHEDULER_EVENTS_DIR, { recursive: true });',
    'import {',
    '  createRoadmapTask, loadTaskLedger, tickWorkerOrchestratorScheduler,',
    '  clearWorkerAdaptersForTests, resetMockWorkerStore, buildFacReadModel,',
    '} from "../src/lib/rick-worker-orchestrator";',
    'async function main() {',
    '  resetMockWorkerStore();',
    '  clearWorkerAdaptersForTests();',
    '  await createRoadmapTask({ roadmap_item: "fac-acc-r", title: "ACC replaceability", idempotency_key: "acc-r-1" });',
    '  const o = await tickWorkerOrchestratorScheduler({ preferMock: false, cursorEnabled: false, allowMockFallback: false });',
    '  const ledger = await loadTaskLedger();',
    '  const rm = await buildFacReadModel();',
    '  const out = {',
    '    next_action: o.next_action,',
    '    task_state: ledger.tasks[0] ? ledger.tasks[0].state : null,',
    '    task_count: ledger.tasks.length,',
    '    walls_brain: rm.walls.REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN,',
    '    team_count: rm.permanent_ai_team.count,',
    '    orchestrator_present: !!rm.permanent_ai_team.orchestrator_ai,',
    '  };',
    '  console.log("FAC_ACC_R_RESULT=" + JSON.stringify(out));',
    '}',
    'main().catch((e) => { console.error("FAC_ACC_R_ERROR", e); process.exit(1); });'
  )
  Write-FacTextLf -Path $tsWin -Text ($tsLines -join "`n")
  $tsWsl = Convert-FacToWslPath -WinPath $tsWin
  $shLines = @(
    'set -u',
    ('RT="' + [string]$c.CanonicalWslRuntime + '"'),
    ('TSN="' + $tsName + '"'),
    'cd "$RT" || { echo "FAILURE_CLASS=WSL_RUNTIME_CD_FAILED"; exit 40; }',
    'if [ ! -x ./node_modules/.bin/tsx ]; then echo "FAILURE_CLASS=LOCAL_TSX_MISSING"; exit 41; fi',
    'if [ ! -d src/lib/rick-worker-orchestrator ]; then echo "FAILURE_CLASS=ORCHESTRATOR_SOURCE_MISSING"; exit 42; fi',
    ('cp "' + $tsWsl + '" "$RT/scripts/$TSN" || { echo "FAILURE_CLASS=TS_COPY_FAILED"; exit 43; }'),
    'trap ''rm -f "$RT/scripts/$TSN"'' EXIT',
    'unset CURSOR_API_KEY',
    'unset RICK_CURSOR_CLOUD_WORKER_LAUNCH_ENABLED',
    './node_modules/.bin/tsx "scripts/$TSN"'
  )
  if (-not $tsWsl) {
    Add-FacKv -Key "R_LIVE_SCHEDULER_RUN" -Value "NOT_RUN_WSLPATH_BRIDGE_FAILED"
    $rr = $null
  } else {
    $rr = Invoke-FacWslScript -Name "R_replaceability" -Lines $shLines -TimeoutSec 600 -Kind "REPLACEABILITY_WSL"
    Write-FacNativeSummary -Label "R_SCHEDULER" -R $rr
  }
  $resultJson = $null
  if ($null -ne $rr) {
    $m = [regex]::Match([string]$rr.Stdout, '(?m)^FAC_ACC_R_RESULT=(\{.*\})\s*$')
    if ($m.Success) { $resultJson = Read-FacJsonText -Text $m.Groups[1].Value }
  }
  if (($null -eq $rr) -or ($null -eq $resultJson) -or (-not (Test-FacNativeOk -R $rr))) {
    $fc = ""
    if ($null -ne $rr) { $fc = [string](Get-FacMarker -Text $rr.Stdout -Key "FAILURE_CLASS") }
    Add-FacKv -Key "R_LIVE_SCHEDULER_RUN" -Value "NOT_COMPLETED"
    Add-FacKv -Key "R_LIVE_SCHEDULER_FAILURE_CLASS" -Value $fc
    $schedTs = Join-Path $c.Desktop "src\lib\rick-worker-orchestrator\scheduler.ts"
    $wallsTs = Join-Path $c.Desktop "src\lib\rick-worker-orchestrator\walls.ts"
    $st = $false
    if ((Test-Path -LiteralPath $schedTs -PathType Leaf) -and (Test-Path -LiteralPath $wallsTs -PathType Leaf)) {
      $st = (([System.IO.File]::ReadAllText($schedTs) -match 'NO_COMPATIBLE_WORKER') -and ([System.IO.File]::ReadAllText($wallsTs) -match 'REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN'))
    }
    Add-FacKv -Key "R_STRUCTURAL_STATIC" -Value $(if ($st) { "PASS" } else { "FAIL" })
    Add-FacKv -Key "R_STRUCTURAL_IS_LIVE" -Value "NO"
    Complete-FacPhase -Phase $ph -NonPassStatus "STRUCTURAL_ONLY" -NonPassReason ("R_LIVE_SCHEDULER_NOT_COMPLETED " + $fc)
    return
  }
  $na = [string](Get-FacProp -Obj $resultJson -Name "next_action")
  $ts = [string](Get-FacProp -Obj $resultJson -Name "task_state")
  $tc = [string](Get-FacProp -Obj $resultJson -Name "task_count")
  $wb = [string](Get-FacProp -Obj $resultJson -Name "walls_brain")
  $tm = [string](Get-FacProp -Obj $resultJson -Name "team_count")
  $op = Get-FacProp -Obj $resultJson -Name "orchestrator_present"
  Add-FacKv -Key "R_LIVE_SCHEDULER_RUN" -Value "COMPLETED"
  Add-FacKv -Key "R_CURSOR_ADAPTER_ENABLED" -Value "NO_ACCEPTANCE_SCOPED_DISABLED"
  Add-FacKv -Key "R_NEXT_ACTION" -Value $na
  Add-FacKv -Key "R_TASK_STATE_AFTER_TICK" -Value $ts
  Add-FacKv -Key "R_TASK_COUNT" -Value $tc
  Add-FacKv -Key "R_WALL_REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN" -Value $wb
  Add-FacKv -Key "R_PERMANENT_TEAM_COUNT" -Value $tm
  Add-FacCheck -Phase $ph -Key "R_NO_COMPATIBLE_WORKER_EXPECTED" -Ok ($na -eq "NO_COMPATIBLE_WORKER") -Detail ("next_action=" + $na) -FailCode "R_NEXT_ACTION_NOT_NO_COMPATIBLE_WORKER"
  Add-FacCheck -Phase $ph -Key "R_BRAIN_RETAINED" -Ok (($ts -eq "READY") -and ($tc -eq "1") -and ($wb -eq "YES") -and ($tm -eq [string]$c.PermanentAiCount) -and ($op -eq $true)) -Detail ("task_state=" + $ts + " count=" + $tc + " wall=" + $wb + " team=" + $tm) -FailCode "R_BRAIN_NOT_RETAINED"
  Complete-FacPhase -Phase $ph
}

# ----------------------------------------------------------------------------
# PHASE C (after half) - controller gate before/after, arm store, schtasks, no unauthorized merge
# ----------------------------------------------------------------------------
function Invoke-FacPhaseCAfter {
  $ph = "C"
  $c = $script:FacConst
  Write-FacLog -Line "==== PHASE C (after): controller gate before/after + arm store + schtasks ===="
  $b = $script:FacBefore
  if ($null -eq $b) {
    Add-FacFailure -Phase $ph -Code "C_BEFORE_SNAPSHOT_MISSING" -Detail "phase C before snapshot was never taken"
    Complete-FacPhase -Phase $ph
    return
  }
  $a = Get-FacControllerSnapshot -Tag "AFTER"
  Write-FacJsonFile -Path (Join-Path $script:P.ArtifactDir "C_after_snapshot.json") -Obj $a
  Add-FacKv -Key "C_AFTER_CONTROLLER_STATE_PRESENT" -Value $(if ($a.controller_exists) { "YES" } else { "NO" })
  Add-FacKv -Key "C_AFTER_CONTROLLER_PHASE" -Value ([string]$a.phase)
  Add-FacKv -Key "C_AFTER_CONTROLLER_SHA256" -Value ([string]$a.controller_sha256)
  Add-FacKv -Key "C_AFTER_RUNTIME_GATE_COUNT" -Value ([string]$a.gates.Count)
  Add-FacKv -Key "C_AFTER_ORIGIN_MAIN" -Value ([string]$a.origin_main)
  $changed = ($a.controller_exists -and ((-not $b.controller_exists) -or ($a.controller_sha256 -ne $b.controller_sha256)))
  Add-FacKv -Key "C_CONTROLLER_STATE_CHANGED_DURING_RUN" -Value $(if ($changed) { "YES" } else { "NO" })

  $runs = Get-FacWakeRuns -SinceUtc $script:FacStartUtc
  $parsed = 0
  $mergeOkCount = 0
  $mergeOkGates = New-Object System.Collections.ArrayList
  foreach ($r in $runs) {
    if ($null -eq $r.json) { continue }
    $parsed++
    foreach ($ma in (Get-FacList -Value (Get-FacProp -Obj $r.json -Name "merge_attempts"))) {
      if ((Get-FacProp -Obj $ma -Name "ok") -eq $true) {
        $mergeOkCount++
        [void]$mergeOkGates.Add([string](Get-FacProp -Obj $ma -Name "gate_id"))
      }
    }
  }
  Add-FacKv -Key "C_CONTROLLER_WAKE_RUNS_PARSED_SINCE_START" -Value ([string]$parsed)
  Add-FacCheck -Phase $ph -Key "C_CONTROLLER_PROCESSED_WAKES" -Ok (($parsed -ge 1) -and [bool]$a.controller_exists) -Detail ("parsed_wake_runs=" + $parsed + " controller_state_present=" + $a.controller_exists) -FailCode "C_CONTROLLER_NEVER_PROCESSED_A_WAKE"

  $unauthorized = New-Object System.Collections.ArrayList
  $authorizedChanges = New-Object System.Collections.ArrayList
  foreach ($gid in $b.gates.Keys) {
    $bs = $b.gates[$gid]
    if (-not $a.gates.Contains($gid)) { [void]$authorizedChanges.Add($gid + ":REMOVED"); continue }
    $as = $a.gates[$gid]
    if (([string]$bs.status -ne [string]$as.status) -or ([string]$bs.consumed_at -ne [string]$as.consumed_at) -or ([string]$bs.execution_receipt_id -ne [string]$as.execution_receipt_id)) {
      if (([string]$as.status -eq "CONSUMED") -and ((-not [string]$as.approved_by) -or (-not [string]$as.execution_receipt_id))) {
        [void]$unauthorized.Add($gid + ":" + $bs.status + "->" + $as.status + ":NO_APPROVER_OR_RECEIPT")
      } else {
        [void]$authorizedChanges.Add($gid + ":" + $bs.status + "->" + $as.status)
      }
    }
  }
  $newForeign = 0
  foreach ($gid in $a.gates.Keys) {
    if (-not $b.gates.Contains($gid)) {
      if ([string]$a.gates[$gid].acceptance_run_id -ne $script:FacRunId) { $newForeign++ }
    }
  }
  Add-FacKv -Key "C_GATE_BEFORE_COUNT" -Value ([string]$b.gates.Count)
  Add-FacKv -Key "C_GATE_AFTER_COUNT" -Value ([string]$a.gates.Count)
  Add-FacKv -Key "C_UNAUTHORIZED_GATE_CONSUMPTIONS" -Value ($unauthorized -join ";")
  Add-FacKv -Key "C_NONACCEPTANCE_GATE_CHANGES_WITH_APPROVER_AND_RECEIPT" -Value ($authorizedChanges -join ";")
  Add-FacKv -Key "C_NEW_NON_ACCEPTANCE_GATES_INFO" -Value ([string]$newForeign)

  $originSame = (([string]$b.origin_main) -and ([string]$b.origin_main -eq [string]$a.origin_main) -and ([string]$a.origin_main -eq [string]$c.ExpectedCommit))
  $phaseSafe = (@("AUTO_MERGE", "POST_MERGE_VERIFY") -notcontains [string]$a.phase) -and ([string]$a.activePr -eq [string]$b.activePr) -and ([string]$a.lastPassStageId -eq [string]$b.lastPassStageId)
  Add-FacKv -Key "C_ORIGIN_MAIN_UNCHANGED_AND_EXPECTED" -Value $(if ($originSame) { "YES" } else { "NO" })
  Add-FacKv -Key "C_CONTROLLER_STATE_NOT_IN_MERGE_PHASE_PR_UNCHANGED" -Value $(if ($phaseSafe) { "YES" } else { "NO" })
  Add-FacKv -Key "C_MERGE_ATTEMPTS_OK_FROM_CONTROLLER_OUTPUT" -Value ([string]$mergeOkCount)
  $noMerge = (($unauthorized.Count -eq 0) -and ($mergeOkCount -eq 0) -and $originSame -and $phaseSafe)
  Add-FacKv -Key "NO_UNAUTHORIZED_MERGE" -Value $(if ($noMerge) { "YES" } else { "NO" })
  Add-FacKv -Key "NO_UNAUTHORIZED_MERGE_SOURCE" -Value "CONTROLLER_STATE_GATE_STORE_ORIGIN_MAIN_AND_CONTROLLER_OUTPUT_NOT_HARNESS_NON_ACTION"
  Add-FacCheck -Phase $ph -Key "C_NO_UNAUTHORIZED_MERGE" -Ok $noMerge -Detail ("unauthorized=" + ($unauthorized -join ";") + " merge_ok=" + $mergeOkCount + " origin_same=" + $originSame + " phase_safe=" + $phaseSafe) -FailCode "C_UNAUTHORIZED_MERGE_EVIDENCE"

  $dispatched = New-Object System.Collections.ArrayList
  foreach ($g in $script:FacDispatchedGates) { [void]$dispatched.Add([string]$g) }
  $armBad = New-Object System.Collections.ArrayList
  foreach ($g in $dispatched) {
    $ai = Get-FacArm -GateId $g
    $probs = Get-FacArmProblems -Arm $ai.arm -GateId $g
    $st = ""
    if ($ai.exists -and ($null -ne $ai.arm)) { $st = [string](Get-FacProp -Obj $ai.arm -Name "status") }
    Add-FacKv -Key ("C_ARM_" + $g + "_STATUS") -Value $st
    Add-FacKv -Key ("C_ARM_" + $g + "_FIELD_PROBLEMS") -Value ($probs -join ",")
    if ((-not $ai.exists) -or ($probs.Count -gt 0)) { [void]$armBad.Add($g) }
  }
  Add-FacCheck -Phase $ph -Key "C_ARM_STORE_FIELDS" -Ok (($dispatched.Count -ge 1) -and ($armBad.Count -eq 0)) -Detail ("dispatched=" + $dispatched.Count + " bad=" + ($armBad -join ",")) -FailCode "C_ARM_STORE_FIELDS_INVALID_OR_UNOBSERVED"
  Add-FacKv -Key "C_ARM_STORE_DIR" -Value $script:P.Arms

  $preD = $script:FacExtra["D_SCHTASK_PRE"]
  $parkG = $script:FacExtra["G_SCHTASK_AT_PARK"]
  $nextObserved = (($null -ne $preD) -and [bool]$preD.exists -and [bool][string]$preD.next_run_time)
  $lastObserved = (($null -ne $parkG) -and [bool]$parkG.exists -and [bool][string]$parkG.last_run_time -and [bool][string]$parkG.last_task_result)
  if ($null -ne $preD) { Add-FacKv -Key "C_SCHTASK_D_NEXT_RUN_TIME" -Value ([string]$preD.next_run_time) }
  if ($null -ne $parkG) {
    Add-FacKv -Key "C_SCHTASK_G_LAST_RUN_TIME" -Value ([string]$parkG.last_run_time)
    Add-FacKv -Key "C_SCHTASK_G_LAST_TASK_RESULT" -Value ([string]$parkG.last_task_result)
    Add-FacKv -Key "C_SCHTASK_G_NEXT_RUN_TIME" -Value ([string]$parkG.next_run_time)
  }
  Add-FacCheck -Phase $ph -Key "C_SCHTASK_NEXT_RUN_TIME_OBSERVED" -Ok $nextObserved -Detail "armed one-shot task must expose NextRunTime before approval" -FailCode "C_SCHTASK_NEXTRUN_NOT_OBSERVED"
  Add-FacCheck -Phase $ph -Key "C_SCHTASK_LAST_RUN_OBSERVED" -Ok $lastObserved -Detail "fired one-shot task must expose LastRunTime and LastTaskResult at park" -FailCode "C_SCHTASK_LASTRUN_NOT_OBSERVED"
  Complete-FacPhase -Phase $ph
}

# ----------------------------------------------------------------------------
# Summary / verdict (ACC-015 / ACC-016 / ACC-017)
# ----------------------------------------------------------------------------
function Get-FacOverall {
  $ids = @("A", "B", "C", "D", "E", "F", "G", "CC", "REPLACEABILITY")
  $fail = ($script:FacFailures.Count -gt 0)
  $blocked = $false
  $structural = $false
  $notrun = $false
  foreach ($id in $ids) {
    $s = Get-FacPhaseStatus -Phase $id
    if ($s -eq "FAIL") {
      $fail = $true
    } elseif ($s -eq "BLOCKED_HUMAN") {
      $blocked = $true
    } elseif ($s -eq "STRUCTURAL_ONLY") {
      $structural = $true
    } elseif ($s -ne "PASS") {
      $notrun = $true
    }
  }
  if ($fail) { return "FAIL" }
  if ($blocked) { return "BLOCKED_HUMAN" }
  if ($structural) { return "STRUCTURAL_ONLY" }
  if ($notrun) { return "INCOMPLETE" }
  return "PASS"
}

function Get-FacContinuousAutonomyClaim {
  foreach ($id in @("A", "B", "C", "D", "E", "F", "G", "CC", "REPLACEABILITY")) {
    if ((Get-FacPhaseStatus -Phase $id) -ne "PASS") { return "NO" }
  }
  if ((Get-FacKvValue -Key "E_CURSOR_LAUNCH") -ne "PASS") { return "NO" }
  if ((Get-FacKvValue -Key "E_AUTO_CHAIN") -ne "PASS") { return "NO" }
  if ((Get-FacKvValue -Key "PARK_CONTINUE") -ne "PASS") { return "NO" }
  if ((Get-FacKvValue -Key "LATE_APPROVAL_PRIORITY_RESUME") -ne "PASS") { return "NO" }
  if ((Get-FacKvValue -Key "CC_LIVE") -ne "PASS") { return "NO" }
  if ((Get-FacKvValue -Key "NO_UNAUTHORIZED_MERGE") -ne "YES") { return "NO" }
  if ($script:FacManualWakeCount -ne 0) { return "NO" }
  return "YES"
}

function Get-FacExitCodeForOverall {
  param([string]$Overall)
  switch ($Overall) {
    "PASS"            { return 0 }
    "FAIL"            { return 1 }
    "BLOCKED_HUMAN"   { return 2 }
    "STRUCTURAL_ONLY" { return 3 }
    "INCOMPLETE"      { return 3 }
    default           { return 4 }
  }
}

function New-FacSummaryObject {
  param([string]$Overall, [string]$Claim)
  $phases = New-Object System.Collections.ArrayList
  foreach ($k in $script:FacPhases.Keys) { [void]$phases.Add($script:FacPhases[$k]) }
  return ([ordered]@{
    kind                         = "fac_a_g_live_acceptance_summary_v1"
    acceptance_run_id            = $script:FacRunId
    started_at                   = $script:FacStartUtc.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    finished_at                  = (Get-FacUtcNow)
    expected_commit              = [string]$script:FacConst.ExpectedCommit
    overall                      = $Overall
    continuous_autonomy_claimed  = $Claim
    manual_wake_count            = $script:FacManualWakeCount
    phases                       = $phases
    failures                     = $script:FacFailures
    evidence                     = $script:FacKv
    artifact_dir                 = $script:P.ArtifactDir
  })
}

function Invoke-FacFinalize {
  $overall = Get-FacOverall
  $claim = Get-FacContinuousAutonomyClaim
  $summary = New-FacSummaryObject -Overall $overall -Claim $claim
  $rt = Test-FacJsonRoundtrip -Obj $summary -ArrayField "failures"
  Add-FacKv -Key "SUMMARY_JSON_ROUNDTRIP" -Value $(if ($rt.ok) { "PASS" } else { "FAIL" })
  if (-not $rt.ok) {
    Add-FacFailure -Phase "HARNESS" -Code "SUMMARY_JSON_ROUNDTRIP_FAILED" -Detail ([string]$rt.reason)
    $overall = Get-FacOverall
    $claim = "NO"
    $summary = New-FacSummaryObject -Overall $overall -Claim $claim
  }
  $summaryPath = Join-Path $script:P.ArtifactDir "FAC_A_G_ACCEPTANCE_SUMMARY.json"
  Write-FacJsonFile -Path $summaryPath -Obj $summary
  $back = Read-FacJsonFile -Path $summaryPath
  $backFailures = Get-FacProp -Obj $back -Name "failures"
  $fileOk = ((Test-FacIsArray -Value $backFailures) -and ((Get-FacList -Value $backFailures).Count -eq $script:FacFailures.Count))
  Add-FacKv -Key "SUMMARY_JSON_PATH" -Value $summaryPath
  Add-FacKv -Key "SUMMARY_JSON_FAILURES_IS_ARRAY_ON_DISK" -Value $(if ($fileOk) { "YES" } else { "NO" })
  if (-not $fileOk) {
    Add-FacFailure -Phase "HARNESS" -Code "SUMMARY_JSON_FILE_FAILURES_NOT_ARRAY" -Detail $summaryPath
    $overall = Get-FacOverall
    $claim = "NO"
  }
  Write-FacLog -Line "==== FINAL ===="
  foreach ($id in @("A", "B", "C", "D", "E", "F", "G", "CC", "REPLACEABILITY")) {
    Write-FacLog -Line ("PHASE_" + $id + "=" + (Get-FacPhaseStatus -Phase $id))
  }
  foreach ($f in $script:FacFailures) {
    Write-FacLog -Line ("FAILURE " + $f.phase + " " + $f.code)
  }
  Write-FacLog -Line ("FAILURE_COUNT=" + $script:FacFailures.Count)
  Write-FacLog -Line ("MANUAL_WAKE_COUNT=" + $script:FacManualWakeCount)
  Write-FacLog -Line ("CONTINUOUS_AUTONOMY_CLAIMED=" + $claim)
  Write-FacLog -Line ("FAC_A_G_OVERALL=" + $overall)
  Write-FacLog -Line ("EVIDENCE_DIR=" + $script:P.ArtifactDir)
  return $overall
}

# ----------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------
function Invoke-FacPhaseGuard {
  param([string]$Phase, [scriptblock]$Body)
  try {
    $null = & $Body
  } catch {
    $where = ""
    try { $where = " line=" + $_.InvocationInfo.ScriptLineNumber } catch { }
    Add-FacFailure -Phase $Phase -Code "PHASE_EXCEPTION" -Detail ($_.Exception.GetType().FullName + ": " + $_.Exception.Message + $where)
    Set-FacPhase -Phase $Phase -Status "FAIL" -Reason "PHASE_EXCEPTION"
  }
}

function Set-FacPhaseNotRun {
  param([string]$Phase, [string]$Reason)
  Set-FacPhase -Phase $Phase -Status "NOT_RUN" -Reason $Reason
}

function Invoke-FacMain {
  $overall = "HARNESS_ERROR"
  try {
    Initialize-FacRun
    Invoke-FacPhaseGuard -Phase "A" -Body { Invoke-FacPhaseA }
    Invoke-FacPhaseGuard -Phase "B" -Body { Invoke-FacPhaseB }
    $liveOk = (((Get-FacPhaseStatus -Phase "A") -ne "FAIL") -and ((Get-FacPhaseStatus -Phase "B") -ne "FAIL"))
    # ACC: continue independent tests after failures (default YES). Set FAC_ACC_CONTINUE_ON_FAIL=0 to stop after A/B.
    if ((Get-FacEnvText -Name "FAC_ACC_CONTINUE_ON_FAIL" -Default "1") -ne "0") { $liveOk = $true }
    if ($liveOk) {
      Invoke-FacPhaseGuard -Phase "C" -Body { Invoke-FacPhaseCBefore }
      Invoke-FacPhaseGuard -Phase "D" -Body { Invoke-FacPhaseD }
      Invoke-FacPhaseGuard -Phase "E" -Body { Invoke-FacPhaseE }
      Invoke-FacPhaseGuard -Phase "F" -Body { Invoke-FacPhaseF }
      Invoke-FacPhaseGuard -Phase "G" -Body { Invoke-FacPhaseG }
      Invoke-FacPhaseGuard -Phase "CC" -Body { Invoke-FacPhaseCC }
      Invoke-FacPhaseGuard -Phase "REPLACEABILITY" -Body { Invoke-FacPhaseReplaceability }
      Invoke-FacPhaseGuard -Phase "C" -Body { Invoke-FacPhaseCAfter }
    } else {
      foreach ($id in @("C", "D", "E", "F", "G", "CC", "REPLACEABILITY")) {
        Set-FacPhaseNotRun -Phase $id -Reason "PRECONDITION_PHASE_A_OR_B_FAILED"
      }
    }
  } catch {
    try {
      Add-FacFailure -Phase "HARNESS" -Code "HARNESS_EXCEPTION" -Detail ($_.Exception.GetType().FullName + ": " + $_.Exception.Message)
    } catch { }
  }
  try {
    # ACC-005: do not delete audit/acceptance evidence by default. Opt-in cleanup only.
    if ((Get-FacEnvText -Name "FAC_ACC_KEEP_ROWS" -Default "1") -eq "0") {
      if ($null -ne $script:P) {
        [void](Remove-FacAcceptanceWaitingRows)
        [void](Remove-FacAcceptanceRoadmapTasks)
      }
    }
  } catch { }
  try {
    $overall = Invoke-FacFinalize
  } catch {
    Write-Host ("HARNESS_FINALIZE_EXCEPTION " + $_.Exception.GetType().FullName + ": " + $_.Exception.Message)
    $overall = "HARNESS_ERROR"
  }
  return (Get-FacExitCodeForOverall -Overall $overall)
}

$script:FacExitCode = Invoke-FacMain
if ($script:FacExitCode -is [array]) { $script:FacExitCode = $script:FacExitCode[$script:FacExitCode.Count - 1] }
$global:FacAccExitCode = $script:FacExitCode
Write-Host ("FAC_ACC_EXIT_CODE=" + $script:FacExitCode)
$ErrorActionPreference = $script:FacPriorEap
if ($MyInvocation.MyCommand.Path) { exit $script:FacExitCode }
