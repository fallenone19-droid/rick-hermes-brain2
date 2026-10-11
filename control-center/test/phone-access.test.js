import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isTailscaleIp, phoneAccessAllowed } from "../lib/phone-access.js";
import { signSession, verifySession } from "../lib/security.js";

describe("phone access", () => {
  it("allows this PC and Tailscale, and refuses the public internet", () => {
    assert.equal(phoneAccessAllowed("127.0.0.1").kind, "localhost");
    assert.equal(phoneAccessAllowed("::ffff:127.0.0.1").kind, "localhost");
    assert.equal(phoneAccessAllowed("100.64.0.2").kind, "tailscale");
    assert.equal(phoneAccessAllowed("100.127.255.9").kind, "tailscale");
    assert.equal(isTailscaleIp("100.63.0.1"), false);
    assert.equal(isTailscaleIp("100.128.0.1"), false);
    assert.equal(phoneAccessAllowed("8.8.8.8").allow, false);
    assert.equal(phoneAccessAllowed("192.168.1.20").kind, "refused");
  });

  it("drops a session after it expires", () => {
    const secret = "test-session-secret";
    const token = signSession({ sub: "owner", sid: "s_test", exp: Date.now() - 1000 }, secret);
    assert.equal(verifySession(token, secret), null);
    const live = signSession({ sub: "owner", sid: "s_live", exp: Date.now() + 60_000 }, secret);
    assert.equal(verifySession(live, secret).sid, "s_live");
  });
});
