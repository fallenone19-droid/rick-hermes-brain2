/**
 * Stage 4 Obsidian projections — drafts under RICK/Books/Drafts/
 * Projection only; Stage 4 store is canonical for drafts.
 */
export function projectSceneDraftNote(scene: {
  id: string;
  bibleId: string;
  chapterNumber: number;
  sceneId: string;
  lifecycle: string;
  prose: string;
}): { relPath: string; content: string } {
  return {
    relPath: `RICK/Books/Drafts/${scene.bibleId}/${scene.id}.md`,
    content: [
      "---",
      `bibleId: ${scene.bibleId}`,
      `sceneDraftId: ${scene.id}`,
      `lifecycle: ${scene.lifecycle}`,
      "canonical: false",
      "note: DRAFT != CANON — Obsidian is projection only",
      "---",
      "",
      `# Scene Draft ${scene.sceneId} (Ch ${scene.chapterNumber})`,
      "",
      `Lifecycle: **${scene.lifecycle}**`,
      "",
      scene.prose,
      "",
      "_Projection only. Stage 3 continuity is authoritative until ACCEPTED_CANON._",
      "",
      "AUTONOMOUS PUBLISHING: DISABLED",
      "KDP: DISABLED",
    ].join("\n"),
  };
}

export function projectChapterDraftNote(chapter: {
  id: string;
  bibleId: string;
  chapterNumber: number;
  lifecycle: string;
  manuscriptText: string;
}): { relPath: string; content: string } {
  return {
    relPath: `RICK/Books/Drafts/${chapter.bibleId}/chapter_${chapter.chapterNumber}_${chapter.id}.md`,
    content: [
      "---",
      `bibleId: ${chapter.bibleId}`,
      `chapterDraftId: ${chapter.id}`,
      `lifecycle: ${chapter.lifecycle}`,
      "canonical: false",
      "---",
      "",
      `# Chapter ${chapter.chapterNumber} Draft`,
      "",
      chapter.manuscriptText || "_empty_",
      "",
      "_DRAFT != CANON_",
      "",
      "AUTONOMOUS PUBLISHING: DISABLED",
      "KDP: DISABLED",
    ].join("\n"),
  };
}
