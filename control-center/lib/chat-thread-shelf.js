/**
 * Conversations sidebar actions: Archive, Delete (trash, kept 30 days), Restore, purge.
 * Only finished USER chats of the caller's own tenant can be moved. The chat that is open for writing
 * (ACTIVE) and the OPS thread never can: the person starts a New Chat first. Nothing here rewrites a message.
 * Trash purge is the one irreversible step and runs only after 30 days.
 */
import { getDbInternal, getSchemaVersion } from "./db.js";
import { writeAudit } from "./audit.js";
import {
  CHAT_THREAD_NOT_FOUND,
  CHAT_THREAD_OPS_PROTECTED,
  THREAD_KIND_USER,
  THREAD_STATUS_ACTIVE,
  getChatThreadById,
  assertThreadTenantMatch,
  normalizeTenantBindKey,
  listUserThreads,
} from "./chat-threads.js";

export const SHELF_SCHEMA_VERSION = 12;
export const CHAT_THREAD_ACTIVE_PROTECTED = "CHAT_THREAD_ACTIVE_PROTECTED";
export const TRASH_KEEP_DAYS = 30;
export const SHELF_ACTIONS = Object.freeze(["archive", "unarchive", "delete", "restore"]);

function fail(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

function ensure() {
  if (getSchemaVersion() < SHELF_SCHEMA_VERSION) throw new Error(`CHAT_SHELF_SCHEMA_REQUIRED: need migration v${SHELF_SCHEMA_VERSION}`);
}

/** Load a thread the caller may move; throws a coded error otherwise. */
function movable(threadId, tenantBindKey) {
  ensure();
  if (typeof threadId !== "string" || !threadId) throw fail(CHAT_THREAD_NOT_FOUND);
  const bind = normalizeTenantBindKey(tenantBindKey);
  const thread = getChatThreadById(threadId);
  if (!thread) throw fail(CHAT_THREAD_NOT_FOUND);
  if (String(thread.thread_kind) !== THREAD_KIND_USER || String(threadId).startsWith("cc_ops_")) throw fail(CHAT_THREAD_OPS_PROTECTED);
  assertThreadTenantMatch(thread, bind);
  return { thread, bind };
}

/**
 * @param {"archive"|"unarchive"|"delete"|"restore"} action
 * @returns {{ threadId: string, action: string, changed: boolean }}
 */
export function applyShelfAction(action, threadId, tenantBindKey, auditOpts = {}, now = new Date()) {
  if (!SHELF_ACTIONS.includes(action)) throw fail("CHAT_SHELF_ACTION_INVALID");
  const { thread, bind } = movable(threadId, tenantBindKey);
  const at = now.toISOString();
  const db = getDbInternal();
  let changed = false;
  if (action === "archive" || action === "delete") {
    if (String(thread.status) === THREAD_STATUS_ACTIVE) throw fail(CHAT_THREAD_ACTIVE_PROTECTED);
  }
  if (action === "archive") {
    if (!thread.shelved_at && !thread.trashed_at) {
      db.prepare(`UPDATE chat_threads SET shelved_at = ? WHERE thread_id = ?`).run(at, threadId);
      changed = true;
    }
  } else if (action === "unarchive") {
    if (thread.shelved_at && !thread.trashed_at) {
      db.prepare(`UPDATE chat_threads SET shelved_at = NULL WHERE thread_id = ?`).run(threadId);
      changed = true;
    }
  } else if (action === "delete") {
    if (!thread.trashed_at) {
      db.prepare(`UPDATE chat_threads SET trashed_at = ? WHERE thread_id = ?`).run(at, threadId);
      changed = true;
    }
  } else if (action === "restore") {
    if (thread.trashed_at) {
      db.prepare(`UPDATE chat_threads SET trashed_at = NULL WHERE thread_id = ?`).run(threadId);
      changed = true;
    }
  }
  writeAudit({
    actor: auditOpts.actor || "michael",
    action: `CHAT_THREAD_${action.toUpperCase()}`,
    target: threadId,
    detail: `changed=${changed}|bind=${bind}`,
    ip: auditOpts.ip || "",
    tenantContext: auditOpts.tenantContext,
    allowLegacyUnbound: auditOpts.allowLegacyUnbound,
  });
  return { threadId, action, changed };
}

/** Which list a thread belongs to. Trash wins over archive. */
export function threadView(row) {
  if (row.trashedAt) return "trash";
  if (row.shelvedAt) return "archived";
  return "chats";
}

/** The caller's threads for one view ("chats" | "archived" | "trash"), optionally filtered by a search text. */
export function listThreadsForView(tenantBindKey, view = "chats", query = "") {
  const q = String(query || "").trim().toLowerCase();
  return listUserThreads(tenantBindKey).filter((t) => {
    if (threadView(t) !== view) return false;
    if (!q) return true;
    return `${t.title || ""} ${t.snippet || ""}`.toLowerCase().includes(q);
  });
}

/** Counts for the sidebar footer ("Archived (4) · Trash (1)"). */
export function shelfCounts(tenantBindKey) {
  const out = { chats: 0, archived: 0, trash: 0 };
  for (const t of listUserThreads(tenantBindKey)) out[threadView(t)] += 1;
  return out;
}

/**
 * Permanently remove chats that have been in the trash longer than 30 days (their messages too).
 * Only ever touches rows with trashed_at older than the cut-off, never an ACTIVE or OPS thread.
 * @returns {string[]} the thread ids removed
 */
export function purgeExpiredTrash(now = new Date()) {
  ensure();
  const cutoff = new Date(now.getTime() - TRASH_KEEP_DAYS * 86_400_000).toISOString();
  const db = getDbInternal();
  const rows = db
    .prepare(
      `SELECT thread_id FROM chat_threads
       WHERE trashed_at IS NOT NULL AND trashed_at < ? AND thread_kind = ? AND status <> ?`,
    )
    .all(cutoff, THREAD_KIND_USER, THREAD_STATUS_ACTIVE);
  const ids = rows.map((r) => r.thread_id).filter((id) => !String(id).startsWith("cc_ops_"));
  for (const id of ids) {
    db.prepare(`DELETE FROM chat_messages WHERE thread_id = ?`).run(id);
    db.prepare(`DELETE FROM chat_threads WHERE thread_id = ?`).run(id);
    writeAudit({ actor: "system", action: "CHAT_THREAD_PURGED", target: id, detail: `trash_older_than_days=${TRASH_KEEP_DAYS}` });
  }
  return ids;
}
