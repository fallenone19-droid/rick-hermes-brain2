/**
 * Slice A2 — Invoke-WslNative wrapper repair (Start-Process ArgumentList -> call operator).
 * Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE_A2_ANTI_STALE_CORE
 *
 * Observed (Michael Windows host, post 2.0.3-a2 LocalAppData reseed):
 *   Bootstrapper: path probe exit=1 -> CANONICAL_REPO_MISSING
 *   Direct PS: & wsl.exe -d Ubuntu -e test -e /home/omni/rick-hermes-brain2 -> exit 0
 *   Same host, same distro, same path — repo exists; wrapper diverged.
 *
 * ROOT_CAUSE = PS51_INVOKE_WSL_NATIVE_START_PROCESS_ARGV_DIVERGENCE
 * Defects in 2.0.3-a2 Invoke-WslNative:
 *   1) Start-Process -ArgumentList (not call-operator splat; known PS5.1 argv divergence)
 *   2) param [string[]]$Args (collides with automatic $args; native argv may not append)
 * POSIX test with missing expression returns exit 1 — matches observed probe.
 *
 * Repair (2.0.4-a2): & wsl.exe @wslArgs; NativeArgs; $LASTEXITCODE immediate; 1>/2> text temps.
 */

export const SYNC_TOOL_VERSION_A2_WSL_NATIVE_WRAPPER = "2.0.4-a2";

export const OBSERVED_PATH_PROBE_EXIT_VIA_WRAPPER = 1;
export const OBSERVED_DIRECT_PATH_PROBE_EXIT = 0;
export const OBSERVED_CANONICAL_REPO =
  "/home/omni/rick-hermes-brain2";
/** Historical fixture SHA from Slice A2 Windows host observation (#292 era).
 * NOT live tip — do not use for runtime tip selection or CURRENT classification. */
export const FIXTURE_OBSERVED_ORIGIN_MAIN_SHA_A2 =
  "5ce96816ecc504128081e2cb69b9498920e0672d";
/** @deprecated Use FIXTURE_OBSERVED_ORIGIN_MAIN_SHA_A2 — not live origin/main. */
export const OBSERVED_ORIGIN_MAIN_SHA = FIXTURE_OBSERVED_ORIGIN_MAIN_SHA_A2;
export const OBSERVED_ORIGIN_REMOTE =
  "https://origin.cursor.com/michael-hall/rick-hermes-brain2.git";

/** Build the exact argv array for & wsl.exe @array (no joining). */
export function buildWslNativeArgv(opts: {
  distro: string;
  exe: string;
  nativeArgs?: string[];
}): string[] {
  const out = ["-d", opts.distro, "-e", opts.exe];
  if (opts.nativeArgs && opts.nativeArgs.length > 0) {
    out.push(...opts.nativeArgs);
  }
  return out;
}

/** Michael's proven-good path probe argv. */
export function directPathProbeArgv(
  repo: string = OBSERVED_CANONICAL_REPO,
  distro = "Ubuntu",
): string[] {
  return buildWslNativeArgv({
    distro,
    exe: "test",
    nativeArgs: ["-e", repo],
  });
}

/**
 * Simulate broken 2.0.3-a2 behavior when $Args automatic-variable collision
 * drops NativeArgs: wsl -d Distro -e test  (no -e path) -> POSIX test exit 1.
 */
export function brokenStartProcessDroppedArgsArgv(opts: {
  distro: string;
  exe: string;
}): string[] {
  return ["-d", opts.distro, "-e", opts.exe];
}

/** POSIX test with no expression returns 1 (false). */
export function posixTestExitWithNoExpression(): number {
  return 1;
}

export function argvArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

/**
 * Fixture: Invoke-WslNative must produce the SAME argv as direct call operator.
 * Any difference = FAIL (Michael's regression).
 */
export function invokeWslNativeMatchesDirectPathProbe(opts: {
  wrapperArgv: string[];
  directArgv?: string[];
  wrapperExit: number;
  directExit?: number;
}): { ok: boolean; reason?: string } {
  const direct = opts.directArgv ?? directPathProbeArgv();
  if (!argvArraysEqual(opts.wrapperArgv, direct)) {
    return {
      ok: false,
      reason: `ARGV_MISMATCH wrapper=[${opts.wrapperArgv.join(" ")}] direct=[${direct.join(" ")}]`,
    };
  }
  const directExit = opts.directExit ?? OBSERVED_DIRECT_PATH_PROBE_EXIT;
  if (opts.wrapperExit !== directExit) {
    return {
      ok: false,
      reason: `EXIT_MISMATCH wrapper=${opts.wrapperExit} direct=${directExit}`,
    };
  }
  return { ok: true };
}

/** Capture $LASTEXITCODE immediately after native invoke (ordering contract). */
export function lastExitCodeCapturedImmediately(scriptSrc: string): boolean {
  const fnStart = scriptSrc.indexOf("function Invoke-WslNative");
  if (fnStart < 0) return false;
  // Bound to Invoke-WslNative body only (avoid earlier Get-Content in config loader).
  const nextFn = scriptSrc.indexOf("\nfunction ", fnStart + 1);
  const slice =
    nextFn > fnStart
      ? scriptSrc.slice(fnStart, nextFn)
      : scriptSrc.slice(fnStart, fnStart + 2500);
  const idxInvoke = slice.search(/& wsl\.exe @wslArgs/);
  const idxExit = slice.search(/\$code\s*=\s*\$LASTEXITCODE/);
  const idxRead = slice.search(/ReadAllText/);
  if (idxInvoke < 0 || idxExit < 0) return false;
  if (idxExit < idxInvoke) return false;
  // ReadAllText (stdout decode) must come AFTER exit capture
  if (idxRead >= 0 && idxRead < idxExit) return false;
  return true;
}

export function usesCallOperatorSplat(scriptSrc: string): boolean {
  return (
    /& wsl\.exe @wslArgs/.test(scriptSrc) &&
    /\$wslArgs\s*=\s*@\(/.test(scriptSrc) &&
    /\[string\[\]\]\$NativeArgs/.test(scriptSrc)
  );
}

export function usesStartProcessArgumentListOnCriticalPath(
  scriptSrc: string,
): boolean {
  // Strip comments then look for Start-Process ... ArgumentList near wsl
  const code = scriptSrc
    .split(/\r?\n/)
    .map((line) => {
      const idx = line.indexOf("#");
      return idx < 0 ? line : line.slice(0, idx);
    })
    .join("\n");
  const fnStart = code.indexOf("function Invoke-WslNative");
  if (fnStart < 0) return /Start-Process[\s\S]{0,200}wsl\.exe/.test(code);
  const fnSlice = code.slice(fnStart, fnStart + 1500);
  return /Start-Process/.test(fnSlice) || /-ArgumentList/.test(fnSlice);
}

export function criticalPathHasBashLc(scriptSrc: string): boolean {
  const code = scriptSrc
    .split(/\r?\n/)
    .map((line) => {
      const idx = line.indexOf("#");
      return idx < 0 ? line : line.slice(0, idx);
    })
    .join("\n");
  // Only real invocations / helpers — not prose in -Detail strings.
  return (
    /function\s+Invoke-WslText\b/.test(code) ||
    (/"bash"\s*,\s*"-lc"/.test(code) || /'-lc'/.test(code) && /"bash"/.test(code)) ||
    /ArgumentList[\s\S]{0,120}\bbash\b[\s\S]{0,80}-lc/.test(code) ||
    /Exe\s+"bash"/.test(code)
  );
}

export function stdoutStderrTextCaptureSeparated(scriptSrc: string): boolean {
  return (
    /1>\s*\$stdoutFile/.test(scriptSrc) &&
    /2>\s*\$stderrFile/.test(scriptSrc) &&
    /\$LASTEXITCODE/.test(scriptSrc) &&
    !/\$out\s*=\s*&?\s*wsl[\s\S]{0,80}2>&1/.test(scriptSrc)
  );
}

export function exitCodeSeparateFromStdout(scriptSrc: string): boolean {
  return (
    scriptSrc.includes("ExitCode") &&
    scriptSrc.includes("Output") &&
    /\$code\s*=\s*\$LASTEXITCODE/.test(scriptSrc) &&
    /return @\{\s*ExitCode\s*=\s*\$code\s*;\s*Output\s*=/.test(scriptSrc)
  );
}

/** Simulate capture: reading stdout must not change recorded exit. */
export function captureDoesNotChangeExit(opts: {
  nativeExit: number;
  stdout: string;
  stderr: string;
}): { exitCode: number; output: string } {
  const exitCode = opts.nativeExit; // recorded immediately
  const output = opts.stdout.trim();
  // stderr ignored for exit; harmless stderr + exit 0 remains success
  void opts.stderr;
  return { exitCode, output };
}

export function acceptStrictSha(raw: string | null | undefined): {
  ok: boolean;
  sha?: string;
} {
  const cleaned = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!/^[0-9a-f]{40}$/.test(cleaned)) return { ok: false };
  return { ok: true, sha: cleaned };
}

export function wslNativeWrapperRepairMarkers(src: string): {
  ok: boolean;
  missing: string[];
} {
  const required = [
    "2.0.4-a2",
    "Invoke-WslNative",
    "NativeArgs",
    "& wsl.exe @wslArgs",
    "$LASTEXITCODE",
    "PS51_INVOKE_WSL_NATIVE_START_PROCESS_ARGV_DIVERGENCE",
    "CRITICAL_PATH_BASH_LC_REQUIRED = NO",
    "DIRECT_WSL_NATIVE_INVOCATION = YES",
    "REPO_PROBE_USES_EXIT_CODE = YES",
    "WORKTREE_HEAD_REQUIRED_TO_MATCH_ORIGIN_MAIN = NO",
    "EXPORT_SOURCE = VERIFIED_ORIGIN_MAIN_SHA",
    "refs/remotes/origin/main",
    "--output=",
    "CANONICAL_REPO_MISSING",
    "CANONICAL_REPO_NOT_GIT",
    "CANONICAL_REMOTE_INVALID",
    "CANONICAL_FETCH_FAILED",
    "CANONICAL_COMMIT_INVALID",
    "CANONICAL_EXPORT_FAILED",
  ];
  const missing = required.filter((m) => !src.includes(m));
  return { ok: missing.length === 0, missing };
}

export function noArgsParamName(src: string): boolean {
  // Must not declare param [string[]]$Args inside Invoke-WslNative
  const fnStart = src.indexOf("function Invoke-WslNative");
  if (fnStart < 0) return false;
  const slice = src.slice(fnStart, fnStart + 1500);
  return (
    /\[string\[\]\]\$NativeArgs/.test(slice) &&
    !/\[string\[\]\]\$Args\b/.test(slice)
  );
}
