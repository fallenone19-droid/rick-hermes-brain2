/**
 * Legacy collect path — fixtures/manual unchanged.
 * Known-URL web sources use Stage 4 PAGE_FETCH adapter (SSRF-safe).
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { CollectedDoc, ResearchSource } from "@/lib/rick-research/types";
import { fetchResearchPage } from "@/lib/rick-research/adapters/page-fetch";
import { newResearchId } from "@/lib/rick-research/ids";

const FIXTURE_DIR = path.join(
  process.cwd(),
  "vault",
  "RICK",
  "Research",
  "fixtures",
);

async function readFixture(name: string): Promise<string> {
  const full = path.join(FIXTURE_DIR, name);
  return fs.readFile(full, "utf8");
}

export async function collectFromSources(
  sources: ResearchSource[],
  opts?: { manualNotes?: string },
): Promise<CollectedDoc[]> {
  const docs: CollectedDoc[] = [];
  const now = new Date().toISOString();

  for (const source of sources) {
    if (source.kind === "fixture") {
      const file =
        source.id === "fixture_yt_kids_constraints"
          ? "kids-content-constraints.md"
          : "preschool-story-patterns.md";
      try {
        const text = await readFixture(file);
        docs.push({
          sourceId: source.id,
          title: source.name,
          text,
          collectedAt: now,
          dataKind: "FIXTURE",
          ok: true,
        });
      } catch (err) {
        docs.push({
          sourceId: source.id,
          title: source.name,
          text: "",
          collectedAt: now,
          dataKind: "FIXTURE",
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      continue;
    }

    if (source.kind === "manual") {
      docs.push({
        sourceId: source.id,
        title: source.name,
        text: opts?.manualNotes?.trim() || "",
        collectedAt: now,
        dataKind: "ESTIMATE",
        ok: Boolean(opts?.manualNotes?.trim()),
        error: opts?.manualNotes?.trim() ? undefined : "No manual notes provided",
      });
      continue;
    }

    if (source.kind === "web" && source.url) {
      const result = await fetchResearchPage({
        url: source.url,
        runId: newResearchId("rr"),
        query: source.name,
      });
      docs.push({
        sourceId: source.id,
        title: result.page?.title || source.name,
        url: result.finalUrl ?? source.url,
        text: result.page?.text ?? "",
        collectedAt: result.retrievedAt || now,
        dataKind: "LIVE",
        ok: result.status === "SUCCESS",
        error:
          result.status === "SUCCESS"
            ? undefined
            : result.errorMessage ?? result.status,
      });
    }
  }

  return docs;
}
