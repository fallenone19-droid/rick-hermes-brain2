/**
 * Live reply streaming side channel for Rick Chat.
 * POST /api/chat stays the only authority (durable request, final reply, audit).
 * This bus only carries the text as it is typed so the page can show it early.
 * In memory, per request, bound to the caller's tenant key, dropped when the reply ends.
 */
const channels = new Map();
const waiters = new Map();
const MAX_CHANNELS = 50;
const MAX_CHARS = 64_000;
const WAIT_FOR_CHANNEL_MS = 15_000;

export function openChatStream(clientRequestId, bindKey) {
  const id = String(clientRequestId || "");
  if (!id) return null;
  if (channels.size >= MAX_CHANNELS) {
    const oldest = channels.keys().next().value;
    endChatStream(oldest, { aborted: true });
  }
  const ch = { bindKey: String(bindKey || ""), text: "", subs: new Set(), done: false };
  channels.set(id, ch);
  const w = waiters.get(id);
  if (w) {
    waiters.delete(id);
    for (const fn of w) fn();
  }
  return ch;
}

export function pushChatStream(clientRequestId, delta) {
  const ch = channels.get(String(clientRequestId || ""));
  if (!ch || ch.done || !delta) return;
  if (ch.text.length >= MAX_CHARS) return;
  const piece = String(delta).slice(0, MAX_CHARS - ch.text.length);
  ch.text += piece;
  for (const s of ch.subs) s({ type: "delta", delta: piece });
}

export function endChatStream(clientRequestId, info = {}) {
  const id = String(clientRequestId || "");
  const ch = channels.get(id);
  if (!ch) return;
  ch.done = true;
  for (const s of ch.subs) s({ type: "end", aborted: !!info.aborted });
  ch.subs.clear();
  setTimeout(() => {
    if (channels.get(id) === ch) channels.delete(id);
  }, 5_000).unref?.();
}

/**
 * Subscribe as the caller. Returns { ok:false } when the request belongs to
 * another tenant (same answer as "not found": no existence oracle).
 * cb gets {type:"snapshot"|"delta"|"end"}.
 */
export function subscribeChatStream(clientRequestId, callerBindKey, cb) {
  const id = String(clientRequestId || "");
  const attach = () => {
    const ch = channels.get(id);
    if (!ch || ch.bindKey !== String(callerBindKey || "")) {
      cb({ type: "end", aborted: true });
      return;
    }
    if (ch.text) cb({ type: "snapshot", text: ch.text });
    if (ch.done) {
      cb({ type: "end", aborted: false });
      return;
    }
    ch.subs.add(cb);
  };
  if (channels.has(id)) {
    attach();
  } else {
    const list = waiters.get(id) || new Set();
    const fn = () => attach();
    list.add(fn);
    waiters.set(id, list);
    setTimeout(() => {
      const l = waiters.get(id);
      if (l && l.delete(fn)) {
        if (!l.size) waiters.delete(id);
        cb({ type: "end", aborted: true });
      }
    }, WAIT_FOR_CHANNEL_MS).unref?.();
  }
  return () => {
    const ch = channels.get(id);
    if (ch) ch.subs.delete(cb);
  };
}

/**
 * Pull reply text out of provider server-sent events. Pure; used by the provider call and tests.
 * onChoice (optional, added 2026-12-20 for real tool-calling) gets the raw `choices[0]` of every
 * chunk, so a caller can also watch delta.tool_calls / finish_reason without this function knowing
 * anything about tools itself.
 */
export async function readProviderSse(body, onDelta, onChoice, onReasoning) {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let full = "";
  const handle = (payload) => {
    if (!payload || payload === "[DONE]") return;
    try {
      const choice = JSON.parse(payload)?.choices?.[0];
      if (!choice) return;
      onChoice?.(choice);
      // Reasoning models (Muse, gpt-oss, qwen3 thinking) send their thinking as its own field,
      // before the answer. Handed to onReasoning (2026-12-27) so the page can fold it; never
      // part of the returned reply text.
      const thought = choice.delta?.reasoning ?? choice.delta?.reasoning_content;
      if (typeof thought === "string" && thought) onReasoning?.(thought);
      const piece = choice.delta?.content;
      if (typeof piece === "string" && piece) {
        full += piece;
        onDelta(piece);
      }
    } catch {
      /* ignore keep-alives and partial junk */
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      handle(line.slice(5).trim());
    }
  }
  // A last data line may arrive without a trailing newline.
  const tail = (buf + dec.decode()).trim();
  if (tail.startsWith("data:")) handle(tail.slice(5).trim());
  return full;
}

/** Most thinking text pushed to the live stream per model round; the saved copy is capped separately. */
export const THINK_STREAM_CAP = 6000;

/**
 * Wrap one model round's reasoning in <think> tags on the live stream (the page folds them) and
 * remember it for the saved message. Pure bookkeeping; `push` is the stream writer.
 * @returns {{ reasoning(piece: string): void, content(piece: string): void, close(): void }}
 */
export function thinkingTagger(push, log) {
  let open = false;
  let sent = 0;
  return {
    reasoning(piece) {
      const t = String(piece || "");
      if (!t) return;
      if (!open) {
        open = true;
        push("<think>");
      }
      log.push(t);
      if (sent < THINK_STREAM_CAP) {
        const room = THINK_STREAM_CAP - sent;
        push(t.length > room ? t.slice(0, room) + "…" : t);
      }
      sent += t.length;
    },
    content(piece) {
      this.close();
      if (piece) push(piece);
    },
    close() {
      if (!open) return;
      open = false;
      push("</think>\n");
    },
  };
}

/** True while a reply for this tenant is still being produced (a channel is open and not ended). */
export function chatInFlight(bindKey) {
  const k = String(bindKey || "");
  for (const ch of channels.values()) if (ch.bindKey === k && !ch.done) return true;
  return false;
}
