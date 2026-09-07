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
import {
  enforceRateLimit,
  isLoopbackRequest,
  privateCorsHeaders,
} from "@/lib/rick-cyber/api-guard";
import { safeErrorMessage } from "@/lib/rick-cyber/redact";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const limited = enforceRateLimit("command", req);
  if (limited) return limited;
  if (!isLoopbackRequest(req)) {
    return NextResponse.json({ ok: false, error: "Loopback-only" }, { status: 403 });
  }
  try {
    await getCommandStore();
    const [projects, intel, recommendations, status, brief] = await Promise.all([
      listProjects(),
      listIntel(),
      listRecommendations(),
      commandStatus({ detail: true }),
      commandBrief(),
    ]);
    const recs =
      recommendations.length > 0
        ? recommendations
        : (await commandRecommend()).recommendations ?? [];

    return NextResponse.json(
      {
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
      },
      { headers: privateCorsHeaders(req) },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: safeErrorMessage(err) },
      { status: 500, headers: privateCorsHeaders(req) },
    );
  }
}
