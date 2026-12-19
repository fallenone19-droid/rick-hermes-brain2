import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { askClarifyingQuestions, combineRequestAndAnswers, isJustBuild, parseQuestions, personsWords, questionsFromNote, questionsToNote, renderQuestions, skipsClarify } from "./clarify";

describe("parseQuestions", () => {
  it("takes up to 7 clean questions, numbers and missing question marks fixed, duplicates dropped", () => {
    const q = parseQuestions('Sure!\n{"questions":["1. Who will use it","Who will use it?","What must it do first?","  Should it save   data? ","Which colours do you like?","A sixth question here?","A seventh question here?","An eighth one here?","A ninth one here?"]}');
    assert.deepEqual(q, ["Who will use it?", "What must it do first?", "Should it save data?", "Which colours do you like?", "A sixth question here?", "A seventh question here?", "An eighth one here?"]);
  });
  it("gives [] for prose, bad JSON, a wrong shape, or a single question (not an intake)", () => {
    assert.deepEqual(parseQuestions("no json here"), []);
    assert.deepEqual(parseQuestions('{"questions": "oops"}'), []);
    assert.deepEqual(parseQuestions("{bad json}"), []);
    assert.deepEqual(parseQuestions('{"questions":["Only one question here?"]}'), []);
    assert.deepEqual(parseQuestions('{"questions":[1,null,"x"]}'), []);
  });
});

describe("asking", () => {
  it("passes the request to the model and returns its questions", async () => {
    let seen = "";
    const r = await askClarifyingQuestions("build me a todo app", async (_s, u) => {
      seen = u;
      return '{"questions":["Who is it for?","Must it save the list?","Any colours?"]}';
    });
    assert.match(seen, /build me a todo app/);
    assert.equal(r.questions.length, 3);
  });
  it("fails open: a model error means no questions, so the build goes ahead", async () => {
    const r = await askClarifyingQuestions("build me a todo app", async () => {
      throw new Error("down");
    });
    assert.deepEqual(r.questions, []);
  });
});

describe("skipping and answering", () => {
  it("recognises 'don't ask' in the request and 'just build it' as the answer", () => {
    assert.equal(skipsClarify("rick build me a todo app, no questions"), true);
    assert.equal(skipsClarify("build me a todo app"), false);
    assert.equal(isJustBuild("just build it"), true);
    assert.equal(isJustBuild("You decide"), true);
    assert.equal(isJustBuild("1 yes, 2 for my team, 3 blue. just build it after that please, I want the buttons large and the list saved on the phone"), false, "a real answer that happens to say it is not a skip");
  });
  it("combines request, questions and answer; a skip says to choose defaults and state them", () => {
    const qs = ["Who is it for?", "Save the list?"];
    const full = combineRequestAndAnswers("build me a todo app", qs, "1 my kids, 2 yes");
    assert.match(full, /build me a todo app/);
    assert.match(full, /1\. Who is it for\?/);
    assert.match(full, /Answer:\n1 my kids, 2 yes/);
    const skip = combineRequestAndAnswers("build me a todo app", qs, "just build it");
    assert.match(skip, /sensible defaults/);
    assert.doesNotMatch(skip, /Answer:/);
  });
  it("round-trips the questions through the job note and renders the chat message", () => {
    const qs = ["Who is it for?", "Save the list?"];
    assert.deepEqual(questionsFromNote(questionsToNote(qs)), qs);
    const msg = renderQuestions(qs);
    assert.match(msg, /1\. Who is it for\?/);
    assert.match(msg, /just build it/);
  });
});

describe("question marks", () => {
  it("a question that already has its mark in the middle gets no extra one at the end", () => {
    const qs = parseQuestions(JSON.stringify({ questions: ["Should it send reminders? I would say yes.", "Light or dark theme", "Who is it for?"] }));
    assert.deepStrictEqual(qs, ["Should it send reminders? I would say yes.", "Light or dark theme?", "Who is it for?"]);
  });
});

describe("the intake brief", () => {
  it("makes Rick ask about features, look and layout for anything with screens, and keeps small tools short", async () => {
    let system = "";
    await askClarifyingQuestions("build me an android habit tracker", async (s) => {
      system = s;
      return '{"questions":["a?","b?","c?"]}';
    });
    assert.match(system, /FEATURES:/);
    assert.match(system, /LOOK:/);
    assert.match(system, /LAYOUT:/);
    assert.match(system, /6 or 7 questions/);
    assert.match(system, /3 to 5 questions about what it does/);
  });
});

describe("personsWords", () => {
  it("keeps the request and the answer and drops Rick's questions", () => {
    const c = combineRequestAndAnswers("Build me a habit app", ["Want a chart and reminders?", "Bottom tabs?"], "no chart, one list");
    const w = personsWords(c);
    assert.match(w, /Build me a habit app/);
    assert.match(w, /no chart, one list/);
    assert.doesNotMatch(w, /Want a chart and reminders/);
    assert.doesNotMatch(w, /Bottom tabs\?/);
  });
  it("on a just-build-it request keeps only the request, and leaves a plain request alone", () => {
    const c = combineRequestAndAnswers("Build me a habit app", ["Want a chart?"], "just build it");
    assert.match(personsWords(c), /Build me a habit app/);
    assert.equal(personsWords("plain request with charts"), "plain request with charts");
  });
});
