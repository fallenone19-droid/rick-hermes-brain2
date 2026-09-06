import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { verifyCoreFoundation } from "@/lib/rick-core/verify";
import { VAULT_DIRECTORIES, resolveVaultRoot } from "@/lib/rick-core/obsidian";

export const runtime = "nodejs";

async function readActivePhase(): Promise<string> {
  const p = path.join(process.cwd(), "rick", "ACTIVE-PHASE.md");
  try {
    return await fs.readFile(p, "utf8");
  } catch {
    return "";
  }
}

export async function GET() {
  const activeText = await readActivePhase();
  const verify = await verifyCoreFoundation();
  const phase0LivePending = /Live cockpit smoke|live Ollama/i.test(activeText);
  const factoriesBlocked = /STRAY|factories remain|one-shot/i.test(activeText);

  return NextResponse.json({
    activePhase: "PHASE 9 Opportunity Engine (on Phase 0–8 foundation)",
    nextPhase: "PHASE 10 AI Lab (blocked until Opportunity Engine accepted)",
    factoriesBlocked,
    phase0LivePending,
    verifyOk: verify.ok,
    verify,
    vaultRoot: resolveVaultRoot(),
    vaultDirCount: VAULT_DIRECTORIES.length,
    smokeCommands: {
      phase0: "npm run smoke:phase0",
      phase1: "npm run smoke:phase1",
      phase2: "npm run smoke:phase2",
      phase3: "npm run smoke:phase3",
      phase4: "npm run smoke:phase4",
      phase5: "npm run smoke:phase5",
      phase6: "npm run smoke:phase6",
      phase7: "npm run smoke:phase7",
      phase8: "npm run smoke:phase8",
      phase9: "npm run smoke:phase9",
      foundation: "npm run smoke:foundation",
    },
    strayRule: "If asked for one-shot 30-min renders, factory dumps, random MMO lists, Phase 10+, or a whole-book dump: reply STRAY and return to Phase 9 Opportunity Engine / Etsy / Website / Coding / Video / Book Intelligence.",
  });
}
