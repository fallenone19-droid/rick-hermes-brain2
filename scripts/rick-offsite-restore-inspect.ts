#!/usr/bin/env npx tsx
/**
 * Decrypt a .rickoffsite archive into an isolated folder for manual restore.
 * Never writes into HERMES_HOME or live Control Center paths.
 */
import fsp from "node:fs/promises";
import path from "node:path";
import { decryptCiphertext, parseArchive } from "../src/lib/rick-offsite-backup/crypto";
import { loadPassphrase } from "../src/lib/rick-offsite-backup/run";
import { extractTarGz } from "../src/lib/rick-offsite-backup/tar";

function arg(name: string): string | null {
  const i = process.argv.indexOf(name);
  if (i < 0 || !process.argv[i + 1]) return null;
  return process.argv[i + 1];
}

async function main(): Promise<void> {
  const archive = arg("--archive");
  const out = arg("--out");
  if (!archive || !out) {
    console.error("USAGE: --archive <path.rickoffsite> --out <empty-or-new-dir>");
    process.exit(2);
  }
  const passphrase = (await loadPassphrase()) || "";
  if (passphrase.length < 12) {
    console.error("RESTORE_INSPECT=FAIL code=PASSPHRASE_MISSING");
    process.exit(2);
  }
  const buf = await fsp.readFile(path.resolve(archive));
  const { envelope, ciphertext } = parseArchive(buf);
  const plain = decryptCiphertext(envelope, ciphertext, passphrase);
  const sandbox = path.resolve(out);
  await fsp.mkdir(sandbox, { recursive: true, mode: 0o700 });
  const tarball = path.join(sandbox, "_decrypted.tar.gz");
  await fsp.writeFile(tarball, plain);
  await extractTarGz(tarball, sandbox);
  await fsp.unlink(tarball);
  console.log(`RESTORE_INSPECT=PASS stamp=${envelope.nightlyStamp} out=${sandbox}`);
  console.log("RESTORE_OVER_LIVE=FORBIDDEN — copy files manually per REBUILD-RICK-NEW-PC-RUNBOOK.md");
}

main().catch((e) => {
  console.error(
    `RESTORE_INSPECT=FAIL detail=${String((e as Error).message).slice(0, 200)}`,
  );
  process.exit(1);
});
