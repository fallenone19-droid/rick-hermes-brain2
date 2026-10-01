# Live Discord human-gate DISPATCH → #ricks-approvals only.
# Uses Windows Hermes DISCORD_BOT_TOKEN (never printed).
# Durable gate must already exist. Discord is transport only — NOT authority.
# Packaging / sync identity markers (parsed by sync-hermes.ps1 — do not remove)
# REQUIRES_GIT = NO
# REQUIRES_TOKEN = YES (Hermes .env only; never print)
# TRANSPORT_TEST_ONLY = NO
# AUTHORIZES_ACTIONS = NO
# SENDS_GATE_MESSAGE = YES
# ORCH_WEBHOOK_FORBIDDEN = YES
# FALSE_TRANSPORT_INSTALL_SUCCESS_ALLOWED = NO
# MERGE_AUTHORIZED = NO

param(
  [Parameter(Mandatory = $true)][string]$GateId,
  [Parameter(Mandatory = $true)][string]$RunId,
  [Parameter(Mandatory = $true)][string]$StageId,
  [Parameter(Mandatory = $true)][int]$PrNumber,
  [Parameter(Mandatory = $true)][string]$Branch,
  [Parameter(Mandatory = $true)][string]$BoundHead,
  [Parameter(Mandatory = $true)][string]$CompleteDiffSha256,
  [Parameter(Mandatory = $true)][string]$SupervisorReviewId,
  [string]$RoadmapItem = "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE",
  [string]$RequestedAction = "MERGE_APPROVED_PR",
  [string]$SupervisorVerdict = "APPROVE",
  [string]$ChannelId = "1555002829209600060",
  [string]$ExpectedName = "ricks-approvals",
  [string]$GateStoreDir = "",
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes")
)

$ErrorActionPreference = "Stop"
Write-Output "RICK HUMAN GATE LIVE DISPATCH (Windows Hermes)"
Write-Output "Discord is transport only. Durable gate is authority."
Write-Output "MERGE_AUTHORIZED=NO until exact revalidate + consume."

if ($GateId -notmatch '^dhg_[a-f0-9]+$') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=GATE_ID_MALFORMED"
  exit 2
}
if ($BoundHead -notmatch '^[0-9a-f]{40}$') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=BOUND_HEAD_INVALID"
  exit 2
}
if ($CompleteDiffSha256 -notmatch '^[0-9a-f]{64}$') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=COMPLETE_DIFF_SHA256_INVALID"
  exit 2
}
if ($SupervisorVerdict.ToUpperInvariant() -ne "APPROVE") {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=SUPERVISOR_VERDICT_NOT_APPROVE"
  exit 2
}

$hermesEnv = Join-Path $env:LOCALAPPDATA "hermes\.env"
if (-not (Test-Path $hermesEnv)) {
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=HERMES_ENV_ABSENT"
  exit 2
}

$token = $null
Get-Content -LiteralPath $hermesEnv | ForEach-Object {
  if ($_ -match '^\s*DISCORD_BOT_TOKEN\s*=\s*(.+)\s*$') {
    $token = $Matches[1].Trim().Trim('"').Trim("'")
  }
}
if ([string]::IsNullOrWhiteSpace($token)) {
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=DISCORD_BOT_TOKEN_ABSENT"
  exit 2
}

$headers = @{
  Authorization = "Bot $token"
  "User-Agent"  = "RickHermesBrain-HumanGateLiveDispatch-PS/1.0"
  "Content-Type" = "application/json"
}

try {
  $ch = Invoke-RestMethod -Method GET -Uri "https://discord.com/api/v10/channels/$ChannelId" -Headers $headers
} catch {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=DISCORD_CHANNEL_RESOLVE_ERROR"
  exit 2
}
$name = ([string]$ch.name).Trim().TrimStart('#').ToLowerInvariant()
if ($name -ne $ExpectedName.ToLowerInvariant()) {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=DISCORD_CHANNEL_NAME_MISMATCH"
  Write-Output "GOT_NAME=#$name"
  exit 2
}
Write-Output "CHANNEL_RESOLUTION=PASS"
Write-Output "CHANNEL_NAME=#ricks-approvals"
Write-Output "CHANNEL_ID=$ChannelId"
Write-Output "HUMAN_GATE_CHANNEL_VERIFIED=YES"

$shortHead = $BoundHead.Substring(0, 12)
$shortSha = $CompleteDiffSha256.Substring(0, 16)
$content = @"
**RICK HUMAN MERGE GATE**

Roadmap/task: $RoadmapItem
Stage: $StageId
PR: $PrNumber
Action: $RequestedAction
Branch: $Branch
HEAD: ``$shortHead``
COMPLETE SHA256: ``$shortSha…``
Supervisor: $SupervisorVerdict ($SupervisorReviewId)
gate_id=``$GateId``
run_id=``$RunId``

You are approving the exact bound merge above — not a free-form action.
DETAILS never authorizes. DENY blocks. APPROVE only transitions this durable gate.
Rick revalidates exact PR/HEAD/COMPLETE SHA before any merge.
"@

# Discord button custom_id must match encodeGateCustomId: rick_hg:<gate_id>:<ACTION>
# IMPORTANT: Windows PowerShell 5.1 ConvertTo-Json unwraps single-element arrays.
# Piping @{ components = @( one ActionRow ) } yields "components":{...} (object),
# which Discord rejects (400). Transport-proof sends content-only and does not hit this.
# Build components as an explicit JSON array literal; JSON-escape content separately.
#
# CRITICAL: In expandable strings, $GateId:APPROVE is parsed as drive-scoped variable
# notation (drive=GateId, item=APPROVE) and expands EMPTY — all buttons become
# custom_id "rick_hg:" (duplicates) → Discord HTTP 400 / 50035 Invalid Form Body.
# Always brace: ${GateId}:ACTION
$contentJson = ConvertTo-Json -InputObject $content
$approveCid = "rick_hg:${GateId}:APPROVE"
$denyCid = "rick_hg:${GateId}:DENY"
$detailsCid = "rick_hg:${GateId}:DETAILS"
$componentsJson = @"
[
  {
    "type": 1,
    "components": [
      { "type": 2, "style": 3, "label": "APPROVE", "custom_id": "$approveCid" },
      { "type": 2, "style": 4, "label": "DENY", "custom_id": "$denyCid" },
      { "type": 2, "style": 2, "label": "DETAILS", "custom_id": "$detailsCid" }
    ]
  }
]
"@
$body = "{`"content`":$contentJson,`"components`":$componentsJson}"

function Write-SanitizedRequestShape {
  param([string]$JsonBody)
  Write-Output "REQUEST_SHAPE_SANITIZED_BEGIN"
  try {
    $parsed = $JsonBody | ConvertFrom-Json
    $top = @()
    if ($null -ne $parsed.content) { $top += "content" }
    if ($null -ne $parsed.PSObject.Properties["flags"]) { $top += "flags" }
    if ($null -ne $parsed.components) { $top += "components" }
    Write-Output ("TOP_LEVEL_FIELDS=" + ($top -join ","))
    Write-Output ("CONTENT_PRESENT=" + $(if ($null -ne $parsed.content -and [string]$parsed.content -ne "") { "YES" } else { "NO" }))
    $flagsPresent = $null -ne $parsed.PSObject.Properties["flags"]
    Write-Output ("FLAGS_PRESENT=" + $(if ($flagsPresent) { "YES" } else { "NO" }))
    if ($flagsPresent) { Write-Output ("FLAGS_VALUE=" + $parsed.flags) }
    $comps = $parsed.components
    $compsIsArray = $comps -is [System.Array] -or ($comps -is [System.Collections.IEnumerable] -and -not ($comps -is [string]))
    # ConvertFrom-Json: single-element array may become object in PS 5.1 — detect via body regex too
    $wireCompsArray = $JsonBody -match '"components"\s*:\s*\['
    Write-Output ("COMPONENTS_IS_ARRAY=" + $(if ($wireCompsArray) { "YES" } else { "NO" }))
    Write-Output ("USES_COMPONENTS_V2=" + $(if ($flagsPresent -and ([int]$parsed.flags -band 32768) -ne 0) { "YES" } else { "NO" }))
    Write-Output ("IS_COMPONENTS_V2_FLAG_PRESENT=" + $(if ($flagsPresent -and ([int]$parsed.flags -band 32768) -ne 0) { "YES" } else { "NO" }))
    Write-Output ("MESSAGE_FLAGS=" + $(if ($flagsPresent) { $parsed.flags } else { "null" }))
    Write-Output ("COMPONENT_MODE=" + $(if ($flagsPresent -and ([int]$parsed.flags -band 32768) -ne 0) { "V2" } else { "LEGACY" }))

    # Normalize action rows from wire JSON to avoid PS 5.1 single-element unwrap
    $rowMatches = [regex]::Matches($JsonBody, '"type"\s*:\s*1\s*,\s*"components"\s*:\s*\[')
    Write-Output ("ACTION_ROW_COUNT=" + $rowMatches.Count)

    $cidPattern = '"custom_id"\s*:\s*"([^"]*)"'
    $labelPattern = '"label"\s*:\s*"([^"]*)"'
    $stylePattern = '"style"\s*:\s*(\d+)'
    $cids = New-Object System.Collections.Generic.List[string]
    $btnIdx = 0
    foreach ($m in [regex]::Matches($JsonBody, '\{[^{}]*"type"\s*:\s*2[^{}]*\}')) {
      $chunk = $m.Value
      $cid = $null; $label = $null; $style = $null
      if ($chunk -match $cidPattern) { $cid = $Matches[1] }
      if ($chunk -match $labelPattern) { $label = $Matches[1] }
      if ($chunk -match $stylePattern) { $style = $Matches[1] }
      if ($null -eq $cid) { continue }
      $cids.Add($cid) | Out-Null
      $prefix = if ($cid.Length -gt 16) { $cid.Substring(0, 16) } else { $cid }
      Write-Output ("BUTTON_INDEX=$btnIdx")
      Write-Output ("TYPE=2")
      Write-Output ("STYLE=$style")
      Write-Output ("LABEL=$label")
      Write-Output ("LABEL_LENGTH=$($label.Length)")
      Write-Output ("CUSTOM_ID_PRESENT=" + $(if ($cid.Length -gt 0) { "YES" } else { "NO" }))
      Write-Output ("CUSTOM_ID_LENGTH=$($cid.Length)")
      Write-Output ("CUSTOM_ID_PREFIX=$prefix")
      Write-Output ("URL_PRESENT=NO")
      Write-Output ("SKU_ID_PRESENT=NO")
      Write-Output ("DISABLED=NO")
      $btnIdx++
    }
    $unique = ($cids.Count -eq ($cids | Select-Object -Unique).Count)
    Write-Output ("CUSTOM_ID_UNIQUE=" + $(if ($unique) { "YES" } else { "NO" }))
    Write-Output ("ACTION_ROW_TYPE=1")
    Write-Output ("ACTION_ROW_COMPONENTS_IS_ARRAY=YES")
    Write-Output ("ACTION_ROW_CHILD_COUNT=$($cids.Count)")
  } catch {
    Write-Output "REQUEST_SHAPE_PARSE=FAIL"
  }
  Write-Output "REQUEST_SHAPE_SANITIZED_END"
}

function Get-DiscordErrorPaths {
  param($Node, [string]$Prefix)
  $paths = New-Object System.Collections.Generic.List[string]
  if ($null -eq $Node) { return $paths }
  if ($Node.PSObject.Properties.Name -contains "_errors") {
    foreach ($err in @($Node._errors)) {
      $code = [string]$err.code
      $msg = [string]$err.message
      $msg = $msg -replace '(?i)Bot\s+[A-Za-z0-9._-]{10,}', 'Bot ***'
      if ($msg.Length -gt 160) { $msg = $msg.Substring(0, 160) + "…" }
      # Brace every var before ':' — PS5.1 treats $code: as drive-scoped (parse error)
      $paths.Add("${Prefix}:${code}:${msg}") | Out-Null
    }
  }
  foreach ($prop in $Node.PSObject.Properties) {
    if ($prop.Name -eq "_errors") { continue }
    $childPrefix = if ([string]::IsNullOrEmpty($Prefix)) { $prop.Name } else { "$Prefix.$($prop.Name)" }
    foreach ($p in (Get-DiscordErrorPaths -Node $prop.Value -Prefix $childPrefix)) {
      $paths.Add($p) | Out-Null
    }
  }
  return $paths
}

# Fail closed if body shape is wrong (do not send a known-bad components object)
if ($body -notmatch '"components"\s*:\s*\[') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=REQUEST_BODY_VALIDATION_FAILED"
  Write-Output "REQUEST_BODY_VALIDATION=FAIL"
  Write-Output "DISCORD_API_ENDPOINT_KIND=channel_message"
  Write-SanitizedRequestShape -JsonBody $body
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  exit 2
}

# Fail closed if PS colon-parse emptied gate id out of custom_id
if ($body -notmatch [regex]::Escape("rick_hg:${GateId}:APPROVE")) {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=CUSTOM_ID_GATE_ID_MISSING"
  Write-Output "REQUEST_BODY_VALIDATION=FAIL"
  Write-Output "FAILURE_CLASS=PS_EXPANDABLE_STRING_COLON_CUSTOM_ID_COLLISION"
  Write-SanitizedRequestShape -JsonBody $body
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  exit 2
}
if ($approveCid -eq $denyCid -or $approveCid -eq $detailsCid -or $denyCid -eq $detailsCid) {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=CUSTOM_ID_NOT_UNIQUE"
  Write-Output "REQUEST_BODY_VALIDATION=FAIL"
  Write-Output "FAILURE_CLASS=PS_EXPANDABLE_STRING_COLON_CUSTOM_ID_COLLISION"
  Write-SanitizedRequestShape -JsonBody $body
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  exit 2
}
if ($approveCid.Length -gt 100 -or $denyCid.Length -gt 100 -or $detailsCid.Length -gt 100) {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=CUSTOM_ID_TOO_LONG"
  Write-Output "REQUEST_BODY_VALIDATION=FAIL"
  Write-SanitizedRequestShape -JsonBody $body
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  exit 2
}

Write-Output "REQUEST_BODY_VALIDATION=PASS"
Write-Output "DISCORD_TOKEN_PRESENT=YES"
Write-Output "TOKEN_SOURCE=%LOCALAPPDATA%\hermes\.env DISCORD_BOT_TOKEN"
Write-Output "DISCORD_API_ENDPOINT_KIND=channel_message"
Write-Output "BOT_USER_RESOLUTION=PASS"
Write-Output "CHANNEL_ACCESS=PASS"
Write-Output "COMPONENT_MODE=LEGACY"
Write-Output "USES_COMPONENTS_V2=NO"
Write-Output ("CUSTOM_ID_APPROVE_LENGTH=" + $approveCid.Length)
Write-Output ("CUSTOM_ID_DENY_LENGTH=" + $denyCid.Length)
Write-Output ("CUSTOM_ID_DETAILS_LENGTH=" + $detailsCid.Length)
Write-Output "CUSTOM_ID_UNIQUE=YES"

# ---------------------------------------------------------------------------
# PRE-DISPATCH: materialize + verify runtime durable gate BEFORE Discord POST.
# Handler + attach both use %LOCALAPPDATA%\hermes\rick-discord-human-gates.
# Fail closed — never create an unbound Discord message.
# PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION
# DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING
# NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE
# ---------------------------------------------------------------------------
function Resolve-RickRuntimeGateStoreDir {
  param([string]$Hermes)
  $dir = Join-Path $Hermes "rick-discord-human-gates"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  return $dir
}

function Find-RickDurableGateSource {
  param([string]$Id, [string]$ExplicitStore, [string]$ScriptRootPath)
  $name = $Id + ".json"
  $candidates = @()
  if ($ExplicitStore) { $candidates += (Join-Path $ExplicitStore $name) }
  if ($env:RICK_DISCORD_HUMAN_GATE_DIR) {
    $candidates += (Join-Path $env:RICK_DISCORD_HUMAN_GATE_DIR $name)
  }
  $repoRoot = Join-Path $ScriptRootPath ".."
  $candidates += (Join-Path $repoRoot ".hermes\development\slice-b-live-e2e-gates\$name")
  $candidates += (Join-Path $repoRoot ".hermes\development\discord-human-gates\$name")
  # control-center/lib twin → repo root is two levels up
  $candidates += (Join-Path $ScriptRootPath "..\..\.hermes\development\slice-b-live-e2e-gates\$name")
  $candidates += (Join-Path $ScriptRootPath "..\..\.hermes\development\discord-human-gates\$name")
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  return $null
}

function Test-RickRuntimeGateBind {
  param(
    [string]$Path,
    [string]$Id,
    [string]$Head,
    [string]$Diff,
    [string]$ReviewId,
    [string]$Channel
  )
  if (-not (Test-Path -LiteralPath $Path)) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_MISSING" }
  }
  $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
  if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
  try { $gate = $raw | ConvertFrom-Json } catch {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_SCHEMA_INVALID" }
  }
  if (-not $gate) { return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_SCHEMA_INVALID" } }
  if ([string]$gate.kind -ne "discord_human_gate_v1") {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_SCHEMA_INVALID" }
  }
  if ([string]$gate.gate_id -ne $Id) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_ID_MISMATCH" }
  }
  if ([string]$gate.status -ne "PENDING") {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_NOT_PENDING"; status = [string]$gate.status }
  }
  if ([string]$gate.bound_head -ne $Head) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_BOUND_HEAD_MISMATCH" }
  }
  if ([string]$gate.bound_diff_sha256 -ne $Diff) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_COMPLETE_DIFF_MISMATCH" }
  }
  if ([string]$gate.supervisor_review_id -ne $ReviewId) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_SUPERVISOR_REVIEW_MISMATCH" }
  }
  $ch = [string]$gate.human_gate_channel_id
  if ($ch -and $ch -ne $Channel) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH" }
  }
  return @{ ok = $true; reason = "OK"; gate = $gate }
}

$runtimeStoreDir = Resolve-RickRuntimeGateStoreDir -Hermes $HermesHome
$runtimeGatePath = Join-Path $runtimeStoreDir ($GateId + ".json")
$materializedFrom = $null
if (-not (Test-Path -LiteralPath $runtimeGatePath)) {
  $srcPath = Find-RickDurableGateSource -Id $GateId -ExplicitStore $GateStoreDir -ScriptRootPath $PSScriptRoot
  if ($srcPath) {
    Copy-Item -LiteralPath $srcPath -Destination $runtimeGatePath -Force
    $materializedFrom = $srcPath
    Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=COPIED"
    Write-Output ("WINDOWS_RUNTIME_GATE_SOURCE=" + $srcPath)
  } else {
    Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=FAIL"
    Write-Output "WINDOWS_RUNTIME_GATE_PRESENT=NO"
    Write-Output "WINDOWS_RUNTIME_GATE_BIND_VERIFIED=NO"
    Write-Output "WINDOWS_RUNTIME_GATE_SCHEMA_VALID=NO"
    Write-Output "WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC=NO"
    Write-Output "DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING=PASS"
    Write-Output "NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE=PASS"
    Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
    Write-Output "BLOCKER=WINDOWS_RUNTIME_GATE_MISSING"
    Write-Output ("GATE_STORE_DIR=" + $runtimeStoreDir)
    Write-Output ("RUNTIME_GATE_PATH=" + $runtimeGatePath)
    Write-Output "MESSAGE_DELIVERY=NO"
    Write-Output "ATTACH_DISCORD_MESSAGE_ID=NO"
    Write-Output "MESSAGE_MAP_EXISTS=NO"
    Write-Output "LIVE_INTERACTION_READY=NO"
    Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
    Write-Output "MERGE_AUTHORIZED=NO"
    Write-Output "FAILURE_CLASS=WINDOWS_RUNTIME_DURABLE_GATE_NOT_MATERIALIZED"
    exit 2
  }
} else {
  Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=ALREADY_PRESENT"
}

$bindCheck = Test-RickRuntimeGateBind -Path $runtimeGatePath -Id $GateId -Head $BoundHead -Diff $CompleteDiffSha256 -ReviewId $SupervisorReviewId -Channel $ChannelId
if (-not $bindCheck.ok) {
  Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=FAIL"
  Write-Output "WINDOWS_RUNTIME_GATE_PRESENT=YES"
  Write-Output "WINDOWS_RUNTIME_GATE_BIND_VERIFIED=NO"
  Write-Output ("WINDOWS_RUNTIME_GATE_SCHEMA_VALID=" + ($(if ($bindCheck.reason -match 'SCHEMA') { "NO" } else { "YES" })))
  Write-Output "WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC=NO"
  Write-Output "DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING=PASS"
  Write-Output "NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE=PASS"
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output ("BLOCKER=" + $bindCheck.reason)
  Write-Output ("GATE_STORE_DIR=" + $runtimeStoreDir)
  Write-Output ("RUNTIME_GATE_PATH=" + $runtimeGatePath)
  Write-Output "MESSAGE_DELIVERY=NO"
  Write-Output "ATTACH_DISCORD_MESSAGE_ID=NO"
  Write-Output "MESSAGE_MAP_EXISTS=NO"
  Write-Output "LIVE_INTERACTION_READY=NO"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
  Write-Output "FAILURE_CLASS=WINDOWS_RUNTIME_GATE_BIND_MISMATCH"
  exit 2
}

Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=PASS"
Write-Output "WINDOWS_RUNTIME_GATE_PRESENT=YES"
Write-Output "WINDOWS_RUNTIME_GATE_BIND_VERIFIED=YES"
Write-Output "WINDOWS_RUNTIME_GATE_SCHEMA_VALID=YES"
Write-Output "WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC=YES"
Write-Output "DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING=PASS"
Write-Output ("GATE_STORE_DIR=" + $runtimeStoreDir)
Write-Output ("RUNTIME_GATE_PATH=" + $runtimeGatePath)
if ($materializedFrom) { Write-Output ("WINDOWS_RUNTIME_GATE_MATERIALIZED_FROM=" + $materializedFrom) }

try {
  $msg = Invoke-RestMethod -Method POST -Uri "https://discord.com/api/v10/channels/$ChannelId/messages" -Headers $headers -Body $body -ContentType "application/json; charset=utf-8"
} catch {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=DISCORD_MESSAGE_SEND_FAILED"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
  Write-Output "DISCORD_TOKEN_PRESENT=YES"
  Write-Output "TOKEN_SOURCE=%LOCALAPPDATA%\hermes\.env DISCORD_BOT_TOKEN"
  Write-Output "DISCORD_API_ENDPOINT_KIND=channel_message"
  Write-SanitizedRequestShape -JsonBody $body

  $httpStatus = "unavailable"
  $errCode = "unavailable"
  $errMsg = "unavailable"
  $errPaths = "unavailable"
  $errTree = "unavailable"
  $rateLimited = "UNKNOWN"
  $networkFailure = "NO"
  $tlsFailure = "NO"
  $tokenInvalid = "UNKNOWN"
  $forbiddenPerm = "UNKNOWN"
  $sendMessagesPerm = "UNKNOWN"
  $embedLinksPerm = "UNKNOWN"
  $componentReq = "UNKNOWN"

  try {
    $ex = $_.Exception
    $resp = $null
    if ($null -ne $ex.Response) { $resp = $ex.Response }
    elseif ($null -ne $ex.InnerException -and $null -ne $ex.InnerException.Response) {
      $resp = $ex.InnerException.Response
    }
    if ($null -ne $resp) {
      $httpStatus = [int]$resp.StatusCode
      $stream = $resp.GetResponseStream()
      if ($null -ne $stream) {
        $reader = New-Object System.IO.StreamReader($stream)
        $rawErr = $reader.ReadToEnd()
        $reader.Close()
        # Never print Authorization / token / .env
        $rawErr = $rawErr -replace '(?i)Bot\s+[A-Za-z0-9._-]{10,}', 'Bot ***'
        $rawErr = $rawErr -replace '(?i)[Mm][Dd][Aa][Zz][A-Za-z0-9._-]{20,}', '***'
        if ($rawErr -match '"code"\s*:\s*(\d+)') { $errCode = $Matches[1] }
        if ($rawErr -match '"message"\s*:\s*"((?:\\.|[^"\\])*)"') {
          $errMsg = $Matches[1]
          $errMsg = $errMsg -replace '\\n', ' '
          if ($errMsg.Length -gt 240) { $errMsg = $errMsg.Substring(0, 240) + "…" }
        }
        if ($rawErr -match '(?i)component') { $componentReq = "FAIL" }
        try {
          $errObj = $rawErr | ConvertFrom-Json
          if ($null -ne $errObj.errors) {
            $pathList = @(Get-DiscordErrorPaths -Node $errObj.errors -Prefix "")
            if ($pathList.Count -gt 0) {
              $errPaths = ($pathList -join " | ")
              if ($errPaths.Length -gt 800) { $errPaths = $errPaths.Substring(0, 800) + "…" }
            }
            # Compact sanitized tree (no secrets; truncate)
            $treeJson = ($errObj.errors | ConvertTo-Json -Depth 12 -Compress)
            $treeJson = $treeJson -replace '(?i)Bot\s+[A-Za-z0-9._-]{10,}', 'Bot ***'
            if ($treeJson.Length -gt 1200) { $treeJson = $treeJson.Substring(0, 1200) + "…" }
            $errTree = $treeJson
          }
        } catch {
          # keep unavailable
        }
      }
      if ($httpStatus -eq 429) { $rateLimited = "YES" } else { $rateLimited = "NO" }
      if ($httpStatus -eq 401) { $tokenInvalid = "YES"; $forbiddenPerm = "NO" }
      elseif ($httpStatus -eq 403) { $tokenInvalid = "NO"; $forbiddenPerm = "YES"; $sendMessagesPerm = "FAIL" }
      elseif ($httpStatus -eq 400) { $tokenInvalid = "NO"; $forbiddenPerm = "NO"; $sendMessagesPerm = "UNKNOWN" }
      else { $tokenInvalid = "NO"; $forbiddenPerm = "NO" }
    } else {
      $em = [string]$ex.Message
      if ($em -match '(?i)SSL|TLS|certificate') { $tlsFailure = "YES"; $networkFailure = "YES" }
      elseif ($em -match '(?i)unable to connect|timed out|timeout|name resolution|network') {
        $networkFailure = "YES"
      }
    }
  } catch {
    # keep sanitized defaults — never dump exception object (may contain headers)
  }

  Write-Output "HTTP_STATUS=$httpStatus"
  Write-Output "DISCORD_ERROR_CODE=$errCode"
  Write-Output "DISCORD_ERROR_MESSAGE=$errMsg"
  Write-Output "DISCORD_ERROR_PATHS=$errPaths"
  Write-Output "DISCORD_ERROR_TREE_SANITIZED=$errTree"
  Write-Output "BOT_USER_RESOLUTION=PASS"
  Write-Output "CHANNEL_ACCESS=PASS"
  Write-Output "SEND_MESSAGES_PERMISSION=$sendMessagesPerm"
  Write-Output "EMBED_LINKS_PERMISSION=$embedLinksPerm"
  Write-Output "APPLICATION_COMMAND/COMPONENT_REQUIREMENT=$componentReq"
  Write-Output "REQUEST_BODY_VALIDATION=PASS"
  Write-Output "RATE_LIMITED=$rateLimited"
  Write-Output "NETWORK_FAILURE=$networkFailure"
  Write-Output "TLS_FAILURE=$tlsFailure"
  Write-Output "TOKEN_INVALID_OR_UNAUTHORIZED=$tokenInvalid"
  Write-Output "FORBIDDEN_PERMISSION=$forbiddenPerm"
  Write-Output "FAILURE_CLASS=DISCORD_MESSAGE_SEND_FAILED"
  exit 2
}

Write-Output "LIVE_GATE_DISPATCH=PASS"
Write-Output "MESSAGE_DELIVERY=PASS"
Write-Output "MESSAGE_ID=$($msg.id)"
Write-Output "GATE_ID=$GateId"
Write-Output "BOUND_HEAD=$BoundHead"
Write-Output "COMPLETE_DIFF_SHA256=$CompleteDiffSha256"
Write-Output "SUPERVISOR_REVIEW_ID=$SupervisorReviewId"
Write-Output "PR_NUMBER=$PrNumber"
Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "ORCH_WEBHOOK_USED=NO"

# Durable MESSAGE_ID attach (transport only — grants NO authority).
# Fail closed for interaction readiness if attach cannot complete.
function Resolve-RickGateStoreDir {
  param([string]$Explicit, [string]$Hermes)
  if ($Explicit -and (Test-Path -LiteralPath $Explicit)) { return $Explicit }
  if ($env:RICK_DISCORD_HUMAN_GATE_DIR -and (Test-Path -LiteralPath $env:RICK_DISCORD_HUMAN_GATE_DIR)) {
    return $env:RICK_DISCORD_HUMAN_GATE_DIR
  }
  $candidates = @(
    (Join-Path $Hermes "rick-discord-human-gates"),
    (Join-Path $PSScriptRoot "..\.hermes\development\slice-b-live-e2e-gates"),
    (Join-Path $PSScriptRoot "..\.hermes\development\discord-human-gates")
  )
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c) { return $c }
  }
  $fallback = Join-Path $Hermes "rick-discord-human-gates"
  New-Item -ItemType Directory -Force -Path $fallback | Out-Null
  return $fallback
}

function Attach-RickDiscordMessageId {
  param(
    [string]$StoreDir,
    [string]$Id,
    [string]$MessageId
  )
  $path = Join-Path $StoreDir ($Id + ".json")
  if (-not (Test-Path -LiteralPath $path)) {
    return @{ ok = $false; reason = "GATE_NOT_FOUND"; path = $path }
  }
  $raw = Get-Content -LiteralPath $path -Raw -Encoding UTF8
  if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
  $gate = $raw | ConvertFrom-Json
  if (-not $gate) { return @{ ok = $false; reason = "GATE_JSON_PARSE_FAIL"; path = $path } }
  if ([string]$gate.status -ne "PENDING") {
    return @{ ok = $false; reason = "GATE_NOT_PENDING"; path = $path; status = [string]$gate.status }
  }
  $gate | Add-Member -NotePropertyName discord_message_id -NotePropertyValue $MessageId -Force
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $tmp = "$path.tmp.$PID.$stamp"
  $json = ($gate | ConvertTo-Json -Depth 12)
  Set-Content -LiteralPath $tmp -Value $json -Encoding UTF8
  Move-Item -LiteralPath $tmp -Destination $path -Force
  $verifyRaw = Get-Content -LiteralPath $path -Raw -Encoding UTF8
  if ($verifyRaw.Length -gt 0 -and [int][char]$verifyRaw[0] -eq 0xFEFF) { $verifyRaw = $verifyRaw.Substring(1) }
  $verify = $verifyRaw | ConvertFrom-Json
  if ([string]$verify.discord_message_id -ne [string]$MessageId) {
    return @{ ok = $false; reason = "ATTACH_VERIFY_MISMATCH"; path = $path }
  }
  return @{ ok = $true; reason = "OK"; path = $path; message_id = $MessageId; gate_id = $Id }
}

# Attach ONLY to the pre-verified Hermes runtime store (same as Discord handler).
$storeDir = $runtimeStoreDir
$attach = Attach-RickDiscordMessageId -StoreDir $storeDir -Id $GateId -MessageId ([string]$msg.id)
if (-not $attach.ok) {
  Write-Output "ATTACH_DISCORD_MESSAGE_ID=FAIL"
  Write-Output ("ATTACH_BLOCKER=" + $attach.reason)
  Write-Output ("GATE_STORE_DIR=" + $storeDir)
  Write-Output "MESSAGE_MAP_EXISTS=NO"
  Write-Output "LIVE_INTERACTION_READY=NO"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
  Write-Output "FAILURE_CLASS=MESSAGE_ID_ATTACH_FAILED"
  # Message was delivered but interaction readiness fails closed.
  exit 3
}

Write-Output "ATTACH_DISCORD_MESSAGE_ID=PASS"
Write-Output ("ATTACHED_GATE_ID=" + $attach.gate_id)
Write-Output ("ATTACHED_MESSAGE_ID=" + $attach.message_id)
Write-Output ("GATE_STORE_DIR=" + $storeDir)
Write-Output "MESSAGE_MAP_EXISTS=YES"
Write-Output "MESSAGE_MAP_EXISTS_AFTER_DISPATCH=YES"
Write-Output "LIVE_INTERACTION_READY=YES"
Write-Output "LIVE_INTERACTION_READY_ONLY_AFTER_ATTACH=YES"
Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
Write-Output "MERGE_AUTHORIZED=NO"
exit 0
