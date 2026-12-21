/**
 * Morty's page in Rick's command center: the real server over real HTTP, with a stand-in for Morty's own server.
 * And the relay client by itself: it only ever sends the token to this PC, and every failure is a sentence, not a crash.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { extractCsrf, httpRequest, login, withTestServer } from "./helpers.js";
import { askMorty } from "../lib/morty-client.js";

const json = (cookie) => ({ cookie, "Content-Type": "application/json", Accept: "application/json" });
/** A stand-in for Morty's internal route: checks the token and echoes the question. */
function fakeMorty(token) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      seen.push({ url: req.url, token: req.headers["x-internal-token"], body: raw });
      res.setHeader("content-type", "application/json");
      if (req.headers["x-internal-token"] !== token) {
        res.statusCode = 403;
        res.end(JSON.stringify({ ok: false, error: "forbidden" }));
        return;
      }
      res.end(JSON.stringify({ ok: true, reply: `Morty heard: ${JSON.parse(raw).message} <b>not html</b>` }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, seen, url: `http://127.0.0.1:${server.address().port}/api/internal/ask` })));
}

describe("Morty's page (real server)", () => {
  it("needs a sign-in and a CSRF token, relays one question to Morty and returns his answer", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-morty-"));
    const tokenFile = path.join(dir, "internal-token.txt");
    fs.writeFileSync(tokenFile, "tok_test_123\n");
    const morty = await fakeMorty("tok_test_123");
    try {
      await withTestServer(
        async ({ base }) => {
          // signed out: the page sends you to the sign-in and the relay refuses
          assert.equal((await httpRequest(base, "GET", "/morty-chat")).status, 302);
          // (the server's own sign-in guard answers before the route does: a redirect to the sign-in page)
          assert.equal((await httpRequest(base, "POST", "/api/morty-chat", { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "hi" }) })).status, 302);
          assert.equal(morty.seen.length, 0);

          const { cookie } = await login(base);
          const page = await httpRequest(base, "GET", "/morty-chat", { headers: { cookie } });
          assert.equal(page.status, 200);
          assert.match(page.body, /<script src="\/morty-chat\.js" defer><\/script>/);
          assert.match(page.body, /href="\/morty-chat"[^>]*>[\s\S]{0,2000}?Morty/); // it is in the side menu
          assert.doesNotMatch(page.body.split('<section class="morty-page"')[1].split("</section>")[0], /<script|style="/); // the content policy allows neither inline
          assert.equal((await httpRequest(base, "GET", "/morty-chat.js", { headers: { cookie } })).status, 200);
          const csrf = extractCsrf(page.body);

          assert.equal((await httpRequest(base, "POST", "/api/morty-chat", { headers: json(cookie), body: JSON.stringify({ message: "hi" }) })).status, 403);
          assert.equal((await httpRequest(base, "POST", "/api/morty-chat", { headers: json(cookie), body: JSON.stringify({ csrf, message: "   " }) })).status, 400);
          assert.equal((await httpRequest(base, "POST", "/api/morty-chat", { headers: json(cookie), body: JSON.stringify({ csrf, message: "x".repeat(20_001) }) })).status, 400);
          assert.equal(morty.seen.length, 0); // none of the refused requests reached Morty

          const ok = await httpRequest(base, "POST", "/api/morty-chat", { headers: json(cookie), body: JSON.stringify({ csrf, message: "what is 2 + 2?" }) });
          assert.equal(ok.status, 200);
          assert.deepEqual(JSON.parse(ok.body), { ok: true, reply: "Morty heard: what is 2 + 2? <b>not html</b>" });
          assert.equal(morty.seen.length, 1);
          assert.equal(morty.seen[0].token, "tok_test_123");

          // Morty stopped: a plain sentence, not a crash
          fs.rmSync(tokenFile);
          const down = await httpRequest(base, "POST", "/api/morty-chat", { headers: json(cookie), body: JSON.stringify({ csrf, message: "are you there?" }) });
          assert.equal(down.status, 502);
          assert.equal(JSON.parse(down.body).error, "Morty is not running. Start him, then ask again.");
        },
        { serverEnv: { MORTY_INTERNAL_URL: morty.url, MORTY_INTERNAL_TOKEN_FILE: tokenFile } },
      );
    } finally {
      morty.server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the relay to Morty", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-morty-client-"));
  const tokenFile = path.join(dir, "t.txt");
  fs.writeFileSync(tokenFile, "tok_abc");
  const env = (o = {}) => ({ MORTY_INTERNAL_TOKEN_FILE: tokenFile, MORTY_INTERNAL_URL: "http://127.0.0.1:8790/api/internal/ask", ...o });

  it("never sends the token to another machine", async () => {
    let called = 0;
    const fetchSpy = async () => { called += 1; return new Response("{}"); };
    for (const url of ["http://192.168.0.9:8790/api/internal/ask", "https://example.com/ask", "http://100.66.64.8:8790/x"]) {
      const r = await askMorty("hi", { env: env({ MORTY_INTERNAL_URL: url }), fetch: fetchSpy });
      assert.equal(r.ok, false, url);
      assert.match(r.error, /must be on this PC/);
    }
    assert.equal(called, 0);
  });

  it("turns every failure into a sentence", async () => {
    const reply = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    const sentences = [];
    const said = async (deps) => { const r = await askMorty("hi", deps); sentences.push(r.error); return r.error; };
    assert.equal(await said({ env: env(), fetch: reply(500, { ok: false }) }), "Morty had a problem answering. Try again, or open his full chat.");
    const emptyFile = path.join(dir, "empty.txt");
    fs.writeFileSync(emptyFile, "\n");
    assert.equal(await said({ env: env({ MORTY_INTERNAL_TOKEN_FILE: emptyFile }) }), "Morty did not start properly. Restart him, then ask again.");
    assert.equal(await said({ env: env(), fetch: reply(200, { ok: false, error: "ECONNRESET at model_router.js:41 (HTTP 502)" }) }), "Morty could not answer that. Try again, or open his full chat.");
    assert.equal(await said({ env: env({ MORTY_INTERNAL_TOKEN_FILE: path.join(dir, "missing") }) }), "Morty is not running. Start him, then ask again.");
    for (const s of sentences) assert.doesNotMatch(s, /HTTP|token|file|\d{3}|[A-Z]{4,}|\(/, s); // no codes, file talk or brackets in what Michael reads
    assert.match((await askMorty("hi", { env: env(), fetch: async () => { throw new Error("ECONNREFUSED"); } })).error, /Could not reach Morty/);
    assert.match((await askMorty("hi", { env: env(), fetch: async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); } })).error, /took too long/);
    assert.match((await askMorty("hi", { env: env({ MORTY_INTERNAL_TOKEN_FILE: path.join(dir, "missing") }) })).error, /not running/);
    assert.deepEqual(await askMorty("hi", { env: env(), fetch: reply(200, { ok: true, reply: "4" }) }), { ok: true, reply: "4" });
  });
});
