/**
 * Atomic JSON/file persistence for development automation state.
 * Temp write → rename to avoid half-written JSON on crash.
 */
import fs from "node:fs/promises";
import path from "node:path";

export async function writeAtomicFile(
  filePath: string,
  content: string,
): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const base = path.basename(filePath);
  const tmp = path.join(
    dir,
    `.${base}.${process.pid}.${Date.now().toString(36)}.tmp`,
  );
  await fs.writeFile(tmp, content, "utf8");
  await fs.rename(tmp, filePath);
}

export async function writeAtomicJson(
  filePath: string,
  data: unknown,
): Promise<void> {
  await writeAtomicFile(filePath, `${JSON.stringify(data, null, 2)}\n`);
}

export async function appendAtomicLine(
  filePath: string,
  line: string,
): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  // Append is atomic for a single write under POSIX for typical line sizes.
  await fs.appendFile(filePath, line.endsWith("\n") ? line : `${line}\n`, "utf8");
}
