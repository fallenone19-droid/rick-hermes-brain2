/**
 * Verification Control Deck events.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { redactSecretsInText } from "@/lib/rick-cyber/redact";
import { reportProgress } from "@/lib/rick-core/progress";
import { newVerificationId } from "./ids";

export type VerificationEventKind =
  | "VERIFICATION_RUN_STARTED"
  | "LOCAL_APP_STARTED"
  | "HEALTH_CHECK_PASSED"
  | "WORKFLOW_STARTED"
  | "WORKFLOW_STEP_FAILED"
  | "WORKFLOW_PASSED"
  | "CONSOLE_ERROR_FOUND"
  | "REPAIR_REQUESTED"
  | "REPAIR_COMPLETED"
  | "REGRESSION_STARTED"
  | "VERIFICATION_PASSED"
  | "VERIFICATION_FAILED"
  | "SOFTWARE_VERIFIED_LOCAL"
  | "EXTERNAL_NAVIGATION_BLOCKED"
  | "STALE_VERIFICATION";

export type VerificationEvent = {
  id: string;
  kind: VerificationEventKind;
  at: string;
  projectId?: string;
  runId?: string;
  message: string;
  significance: "routine" | "notable" | "important";
};

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "software-verification",
  "events.jsonl",
);

export async function emitVerificationEvent(input: {
  kind: VerificationEventKind;
  message: string;
  projectId?: string;
  runId?: string;
  significance?: VerificationEvent["significance"];
}): Promise<VerificationEvent> {
  const event: VerificationEvent = {
    id: newVerificationId("vevt"),
    kind: input.kind,
    at: new Date().toISOString(),
    projectId: input.projectId,
    runId: input.runId,
    message: redactSecretsInText(input.message),
    significance: input.significance ?? "routine",
  };
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.appendFile(EVENTS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "SOFTWARE_VERIFICATION" });
  }
  return event;
}

export async function listVerificationEvents(
  limit = 50,
): Promise<VerificationEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as VerificationEvent);
  } catch {
    return [];
  }
}

export async function __resetVerificationEvents(): Promise<void> {
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.writeFile(EVENTS_PATH, "", "utf8");
}
