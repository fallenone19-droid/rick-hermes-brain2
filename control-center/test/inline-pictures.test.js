/**
 * 2026-12-25: a web picture in the answer is downloaded into the chat files and shown from the Command Center
 * itself, so it really appears in the chat (hotlink blocks, odd content-types and dead links no longer matter).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { inlineExternalPictures, pictureFileName, sniffImageExt } from "../lib/inline-pictures.js";

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(50, 2)]);
const HTML = Buffer.from("<html>not an image</html>");
function fakeFetch(table) {
  return async (url) => {
    const r = table[url];
    if (!r) return { ok: false, status: 404, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
    return { ok: true, status: 200, headers: new Headers(r.headers || {}), arrayBuffer: async () => r.body.buffer.slice(r.body.byteOffset, r.body.byteOffset + r.body.byteLength) };
  };
}
function fakeSave() {
  const saved = [];
  const save = ({ tenantBindKey, name, buffer }) => { const id = `cf_${String(saved.length + 1).padStart(24, "0")}`; saved.push({ id, tenantBindKey, name, size: buffer.length }); return { id, name }; };
  return { save, saved };
}

test("a web picture becomes a chat-file token with its caption; the file is stored under the chat's tenant", async () => {
  const { save, saved } = fakeSave();
  const r = await inlineExternalPictures("Here:\n\n![A cute cat](https://cdn.example.com/cat.jpg)\n\nEnjoy.", { tenantBindKey: "BOUND:x", save, fetchImpl: fakeFetch({ "https://cdn.example.com/cat.jpg": { body: JPG, headers: { "content-type": "binary/octet-stream" } } }) });
  assert.equal(r.text, "Here:\n\nA cute cat\n[[file:cf_000000000000000000000001|a-cute-cat.jpg]]\n\nEnjoy.");
  assert.deepEqual(r.failed, []);
  assert.equal(saved[0].tenantBindKey, "BOUND:x");
  assert.equal(saved[0].size, JPG.length);
});

test("the type comes from the bytes, not the URL or header: a .jpg URL serving PNG is saved as png; HTML is refused and left as markdown", async () => {
  const { save } = fakeSave();
  const r = await inlineExternalPictures("![x](https://a/b.jpg) and ![y](https://a/page.jpg)", { tenantBindKey: "t", save, fetchImpl: fakeFetch({ "https://a/b.jpg": { body: PNG }, "https://a/page.jpg": { body: HTML } }) });
  assert.match(r.text, /x\n\[\[file:cf_\w+\|x\.png\]\] and !\[y\]\(https:\/\/a\/page\.jpg\)/);
  assert.equal(r.failed[0].url, "https://a/page.jpg");
  assert.match(r.failed[0].reason, /not a png/);
});

test("404, too big, timeout and more-than-4 pictures all leave the markdown untouched and never throw", async () => {
  const { save } = fakeSave();
  const big = Buffer.concat([JPG, Buffer.alloc(10)]);
  const table = { "https://a/big.jpg": { body: big, headers: { "content-length": String(9 * 1024 * 1024) } } };
  for (let i = 1; i <= 5; i++) table[`https://a/p${i}.jpg`] = { body: JPG };
  // a fetch that never answers in time: rejects the way undici does on AbortSignal.timeout (a real timer keeps the loop alive)
  const slow = async (url, o) => { if (url === "https://a/slow.jpg") { await new Promise((_, rej) => setTimeout(() => rej(new Error("The operation was aborted due to timeout")), 30)); } return fakeFetch(table)(url, o); };
  const text = "![m](https://a/missing.jpg) ![b](https://a/big.jpg) ![s](https://a/slow.jpg) " + [1, 2, 3, 4, 5].map((i) => `![p${i}](https://a/p${i}.jpg)`).join(" ");
  const r = await inlineExternalPictures(text, { tenantBindKey: "t", save, fetchImpl: slow, timeoutMs: 20 });
  assert.match(r.text, /!\[m\]\(https:\/\/a\/missing\.jpg\)/);
  assert.match(r.text, /!\[b\]\(https:\/\/a\/big\.jpg\)/);
  assert.match(r.text, /!\[s\]\(https:\/\/a\/slow\.jpg\)/);
  // only the first (4 - 3 failed attempts = 1) of the five good ones is attempted: attempts are capped, not successes
  assert.equal(r.inlined.length, 1);
  assert.ok(r.failed.some((f) => /more than 4/.test(f.reason)));
  assert.deepEqual(await inlineExternalPictures("no pictures", { tenantBindKey: "t", save, fetchImpl: fakeFetch({}) }), { text: "no pictures", inlined: [], failed: [] });
  assert.equal((await inlineExternalPictures("![x](https://a/p1.jpg)", { tenantBindKey: "", save, fetchImpl: fakeFetch(table) })).inlined.length, 0, "no tenant: nothing stored");
});

test("the same URL twice is fetched once and both spots get the same token; names are safe", async () => {
  const { save, saved } = fakeSave();
  const r = await inlineExternalPictures("![Cat!](https://a/c.jpg) again ![Cat!](https://a/c.jpg)", { tenantBindKey: "t", save, fetchImpl: fakeFetch({ "https://a/c.jpg": { body: JPG } }) });
  assert.equal(saved.length, 1);
  assert.equal((r.text.match(/\[\[file:/g) || []).length, 2);
  assert.equal(pictureFileName("  Über/Cat *2*  ", "png"), "ber-cat-2.png");
  assert.equal(pictureFileName("", "jpg", 1), "picture-2.jpg");
  assert.equal(sniffImageExt(HTML), null);
  assert.equal(sniffImageExt(PNG), "png");
});
