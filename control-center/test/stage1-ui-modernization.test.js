/**
 * Control Center UI Modernization Stage 1 — exact-reference visual assertions.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { NAV_GROUPS, brandMarkSvg, agentAvatarSvg } from "../lib/nav.js";
import { agentArtSrc, rickArtImg } from "../lib/art.js";
import { UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY } from "../lib/modern-home.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("control-center UI modernization Stage 1", () => {
  it("exposes Stage 1 command IA without dropping /multi-ai", () => {
    assert.equal(UNKNOWN_SYSTEM_STATE_COUNTS_AS_HEALTHY, false);
    const flat = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label));
    for (const label of [
      "Command Center",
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
    assert.match(brandMarkSvg(), /portalCore|brand-logo/);
    assert.match(agentAvatarSvg("forge", "software"), /agent-avatar/);
    assert.match(agentArtSrc("scout"), /\/art\/exact-reference\/agents\/agent-spark\.png/);
    assert.match(agentArtSrc("analyst"), /agent-byte/);
    assert.match(agentArtSrc("forge"), /agent-gear/);
    assert.match(agentArtSrc("navigator"), /agent-volt/);
    assert.match(agentArtSrc("operations"), /agent-orbit/);
    assert.match(rickArtImg(), /\/art\/exact-reference\/06-rick-orchestrator\.png/);
    for (const rel of [
      "public/art/exact-reference/REFERENCE_SOURCE.png",
      "public/art/exact-reference/01-header-lab.webp",
      "public/art/exact-reference/05-bottom-desk.webp",
      "public/art/exact-reference/06-rick-orchestrator.png",
      "public/art/exact-reference/07-science-chamber.webp",
      "public/art/exact-reference/agents/agent-spark.png",
      "public/art/exact-reference/agents/agent-byte.png",
      "public/art/exact-reference/agents/agent-gear.png",
      "public/art/exact-reference/agents/agent-volt.png",
      "public/art/exact-reference/agents/agent-orbit.png",
      "public/art/rick/orchestrator.png",
      "public/art/agents/scout.png",
      "public/art/families/memory.png",
      "public/art/lab/desk-clean.png",
      "public/art/lab/header-clean.png",
    ]) {
      assert.ok(existsSync(path.join(ROOT, rel)), `missing art ${rel}`);
    }
  });

  it("serves futuristic shell and modernized key screens with truthful empty states", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /class="sidebar"/);
      assert.match(home.body, /cc-layout-home/);
      assert.doesNotMatch(home.body, /cc-layout-inner/);
      assert.match(home.body, /command-hero|AI COMMAND CENTER/);
      assert.match(home.body, /Chat with Rick/);
      assert.match(home.body, /Agent orchestration|AGENT ORCHESTRATION/i);
      assert.match(home.body, /home-exact-ref|orch-card|ref-layout|home-dense/);
      assert.match(home.body, /\/art\/exact-reference\/06-rick-orchestrator\.png|\/art\/exact-reference\/agents\//);
      assert.match(home.body, /MISSION STATUS/);
      assert.match(home.body, /qa-2x2|Quick actions/i);
      assert.match(home.body, /workflow-instrument|Workflow overview/i);
      assert.match(home.body, /orch-beam|orch-node|AGENT ORCHESTRATION/i);
      assert.match(home.body, /lab-background|lab-foreground|exact-ref-v7|exact-ref-v8|exact-ref-v9|exact-ref-v10|exact-ref-v11/);
      assert.match(home.body, /rick-art-layer|rick-information-layer/);
      assert.match(home.body, /orch-energy-rail|orch-node|orch-machine-v9|orch-bay|orch-machine-v10|orch-machine-v11/);
      assert.match(home.body, /NO ACTIVE TASKS|instrumented/);
      assert.match(home.body, /lab-header-art-plane|lab-header-v9|lab-header-v10|lab-header-v11|lab-header-text-scrim/);
      assert.match(home.body, /exact-ref-v11/);
      assert.match(home.body, /NOT CONNECTED/);
      assert.match(home.body, /PARKED_HUMAN/);
      assert.match(home.body, /nav-link/);
      assert.match(home.body, /brand-logo|AI COMMAND CENTER/);
      assert.doesNotMatch(home.body, /\b12\b.*active agents|98\.6%|247 tasks/i);
      assert.doesNotMatch(home.body, /sk-[A-Za-z0-9]{10,}/);

      const overlay = await httpRequest(base, "GET", "/?reference-overlay=1", {
        headers,
      });
      assert.equal(overlay.status, 200);
      assert.match(overlay.body, /reference-overlay|ref-overlay-on/);
      assert.match(overlay.body, /REFERENCE_SOURCE\.png/);

      const art = await httpRequest(base, "GET", "/art/exact-reference/06-rick-orchestrator.png", {
        headers,
      });
      assert.equal(art.status, 200);

      const chat = await httpRequest(base, "GET", "/chat", { headers });
      assert.equal(chat.status, 200);
      assert.match(chat.body, /Chat with Rick/);
      assert.match(chat.body, /chat-flagship|chat-thread/);
      assert.match(chat.body, /\/art\/exact-reference\/06-rick|\/art\/rick\/orchestrator/);

      const agents = await httpRequest(base, "GET", "/multi-ai", { headers });
      assert.equal(agents.status, 200);
      assert.match(agents.body, /Multi-AI Command Room|agent-grid|Agents/);
      assert.match(agents.body, /COMPLETE/);
      assert.match(agents.body, /view=grid|view=teams|view=live/);
      assert.match(agents.body, /agent-card-art|\/art\//);
      assert.match(agents.body, /cc-layout-inner/);

      const tasks = await httpRequest(base, "GET", "/tasks", { headers });
      assert.equal(tasks.status, 200);
      assert.match(tasks.body, /Inbox|Planned|Active|Waiting|Complete/);
      assert.match(tasks.body, /cc-layout-inner/);

      const system = await httpRequest(base, "GET", "/system", { headers });
      assert.equal(system.status, 200);
      assert.match(system.body, /Technical pages/);
      assert.match(system.body, /cc-layout-inner/);
      assert.doesNotMatch(system.body, /cc-layout-home/);
      assert.match(system.body, /NOT_AUTHORIZED|BUSINESS_OPERATIONS_GATE/);

      const css = await httpRequest(base, "GET", "/styles.css", { headers });
      assert.equal(css.status, 200);
      assert.match(css.body, /cc-layout-home \.app-main/);
      assert.match(css.body, /cc-layout-inner\.app-shell/);
      assert.match(css.body, /overflow-y:\s*auto/);
      assert.match(css.body, /cc-layout-inner \.main/);
      assert.doesNotMatch(
        css.body.replace(/\/\*[\s\S]*?\*\//g, ""),
        /body\.exact-ref-v11\s+\.app-main\s*\{[^}]*overflow:\s*hidden/,
      );

      const income = await httpRequest(base, "GET", "/income", { headers });
      assert.equal(income.status, 200);
      assert.match(income.body, /biz-subnav/);
      assert.match(income.body, /NOT CONNECTED|Income/i);
    });
  });
});
