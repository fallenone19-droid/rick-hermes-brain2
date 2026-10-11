export const BAK_KEEP_DEFAULT: number;
export const SKIP_DIR_NAMES: Set<string>;
export const STAMPED_BAK_NAME: RegExp;

export function stampSortKey(stamp: string): string;
export function normalizeBakKeep(keep: number | undefined | null): number;

export type StampedBakFile = {
  dir: string;
  stem: string;
  name: string;
  absPath: string;
  bytes: number;
  key: string;
};

export function planStampedBakDeletes(
  files: StampedBakFile[],
  keep: number,
): { drop: StampedBakFile[]; kept: StampedBakFile[] };

export type BakPruneResult = {
  removed: number;
  kept: number;
  bytes: number;
};

export type BakPruneOpts = {
  keep?: number;
  dryRun?: boolean;
  protect?: string | null;
};

export function pruneStampedBakRoots(
  roots: string[],
  opts?: BakPruneOpts,
): BakPruneResult;

export function pruneStampedBaksBeside(
  livePath: string,
  opts?: BakPruneOpts,
): BakPruneResult;

export function defaultBakRoots(env?: NodeJS.ProcessEnv): string[];
