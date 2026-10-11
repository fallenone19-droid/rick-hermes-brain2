/**
 * Command Center is reachable from this PC and from Michael's Tailscale.
 * Every other address is refused.
 */

export function normalizeIp(value) {
  let ip = String(value || "").trim().toLowerCase();
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  return ip;
}

export function isLoopback(value) {
  const ip = normalizeIp(value);
  return ip === "127.0.0.1" || ip === "::1" || ip === "localhost";
}

/** Tailscale's CGNAT range is 100.64.0.0/10. */
export function isTailscaleIp(value) {
  const ip = normalizeIp(value);
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  if (nums[0] !== 100) return false;
  return nums[1] >= 64 && nums[1] <= 127;
}

export function phoneAccessAllowed(remoteAddress) {
  if (isLoopback(remoteAddress)) return { allow: true, kind: "localhost" };
  if (isTailscaleIp(remoteAddress)) return { allow: true, kind: "tailscale" };
  return { allow: false, kind: "refused" };
}
