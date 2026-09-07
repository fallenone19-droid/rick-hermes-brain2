/**
 * Safe Control Deck analytics scheduler — READ-ONLY sync only.
 * Conservative cadence. No spend/publish/deploy.
 */
import { syncControlDeckAnalytics } from "./sync";
import {
  loadSchedulerPersist,
  loadSyncBounds,
  saveSchedulerPersist,
} from "./persistence";
import type { SyncRunStatus } from "./types";

export type ControlDeckSchedulerState = {
  running: boolean;
  lastTickAt?: string;
  lastSyncAt?: string;
  startedAt?: string;
};

let timer: ReturnType<typeof setInterval> | null = null;
let state: ControlDeckSchedulerState = { running: false };
let tickInFlight = false;

export function getControlDeckSchedulerState(): ControlDeckSchedulerState {
  return { ...state };
}

/**
 * One scheduler tick — non-reentrant, bounded sync.
 */
export async function controlDeckSchedulerTick(opts?: {
  forceFixture?: boolean;
  force?: boolean;
}): Promise<{
  skipped?: string;
  run?: SyncRunStatus;
}> {
  if (tickInFlight) return { skipped: "TICK_IN_FLIGHT" };
  tickInFlight = true;
  try {
    const now = new Date().toISOString();
    state.lastTickAt = now;
    const persist = await loadSchedulerPersist();
    persist.lastTickAt = now;
    await saveSchedulerPersist(persist);

    const bounds = await loadSyncBounds();
    const run = await syncControlDeckAnalytics({
      forceFixture: opts?.forceFixture,
      skipMinInterval: opts?.force === true,
      bounds,
    });
    if (run.ok && run.lastSuccess) {
      state.lastSyncAt = run.lastSuccess;
      persist.lastSyncAt = run.lastSuccess;
      await saveSchedulerPersist(persist);
    }
    return { run };
  } finally {
    tickInFlight = false;
  }
}

export async function startControlDeckScheduler(opts?: {
  tickMs?: number;
  forceFixture?: boolean;
}): Promise<{ started: boolean; tickMs: number }> {
  if (timer) return { started: false, tickMs: opts?.tickMs ?? 300_000 };
  const bounds = await loadSyncBounds();
  const tickMs = Math.max(opts?.tickMs ?? 300_000, bounds.minIntervalMs);
  state = {
    running: true,
    startedAt: new Date().toISOString(),
  };
  await saveSchedulerPersist({
    enabled: true,
    lastTickAt: null,
    lastSyncAt: null,
  });
  timer = setInterval(() => {
    void controlDeckSchedulerTick({ forceFixture: opts?.forceFixture });
  }, tickMs);
  // Don't keep process alive solely for scheduler in tests
  if (typeof timer === "object" && "unref" in timer) {
    (timer as NodeJS.Timeout).unref();
  }
  return { started: true, tickMs };
}

export async function stopControlDeckScheduler(): Promise<void> {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  state.running = false;
  const persist = await loadSchedulerPersist();
  persist.enabled = false;
  await saveSchedulerPersist(persist);
}
