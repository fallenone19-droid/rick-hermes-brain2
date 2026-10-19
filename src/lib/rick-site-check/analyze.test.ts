import assert from "node:assert/strict";
import test from "node:test";
import { analyzePage, brokenReferences, idsOf } from "./analyze";

const page = (body: string, head = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>A real page title</title><meta name="description" content="A real description of the page that is long enough to count.">${head}</head><body>${body}</body></html>`;
const LOREM = ["lorem", "ipsum dolor sit amet"].join(" ");

test("a normal page: title, description, lang, viewport, one h1, images with alt, labelled fields, no placeholder text", () => {
  const f = analyzePage("index.html", page('<h1>Hello</h1><p>Some words here for the visitor.</p><img src="a.png" alt="A van"><form><label for="n">Name</label><input id="n" name="n"></form>'));
  assert.deepEqual({ title: f.title, lang: f.lang, viewport: f.hasViewport, h1: f.h1Count, unlabeled: f.formFieldsWithoutLabel, placeholders: f.placeholders }, { title: "A real page title", lang: "en", viewport: true, h1: 1, unlabeled: 0, placeholders: [] });
  assert.equal(f.imgs[0]!.alt, "A van");
  assert.ok(f.words >= 8);
});

test("what is missing is found: no lang or viewport, two h1, an image without alt (an empty alt is allowed), an unlabelled field", () => {
  const html = '<!doctype html><html><head><title>t</title></head><body><h1>a</h1><h1>b</h1><img src="x.png"><img src="d.png" alt=""><input name="q"><input type="hidden" name="h"><button>Go</button></body></html>';
  const f = analyzePage("p.html", html);
  assert.deepEqual({ lang: f.lang, viewport: f.hasViewport, h1: f.h1Count, noAlt: f.imgs.filter((i) => i.alt === null).length, unlabeled: f.formFieldsWithoutLabel }, { lang: "", viewport: false, h1: 2, noAlt: 1, unlabeled: 1 });
});

test("a field counts as labelled by for/id, by wrapping, by aria-label or by title", () => {
  const f = analyzePage("p.html", page('<label for="a">A</label><input id="a"><label>B <input name="b"></label><input name="c" aria-label="C"><input name="d" title="D"><textarea name="e"></textarea>'));
  assert.equal(f.formFieldsWithoutLabel, 1, "only the textarea has no label");
});

test("placeholder copy is caught in the visible text and in the title, but not in a script or style", () => {
  for (const text of [LOREM, "TODO write this", "Your company name here", "Insert text here", "placeholder text", "email me at hello@example.com", "call 555-0100"]) {
    assert.ok(analyzePage("p.html", page(`<h1>x</h1><p>${text}</p>`)).placeholders.length > 0, text);
  }
  assert.ok(analyzePage("p.html", page("<h1>x</h1><p>fine</p>").replace("<title>A real page title</title>", `<title>${LOREM}</title>`)).placeholders.length > 0, "in the title");
  assert.equal(analyzePage("p.html", page("<h1>One</h1><p>two three</p>")).words >= 4, true, "words in neighbouring tags are counted apart");
  assert.deepEqual(analyzePage("p.html", page(`<h1>x</h1><p>All good words here.</p><script>var s = "${LOREM}";</script><style>/* TODO */</style>`)).placeholders, []);
  assert.deepEqual(analyzePage("p.html", page("<h1>Plumbing in Springfield</h1><p>We fix taps and drains every day of the week.</p>")).placeholders, []);
});

test("broken references: a missing page, a missing image, an anchor that is not on the page, an anchor in another page; external and mail links are not followed; folders and ../ resolve", () => {
  const files = new Map<string, string>([
    ["index.html", page('<h1>x</h1><a href="about.html">a</a><a href="gone.html">g</a><a href="#top">t</a><a href="#nope">n</a><a href="about.html#team">team</a><a href="about.html#nowhere">w</a><a href="https://example.org/x">e</a><a href="mailto:a@b.c">m</a><a href="tel:123">t</a><a href="blog/">b</a><img src="img/a.png" alt="a"><img src="img/missing.png" alt="m"><img src="data:image/png;base64,AAAA" alt="d">'.replace('<h1>x</h1>', '<h1 id="top">x</h1>'))],
    ["about.html", page('<h1>About</h1><div id="team"></div>')],
    ["blog/index.html", page('<h1>Blog</h1><a href="../index.html">home</a><a href="../nope.html">gone</a><a href="/about.html">abs</a>')],
  ]);
  const existing = new Set(["index.html", "about.html", "blog/index.html", "img/a.png"]);
  const facts = [...files].map(([f, h]) => analyzePage(f, h));
  const problems = brokenReferences(facts, (r) => existing.has(r), (f) => idsOf(files.get(f) ?? ""));
  assert.deepEqual(problems.map((p) => `${p.file} ${p.href}`).sort(), [
    "blog/index.html ../nope.html",
    "index.html #nope",
    "index.html about.html#nowhere",
    "index.html gone.html",
    "index.html img/missing.png",
  ]);
});
