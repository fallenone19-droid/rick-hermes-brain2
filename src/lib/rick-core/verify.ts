import fs from "node:fs/promises";
import path from "node:path";
import type { VerifyResult } from "@/lib/rick-core/types";

export async function verifyCoreFoundation(): Promise<VerifyResult> {
  const checks: VerifyResult["checks"] = [];
  const paths: Array<[string, string]> = [
    ["locked_plan", path.join(process.cwd(), "rick", "LOCKED-PLAN.md")],
    ["active_phase", path.join(process.cwd(), "rick", "ACTIVE-PHASE.md")],
    ["skills_root", path.join(process.cwd(), ".hermes", "skills")],
    ["memory_dir", path.join(process.cwd(), ".hermes", "memory")],
    ["vault_template_rick", path.join(process.cwd(), "vault", "RICK")],
    ["rick_core_lib", path.join(process.cwd(), "src", "lib", "rick-core")],
    ["research_queue", path.join(process.cwd(), "src", "lib", "rick-core", "research.ts")],
    ["rick_research_lib", path.join(process.cwd(), "src", "lib", "rick-research")],
    ["rick_books_lib", path.join(process.cwd(), "src", "lib", "rick-books")],
    ["rick_video_lib", path.join(process.cwd(), "src", "lib", "rick-video")],
    ["rick_repurpose_lib", path.join(process.cwd(), "src", "lib", "rick-repurpose")],
    ["rick_coding_lib", path.join(process.cwd(), "src", "lib", "rick-coding")],
    ["rick_websites_lib", path.join(process.cwd(), "src", "lib", "rick-websites")],
    ["rick_etsy_lib", path.join(process.cwd(), "src", "lib", "rick-etsy")],
    ["rick_opportunity_lib", path.join(process.cwd(), "src", "lib", "rick-opportunity")],
    ["research_fixtures", path.join(process.cwd(), "vault", "RICK", "Research", "fixtures")],
    ["books_story_bibles", path.join(process.cwd(), "vault", "BOOKS", "Story Bibles")],
    ["videos_scenes", path.join(process.cwd(), "vault", "VIDEOS", "Scenes")],
    ["videos_repurpose", path.join(process.cwd(), "vault", "VIDEOS", "Repurpose")],
    ["phase5_spec", path.join(process.cwd(), "rick", "core", "PHASE-5-SPEC.md")],
    ["phase6_spec", path.join(process.cwd(), "rick", "core", "PHASE-6-SPEC.md")],
    ["phase7_spec", path.join(process.cwd(), "rick", "core", "PHASE-7-SPEC.md")],
    ["phase8_spec", path.join(process.cwd(), "rick", "core", "PHASE-8-SPEC.md")],
    ["phase9_spec", path.join(process.cwd(), "rick", "core", "PHASE-9-SPEC.md")],
    ["websites_projects", path.join(process.cwd(), "vault", "WEBSITES", "Projects")],
    ["etsy_products", path.join(process.cwd(), "vault", "ETSY", "Products")],
    ["business_opportunities", path.join(process.cwd(), "vault", "BUSINESS", "Opportunities")],
    ["phase4_spec", path.join(process.cwd(), "rick", "core", "PHASE-4-SPEC.md")],
    ["vault_sync_doc", path.join(process.cwd(), "rick", "VAULT-SYNC.md")],
    ["vault_active_phase", path.join(process.cwd(), "vault", "RICK", "Core", "ACTIVE-PHASE.md")],
  ];

  for (const [name, p] of paths) {
    try {
      await fs.access(p);
      checks.push({ name, ok: true, detail: p });
    } catch {
      checks.push({ name, ok: false, detail: `missing: ${p}` });
    }
  }

  try {
    const activeText = await fs.readFile(paths[1][1], "utf8");
    // Foundation Phases 0–9 shipped; ACTIVE-PHASE now tracks later locked-plan
    // stages (e.g. Stage 605). Accept either classic PHASE N or Stage 5xx/6xx.
    const onActiveTracker =
      /PHASE\s*[0-9]|Stage\s*[0-9]{2,3}|Opportunity Engine|LOCKED PLAN|tenant-isolation|Command Center/i.test(
        activeText,
      );
    checks.push({
      name: "active_is_foundation",
      ok: onActiveTracker,
      detail: onActiveTracker
        ? "ACTIVE-PHASE names foundation phase or later locked-plan stage"
        : "ACTIVE-PHASE missing phase/stage tracker signal",
    });
  } catch {
    checks.push({
      name: "active_is_foundation",
      ok: false,
      detail: "could not read ACTIVE-PHASE",
    });
  }

  return { ok: checks.every((c) => c.ok), checks };
}

export function formatVerify(result: VerifyResult): string {
  return [
    `Verify: ${result.ok ? "PASS" : "FAIL"}`,
    ...result.checks.map(
      (c) => `- [${c.ok ? "ok" : "FAIL"}] ${c.name}: ${c.detail}`,
    ),
  ].join("\n");
}
