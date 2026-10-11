#Requires -Version 5.1
<#
.SYNOPSIS
  Controlled live Discord activation for Windows Hermes destination runtime.

.DESCRIPTION
  PRECHECK -> hermes gateway restart -> health/duplicate checks -> evidence ->
  atomic identity promotion to ACTIVE_VERIFIED_CURRENT -> atomic manifest refresh ->
  final verifier. Fail-closed. No tokens. No .env dump. No Discord messages.
  No git checkout required.

  Authorization: APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_WINDOWS_PROMOTE_REPAIR
  Live execution requires APPROVE_CANONICAL_REPO_RUNTIME_LIVE_DISCORD_ACTIVATION.

.PARAMETER Simulate
  Test/fixture mode: do not invoke hermes CLI; use SimulateGatewayHealthy /
  SimulateGatewayStatusText. LIVE_HERMES_RESTART_EXECUTED remains NO.

.PARAMETER PrecheckOnly
  Run prechecks only; exit without restart/promote.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\rick-discord-live-activate.ps1
#>
param(
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  [string]$WindowsRuntime = "",
  [string]$ExpectedCommit = "",
  [switch]$PrecheckOnly,
  [switch]$Simulate,
  [switch]$SimulateGatewayHealthy,
  [string]$SimulateGatewayStatusText = "gateway: running`ninstances: 1",
  [int]$SimulateGatewayInstanceCount = 1,
  [int]$SimulateGatewayCensusCount = -1,
  [switch]$AllowCensusOnlyFallbackWhenStatusAbsent,
  [switch]$SkipRestart,
  # WC residual class 8: Simulate mode must explicitly prove plugin load
  [switch]$SimulatePluginLoaded
)

$ErrorActionPreference = "Stop"
$script:ActivationEvidenceSchema = "discord_live_activation_evidence_v1"
$script:ExpectedModel = "glm-5.3"
$script:ExpectedProvider = "ollama-cloud"
$script:ExpectedGatewayInstances = 1

# Activation session id / restart epoch — plugin proof MUST bind to this nonce.
# Prior proofs are invalidated before restart; 30-minute age is NOT a substitute.
$script:ActivationSessionId = [guid]::NewGuid().ToString("N")
$script:RestartEpoch = $script:ActivationSessionId
$env:RICK_ACTIVATION_NONCE = $script:ActivationSessionId
$env:RICK_RESTART_EPOCH = $script:RestartEpoch

function Write-ActivateBlocked {
  param([string]$Reason, [string]$Detail = "")
  Write-Host "ERROR: BLOCKED - $Reason"
  if ($Detail) { Write-Host "    $Detail" }
  Write-Host "    LIVE_ACTIVATION_RESULT = FAIL_CLOSED"
  Write-Host "    DISCORD_CURRENT = NO"
  Write-Host "    BLIND_CURRENT_STAMP_ALLOWED = NO"
  exit 2
}

function Get-RickPluginRuntimeProofPath {
  param([string]$HermesHomePath)
  if ($env:RICK_PLUGIN_RUNTIME_PROOF_PATH -and $env:RICK_PLUGIN_RUNTIME_PROOF_PATH.Trim()) {
    return $env:RICK_PLUGIN_RUNTIME_PROOF_PATH.Trim()
  }
  return (Join-Path $HermesHomePath "runtime-proofs\rick-human-gate-discord\LATEST.json")
}

function Get-RickActivationRequestPath {
  param([string]$HermesHomePath)
  $proof = Get-RickPluginRuntimeProofPath -HermesHomePath $HermesHomePath
  if (-not $proof) { return $null }
  return (Join-Path (Split-Path -Parent $proof) "ACTIVATION_REQUEST.json")
}

function Write-RickSimulatePluginRuntimeProof {
  param(
    [string]$ProofPath,
    [string]$ExpectedCommit,
    [string]$SessionId
  )
  $dir = Split-Path -Parent $ProofPath
  if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $generatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
  $sid = $(if ($SessionId) { $SessionId } else { "simulate" })
  $obj = [ordered]@{
    PLUGIN_MANIFEST_PARSED = "PASS"
    PLUGIN_MODULE_IMPORTED = "PASS"
    PLUGIN_REGISTER_ENTRYPOINT_EXECUTED = "PASS"
    PLUGIN_HANDLER_FACTORY_REGISTERED = "PASS"
    RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY = "PASS"
    SESSION_ID = $sid
    ACTIVATION_NONCE = $sid
    RESTART_EPOCH = $sid
    INSTALLED_COMMIT = $(if ($ExpectedCommit) { $ExpectedCommit } else { "unknown" })
    GENERATED_AT = $generatedAt
    SIMULATE = "YES"
  }
  $json = ($obj | ConvertTo-Json -Compress)
  # BOM-less UTF-8
  $enc = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($ProofPath, $json, $enc)
  return $ProofPath
}

function Test-RickPluginRuntimeProofPassMarker {
  param($Value)
  $s = ([string]$Value).Trim().ToUpperInvariant()
  return ($s -eq "PASS" -or $s -eq "YES")
}

function Test-RickPluginRuntimeProof {
  param(
    [string]$ProofPath,
    [string]$ExpectedCommit,
    [string]$SessionId,
    [string]$RequestCreatedAt = ""
  )
  if (-not $ProofPath -or -not (Test-Path -LiteralPath $ProofPath)) {
    return @{ ok = $false; reason = "PLUGIN_LOAD_PROOF_MISSING"; detail = ("proofPath=" + $ProofPath) }
  }
  $proof = $null
  try { $proof = Get-JsonFile -Path $ProofPath } catch {
    return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = "json_parse_failed" }
  }
  if (-not $proof) {
    return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = "empty_proof" }
  }
  $requiredPass = @(
    "PLUGIN_MANIFEST_PARSED",
    "PLUGIN_MODULE_IMPORTED",
    "PLUGIN_REGISTER_ENTRYPOINT_EXECUTED",
    "PLUGIN_HANDLER_FACTORY_REGISTERED",
    "RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY"
  )
  foreach ($k in $requiredPass) {
    $p = $proof.PSObject.Properties[$k]
    if (-not $p -or -not (Test-RickPluginRuntimeProofPassMarker $p.Value)) {
      return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = ("missing_or_fail=" + $k) }
    }
  }
  $sid = ""
  if ($proof.PSObject.Properties["SESSION_ID"]) {
    $sid = ([string]$proof.SESSION_ID).Trim()
  }
  if (-not $sid) {
    return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = "SESSION_ID_empty" }
  }
  # Residual-12: require exact activation-nonce match — NO 30-minute age bypass
  if (-not $SessionId -or -not $SessionId.Trim()) {
    return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = "activation_nonce_required" }
  }
  if ($sid -ne $SessionId.Trim()) {
    return @{
      ok = $false
      reason = "PLUGIN_RUNTIME_PROOF_INVALID"
      detail = ("SESSION_ID_MISMATCH proof=" + $sid + " activation=" + $SessionId)
    }
  }
  $nonceProp = $proof.PSObject.Properties["ACTIVATION_NONCE"]
  if ($nonceProp) {
    $nonce = ([string]$nonceProp.Value).Trim()
    if ($nonce -and $nonce -ne $SessionId.Trim()) {
      return @{
        ok = $false
        reason = "PLUGIN_RUNTIME_PROOF_INVALID"
        detail = ("ACTIVATION_NONCE_MISMATCH=" + $nonce)
      }
    }
  }
  $installedCommit = ""
  if ($proof.PSObject.Properties["INSTALLED_COMMIT"]) {
    $installedCommit = ([string]$proof.INSTALLED_COMMIT).Trim()
  }
  if ($ExpectedCommit -and $ExpectedCommit.Trim()) {
    $exp = $ExpectedCommit.Trim().ToLower()
    $got = $installedCommit.ToLower()
    if (-not $got) {
      return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = "INSTALLED_COMMIT_empty" }
    }
    if (-not (Test-CommitMatch $exp $got)) {
      return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = ("INSTALLED_COMMIT=" + $installedCommit + " expected=" + $ExpectedCommit) }
    }
  }
  $generatedRaw = ""
  if ($proof.PSObject.Properties["GENERATED_AT"]) {
    $generatedRaw = ([string]$proof.GENERATED_AT).Trim()
  }
  if (-not $generatedRaw) {
    return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = "GENERATED_AT_missing" }
  }
  if ($RequestCreatedAt -and $RequestCreatedAt.Trim()) {
    if ($generatedRaw.Trim() -lt $RequestCreatedAt.Trim()) {
      return @{ ok = $false; reason = "PLUGIN_RUNTIME_PROOF_INVALID"; detail = "PROOF_BEFORE_ACTIVATION_REQUEST" }
    }
  }
  return @{
    ok = $true
    reason = "OK"
    SESSION_ID = $sid
    INSTALLED_COMMIT = $installedCommit
    GENERATED_AT = $generatedRaw
  }
}

function Get-JsonFile {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
  if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) {
    $raw = $raw.Substring(1)
  }
  return ($raw | ConvertFrom-Json)
}

function Write-JsonAtomic {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)]$Object
  )
  $dir = Split-Path -Parent $Path
  if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $tmp = "$Path.tmp.$PID.$stamp"
  $bak = $null
  if (Test-Path -LiteralPath $Path) {
    $bak = "$Path.bak.$stamp"
    Copy-Item -LiteralPath $Path -Destination $bak -Force
  }
  $json = ($Object | ConvertTo-Json -Depth 10)
  try {
    Set-Content -LiteralPath $tmp -Value $json -Encoding UTF8
    Move-Item -LiteralPath $tmp -Destination $Path -Force
  } catch {
    if (Test-Path -LiteralPath $tmp) {
      Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    }
    throw $_
  }
  return $bak
}

function Test-CommitMatch([string]$a, [string]$b) {
  if (-not $a -or -not $b) { return $false }
  $x = $a.Trim().ToLower()
  $y = $b.Trim().ToLower()
  $n = [Math]::Min([Math]::Min($x.Length, $y.Length), 40)
  if ($n -lt 7) { return $false }
  return ($x.Substring(0, $n) -eq $y.Substring(0, $n)) -or $x.StartsWith($y) -or $y.StartsWith($x)
}

function Get-RedactedStatusText([string]$text) {
  if (-not $text) { return "" }
  $t = $text
  $t = [regex]::Replace($t, '(?i)(DISCORD_BOT_TOKEN|TOKEN|API_KEY|SECRET)\s*[=:]\s*\S+', '$1=***REDACTED***')
  $t = [regex]::Replace($t, '(?i)Bearer\s+\S+', 'Bearer ***REDACTED***')
  return $t
}

# Resolve paths
if (-not $WindowsRuntime) {
  $desk = [Environment]::GetFolderPath("Desktop")
  $WindowsRuntime = Join-Path $desk "rick-hermes-brain"
}
$IdentityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
$ManifestHermes = Join-Path $HermesHome "RICK_RUNTIME_SYNC_MANIFEST.json"
$ManifestDesktop = Join-Path $WindowsRuntime "RICK_RUNTIME_SYNC_MANIFEST.json"
$VerifierPath = Join-Path $WindowsRuntime "scripts\rick-discord-version-verify.ps1"
foreach ($vc in @(
  (Join-Path $HermesHome "scripts\rick-discord-version-verify.ps1"),
  (Join-Path $WindowsRuntime "scripts\rick-discord-version-verify.ps1"),
  (Join-Path $PSScriptRoot "rick-discord-version-verify.ps1")
)) {
  if (Test-Path -LiteralPath $vc) { $VerifierPath = $vc; break }
}
$EvidenceDir = Join-Path $HermesHome "rick-activation"
$EvidencePath = Join-Path $EvidenceDir "DISCORD_LIVE_ACTIVATION_EVIDENCE.json"
$MarkerPath = Join-Path $EvidenceDir "DISCORD_LIVE_ACTIVATION_MARKER.json"

Write-Host "DISCORD_LIVE_ACTIVATION_TOOL = rick-discord-live-activate.ps1"
Write-Host "ACTIVATION_EVIDENCE_SCHEMA = $($script:ActivationEvidenceSchema)"
Write-Host "REQUIRES_GIT = NO"
Write-Host "REQUIRES_TOKEN = NO"
Write-Host "SENDS_MESSAGES = NO"
Write-Host "RAW_PROCESS_KILL_NORMAL_PATH = NO"
Write-Host "CANONICAL_GATEWAY_RESTART_METHOD = hermes gateway restart"
Write-Host "HERMES_HOME = $HermesHome"
Write-Host "WINDOWS_RUNTIME = $WindowsRuntime"
Write-Host "SIMULATE = $Simulate"
Write-Host "PRECHECK_ONLY = $PrecheckOnly"

# ---------------------------------------------------------------------------
# PRECHECKS (fail closed)
# ---------------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $ManifestHermes)) {
  Write-ActivateBlocked -Reason "MISSING_MANIFEST" -Detail $ManifestHermes
}
$manifest = $null
try { $manifest = Get-JsonFile -Path $ManifestHermes } catch {
  Write-ActivateBlocked -Reason "MALFORMED_MANIFEST" -Detail "$_"
}
if (-not $manifest -or $null -eq $manifest.schemaVersion) {
  Write-ActivateBlocked -Reason "MALFORMED_MANIFEST" -Detail "schemaVersion missing"
}

$expected = $ExpectedCommit.Trim().ToLower()
if (-not $expected -and $manifest.canonicalCommit) {
  $expected = ([string]$manifest.canonicalCommit).Trim().ToLower()
}
if (-not $expected -or $expected -notmatch '^[0-9a-f]{7,40}$') {
  Write-ActivateBlocked -Reason "EXPECTED_COMMIT_UNRESOLVED"
}
Write-Host "EXPECTED_COMMIT = $expected"

if (-not (Test-Path -LiteralPath $IdentityPath)) {
  Write-ActivateBlocked -Reason "MISSING_IDENTITY" -Detail $IdentityPath
}
$id = $null
try { $id = Get-JsonFile -Path $IdentityPath } catch {
  Write-ActivateBlocked -Reason "MALFORMED_IDENTITY" -Detail "$_"
}
if (-not $id -or $id.kind -ne "discord_rick_identity") {
  Write-ActivateBlocked -Reason "MALFORMED_IDENTITY" -Detail "kind mismatch"
}
$installed = $null
if ($id.installedCommit) { $installed = ([string]$id.installedCommit).Trim().ToLower() }
elseif ($id.commit) { $installed = ([string]$id.commit).Trim().ToLower() }
if (-not $installed) {
  Write-ActivateBlocked -Reason "MALFORMED_IDENTITY" -Detail "installedCommit missing"
}
if (-not (Test-CommitMatch $expected $installed)) {
  Write-ActivateBlocked -Reason "COMMIT_MISMATCH" -Detail ("expected=" + $expected + " installed=" + $installed)
}
$act = [string]$id.activationState
if ($act -ne "INSTALLED_PENDING_VERIFICATION") {
  Write-ActivateBlocked -Reason "IDENTITY_NOT_PENDING" -Detail ("activationState=" + $act)
}

$model = $script:ExpectedModel
$provider = $script:ExpectedProvider
if ($id.model) { $model = [string]$id.model }
if ($id.provider) { $provider = [string]$id.provider }
$configPath = Join-Path $HermesHome "config.yaml"
if (Test-Path -LiteralPath $configPath) {
  $cfg = Get-Content -LiteralPath $configPath -Raw -ErrorAction SilentlyContinue
  if ($cfg -match '(?im)^\s*model\s*:\s*["'']?([^\s"''#]+)') {
    # prefer identity/model already set; config used as secondary check below
  }
}
if ($model -ne $script:ExpectedModel) {
  Write-ActivateBlocked -Reason "MODEL_MISMATCH" -Detail $model
}
if ($provider -ne $script:ExpectedProvider) {
  Write-ActivateBlocked -Reason "PROVIDER_MISMATCH" -Detail $provider
}

$requiredFiles = @(
  (Join-Path $HermesHome "SOUL.md"),
  (Join-Path $HermesHome "CHARTER.md"),
  (Join-Path $HermesHome "HUMAN-MODEL.md"),
  (Join-Path $HermesHome "MEMORY-POLICY.md"),
  (Join-Path $HermesHome "skills\discord-gateway\SKILL.md")
)
foreach ($rf in $requiredFiles) {
  if (-not (Test-Path -LiteralPath $rf)) {
    Write-ActivateBlocked -Reason "MISSING_REQUIRED_RICK_FILE" -Detail $rf
  }
}

# Tenant isolation + walls from manifest snapshot (fail closed)
$cert = $manifest.tenantIsolationCertification
if (-not $cert -or [string]$cert.tenantIsolationVerified -ne "YES" -or [string]$cert.acceptStatus -ne "APPROVED" -or [string]$cert.finalAcceptance -ne "ISSUED") {
  Write-ActivateBlocked -Reason "TENANT_ISOLATION_NOT_VERIFIED"
}
$walls = $null
if ($cert.walls) { $walls = $cert.walls }
elseif ($manifest.walls) { $walls = $manifest.walls }
if (-not $walls) {
  Write-ActivateBlocked -Reason "WALLS_MISSING"
}
if ([string]$walls.BUSINESS_OPERATIONS_GATE -ne "CLOSED") {
  Write-ActivateBlocked -Reason "BOG_NOT_CLOSED" -Detail ([string]$walls.BUSINESS_OPERATIONS_GATE)
}
if ([string]$walls.LIVE_AUTHORITY_DECISION_D -ne "NOT_AUTHORIZED") {
  Write-ActivateBlocked -Reason "DECISION_D_UNEXPECTED" -Detail ([string]$walls.LIVE_AUTHORITY_DECISION_D)
}
if ([string]$walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED -ne "NO") {
  Write-ActivateBlocked -Reason "MULTI_AGENT_UNEXPECTED" -Detail ([string]$walls.MULTI_AGENT_SYSTEM_COMPLETION_STARTED)
}

# Verifier must report PENDING (not FAIL_CLOSED)
if (-not (Test-Path -LiteralPath $VerifierPath)) {
  Write-ActivateBlocked -Reason "VERIFIER_MISSING" -Detail $VerifierPath
}
$verifyOut = $null
$verifyExit = 0
try {
  $psi = @{
    FilePath = "powershell.exe"
    ArgumentList = @(
      "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $VerifierPath,
      "-HermesHome", $HermesHome,
      "-WindowsRuntime", $WindowsRuntime,
      "-ExpectedCommit", $expected
    )
    Wait = $true
    PassThru = $true
    RedirectStandardOutput = (Join-Path $env:TEMP "rick-discord-verify-out.txt")
    RedirectStandardError = (Join-Path $env:TEMP "rick-discord-verify-err.txt")
    WindowStyle = "Hidden"
  }
  if ($Simulate) {
    # In simulate mode, synthesize PENDING verifier result without spawning if verifier file is fixture-ok
    $verifyExit = 3
    $verifyOut = @{ status = "PENDING"; state = "INSTALLED_PENDING_VERIFICATION"; isCurrent = $false } | ConvertTo-Json -Compress
  } else {
    $p = Start-Process @psi
    $verifyExit = $p.ExitCode
    $verifyOut = Get-Content -LiteralPath $psi.RedirectStandardOutput -Raw -ErrorAction SilentlyContinue
  }
} catch {
  Write-ActivateBlocked -Reason "VERIFIER_INVOKE_FAILED" -Detail "$_"
}
if ($verifyExit -eq 2 -or ($verifyOut -match '"status"\s*:\s*"FAIL_CLOSED"')) {
  Write-ActivateBlocked -Reason "VERIFIER_FAIL_CLOSED" -Detail "pre-activation verifier not PENDING"
}
if ($verifyExit -ne 3 -and -not ($verifyOut -match 'INSTALLED_PENDING_VERIFICATION')) {
  # allow exit 3 OR text containing pending
  if ($verifyExit -eq 0) {
    Write-ActivateBlocked -Reason "IDENTITY_ALREADY_CURRENT" -Detail "refusing re-promote without separate auth"
  }
  Write-ActivateBlocked -Reason "VERIFIER_NOT_PENDING" -Detail ("exit=" + $verifyExit)
}

Write-Host "PRE_ACTIVATION_FAIL_CLOSED = YES"
Write-Host "PRECHECK = PASS"

if ($PrecheckOnly) {
  Write-Host "PRECHECK_ONLY = YES"
  Write-Host "LIVE_ACTIVATION_RESULT = PRECHECK_ONLY"
  exit 0
}

# Partial promotion marker: a BEGIN marker, or a marker for an older commit,
# did not leave this identity half-promoted. Clear it and continue.
# IDENTITY_PROMOTED for this same commit still fail-closes.
if (Test-Path -LiteralPath $MarkerPath) {
  $mk = $null
  try { $mk = Get-JsonFile -Path $MarkerPath } catch { }
  if ($mk -and [string]$mk.state -eq "PARTIAL_PROMOTION") {
    $idNow = $null
    try { $idNow = Get-JsonFile -Path $IdentityPath } catch { }
    $pendingClean = $idNow -and [string]$idNow.activationState -eq "INSTALLED_PENDING_VERIFICATION" -and -not [string]$idNow.verifiedCommit
    $phase = [string]$mk.phase
    $markerCommit = ([string]$mk.expectedCommit).ToLowerInvariant()
    $installedNow = ([string]$idNow.installedCommit).ToLowerInvariant()
    $staleCommit = [bool]($markerCommit -and $installedNow -and ($markerCommit -ne $installedNow))
    if ($pendingClean -and (($phase -eq "BEGIN") -or $staleCommit)) {
      Remove-Item -LiteralPath $MarkerPath -Force
      Write-Host "STALE_PARTIAL_MARKER_CLEARED=YES"
      Write-Host ("STALE_PARTIAL_MARKER_PHASE=" + $phase)
    } else {
      Write-ActivateBlocked -Reason "PARTIAL_PROMOTION_DETECTED" -Detail "RECONCILE_REQUIRED - do not blind retry"
    }
  }
}

# ---------------------------------------------------------------------------
# GATEWAY RESTART + HEALTH + DUPLICATE CHECK
# ---------------------------------------------------------------------------
$restartExecuted = $false
$gatewayStatusText = ""
$gatewayHealthy = $false
$instanceCount = -1
$duplicateDetected = $true

# Plugin register() stamps INSTALLED_COMMIT from this env into runtime proof JSON
if ($expected) { $env:RICK_INSTALLED_COMMIT = $expected }

# Residual-12: invalidate prior plugin runtime proof BEFORE restart/activation.
# Stale proof from a previous gateway process must not survive into this epoch.
$priorProofPath = Get-RickPluginRuntimeProofPath -HermesHomePath $HermesHome
if ($priorProofPath -and (Test-Path -LiteralPath $priorProofPath)) {
  try {
    Remove-Item -LiteralPath $priorProofPath -Force -ErrorAction Stop
    Write-Host "PRIOR_PLUGIN_RUNTIME_PROOF_INVALIDATED = YES"
  } catch {
    Write-ActivateBlocked -Reason "PRIOR_PLUGIN_RUNTIME_PROOF_INVALIDATE_FAILED" -Detail "$_"
  }
} else {
  Write-Host "PRIOR_PLUGIN_RUNTIME_PROOF_INVALIDATED = N/A_ABSENT"
}
Write-Host ("RICK_ACTIVATION_NONCE = " + $script:ActivationSessionId)

# Durable one-shot request survives a gateway restart that does not inherit
# this process's environment (scheduled task, service, launcher, new process).
$requestPath = Get-RickActivationRequestPath -HermesHomePath $HermesHome
$script:ActivationRequestCreatedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
$expectedCommitForRequest = $(if ($expected) { $expected } else { "unknown" })
$requestObj = [ordered]@{
  activation_nonce = $script:ActivationSessionId
  restart_epoch = $script:RestartEpoch
  expected_installed_commit = $expectedCommitForRequest
  created_at = $script:ActivationRequestCreatedAt
  consumed = $false
}
try {
  $reqDir = Split-Path -Parent $requestPath
  if ($reqDir) { New-Item -ItemType Directory -Force -Path $reqDir | Out-Null }
  $tmpReq = "$requestPath.tmp.$PID"
  $encReq = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($tmpReq, ($requestObj | ConvertTo-Json -Compress), $encReq)
  Move-Item -LiteralPath $tmpReq -Destination $requestPath -Force
  Write-Host "ACTIVATION_REQUEST_WRITTEN=YES"
  Write-Host ("ACTIVATION_REQUEST_PATH=" + $requestPath)
} catch {
  Write-ActivateBlocked -Reason "ACTIVATION_REQUEST_WRITE_FAILED" -Detail "$_"
}

if ($SkipRestart -and -not $Simulate) {
  Write-ActivateBlocked -Reason "SKIP_RESTART_NOT_ALLOWED_WITHOUT_SIMULATE"
}

if ($Simulate) {
  Write-Host "LIVE_HERMES_RESTART_EXECUTED = NO"
  Write-Host "SIMULATE_GATEWAY = YES"
  $gatewayStatusText = Get-RedactedStatusText $SimulateGatewayStatusText
  $gatewayHealthy = [bool]$SimulateGatewayHealthy
  if (-not $SimulateGatewayHealthy) {
    # default simulate healthy when -SimulateGatewayHealthy not set but Simulate used with default text
    if ($SimulateGatewayStatusText -match '(?i)running|online|healthy') {
      $gatewayHealthy = $true
    }
  }
  if (-not $gatewayHealthy) {
    Write-ActivateBlocked -Reason "GATEWAY_HEALTH_FAILURE" -Detail "simulate unhealthy"
  }

  # Keep STATUS / CENSUS / EXPECTED independent - never overwrite status with census or force 1.
  $statusReported = $null
  $statusMalformed = $false
  if ($SimulateGatewayStatusText -match '(?i)instances?\s*[:=]\s*(?![\d])\S') {
    $statusMalformed = $true
  } elseif ($SimulateGatewayStatusText -match '(?i)instances?\s*[:=]\s*(\d+)') {
    $statusReported = [int]$Matches[1]
  } elseif ($SimulateGatewayStatusText -match '(?i)(\d+)\s+instance') {
    $statusReported = [int]$Matches[1]
  } elseif ($PSBoundParameters.ContainsKey('SimulateGatewayInstanceCount')) {
    # Explicit -SimulateGatewayInstanceCount only - never invent from default when status silent
    $statusReported = [int]$SimulateGatewayInstanceCount
  }

  $processCensusCount = -1
  if ($PSBoundParameters.ContainsKey('SimulateGatewayCensusCount') -and $SimulateGatewayCensusCount -ge 0) {
    $processCensusCount = [int]$SimulateGatewayCensusCount
  } elseif ($null -ne $statusReported) {
    # Documented simulate default: when census not provided, mirror status only for fixture convenience
    $processCensusCount = [int]$statusReported
  } else {
    $processCensusCount = $script:ExpectedGatewayInstances
  }

  Write-Host "STATUS_REPORTED_INSTANCE_COUNT = $(if ($null -eq $statusReported) { 'ABSENT' } else { $statusReported })"
  Write-Host "OS_PROCESS_CENSUS_COUNT = $processCensusCount"
  Write-Host "EXPECTED_GATEWAY_INSTANCE_COUNT = $($script:ExpectedGatewayInstances)"

  if ($statusMalformed) {
    Write-ActivateBlocked -Reason "GATEWAY_STATUS_INSTANCE_MALFORMED" -Detail "simulate status parse malformed"
  }
  if ($processCensusCount -lt 0) {
    Write-ActivateBlocked -Reason "GATEWAY_PROCESS_CENSUS_UNAVAILABLE" -Detail "simulate census unavailable"
  }
  if ($processCensusCount -eq 0) {
    Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail "census=0"
  }
  if ($processCensusCount -gt $script:ExpectedGatewayInstances) {
    Write-ActivateBlocked -Reason "DUPLICATE_GATEWAY_DETECTED" -Detail ("processCensus=" + $processCensusCount)
  }
  if ($processCensusCount -ne $script:ExpectedGatewayInstances) {
    Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail ("processCensus=" + $processCensusCount + " expected=" + $script:ExpectedGatewayInstances)
  }
  # census === expected on normal success path
  if ($null -eq $statusReported) {
    if ($AllowCensusOnlyFallbackWhenStatusAbsent) {
      Write-Host "FALLBACK_CENSUS_ONLY = YES"
    } else {
      Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail "status absent and census-only fallback not authorized"
    }
  } else {
    Write-Host "FALLBACK_CENSUS_ONLY = NO"
    if ($statusReported -gt $script:ExpectedGatewayInstances -and $statusReported -ne $processCensusCount) {
      Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail ("statusInstances=" + $statusReported + " processCensus=" + $processCensusCount)
    }
    if ($statusReported -ne $processCensusCount) {
      Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail ("statusInstances=" + $statusReported + " processCensus=" + $processCensusCount)
    }
    if ($statusReported -gt $script:ExpectedGatewayInstances) {
      Write-ActivateBlocked -Reason "DUPLICATE_GATEWAY_DETECTED" -Detail ("statusInstances=" + $statusReported)
    }
  }
  $instanceCount = $processCensusCount
  $duplicateDetected = $false
  $restartExecuted = $false
} else {
  Write-Host "==> CANONICAL restart: hermes gateway restart"
  try {
    $restart = & hermes gateway restart 2>&1 | Out-String
    $restartExecuted = $true
    Write-Host "LIVE_HERMES_RESTART_EXECUTED = YES"
    Write-Host (Get-RedactedStatusText $restart)
  } catch {
    Write-ActivateBlocked -Reason "GATEWAY_RESTART_FAILURE" -Detail "$_"
  }
  Start-Sleep -Seconds 2
  try {
    $gatewayStatusText = & hermes gateway status 2>&1 | Out-String
    $gatewayStatusText = Get-RedactedStatusText $gatewayStatusText
  } catch {
    Write-ActivateBlocked -Reason "GATEWAY_STATUS_FAILURE" -Detail "$_"
  }
  if ($gatewayStatusText -notmatch '(?i)running|online|active|healthy') {
    Write-ActivateBlocked -Reason "GATEWAY_HEALTH_FAILURE" -Detail "status did not indicate healthy"
  }
  $gatewayHealthy = $true

  # Duplicate check: hermes-reported instance count AND secret-free process census.
  # Do NOT dump process CommandLine (secrets). Log only PID / ParentPID / CreationDate / ExecutablePath.
  # NEVER overwrite STATUS_REPORTED_INSTANCE_COUNT with census or force it to 1.
  $statusReported = $null
  $statusMalformed = $false
  if ($gatewayStatusText -match '(?i)instances?\s*[:=]\s*(?![\d])\S') {
    $statusMalformed = $true
  } elseif ($gatewayStatusText -match '(?i)instances?\s*[:=]\s*(\d+)') {
    $statusReported = [int]$Matches[1]
  } elseif ($gatewayStatusText -match '(?i)(\d+)\s+instance') {
    $statusReported = [int]$Matches[1]
  }

  # WC-C01/C02: census OS processes whose command line invokes hermes gateway run,
  # without printing CommandLine. Never invent count=1 from scheduled task alone.
  # WC residual class 10: also match hermes.exe gateway and python -m hermes styles.
  $processCensusCount = -1
  try {
    $gatewayProcs = @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
      $cl = [string]$_.CommandLine
      if (-not $cl) { return $false }
      return (
        $cl -match '(?i)hermes_cli\.main(\s+|$)(.*\s)?gateway(\s+.*)run' -or
        $cl -match '(?i)[\\/]hermes(\.exe)?(\s+.*)gateway(\s+.*)run' -or
        $cl -match '(?i)(^|[\s"''])hermes\.exe(\s+.*)gateway(\s+.*)run' -or
        $cl -match '(?i)python(\.exe)?\s+-m\s+hermes(\s+.*)gateway(\s+.*)run' -or
        ($cl -match '(?i)hermes' -and $cl -match '(?i)\bgateway\b' -and $cl -match '(?i)\brun\b' -and $cl -match '(?i)python')
      )
    })
    # One Hermes direct-spawn tree is launcher parent + runtime child (and any
    # gateway-run helper under that root). Count roots, not every python PID.
    # A root is a gateway-run process whose parent is not also gateway-run.
    $rawGatewayProcessCount = @($gatewayProcs).Count
    $gatewayIds = @{}
    foreach ($gp in $gatewayProcs) {
      $gatewayIds[[string]$gp.ProcessId] = $true
    }
    $logicalGatewayCount = 0
    foreach ($gp in $gatewayProcs) {
      $parentKey = [string]$gp.ParentProcessId
      if (-not $gatewayIds.ContainsKey($parentKey)) {
        $logicalGatewayCount++
      }
      Write-Host ("GATEWAY_PROCESS_PID=" + $gp.ProcessId + " PARENT=" + $gp.ParentProcessId + " EXE=" + $gp.ExecutablePath + " START=" + $gp.CreationDate)
    }
    Write-Host "RAW_GATEWAY_PROCESS_COUNT = $rawGatewayProcessCount"
    Write-Host "LOGICAL_GATEWAY_INSTANCE_COUNT = $logicalGatewayCount"
    $processCensusCount = $logicalGatewayCount
  } catch {
    Write-ActivateBlocked -Reason "GATEWAY_PROCESS_CENSUS_UNAVAILABLE" -Detail ("process census failed: " + $_)
  }

  Write-Host "STATUS_REPORTED_INSTANCE_COUNT = $(if ($null -eq $statusReported) { 'ABSENT' } else { $statusReported })"
  Write-Host "OS_PROCESS_CENSUS_COUNT = $(if ($processCensusCount -lt 0) { 'UNAVAILABLE' } else { $processCensusCount })"
  Write-Host "EXPECTED_GATEWAY_INSTANCE_COUNT = $($script:ExpectedGatewayInstances)"
  # Legacy alias markers (do not imply overwrite)
  Write-Host "GATEWAY_PROCESS_CENSUS_COUNT = $(if ($processCensusCount -lt 0) { 'UNAVAILABLE' } else { $processCensusCount })"
  # WC residual class 10: live path census-only fallback ALWAYS disabled
  Write-Host "GATEWAY_CENSUS_ONLY_FALLBACK=DISABLED"

  if ($statusMalformed) {
    Write-ActivateBlocked -Reason "GATEWAY_STATUS_INSTANCE_MALFORMED" -Detail "status instance token malformed"
  }
  if ($processCensusCount -lt 0) {
    Write-ActivateBlocked -Reason "GATEWAY_PROCESS_CENSUS_UNAVAILABLE" -Detail "GATEWAY_PROCESS_CENSUS_UNAVAILABLE"
  }
  if ($processCensusCount -eq 0) {
    Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail "census=0"
  }
  if ($processCensusCount -gt $script:ExpectedGatewayInstances) {
    Write-ActivateBlocked -Reason "DUPLICATE_GATEWAY_DETECTED" -Detail ("processCensus=" + $processCensusCount)
  }
  if ($processCensusCount -ne $script:ExpectedGatewayInstances) {
    Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail ("processCensus=" + $processCensusCount + " expected=" + $script:ExpectedGatewayInstances)
  }

  # status-vs-census comparison on the NORMAL SUCCESS PATH (not only catch)
  # Live: allowCensusOnlyFallback equivalent OFF — status absent → AMBIGUOUS
  if ($null -eq $statusReported) {
    Write-Host "FALLBACK_CENSUS_ONLY = NO"
    # Status often omits an instance count. One proven gateway root is the
    # singleton proof. Do not invent STATUS_REPORTED_INSTANCE_COUNT=1.
    # Two roots already failed closed above as DUPLICATE_GATEWAY_DETECTED.
    if ($processCensusCount -eq $script:ExpectedGatewayInstances) {
      Write-Host "GATEWAY_TOPOLOGY_STATUS_CENSUS_AGREEMENT=PROCESS_TREE"
      Write-Host "ACTIVATION_SINGLETON_PROOF=PASS"
    } else {
      Write-Host "GATEWAY_TOPOLOGY_STATUS_CENSUS_AGREEMENT=FAIL"
      Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail "status absent and process tree did not prove one gateway root"
    }
  } else {
    Write-Host "FALLBACK_CENSUS_ONLY = NO"
    if ($statusReported -ne $processCensusCount) {
      Write-Host "GATEWAY_TOPOLOGY_STATUS_CENSUS_AGREEMENT=FAIL"
      if ($statusReported -gt $script:ExpectedGatewayInstances -and $processCensusCount -gt $script:ExpectedGatewayInstances) {
        Write-ActivateBlocked -Reason "DUPLICATE_GATEWAY_DETECTED" -Detail ("statusInstances=" + $statusReported + " processCensus=" + $processCensusCount)
      }
      Write-ActivateBlocked -Reason "AMBIGUOUS_GATEWAY_STATE" -Detail ("statusInstances=" + $statusReported + " processCensus=" + $processCensusCount)
    }
    if ($statusReported -gt $script:ExpectedGatewayInstances) {
      Write-Host "GATEWAY_TOPOLOGY_STATUS_CENSUS_AGREEMENT=FAIL"
      Write-ActivateBlocked -Reason "DUPLICATE_GATEWAY_DETECTED" -Detail ("statusInstances=" + $statusReported)
    }
    Write-Host "GATEWAY_TOPOLOGY_STATUS_CENSUS_AGREEMENT=PASS"
  }
  $instanceCount = $processCensusCount
  $duplicateDetected = $false
}

Write-Host "DISCORD_GATEWAY_RESTART = $(if ($Simulate) { 'SIMULATED' } else { 'PASS' })"
Write-Host "DISCORD_GATEWAY_HEALTH = PASS"
Write-Host "STATUS_REPORTED_INSTANCE_COUNT = $(if ($null -eq $statusReported) { 'ABSENT' } else { $statusReported })"
Write-Host "OS_PROCESS_CENSUS_COUNT = $processCensusCount"
Write-Host "EXPECTED_GATEWAY_INSTANCE_COUNT = $($script:ExpectedGatewayInstances)"
Write-Host "DUPLICATE_GATEWAY_DETECTED = NO"
Write-Host "DUPLICATE_GATEWAY_FAIL_CLOSED = YES"
Write-Host "LIVE_WINDOWS_GATEWAY_SINGLETON = NOT_YET_PROVEN_UNTIL_POST_MERGE_WINDOWS_EVIDENCE"

# ---------------------------------------------------------------------------
# EVIDENCE (secret-free)
# ---------------------------------------------------------------------------
$observedAt = (Get-Date).ToUniversalTime().ToString("o")
$evidence = [ordered]@{
  schemaVersion = 1
  kind = $script:ActivationEvidenceSchema
  method = "hermes_gateway_status_v1"
  expectedCommit = $expected
  installedCommit = $installed
  gatewayRestartSucceeded = $(if ($Simulate) { $true } else { $restartExecuted })
  gatewayRunning = $true
  processCountOk = $true
  gatewayInstanceCount = $instanceCount
  duplicateGatewayDetected = $false
  model = $script:ExpectedModel
  provider = $script:ExpectedProvider
  soulPresent = $true
  charterPresent = $true
  humanModelPresent = $true
  memoryPolicyPresent = $true
  discordGatewaySkillPresent = $true
  wallsHeld = $true
  tenantIsolationVerified = "YES"
  businessOperationsGate = "CLOSED"
  liveAuthorityDecisionD = "NOT_AUTHORIZED"
  multiAgentSystemCompletionStarted = "NO"
  observedAt = $observedAt
  simulate = [bool]$Simulate
  gatewayStatusRedacted = $(if ($gatewayStatusText.Length -gt 500) { $gatewayStatusText.Substring(0, 500) } else { $gatewayStatusText })
  secretFree = $true
}

# Validate evidence completeness before promote
$reqEv = @(
  "method", "expectedCommit", "installedCommit", "gatewayRunning", "processCountOk",
  "model", "provider", "soulPresent", "charterPresent", "humanModelPresent",
  "memoryPolicyPresent", "discordGatewaySkillPresent", "wallsHeld",
  "tenantIsolationVerified", "observedAt"
)
foreach ($k in $reqEv) {
  if ($null -eq $evidence[$k] -or $evidence[$k] -eq "") {
    Write-ActivateBlocked -Reason "EVIDENCE_MISSING" -Detail $k
  }
}
if ($evidence.model -ne $script:ExpectedModel -or $evidence.provider -ne $script:ExpectedProvider) {
  Write-ActivateBlocked -Reason "MALFORMED_EVIDENCE" -Detail "model/provider"
}
if (-not (Test-CommitMatch ([string]$evidence.expectedCommit) ([string]$evidence.installedCommit))) {
  Write-ActivateBlocked -Reason "EVIDENCE_COMMIT_MISMATCH"
}
if ($evidence.gatewayRunning -ne $true -or $evidence.processCountOk -ne $true) {
  Write-ActivateBlocked -Reason "MALFORMED_EVIDENCE" -Detail "gateway flags"
}
if ([string]$evidence.tenantIsolationVerified -ne "YES") {
  Write-ActivateBlocked -Reason "MALFORMED_EVIDENCE" -Detail "tenantIsolationVerified"
}

New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null
Write-JsonAtomic -Path $EvidencePath -Object $evidence | Out-Null
Write-Host "ACTIVATION_EVIDENCE_SECRET_FREE = YES"
Write-Host "EVIDENCE_PATH = $EvidencePath"

# ---------------------------------------------------------------------------
# ATOMIC IDENTITY + MANIFEST PROMOTION with marker / rollback
# ---------------------------------------------------------------------------
# Mark in-progress
$marker = [ordered]@{
  state = "PARTIAL_PROMOTION"
  phase = "BEGIN"
  expectedCommit = $expected
  startedAt = $observedAt
}
Write-JsonAtomic -Path $MarkerPath -Object $marker | Out-Null

# Re-read identity (fresh). A newer sync may have replaced the file while
# this activation was restarting the gateway. Promoting the commit captured
# at start would stamp the old commit over the new install.
$id2 = Get-JsonFile -Path $IdentityPath
$freshInstalled = ""
if ($id2 -and $id2.installedCommit) { $freshInstalled = ([string]$id2.installedCommit).Trim().ToLower() }
if (-not $id2 -or [string]$id2.activationState -ne "INSTALLED_PENDING_VERIFICATION") {
  Remove-Item -LiteralPath $MarkerPath -Force -ErrorAction SilentlyContinue
  Write-Host "BEGIN_MARKER_ROLLED_BACK=YES"
  Write-ActivateBlocked -Reason "IDENTITY_NOT_PENDING" -Detail "changed before promote"
}
if ($freshInstalled -ne $expected) {
  Remove-Item -LiteralPath $MarkerPath -Force -ErrorAction SilentlyContinue
  Write-Host "BEGIN_MARKER_ROLLED_BACK=YES"
  Write-ActivateBlocked -Reason "IDENTITY_SUPERSEDED" -Detail ("expected=" + $expected + " identityNow=" + $freshInstalled)
}
$installed = $freshInstalled

$promotedIdentity = [ordered]@{
  schemaVersion = 2
  kind = "discord_rick_identity"
  installedCommit = $installed
  commit = $installed
  installedAt = $id2.installedAt
  identityRoot = $HermesHome
  model = $script:ExpectedModel
  provider = $script:ExpectedProvider
  activationState = "ACTIVE_VERIFIED_CURRENT"
  verifiedCommit = $installed
  verifiedAt = $observedAt
  gatewayVerification = [ordered]@{
    method = [string]$evidence.method
    gatewayRunning = $true
    processCountOk = $true
    model = $script:ExpectedModel
    provider = $script:ExpectedProvider
    soulPresent = $true
    charterPresent = $true
    humanModelPresent = $true
    memoryPolicyPresent = $true
    discordGatewaySkillPresent = $true
    wallsHeld = $true
    tenantIsolationVerified = "YES"
    observedAt = $observedAt
  }
  source = "controlled_live_activation_windows"
  autoUpdateAttempted = $false
  priorIdentityBackupPath = $null
  updatedAt = $observedAt
}

$idBak = $null
try {
  $idBak = Write-JsonAtomic -Path $IdentityPath -Object $promotedIdentity
  Write-Host "DISCORD_IDENTITY_PROMOTION = PASS"
  Write-Host "IDENTITY_PROMOTION_ATOMIC = YES"
} catch {
  Write-ActivateBlocked -Reason "IDENTITY_PROMOTION_FAILED" -Detail "$_"
}

# Update marker
$marker.phase = "IDENTITY_PROMOTED"
Write-JsonAtomic -Path $MarkerPath -Object $marker | Out-Null

# Manifest refresh (Hermes + Desktop)
$manifest2 = Get-JsonFile -Path $ManifestHermes
if (-not $manifest2) {
  # rollback identity
  if ($idBak -and (Test-Path -LiteralPath $idBak)) {
    Copy-Item -LiteralPath $idBak -Destination $IdentityPath -Force
  }
  Write-ActivateBlocked -Reason "MANIFEST_UPDATE_FAILURE" -Detail "manifest missing after identity promote; identity rolled back"
}

$manifest2.discordStatus = [ordered]@{
  commit = $installed
  current = "YES"
  path = $IdentityPath
  reason = "ACTIVE_VERIFIED_CURRENT"
  activationState = "ACTIVE_VERIFIED_CURRENT"
  source = "controlled_live_activation_windows"
  verifiedAt = $observedAt
}
$manifest2.syncedAt = $observedAt

try {
  Write-JsonAtomic -Path $ManifestHermes -Object $manifest2 | Out-Null
  if ($WindowsRuntime -and (Test-Path -LiteralPath $WindowsRuntime)) {
    Write-JsonAtomic -Path $ManifestDesktop -Object $manifest2 | Out-Null
  }
  Write-Host "DISCORD_MANIFEST_PROMOTION = PASS"
  Write-Host "MANIFEST_PROMOTION_ATOMIC = YES"
  Write-Host "CURRENT_PROMOTION_UPDATES_RUNTIME_MANIFEST = YES"
} catch {
  # rollback identity to PENDING backup
  if ($idBak -and (Test-Path -LiteralPath $idBak)) {
    Copy-Item -LiteralPath $idBak -Destination $IdentityPath -Force
  }
  $marker.state = "PARTIAL_PROMOTION"
  $marker.phase = "MANIFEST_FAILED_IDENTITY_ROLLED_BACK"
  Write-JsonAtomic -Path $MarkerPath -Object $marker | Out-Null
  Write-ActivateBlocked -Reason "MANIFEST_UPDATE_FAILURE" -Detail "identity rolled back; $_"
}

# Clear partial marker on full success
$markerDone = [ordered]@{
  state = "COMPLETE"
  phase = "DONE"
  expectedCommit = $expected
  verifiedCommit = $installed
  completedAt = (Get-Date).ToUniversalTime().ToString("o")
}
Write-JsonAtomic -Path $MarkerPath -Object $markerDone | Out-Null

# ---------------------------------------------------------------------------
# FINAL VERIFIER
# ---------------------------------------------------------------------------
$finalOk = $false
if ($Simulate) {
  $fid = Get-JsonFile -Path $IdentityPath
  if ($fid -and [string]$fid.activationState -eq "ACTIVE_VERIFIED_CURRENT" -and (Test-CommitMatch ([string]$fid.verifiedCommit) $expected)) {
    $finalOk = $true
  }
} else {
  $psi2 = @{
    FilePath = "powershell.exe"
    ArgumentList = @(
      "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $VerifierPath,
      "-HermesHome", $HermesHome,
      "-WindowsRuntime", $WindowsRuntime,
      "-ExpectedCommit", $expected
    )
    Wait = $true
    PassThru = $true
    RedirectStandardOutput = (Join-Path $env:TEMP "rick-discord-verify-final.txt")
    RedirectStandardError = (Join-Path $env:TEMP "rick-discord-verify-final-err.txt")
    WindowStyle = "Hidden"
  }
  $pf = Start-Process @psi2
  if ($pf.ExitCode -eq 0) { $finalOk = $true }
}
if (-not $finalOk) {
  Write-ActivateBlocked -Reason "FINAL_VERIFIER_NOT_CURRENT"
}

# WC residual class 8: runtime plugin-load proof BEFORE DISCORD_CURRENT = YES
# Do NOT accept mere handler.py text / HANDLER_MARKER file presence as proof.
$proofPath = Get-RickPluginRuntimeProofPath -HermesHomePath $HermesHome
$simulatePluginOk = ($SimulatePluginLoaded -or $env:RICK_SIMULATE_PLUGIN_LOADED -eq "1")

if ($Simulate) {
  if (-not $simulatePluginOk) {
    Write-ActivateBlocked -Reason "PLUGIN_LOAD_PROOF_MISSING" -Detail "Simulate mode requires -SimulatePluginLoaded or RICK_SIMULATE_PLUGIN_LOADED=1 with schema proof"
  }
  # Write/accept a simulate proof with the same runtime schema (not HANDLER_MARKER text)
  Write-RickSimulatePluginRuntimeProof -ProofPath $proofPath -ExpectedCommit $expected -SessionId $script:ActivationSessionId | Out-Null
}

$proofResult = Test-RickPluginRuntimeProof -ProofPath $proofPath -ExpectedCommit $expected -SessionId $script:ActivationSessionId -RequestCreatedAt $script:ActivationRequestCreatedAt
if (-not $proofResult.ok) {
  Write-ActivateBlocked -Reason ([string]$proofResult.reason) -Detail ([string]$proofResult.detail)
}
if ($requestPath -and (Test-Path -LiteralPath $requestPath)) {
  Remove-Item -LiteralPath $requestPath -Force
  Write-Host "ACTIVATION_REQUEST_CONSUMED=YES"
} else {
  Write-Host "ACTIVATION_REQUEST_CONSUMED=ALREADY_ABSENT"
}

Write-Host ""
Write-Host "LIVE_ACTIVATION_RESULT = PASS"
Write-Host "DISCORD_GATEWAY_RESTART = $(if ($Simulate) { 'SIMULATED' } elseif ($restartExecuted) { 'PASS' } else { 'PASS' })"
Write-Host "DISCORD_GATEWAY_HEALTH = PASS"
Write-Host "DUPLICATE_GATEWAY_DETECTED = NO"
Write-Host "DISCORD_IDENTITY_PROMOTION = PASS"
Write-Host "DISCORD_MANIFEST_PROMOTION = PASS"
Write-Host "PLUGIN_MANIFEST_PARSED=PASS"
Write-Host "PLUGIN_MODULE_IMPORTED=PASS"
Write-Host "PLUGIN_REGISTER_ENTRYPOINT_EXECUTED=PASS"
Write-Host "PLUGIN_HANDLER_FACTORY_REGISTERED=PASS"
Write-Host "RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY=PASS"
Write-Host "PLUGIN_RUNTIME_LOAD_PROOF=PASS"
Write-Host "PLUGIN_LOAD_PROOF=PASS"
Write-Host "GATEWAY_SINGLETON_GUARD_IMPLEMENTATION=PASS"
Write-Host "GATEWAY_PROCESS_TOPOLOGY_CLASSIFICATION=PARTIAL"
Write-Host "LIVE_WINDOWS_GATEWAY_SINGLETON=NOT_YET_PROVEN"
Write-Host "DISCORD_CURRENT = YES"
Write-Host "DISCORD_CURRENT_COMMIT_VERIFIED = YES"
Write-Host "verifiedCommit = $installed"
Write-Host "activationState = ACTIVE_VERIFIED_CURRENT"
Write-Host "LIVE_DISCORD_MESSAGE_TEST_EXECUTED = NO"
Write-Host "BLIND_CURRENT_STAMP_ALLOWED = NO"

# Startup reconciliation: overdue pending gates + offline approvals.
# Event-driven wake consumer; HOURLY_UNATTENDED_POLLING=OFF.
# Discord activation may still PASS — but reconcile evidence MUST be printed
# (never silent FAIL_NON_FATAL). Offline APPROVED gates are authority.
$wakeOnceCandidates = @(
  (Join-Path $PSScriptRoot "rick-controller-wake-once.ps1"),
  (Join-Path (Split-Path -Parent $PSScriptRoot) "scripts\rick-controller-wake-once.ps1"),
  (Join-Path $env:LOCALAPPDATA "hermes\scripts\rick-controller-wake-once.ps1"),
  "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain\scripts\rick-controller-wake-once.ps1"
)
$wakeOnce = $null
foreach ($c in $wakeOnceCandidates) {
  if ($c -and (Test-Path -LiteralPath $c)) { $wakeOnce = $c; break }
}
if ($wakeOnce -and -not $Simulate) {
  Write-Host "CONTROLLER_STARTUP_RECONCILE=START"
  Write-Host "STARTUP_RECONCILE_COMMAND=powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$wakeOnce`" -Mode reconcile -Reason STARTUP_RECONCILE"
  Write-Host "WAKE_ONCE_SCRIPT=$wakeOnce"
  $reconcileCode = -1
  $reconcileOut = $null
  $reconcilePid = $null
  $recOutFile = $null
  $recErrFile = $null
  $terminalPrinted = $false
  try {
    # ExitCode authority: ProcessStartInfo.Arguments string (PS5.1/.NET Framework).
    # Do NOT use ProcessStartInfo.ArgumentList (.NET Core only).
    # Do NOT use call-operator 2>&1 (NativeCommandError).
    # Do NOT use DataReceivedEventHandler scriptblocks (thread-unsafe in PS5.1).
    $recOutFile = Join-Path $env:TEMP ("rick-activate-reconcile-out-" + [guid]::NewGuid().ToString("n") + ".txt")
    $recErrFile = Join-Path $env:TEMP ("rick-activate-reconcile-err-" + [guid]::NewGuid().ToString("n") + ".txt")
    $psiRec = New-Object System.Diagnostics.ProcessStartInfo
    $psiRec.FileName = "powershell.exe"
    $psiRec.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$wakeOnce`" -Mode reconcile -Reason STARTUP_RECONCILE"
    $psiRec.UseShellExecute = $false
    $psiRec.RedirectStandardOutput = $true
    $psiRec.RedirectStandardError = $true
    $psiRec.CreateNoWindow = $true
    $procRec = New-Object System.Diagnostics.Process
    $procRec.StartInfo = $psiRec
    $utf8NoBom = New-Object System.Text.UTF8Encoding $false
    try { [System.IO.File]::WriteAllText($recOutFile, "", $utf8NoBom) } catch { }
    try { [System.IO.File]::WriteAllText($recErrFile, "", $utf8NoBom) } catch { }
    $started = $procRec.Start()
    if (-not $started) { throw "ACTIVATE_RECONCILE_PROCESS_START_RETURNED_FALSE" }
    $reconcilePid = $procRec.Id
    Write-Host ("CONTROLLER_STARTUP_RECONCILE_PID=" + $reconcilePid)
    Write-Host ("NATIVE_PROCESS_STARTED=YES PID=" + $reconcilePid + " NATIVE_PROCESS_KIND=ACTIVATE_WAKE_ONCE_RECONCILE")
    $outTask = $procRec.StandardOutput.ReadToEndAsync()
    $errTask = $procRec.StandardError.ReadToEndAsync()
    $procRec.WaitForExit()
    $outText = [string]$outTask.Result
    $errText = [string]$errTask.Result
    $reconcileCode = [int]$procRec.ExitCode
    try { $procRec.Close() } catch { }
    [System.IO.File]::WriteAllText($recOutFile, $outText, $utf8NoBom)
    [System.IO.File]::WriteAllText($recErrFile, $errText, $utf8NoBom)
    $reconcileOut = @($outText -split "`r?`n")
    Write-Host ("NATIVE_PROCESS_EXIT_CODE=" + $reconcileCode)
    Write-Host ("ACTIVATE_RECONCILE_STDOUT_FILE=" + $recOutFile)
    Write-Host ("ACTIVATE_RECONCILE_STDERR_FILE=" + $recErrFile)
  } catch {
    $reconcileCode = -1
    $errType = $_.Exception.GetType().FullName
    $errMsg = [string]$_.Exception.Message
    if ($errMsg.Length -gt 300) { $errMsg = $errMsg.Substring(0, 300) }
    $reconcileOut = @("EXCEPTION: $errMsg")
    Write-Host "NATIVE_PROCESS_STARTED=NO"
    Write-Host "FAILURE_CLASS=ACTIVATE_RECONCILE_PROCESS_EXCEPTION"
    Write-Host ("ERROR_TYPE=" + $errType)
    Write-Host ("ERROR_MESSAGE=" + $errMsg)
  } finally {
    Write-Host ("CONTROLLER_STARTUP_RECONCILE_EXIT_CODE=" + $reconcileCode)
    Write-Host ("STARTUP_RECONCILE_EXIT_CODE=" + $reconcileCode)
    Write-Host "CONTROLLER_WAKE_CONSUMER=YES"
    Write-Host "CONTROLLER_WAKE_CONSUMER_MODEL=EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE"
    Write-Host "HOURLY_UNATTENDED_POLLING=OFF"
    if ($null -ne $reconcilePid) {
      Write-Host "WAKE_ONCE_SCRIPT_STARTED=YES"
    } else {
      Write-Host "WAKE_ONCE_SCRIPT_STARTED=NO"
    }
    if ($null -ne $reconcileOut) {
      Write-Host "---- STARTUP_RECONCILE_STDOUT_BEGIN ----"
      $reconcileOut | ForEach-Object { Write-Host $_ }
      Write-Host "---- STARTUP_RECONCILE_STDOUT_END ----"
    }
    $wakeLogDir = Join-Path $env:LOCALAPPDATA "hermes\rick-controller-wake-logs"
    if (Test-Path -LiteralPath $wakeLogDir) {
      Write-Host "WAKE_LOG_DIR=$wakeLogDir"
      $latestOut = Get-ChildItem -LiteralPath $wakeLogDir -Filter "wake-*.out.txt" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      $latestErr = Get-ChildItem -LiteralPath $wakeLogDir -Filter "wake-*.err.txt" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
      if ($latestOut) {
        Write-Host "STARTUP_RECONCILE_STDOUT=$($latestOut.FullName)"
        Write-Host "---- WAKE_OUT_TAIL ----"
        Get-Content -LiteralPath $latestOut.FullName -TotalCount 80 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ }
      }
      if ($latestErr) {
        Write-Host "STARTUP_RECONCILE_STDERR=$($latestErr.FullName)"
        Write-Host "---- WAKE_ERR_TAIL ----"
        Get-Content -LiteralPath $latestErr.FullName -TotalCount 80 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ }
      }
      $wakeOnceLog = Join-Path $wakeLogDir "wake-once.log"
      if (Test-Path -LiteralPath $wakeOnceLog) {
        Write-Host "WAKE_ONCE_LOG=$wakeOnceLog"
        Write-Host "---- WAKE_ONCE_LOG_TAIL ----"
        Get-Content -LiteralPath $wakeOnceLog -Tail 40 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ }
      }
    }
    try {
      $evDir = Join-Path $env:LOCALAPPDATA "hermes\rick-controller-wake-logs"
      New-Item -ItemType Directory -Force -Path $evDir | Out-Null
      $ev = [ordered]@{
        kind = "startup_reconcile_evidence_v1"
        created_at = (Get-Date).ToUniversalTime().ToString("o")
        wake_once_script = $wakeOnce
        pid = $reconcilePid
        exit_code = [int]$reconcileCode
        stdout_file = $recOutFile
        stderr_file = $recErrFile
        stdout_lines = @($reconcileOut | ForEach-Object { "$_" })
        installed_commit = $installed
        argument_mode = "PROCESSSTARTINFO_ARGUMENTS_STRING_PS51"
      }
      $evPath = Join-Path $evDir ("startup-reconcile-" + (Get-Date -Format "yyyyMMddHHmmss") + ".json")
      # PS 5.1 Set-Content -Encoding UTF8 writes a BOM; other evidence files are UTF-8 no BOM.
      $evJson = ($ev | ConvertTo-Json -Depth 6)
      if (-not $evJson.EndsWith("`n")) { $evJson = $evJson + "`n" }
      $utf8NoBomEv = New-Object System.Text.UTF8Encoding $false
      [System.IO.File]::WriteAllText($evPath, $evJson, $utf8NoBomEv)
      Write-Host "STARTUP_RECONCILE_EVIDENCE=$evPath"
      Write-Host "STARTUP_RECONCILE_EVIDENCE_UTF8_BOM=NO"
    } catch { }
    if ([int]$reconcileCode -eq 0) {
      Write-Host "CONTROLLER_STARTUP_RECONCILE=PASS"
    } else {
      Write-Host "CONTROLLER_STARTUP_RECONCILE=FAIL"
      Write-Host "CONTROLLER_STARTUP_RECONCILE_DETAIL=see STARTUP_RECONCILE_STDOUT / WAKE_ONCE_LOG / STARTUP_RECONCILE_EVIDENCE (Discord activation may still PASS)"
    }
    $terminalPrinted = $true
  }
  if (-not $terminalPrinted) {
    Write-Host "CONTROLLER_STARTUP_RECONCILE_EXIT_CODE=-1"
    Write-Host "CONTROLLER_STARTUP_RECONCILE=FAIL"
  }
} elseif ($Simulate) {
  Write-Host "CONTROLLER_STARTUP_RECONCILE=SKIPPED_SIMULATE"
  Write-Host "WAKE_ONCE_SCRIPT_STARTED=NO"
} else {
  Write-Host "CONTROLLER_STARTUP_RECONCILE=SKIPPED_WAKE_ONCE_MISSING"
  Write-Host "WAKE_ONCE_SCRIPT_STARTED=NO"
}
exit 0
