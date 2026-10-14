import test from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login } from "./helpers.js";

test("the running server answers pages at once from the background snapshot", async () => {
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      for (const p of ["/", "/approvals", "/roadmap", "/workers"]) {
        const t0 = Date.now();
        const page = await httpRequest(base, "GET", p, { headers: { cookie } });
        assert.equal(page.status, 200, p);
        assert.ok(Date.now() - t0 < 3000, `${p} took ${Date.now() - t0} ms`);
      }
    },
    { serverEnv: { RICK_CC_HOME_SNAPSHOT: "1" } },
  );
});
