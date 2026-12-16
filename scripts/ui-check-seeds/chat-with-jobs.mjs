/** Same chats as chat.mjs, plus 3 jobs — for checking the Jobs card is visible at every size with real content in it. */
import chatSeed from "./chat.mjs";

export default async function seed(ctx) {
  const { root, pathToFileURL } = ctx;
  await chatSeed(ctx);
  const imp = (p) => import(pathToFileURL(`${root}/${p}`).href);
  const { LEGACY_TENANT_BIND_KEY } = await imp("lib/chat-threads.js");
  const { createJob } = await imp("lib/chat-jobs.js");
  for (const name of ["Etsy listing refresh", "Launch video cut", "Coloring book v2"]) {
    createJob(LEGACY_TENANT_BIND_KEY, name, { audit: false });
  }
}
