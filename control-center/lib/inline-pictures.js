/**
 * Pictures that actually show in the chat (Michael, 2026-12-25: "i got a link to see the cat but i want the
 * picture to show in the chat").
 *
 * When the final answer embeds a picture from the open web — ![alt](https://...) — the server downloads it once,
 * stores it as a chat file (same store as attachments, same per-tenant quota, same image sniffing) and replaces the
 * markdown with the file token [[file:cf_...|name.jpg]]. The page then shows it from the Command Center itself:
 * no hotlink blocks, no wrong content-type from a CDN, nothing leaves the browser to the remote host, and the
 * picture stays even when the remote link dies. A download that fails for any reason leaves the markdown as it
 * was (the page falls back to a link).
 */
import { contentMatches, getChatFileForTenant, saveChatFile } from "./chat-files.js";

export const MAX_PICTURES_PER_ANSWER = 4;
export const MAX_PICTURE_BYTES = 8 * 1024 * 1024;
export const PICTURE_FETCH_TIMEOUT_MS = 15_000;
const MD_IMAGE_RE = /!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g;
const SNIFF = ["png", "jpg", "gif", "webp"];

/** Which image type the bytes really are (by magic number), or null. */
export function sniffImageExt(buf) {
  for (const ext of SNIFF) if (contentMatches(ext, buf)) return ext;
  return null;
}

/** A safe file name from the alt text: letters, digits, dashes; never empty. */
export function pictureFileName(alt, ext, i = 0) {
  const base = String(alt || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "picture";
  return `${base}${i ? `-${i + 1}` : ""}.${ext}`;
}

/**
 * Download one picture; resolves to a Buffer or throws with a short reason.
 * @param {string} url
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, maxBytes?: number }} o
 */
export async function fetchPicture(url, { fetchImpl = fetch, timeoutMs = PICTURE_FETCH_TIMEOUT_MS, maxBytes = MAX_PICTURE_BYTES } = {}) {
  const res = await fetchImpl(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { Accept: "image/*,*/*;q=0.5", "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) RickControlCenter/1.0" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers?.get?.("content-length") || 0);
  if (len > maxBytes) throw new Error(`too big (${len} bytes)`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error("empty body");
  if (buf.length > maxBytes) throw new Error(`too big (${buf.length} bytes)`);
  return buf;
}

/**
 * Replace every web picture in `text` with a chat-file token, in place. Never throws.
 * @param {string} text the model's final answer
 * @param {object} o
 * @param {string} o.tenantBindKey owner of the stored files (the chat's tenant)
 * @param {(a: { tenantBindKey: string, name: string, buffer: Buffer }) => { id: string, name: string }} [o.save]
 * @param {typeof fetch} [o.fetchImpl]
 * @returns {Promise<{ text: string, inlined: { url: string, id: string, name: string }[], failed: { url: string, reason: string }[] }>}
 */
export async function inlineExternalPictures(text, { tenantBindKey, save = saveChatFile, fetchImpl = fetch, max = MAX_PICTURES_PER_ANSWER, timeoutMs = PICTURE_FETCH_TIMEOUT_MS, maxBytes = MAX_PICTURE_BYTES } = {}) {
  const src = String(text || "");
  const out = { text: src, inlined: [], failed: [] };
  if (!tenantBindKey || !src.includes("![")) return out;
  const seen = new Map(); // url -> token | null
  let i = 0;
  const matches = [...src.matchAll(MD_IMAGE_RE)];
  for (const m of matches) {
    const [, alt, url] = m;
    if (seen.has(url)) continue;
    if (i >= max) { seen.set(url, null); out.failed.push({ url, reason: `more than ${max} pictures in one answer` }); continue; }
    i++;
    try {
      const buf = await fetchPicture(url, { fetchImpl, timeoutMs, maxBytes });
      const ext = sniffImageExt(buf);
      if (!ext) throw new Error("not a png/jpg/gif/webp");
      const saved = save({ tenantBindKey, name: pictureFileName(alt, ext, out.inlined.length), buffer: buf });
      const token = `[[file:${saved.id}|${saved.name}]]`;
      seen.set(url, token);
      out.inlined.push({ url, id: saved.id, name: saved.name });
    } catch (e) {
      seen.set(url, null);
      out.failed.push({ url, reason: String(e?.message || e).slice(0, 120) });
    }
  }
  if (!out.inlined.length) return out;
  out.text = src.replace(MD_IMAGE_RE, (whole, alt, url) => {
    const token = seen.get(url);
    if (!token) return whole;
    const caption = String(alt || "").trim();
    return caption ? `${caption}\n${token}` : token;
  });
  return out;
}

/**
 * File links the model typed that point at nothing (2026-12-25: Morty ended an answer with screenshot and zip
 * tokens copied from an older answer, some with made-up ids, so Michael saw broken boxes). Every [[file:cf_…|name]]
 * in the answer must be a real chat file of this tenant; the others are replaced by a plain note.
 * Returns { text, dropped: [{ id, name }] }. Never throws.
 */
export function dropMissingFileTokens(text, { tenantBindKey, lookup = getChatFileForTenant } = {}) {
  const dropped = [];
  const out = String(text || "").replace(/\[\[file:(cf_[0-9a-f]{24})\|([^\]]*)\]\]/g, (whole, id, name) => {
    let row = null;
    try { row = lookup(id, tenantBindKey); } catch { row = null; }
    if (row) return whole;
    dropped.push({ id, name });
    return `(the file "${name}" does not exist, its link was removed)`;
  });
  return { text: out, dropped };
}
