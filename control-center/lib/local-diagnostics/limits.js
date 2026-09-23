/**
 * Resource limits for Stage 1 local read-only diagnostics.
 * Hard caps — Chat must not hang or stream unbounded payloads.
 */

export const LIMITS = Object.freeze({
  DEFAULT_TIMEOUT_MS: 3_000,
  GIT_TIMEOUT_MS: 4_000,
  PROCESS_TIMEOUT_MS: 2_000,
  MAX_FILE_BYTES: 64 * 1024,
  MAX_TEXT_CHARS: 32_768,
  MAX_JSON_BYTES: 64 * 1024,
  MAX_DIR_ENTRIES: 64,
  MAX_LOG_LINES: 40,
  MAX_LOG_BYTES: 32 * 1024,
  MAX_OUTPUT_BYTES: 96 * 1024,
  MAX_CONCURRENT: 2,
  AUDIT_MAX_DETAIL_CHARS: 512,
});

let inFlight = 0;
const waiters = [];

export async function withConcurrencyLimit(fn) {
  if (inFlight >= LIMITS.MAX_CONCURRENT) {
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

/** Test helper — reset semaphore between suites. */
export function resetConcurrencyForTests() {
  inFlight = 0;
  waiters.length = 0;
}

export function truncateBytes(text, maxBytes = LIMITS.MAX_OUTPUT_BYTES) {
  const buf = Buffer.from(String(text ?? ""), "utf8");
  if (buf.length <= maxBytes) {
    return { text: buf.toString("utf8"), truncated: false, bytes: buf.length };
  }
  const sliced = buf.subarray(0, maxBytes).toString("utf8");
  return { text: sliced, truncated: true, bytes: maxBytes };
}
