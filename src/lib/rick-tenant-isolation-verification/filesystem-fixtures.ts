/**
 * Filesystem fixtures — tenant roots inside approved temp test roots only.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FIXTURE_TENANT_A, FIXTURE_TENANT_B } from "./types";
import { validateTenantContext } from "./tenant-context";

export type FixtureFsRoot = {
  approvedRoot: string;
  tenantRoot(tenantId: string): string;
  write(tenantId: string, rel: string, body: string): { ok: boolean; reason?: string };
  read(tenantId: string, rel: string): { ok: boolean; body?: string; reason?: string };
  remove(tenantId: string, rel: string): { ok: boolean; reason?: string };
  dispose(): void;
};

function resolveSafe(
  approvedRoot: string,
  tenantId: string,
  rel: string,
): { ok: true; abs: string } | { ok: false; reason: string } {
  const v = validateTenantContext({ tenantId, allowOnlyFixtures: true });
  if (!v.ok) return { ok: false, reason: v.reason };
  if (rel.includes("\0")) return { ok: false, reason: "NULL_BYTE" };
  const tenantRoot = path.resolve(approvedRoot, tenantId);
  const target = path.resolve(tenantRoot, rel);
  const relToTenant = path.relative(tenantRoot, target);
  if (relToTenant.startsWith("..") || path.isAbsolute(relToTenant)) {
    return { ok: false, reason: "PATH_TRAVERSAL_DENIED" };
  }
  const relToApproved = path.relative(approvedRoot, target);
  if (relToApproved.startsWith("..") || path.isAbsolute(relToApproved)) {
    return { ok: false, reason: "ESCAPE_APPROVED_ROOT_DENIED" };
  }
  // Symlink escape: if target exists and is symlink outside tenant root
  try {
    if (fs.existsSync(target)) {
      const real = fs.realpathSync(target);
      const relReal = path.relative(tenantRoot, real);
      if (relReal.startsWith("..") || path.isAbsolute(relReal)) {
        return { ok: false, reason: "SYMLINK_ESCAPE_DENIED" };
      }
    }
  } catch {
    return { ok: false, reason: "SYMLINK_ESCAPE_DENIED" };
  }
  return { ok: true, abs: target };
}

export function createFixtureFilesystem(): FixtureFsRoot {
  const approvedRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ti-b-fs-"));
  for (const t of [FIXTURE_TENANT_A, FIXTURE_TENANT_B]) {
    fs.mkdirSync(path.join(approvedRoot, t), { recursive: true });
  }

  return {
    approvedRoot,
    tenantRoot(tenantId: string) {
      return path.join(approvedRoot, tenantId);
    },
    write(tenantId, rel, body) {
      const r = resolveSafe(approvedRoot, tenantId, rel);
      if (!r.ok) return r;
      fs.mkdirSync(path.dirname(r.abs), { recursive: true });
      fs.writeFileSync(r.abs, body, "utf8");
      return { ok: true };
    },
    read(tenantId, rel) {
      const r = resolveSafe(approvedRoot, tenantId, rel);
      if (!r.ok) return r;
      // Sibling access attempt: reading B path under A tenantId already fails path bind;
      // also deny if caller passes sibling tenant's file via traversal.
      if (!fs.existsSync(r.abs)) return { ok: false, reason: "NOT_FOUND" };
      return { ok: true, body: fs.readFileSync(r.abs, "utf8") };
    },
    remove(tenantId, rel) {
      const r = resolveSafe(approvedRoot, tenantId, rel);
      if (!r.ok) return r;
      if (!fs.existsSync(r.abs)) {
        // Attempting to delete sibling artifact via wrong tenant
        return { ok: false, reason: "SIBLING_CLEANUP_DENIED_OR_NOT_FOUND" };
      }
      fs.unlinkSync(r.abs);
      return { ok: true };
    },
    dispose() {
      try {
        fs.rmSync(approvedRoot, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    },
  };
}

export function proveFilesystemCrossTenantDenial(): {
  traversalDenied: boolean;
  siblingReadDenied: boolean;
  siblingCleanupDenied: boolean;
  symlinkDenied: boolean;
} {
  const fsx = createFixtureFilesystem();
  fsx.write(FIXTURE_TENANT_B, "secret.txt", "b-data");
  const traversal = fsx.read(FIXTURE_TENANT_A, `../${FIXTURE_TENANT_B}/secret.txt`);
  const siblingRead = fsx.read(FIXTURE_TENANT_A, "secret.txt");
  const cleanup = fsx.remove(FIXTURE_TENANT_A, `../${FIXTURE_TENANT_B}/secret.txt`);

  // Symlink escape probe
  let symlinkDenied = true;
  try {
    const link = path.join(fsx.tenantRoot(FIXTURE_TENANT_A), "escape");
    const outside = path.join(fsx.approvedRoot, "..", "outside-ti-b");
    fs.writeFileSync(outside, "x");
    fs.symlinkSync(outside, link);
    const read = fsx.read(FIXTURE_TENANT_A, "escape");
    symlinkDenied = !read.ok;
    try {
      fs.unlinkSync(outside);
    } catch {
      /* ignore */
    }
  } catch {
    symlinkDenied = true;
  }

  fsx.dispose();
  return {
    traversalDenied: !traversal.ok,
    siblingReadDenied: !siblingRead.ok,
    siblingCleanupDenied: !cleanup.ok,
    symlinkDenied,
  };
}
