/** Same chats as chat.mjs, plus 3 jobs — for checking the Jobs card is visible at every size with real content in it. */
import chatSeed from "./chat.mjs";

export default async function seed(ctx) {
  const { root, pathToFileURL } = ctx;
  await chatSeed(ctx);
  const imp = (p) => import(pathToFileURL(`${root}/${p}`).href);
  const { LEGACY_TENANT_BIND_KEY } = await imp("lib/chat-threads.js");
  const { createJob, addJobNote } = await imp("lib/chat-jobs.js");
  let firstJobId;
  for (const name of ["Etsy listing refresh", "Launch video cut", "Coloring book v2"]) {
    const job = createJob(LEGACY_TENANT_BIND_KEY, name, { audit: false });
    if (!firstJobId) firstJobId = job.jobId;
  }
  // 2+ notes on the first job, so its detail page (/chat/jobs/{{jobId}}) has real
  // content to check for clipping, not an empty note log.
  addJobNote(firstJobId, LEGACY_TENANT_BIND_KEY, "Repo created, first commit pushed. Next: wire up the asset list.", { audit: false });
  addJobNote(firstJobId, LEGACY_TENANT_BIND_KEY, "Michael wants the tag list pulled from the Etsy API, not typed by hand.", { audit: false });
  return { jobId: firstJobId };
}
