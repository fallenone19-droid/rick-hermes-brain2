import { test } from "node:test";
import assert from "node:assert";
import { visionRouteModel } from "../lib/rick-chat.js";

const VIS = "vision-model";
const MAIN = "main-model";

test("vision routing: an image only in an earlier turn goes to the main model, with the old image turned to text", () => {
  const history = [
    { role: "user", content: [{ type: "text", text: "here is the error" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } }] },
    { role: "assistant", content: "I see it." },
    { role: "user", content: "ok now it wont make the call" },
  ];
  const model = visionRouteModel(history, VIS, MAIN);
  assert.equal(model, MAIN, "text newest -> main model");
  assert.equal(typeof history[0].content, "string", "the old image message collapsed to a plain string");
  assert.match(history[0].content, /looked at earlier/);
  assert.ok(!JSON.stringify(history).includes("image_url"), "no image part is left for a text-only model");
});

test("vision routing: an image in the newest user message goes to the vision model and keeps the image", () => {
  const history = [
    { role: "user", content: "hi" },
    { role: "assistant", content: "hello" },
    { role: "user", content: [{ type: "text", text: "whats this" }, { type: "image_url", image_url: { url: "data:image/png;base64,BBB" } }] },
  ];
  const model = visionRouteModel(history, VIS, MAIN);
  assert.equal(model, VIS, "image newest -> vision model");
  assert.ok(JSON.stringify(history).includes("image_url"), "the image is kept for the vision model");
});

test("vision routing: a plain text thread is untouched and uses the main model", () => {
  const history = [{ role: "user", content: "hello" }, { role: "assistant", content: "hi" }, { role: "user", content: "how are you" }];
  assert.equal(visionRouteModel(history, VIS, MAIN), MAIN);
  assert.equal(history[0].content, "hello");
});
