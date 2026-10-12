/**
 * Notification inbox persistence — under .hermes/memory/ (or RICK_ORCH_MEMORY_DIR).
 * Does NOT use .hermes/development/ (roadmap / runs / STOP reports stay separate).
 */
import fs from "node:fs/promises";
import path from "node:path";
import type {
  NotificationDeliveryAttempt,
  StoredNotification,
} from "./notification-types";
import { rickRepoRoot } from "../rick-repo-root";

function memoryRoot(): string {
  return (
    process.env.RICK_ORCH_MEMORY_DIR ||
    path.join(rickRepoRoot(), ".hermes", "memory")
  );
}

export function notificationsStorePath(): string {
  return path.join(memoryRoot(), "rick-dev-orchestrator-notifications.json");
}

type Store = { version: 1; notifications: StoredNotification[] };

async function load(): Promise<Store> {
  try {
    const raw = await fs.readFile(notificationsStorePath(), "utf8");
    const parsed = JSON.parse(raw) as Store;
    return { version: 1, notifications: parsed.notifications ?? [] };
  } catch {
    return { version: 1, notifications: [] };
  }
}

async function save(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(notificationsStorePath()), { recursive: true });
  await fs.writeFile(
    notificationsStorePath(),
    `${JSON.stringify(store, null, 2)}\n`,
    "utf8",
  );
}

export async function listNotifications(): Promise<StoredNotification[]> {
  return (await load()).notifications;
}

export async function appendNotification(
  item: StoredNotification,
): Promise<StoredNotification> {
  const store = await load();
  store.notifications.push(item);
  await save(store);
  return item;
}

export async function findNotificationByRunResult(
  stageRunId: string,
  result: string,
): Promise<StoredNotification | undefined> {
  const all = await listNotifications();
  return all.find(
    (n) => n.payload.stageRunId === stageRunId && n.payload.result === result,
  );
}

/** Persistent cross-run / cross-process Discord dedupe by delivery key. */
export async function findNotificationByDeliveryKey(
  deliveryKey: string,
): Promise<StoredNotification | undefined> {
  if (!deliveryKey) return undefined;
  const all = await listNotifications();
  return all.find(
    (n) =>
      n.deliveryKey === deliveryKey || n.payload.deliveryKey === deliveryKey,
  );
}

export async function appendDeliveryAttempt(
  notificationId: string,
  attempt: NotificationDeliveryAttempt,
): Promise<StoredNotification | null> {
  const store = await load();
  const item = store.notifications.find((n) => n.id === notificationId);
  if (!item) return null;
  item.deliveryAttempts = [...(item.deliveryAttempts ?? []), attempt];
  await save(store);
  return item;
}
