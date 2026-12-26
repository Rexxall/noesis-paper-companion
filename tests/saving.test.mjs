import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { start, papers, note, paperKey, until, LIB, CURRENT, INS } from "./helper.mjs";

let app;
before(async () => { app = await start(); });
after(() => app?.stop());
const seed = (extra = {}) => ({ [LIB]: papers("a", "b"), [CURRENT]: "a", [paperKey("a")]: { pass: "read", v8: true, startedAt: 1, annotations: [note("n1", "old")] }, ...extra });
const push = (n) => { state.annotations.push(n); save(); };
const texts = (st) => st.annotations.map((a) => a.text).sort();

test("two tabs on one paper keep each other's notes", async () => {
  const p = await app.profileWith(seed()), one = await p.tab(), two = await p.tab();
  await one.run(push, note("n2", "from one"));
  await two.run(push, note("n3", "from two"));
  await one.run(push, note("n4", "one again"));
  assert.deepEqual(texts(await p.read(paperKey("a"))), ["from one", "from two", "old", "one again"]);
  await p.dispose();
});
test("a delayed scroll save does not bring the old state back", async () => {
  const p = await app.profileWith(seed()), one = await p.tab(), two = await p.tab();
  await one.run(push, note("n2", "new note"));
  await two.run(() => {
    pdfDoc = { numPages: 1 }; posArmed = true;
    const w = document.createElement("div"); w.className = "page-wrap"; w.dataset.page = "1"; pagesBox.append(w);
    rememberPos(1);
  });
  const st = await until(async () => { const s = await p.read(paperKey("a")); return s.lastPos && s; });
  assert.deepEqual(texts(st), ["new note", "old"]);
  await p.dispose();
});
test("deletions, edits and reading time from both tabs all survive", async () => {
  const p = await app.profileWith(seed({ [paperKey("a")]: { pass: "read", v8: true, startedAt: 1, time: { read: 100 }, annotations: [note("n1", "x"), note("n2", "y")] } }));
  const one = await p.tab(), two = await p.tab();
  await one.run(() => { state.annotations = state.annotations.filter((a) => a.id !== "n1"); state.time.read += 15; save(); });
  await two.run(() => { state.annotations.find((a) => a.id === "n2").text = "y edited"; state.time.read += 30; save(); });
  const st = await p.read(paperKey("a"));
  assert.deepEqual(texts(st), ["y edited"]);
  assert.equal(st.time.read, 145);
  await p.dispose();
});
test("the other tab shows the new note but stays on its own pass", async () => {
  const p = await app.profileWith(seed()), one = await p.tab(), two = await p.tab();
  await one.run((n) => { state.annotations.push(n); setPass("recap"); }, note("n2", "hello"));
  await until(() => two.run(() => state.annotations.length === 2));
  assert.equal(await two.run(() => state.pass), "read");
  await p.dispose();
});
test("two tabs keep each other's insights", async () => {
  const p = await app.profileWith(seed()), one = await p.tab(), two = await p.tab();
  const add = (title) => { insights(); saveInsight({ kind: "concept", title, body: "", anchors: [], src: { page: 1, quote: "" } }); };
  await one.run(() => { insights(); }); await two.run(() => { insights(); });
  await one.run(add, "first"); await two.run(add, "second"); await one.run(add, "third");
  assert.deepEqual((await p.read(INS)).map((i) => i.title).sort(), ["first", "second", "third"]);
  await p.dispose();
});
test("two tabs keep each other's cross-paper judgements", async () => {
  const XP = "noesis.reader.v10.cross", ps = (id) => ({ id, doc: "d", text: id, v: "", cite: "" });
  const p = await app.profileWith(seed({ [XP]: { xid: "q1", q: "Q", docs: [{ id: "d", kind: "web", label: "Web", tag: "W" }], passages: { x: ps("x"), y: ps("y") }, order: ["x", "y"], searched: true, showSetup: false } }));
  const one = await p.tab("/index.html?xpdebug=1"), two = await p.tab("/index.html?xpdebug=1");
  const judge = (id) => { noesisCross.open(); document.querySelector(`.xp-card[data-id="${id}"] .xp-act[data-v="s"]`).click(); };
  await one.run(() => noesisCross.open()); await two.run(() => noesisCross.open());
  await one.run(judge, "x"); await until(async () => (await p.read(XP)).passages.x.v === "s");
  await two.run(judge, "y"); await until(async () => (await p.read(XP)).passages.y.v === "s");
  assert.equal((await p.read(XP)).passages.x.v, "s");
  await p.dispose();
});
test("a draft that arrives after the paper was reopened keeps newer notes", async () => {
  const p = await app.profileWith(seed()), t = await p.tab();
  await t.run(async (n) => {
    $("key_openai").value = "k"; pdfDoc = { numPages: 1 };
    paperText = async () => ""; let done; callAi = () => new Promise((r) => { done = r; });
    const job = makeDraft("questions"); await new Promise((r) => setTimeout(r, 30));
    await openPaper("b"); await openPaper("a");
    state.annotations.push(n); save();
    done("plain draft"); await job;
  }, note("n2", "written meanwhile"));
  const st = await p.read(paperKey("a"));
  assert.deepEqual(texts(st), ["old", "written meanwhile"]);
  assert.equal(st.drafts.questions.text, "plain draft");
  assert.equal(await t.run(() => state.drafts?.questions?.text), "plain draft");
  await p.dispose();
});
test("late AI answers go to the paper they were asked about", async () => {
  const p = await app.profileWith(seed({ [paperKey("b")]: { pass: "read", v8: true, startedAt: 1, card: { one: "B's own", method: "", limit: "", ask: "" } } })), t = await p.tab();
  await t.run(async () => {
    $("key_openai").value = "k"; paperText = pageTextOf = async () => "";
    const during = async (reply, start) => {
      await openPaper("a"); pdfDoc = { numPages: 1 };
      let done; callAi = () => new Promise((r) => { done = r; });
      const job = start(); await new Promise((r) => setTimeout(r, 30));
      await openPaper("b"); done(JSON.stringify(reply)); await job;
    };
    await during({ one: "A card" }, () => draftCard());
    await during({ questions: ["q?"] }, () => startInterview());
    await during({ verdict: "ok", hint: "h" }, () => answerInterview(0, "my answer", document.createElement("button")));
    await during({ phrases: [{ en: "we find", use: "" }] }, () => extractPhrases());
    await during({ q1: { verdict: "ok", hint: "" } }, () => { state.recap.q1 = "mine"; save(); return checkRecap(); });
    await during({ overall: "fine" }, () => { $("spokenText").value = "a long enough spoken retelling"; return checkSpoken(); });
    await during("follow", () => askFollowup(state.annotations[0], "why?", document.createElement("div")));
  });
  const a = await p.read(paperKey("a")), b = await p.read(paperKey("b"));
  assert.equal(a.card.one, "A card"); assert.equal(b.card.one, "B's own");
  assert.deepEqual(a.interview.answers, ["my answer"]);
  assert.equal(a.phrases.length, 1); assert.equal(a.feedback.q1.verdict, "ok"); assert.equal(a.spoken.feedback.overall, "fine");
  assert.equal(a.annotations.length, 2);
  assert.ok(!b.interview?.questions?.length && !b.phrases && !b.feedback?.q1 && !b.spoken && !b.annotations?.length);
  await p.dispose();
});
test("closing the page while a paragraph is being rewritten keeps the old text", async () => {
  const p = await app.profileWith(seed({ [paperKey("a")]: { pass: "read", v8: true, startedAt: 1, annotations: [note("w1", "earlier plain words", { kind: "plain", hash: "h" })] } })), t = await p.tab();
  await t.run(async () => {
    $("key_openai").value = "k"; pdfDoc = { numPages: 1 }; lines = new Map([[1, []]]);
    paragraphs = () => [{ page: 1, hash: "h", kind: "body", top: 0, bottom: 9, text: "t", lines: [] }];
    callAi = () => new Promise(() => {}); plainParagraph(state.annotations[0]);
    await new Promise((r) => setTimeout(r, 30)); save();
  });
  await t.reload();
  assert.deepEqual(await t.run(() => state.annotations.map((a) => [a.text, !!a.busy])), [["earlier plain words", false]]);
  await p.dispose();
});
test("notes already stored as busy by an older version come back; empty placeholders do not", async () => {
  const p = await app.profileWith(seed({ [paperKey("a")]: { pass: "read", annotations: [note("w1", "text", { kind: "plain", busy: true }), note("w2", "", { kind: "plain", busy: true })] } })), t = await p.tab();
  assert.deepEqual(await t.run(() => state.annotations.map((a) => a.id)), ["w1"]);
  await p.dispose();
});
test("deleting a paper is not undone by a save that was still waiting", async () => {
  const p = await app.profileWith(seed()), t = await p.tab();
  await t.run(() => { const st = state; confirm = () => true; removePaper("a"); (typeof putState === "function" ? putState : (id, s) => writeJson(stateKey(id), s))("a", st); });
  assert.equal(await p.readRaw(paperKey("a")), null);
  await p.dispose();
});
