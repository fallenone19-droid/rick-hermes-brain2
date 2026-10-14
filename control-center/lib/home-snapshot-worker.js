import { parentPort } from "node:worker_threads";
import { readHeavySources } from "./home-data.js";

parentPort.on("message", ({ env }) => {
  try {
    parentPort.postMessage({ ok: true, value: readHeavySources(env) });
  } catch (err) {
    parentPort.postMessage({ ok: false, error: String(err && err.message) });
  }
});
