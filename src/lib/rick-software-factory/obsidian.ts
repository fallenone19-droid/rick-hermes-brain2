/**
 * Obsidian projection for Software Factory projects.
 */
import type { SoftwareProject } from "./types";
import { proposeVaultWrite, applyVaultWrite } from "@/lib/rick-core/obsidian";
import { formatResult } from "./engine";

export function factoryNoteRelPath(projectId: string): string {
  return `RICK/Software Factory/${projectId}.md`;
}

export function formatFactoryNote(project: SoftwareProject): string {
  return [
    `# ${project.name}`,
    "",
    formatResult(project),
    "",
    "_Canonical: `.hermes/memory/software-factory/`_",
  ].join("\n");
}

export async function projectFactoryNote(
  project: SoftwareProject,
): Promise<{ relPath: string }> {
  const relPath = factoryNoteRelPath(project.id);
  const proposed = proposeVaultWrite({
    relPath,
    content: formatFactoryNote(project),
    mode: "overwrite",
  });
  await applyVaultWrite(proposed, { approved: true });
  return { relPath };
}
