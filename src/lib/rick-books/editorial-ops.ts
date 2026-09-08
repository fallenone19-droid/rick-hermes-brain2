/**
 * Stage 5 — typed convenience wrappers over proposeEdit for editorial tools.
 * Each creates a typed EditProposal and returns it. Does NOT auto-verify or
 * auto-accept — verification/acceptance are always separate, independent steps.
 */
import { proposeEdit } from "./edit-propose";
import type { CanonImpact, EditProposal } from "./stage5-contracts";

type OpsInput = {
  runId: string;
  reason: string;
  beforeText: string;
  afterText: string;
  chapterNumber?: number;
  sceneId?: string;
  sceneDraftId?: string;
  chapterDraftId?: string;
  editorWorkerId: string;
  canonImpact?: CanonImpact;
  confidence?: number;
};

type OpsResult = { ok: boolean; text: string; proposal?: EditProposal };

export async function bookChapterEdit(opts: OpsInput): Promise<OpsResult> {
  return proposeEdit({ ...opts, type: "STRUCTURAL" });
}

export async function bookSceneEdit(opts: OpsInput): Promise<OpsResult> {
  return proposeEdit({ ...opts, type: "SCENE" });
}

export async function bookLineEdit(opts: OpsInput): Promise<OpsResult> {
  return proposeEdit({ ...opts, type: "LINE" });
}

export async function bookCopyEdit(opts: OpsInput): Promise<OpsResult> {
  return proposeEdit({ ...opts, type: "COPY" });
}

export async function bookDialogueEdit(opts: OpsInput): Promise<OpsResult> {
  return proposeEdit({ ...opts, type: "DIALOGUE" });
}

export async function bookPacingReview(opts: OpsInput): Promise<OpsResult> {
  return proposeEdit({ ...opts, type: "PACING" });
}
