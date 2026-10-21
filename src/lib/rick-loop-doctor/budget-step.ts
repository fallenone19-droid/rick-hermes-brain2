/**
 * The doctor's budget step (Michael, 2026-10-20): DISPLAY ONLY. Reads the readings Michael typed, and writes ONE quiet row to the app's Alerts list when a service
 * is nearly out and one when it is out ("Ollama is out of credits; upgrade or wait."), never twice for the same thing. It returns nothing that stops, slows or
 * limits a launch: Rick keeps working and Michael upgrades or waits. The view and the wording are in control-center/lib/budget-view.js.
 */
import { budgetHermesHome, buildBudgetView, planBudgetAlerts } from "../../../control-center/lib/budget-view.js";
import { writeRows } from "./stop-rows";

export function runBudgetStep(opts: { hermes: string; now: Date; infraAlerted: Record<string, boolean>; env?: NodeJS.ProcessEnv }): { lines: string[]; infraAlerted: Record<string, boolean> } {
  try {
    const env = opts.env ?? process.env;
    const view = buildBudgetView(budgetHermesHome({ ...env, HERMES_HOME: opts.hermes }), opts.now, env);
    const plan = planBudgetAlerts(view, opts.infraAlerted);
    const failed = writeRows(opts.hermes, plan.sends, env, opts.now);
    // A row that could not be written is tried again next pass: its memory is not kept.
    if (failed) return { lines: [`Budget alert not written (${failed.slice(0, 80)}).`], infraAlerted: opts.infraAlerted };
    const lines = plan.sends.filter((s: { kind: string }) => s.kind === "budget").map((s: { message?: string }) => `Budget: ${String(s.message)}`);
    return { lines, infraAlerted: plan.infra };
  } catch (error) {
    return { lines: [`Budget view could not be checked: ${error instanceof Error ? error.message.slice(0, 100) : "error"}`], infraAlerted: opts.infraAlerted };
  }
}
