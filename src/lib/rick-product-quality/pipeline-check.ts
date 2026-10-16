/**
 * The buyer-bar check the draft pipelines run on the files they are about to write. A draft that does not meet the
 * hard bar for its product type FAILS, so it can never be sent to Michael as "ready". Same inspection and same bars
 * the buyer review uses; nothing here is typed in by the pipeline except the puzzle count (capped by the real pages).
 */
import { evaluateBar, type ProductType } from "./bars";
import { inspectProductFiles, type ProductFile } from "./inspect-product";

export type BarCheck = { id: "buyer_bar"; pass: boolean; detail: string };

export function buyerBarCheck(files: readonly ProductFile[], type: ProductType, opts: { title?: string; manifestPuzzleCount?: number | null; answersApply?: boolean } = {}): BarCheck {
  const inspected = inspectProductFiles(files, type, opts);
  const hard = evaluateBar(inspected.facts).filter((g) => g.hard);
  return {
    id: "buyer_bar",
    pass: hard.length === 0,
    detail: hard.length ? `below the buyer bar for ${type}: ${hard.map((g) => `[${g.id}] ${g.detail}`).join("; ")}` : `meets the hard buyer bar for ${type} (read from the real files; bars are provisional)`,
  };
}
