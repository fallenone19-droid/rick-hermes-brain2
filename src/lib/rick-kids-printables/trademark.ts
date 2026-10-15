/**
 * Lightweight trademark / brand-term screen for draft titles (not legal clearance).
 */
import type { TrademarkCheck } from "./contracts";
import {
  runListingTrademarkCheck,
  toTitleOnlyTrademarkResult,
} from "../rick-trademark-check/screen";

export function runTrademarkScreen(opts: {
  title: string;
  subtitle?: string | null;
  now?: Date;
}): TrademarkCheck {
  const full = runListingTrademarkCheck({
    title: opts.title,
    subtitle: opts.subtitle,
    now: opts.now,
  });
  return toTitleOnlyTrademarkResult(full);
}
