import { createHash } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import type { OffsiteRestoreDrill } from "./types";
import { extractTarGz } from "./tar";

function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Verify decrypted tarball in an isolated directory — never touches live paths.
 */
export async function runOffsiteRestoreDrill(
  tarballPath: string,
  expectedPlainSha256: string,
  sandboxRoot: string,
): Promise<OffsiteRestoreDrill> {
  const extractRoot = path.join(sandboxRoot, "offsite-restore-drill");
  await fsp.rm(extractRoot, { recursive: true, force: true });
  await fsp.mkdir(extractRoot, { recursive: true, mode: 0o700 });

  const plain = await fsp.readFile(tarballPath);
  if (sha256(plain) !== expectedPlainSha256) {
    return {
      ok: false,
      manifestPresent: false,
      secretsExcluded: true,
      detail: "PLAIN_SHA_MISMATCH",
    };
  }

  await extractTarGz(tarballPath, extractRoot);
  const entries = await fsp.readdir(extractRoot);
  if (entries.length !== 1) {
    return {
      ok: false,
      manifestPresent: false,
      secretsExcluded: true,
      detail: "UNEXPECTED_TAR_LAYOUT",
    };
  }
  const stampDir = path.join(extractRoot, entries[0]!);
  const manifestPath = path.join(stampDir, "MANIFEST.json");
  if (!(await pathExists(manifestPath))) {
    return {
      ok: false,
      manifestPresent: false,
      secretsExcluded: true,
      detail: "MANIFEST_MISSING",
    };
  }
  const envPath = path.join(stampDir, "hermes", ".env");
  const secretsExcluded = !(await pathExists(envPath));
  const manifestText = await fsp.readFile(manifestPath, "utf8");
  const manifest = JSON.parse(manifestText) as {
    envHandling?: string;
    excludedSecretCount?: number;
  };
  const handlingOk =
    manifest.envHandling === "EXCLUDED_KEY_NAMES_ONLY" ||
    manifest.excludedSecretCount !== undefined;

  return {
    ok: secretsExcluded && handlingOk,
    manifestPresent: true,
    secretsExcluded,
    detail: secretsExcluded
      ? `VERIFIED_MANIFEST stamp=${entries[0]}`
      : "SECRET_LEAK_HERMES_ENV",
  };
}
