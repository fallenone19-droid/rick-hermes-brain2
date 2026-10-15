import type { LocalSiteProspect, LocalSitesResearchBundle } from "./types.js";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

export function assertProspect(p: LocalSiteProspect, index: number): string | null {
  if (!p || typeof p !== "object") return `prospects[${index}] is not an object`;
  if (!p.prospectId || typeof p.prospectId !== "string") {
    return `prospects[${index}].prospectId is required`;
  }
  if (!p.displayName?.trim()) return `prospects[${index}].displayName is required`;
  if (!p.demoSlug?.trim() || !SLUG.test(p.demoSlug)) {
    return `prospects[${index}].demoSlug must be a lowercase slug`;
  }
  if (!p.heroHeadline?.trim()) return `prospects[${index}].heroHeadline is required`;
  if (!Array.isArray(p.services) || p.services.length < 1) {
    return `prospects[${index}].services must be a non-empty array`;
  }
  for (const [si, s] of p.services.entries()) {
    if (!s?.title?.trim() || !s?.blurb?.trim()) {
      return `prospects[${index}].services[${si}] needs title and blurb`;
    }
  }
  const b = p.brand;
  if (!b || !HEX.test(b.primary) || !HEX.test(b.accent) || !HEX.test(b.surface) || !HEX.test(b.text)) {
    return `prospects[${index}].brand colors must be #RRGGBB hex`;
  }
  return null;
}

export function validateResearchBundle(raw: unknown): { ok: true; bundle: LocalSitesResearchBundle } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Research bundle is not an object" };
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== 1) return { ok: false, error: "schemaVersion must be 1" };
  if (!Array.isArray(o.prospects) || o.prospects.length === 0) {
    return { ok: false, error: "prospects must be a non-empty array" };
  }
  const prospects: LocalSiteProspect[] = [];
  for (let i = 0; i < o.prospects.length; i++) {
    const problem = assertProspect(o.prospects[i] as LocalSiteProspect, i);
    if (problem) return { ok: false, error: problem };
    prospects.push(o.prospects[i] as LocalSiteProspect);
  }
  const slugs = new Set<string>();
  for (const p of prospects) {
    if (slugs.has(p.demoSlug)) return { ok: false, error: `duplicate demoSlug: ${p.demoSlug}` };
    slugs.add(p.demoSlug);
  }
  return {
    ok: true,
    bundle: {
      schemaVersion: 1,
      roadmapItem: String(o.roadmapItem ?? "income-local-sites-demos"),
      taskId: o.taskId != null ? String(o.taskId) : undefined,
      updatedAt: o.updatedAt != null ? String(o.updatedAt) : undefined,
      prospects,
    },
  };
}
