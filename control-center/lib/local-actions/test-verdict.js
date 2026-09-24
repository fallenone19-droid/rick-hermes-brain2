/**
 * Control Center npm-test count parse + verdict classification.
 *
 * Fail-closed: process exit success alone is never enough for PASS.
 * Missing, unparseable, zero, or inconsistent counts cannot be PASS.
 */

/** @typedef {{ pass: number|null, fail: number|null, tests: number|null, malformed: boolean }} ParsedTestCounts */
/** @typedef {{ verdict: string, ok: boolean, status: string }} TestVerdictClassification */

const COUNT_LINE_DIGITS = /#\s*(pass|fail|tests)\s+(\d+)\b/gi;
/** Lines that look like TAP summary counts but lack a non-negative integer. */
const COUNT_LINE_MALFORMED =
  /#\s*(pass|fail|tests)(?:\s+(?!\d+\b)\S+|\s*$)/gim;

/**
 * Parse node:test / TAP-style `# pass N` / `# fail N` / `# tests N` lines.
 * @param {string} out
 * @returns {ParsedTestCounts}
 */
export function parseNodeTestCounts(out) {
  const text = String(out || "");
  /** @type {Record<string, number|null>} */
  const found = { pass: null, fail: null, tests: null };
  for (const m of text.matchAll(COUNT_LINE_DIGITS)) {
    const key = m[1].toLowerCase();
    const n = Number(m[2]);
    if (Number.isInteger(n) && n >= 0) {
      found[key] = n;
    }
  }
  const malformed = COUNT_LINE_MALFORMED.test(text);
  // Reset lastIndex — global regex retained across calls.
  COUNT_LINE_MALFORMED.lastIndex = 0;
  COUNT_LINE_DIGITS.lastIndex = 0;
  return {
    pass: found.pass,
    fail: found.fail,
    tests: found.tests,
    malformed,
  };
}

/**
 * Classify Control Center test-run outcome.
 * PASS only when process succeeded AND all three counts are present,
 * finite, consistent (pass+fail===tests), tests>0, and fail===0.
 *
 * @param {{ processOk: boolean, counts: ParsedTestCounts }} input
 * @returns {TestVerdictClassification}
 */
export function classifyControlCenterTestVerdict({ processOk, counts }) {
  if (!processOk) {
    return { verdict: "FAIL", ok: false, status: "FAILED" };
  }

  const pass = counts?.pass;
  const fail = counts?.fail;
  const tests = counts?.tests;

  if (counts?.malformed) {
    return { verdict: "COUNTS_UNPARSEABLE", ok: false, status: "FAILED" };
  }

  if (pass == null || fail == null || tests == null) {
    return { verdict: "COUNTS_MISSING", ok: false, status: "FAILED" };
  }

  if (
    !Number.isInteger(pass) ||
    !Number.isInteger(fail) ||
    !Number.isInteger(tests) ||
    pass < 0 ||
    fail < 0 ||
    tests < 0
  ) {
    return { verdict: "COUNTS_UNPARSEABLE", ok: false, status: "FAILED" };
  }

  if (tests === 0) {
    return { verdict: "NO_TESTS_RAN", ok: false, status: "FAILED" };
  }

  if (pass + fail !== tests) {
    return { verdict: "INCONSISTENT_COUNTS", ok: false, status: "FAILED" };
  }

  if (fail > 0) {
    return { verdict: "FAIL", ok: false, status: "FAILED" };
  }

  return { verdict: "PASS", ok: true, status: "OK" };
}

/**
 * Whether an action result should be presented as success/green.
 * When a test verdict is present, only PASS is success — never ok alone.
 * @param {{ ok?: boolean, verdict?: string|null }} result
 */
export function isTruthfulActionSuccess(result) {
  if (result && result.verdict != null && result.verdict !== "") {
    return result.verdict === "PASS";
  }
  return Boolean(result && result.ok);
}
