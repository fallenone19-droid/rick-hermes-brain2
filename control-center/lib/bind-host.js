// Where the Control Center may listen (Michael, 2026-10-20: option (b), the PC itself plus Tailscale, never the local network or the internet).
// The ONLY accepted values of HOST are written out here; every other value is refused before the server does any work, so a wildcard (0.0.0.0, ::),
// a LAN address, a name that depends on the hosts file ("localhost"), a Tailscale address written as a literal, or a typo can never become a listener.
import os from "node:os";

/** HOST value that means: this PC (127.0.0.1) and, when this PC has one, its own Tailscale address. */
export const BIND_LOOPBACK_TAILSCALE = "loopback+tailscale";

/** True for an IPv4 address in 100.64.0.0/10, the range Tailscale hands out. */
export function isTailscaleRange(address) {
  const parts = String(address).split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return false;
  return Number(parts[0]) === 100 && Number(parts[1]) >= 64 && Number(parts[1]) <= 127;
}

/**
 * The Tailscale IPv4 address of this machine: an interface whose NAME starts with "tailscale" (tailscale0 on Linux, Tailscale on Windows) AND whose address is in
 * 100.64.0.0/10. Both must hold: a LAN card that happens to hold a 100.64 address is not Tailscale. Null when there is none.
 */
export function tailscaleAddress(interfaces = os.networkInterfaces()) {
  for (const [name, list] of Object.entries(interfaces || {})) {
    if (!/^tailscale/i.test(name)) continue;
    for (const a of list || []) {
      if ((a.family === "IPv4" || a.family === 4) && !a.internal && isTailscaleRange(a.address)) return a.address;
    }
  }
  return null;
}

/**
 * Pure. `raw` is the unchanged process.env.HOST (no trimming, no lower-casing). Returns { ok: true, hosts, tailscale } or { ok: false, reason }.
 *   absent, "" or "127.0.0.1"  -> ["127.0.0.1"]
 *   "::1"                      -> ["::1"]
 *   "loopback+tailscale"       -> ["127.0.0.1", <this machine's Tailscale address>], or just ["127.0.0.1"] when Tailscale is not up (tailscale: "absent")
 *   "0.0.0.0" (an old desktop build) -> the same as "loopback+tailscale", flagged legacyWildcardRequest; never a wildcard listener
 *   anything else              -> refused
 */
export function resolveBindHosts(raw, interfaces = os.networkInterfaces()) {
  if (raw === undefined || raw === "" || raw === "127.0.0.1") return { ok: true, hosts: ["127.0.0.1"], tailscale: "off" };
  if (raw === "::1") return { ok: true, hosts: ["::1"], tailscale: "off" };
  // "0.0.0.0" is what the already-installed desktop app still passes (it is rebuilt separately from this file). It is NEVER bound as a wildcard: it means the same as the word below, and says so.
  if (raw === BIND_LOOPBACK_TAILSCALE || raw === "0.0.0.0") {
    const address = tailscaleAddress(interfaces);
    const legacy = raw === "0.0.0.0" ? { legacyWildcardRequest: true } : {};
    return address ? { ok: true, hosts: ["127.0.0.1", address], tailscale: "bound", ...legacy } : { ok: true, hosts: ["127.0.0.1"], tailscale: "absent", ...legacy };
  }
  return { ok: false, reason: `HOST=${JSON.stringify(raw)} is refused: the Control Center listens only on 127.0.0.1, ::1, or "${BIND_LOOPBACK_TAILSCALE}" (this PC and its own Tailscale address)` };
}

/** Called at process start. Exits with code 4 on a refused HOST, before any database, log or listener. */
export function bindHostsOrExit(raw, interfaces = os.networkInterfaces(), exit = (code) => process.exit(code), log = (line) => console.error(line)) {
  const r = resolveBindHosts(raw, interfaces);
  if (r.ok && r.legacyWildcardRequest) log("HOST=0.0.0.0 came from an old desktop build: NOT bound as a wildcard, listening on 127.0.0.1 and this PC's Tailscale address only (rebuild the desktop app to send loopback+tailscale)");
  if (!r.ok) {
    log(r.reason);
    exit(4);
    return { hosts: [], tailscale: "off" };
  }
  return r;
}
