/**
 * Rick's side of "one command center, two chats" (Michael, 2026-12-20): send one message to Morty and bring his answer back.
 * Morty is a separate server on this PC (his own folder, his own database, the local model on the 3090). His internal
 * route only answers on loopback and only with the token he writes to a file at start, so a missing file means he is not running.
 * Returns { ok: true, reply } or { ok: false, error } with a sentence Michael can read; it never throws.
 */
import fs from "node:fs";

export const MORTY_TIMEOUT_MS = 170_000;
const urlFrom = (env) => env.MORTY_INTERNAL_URL || "http://127.0.0.1:8790/api/internal/ask";
const tokenFileFrom = (env) => env.MORTY_INTERNAL_TOKEN_FILE || "/home/omni/morty-center/control-center/data/internal-token.txt";
export const mortyChatUrl = (env = process.env) => env.MORTY_CHAT_URL || "http://127.0.0.1:8790/chat";

export async function askMorty(message, deps = {}) {
  const env = deps.env || process.env;
  const doFetch = deps.fetch || fetch;
  let url;
  try {
    url = new URL(urlFrom(env));
  } catch {
    return { ok: false, error: "Morty's address is not a valid web address." };
  }
  // The token goes with the request, so the request only ever goes to this PC.
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return { ok: false, error: "Morty's address must be on this PC (127.0.0.1); nothing was sent." };
  let token = "";
  try {
    token = fs.readFileSync(tokenFileFrom(env), "utf8").trim();
  } catch {
    return { ok: false, error: "Morty is not running (his token file is not there). Start him, then ask again." };
  }
  if (!token) return { ok: false, error: "Morty's token file is empty. Restart him, then ask again." };
  try {
    const r = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-token": token },
      body: JSON.stringify({ message: String(message) }),
      signal: AbortSignal.timeout(deps.timeoutMs || MORTY_TIMEOUT_MS),
    });
    const body = await r.json().catch(() => null);
    if (!r.ok || !body) return { ok: false, error: `Morty answered with an error (HTTP ${r.status}).` };
    if (!body.ok) return { ok: false, error: `Morty could not answer: ${String(body.error || "no reason given").slice(0, 300)}` };
    return { ok: true, reply: String(body.reply || "").slice(0, 60_000) || "(Morty replied with nothing)" };
  } catch (e) {
    return { ok: false, error: e?.name === "TimeoutError" ? "Morty took too long to answer (almost 3 minutes). He may still be working; open his full chat to see." : "Could not reach Morty. Is he running?" };
  }
}
