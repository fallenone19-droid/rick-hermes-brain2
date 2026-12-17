/** Chats shaped like Michael's real ones: several finished chats with long titles, and an open chat with a formatted reply. */
// created_at and message_id both derive from Date.now(), so synchronous inserts
// can collide on the same millisecond and then sort by an unrelated random
// suffix -- a tiny real delay between writes keeps every thread and message in
// true chronological order on every run (see PR #1221 round-2 Inspector notes).
const tick = () => new Promise((r) => setTimeout(r, 2));

export default async function seed({ root, pathToFileURL }) {
  const imp = (p) => import(pathToFileURL(`${root}/${p}`).href);
  const { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread, performNewChat } = await imp("lib/chat-threads.js");
  const { insertChatMessage } = await imp("lib/rick-chat.js");
  const finished = [
    ["Why did the Inspector fail the activity book pipeline and what should the worker change next time?", "Rick: the interior pages were labels only."],
    ["Etsy listing check for the kids' coloring pack before we publish anything", "Rick: two listings are missing tags."],
    ["Inspector on at last", "Rick: it passed with a B."],
    ["Pick the manager model for the permanent agents", "Rick: deepseek-v4-pro:0813."],
    ["Quality audit plan for October", "Rick: the plan is in the roadmap."],
    ["Roadmap thoughts", "Rick: noted."],
  ];
  for (const [q, a] of finished) {
    const t = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id;
    insertChatMessage(t, "user", q);
    await tick();
    insertChatMessage(t, "assistant", a);
    await tick();
    performNewChat({ expectedThreadId: t, requireExpectedThreadId: true, userFacingNewChat: true, tenantOpts: {}, auditOpts: {} });
    await tick();
  }
  const open = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id;
  insertChatMessage(open, "user", "Why did 592 get an F?");
  await tick();
  insertChatMessage(
    open,
    "assistant",
    "**PR 592 — activity books: grade F**\n\nThe Inspector found real defects:\n\n- Interior pages are labels only (6 of 24) in `builder.py:88`\n- The crossword prints its own answers in `crossword.py:41`\n\nTo re-run the fix:\n\n```bash\nrick fix-pr 592 --inspector-notes latest\n```\n\n1. Generate full puzzles\n2. Separate the answer key",
  );
  await tick();
  insertChatMessage(open, "user", "What needs my approval?");
}
