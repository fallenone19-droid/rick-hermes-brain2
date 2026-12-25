/**
 * 2026-12-25 ("give them mustaches" drew two black bars in Rick's hair): look_at_image lets the model see a picture
 * file through the vision model, before and after editing it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { IMAGE_LOOK_TOOL, imageKind, imageSize, lookAtImage } from "../lib/page-eyes.js";

const png = (w, h) => { const b = Buffer.alloc(40); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b); b.writeUInt32BE(13, 8); b.write("IHDR", 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const jpg = (w, h) => { const b = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); b.writeUInt16BE(h, 25); b.writeUInt16BE(w, 27); return b; };

test("kind and size are read from the bytes for png and jpg; other bytes are not pictures", () => {
  assert.equal(imageKind(png(1024, 640)), "png");
  assert.deepEqual(imageSize(png(1024, 640)), { width: 1024, height: 640 });
  assert.equal(imageKind(jpg(800, 600)), "jpg");
  assert.deepEqual(imageSize(jpg(800, 600)), { width: 800, height: 600 });
  assert.equal(imageKind(Buffer.from("<html>hello world</html>")), null);
  assert.equal(IMAGE_LOOK_TOOL.function.name, "look_at_image");
  assert.match(IMAGE_LOOK_TOOL.function.description, /AFTER making or changing one/);
});

test("look_at_image: reads through the caller, sends the picture and the pixel size to the vision model with the question, returns its answer", async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ choices: [{ message: { content: "Two faces. Rick's nose at about 330,340; Morty's at 660,380." } }] }) }; };
  try {
    const out = await lookAtImage({ path: "/tmp/rm.png", question: "where are the noses?" }, { readBytes: async (p, host) => { assert.equal(host, "local"); return png(1024, 640); }, vision: { model: "qwen3-vl:8b", base: "http://v/v1", apiKey: "" } });
    assert.match(out, /^IMAGE \/tmp\/rm\.png \(local\): png, 1024x640 px, 40 bytes\.\nWHAT THE VISION MODEL SEES:\nTwo faces/);
    assert.equal(calls[0].url, "http://v/v1/chat/completions");
    const content = calls[0].body.messages[0].content;
    assert.match(content[0].text, /where are the noses\?.*0-1000 grid/);
    assert.doesNotMatch(content[0].text, /1024x640/);
    assert.match(out, /POSITIONS ABOVE ARE ON A 0-1000 GRID.*x_px = x \* 1024 \/ 1000/);
    assert.match(content[1].image_url.url, /^data:image\/png;base64,/);
    assert.equal(calls[0].body.model, "qwen3-vl:8b");
  } finally { globalThis.fetch = realFetch; }
});

test("look_at_image: not a picture, unreadable, too big, or no vision model → a plain error line, never a throw", async () => {
  const vision = { model: "m", base: "http://v/v1" };
  assert.match(await lookAtImage({ path: "/x.txt" }, { readBytes: async () => Buffer.from("hello world!!"), vision }), /^error: \/x\.txt is not a png\/jpg\/gif\/webp picture/);
  assert.match(await lookAtImage({ path: "/nope.png" }, { readBytes: async () => { throw new Error("ENOENT"); }, vision }), /^error: could not read \/nope\.png on local: ENOENT/);
  const huge = Buffer.concat([png(10, 10), Buffer.alloc(8 * 1024 * 1024)]);
  assert.match(await lookAtImage({ path: "/big.png" }, { readBytes: async () => huge, vision }), /shrink it under 8 MB/);
  assert.match(await lookAtImage({ path: "/a.png" }, { readBytes: async () => png(2, 2), vision: null }), /no vision model is set up here/);
  assert.match(await lookAtImage({}, {}), /^error: path is required/);
});

test("look_at_image find: asks for JSON boxes on the 0-1000 grid and answers with pixel boxes and centres", async () => {
  const realFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ choices: [{ message: { content: '```json\n[{"what":"Rick\'s nose","box":[310,527,340,560],"found":true},{"what":"a hat","found":false}]\n```' } }] }) }; };
  try {
    const out = await lookAtImage({ path: "/tmp/rm.png", find: ["Rick's nose", "a hat"] }, { readBytes: async () => png(1024, 640), vision: { model: "m", base: "http://v/v1" } });
    assert.match(sent.messages[0].content[0].text, /Locate each of these.*1\. Rick's nose\n2\. a hat.*Answer ONLY with JSON/s);
    assert.match(out, /FOUND Rick's nose: pixels x 317-348, y 337-358; CENTRE \(333, 348\); width 31, height 21/);
    assert.match(out, /NOT FOUND: a hat/);
    assert.match(out, /do not round them to guesses/);
  } finally { globalThis.fetch = realFetch; }
});

test("look_at_image find: a reasoning-only answer is asked again; the second good answer is used", async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; const content = calls === 1 ? "" : '[{"what":"nose","box":[100,100,200,200],"found":true}]'; return { ok: true, json: async () => ({ choices: [{ message: { content, reasoning: "Let's compute... [500, 280, 780, 930]" } }] }) }; };
  try {
    const out = await lookAtImage({ path: "/a.png", find: ["nose"] }, { readBytes: async () => png(1000, 1000), vision: { model: "m", base: "http://v/v1" } });
    assert.equal(calls, 2);
    assert.match(out, /FOUND nose: pixels x 100-200, y 100-200; CENTRE \(150, 150\)/);
  } finally { globalThis.fetch = realFetch; }
});
