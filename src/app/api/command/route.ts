import { NextResponse } from "next/server";
import {
  commandBrief,
  commandRecommend,
  commandStatus,
} from "@/lib/rick-command/pipeline";
import {
  getCommandStore,
  listIntel,
  listProjects,
  listRecommendations,
} from "@/lib/rick-command/store";

export const runtime = "nodejs";

export async function GET() {
  try {
    await getCommandStore(); // ensure seeded
    const [projects, intel, recommendations, status, brief] = await Promise.all([
      listProjects(),
      listIntel(),
      listRecommendations(),
      commandStatus({ detail: true }),
      commandBrief(),
    ]);
    // Refresh recommendations if empty
    const recs =
      recommendations.length > 0
        ? recommendations
        : (await commandRecommend()).recommendations ?? [];

    return NextResponse.json({
      ok: true,
      phase: 15,
      inventedMetricsForbidden: true,
      projects,
      intel,
      recommendations: recs,
      brief: brief.brief ?? null,
      statusText: status.text,
      dashboard: {
        activeProjects: projects.filter((p) => p.status === "active").length,
        intelCount: intel.length,
        recommendationCount: recs.length,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}
