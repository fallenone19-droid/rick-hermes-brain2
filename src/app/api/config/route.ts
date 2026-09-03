import path from "node:path";
import { NextResponse } from "next/server";
import {
  buildHermesConfigYaml,
  buildHermesEnvExample,
} from "@/lib/hermes-config";
import { listSkills, skillsRootPath } from "@/lib/skills";
import type { ProviderMode } from "@/lib/types";

export async function GET() {
  const skills = await listSkills();
  return NextResponse.json({
    skills,
    skillsDir: skillsRootPath(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    mode?: Exclude<ProviderMode, "demo">;
    model?: string;
  };
  const mode = body.mode ?? "cloud";
  const model =
    body.model ??
    (mode === "local" ? "gemma4:31b" : "qwen3.5:cloud");
  const skillsDirAbs = path.resolve(skillsRootPath());

  return NextResponse.json({
    configYaml: buildHermesConfigYaml({ mode, model, skillsDirAbs }),
    envExample: buildHermesEnvExample(mode),
    skillsDirAbs,
    installHint:
      "curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash",
  });
}
