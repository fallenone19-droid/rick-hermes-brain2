import { BrainCockpit } from "@/components/brain-cockpit";

export default function HomePage() {
  return (
    <main className="relative flex-1">
      <header className="relative isolate min-h-[100svh] overflow-hidden bg-brain-mesh text-paper">
        <div className="pointer-events-none absolute inset-0 bg-grid-fade" aria-hidden />
        <div
          className="pointer-events-none absolute -left-16 top-24 size-64 rounded-full bg-signal/25 blur-3xl animate-pulse-soft"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute right-0 top-1/3 size-80 rounded-full bg-glow/20 blur-3xl animate-pulse-soft"
          aria-hidden
        />

        <nav className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-6 md:px-6">
          <div className="font-display text-lg tracking-tight md:text-xl">
            Hermes Brain
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/command"
              className="rounded-lg border border-signal/40 bg-signal/10 px-3 py-1.5 text-sm text-signal backdrop-blur transition hover:bg-signal/20"
            >
              Command Center
            </a>
            <a
              href="#cockpit"
              className="rounded-lg border border-paper/20 bg-paper/5 px-3 py-1.5 text-sm text-paper/90 backdrop-blur transition hover:bg-paper/10"
            >
              Open cockpit
            </a>
          </div>
        </nav>

        <div className="relative z-10 mx-auto flex min-h-[calc(100svh-5.5rem)] w-full max-w-6xl flex-col justify-center px-4 pb-20 pt-8 md:px-6">
          <p className="animate-rise font-mono text-xs tracking-[0.28em] text-signal uppercase">
            Cursor × Hermes × Ollama
          </p>
          <h1 className="animate-rise-delay mt-4 max-w-3xl font-display text-5xl leading-[0.95] tracking-tight md:text-7xl">
            Hermes Brain
          </h1>
          <p className="animate-rise-delay mt-6 max-w-xl text-lg text-paper/75 md:text-xl">
            Your agent&apos;s mind lives here — Cursor-authored skills, Ollama
            Cloud or local models, export straight into Hermes.
          </p>
          <div className="animate-rise-delay mt-10 flex flex-wrap gap-3">
            <a
              href="#cockpit"
              className="inline-flex h-11 items-center rounded-lg bg-signal px-5 text-sm font-semibold text-ink transition hover:brightness-105"
            >
              Connect the brain
            </a>
            <a
              href="https://docs.ollama.com/integrations/hermes"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center rounded-lg border border-paper/25 px-5 text-sm text-paper/90 transition hover:bg-paper/5"
            >
              Hermes + Ollama docs
            </a>
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-paper to-transparent" />
      </header>

      <BrainCockpit />
    </main>
  );
}
