import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  rejectClientRoleEscalation,
  CANONICAL_OWNER_PRINCIPAL_ID,
} from "../lib/auth.js";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

describe("auth", () => {
  it("rejects bad password and supports remote sign-out", async () => {
    await withTestServer(async ({ base }) => {
      const bad = await httpRequest(base, "POST", "/login", {
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "password=nope-nope-nope",
      });
      assert.equal(bad.status, 401);

      const { cookie } = await login(base);
      const settings = await httpRequest(base, "GET", "/settings", { headers: { cookie } });
      assert.equal(settings.status, 200);
      assert.match(settings.body, /Sign out all sessions/);
      const csrf = extractCsrf(settings.body);
      const out = await httpRequest(base, "POST", "/settings/signout-all", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}`,
      });
      assert.equal(out.status, 302);
      const after = await httpRequest(base, "GET", "/inbox", { headers: { cookie } });
      assert.equal(after.status, 302);
    });
  });

  it("locks an address after eight wrong passwords", async () => {
    await withTestServer(async ({ base }) => {
      let locked = null;
      for (let i = 0; i < 9; i += 1) {
        locked = await httpRequest(base, "POST", "/login", {
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: "password=nope-nope-nope",
        });
      }
      assert.equal(locked.status, 401);
      assert.match(locked.body, /LOCKED/);
    });
  });

  it("Identity Boundary: client role field cannot escalate to OWNER", () => {
    assert.equal(
      rejectClientRoleEscalation({ role: "owner" }).ok,
      false,
    );
    assert.equal(
      rejectClientRoleEscalation({ sub: "michael" }).ok,
      false,
    );
    assert.equal(
      rejectClientRoleEscalation({
        principalId: "prin:rick/owner/hack",
      }).ok,
      false,
    );
    assert.equal(rejectClientRoleEscalation({ role: "viewer" }).ok, true);
    assert.ok(CANONICAL_OWNER_PRINCIPAL_ID.startsWith("prin:rick/owner/"));
    assert.ok(!CANONICAL_OWNER_PRINCIPAL_ID.toLowerCase().includes("michael"));
  });

  it("Identity Boundary: revoked session fails closed for sensitive routes", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const settings = await httpRequest(base, "GET", "/settings", {
        headers: { cookie },
      });
      assert.equal(settings.status, 200);
      const csrf = extractCsrf(settings.body);
      const out = await httpRequest(base, "POST", "/settings/signout-all", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}`,
      });
      assert.equal(out.status, 302);
      // After revoke, sensitive page must fail closed (redirect to login).
      const after = await httpRequest(base, "GET", "/settings", {
        headers: { cookie },
      });
      assert.equal(after.status, 302);
      // Escalation body on CSRF path must be rejected even with a fresh session.
      const { cookie: cookie2 } = await login(base);
      const settings2 = await httpRequest(base, "GET", "/settings", {
        headers: { cookie: cookie2 },
      });
      const csrf2 = extractCsrf(settings2.body);
      const escalate = await httpRequest(base, "POST", "/settings/signout-all", {
        headers: {
          cookie: cookie2,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf2)}&role=owner`,
      });
      assert.equal(escalate.status, 403);
      assert.match(escalate.body, /client_role_escalation_rejected|Identity Boundary/);
    });
  });
});
