import fs from "node:fs/promises";
import path from "node:path";
import type { CollectedDoc, ResearchSource } from "@/lib/rick-research/types";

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

async function fetchWeb(url: string): Promise<{ ok: boolean; text: string; error?: string }> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "RickResearchBot/0.1 (+local)" },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      return { ok: false, text: "", error: `HTTP ${res.status}` };
    }
    const text = await res.text();
    // Keep a bounded plain-ish excerpt
    const stripped = text
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 6000);
    return { ok: true, text: stripped };
  } catch (err) {
    return {
      ok: false,
      text: "",
      error: err instanceof Error ? err.message : String(err),
    };
  }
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
      const result = await fetchWeb(source.url);
      docs.push({
        sourceId: source.id,
        title: source.name,
        url: source.url,
        text: result.text,
        collectedAt: now,
        dataKind: "LIVE",
        ok: result.ok,
        error: result.error,
      });
    }
  }

  return docs;
}
