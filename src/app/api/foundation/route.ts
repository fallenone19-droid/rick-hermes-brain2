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
  const factoriesBlocked = /STRAY|factories remain/i.test(activeText);

  return NextResponse.json({
    activePhase: "PHASE 2 Research (on Phase 0/1 foundation)",
    nextPhase: "PHASE 3 Book Intelligence (blocked until Research accepted)",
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
      foundation: "npm run smoke:foundation",
    },
    strayRule:
      "If asked for book/video/coding/Etsy factories now: reply STRAY and return to Phase 2 Research / foundation.",
  });
}
