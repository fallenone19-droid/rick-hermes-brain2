import { normalizeRelPath } from "./scope";
import type { ImpactAnalysis, PlannedFileEdit, SelectedContextFile } from "./types";

/**
 * Change-impact analysis: planned edits plus import/importer dependents.
 * Incomplete plans (missing required dependents) fail closed.
 */
export function analyzeChangeImpact(opts: {
  plannedEdits: PlannedFileEdit[];
  context: SelectedContextFile[];
}): ImpactAnalysis {
  const planned = [
    ...new Set(opts.plannedEdits.map((e) => normalizeRelPath(e.path))),
  ].sort();
  const byPath = new Map(opts.context.map((c) => [c.path, c]));
  const impacted = new Set<string>(planned);
  const findings: ImpactAnalysis["findings"] = [];

  for (const p of planned) {
    const ctx = byPath.get(p);
    if (!ctx) {
      findings.push({
        path: p,
        reason: "planned file missing from selected context",
        required: true,
      });
      continue;
    }
    for (const imp of ctx.imports) {
      impacted.add(imp);
      findings.push({
        path: imp,
        reason: `${p} imports ${imp}`,
        required: false,
      });
    }
    for (const importer of ctx.importedBy) {
      impacted.add(importer);
      findings.push({
        path: importer,
        reason: `${importer} imports ${p}`,
        required: true,
      });
    }
  }

  const impactedList = [...impacted].sort();
  const missingFromPlan = impactedList.filter((p) => {
    const f = findings.find((x) => x.path === p && x.required);
    return Boolean(f) && !planned.includes(p);
  });
  const extraInPlan = planned.filter((p) => !impactedList.includes(p));

  return {
    planned,
    impacted: impactedList,
    missingFromPlan,
    extraInPlan,
    findings,
    complete: missingFromPlan.length === 0,
  };
}
