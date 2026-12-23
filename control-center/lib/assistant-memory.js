/**
 * Durable chat memory + reminders ("basic tools to be a normal AI assistant", Michael 2026-12-20).
 * A fact saved with saveMemory in one conversation is visible in any later, brand-new thread — unlike
 * chat_messages, which are per-thread. Deliberately a flat list per tenant, not per-thread.
 */
import { getDbInternal } from "./db.js";
import { newId } from "./security.js";

export function saveMemory(tenantBindKey, content) {
  const text = String(content || "").trim();
  if (!text) throw new Error("MEMORY_CONTENT_REQUIRED");
  const id = newId("mem");
  getDbInternal()
    .prepare(
      `INSERT INTO assistant_memory (memory_id, tenant_bind_key, content, created_at) VALUES (?, ?, ?, ?)`,
    )
    .run(id, tenantBindKey, text, new Date().toISOString());
  return { memoryId: id, content: text };
}

export function listMemory(tenantBindKey, limit = 200) {
  return getDbInternal()
    .prepare(
      `SELECT memory_id, content, created_at FROM assistant_memory
       WHERE tenant_bind_key = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    )
    .all(tenantBindKey, limit)
    .map((r) => ({ memoryId: r.memory_id, content: r.content, createdAt: r.created_at }));
}

export function forgetMemory(tenantBindKey, memoryId) {
  const r = getDbInternal()
    .prepare(`DELETE FROM assistant_memory WHERE tenant_bind_key = ? AND memory_id = ?`)
    .run(tenantBindKey, memoryId);
  return r.changes > 0;
}

/** Most-recent-first text block for the system prompt, capped so it can't crowd out the real conversation. */
export function recentMemoryForPrompt(tenantBindKey, maxItems = 40, maxChars = 6_000) {
  const items = listMemory(tenantBindKey, maxItems);
  if (!items.length) return "";
  // newest first; stop before the block outgrows maxChars so the prompt stays bounded however much was saved
  const lines = [];
  let used = 0;
  for (const m of items) {
    const line = `- ${m.content}`;
    if (used + line.length > maxChars && lines.length) break;
    lines.push(line); used += line.length + 1;
  }
  return lines.join("\n");
}

export function createReminder(tenantBindKey, message, dueAtIso) {
  const text = String(message || "").trim();
  if (!text) throw new Error("REMINDER_MESSAGE_REQUIRED");
  const due = new Date(dueAtIso);
  if (Number.isNaN(due.getTime())) throw new Error("REMINDER_DUE_AT_INVALID");
  const id = newId("rem");
  getDbInternal()
    .prepare(
      `INSERT INTO assistant_reminders (reminder_id, tenant_bind_key, message, due_at, status, created_at)
       VALUES (?, ?, ?, ?, 'PENDING', ?)`,
    )
    .run(id, tenantBindKey, text, due.toISOString(), new Date().toISOString());
  return { reminderId: id, message: text, dueAt: due.toISOString() };
}

export function listReminders(tenantBindKey, { includeSent = false } = {}) {
  const rows = includeSent
    ? getDbInternal()
        .prepare(
          `SELECT reminder_id, message, due_at, status, sent_at FROM assistant_reminders
           WHERE tenant_bind_key = ? ORDER BY due_at ASC`,
        )
        .all(tenantBindKey)
    : getDbInternal()
        .prepare(
          `SELECT reminder_id, message, due_at, status, sent_at FROM assistant_reminders
           WHERE tenant_bind_key = ? AND status = 'PENDING' ORDER BY due_at ASC`,
        )
        .all(tenantBindKey);
  return rows.map((r) => ({
    reminderId: r.reminder_id,
    message: r.message,
    dueAt: r.due_at,
    status: r.status,
    sentAt: r.sent_at,
  }));
}

/** Pending reminders whose due_at has passed — for a periodic check that actually sends them. */
export function dueReminders(tenantBindKey, nowIso = new Date().toISOString()) {
  return getDbInternal()
    .prepare(
      `SELECT reminder_id, message, due_at FROM assistant_reminders
       WHERE tenant_bind_key = ? AND status = 'PENDING' AND due_at <= ? ORDER BY due_at ASC`,
    )
    .all(tenantBindKey, nowIso)
    .map((r) => ({ reminderId: r.reminder_id, message: r.message, dueAt: r.due_at }));
}

export function markReminderSent(reminderId) {
  getDbInternal()
    .prepare(`UPDATE assistant_reminders SET status = 'SENT', sent_at = ? WHERE reminder_id = ?`)
    .run(new Date().toISOString(), reminderId);
}

export function cancelReminder(tenantBindKey, reminderId) {
  const r = getDbInternal()
    .prepare(
      `UPDATE assistant_reminders SET status = 'CANCELLED' WHERE tenant_bind_key = ? AND reminder_id = ? AND status = 'PENDING'`,
    )
    .run(tenantBindKey, reminderId);
  return r.changes > 0;
}
