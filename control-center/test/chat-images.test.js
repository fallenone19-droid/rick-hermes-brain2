/**
 * 2026-12-25 (Michael: "there is no picture morty"): a reply with a markdown image
 * ![alt](https://...) now renders as a real picture. http(s) sources only; textContent
 * and createElement only; a failed load falls back to text.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8");
const CSS = fs.readFileSync(path.join(ROOT, "public/inner.css"), "utf8");

function F() {
  const ctx = { window: {}, document: undefined };
  vm.runInNewContext(SRC, ctx);
  const raw = ctx.window.RickChatFormat;
  return { parseInline: (x) => JSON.parse(JSON.stringify(raw.parseInline(x))) };
}

test("![alt](https://…) becomes an img part; a plain link stays a link; the '!' no longer leaks as text", () => {
  const p = F().parseInline("Here: ![Cat](https://images.example.com/cat.jpg?w=600&q=80) and [docs](https://x.y/z)");
  assert.deepEqual(p.map((x) => x.t), ["text", "img", "text", "a"]);
  assert.equal(p[1].text, "Cat");
  assert.equal(p[1].src, "https://images.example.com/cat.jpg?w=600&q=80");
  assert.equal(p[0].text, "Here: ");
  assert.equal(p[3].href, "https://x.y/z");
});

test("empty alt gets a default; non-http sources (data:, javascript:, file:) stay plain text", () => {
  const f = F();
  assert.equal(f.parseInline("![](https://a.b/c.png)")[0].text, "picture");
  for (const bad of ["![x](data:image/png;base64,AAAA)", "![x](javascript:alert(1))", "![x](file:///etc/passwd)", "![x](/api/chat/files/cf_1)"]) {
    assert.ok(f.parseInline(bad).every((p) => p.t === "text"), bad);
  }
});

test("the img is built with createElement, no referrer, lazy, inside a new-tab link, with a text fallback on error", () => {
  const fill = SRC.slice(SRC.indexOf("function fillInline("), SRC.indexOf("function parseAttachments("));
  assert.match(fill, /createElement\("img"\)/);
  assert.match(fill, /img\.referrerPolicy = "no-referrer"/);
  assert.match(fill, /img\.loading = "lazy"/);
  assert.match(fill, /link\.rel = "noopener noreferrer"/);
  assert.match(fill, /addEventListener\("error"/);
  assert.doesNotMatch(SRC.replace(/\/\*[\s\S]*?\*\//g, ""), /innerHTML|outerHTML|insertAdjacentHTML/);
  assert.match(CSS, /\.inner \.chat-img \{[^}]*max-width/);
});
