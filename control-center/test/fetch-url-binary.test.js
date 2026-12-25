/**
 * 2026-12-25: fetch_url on a PNG pasted ~20k chars of binary into the context, overflowed the model window and
 * the server answered 500. Binary bodies now get a one-line description and the right next step.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { describeFetchedBody } from "../lib/rick-security-tools.js";

const res = (ct, status = 200) => ({ status, headers: { get: (k) => (k.toLowerCase() === "content-type" ? ct : null) } });
const ab = (buf) => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

test("a PNG by magic bytes (even with a lying content-type) is described, never dumped; the hint names curl + attach", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(5000, 7)]);
  const out = describeFetchedBody(res("text/html"), "https://x.y/thumb/27539-4-rick-and-morty.png", ab(png));
  assert.match(out, /^status 200\nBINARY CONTENT, not text: png/);
  assert.match(out, /curl -sL -o \/tmp\/27539-4-rick-and-morty\.png "https:\/\/x\.y\/thumb\/27539-4-rick-and-morty\.png"/);
  assert.match(out, /attach_file_to_chat/);
  assert.ok(out.length < 600, "short");
});

test("octet-stream, zip and a body with NUL bytes are binary; html, json and plain text come through as before", () => {
  assert.match(describeFetchedBody(res("application/octet-stream"), "https://a/b", ab(Buffer.from("abc"))), /BINARY CONTENT/);
  assert.match(describeFetchedBody(res("application/zip"), "https://a/b.zip", ab(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]))), /BINARY CONTENT, not text: zip/);
  assert.match(describeFetchedBody(res("text/plain"), "https://a/b", ab(Buffer.from("ab\u0000cd"))), /BINARY CONTENT/);
  assert.equal(describeFetchedBody(res("text/html; charset=utf-8"), "https://a/", ab(Buffer.from("<html>hi</html>"))), "status 200\n<html>hi</html>");
  assert.equal(describeFetchedBody(res("application/json"), "https://a/", ab(Buffer.from('{"a":1}'))), 'status 200\n{"a":1}');
  assert.equal(describeFetchedBody(res(""), "https://a/", ab(Buffer.from("no header, plain text"))), "status 200\nno header, plain text");
  assert.match(describeFetchedBody(res("image/svg+xml"), "https://a/i.svg", ab(Buffer.from("<svg/>"))), /^status 200\n<svg\/>$/, "svg is text");
});
