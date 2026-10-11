/**
 * Set the Command Center password hash. Never prints the password or the hash.
 * Same scrypt format as control-center/lib/security.js hashPassword.
 */
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";

const password = String(process.env.RICK_CC_NEW_PASSWORD || "");
if (password.length < 12) {
  console.log("CC_PASSWORD=TOO_SHORT");
  process.exit(2);
}

function hashPassword(value) {
  const salt = randomBytes(16).toString("hex");
  const N = 16384;
  const r = 8;
  const p = 1;
  const hash = scryptSync(value, salt, 64, { N, r, p }).toString("hex");
  return `scrypt$${N}$${r}$${p}$${salt}$${hash}`;
}

const dbPath =
  process.env.RICK_CC_DB ||
  "/home/omni/rick-canonical-runtime/control-center/data/app.db";
const db = new DatabaseSync(dbPath);
const stored = hashPassword(password);
db.prepare(
  `INSERT INTO settings (key, value) VALUES ('dashboard_password_hash', ?)
   ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
).run(stored);
try {
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE revoked_at IS NULL").run(new Date().toISOString());
} catch {
  // Sessions table stays untouched when this database has no sessions yet.
}
console.log("CC_PASSWORD=SET");
console.log("CC_PASSWORD_LOGGED=NO");
