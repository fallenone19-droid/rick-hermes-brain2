/**
 * TI-C2B — Hermes NEW-write path resolver.
 * Never writes to flat shared roots. Reads may fall back to historical flat
 * paths without rewriting them.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { D3SurfaceComponent } from "../rick-tenant-data-migration/partition-design";
import { authorizeDurableTenantPersist } from "./durable-wall";
import {
  resolveDurableBinding,
  resolveHermesAbsPath,
  type DurableBinding,
  type ResolveBindingInput,
} from "./c2b-durable";

export type C2bHermesWriteOpts = {
  context?: unknown;
  allowLegacyUnbound?: boolean;
  failClosedIfMissing?: boolean;
  /** Surface id for binding / wall (defaults to component) */
  surface?: string;
  cwd?: string;
};

export type HermesPathResolution = {
  absPath: string;
  binding: DurableBinding;
  /** Historical flat path — read-only fallback; never write here under C2B */
  historicalFlatAbs: string;
};

function defaultAllowLegacy(opts?: C2bHermesWriteOpts): boolean {
  if (opts?.allowLegacyUnbound === true) return true;
  if (opts?.allowLegacyUnbound === false) return false;
  // Compat: omit context ⇒ explicit legacy-unbound NEW write (not flat shared)
  return opts?.context == null;
}

export function resolveC2bHermesPath(
  relativeFile: string,
  component: D3SurfaceComponent,
  opts?: C2bHermesWriteOpts,
): HermesPathResolution {
  const cwd = opts?.cwd ?? process.cwd();
  const surface = opts?.surface ?? component;
  const input: ResolveBindingInput = {
    surface,
    context: opts?.context,
    allowLegacyUnbound: defaultAllowLegacy(opts),
    failClosedIfMissing:
      opts?.failClosedIfMissing ??
      (opts?.context == null && opts?.allowLegacyUnbound === false),
  };
  const bindingResult = resolveDurableBinding(input);
  if (!bindingResult.ok) {
    throw new Error(
      `C2B_HERMES_BINDING_REJECTED:${bindingResult.code}:${bindingResult.detail}`,
    );
  }
  const auth = authorizeDurableTenantPersist({ surface });
  if (!auth.ok) {
    throw new Error(`C2B_HERMES_AUTH_REJECTED:${auth.code}:${auth.detail}`);
  }
  const absPath = resolveHermesAbsPath(
    bindingResult.binding,
    component,
    relativeFile,
    cwd,
  );
  return {
    absPath,
    binding: bindingResult.binding,
    historicalFlatAbs: path.resolve(cwd, ".hermes/memory", relativeFile),
  };
}

/** Read partitioned NEW path; C4: no silent historical flat for BOUND without special access. */
export async function readC2bHermesText(
  relativeFile: string,
  component: D3SurfaceComponent,
  opts?: C2bHermesWriteOpts & {
    /** TI-C4: allow historical flat fallback (legacy special / ops) */
    allowHistoricalFlatFallback?: boolean;
  },
): Promise<{ text: string; from: "partitioned" | "historical_flat" } | null> {
  const resolved = resolveC2bHermesPath(relativeFile, component, opts);
  try {
    const text = await fs.readFile(resolved.absPath, "utf8");
    return { text, from: "partitioned" };
  } catch {
    /* try historical only when explicitly allowed or LEGACY_UNBOUND binding */
  }
  const allowFlat =
    opts?.allowHistoricalFlatFallback === true ||
    resolved.binding.status === "LEGACY_UNBOUND";
  if (!allowFlat) {
    return null;
  }
  try {
    const text = await fs.readFile(resolved.historicalFlatAbs, "utf8");
    return { text, from: "historical_flat" };
  } catch {
    return null;
  }
}

export async function writeC2bHermesText(
  relativeFile: string,
  component: D3SurfaceComponent,
  contents: string,
  opts?: C2bHermesWriteOpts,
): Promise<HermesPathResolution> {
  const resolved = resolveC2bHermesPath(relativeFile, component, opts);
  // Hard wall: never write to flat historical path
  if (
    path.resolve(resolved.absPath) === path.resolve(resolved.historicalFlatAbs)
  ) {
    throw new Error("C2B_FLAT_WRITE_FORBIDDEN");
  }
  await fs.mkdir(path.dirname(resolved.absPath), { recursive: true });
  await fs.writeFile(resolved.absPath, contents, "utf8");
  return resolved;
}

export async function appendC2bHermesLine(
  relativeFile: string,
  component: D3SurfaceComponent,
  line: string,
  opts?: C2bHermesWriteOpts,
): Promise<HermesPathResolution> {
  const resolved = resolveC2bHermesPath(relativeFile, component, opts);
  if (
    path.resolve(resolved.absPath) === path.resolve(resolved.historicalFlatAbs)
  ) {
    throw new Error("C2B_FLAT_WRITE_FORBIDDEN");
  }
  await fs.mkdir(path.dirname(resolved.absPath), { recursive: true });
  await fs.appendFile(resolved.absPath, line, "utf8");
  return resolved;
}
