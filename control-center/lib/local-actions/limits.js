/**
 * Limits for Stage 2A local action broker.
 */

export const ACTION_LIMITS = Object.freeze({
  DEFAULT_TIMEOUT_MS: 60_000,
  SYNC_TIMEOUT_MS: 180_000,
  TEST_TIMEOUT_MS: 300_000,
  BUILD_TIMEOUT_MS: 600_000,
  PROCESS_TIMEOUT_MS: 15_000,
  HASH_TIMEOUT_MS: 10_000,
  MAX_STDOUT_BYTES: 64 * 1024,
  MAX_STDERR_BYTES: 32 * 1024,
  MAX_OUTPUT_BYTES: 96 * 1024,
  MAX_CONCURRENT: 1,
  AUDIT_MAX_DETAIL_CHARS: 512,
  MAX_PARAM_KEYS: 8,
});

let inFlight = 0;
const waiters = [];

export async function withActionConcurrency(fn) {
  if (inFlight >= ACTION_LIMITS.MAX_CONCURRENT) {
    await new Promise((resolve) => waiters.push(resolve));
  }
  inFlight += 1;
  try {
    return await fn();
  } finally {
    inFlight -= 1;
    const next = waiters.shift();
    if (next) next();
  }
}

export function resetActionConcurrencyForTests() {
  inFlight = 0;
  waiters.length = 0;
}

export function truncateBytes(text, maxBytes = ACTION_LIMITS.MAX_OUTPUT_BYTES) {
  const buf = Buffer.from(String(text ?? ""), "utf8");
  if (buf.length <= maxBytes) {
    return { text: buf.toString("utf8"), truncated: false, bytes: buf.length };
  }
  return {
    text: buf.subarray(0, maxBytes).toString("utf8"),
    truncated: true,
    bytes: maxBytes,
  };
}
