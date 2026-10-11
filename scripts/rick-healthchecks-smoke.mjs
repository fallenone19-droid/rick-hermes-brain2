import assert from "node:assert/strict";
import { healthchecksPingUrl, pingHealthchecks } from "./healthchecks-ping.mjs";

const secret = "https://hc-ping.com/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

assert.equal(healthchecksPingUrl({}), "");
assert.equal(healthchecksPingUrl({ RICK_HEALTHCHECKS_PING_URL: "http://example.com/x" }), "");
assert.equal(healthchecksPingUrl({ RICK_HEALTHCHECKS_PING_URL: secret }), secret);

const skipped = await pingHealthchecks({ env: {} });
assert.equal(skipped.skipped, true);
assert.equal(skipped.reason, "NO_URL");

let seenUrl = "";
const ok = await pingHealthchecks({
  env: { RICK_HEALTHCHECKS_PING_URL: secret },
  fetchImpl: async (url, init) => {
    seenUrl = url;
    assert.equal(init.method, "POST");
    assert.equal(init.body, "");
    return { ok: true, status: 200 };
  },
});
assert.equal(ok.ok, true);
assert.equal(ok.skipped, false);
assert.equal(seenUrl, secret);
assert.equal(JSON.stringify(ok).includes(secret), false);
assert.equal(JSON.stringify(ok).includes("eeeeeeeeeeee"), false);

console.log("RICK_HEALTHCHECKS_SMOKE=PASS");
