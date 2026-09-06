"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, Radio, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Project = {
  id: string;
  name: string;
  domain: string;
  status: string;
  summary: string;
  nextStep: string;
  confidence: string;
};

type Intel = {
  id: string;
  niche: string;
  signal: string;
  source: string;
  confidence: string;
};

type Rec = {
  id: string;
  title: string;
  rationale: string[];
  priority: string;
  projectId?: string;
};

type Brief = {
  id: string;
  headline: string;
  lines: string[];
  generatedAt: string;
};

type Payload = {
  ok: boolean;
  projects: Project[];
  intel: Intel[];
  recommendations: Rec[];
  brief: Brief | null;
  dashboard: {
    activeProjects: number;
    intelCount: number;
    recommendationCount: number;
  };
  error?: string;
};

export function CommandDashboard() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function load() {
    startTransition(async () => {
      try {
        setError(null);
        const res = await fetch("/api/command", { cache: "no-store" });
        const json = (await res.json()) as Payload;
        if (!json.ok) {
          setError(json.error ?? "Command Center failed to load");
          return;
        }
        setData(json);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  }

  useEffect(() => {
    load();
  }, []);

  const active = (data?.projects ?? []).filter((p) => p.status === "active");
  const other = (data?.projects ?? []).filter((p) => p.status !== "active");

  return (
    <div className="relative isolate min-h-[100svh] overflow-hidden bg-brain-mesh text-paper">
      <div className="pointer-events-none absolute inset-0 bg-grid-fade" aria-hidden />
      <div
        className="pointer-events-none absolute -left-20 top-24 size-72 rounded-full bg-signal/20 blur-3xl animate-pulse-soft"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute right-0 top-1/3 size-96 rounded-full bg-glow/15 blur-3xl animate-pulse-soft"
        aria-hidden
      />

      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 py-8 md:px-6">
        <nav className="flex items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] tracking-[0.28em] text-signal uppercase">
              Phase 15
            </p>
            <h1 className="mt-1 font-display text-3xl tracking-tight md:text-4xl">
              Rick Command Center
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="border-paper/25 bg-paper/5 text-paper hover:bg-paper/10"
              onClick={load}
              disabled={pending}
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Refresh
            </Button>
            <Link
              href="/"
              className="rounded-lg border border-paper/20 bg-paper/5 px-3 py-1.5 text-sm text-paper/90 backdrop-blur transition hover:bg-paper/10"
            >
              Cockpit
            </Link>
          </div>
        </nav>

        <p className="animate-rise mt-4 max-w-2xl text-paper/75">
          Active projects, market intelligence, and Rick recommends — stated
          sources only. Never invents revenue, RPM, or accuracy.
        </p>

        <div className="mt-6 flex flex-wrap gap-3 font-mono text-xs text-paper/70">
          <span className="rounded-md border border-paper/15 bg-ink/30 px-3 py-1.5">
            active {data?.dashboard.activeProjects ?? "—"}
          </span>
          <span className="rounded-md border border-paper/15 bg-ink/30 px-3 py-1.5">
            intel {data?.dashboard.intelCount ?? "—"}
          </span>
          <span className="rounded-md border border-paper/15 bg-ink/30 px-3 py-1.5">
            recommends {data?.dashboard.recommendationCount ?? "—"}
          </span>
          <span className="rounded-md border border-signal/30 bg-signal/10 px-3 py-1.5 text-signal">
            inventedMetricsForbidden=true
          </span>
        </div>

        {error ? (
          <div className="mt-8 rounded-xl border border-red-400/30 bg-red-950/40 p-4 text-sm text-red-100">
            {error}
          </div>
        ) : null}

        {!data && !error ? (
          <div className="mt-16 flex items-center gap-3 text-paper/60">
            <Loader2 className="size-5 animate-spin" />
            Loading Command Center…
          </div>
        ) : null}

        {data ? (
          <div className="mt-10 grid gap-10 lg:grid-cols-3">
            <section className="animate-rise lg:col-span-1">
              <header className="mb-4 flex items-center gap-2">
                <Radio className="size-4 text-signal" />
                <h2 className="font-display text-xl">Active projects</h2>
              </header>
              <ul className="space-y-4">
                {active.length === 0 ? (
                  <li className="text-sm text-paper/55">
                    No active projects — register with `command_projects`.
                  </li>
                ) : (
                  active.map((p) => (
                    <li
                      key={p.id}
                      className="border-b border-paper/10 pb-4 last:border-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-medium text-paper">{p.name}</p>
                          <p className="mt-1 text-sm text-paper/60">
                            {p.summary}
                          </p>
                        </div>
                        <Badge
                          variant="secondary"
                          className="shrink-0 bg-moss/40 text-paper"
                        >
                          {p.domain}
                        </Badge>
                      </div>
                      <p className="mt-2 font-mono text-xs text-signal/90">
                        next: {p.nextStep}
                      </p>
                    </li>
                  ))
                )}
              </ul>
              {other.length > 0 ? (
                <div className="mt-6">
                  <p className="mb-2 font-mono text-[11px] tracking-wider text-paper/45 uppercase">
                    Other
                  </p>
                  <ul className="space-y-2 text-sm text-paper/55">
                    {other.map((p) => (
                      <li key={p.id}>
                        [{p.status}] {p.name}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            <section className="animate-rise-delay lg:col-span-1">
              <header className="mb-4 flex items-center gap-2">
                <Sparkles className="size-4 text-glow" />
                <h2 className="font-display text-xl">Market intelligence</h2>
              </header>
              <ul className="space-y-4">
                {data.intel.length === 0 ? (
                  <li className="text-sm text-paper/55">
                    No intel yet — add with `command_intel` (cite source).
                  </li>
                ) : (
                  data.intel.map((i) => (
                    <li
                      key={i.id}
                      className="border-b border-paper/10 pb-4 last:border-0"
                    >
                      <p className="font-medium text-paper">{i.niche}</p>
                      <p className="mt-1 text-sm text-paper/70">{i.signal}</p>
                      <p className="mt-2 font-mono text-[11px] text-paper/45">
                        source: {i.source} · conf {i.confidence}
                      </p>
                    </li>
                  ))
                )}
              </ul>
            </section>

            <section className="animate-rise-delay lg:col-span-1">
              <header className="mb-4 flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex size-4 items-center justify-center rounded-sm bg-signal text-[10px] font-bold text-ink",
                  )}
                >
                  R
                </span>
                <h2 className="font-display text-xl">Rick recommends</h2>
              </header>
              {data.brief ? (
                <p className="mb-4 text-sm text-signal/90">
                  {data.brief.headline}
                </p>
              ) : null}
              <ul className="space-y-4">
                {data.recommendations.length === 0 ? (
                  <li className="text-sm text-paper/55">
                    No recommendations — run `command_recommend`.
                  </li>
                ) : (
                  data.recommendations.map((r) => (
                    <li
                      key={r.id}
                      className="border-b border-paper/10 pb-4 last:border-0"
                    >
                      <div className="flex items-center gap-2">
                        <Badge className="bg-signal/20 text-signal capitalize">
                          {r.priority}
                        </Badge>
                        <p className="font-medium text-paper">{r.title}</p>
                      </div>
                      <ul className="mt-2 space-y-1 text-sm text-paper/60">
                        {r.rationale.slice(0, 2).map((line) => (
                          <li key={line}>• {line}</li>
                        ))}
                      </ul>
                    </li>
                  ))
                )}
              </ul>
            </section>
          </div>
        ) : null}

        <p className="mt-16 border-t border-paper/10 pt-6 font-mono text-[11px] text-paper/40">
          Shared vault landing: RICK/Command/ · recommend ≠ auto-start factories ·
          Cloud Rick ↔ Local Rick
        </p>
      </div>
    </div>
  );
}
