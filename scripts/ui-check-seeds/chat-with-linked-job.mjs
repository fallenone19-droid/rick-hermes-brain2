/**
 * Same chats as chat.mjs, plus one job started FROM the open chat (Chat → Jobs auto-lane) — for checking the
 * "Job: <name>" link on /chat and the "Started from your chat conversation" line on the job's own page.
 */
import chatSeed from "./chat.mjs";

export default async function seed(ctx) {
  const { root, pathToFileURL } = ctx;
  await chatSeed(ctx);
  const imp = (p) => import(pathToFileURL(`${root}/${p}`).href);
  const { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } = await imp("lib/chat-threads.js");
  const { createJob, addJobNote } = await imp("lib/chat-jobs.js");
  const threadId = resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id;
  const job = createJob(LEGACY_TENANT_BIND_KEY, "Calculator app", { audit: false, sourceChatThreadId: threadId });
  addJobNote(job.jobId, LEGACY_TENANT_BIND_KEY, "Started from chat: build me a calculator app", { role: "build-request" });
  return { jobId: job.jobId };
}
