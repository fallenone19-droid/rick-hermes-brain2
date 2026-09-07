/**
 * Feedback events + attention (extends scout attention kinds via mapping).
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { FeedbackEvent, FeedbackEventKind } from "./types";
import { raiseAttention } from "@/lib/rick-scout/attention";
import { reportProgress } from "@/lib/rick-core/progress";
import { newFeedbackId } from "./persistence";

const EVENTS_PATH = path.join(
  process.cwd(),
  ".hermes",
  "memory",
  "feedback",
  "events.jsonl",
);

export async function emitFeedbackEvent(input: {
  kind: FeedbackEventKind;
  message: string;
  opportunityId?: string;
  expectationId?: string;
  outcomeId?: string;
  significance?: FeedbackEvent["significance"];
  payload?: Record<string, unknown>;
}): Promise<FeedbackEvent> {
  const event: FeedbackEvent = {
    id: newFeedbackId("fevt"),
    kind: input.kind,
    at: new Date().toISOString(),
    opportunityId: input.opportunityId,
    expectationId: input.expectationId,
    outcomeId: input.outcomeId,
    message: input.message,
    significance: input.significance ?? "routine",
    payload: input.payload,
  };
  await fs.mkdir(path.dirname(EVENTS_PATH), { recursive: true });
  await fs.appendFile(EVENTS_PATH, `${JSON.stringify(event)}\n`, "utf8");
  if (event.significance !== "routine") {
    await reportProgress(event.message, { phase: "FEEDBACK" });
  }
  return event;
}

export async function listFeedbackEvents(limit = 50): Promise<FeedbackEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_PATH, "utf8");
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-limit)
      .map((l) => JSON.parse(l) as FeedbackEvent);
  } catch {
    return [];
  }
}

export async function raiseFeedbackAttention(opts: {
  kind:
    | "VALIDATION_FAILED"
    | "KILL_RECOMMENDED"
    | "STRATEGIC_REVIEW"
    | "OUTCOME_INCONCLUSIVE"
    | "MANUAL_DATA_REQUIRED"
    | "APPROVAL_REQUIRED";
  title: string;
  detail: string;
  opportunityId?: string;
}): Promise<string> {
  // Map to scout AttentionKind where needed
  const mapped =
    opts.kind === "APPROVAL_REQUIRED"
      ? "APPROVAL_REQUIRED"
      : opts.kind === "KILL_RECOMMENDED" || opts.kind === "STRATEGIC_REVIEW"
        ? "STRATEGIC_DECISION"
        : "REVIEW_RECOMMENDED";
  const item = await raiseAttention({
    kind: mapped,
    title: `[${opts.kind}] ${opts.title}`,
    detail: opts.detail,
    opportunityId: opts.opportunityId,
  });
  return item.id;
}
