#Requires -Version 5.1
<#
.SYNOPSIS
  Fail-closed: refuse Windows Desktop runtime path as a git repo.

.DESCRIPTION
  Dot-source this file, then call Assert-RickNotDesktopGitRepo -Path $Repo.
  Desktop (OneDrive\Desktop\rick-hermes-brain and /mnt/c/... form) is
  DESTINATION_ONLY - never git -C / REPO= / CanonicalRepo.

.EXAMPLE
  . "$PSScriptRoot\rick-assert-not-desktop-git-repo.ps1"
  Assert-RickNotDesktopGitRepo -Path $CanonicalRepo
#>

$script:RickDefaultCanonicalLinuxRepo = "/home/omni/rick-hermes-brain2"
$script:RickDefaultDesktopWin = "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
$script:RickDefaultDesktopWsl = "/mnt/c/Users/falle/OneDrive/Desktop/rick-hermes-brain"

function Test-RickWindowsDesktopRuntimePath {
  param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Path)
  if (-not $Path) { return $false }
  $n = $Path.Trim().ToLowerInvariant() -replace '\\', '/' -replace '/+', '/' -replace '/$', ''
  if (
    $n -eq '/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain' -or
    $n.StartsWith('/mnt/c/users/falle/onedrive/desktop/rick-hermes-brain/')
  ) {
    return $true
  }
  if ($n -match '(^|/)onedrive/desktop/rick-hermes-brain(/|$)') {
    return $true
  }
  # Win32 drive form after separator normalize (c:/users/...)
  if ($n -match '^[a-z]:/users/falle/onedrive/desktop/rick-hermes-brain(/|$)') {
    return $true
  }
  return $false
}

function Assert-RickNotDesktopGitRepo {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [string]$CanonicalLinuxRepo = $script:RickDefaultCanonicalLinuxRepo
  )
  if (Test-RickWindowsDesktopRuntimePath -Path $Path) {
    $msg = "DESKTOP_PATH_NOT_GIT_REPO path=$Path role=DESTINATION_ONLY canonical=$CanonicalLinuxRepo"
    Write-Output "DESKTOP_PATH_NOT_GIT_REPO=YES"
    Write-Output ("BLOCKED_PATH=" + $Path)
    Write-Output ("CANONICAL_LINUX_REPO=" + $CanonicalLinuxRepo)
    Write-Output "WINDOWS_RUNTIME_ROLE=DESTINATION_ONLY"
    Write-Output "GIT_OPS_ALLOWED_ON_PATH=NO"
    throw $msg
  }
  Write-Output "DESKTOP_PATH_NOT_GIT_REPO=NO"
  Write-Output ("GIT_REPO_PATH_OK=" + $Path)
  return $true
}

function Get-RickCanonicalLinuxRepoOrFail {
  param(
    [string]$Proposed = "",
    [string]$EnvValue = $(if ($env:RICK_CANONICAL_LINUX_REPO) { $env:RICK_CANONICAL_LINUX_REPO } else { "" })
  )
  $candidate = if ($Proposed) { $Proposed.Trim() }
    elseif ($EnvValue) { $EnvValue.Trim() }
    else { $script:RickDefaultCanonicalLinuxRepo }
  Assert-RickNotDesktopGitRepo -Path $candidate -CanonicalLinuxRepo $script:RickDefaultCanonicalLinuxRepo
  return $candidate
}
