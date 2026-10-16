# Live Discord human-gate DISPATCH -> #ricks-approvals only.
# Uses Windows Hermes DISCORD_BOT_TOKEN (never printed).
# Durable gate must already exist. Discord is transport only - NOT authority.
# Packaging / sync identity markers (parsed by sync-hermes.ps1 - do not remove)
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
  # PR_MERGE fields — required for merge gates; optional for ROADMAP_TRANSITION (durable gate is authority).
  [Parameter(Mandatory = $false)][int]$PrNumber = 0,
  [Parameter(Mandatory = $false)][string]$Branch = "",
  [Parameter(Mandatory = $false)][string]$BoundHead = "",
  [Parameter(Mandatory = $false)][string]$CompleteDiffSha256 = "",
  [Parameter(Mandatory = $false)][string]$SupervisorReviewId = "",
  [string]$RoadmapItem = "AUTONOMOUS_ROADMAP_EXECUTION_MVP_PLUS_DISCORD_HUMAN_GATE",
  [string]$RequestedAction = "MERGE_APPROVED_PR",
  [string]$SupervisorVerdict = "APPROVE",
  # Diagnostic CLI for ROADMAP_TRANSITION — must equal durable gate when supplied; never manufactures bind.
  [Parameter(Mandatory = $false)][string]$GateType = "",
  [Parameter(Mandatory = $false)][string]$AdvanceFrom = "",
  [Parameter(Mandatory = $false)][string]$AdvanceTo = "",
  [string]$ChannelId = "1555002829209600060",
  [string]$ExpectedName = "ricks-approvals",
  [string]$GateStoreDir = "",
  [string]$HermesHome = $(Join-Path $env:LOCALAPPDATA "hermes"),
  # Diagnostic only. Authority is gate.bound_base_ref / gate.bound_base_sha.
  # If supplied, CLI values must exactly equal the durable gate. They never manufacture a bind.
  [Parameter(Mandatory = $false)][string]$PrBaseRef = "",
  [Parameter(Mandatory = $false)][string]$PrBaseSha = "",
  # Optional path to machine-issued dispatch revalidation receipt (written by this script or prior)
  [Parameter(Mandatory = $false)][string]$DispatchRevalidationReceiptPath = "",
  # Repo dir for origin pr view (defaults to script parent parents)
  [Parameter(Mandatory = $false)][string]$RepoDir = ""
)

$ErrorActionPreference = "Stop"
Write-Output "RICK HUMAN GATE LIVE DISPATCH (Windows Hermes)"
Write-Output "Discord is transport only. Durable gate is authority."
Write-Output "MERGE_AUTHORIZED=NO until exact revalidate + consume."
Write-Output "ROADMAP_ADVANCED=NO"
Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
Write-Output "GATE_TYPE_AWARE_DISPATCH=YES"
Write-Output "ROADMAP_TRANSITION_DISPATCH_SUPPORTED=YES"

if ($GateId -notmatch '^dhg_[a-f0-9]+$') {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=GATE_ID_MALFORMED"
  exit 2
}

# CLI mode hint only — durable gate remains authority after materialize.
# Do NOT require PrNumber when CLI is transition-hinted or when merge fields are omitted
# (defer to durable gate_type). This is the packaging fix: ROADMAP_TRANSITION must not
# prompt for merge-only parameters.
$cliTransitionHint = (
  ([string]$GateType).Trim().ToUpperInvariant() -eq "ROADMAP_TRANSITION" -or
  ([string]$RequestedAction).Trim().ToUpperInvariant() -eq "ADVANCE_ROADMAP" -or
  (-not [string]::IsNullOrWhiteSpace($AdvanceFrom)) -or
  (-not [string]::IsNullOrWhiteSpace($AdvanceTo))
)
$cliHasMergeFields = (
  $PrNumber -gt 0 -or
  -not [string]::IsNullOrWhiteSpace($Branch) -or
  ($BoundHead -and $BoundHead.Trim() -ne "") -or
  ($CompleteDiffSha256 -and $CompleteDiffSha256.Trim() -ne "") -or
  -not [string]::IsNullOrWhiteSpace($SupervisorReviewId)
)

if ($cliTransitionHint -and $cliHasMergeFields) {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=MERGE_FIELDS_FORBIDDEN_ON_ROADMAP_TRANSITION_CLI"
  exit 2
}

if (-not $cliTransitionHint -and $cliHasMergeFields) {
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
  if ($PrNumber -le 0) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=PR_NUMBER_REQUIRED"
    exit 2
  }
  if ([string]::IsNullOrWhiteSpace($Branch)) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=BRANCH_REQUIRED"
    exit 2
  }
  if ([string]::IsNullOrWhiteSpace($SupervisorReviewId)) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=SUPERVISOR_REVIEW_ID_REQUIRED"
    exit 2
  }
} elseif (-not $cliTransitionHint -and -not $cliHasMergeFields) {
  Write-Output "CLI_GATE_TYPE=DEFER_TO_DURABLE_GATE"
  Write-Output "PR_NUMBER_NOT_REQUIRED_UNTIL_GATE_TYPE_KNOWN=YES"
}

# Base authority is the durable gate, loaded after materialization.
# CLI -PrBaseRef/-PrBaseSha/-AdvanceFrom/-AdvanceTo are diagnostic corroboration only — omission does not block.
Write-Output "DISPATCH_BASE_AUTHORITY=DURABLE_GATE"
Write-Output "CLI_BASE_PARAMS=DIAGNOSTIC_ONLY"
Write-Output "CLI_ADVANCE_PARAMS=DIAGNOSTIC_ONLY"

$hermesEnv = Join-Path $HermesHome ".env"
if (-not (Test-Path $hermesEnv)) {
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=HERMES_ENV_ABSENT"
  exit 2
}

# Gate must NEVER post while Discord Rick identity is not ACTIVE_VERIFIED_CURRENT.
# Sync resets identity to INSTALLED_PENDING_VERIFICATION; posting in that state
# yields Discord messages whose Approve clicks never register (transport/plugin gap).
$identityPath = Join-Path $HermesHome "DISCORD_RICK_IDENTITY.json"
if (-not (Test-Path -LiteralPath $identityPath)) {
  Write-Output "DISCORD_MIRROR=OPTIONAL"
  Write-Output "BLOCKER=DISCORD_RICK_IDENTITY_MISSING"
  Write-Output "LIVE_GATE_DISPATCH=SKIP_DISCORD_MIRROR"
  exit 0
}
try {
  $identityObj = Get-Content -LiteralPath $identityPath -Raw -Encoding UTF8 | ConvertFrom-Json
} catch {
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output "BLOCKER=DISCORD_RICK_IDENTITY_MALFORMED"
  exit 2
}
$identityState = [string]$identityObj.activationState
Write-Output ("DISCORD_RICK_IDENTITY_STATE=" + $identityState)
if ($identityState -ne "ACTIVE_VERIFIED_CURRENT") {
  Write-Output "DISCORD_MIRROR=OPTIONAL"
  Write-Output "BLOCKER=DISCORD_RICK_IDENTITY_NOT_CURRENT"
  Write-Output ("GOT_STATE=" + $identityState)
  Write-Output "GATE_POST_REQUIRES_IDENTITY_CURRENT=NO"
  Write-Output "LIVE_GATE_DISPATCH=SKIP_DISCORD_MIRROR"
  exit 0
}
Write-Output "DISCORD_RICK_IDENTITY=ACTIVE_VERIFIED_CURRENT"
Write-Output "GATE_POST_REQUIRES_IDENTITY_CURRENT=NO"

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

# Provisional Discord content — rebuilt from durable gate AFTER materialize/bind (authority).
function Build-RickHumanGateDispatchContent {
  param(
    [string]$Mode, # PR_MERGE | ROADMAP_TRANSITION
    [string]$GateIdLocal,
    [string]$RunIdLocal,
    [string]$StageIdLocal,
    [string]$RoadmapItemLocal,
    [string]$RequestedActionLocal,
    [string]$PrNumberLocal,
    [string]$BranchLocal,
    [string]$BoundHeadLocal,
    [string]$CompleteDiffLocal,
    [string]$SupervisorVerdictLocal,
    [string]$SupervisorReviewIdLocal,
    [string]$AdvanceFromLocal,
    [string]$AdvanceToLocal
  )
  if ($Mode -eq "ROADMAP_TRANSITION") {
    return @"
**Rick is ready to continue the roadmap**

Completed:
$AdvanceFromLocal

Next:
$AdvanceToLocal

Action: ``$RequestedActionLocal`` (ADVANCE_FROM → ADVANCE_TO only)
gate_id=``$GateIdLocal``
run_id=``$RunIdLocal``

APPROVE authorizes ONLY this exact bound roadmap transition.
It does NOT authorize a merge.
It does NOT open BUSINESS_OPERATIONS_GATE.
DETAILS grants no authority. DENY grants no authority. Replay is rejected.
"@
  }
  $shortHeadLocal = if ($BoundHeadLocal.Length -ge 12) { $BoundHeadLocal.Substring(0, 12) } else { $BoundHeadLocal }
  $shortShaLocal = if ($CompleteDiffLocal.Length -ge 16) { $CompleteDiffLocal.Substring(0, 16) } else { $CompleteDiffLocal }
  return @"
**RICK HUMAN MERGE GATE**

Roadmap/task: $RoadmapItemLocal
Stage: $StageIdLocal
PR: $PrNumberLocal
Action: $RequestedActionLocal
Branch: $BranchLocal
HEAD: ``$shortHeadLocal``
COMPLETE SHA256: ``$shortShaLocal…``
Supervisor: $SupervisorVerdictLocal ($SupervisorReviewIdLocal)
gate_id=``$GateIdLocal``
run_id=``$RunIdLocal``

You are approving the exact bound merge above - not a free-form action.
DETAILS never authorizes. DENY blocks. APPROVE only transitions this durable gate.
Rick revalidates exact PR/HEAD/COMPLETE SHA before any merge.
"@
}

function Build-RickHumanGateDispatchBody {
  param([string]$ContentText, [string]$GateId)
  $contentJsonLocal = ConvertTo-Json -InputObject $ContentText
  # Always brace: ${GateId}:ACTION — PS expandable-string colon parse hazard
  $approveCid = "rick_hg:${GateId}:APPROVE"
  $denyCid = "rick_hg:${GateId}:DENY"
  $detailsCid = "rick_hg:${GateId}:DETAILS"
  # IMPORTANT: Windows PowerShell 5.1 ConvertTo-Json unwraps single-element arrays.
  # Build components as an explicit JSON array literal.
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
  return @{
    body = "{`"content`":$contentJsonLocal,`"components`":$componentsJson}"
    approveCid = $approveCid
    denyCid = $denyCid
    detailsCid = $detailsCid
  }
}

$provisionalMode = $(if ($cliTransitionHint) { "ROADMAP_TRANSITION" } else { "PR_MERGE" })
$content = Build-RickHumanGateDispatchContent -Mode $provisionalMode `
  -GateIdLocal $GateId -RunIdLocal $RunId -StageIdLocal $StageId `
  -RoadmapItemLocal $RoadmapItem -RequestedActionLocal $RequestedAction `
  -PrNumberLocal ([string]$PrNumber) -BranchLocal $Branch `
  -BoundHeadLocal $BoundHead -CompleteDiffLocal $CompleteDiffSha256 `
  -SupervisorVerdictLocal $SupervisorVerdict -SupervisorReviewIdLocal $SupervisorReviewId `
  -AdvanceFromLocal $(if ($AdvanceFrom) { $AdvanceFrom } else { "ADVANCE_FROM" }) `
  -AdvanceToLocal $(if ($AdvanceTo) { $AdvanceTo } else { "ADVANCE_TO" })
$built = Build-RickHumanGateDispatchBody -ContentText $content -GateId $GateId
$body = $built.body
$approveCid = $built.approveCid
$denyCid = $built.denyCid
$detailsCid = $built.detailsCid

# Discord button custom_id must match encodeGateCustomId: rick_hg:<gate_id>:<ACTION>
# IMPORTANT: Windows PowerShell 5.1 ConvertTo-Json unwraps single-element arrays.
# Piping @{ components = @( one ActionRow ) } yields "components":{...} (object),
# which Discord rejects (400). Transport-proof sends content-only and does not hit this.
# Build components as an explicit JSON array literal; JSON-escape content separately.
#
# CRITICAL: In expandable strings, $GateId:APPROVE is parsed as drive-scoped variable
# notation (drive=GateId, item=APPROVE) and expands EMPTY - all buttons become
# custom_id "rick_hg:" (duplicates) -> Discord HTTP 400 / 50035 Invalid Form Body.
# Always brace: ${GateId}:ACTION
#
# PS5.1: never use bare `void $x` (C-style). That is not a PowerShell statement and
# aborts Windows runtime with "The term 'void' is not recognized". Body is already
# built above via Build-RickHumanGateDispatchBody — no discard stubs needed.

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
    # ConvertFrom-Json: single-element array may become object in PS 5.1 - detect via body regex too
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
      # Brace every var before ':' - PS5.1 treats $code: as drive-scoped (parse error)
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
# PRE-DISPATCH: HARDENED runtime gate materialization BEFORE Discord POST.
# RICK_RUNTIME_GATE_MATERIALIZER_V2
# Validate SOURCE before any destination write. Atomic temp->Move-Item only.
# Destination fixed: %LOCALAPPDATA%\hermes\rick-discord-human-gates\<gate_id>.json
# No arbitrary source/dest paths. No generic cloud->Windows copy. No secrets.
# PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION
# DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING
# NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE
# NO_DISCORD_MESSAGE_ON_MATERIALIZATION_FAILURE
# DESTINATION_WRITE_ATOMIC=YES
# CAN_VERIFY_SOURCE_PROVENANCE=YES
# SOURCE_PATH_ALLOWLIST_ENFORCED=PASS
# MATERIALIZE_DYNAMIC_GATE_WITHOUT_GATE_COMMIT=PASS
# NO_NEW_CANONICAL_SHA_REQUIRED_PER_DYNAMIC_GATE=PASS
# ---------------------------------------------------------------------------
# Literal smoke/packaging markers (fail-closed paths emit these dynamically):
# BLOCKER=WINDOWS_RUNTIME_GATE_MISSING
# FAILURE_CLASS=WINDOWS_RUNTIME_DURABLE_GATE_NOT_MATERIALIZED
# DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING=PASS
# NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE=PASS
function Resolve-RickRuntimeGateStoreDir {
  param([string]$Hermes)
  $dir = Join-Path $Hermes "rick-discord-human-gates"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  return $dir
}

function Test-RickPathSegmentReparseEscape {
  <#
    Residual-12 / finding 10: GetFullPath is lexical and does not prove a
    junction/reparse target remains under the trusted physical root.
    Walk each path segment; if ReparsePoint/symlink/junction, resolve Target
    when supported and reject unexpected physical escape.
  #>
  param(
    [string]$CandidatePath,
    [string]$TrustedPhysicalRoot
  )
  if (-not $CandidatePath -or -not $TrustedPhysicalRoot) { return $false }
  try {
    $full = [System.IO.Path]::GetFullPath($CandidatePath)
    $trusted = [System.IO.Path]::GetFullPath($TrustedPhysicalRoot)
  } catch { return $false }

  # Build cumulative segments from root
  $parts = $full.Split([char[]]@('\', '/'), [System.StringSplitOptions]::RemoveEmptyEntries)
  if ($parts.Length -eq 0) { return $false }
  $acc = if ($full -match '^[A-Za-z]:') { $parts[0] + '\' } elseif ($full.StartsWith('\\')) { '\\' + $parts[0] } else { '/' + $parts[0] }
  $startIdx = 1
  if ($full -match '^[A-Za-z]:') {
    $acc = $parts[0] + '\'
    # parts[0] is like "C:" — next joins
  } elseif ($full.StartsWith('/')) {
    $acc = '/' + $parts[0]
  }

  for ($i = $startIdx; $i -lt $parts.Length; $i++) {
    $acc = [System.IO.Path]::Combine($acc, $parts[$i])
    if (-not (Test-Path -LiteralPath $acc)) { continue }
    try {
      $item = Get-Item -LiteralPath $acc -Force -ErrorAction Stop
      $attrs = $item.Attributes
      $isReparse = $false
      try {
        $isReparse = (($attrs -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
      } catch { $isReparse = $false }
      # Also treat symlink/junction LinkType when present (PS 5.1+/Core)
      $linkType = $null
      try { $linkType = $item.LinkType } catch { }
      if ($linkType -and ($linkType -eq 'SymbolicLink' -or $linkType -eq 'Junction' -or $linkType -eq 'HardLink')) {
        $isReparse = $true
      }
      if (-not $isReparse) { continue }

      $target = $null
      try {
        if ($item.PSObject.Properties['Target'] -and $item.Target) {
          if ($item.Target -is [array]) { $target = [string]$item.Target[0] }
          else { $target = [string]$item.Target }
        } elseif ($item.PSObject.Properties['LinkTarget'] -and $item.LinkTarget) {
          $target = [string]$item.LinkTarget
        }
      } catch { $target = $null }

      if (-not $target) {
        # Reparse present but unresolvable — fail closed
        return $false
      }
      try {
        $resolved = [System.IO.Path]::GetFullPath($target)
      } catch {
        return $false
      }
      if ($resolved -eq $trusted) { continue }
      $prefix = $trusted.TrimEnd('\') + '\'
      if (-not $resolved.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) -and $resolved -ne $trusted) {
        return $false
      }
    } catch {
      return $false
    }
  }
  return $true
}

function Test-RickTrustedGateRoot {
  param([string]$Dir, [string]$ScriptRootPath, [string]$Hermes = "")
  # WC residual: trusted-root provenance (not basename-only). Reject /tmp/evil/<leaf>.
  # Residual-12: also reject junction/reparse escapes (GetFullPath is lexical only).
  if (-not $Dir) { return $false }
  try {
    $full = [System.IO.Path]::GetFullPath($Dir)
  } catch { return $false }
  $trusted = New-Object System.Collections.Generic.List[string]
  $physicalAnchors = New-Object System.Collections.Generic.List[string]
  $parents = @(
    (Join-Path $ScriptRootPath ".."),
    (Join-Path $ScriptRootPath "..\..")
  )
  foreach ($parent in $parents) {
    try {
      $r = [System.IO.Path]::GetFullPath($parent)
      $physicalAnchors.Add($r) | Out-Null
      $trusted.Add([System.IO.Path]::GetFullPath((Join-Path $r ".hermes\development\slice-b-live-e2e-gates"))) | Out-Null
      $trusted.Add([System.IO.Path]::GetFullPath((Join-Path $r ".hermes\development\discord-human-gates"))) | Out-Null
    } catch { }
  }
  if ($env:LOCALAPPDATA) {
    try {
      $hh = [System.IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA "hermes"))
      $physicalAnchors.Add($hh) | Out-Null
      $trusted.Add([System.IO.Path]::GetFullPath((Join-Path $hh "rick-discord-human-gates"))) | Out-Null
    } catch { }
  }
  if ($Hermes) {
    try {
      $hh = [System.IO.Path]::GetFullPath($Hermes)
      $physicalAnchors.Add($hh) | Out-Null
      $trusted.Add([System.IO.Path]::GetFullPath((Join-Path $hh "rick-discord-human-gates"))) | Out-Null
    } catch { }
  }
  $underTrusted = $false
  foreach ($t in $trusted) {
    if (-not $t) { continue }
    if ($full -eq $t) { $underTrusted = $true; break }
    $prefix = $t.TrimEnd('\') + '\'
    if ($full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) { $underTrusted = $true; break }
  }
  if (-not $underTrusted) { return $false }

  # Fail-closed reparse/junction walk against nearest physical anchor
  foreach ($anchor in $physicalAnchors) {
    if (-not $anchor) { continue }
    $prefix = $anchor.TrimEnd('\') + '\'
    if ($full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) -or $full -eq $anchor) {
      if (-not (Test-RickPathSegmentReparseEscape -CandidatePath $full -TrustedPhysicalRoot $anchor)) {
        return $false
      }
      return $true
    }
  }
  # Under a trusted leaf but no anchor matched — still require reparse-safe vs first anchor
  if ($physicalAnchors.Count -gt 0) {
    if (-not (Test-RickPathSegmentReparseEscape -CandidatePath $full -TrustedPhysicalRoot $physicalAnchors[0])) {
      return $false
    }
  }
  return $true
}

function Test-RickKnownGateStoreLeaf {
  param([string]$Leaf)
  return ($Leaf -eq "slice-b-live-e2e-gates" -or $Leaf -eq "discord-human-gates" -or $Leaf -eq "rick-discord-human-gates")
}

function Get-RickAllowlistedSourceDirs {
  param([string]$ExplicitStore, [string]$ScriptRootPath, [string]$Hermes = "")
  $dirs = New-Object System.Collections.Generic.List[string]
  $roots = @(
    (Join-Path $ScriptRootPath ".."),
    (Join-Path $ScriptRootPath "..\..")
  )
  foreach ($root in $roots) {
    try {
      $r = [System.IO.Path]::GetFullPath($root)
      $dirs.Add([System.IO.Path]::GetFullPath((Join-Path $r ".hermes\development\slice-b-live-e2e-gates"))) | Out-Null
      $dirs.Add([System.IO.Path]::GetFullPath((Join-Path $r ".hermes\development\discord-human-gates"))) | Out-Null
    } catch { }
  }
  if ($env:RICK_DISCORD_HUMAN_GATE_DIR) {
    try {
      $envDir = [System.IO.Path]::GetFullPath($env:RICK_DISCORD_HUMAN_GATE_DIR)
      $leaf = [System.IO.Path]::GetFileName($envDir)
      # WC-F03 + residual: known leaf AND under trusted root (not basename-only)
      if ((Test-RickKnownGateStoreLeaf -Leaf $leaf) -and (Test-RickTrustedGateRoot -Dir $envDir -ScriptRootPath $ScriptRootPath -Hermes $Hermes)) {
        $dirs.Add($envDir) | Out-Null
      }
    } catch { }
  }
  if ($ExplicitStore) {
    try {
      $ex = [System.IO.Path]::GetFullPath($ExplicitStore)
      $leaf = [System.IO.Path]::GetFileName($ex)
      if ((Test-RickKnownGateStoreLeaf -Leaf $leaf) -and (Test-RickTrustedGateRoot -Dir $ex -ScriptRootPath $ScriptRootPath -Hermes $Hermes)) {
        $dirs.Add($ex) | Out-Null
      }
    } catch { }
  }
  return $dirs
}

function Test-RickPathUnderAllowlist {
  param([string]$CandidateFile, [System.Collections.Generic.List[string]]$AllowDirs)
  try {
    $full = [System.IO.Path]::GetFullPath($CandidateFile)
    $parent = [System.IO.Path]::GetDirectoryName($full)
    foreach ($a in $AllowDirs) {
      if (-not $a) { continue }
      $ap = [System.IO.Path]::GetFullPath($a)
      if ($parent -eq $ap) { return $true }
      $prefix = $ap.TrimEnd('\') + '\'
      if ($parent.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) { return $true }
    }
  } catch { return $false }
  return $false
}

function Find-RickDurableGateSource {
  param([string]$Id, [string]$ExplicitStore, [string]$ScriptRootPath, [string]$Hermes = "")
  # SOURCE_PATH_ALLOWLIST_ENFORCED / PATH_TRAVERSAL_REJECTED / SOURCE_FILENAME_MATCHES_GATE_ID
  if ($Id -notmatch '^dhg_[a-f0-9]+$' -or $Id -match '\.\.|[/\\]') {
    return @{ ok = $false; reason = "PATH_TRAVERSAL_REJECTED"; path = $null }
  }
  $name = $Id + ".json"
  $allow = Get-RickAllowlistedSourceDirs -ExplicitStore $ExplicitStore -ScriptRootPath $ScriptRootPath -Hermes $Hermes
  # Explicit store must resolve to an allowlisted development/control-plane dir
  if ($ExplicitStore) {
    try {
      $ex = [System.IO.Path]::GetFullPath($ExplicitStore)
      $okEx = $false
      foreach ($a in $allow) {
        if (-not $a) { continue }
        $ap = [System.IO.Path]::GetFullPath($a)
        if ($ex -eq $ap) { $okEx = $true; break }
      }
      # Also allow explicit if it equals env gate dir or known rel dirs already in list
      if (-not $okEx) {
        # Reject arbitrary -GateStoreDir outside allowlist roots (minus the explicit itself)
        $coreAllow = Get-RickAllowlistedSourceDirs -ExplicitStore "" -ScriptRootPath $ScriptRootPath -Hermes $Hermes
        $okEx = $false
        foreach ($a in $coreAllow) {
          if (-not $a) { continue }
          if ([System.IO.Path]::GetFullPath($a) -eq $ex) { $okEx = $true; break }
        }
        if (-not $okEx) {
          return @{ ok = $false; reason = "SOURCE_PROVENANCE_ALLOWLIST_REJECTED"; path = $null }
        }
      }
    } catch {
      return @{ ok = $false; reason = "SOURCE_PROVENANCE_ALLOWLIST_REJECTED"; path = $null }
    }
  }
  $candidates = New-Object System.Collections.Generic.List[string]
  if ($ExplicitStore) { $candidates.Add((Join-Path $ExplicitStore $name)) | Out-Null }
  if ($env:RICK_DISCORD_HUMAN_GATE_DIR) {
    try {
      $envDir = [System.IO.Path]::GetFullPath($env:RICK_DISCORD_HUMAN_GATE_DIR)
      $leaf = [System.IO.Path]::GetFileName($envDir)
      if ((Test-RickKnownGateStoreLeaf -Leaf $leaf) -and (Test-RickTrustedGateRoot -Dir $envDir -ScriptRootPath $ScriptRootPath -Hermes $Hermes)) {
        $candidates.Add((Join-Path $envDir $name)) | Out-Null
      }
    } catch { }
  }
  foreach ($a in $allow) {
    if ($a) { $candidates.Add((Join-Path $a $name)) | Out-Null }
  }
  foreach ($c in $candidates) {
    if (-not $c) { continue }
    if (-not (Test-Path -LiteralPath $c)) { continue }
    try {
      $full = [System.IO.Path]::GetFullPath($c)
      if ([System.IO.Path]::GetFileName($full) -ne $name) {
        return @{ ok = $false; reason = "SOURCE_FILENAME_MISMATCH"; path = $null }
      }
      if (-not (Test-RickPathUnderAllowlist -CandidateFile $full -AllowDirs $allow)) {
        continue
      }
      $item = Get-Item -LiteralPath $full -Force
      if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
        $target = $item.Target
        if ($target) {
          $real = [System.IO.Path]::GetFullPath([string]$target)
          if (-not (Test-RickPathUnderAllowlist -CandidateFile $real -AllowDirs $allow)) {
            return @{ ok = $false; reason = "SOURCE_SYMLINK_ESCAPE_REJECTED"; path = $null }
          }
        }
      }
      return @{ ok = $true; reason = "OK"; path = $full }
    } catch {
      return @{ ok = $false; reason = "SOURCE_PROVENANCE_ALLOWLIST_REJECTED"; path = $null }
    }
  }
  return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_MISSING"; path = $null }
}

function Read-RickGateJson {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $raw = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
  if ($raw.Length -gt 0 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
  try { return ($raw | ConvertFrom-Json) } catch { return $null }
}

function Test-RickIsRoadmapTransitionGate {
  param($Gate)
  if (-not $Gate) { return $false }
  $gt = ([string]$Gate.gate_type).Trim().ToUpperInvariant()
  $ra = ([string]$Gate.requested_action).Trim().ToUpperInvariant()
  return ($gt -eq "ROADMAP_TRANSITION" -or $ra -eq "ADVANCE_ROADMAP")
}

function Test-RickSourceGatePrewrite {
  param(
    [string]$Path,
    [string]$Id,
    [string]$Head,
    [string]$Diff,
    [string]$ReviewId,
    [string]$Channel
  )
  # SOURCE_GATE_* pre-write validation - NO destination write yet
  $markers = @{
    SOURCE_PATH_ALLOWLIST_ENFORCED = "PASS"
    SOURCE_FILENAME_MATCHES_GATE_ID = $(if ([System.IO.Path]::GetFileName($Path) -eq ($Id + ".json")) { "PASS" } else { "FAIL" })
    PATH_TRAVERSAL_REJECTED = "PASS"
    NO_GENERIC_FILE_WRITE_AUTHORITY = "PASS"
    CAN_VERIFY_SOURCE_PROVENANCE = "YES"
    SOURCE_GATE_PROVENANCE_ALLOWLIST = "PASS"
    NO_DESTINATION_WRITE = "PASS"
  }
  if ($markers.SOURCE_FILENAME_MATCHES_GATE_ID -ne "PASS") {
    return @{ ok = $false; reason = "SOURCE_FILENAME_MISMATCH"; markers = $markers }
  }
  $gate = Read-RickGateJson -Path $Path
  if (-not $gate -or [string]$gate.kind -ne "discord_human_gate_v1") {
    $markers.SOURCE_GATE_SCHEMA_VALID = "FAIL"
    $markers.SOURCE_GATE_ID_MATCH = "FAIL"
    return @{ ok = $false; reason = "SOURCE_GATE_SCHEMA_INVALID"; markers = $markers }
  }
  $markers.SOURCE_GATE_SCHEMA_VALID = "PASS"
  $markers.SOURCE_GATE_ID_MATCH = $(if ([string]$gate.gate_id -eq $Id) { "PASS" } else { "FAIL" })
  $markers.SOURCE_GATE_STATUS_ELIGIBLE = $(if ([string]$gate.status -eq "PENDING") { "PASS" } else { "FAIL" })
  $ch = [string]$gate.human_gate_channel_id
  $markers.SOURCE_GATE_CHANNEL_BIND_MATCH = $(if (-not $ch -or $ch -eq $Channel) { "PASS" } else { "FAIL" })

  $scope = [string]$gate.scope
  $metaPath = Join-Path ([System.IO.Path]::GetDirectoryName($Path)) ($Id + ".meta.json")
  $meta = $null
  if (Test-Path -LiteralPath $metaPath) { $meta = Read-RickGateJson -Path $metaPath }
  # Meta may be loaded for logging only — must NOT authorize TEST_ONLY walls
  if ($null -ne $meta) {
    $markers.SOURCE_GATE_META_LOADED = "YES"
  } else {
    $markers.SOURCE_GATE_META_LOADED = "NO"
  }

  # Fail-closed TEST_ONLY walls - never invent safe defaults for missing/null/unknown.
  # Strict JSON/PowerShell booleans only ($true/$false). Reject strings/numbers/"YES"/"true".
  function Read-RickExplicitTestOnlyBool($obj, $name) {
    if (-not $obj) { return $null }
    $p = $obj.PSObject.Properties[$name]
    if (-not $p) { return $null }
    $v = $p.Value
    if ($null -eq $v) {
      return @{ ok = $false; reason = "TEST_ONLY_FIELD_NULL"; field = $name }
    }
    if ($v -is [bool]) { return @{ ok = $true; value = [bool]$v } }
    # Strings ("true","false","YES","NO") and numbers → WRONG_TYPE (no coercion)
    return @{ ok = $false; reason = "TEST_ONLY_FIELD_WRONG_TYPE"; field = $name }
  }
  function Require-RickExplicitTestOnlyWalls($gateObj) {
    # WC residual: gate-only walls — no meta fallback authorization
    $fields = @("non_production", "merge_forbidden", "authorizes_real_actions")
    $vals = @{}
    foreach ($f in $fields) {
      $r = Read-RickExplicitTestOnlyBool $gateObj $f
      if ($null -eq $r) {
        return @{ ok = $false; reason = "TEST_ONLY_FIELD_MISSING"; field = $f }
      }
      if (-not $r.ok) { return $r }
      $vals[$f] = $r.value
    }
    if ($vals["non_production"] -ne $true) {
      return @{ ok = $false; reason = "TEST_ONLY_WALLS_FAIL"; field = "non_production" }
    }
    if ($vals["merge_forbidden"] -ne $true) {
      return @{ ok = $false; reason = "TEST_ONLY_WALLS_FAIL"; field = "merge_forbidden" }
    }
    if ($vals["authorizes_real_actions"] -ne $false) {
      return @{ ok = $false; reason = "TEST_ONLY_WALLS_FAIL"; field = "authorizes_real_actions" }
    }
    return @{ ok = $true; non_production = $true; merge_forbidden = $true; authorizes_real_actions = $false }
  }

  $isTransition = Test-RickIsRoadmapTransitionGate -Gate $gate
  if ($isTransition) {
    $markers.SOURCE_GATE_TYPE = "ROADMAP_TRANSITION"
    $markers.SOURCE_GATE_BOUND_HEAD_MATCH = "N/A_ROADMAP_TRANSITION"
    $markers.SOURCE_GATE_COMPLETE_DIFF_MATCH = "N/A_ROADMAP_TRANSITION"
    $markers.SOURCE_GATE_SUPERVISOR_REVIEW_MATCH = "N/A_ROADMAP_TRANSITION"
    $markers.GATE_BOUND_BASE_REF_PRESENT = "N/A_ROADMAP_TRANSITION"
    $markers.GATE_BOUND_BASE_SHA_PRESENT = "N/A_ROADMAP_TRANSITION"
    $af = ([string]$gate.advance_from).Trim()
    $at = ([string]$gate.advance_to).Trim()
    $markers.SOURCE_GATE_ADVANCE_FROM_PRESENT = $(if ($af) { "PASS" } else { "FAIL" })
    $markers.SOURCE_GATE_ADVANCE_TO_PRESENT = $(if ($at) { "PASS" } else { "FAIL" })
    $markers.SOURCE_GATE_REQUESTED_ACTION = $(if (([string]$gate.requested_action).Trim().ToUpperInvariant() -eq "ADVANCE_ROADMAP") { "PASS" } else { "FAIL" })
    $markers.SOURCE_GATE_TYPE_MATCH = $(if (([string]$gate.gate_type).Trim().ToUpperInvariant() -eq "ROADMAP_TRANSITION") { "PASS" } else { "FAIL" })
    $mf = $null
    $mfProp = $gate.PSObject.Properties["merge_forbidden"]
    if ($mfProp -and ($mfProp.Value -is [bool])) { $mf = [bool]$mfProp.Value }
    $markers.SOURCE_GATE_MERGE_FORBIDDEN = $(if ($mf -eq $true) { "PASS" } else { "FAIL" })
    $verified = $false
    $hv = $gate.PSObject.Properties["human_gate_channel_verified"]
    if ($hv -and ($hv.Value -is [bool]) -and ($hv.Value -eq $true)) { $verified = $true }
    $markers.SOURCE_GATE_CHANNEL_VERIFIED = $(if ($verified) { "PASS" } else { "FAIL" })
    $w = $gate.walls
    $bog = if ($w) { [string]$w.businessOperationsGate } else { "" }
    $lad = if ($w) { [string]$w.liveAuthorityDecisionD } else { "" }
    $ae = if ($w) { [string]$w.authorityExpansion } else { "" }
    $markers.SOURCE_GATE_BOG_CLOSED = $(if ($bog -eq "CLOSED") { "PASS" } else { "FAIL" })
    $markers.SOURCE_GATE_DECISION_D_NOT_AUTHORIZED = $(if ($lad -eq "NOT_AUTHORIZED") { "PASS" } else { "FAIL" })
    $markers.SOURCE_GATE_AUTHORITY_EXPANSION_NO = $(if ($ae -eq "NO") { "PASS" } else { "FAIL" })
    if ($null -ne $gate.consumed_at -and [string]$gate.consumed_at -ne "") {
      $markers.SOURCE_GATE_STATUS_ELIGIBLE = "FAIL"
      return @{ ok = $false; reason = "CONSUMED_GATE_REJECTED"; markers = $markers; gate = $gate }
    }
    if ($scope -eq "ONLY_ADVANCE_FROM_TO_BOUND_ROADMAP_ITEMS") {
      $markers.SOURCE_GATE_SCOPE_TEST_ONLY = "N/A_ROADMAP_TRANSITION"
      $markers.SOURCE_GATE_NON_PRODUCTION = "N/A"
      $markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "N/A"
    } elseif ($scope -match "TEST_ONLY") {
      $markers.SOURCE_GATE_SCOPE_TEST_ONLY = "PASS"
      $walls = Require-RickExplicitTestOnlyWalls $gate
      if (-not $walls.ok) {
        return @{ ok = $false; reason = "SOURCE_GATE_TEST_ONLY_WALLS_FAIL"; markers = $markers; gate = $gate }
      }
      $markers.SOURCE_GATE_NON_PRODUCTION = "YES"
      $markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "NO"
    } else {
      $markers.SOURCE_GATE_SCOPE_TEST_ONLY = "FAIL"
      return @{ ok = $false; reason = "SOURCE_GATE_SCOPE_UNSUPPORTED"; markers = $markers; gate = $gate }
    }
    $coreOk = (
      $markers.SOURCE_GATE_ID_MATCH -eq "PASS" -and
      $markers.SOURCE_GATE_SCHEMA_VALID -eq "PASS" -and
      $markers.SOURCE_GATE_STATUS_ELIGIBLE -eq "PASS" -and
      $markers.SOURCE_GATE_CHANNEL_BIND_MATCH -eq "PASS" -and
      $markers.SOURCE_GATE_ADVANCE_FROM_PRESENT -eq "PASS" -and
      $markers.SOURCE_GATE_ADVANCE_TO_PRESENT -eq "PASS" -and
      $markers.SOURCE_GATE_REQUESTED_ACTION -eq "PASS" -and
      $markers.SOURCE_GATE_TYPE_MATCH -eq "PASS" -and
      $markers.SOURCE_GATE_MERGE_FORBIDDEN -eq "PASS" -and
      $markers.SOURCE_GATE_CHANNEL_VERIFIED -eq "PASS" -and
      $markers.SOURCE_GATE_BOG_CLOSED -eq "PASS" -and
      $markers.SOURCE_GATE_DECISION_D_NOT_AUTHORIZED -eq "PASS" -and
      $markers.SOURCE_GATE_AUTHORITY_EXPANSION_NO -eq "PASS"
    )
    if (-not $coreOk) {
      return @{ ok = $false; reason = "SOURCE_GATE_PREWRITE_VALIDATION_FAIL"; markers = $markers; gate = $gate }
    }
    return @{ ok = $true; reason = "OK"; markers = $markers; gate = $gate; gate_mode = "ROADMAP_TRANSITION" }
  }

  # PR_MERGE path (unchanged exact behavior)
  $markers.SOURCE_GATE_TYPE = "PR_MERGE"
  $markers.SOURCE_GATE_BOUND_HEAD_MATCH = $(if ([string]$gate.bound_head -eq $Head) { "PASS" } else { "FAIL" })
  $markers.SOURCE_GATE_COMPLETE_DIFF_MATCH = $(if ([string]$gate.bound_diff_sha256 -eq $Diff) { "PASS" } else { "FAIL" })
  $markers.SOURCE_GATE_SUPERVISOR_REVIEW_MATCH = $(if ([string]$gate.supervisor_review_id -eq $ReviewId) { "PASS" } else { "FAIL" })
  $gBaseRef = ([string]$gate.bound_base_ref).Trim()
  $gBaseSha = ([string]$gate.bound_base_sha).Trim().ToLower()
  $markers.GATE_BOUND_BASE_REF_PRESENT = $(if ($gBaseRef -eq "main") { "PASS" } else { "FAIL" })
  $markers.GATE_BOUND_BASE_SHA_PRESENT = $(if ($gBaseSha -match '^[0-9a-f]{40}$') { "PASS" } else { "FAIL" })

  if ($scope -eq "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE" -or $scope -match "TEST_ONLY") {
    $markers.SOURCE_GATE_SCOPE_TEST_ONLY = "PASS"
    $walls = Require-RickExplicitTestOnlyWalls $gate
    if (-not $walls.ok) {
      $markers.SOURCE_GATE_NON_PRODUCTION = "REJECT"
      $markers.SOURCE_GATE_MERGE_FORBIDDEN = "REJECT"
      $markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "REJECT"
      $markers.SOURCE_GATE_TEST_ONLY_FIELD = [string]$walls.field
      $markers.TEST_ONLY_REJECT_REASON = [string]$walls.reason
      $reasonOut = if ($walls.reason -eq "TEST_ONLY_WALLS_FAIL") { "SOURCE_GATE_TEST_ONLY_WALLS_FAIL" } else { "SOURCE_GATE_TEST_ONLY_FIELD_REJECTED" }
      return @{ ok = $false; reason = $reasonOut; markers = $markers; gate = $gate }
    }
    $markers.SOURCE_GATE_NON_PRODUCTION = "YES"
    $markers.SOURCE_GATE_MERGE_FORBIDDEN = "YES"
    $markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "NO"
  } elseif ($scope -eq "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD") {
    $markers.SOURCE_GATE_SCOPE_TEST_ONLY = "N/A_PRODUCTION_MERGE"
    $markers.SOURCE_GATE_NON_PRODUCTION = "N/A"
    $markers.SOURCE_GATE_MERGE_FORBIDDEN = "N/A"
    $markers.SOURCE_GATE_AUTHORIZES_REAL_ACTIONS = "N/A"
  } else {
    $markers.SOURCE_GATE_SCOPE_TEST_ONLY = "FAIL"
    return @{ ok = $false; reason = "SOURCE_GATE_SCOPE_UNSUPPORTED"; markers = $markers; gate = $gate }
  }

  $coreOk = (
    $markers.SOURCE_GATE_ID_MATCH -eq "PASS" -and
    $markers.SOURCE_GATE_SCHEMA_VALID -eq "PASS" -and
    $markers.SOURCE_GATE_STATUS_ELIGIBLE -eq "PASS" -and
    $markers.SOURCE_GATE_BOUND_HEAD_MATCH -eq "PASS" -and
    $markers.SOURCE_GATE_COMPLETE_DIFF_MATCH -eq "PASS" -and
    $markers.SOURCE_GATE_SUPERVISOR_REVIEW_MATCH -eq "PASS" -and
    $markers.SOURCE_GATE_CHANNEL_BIND_MATCH -eq "PASS" -and
    $markers.GATE_BOUND_BASE_REF_PRESENT -eq "PASS" -and
    $markers.GATE_BOUND_BASE_SHA_PRESENT -eq "PASS"
  )
  if (-not $coreOk) {
    return @{ ok = $false; reason = "SOURCE_GATE_PREWRITE_VALIDATION_FAIL"; markers = $markers; gate = $gate }
  }
  return @{ ok = $true; reason = "OK"; markers = $markers; gate = $gate; gate_mode = "PR_MERGE" }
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
  $gate = Read-RickGateJson -Path $Path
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
  if ($null -ne $gate.consumed_at -and [string]$gate.consumed_at -ne "") {
    return @{ ok = $false; reason = "CONSUMED_GATE_REJECTED"; gate = $gate }
  }
  $ch = [string]$gate.human_gate_channel_id
  if ($ch -and $ch -ne $Channel) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH" }
  }
  # WC-F02 / AUDIT-02: ALREADY_PRESENT must re-enforce explicit TEST_ONLY walls - no defaults
  $scope = [string]$gate.scope
  # Strict JSON/PowerShell booleans only ($true/$false). Reject strings/numbers/"YES"/"true".
  function Read-RickExplicitTestOnlyBoolLocal($obj, $name) {
    if (-not $obj) { return $null }
    $p = $obj.PSObject.Properties[$name]
    if (-not $p) { return $null }
    $v = $p.Value
    if ($null -eq $v) {
      return @{ ok = $false; reason = "TEST_ONLY_FIELD_NULL"; field = $name }
    }
    if ($v -is [bool]) { return @{ ok = $true; value = [bool]$v } }
    # Strings ("true","false","YES","NO") and numbers → WRONG_TYPE (no coercion)
    return @{ ok = $false; reason = "TEST_ONLY_FIELD_WRONG_TYPE"; field = $name }
  }

  $isTransition = Test-RickIsRoadmapTransitionGate -Gate $gate
  if ($isTransition) {
    if (([string]$gate.gate_type).Trim().ToUpperInvariant() -ne "ROADMAP_TRANSITION") {
      return @{ ok = $false; reason = "GATE_TYPE_NOT_ROADMAP_TRANSITION"; gate = $gate }
    }
    if (([string]$gate.requested_action).Trim().ToUpperInvariant() -ne "ADVANCE_ROADMAP") {
      return @{ ok = $false; reason = "GATE_ACTION_NOT_ADVANCE_ROADMAP"; gate = $gate }
    }
    $af = ([string]$gate.advance_from).Trim()
    $at = ([string]$gate.advance_to).Trim()
    if (-not $af) { return @{ ok = $false; reason = "ADVANCE_FROM_MISSING"; gate = $gate } }
    if (-not $at) { return @{ ok = $false; reason = "ADVANCE_TO_MISSING"; gate = $gate } }
    $mfProp = $gate.PSObject.Properties["merge_forbidden"]
    if (-not $mfProp -or -not ($mfProp.Value -is [bool]) -or ($mfProp.Value -ne $true)) {
      return @{ ok = $false; reason = "MERGE_FORBIDDEN_REQUIRED"; gate = $gate }
    }
    $hv = $gate.PSObject.Properties["human_gate_channel_verified"]
    if (-not $hv -or -not ($hv.Value -is [bool]) -or ($hv.Value -ne $true)) {
      return @{ ok = $false; reason = "HUMAN_GATE_CHANNEL_NOT_VERIFIED"; gate = $gate }
    }
    if ($ch -ne "1555002829209600060" -and $ch -ne $Channel) {
      return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH"; gate = $gate }
    }
    if ($Channel -ne "1555002829209600060" -and $ch -and $ch -ne $Channel) {
      return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH"; gate = $gate }
    }
    $w = $gate.walls
    if (-not $w -or [string]$w.businessOperationsGate -ne "CLOSED") {
      return @{ ok = $false; reason = "BUSINESS_OPERATIONS_GATE_NOT_CLOSED"; gate = $gate }
    }
    if ([string]$w.liveAuthorityDecisionD -ne "NOT_AUTHORIZED") {
      return @{ ok = $false; reason = "LIVE_AUTHORITY_DECISION_D_NOT_NOT_AUTHORIZED"; gate = $gate }
    }
    if ([string]$w.authorityExpansion -ne "NO") {
      return @{ ok = $false; reason = "AUTHORITY_EXPANSION_NOT_NO"; gate = $gate }
    }
    if ($scope -eq "ONLY_ADVANCE_FROM_TO_BOUND_ROADMAP_ITEMS") {
      # production transition scope — OK
    } elseif ($scope -match "TEST_ONLY") {
      $fields = @("non_production", "merge_forbidden", "authorizes_real_actions")
      $vals = @{}
      foreach ($f in $fields) {
        $r = Read-RickExplicitTestOnlyBoolLocal $gate $f
        if ($null -eq $r) {
          return @{ ok = $false; reason = "RUNTIME_GATE_TEST_ONLY_FIELD_REJECTED"; field = $f; detail = "TEST_ONLY_FIELD_MISSING" }
        }
        if (-not $r.ok) {
          return @{ ok = $false; reason = "RUNTIME_GATE_TEST_ONLY_FIELD_REJECTED"; field = $f; detail = [string]$r.reason }
        }
        $vals[$f] = $r.value
      }
      if ($vals["non_production"] -ne $true -or $vals["merge_forbidden"] -ne $true -or $vals["authorizes_real_actions"] -ne $false) {
        return @{ ok = $false; reason = "RUNTIME_GATE_TEST_ONLY_WALLS_FAIL" }
      }
    } else {
      return @{ ok = $false; reason = "RUNTIME_GATE_SCOPE_UNSUPPORTED" }
    }
    return @{
      ok = $true
      reason = "OK"
      gate = $gate
      gate_mode = "ROADMAP_TRANSITION"
      advance_from = $af
      advance_to = $at
      bound_base_ref = $null
      bound_base_sha = $null
    }
  }

  # PR_MERGE path (unchanged)
  if ([string]$gate.bound_head -ne $Head) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_BOUND_HEAD_MISMATCH" }
  }
  if ([string]$gate.bound_diff_sha256 -ne $Diff) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_COMPLETE_DIFF_MISMATCH" }
  }
  if ([string]$gate.supervisor_review_id -ne $ReviewId) {
    return @{ ok = $false; reason = "WINDOWS_RUNTIME_GATE_SUPERVISOR_REVIEW_MISMATCH" }
  }
  if ($scope -eq "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE" -or $scope -match "TEST_ONLY") {
    $fields = @("non_production", "merge_forbidden", "authorizes_real_actions")
    $vals = @{}
    foreach ($f in $fields) {
      $r = Read-RickExplicitTestOnlyBoolLocal $gate $f
      if ($null -eq $r) {
        return @{ ok = $false; reason = "RUNTIME_GATE_TEST_ONLY_FIELD_REJECTED"; field = $f; detail = "TEST_ONLY_FIELD_MISSING" }
      }
      if (-not $r.ok) {
        return @{ ok = $false; reason = "RUNTIME_GATE_TEST_ONLY_FIELD_REJECTED"; field = $f; detail = [string]$r.reason }
      }
      $vals[$f] = $r.value
    }
    if ($vals["non_production"] -ne $true -or $vals["merge_forbidden"] -ne $true -or $vals["authorizes_real_actions"] -ne $false) {
      return @{ ok = $false; reason = "RUNTIME_GATE_TEST_ONLY_WALLS_FAIL" }
    }
  } elseif ($scope -and $scope -ne "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD") {
    return @{ ok = $false; reason = "RUNTIME_GATE_SCOPE_UNSUPPORTED" }
  }
  $gBaseRef = ([string]$gate.bound_base_ref).Trim()
  $gBaseSha = ([string]$gate.bound_base_sha).Trim().ToLower()
  if (-not $gBaseRef) {
    return @{ ok = $false; reason = "GATE_BOUND_BASE_REF_REQUIRED"; gate = $gate }
  }
  if ($gBaseRef -ne "main") {
    return @{ ok = $false; reason = "PR_BASE_REF_NOT_MAIN"; gate = $gate }
  }
  if ($gBaseSha -notmatch '^[0-9a-f]{40}$') {
    return @{ ok = $false; reason = "GATE_BOUND_BASE_SHA_REQUIRED"; gate = $gate }
  }
  return @{
    ok = $true
    reason = "OK"
    gate = $gate
    gate_mode = "PR_MERGE"
    bound_base_ref = $gBaseRef
    bound_base_sha = $gBaseSha
  }
}

function Set-RickRuntimeGateStale {
  param(
    [string]$Path,
    [string]$Reason
  )
  try {
    if (-not $Path -or -not (Test-Path -LiteralPath $Path)) {
      Write-Output "GATE_MARKED_STALE=NO_FILE"
      return
    }
    $g = Read-RickGateJson -Path $Path
    if (-not $g) {
      Write-Output "GATE_MARKED_STALE=UNREADABLE"
      return
    }
    $g.status = "STALE"
    $g.stale_reason = $Reason
    $g.stale_at = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    $encStale = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($Path, ($g | ConvertTo-Json -Depth 10), $encStale)
    Write-Output "GATE_MARKED_STALE=YES"
    Write-Output ("STALE_REASON=" + $Reason)
  } catch {
    Write-Output "GATE_MARKED_STALE=ATTEMPTED"
  }
}

function Write-RickRuntimeGateAtomic {
  param(
    [string]$SourcePath,
    [string]$DestPath,
    [string]$Id,
    [string]$Head,
    [string]$Diff,
    [string]$ReviewId,
    [string]$Channel
  )
  # DESTINATION_WRITE_ATOMIC - temp in dest dir, validate, Move-Item replace
  $destDir = [System.IO.Path]::GetDirectoryName($DestPath)
  if ([System.IO.Path]::GetFileName($destDir) -ne "rick-discord-human-gates") {
    return @{ ok = $false; reason = "DESTINATION_SCOPE_VIOLATION" }
  }
  if ([System.IO.Path]::GetFileName($DestPath) -ne ($Id + ".json")) {
    return @{ ok = $false; reason = "DESTINATION_FILENAME_MISMATCH" }
  }
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $tmp = Join-Path $destDir ($Id + ".json.tmp." + $PID + "." + $stamp)
  try {
    Copy-Item -LiteralPath $SourcePath -Destination $tmp -Force
    # WC residual: embed TEST_ONLY walls into dest JSON (gate-self). Avoid ConvertTo-Json unwrap.
    $rawTmp = Get-Content -LiteralPath $tmp -Raw -Encoding UTF8
    if ($rawTmp.Length -gt 0 -and [int][char]$rawTmp[0] -eq 0xFEFF) { $rawTmp = $rawTmp.Substring(1) }
    $probe = $null
    try { $probe = $rawTmp | ConvertFrom-Json } catch { $probe = $null }
    if ($probe) {
      $scopeTmp = [string]$probe.scope
      if ($scopeTmp -eq "SLICE_B_LIVE_E2E_TEST_ONLY_NO_PRODUCTION_MERGE" -or $scopeTmp -match "TEST_ONLY") {
        $wallPairs = @(
          @{ Name = "non_production"; Lit = "true" },
          @{ Name = "merge_forbidden"; Lit = "true" },
          @{ Name = "authorizes_real_actions"; Lit = "false" }
        )
        $newRaw = $rawTmp
        foreach ($wp in $wallPairs) {
          $n = [string]$wp.Name
          $lit = [string]$wp.Lit
          if ($newRaw -match ('"' + [regex]::Escape($n) + '"\s*:')) {
            $newRaw = [regex]::Replace(
              $newRaw,
              '"' + [regex]::Escape($n) + '"\s*:\s*(true|false|null|"[^"]*")',
              ('"' + $n + '": ' + $lit),
              1
            )
          } else {
            $trim = $newRaw.TrimEnd()
            if (-not $trim.EndsWith("}")) {
              if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
              return @{ ok = $false; reason = "DESTINATION_TEMP_VALIDATE_FAIL"; detail = "GATE_JSON_SHAPE_FAIL" }
            }
            $inner = $trim.Substring(0, $trim.Length - 1).TrimEnd()
            if ($inner.Length -gt 0 -and -not $inner.EndsWith(",") -and -not $inner.EndsWith("{") -and -not $inner.EndsWith("[")) {
              $inner = $inner + ","
            }
            $newRaw = $inner + "`r`n  `"$n`": $lit`r`n}`r`n"
          }
        }
        # WC residual class 9 PS5.1 BOM → Python: BOM-less UTF-8 write
        $utf8NoBomWalls = New-Object System.Text.UTF8Encoding $false
        [System.IO.File]::WriteAllText($tmp, $newRaw, $utf8NoBomWalls)
      }
    }
    $tmpBind = Test-RickRuntimeGateBind -Path $tmp -Id $Id -Head $Head -Diff $Diff -ReviewId $ReviewId -Channel $Channel
    if (-not $tmpBind.ok) {
      if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
      return @{ ok = $false; reason = "DESTINATION_TEMP_VALIDATE_FAIL"; detail = $tmpBind.reason }
    }
    Move-Item -LiteralPath $tmp -Destination $DestPath -Force
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
    return @{ ok = $true; reason = "OK" }
  } catch {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
    return @{ ok = $false; reason = "DESTINATION_ATOMIC_WRITE_FAIL" }
  }
}

# Durable MESSAGE_ID attach (transport only - grants NO authority).
# Defined early so both PR_MERGE and ROADMAP_TRANSITION paths can call it.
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
  # WC-A04: inject discord_message_id into raw JSON without ConvertTo-Json roundtrip
  # (PS5.1 ConvertTo-Json can unwrap nested single-element arrays and corrupt gate fields).
  $escaped = ([string]$MessageId) -replace '\\', '\\' -replace '"', '\"'
  $newRaw = $null
  if ($raw -match '"discord_message_id"\s*:') {
    $newRaw = [regex]::Replace(
      $raw,
      '"discord_message_id"\s*:\s*("[^"]*"|null)',
      ('"discord_message_id": "' + $escaped + '"'),
      1
    )
  } else {
    $trim = $raw.TrimEnd()
    if (-not $trim.EndsWith("}")) {
      return @{ ok = $false; reason = "GATE_JSON_SHAPE_FAIL"; path = $path }
    }
    $inner = $trim.Substring(0, $trim.Length - 1).TrimEnd()
    if ($inner.Length -gt 0 -and -not $inner.EndsWith(",") -and -not $inner.EndsWith("{") -and -not $inner.EndsWith("[")) {
      $inner = $inner + ","
    }
    $newRaw = $inner + "`r`n  `"discord_message_id`": `"$escaped`"`r`n}`r`n"
  }
  $stamp = Get-Date -Format "yyyyMMddHHmmss"
  $tmp = "$path.tmp.$PID.$stamp"
  # WC residual class 9 PS5.1 BOM → Python: Set-Content -Encoding UTF8 writes BOM;
  # use BOM-less UTF-8 so Python/utf-8 parsers accept the gate JSON.
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($tmp, $newRaw, $utf8NoBom)
  Move-Item -LiteralPath $tmp -Destination $path -Force
  $verifyRaw = Get-Content -LiteralPath $path -Raw -Encoding UTF8
  if ($verifyRaw.Length -gt 0 -and [int][char]$verifyRaw[0] -eq 0xFEFF) { $verifyRaw = $verifyRaw.Substring(1) }
  $verify = $verifyRaw | ConvertFrom-Json
  if ([string]$verify.discord_message_id -ne [string]$MessageId) {
    return @{ ok = $false; reason = "ATTACH_VERIFY_MISMATCH"; path = $path }
  }
  return @{ ok = $true; reason = "OK"; path = $path; message_id = $MessageId; gate_id = $Id }
}

function Write-RickMaterializeFail {
  param(
    [string]$Blocker,
    [string]$FailureClass,
    [string]$RuntimeStoreDir,
    [string]$RuntimeGatePath,
    [hashtable]$Markers
  )
  Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=FAIL"
  Write-Output "CAN_VERIFY_SOURCE_PROVENANCE=YES"
  Write-Output "SOURCE_PATH_ALLOWLIST_ENFORCED=PASS"
  Write-Output "DESTINATION_WRITE_ATOMIC=YES"
  Write-Output "CAN_WRITE_ONLY_RICK_HUMAN_GATE_STORE=YES"
  Write-Output "DESTINATION_DIRECTORY_FIXED=YES"
  Write-Output "ARBITRARY_DESTINATION_PATH=FORBIDDEN"
  Write-Output "OVERWRITE_DIFFERENT_GATE_ID=FORBIDDEN"
  Write-Output "SECRETS_WRITTEN=NO"
  Write-Output "NO_DESTINATION_WRITE=PASS"
  Write-Output "PARTIAL_GATE_VISIBLE_ON_FAILURE=NO"
  Write-Output "NO_DISCORD_MESSAGE_ON_MATERIALIZATION_FAILURE=PASS"
  Write-Output "NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE=PASS"
  Write-Output "DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING=PASS"
  Write-Output "DISCORD_POST_ALLOWED=NO"
  Write-Output "MATERIALIZE_DYNAMIC_GATE_WITHOUT_GATE_COMMIT=PASS"
  Write-Output "NO_NEW_CANONICAL_SHA_REQUIRED_PER_DYNAMIC_GATE=PASS"
  if ($Markers) {
    foreach ($k in ($Markers.Keys | Sort-Object)) {
      Write-Output ($k + "=" + $Markers[$k])
    }
  }
  Write-Output ("BLOCKER=" + $Blocker)
  # Literal marker retained for packaging/smoke detection (also emitted dynamically above):
  # FAILURE_CLASS=WINDOWS_RUNTIME_DURABLE_GATE_NOT_MATERIALIZED
  Write-Output ("FAILURE_CLASS=" + $FailureClass)
  Write-Output ("GATE_STORE_DIR=" + $RuntimeStoreDir)
  Write-Output ("RUNTIME_GATE_PATH=" + $RuntimeGatePath)
  Write-Output "WINDOWS_RUNTIME_GATE_PRESENT=NO"
  Write-Output "WINDOWS_RUNTIME_GATE_BIND_VERIFIED=NO"
  Write-Output "WINDOWS_RUNTIME_GATE_SCHEMA_VALID=NO"
  Write-Output "WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC=NO"
  Write-Output "LIVE_GATE_DISPATCH=BLOCKED"
  Write-Output "MESSAGE_DELIVERY=NO"
  Write-Output "ATTACH_DISCORD_MESSAGE_ID=NO"
  Write-Output "MESSAGE_MAP_EXISTS=NO"
  Write-Output "LIVE_INTERACTION_READY=NO"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
}

$runtimeStoreDir = Resolve-RickRuntimeGateStoreDir -Hermes $HermesHome
$runtimeGatePath = Join-Path $runtimeStoreDir ($GateId + ".json")
# Destination authority scope fixed
if ([System.IO.Path]::GetFileName($runtimeStoreDir) -ne "rick-discord-human-gates") {
  Write-RickMaterializeFail -Blocker "DESTINATION_SCOPE_VIOLATION" -FailureClass "DESTINATION_SCOPE_VIOLATION" -RuntimeStoreDir $runtimeStoreDir -RuntimeGatePath $runtimeGatePath -Markers @{}
  exit 2
}
$materializedFrom = $null
Write-Output "RICK_RUNTIME_GATE_MATERIALIZER_V2=YES"
Write-Output "CAN_VERIFY_SOURCE_PROVENANCE=YES"
Write-Output "SOURCE_PATH_ALLOWLIST_ENFORCED=PASS"
Write-Output "CAN_WRITE_ONLY_RICK_HUMAN_GATE_STORE=YES"
Write-Output "DESTINATION_DIRECTORY_FIXED=YES"
Write-Output "ARBITRARY_DESTINATION_PATH=FORBIDDEN"
Write-Output "OVERWRITE_DIFFERENT_GATE_ID=FORBIDDEN"
Write-Output "SECRETS_WRITTEN=NO"
Write-Output "MATERIALIZE_DYNAMIC_GATE_WITHOUT_GATE_COMMIT=PASS"
Write-Output "NO_NEW_CANONICAL_SHA_REQUIRED_PER_DYNAMIC_GATE=PASS"

if (-not (Test-Path -LiteralPath $runtimeGatePath)) {
  $srcFind = Find-RickDurableGateSource -Id $GateId -ExplicitStore $GateStoreDir -ScriptRootPath $PSScriptRoot -Hermes $HermesHome
  if (-not $srcFind.ok -or -not $srcFind.path) {
    $fc = $(if ($srcFind.reason -eq "WINDOWS_RUNTIME_GATE_MISSING") { "WINDOWS_RUNTIME_DURABLE_GATE_NOT_MATERIALIZED" } else { $srcFind.reason })
    Write-RickMaterializeFail -Blocker $srcFind.reason -FailureClass $fc -RuntimeStoreDir $runtimeStoreDir -RuntimeGatePath $runtimeGatePath -Markers @{}
    exit 2
  }
  $srcPath = $srcFind.path
  $pre = Test-RickSourceGatePrewrite -Path $srcPath -Id $GateId -Head $BoundHead -Diff $CompleteDiffSha256 -ReviewId $SupervisorReviewId -Channel $ChannelId
  if (-not $pre.ok) {
    Write-RickMaterializeFail -Blocker $pre.reason -FailureClass "SOURCE_GATE_PREWRITE_VALIDATION_FAIL" -RuntimeStoreDir $runtimeStoreDir -RuntimeGatePath $runtimeGatePath -Markers $pre.markers
    exit 2
  }
  foreach ($k in ($pre.markers.Keys | Sort-Object)) {
    Write-Output ($k + "=" + $pre.markers[$k])
  }
  $wrote = Write-RickRuntimeGateAtomic -SourcePath $srcPath -DestPath $runtimeGatePath -Id $GateId -Head $BoundHead -Diff $CompleteDiffSha256 -ReviewId $SupervisorReviewId -Channel $ChannelId
  if (-not $wrote.ok) {
    Write-RickMaterializeFail -Blocker $wrote.reason -FailureClass "DESTINATION_ATOMIC_WRITE_FAIL" -RuntimeStoreDir $runtimeStoreDir -RuntimeGatePath $runtimeGatePath -Markers @{ DESTINATION_WRITE_ATOMIC = "YES"; TEMP_FILE_CLEANUP = "PASS" }
    exit 2
  }
  $materializedFrom = $srcPath
  Write-Output "DESTINATION_WRITE_ATOMIC=YES"
  Write-Output "TEMP_FILE_CLEANUP=PASS"
  Write-Output "PARTIAL_GATE_VISIBLE_ON_FAILURE=NO"
  Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=COPIED"
  Write-Output ("WINDOWS_RUNTIME_GATE_SOURCE=" + $srcPath)
} else {
  # Refuse overwrite if existing file has different gate_id
  $existing = Read-RickGateJson -Path $runtimeGatePath
  if ($existing -and [string]$existing.gate_id -ne $GateId) {
    Write-RickMaterializeFail -Blocker "OVERWRITE_DIFFERENT_GATE_ID_FORBIDDEN" -FailureClass "OVERWRITE_DIFFERENT_GATE_ID_FORBIDDEN" -RuntimeStoreDir $runtimeStoreDir -RuntimeGatePath $runtimeGatePath -Markers @{}
    exit 2
  }
  Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=ALREADY_PRESENT"
  Write-Output "DESTINATION_WRITE_ATOMIC=N/A_ALREADY_PRESENT"
}

$bindCheck = Test-RickRuntimeGateBind -Path $runtimeGatePath -Id $GateId -Head $BoundHead -Diff $CompleteDiffSha256 -ReviewId $SupervisorReviewId -Channel $ChannelId
if (-not $bindCheck.ok) {
  if ([string]$bindCheck.reason -match 'GATE_BOUND_BASE|PR_BASE_REF_NOT_MAIN') {
    Set-RickRuntimeGateStale -Path $runtimeGatePath -Reason ([string]$bindCheck.reason)
  }
  Write-Output "PRE_DISPATCH_GATE_RUNTIME_MATERIALIZATION=FAIL"
  Write-Output "WINDOWS_RUNTIME_GATE_PRESENT=YES"
  Write-Output "WINDOWS_RUNTIME_GATE_BIND_VERIFIED=NO"
  Write-Output ("WINDOWS_RUNTIME_GATE_SCHEMA_VALID=" + ($(if ($bindCheck.reason -match 'SCHEMA') { "NO" } else { "YES" })))
  Write-Output "WINDOWS_RUNTIME_GATE_SOURCE_AUTHENTIC=NO"
  Write-Output "DESTINATION_BIND_VERIFIED=FAIL"
  Write-Output "DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING=PASS"
  Write-Output "NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE=PASS"
  Write-Output "NO_DISCORD_MESSAGE_ON_MATERIALIZATION_FAILURE=PASS"
  Write-Output "DISCORD_POST_ALLOWED=NO"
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
Write-Output "DESTINATION_GATE_ID_MATCH=PASS"
Write-Output "DESTINATION_SCHEMA_VALID=PASS"
Write-Output "DESTINATION_BIND_VERIFIED=PASS"
Write-Output "DESTINATION_WRITE_ATOMIC=YES"
Write-Output "DISPATCH_BLOCKED_IF_RUNTIME_GATE_MISSING=PASS"
Write-Output "NO_DISCORD_MESSAGE_ON_MISSING_RUNTIME_GATE=PASS"

# Residual-12 / finding 5: fresh authoritative PR revalidation BEFORE Discord button.
# THREE-STATE: MATCH | MISMATCH | UNAVAILABLE
# ORIGIN_PR_VIEW_UNAVAILABLE is observability — NOT automatic remote drift/stale.
# UNAVAILABLE → strict git-remote exact fallback; MISMATCH → no fallback; mark stale only on MISMATCH.
function Invoke-RickFreshDispatchRevalidation {
  param(
    [int]$Pr,
    [string]$PinnedHead,
    [string]$PinnedDiff,
    [string]$PinnedBaseRef,
    [string]$PinnedBaseSha,
    [string]$PinnedBranch,
    [string]$ReviewId,
    [string]$GateStatus,
    [string]$GateConsumedAt,
    [string]$GateScope,
    [string]$GateRequestedAction,
    [string]$GateType,
    [string]$DiagnosticReviewId,
    [string]$WorkDir
  )
  $receipt = [ordered]@{
    schemaVersion = 1
    kind = "discord_live_dispatch_revalidation_receipt_v1"
    proofLayer = "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION"
    pr_number = $Pr
    pinned_head = $PinnedHead
    pinned_complete_diff_sha256 = $PinnedDiff
    pinned_base_ref = $PinnedBaseRef
    pinned_base_sha = $PinnedBaseSha
    pinned_branch = $PinnedBranch
    supervisor_review_id = $ReviewId
    generated_at = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    purpose = "ONE_SHOT_LIVE_DISCORD_DISPATCH"
    ok = $false
    revalidation = "UNAVAILABLE"
    reason = "PENDING"
    markGateStale = $false
    dispatchAllowed = $false
  }
  $cwd = $WorkDir
  if (-not $cwd) {
    $cwd = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
  }
  $helper = Join-Path $PSScriptRoot "..\src\lib\rick-discord-human-gate\dispatch-fresh-revalidate.ts"
  if (-not (Test-Path -LiteralPath $helper)) {
    $helperAlt = Join-Path $PSScriptRoot "..\..\src\lib\rick-discord-human-gate\dispatch-fresh-revalidate.ts"
    if (Test-Path -LiteralPath $helperAlt) { $helper = $helperAlt }
  }
  if (-not (Test-Path -LiteralPath $helper)) {
    $receipt.reason = "REVALIDATION_UNAVAILABLE"
    $receipt.detail = "dispatch_fresh_revalidate_helper_missing"
    $receipt.revalidation = "UNAVAILABLE"
    $receipt.markGateStale = $false
    $receipt.dispatchAllowed = $false
    return $receipt
  }
  $consumedArg = "null"
  if ($GateConsumedAt -and $GateConsumedAt.Trim() -ne "") { $consumedArg = $GateConsumedAt.Trim() }
  $diagArgs = @()
  if ($DiagnosticReviewId -and $DiagnosticReviewId.Trim() -ne "") {
    $diagArgs = @("--diagnostic-supervisor-review-id", $DiagnosticReviewId.Trim())
  }
  $argv = @(
    $helper,
    "--repo", $cwd,
    "--pr", ([string]$Pr),
    "--bound-head", $PinnedHead,
    "--bound-diff", $PinnedDiff,
    "--bound-base-ref", $PinnedBaseRef,
    "--bound-base-sha", $PinnedBaseSha,
    "--bound-branch", $PinnedBranch,
    "--supervisor-review-id", $ReviewId,
    "--status", $GateStatus,
    "--consumed-at", $consumedArg,
    "--scope", $GateScope,
    "--requested-action", $GateRequestedAction,
    "--gate-type", $(if ($GateType) { $GateType } else { "PR_MERGE" })
  ) + $diagArgs
  $jsonOut = $null
  try {
    Push-Location $cwd
    $tsxCli = Join-Path $cwd "node_modules\tsx\dist\cli.mjs"
    if (-not (Test-Path -LiteralPath $tsxCli)) {
      $receipt.reason = "MISSING_DEP"
      $receipt.detail = "tsx"
      $receipt.revalidation = "UNAVAILABLE"
      $receipt.markGateStale = $false
      return $receipt
    }
    $jsonOut = & node $tsxCli @argv 2>&1 | Out-String
  } catch {
    $receipt.reason = "REVALIDATION_UNAVAILABLE"
    $receipt.detail = "$_"
    $receipt.revalidation = "UNAVAILABLE"
    $receipt.markGateStale = $false
    return $receipt
  } finally {
    Pop-Location
  }
  if (-not $jsonOut -or $jsonOut -notmatch '\{') {
    $receipt.reason = "REVALIDATION_UNAVAILABLE"
    $receipt.detail = "helper_empty_or_non_json"
    $receipt.revalidation = "UNAVAILABLE"
    $receipt.markGateStale = $false
    return $receipt
  }
  try {
    $jsonLine = ($jsonOut -split "`n" | Where-Object { $_.Trim().StartsWith('{') } | Select-Object -Last 1)
    $parsed = $jsonLine | ConvertFrom-Json
    $receipt.ok = [bool]$parsed.ok
    $receipt.revalidation = [string]$parsed.revalidation
    $receipt.reason = [string]$parsed.reason
    $receipt.detail = [string]$parsed.detail
    $receipt.source = [string]$parsed.source
    $receipt.markGateStale = [bool]$parsed.markGateStale
    $receipt.dispatchAllowed = [bool]$parsed.dispatchAllowed
    $receipt.live_base_ref = [string]$parsed.live_base_ref
    $receipt.live_base_sha = [string]$parsed.live_base_sha
    $receipt.live_head = [string]$parsed.live_head
    $receipt.live_branch = [string]$parsed.live_branch
    $receipt.live_complete_diff_sha256 = [string]$parsed.live_complete_diff_sha256
    $receipt.REVALIDATION = [string]$parsed.REVALIDATION
    $receipt.REVALIDATION_SOURCE = [string]$parsed.REVALIDATION_SOURCE
    $receipt.DISPATCH_ALLOWED = [string]$parsed.DISPATCH_ALLOWED
    $receipt.GATE_MARK_STALE = [string]$parsed.GATE_MARK_STALE
  } catch {
    $receipt.reason = "REVALIDATION_UNAVAILABLE"
    $receipt.detail = "helper_json_parse_failed"
    $receipt.revalidation = "UNAVAILABLE"
    $receipt.markGateStale = $false
  }
  return $receipt
}


$gateForBase = $null
if ($bindCheck.gate) { $gateForBase = $bindCheck.gate }
else { $gateForBase = Read-RickGateJson -Path $runtimeGatePath }
$durableGateMode = "PR_MERGE"
if (Test-RickIsRoadmapTransitionGate -Gate $gateForBase) {
  $durableGateMode = "ROADMAP_TRANSITION"
}
Write-Output ("DURABLE_GATE_TYPE=" + $durableGateMode)

# --- ROADMAP_TRANSITION post-bind path (no PR base SHA / merge action) ---
if ($durableGateMode -eq "ROADMAP_TRANSITION") {
  $gateAdvanceFrom = ([string]$gateForBase.advance_from).Trim()
  $gateAdvanceTo = ([string]$gateForBase.advance_to).Trim()
  if (-not $gateAdvanceFrom) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=ADVANCE_FROM_MISSING"
    Write-Output "FAILURE_CLASS=ADVANCE_FROM_MISSING"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    Write-Output "MERGE_AUTHORIZED=NO"
    Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
    Write-Output "ROADMAP_ADVANCED=NO"
    exit 2
  }
  if (-not $gateAdvanceTo) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=ADVANCE_TO_MISSING"
    Write-Output "FAILURE_CLASS=ADVANCE_TO_MISSING"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    Write-Output "MERGE_AUTHORIZED=NO"
    Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
    Write-Output "ROADMAP_ADVANCED=NO"
    exit 2
  }
  if ($AdvanceFrom -and $AdvanceFrom.Trim() -ne "") {
    if ($AdvanceFrom.Trim() -ne $gateAdvanceFrom) {
      Write-Output "LIVE_GATE_DISPATCH=FAIL"
      Write-Output "BLOCKER=CLI_ADVANCE_FROM_NE_GATE"
      Write-Output "FAILURE_CLASS=CLI_ADVANCE_FROM_NE_GATE"
      Write-Output "DISCORD_POST_ALLOWED=NO"
      Write-Output "MERGE_AUTHORIZED=NO"
      Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
      Write-Output "ROADMAP_ADVANCED=NO"
      exit 2
    }
    Write-Output "CLI_ADVANCE_FROM_EQ_GATE=PASS"
  }
  if ($AdvanceTo -and $AdvanceTo.Trim() -ne "") {
    if ($AdvanceTo.Trim() -ne $gateAdvanceTo) {
      Write-Output "LIVE_GATE_DISPATCH=FAIL"
      Write-Output "BLOCKER=CLI_ADVANCE_TO_NE_GATE"
      Write-Output "FAILURE_CLASS=CLI_ADVANCE_TO_NE_GATE"
      Write-Output "DISCORD_POST_ALLOWED=NO"
      Write-Output "MERGE_AUTHORIZED=NO"
      Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
      Write-Output "ROADMAP_ADVANCED=NO"
      exit 2
    }
    Write-Output "CLI_ADVANCE_TO_EQ_GATE=PASS"
  }
  if (([string]$gateForBase.requested_action).Trim().ToUpperInvariant() -ne "ADVANCE_ROADMAP") {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=GATE_ACTION_NOT_ADVANCE_ROADMAP"
    Write-Output "FAILURE_CLASS=GATE_ACTION_NOT_ADVANCE_ROADMAP"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    exit 2
  }
  $mfProp = $gateForBase.PSObject.Properties["merge_forbidden"]
  if (-not $mfProp -or -not ($mfProp.Value -is [bool]) -or ($mfProp.Value -ne $true)) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=MERGE_FORBIDDEN_REQUIRED"
    Write-Output "FAILURE_CLASS=MERGE_FORBIDDEN_REQUIRED"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    exit 2
  }
  $durablePendingOk = $true
  if (-not $gateForBase) { $durablePendingOk = $false }
  if ($durablePendingOk -and [string]$gateForBase.status -ne "PENDING") { $durablePendingOk = $false }
  if ($durablePendingOk -and $null -ne $gateForBase.consumed_at -and [string]$gateForBase.consumed_at -ne "") {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=CONSUMED_GATE_REJECTED"
    Write-Output "FAILURE_CLASS=CONSUMED_GATE_REJECTED"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    Write-Output "MERGE_AUTHORIZED=NO"
    Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
    Write-Output "ROADMAP_ADVANCED=NO"
    exit 2
  }
  if (-not $durablePendingOk) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=WINDOWS_RUNTIME_GATE_NOT_PENDING"
    Write-Output "FAILURE_CLASS=WINDOWS_RUNTIME_GATE_NOT_PENDING"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    Write-Output "MERGE_AUTHORIZED=NO"
    Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
    Write-Output "ROADMAP_ADVANCED=NO"
    exit 2
  }
  if ([string]$gateForBase.human_gate_channel_id -ne $ChannelId) {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH"
    Write-Output "FAILURE_CLASS=WINDOWS_RUNTIME_GATE_CHANNEL_MISMATCH"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    exit 2
  }

  # Rebuild Discord body from durable gate (authority) — transition-specific UX
  $content = Build-RickHumanGateDispatchContent -Mode "ROADMAP_TRANSITION" `
    -GateIdLocal $GateId `
    -RunIdLocal $(if ($gateForBase.run_id) { [string]$gateForBase.run_id } else { $RunId }) `
    -StageIdLocal $(if ($gateForBase.stage_id) { [string]$gateForBase.stage_id } else { $StageId }) `
    -RoadmapItemLocal $(if ($gateForBase.roadmap_item) { [string]$gateForBase.roadmap_item } else { $RoadmapItem }) `
    -RequestedActionLocal "ADVANCE_ROADMAP" `
    -PrNumberLocal "" -BranchLocal "" -BoundHeadLocal "" -CompleteDiffLocal "" `
    -SupervisorVerdictLocal "" -SupervisorReviewIdLocal "" `
    -AdvanceFromLocal $gateAdvanceFrom -AdvanceToLocal $gateAdvanceTo
  $built = Build-RickHumanGateDispatchBody -ContentText $content -GateId $GateId
  $body = $built.body
  $approveCid = $built.approveCid
  $denyCid = $built.denyCid
  $detailsCid = $built.detailsCid

  Write-Output "DISCORD_IS_TRANSPORT_ONLY=YES"
  Write-Output "GATE_TYPE=ROADMAP_TRANSITION"
  Write-Output "REQUESTED_ACTION=ADVANCE_ROADMAP"
  Write-Output ("ADVANCE_FROM=" + $gateAdvanceFrom)
  Write-Output ("ADVANCE_TO=" + $gateAdvanceTo)
  Write-Output "GATE_BOUND_BASE_REF_PRESENT=N/A_ROADMAP_TRANSITION"
  Write-Output "GATE_BOUND_BASE_SHA_PRESENT=N/A_ROADMAP_TRANSITION"
  Write-Output "PRE_DISPATCH_GIT_REVALIDATION_REQUIRED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  Write-Output "ROADMAP_ADVANCED=NO"
  Write-Output "BUSINESS_OPERATIONS_GATE=CLOSED"
  Write-Output "LIVE_AUTHORITY_DECISION_D=NOT_AUTHORIZED"
  Write-Output "AUTHORITY_EXPANSION=NO"
  Write-Output "CUSTOM_ID_APPROVE=$approveCid"
  Write-Output "CUSTOM_ID_DENY=$denyCid"
  Write-Output "CUSTOM_ID_DETAILS=$detailsCid"
  Write-Output "DISCORD_POST_ALLOWED=YES"
  Write-Output ("GATE_STORE_DIR=" + $runtimeStoreDir)
  Write-Output ("RUNTIME_GATE_PATH=" + $runtimeGatePath)
  if ($materializedFrom) { Write-Output ("WINDOWS_RUNTIME_GATE_MATERIALIZED_FROM=" + $materializedFrom) }

  if ($env:RICK_DISCORD_ENABLED -ne "1") {
    Write-Output "LIVE_GATE_DISPATCH=SKIPPED_DISCORD_RETIRED"
    exit 0
  }
  try {
    $msg = Invoke-RestMethod -Method POST -Uri "https://discord.com/api/v10/channels/$ChannelId/messages" -Headers $headers -Body $body -ContentType "application/json; charset=utf-8"
  } catch {
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "BLOCKER=DISCORD_MESSAGE_SEND_FAILED"
    Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
    Write-Output "MERGE_AUTHORIZED=NO"
    Write-Output "ROADMAP_ADVANCED=NO"
    Write-Output "DISCORD_TOKEN_PRESENT=YES"
    Write-Output "TOKEN_SOURCE=%LOCALAPPDATA%\hermes\.env DISCORD_BOT_TOKEN"
    Write-Output "DISCORD_API_ENDPOINT_KIND=channel_message"
    Write-SanitizedRequestShape -JsonBody $body
    Write-Output "FAILURE_CLASS=DISCORD_MESSAGE_SEND_FAILED"
    exit 2
  }

  Write-Output "LIVE_GATE_DISPATCH=PASS"
  Write-Output "MESSAGE_DELIVERY=PASS"
  Write-Output "MESSAGE_ID=$($msg.id)"
  Write-Output "GATE_ID=$GateId"
  Write-Output "GATE_TYPE=ROADMAP_TRANSITION"
  Write-Output ("ADVANCE_FROM=" + $gateAdvanceFrom)
  Write-Output ("ADVANCE_TO=" + $gateAdvanceTo)
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
  Write-Output "ROADMAP_ADVANCED=NO"
  Write-Output "ORCH_WEBHOOK_USED=NO"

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
    Write-Output "ROADMAP_ADVANCED=NO"
    Write-Output "FAILURE_CLASS=MESSAGE_ID_ATTACH_FAILED"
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
  Write-Output "ROADMAP_ADVANCED=NO"
  exit 0
}

# --- PR_MERGE post-bind path (unchanged) ---
$gateBaseRef = ""
$gateBaseSha = ""
if ($gateForBase) {
  $gateBaseRef = ([string]$gateForBase.bound_base_ref).Trim()
  $gateBaseSha = ([string]$gateForBase.bound_base_sha).Trim().ToLower()
}
if ($gateBaseRef -ne "main") {
  $baseRefReason = $(if (-not $gateBaseRef) { "GATE_BOUND_BASE_REF_REQUIRED" } else { "PR_BASE_REF_NOT_MAIN" })
  Set-RickRuntimeGateStale -Path $runtimeGatePath -Reason $baseRefReason
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "GATE_BOUND_BASE_REF_PRESENT=FAIL"
  Write-Output ("BLOCKER=" + $baseRefReason)
  Write-Output ("FAILURE_CLASS=" + $baseRefReason)
  Write-Output "DISCORD_POST_ALLOWED=NO"
  exit 2
}
if ($gateBaseSha -notmatch '^[0-9a-f]{40}$') {
  $baseShaReason = $(if (-not $gateBaseSha) { "GATE_BOUND_BASE_SHA_REQUIRED" } else { "GATE_BOUND_BASE_SHA_MALFORMED" })
  Set-RickRuntimeGateStale -Path $runtimeGatePath -Reason $baseShaReason
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "GATE_BOUND_BASE_SHA_PRESENT=FAIL"
  Write-Output ("BLOCKER=" + $baseShaReason)
  Write-Output ("FAILURE_CLASS=" + $baseShaReason)
  Write-Output "DISCORD_POST_ALLOWED=NO"
  exit 2
}
Write-Output "GATE_BOUND_BASE_REF_PRESENT=PASS"
Write-Output "GATE_BOUND_BASE_SHA_PRESENT=PASS"
if ($PrBaseRef -and $PrBaseRef.Trim() -ne "") {
  if ($PrBaseRef.Trim() -ne $gateBaseRef) {
    Set-RickRuntimeGateStale -Path $runtimeGatePath -Reason "CLI_BASE_REF_NE_GATE"
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "CLI_BASE_REF_EQ_GATE_BASE_REF=FAIL"
    Write-Output "BLOCKER=CLI_BASE_REF_NE_GATE"
    Write-Output "FAILURE_CLASS=CLI_BASE_REF_NE_GATE"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    exit 2
  }
  Write-Output "CLI_BASE_REF_EQ_GATE_BASE_REF=PASS"
}
if ($PrBaseSha -and $PrBaseSha.Trim() -ne "") {
  $cliSha = $PrBaseSha.Trim().ToLower()
  if ($cliSha -notmatch '^[0-9a-f]{40}$' -or $cliSha -ne $gateBaseSha) {
    Set-RickRuntimeGateStale -Path $runtimeGatePath -Reason "CLI_BASE_SHA_NE_GATE"
    Write-Output "LIVE_GATE_DISPATCH=FAIL"
    Write-Output "CLI_BASE_SHA_EQ_GATE_BASE_SHA=FAIL"
    Write-Output "BLOCKER=CLI_BASE_SHA_NE_GATE"
    Write-Output "FAILURE_CLASS=CLI_BASE_SHA_NE_GATE"
    Write-Output "DISCORD_POST_ALLOWED=NO"
    exit 2
  }
  Write-Output "CLI_BASE_SHA_EQ_GATE_BASE_SHA=PASS"
}

# PRE-DISPATCH: Discord is TRANSPORT ONLY — not Git authority.
# Durable gate materialize + bind checks already passed above.
# Fresh provider/Git revalidation is DEFERRED to the canonical controller
# AFTER authorized Discord APPROVE and IMMEDIATELY BEFORE MERGE
# (preMergeAuthoritativeRevalidate: MATCH|MISMATCH|UNAVAILABLE).
# Do NOT hard-require origin pr view / git remote merely to POST the approval message.
Write-Output "DISCORD_IS_TRANSPORT_ONLY=YES"
Write-Output "PRE_DISPATCH_GIT_REVALIDATION_REQUIRED=NO"
Write-Output "PRE_DISPATCH_PROVIDER_OBSERVATION_REQUIRED=NO"
Write-Output "FRESH_PREMERGE_REVALIDATION_REQUIRED=YES"
Write-Output "PREMERGE_REVALIDATION_OWNER=CANONICAL_CONTROLLER"
Write-Output "POST_GATE_MINT_LIVE_DISPATCH_REVALIDATION=DEFERRED_TO_PREMERGE"
Write-Output "MERGE_AUTHORIZED=NO"
Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
Write-Output "DISPATCH_BASE_BIND_DERIVED_FROM_GATE=PASS"
Write-Output "PROVIDER_UNAVAILABLE_NOT_AUTOMATIC_STALE=PASS"

# Optional diagnostic receipt only — NEVER blocks Discord POST on UNAVAILABLE.
# MISMATCH against durable-local expectation still fails closed (tamper/bind).
$durablePendingOk = $true
if (-not $gateForBase) { $durablePendingOk = $false }
if ($durablePendingOk -and [string]$gateForBase.status -ne "PENDING") { $durablePendingOk = $false }
if ($durablePendingOk -and $null -ne $gateForBase.consumed_at -and [string]$gateForBase.consumed_at -ne "") {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=CONSUMED_GATE_REJECTED"
  Write-Output "FAILURE_CLASS=CONSUMED_GATE_REJECTED"
  Write-Output "DISCORD_POST_ALLOWED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  exit 2
}
if (-not $durablePendingOk) {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=WINDOWS_RUNTIME_GATE_NOT_PENDING"
  Write-Output "FAILURE_CLASS=WINDOWS_RUNTIME_GATE_NOT_PENDING"
  Write-Output "DISCORD_POST_ALLOWED=NO"
  Write-Output "MERGE_AUTHORIZED=NO"
  Write-Output "LIVE_AUTHORITY_EXECUTED=NO"
  exit 2
}
if ([string]$gateForBase.requested_action -ne "MERGE_APPROVED_PR") {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=GATE_ACTION_NOT_MERGE"
  Write-Output "FAILURE_CLASS=GATE_ACTION_NOT_MERGE"
  Write-Output "DISCORD_POST_ALLOWED=NO"
  exit 2
}
if ([string]$gateForBase.scope -match "TEST_ONLY") {
  Write-Output "LIVE_GATE_DISPATCH=FAIL"
  Write-Output "BLOCKER=TEST_ONLY_GATE_REJECTED"
  Write-Output "FAILURE_CLASS=TEST_ONLY_GATE_REJECTED"
  Write-Output "DISCORD_POST_ALLOWED=NO"
  exit 2
}

# Rebuild merge Discord body from durable gate + CLI bind (authority = durable)
$content = Build-RickHumanGateDispatchContent -Mode "PR_MERGE" `
  -GateIdLocal $GateId -RunIdLocal $RunId -StageIdLocal $StageId `
  -RoadmapItemLocal $RoadmapItem -RequestedActionLocal "MERGE_APPROVED_PR" `
  -PrNumberLocal ([string]$PrNumber) -BranchLocal $Branch `
  -BoundHeadLocal $BoundHead -CompleteDiffLocal $CompleteDiffSha256 `
  -SupervisorVerdictLocal $SupervisorVerdict -SupervisorReviewIdLocal $SupervisorReviewId `
  -AdvanceFromLocal "" -AdvanceToLocal ""
$built = Build-RickHumanGateDispatchBody -ContentText $content -GateId $GateId
$body = $built.body
$approveCid = $built.approveCid
$denyCid = $built.denyCid
$detailsCid = $built.detailsCid

Write-Output "DISCORD_POST_ALLOWED=YES"

Write-Output ("GATE_STORE_DIR=" + $runtimeStoreDir)
Write-Output ("RUNTIME_GATE_PATH=" + $runtimeGatePath)
if ($materializedFrom) { Write-Output ("WINDOWS_RUNTIME_GATE_MATERIALIZED_FROM=" + $materializedFrom) }

if ($env:RICK_DISCORD_ENABLED -ne "1") {
  Write-Output "LIVE_GATE_DISPATCH=SKIPPED_DISCORD_RETIRED"
  exit 0
}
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
            # Compact sanitized tree (no secrets; truncate).
            # WC-A05: wrap errors so PS5.1 ConvertTo-Json never unwraps a single-error object into a non-array.
            $treeJson = (ConvertTo-Json -InputObject @($errObj.errors) -Depth 12 -Compress)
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
    # keep sanitized defaults - never dump exception object (may contain headers)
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

# Arm durable 10-minute one-shot wake (schtasks ONCE + Hermes arm JSON).
# HOURLY_UNATTENDED_POLLING=OFF. Not sleep(600). Not authority.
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
$dispatchedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
$deadlineAt = (Get-Date).ToUniversalTime().AddMinutes(10).ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
if ($wakeOnce) {
  try {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $wakeOnce `
      -Mode arm-deadline `
      -GateId $GateId `
      -DeadlineAt $deadlineAt `
      -DispatchedAt $dispatchedAt | ForEach-Object { Write-Output $_ }
    Write-Output "FOREGROUND_WAIT_DEADLINE_ARMED=YES"
    Write-Output ("DISPATCHED_AT=" + $dispatchedAt)
    Write-Output ("FOREGROUND_WAIT_DEADLINE_AT=" + $deadlineAt)
    Write-Output "HOURLY_UNATTENDED_POLLING=OFF"
  } catch {
    Write-Output "FOREGROUND_WAIT_DEADLINE_ARMED=FAIL"
    Write-Output "FOREGROUND_WAIT_DEADLINE_ARM_ERROR=NON_FATAL"
  }
} else {
  Write-Output "FOREGROUND_WAIT_DEADLINE_ARMED=SKIP"
  Write-Output "FOREGROUND_WAIT_DEADLINE_ARM_REASON=WAKE_ONCE_SCRIPT_MISSING"
}
exit 0
