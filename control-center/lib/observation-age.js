/**
 * Trusted "Last probed" age formatting for Control Center status cards.
 *
 * SOURCE OF TRUTH: ISO timestamps from genuine Stage 1 diagnostic audit
 * entries (ldiag_*). Never page render time, browser load, or LLM output.
 *
 * Fail-closed: missing / null / malformed / impossible future → "unavailable".
 */
export const LAST_PROBED_PREFIX = "Last probed:";
export const LAST_PROBED_UNAVAILABLE = "unavailable";

/** Allow small clock skew before treating a timestamp as impossible future. */
export const FUTURE_SKEW_MS = 5 * 60 * 1000;

/**
 * Parse a candidate probe timestamp into epoch ms, or null if untrusted.
 *
 * @param {unknown} value
 * @param {{ now?: number, futureSkewMs?: number }} [opts]
 * @returns {number|null}
 */
export function parseTrustedProbeTimestamp(value, opts = {}) {
  if (value == null) return null;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    const now = opts.now ?? Date.now();
    const skew = opts.futureSkewMs ?? FUTURE_SKEW_MS;
    if (value > now + skew) return null;
    if (value < 0) return null;
    return value;
  }
  const s = String(value).trim();
  if (!s) return null;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  const now = opts.now ?? Date.now();
  const skew = opts.futureSkewMs ?? FUTURE_SKEW_MS;
  if (ms > now + skew) return null;
  return ms;
}

/**
 * Human-readable relative age from a trusted probe ISO timestamp.
 * Examples: just now | 42 sec ago | 8 min ago | 2 hr ago | unavailable
 *
 * @param {unknown} isoOrNull
 * @param {{ now?: number, futureSkewMs?: number }} [opts]
 * @returns {string}
 */
export function formatRelativeProbeAge(isoOrNull, opts = {}) {
  const now = opts.now ?? Date.now();
  const ms = parseTrustedProbeTimestamp(isoOrNull, {
    now,
    futureSkewMs: opts.futureSkewMs,
  });
  if (ms == null) return LAST_PROBED_UNAVAILABLE;
  const age = now - ms;
  if (!Number.isFinite(age) || age < 0) return LAST_PROBED_UNAVAILABLE;

  const sec = Math.floor(age / 1000);
  if (sec < 5) return "just now";
  if (sec < 60) return `${sec} sec ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `${hr} hr ago`;
  const days = Math.floor(hr / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/**
 * Full card label: "Last probed: …"
 *
 * @param {unknown} isoOrNull
 * @param {{ now?: number, futureSkewMs?: number }} [opts]
 */
export function lastProbedLabel(isoOrNull, opts = {}) {
  return `${LAST_PROBED_PREFIX} ${formatRelativeProbeAge(isoOrNull, opts)}`;
}

/**
 * Attach last-probed fields onto a status-card component object.
 * Does not invent timestamps — null/missing stay unavailable.
 *
 * @param {object} component
 * @param {{ timestamp?: string|null, requestId?: string|null, toolName?: string|null }|null} observation
 * @param {{ now?: number }} [opts]
 */
export function attachLastProbedMeta(component, observation, opts = {}) {
  const ts =
    observation && observation.timestamp != null
      ? String(observation.timestamp)
      : null;
  const parsed = parseTrustedProbeTimestamp(ts, { now: opts.now });
  const lastProbedAt = parsed != null ? ts : null;
  return {
    ...component,
    lastProbedAt,
    lastProbedLabel: lastProbedLabel(lastProbedAt, { now: opts.now }),
    lastProbeRequestId:
      lastProbedAt && observation?.requestId
        ? String(observation.requestId)
        : null,
    lastProbeToolName:
      lastProbedAt && observation?.toolName
        ? String(observation.toolName)
        : null,
  };
}
