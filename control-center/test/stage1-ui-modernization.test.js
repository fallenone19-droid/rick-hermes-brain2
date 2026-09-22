/**
 * Control Center UI Modernization Stage 1 — shell IA + preserved truth.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { NAV_GROUPS } from "../lib/nav.js";
import { UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY } from "../lib/modern-home.js";

describe("control-center UI modernization Stage 1", () => {
  it("exposes Stage 1 command IA without dropping /multi-ai", () => {
    assert.equal(UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY, false);
    const flat = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label));
    for (const label of [
      "Home",
      "Rick",
      "Tasks",
      "Projects",
      "Agents",
      "Approvals",
    ]) {
      assert.ok(flat.includes(label), `missing nav ${label}`);
    }
    assert.ok(NAV_GROUPS.some((g) => g.id === "business"));
    assert.ok(NAV_GROUPS.some((g) => g.id === "system"));
    assert.ok(
      NAV_GROUPS.some((g) =>
        g.items.some((i) => i.href === "/multi-ai" && i.locked !== true),
      ),
    );
  });

  it("serves premium shell and modernized key screens with truthful empty states", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /class="sidebar"/);
      assert.match(home.body, /Mission Control|command-console/);
      assert.match(home.body, /Chat with Rick/);
      assert.match(home.body, /NOT CONNECTED/);
      assert.match(home.body, /PARKED_HUMAN/);
      assert.match(home.body, /nav-link/);

      const chat = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(chat.status, 200);
      assert.match(chat.body, /Chat with Rick/);
      assert.match(chat.body, /chat-flagship|chat-thread/);

      const agents = await httpRequest(base, "GET", "/multi-ai", { headers });
      assert.equal(agents.status, 200);
      assert.match(agents.body, /agent-grid|Agents/);
      assert.match(agents.body, /COMPLETE/);

      const tasks = await httpRequest(base, "GET", "/tasks", { headers });
      assert.equal(tasks.status, 200);
      assert.match(tasks.body, /Planned|Active|Waiting|Completed/);

      const system = await httpRequest(base, "GET", "/system", { headers });
      assert.equal(system.status, 200);
      assert.match(system.body, /Technical pages/);
      assert.match(system.body, /NOT_AUTHORIZED|BUSINESS_OPERATIONS_GATE/);
    });
  });
});
