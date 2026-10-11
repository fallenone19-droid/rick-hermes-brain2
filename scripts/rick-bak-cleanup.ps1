#Requires -Version 5.1
# Stop .bak.<stamp> piles beside live files.
# Keeps the newest 2 per live file. Deletes only stamped backups.
# Never deletes the live file. Never prints file contents.
# The trimmer is scripts/rick-bak-cleanup.mjs (same folder as this script).
param(
  [string[]]$Root,
  [string]$LivePath = "",
  [int]$Keep = 2,
  [switch]$WhatIf
)

$ErrorActionPreference = "Stop"

function Find-RickNode {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { return [string]$cmd.Source }
  $candidates = New-Object System.Collections.Generic.List[string]
  if ($env:ProgramFiles) {
    $candidates.Add((Join-Path $env:ProgramFiles "nodejs\node.exe"))
  }
  $pfx86 = ${env:ProgramFiles(x86)}
  if ($pfx86) {
    $candidates.Add((Join-Path $pfx86 "nodejs\node.exe"))
  }
  if ($env:LOCALAPPDATA) {
    $candidates.Add((Join-Path $env:LOCALAPPDATA "Programs\nodejs\node.exe"))
  }
  foreach ($cand in $candidates) {
    if ($cand -and (Test-Path -LiteralPath $cand)) { return $cand }
  }
  return $null
}

function Write-RickBakMiss {
  param([int]$KeepCount)
  Write-Output "BAK_CLEANUP removed=0 kept=0 bytes=0"
  Write-Output ("BAK_KEEP=" + $KeepCount)
  Write-Output "BAK_CLEANUP_ERROR=NODE_OR_TOOL_MISSING"
  exit 0
}

if ($Keep -lt 0) { $Keep = 2 }

$tool = Join-Path $PSScriptRoot "rick-bak-cleanup.mjs"
$node = Find-RickNode
if (-not $node -or -not (Test-Path -LiteralPath $tool)) {
  Write-RickBakMiss -KeepCount $Keep
}

$nodeArgs = New-Object System.Collections.Generic.List[string]
$nodeArgs.Add($tool)
$nodeArgs.Add("--keep")
$nodeArgs.Add([string]$Keep)
if ($WhatIf) { $nodeArgs.Add("--dry-run") }
if ($LivePath) {
  $nodeArgs.Add("--live")
  $nodeArgs.Add($LivePath)
}
if ($Root) {
  foreach ($one in @($Root)) {
    if ($one) {
      $nodeArgs.Add("--root")
      $nodeArgs.Add([string]$one)
    }
  }
}

& $node @($nodeArgs.ToArray())
$code = $LASTEXITCODE
if ($null -eq $code) { $code = 0 }
exit $code
