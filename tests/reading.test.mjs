import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { start, papers, note, paperKey, LIB, CURRENT } from "./helper.mjs";

let app;
before(async () => { app = await start(); });
after(() => app?.stop());
const seed = (a = {}, extra = {}) => ({ [LIB]: papers("a", "b"), [CURRENT]: "a", [paperKey("a")]: { pass: "read", v8: true, annotations: [], ...a }, ...extra });
const KPACK = "noesis.reader.v5.pack", CONCEPTS = "noesis.reader.v5.concepts";

test("a knowledge pack with fields of the wrong type imports, and the page still starts", async () => {
  const p = await app.profileWith(seed()), t = await p.tab();
  assert.equal(await t.run(() => importPack({ noesis_pack: 1, created: 1766700000000, reader: { name: 7, goals: "one goal" }, targets: [null, { name: 3, date: 20260101 }], papers: [{ title: 5, arxiv: 1706.03762, gaps: "x" }, { title: "t", pdf_url: "https://" }], concepts: [{ term: 42, status: "known", aliases: "nope" }] })), true);
  await t.reload();
  assert.equal(await t.run(() => state && paper?.id && library().length >= 2 && typeof readerContext() === "string" && !!conceptOf("42")), true);
  assert.match(await t.run(() => $("meInfo").textContent), /2025-12-2/);
  await p.dispose();
});
test("a bad pack stored by an older version does not stop the page", async () => {
  const p = await app.profileWith(seed({}, { [KPACK]: { noesis_pack: 1, created: 1766700000000, papers: {}, targets: "x" }, [CONCEPTS]: [{ term: "x", status: "known", aliases: "y" }, null] })), t = await p.tab();
  assert.equal(await t.run(() => paper?.id), "a");
  assert.ok(await t.run(() => document.querySelectorAll("#library .lib-item").length === 2 && !!conceptOf("x")));
  await p.dispose();
});

const gap = { id: "g1", term: "kappa", page: 1, rects: [], explain: "auto text", source: "p.2", rating: "unknown" };
for (const [name, term] of [["marked", null], ["saved before the mark existed", "typed earlier"]]) {
  test(`an explanation the reader typed survives rating the gap again (${name})`, async () => {
    const p = await app.profileWith(seed({ gaps: [gap], terms: [{ id: "t1", term: "kappa", meaning: term || "auto text（p.2）", gap: true }] })), t = await p.tab();
    if (!term) await t.run(() => { const i = document.querySelector("#termList input"); i.value = "typed now"; i.dispatchEvent(new Event("change")); });
    const want = term || "typed now";
    for (const r of ["unsure", "known"]) {
      await t.run((x) => { rebuildTextLayers = async () => {}; drawHighlights = () => {}; return rateGap("g1", x); }, r);
      assert.deepEqual((await p.read(paperKey("a"))).terms.map((x) => x.meaning), [want]);
    }
    await p.dispose();
  });
}
test("terms the reader never touched still follow the rating", async () => {
  const p = await app.profileWith(seed({ gaps: [gap], terms: [{ id: "t1", term: "kappa", meaning: "auto text（p.2）", gap: true }] })), t = await p.tab();
  await t.run(() => { rebuildTextLayers = async () => {}; drawHighlights = () => {}; return rateGap("g1", "known"); });
  assert.deepEqual((await p.read(paperKey("a"))).terms, []);
  await p.dispose();
});

const answer = () => note("ai", "- first\n- second", { kind: "ai", question: "q", parts: [{ head: "", items: [{ id: "i1", kind: "paper", text: "first", quotes: ["x"], checked: true, src: [{ page: 1, text: "x" }] }, { id: "i2", kind: "paper", text: "second", quotes: ["y"], checked: true, src: [{ page: 1, text: "y" }] }] }] });
const edit = (value) => {
  renderMargin = drawHighlights = () => {}; claimList = () => document.createElement("div");
  const card = noteCard(state.annotations[0]); document.body.append(card); editNote(card, state.annotations[0]);
  const box = card.querySelector("textarea"); box.value = value; box.dispatchEvent(new Event("blur"));
  return state.annotations[0];
};
test("editing one line of a checked answer changes that statement and unchecks only it", async () => {
  const p = await app.profileWith(seed({ annotations: [answer()] })), t = await p.tab();
  const a = await t.run(edit, "- first\n- second, corrected");
  assert.equal(a.text, "- first\n- second, corrected");
  assert.deepEqual(a.parts[0].items.map((i) => [i.text, i.checked]), [["first", true], ["second, corrected", false]]);
  await p.dispose();
});
test("rewriting the whole answer keeps the reader's text", async () => {
  const p = await app.profileWith(seed({ annotations: [answer()] })), t = await p.tab();
  const a = await t.run(edit, "my own summary");
  assert.equal(a.text, "my own summary"); assert.equal(a.parts, undefined);
  await p.dispose();
});
test("a second copy-and-paste request ends the first one", async () => {
  const p = await app.profileWith(seed()), t = await p.tab();
  assert.deepEqual(await t.run(async () => {
    const one = relay("a"), two = relay("b");
    const first = await Promise.race([one, new Promise((r) => setTimeout(() => r("stuck"), 300))]);
    $("relayText").value = "reply"; $("relayOk").click();
    return [first, await two];
  }), [null, "reply"]);
  await p.dispose();
});
test("a stored draft is only checked against its own paper", async () => {
  const drafts = { questions: { parts: [{ head: "", items: [{ id: "i", kind: "paper", text: "t", quotes: ["q"] }] }], at: 1 } };
  const p = await app.profileWith(seed({ pass: "recap", drafts, draftOn: "questions" })), t = await p.tab();
  assert.deepEqual(await t.run(async () => {
    const asked = []; paperQuotes = async () => { asked.push(docPaper); return {}; }; checkClaim = () => ({ state: "bare", found: [], nums: [] });
    await openPaper("b"); pdfDoc = { numPages: 1 }; docPaper = "b";
    paper = { ...library().find((x) => x.id === "a") }; state = loadState("a"); renderDrafts(); await 0;
    const before = [...asked];
    docPaper = "a"; renderDrafts(); await new Promise((r) => setTimeout(r, 20));
    return [before, asked, document.querySelectorAll("#draftOut .claim").length];
  }), [[], ["a"], 1]);
  await p.dispose();
});
test("a paper whose file arrives late does not replace the one opened after it", async () => {
  const list = papers("u1", "u2").map((x) => ({ ...x, source: "upload" }));
  const p = await app.profileWith({ [LIB]: [...papers("a"), ...list], [CURRENT]: "a" }), t = await p.tab();
  assert.deepEqual(await t.run(async () => {
    const loaded = []; loadPdf = async () => { loaded.push(paper.id); };
    idbGet = (id) => new Promise((r) => setTimeout(() => r(new ArrayBuffer(1)), id === "u1" ? 80 : 5));
    await Promise.all([openPaper("u1"), openPaper("u2")]);
    return loaded;
  }), ["u2"]);
  await p.dispose();
});
test("on a phone nothing is sent out for a translation that has no place to show", async () => {
  const page = async () => {
    lines = new Map([[1, []]]); pdfDoc = { numPages: 1 }; applyScale = renderTransCol = () => {};
    paragraphs = () => [{ page: 1, hash: "h", kind: "body", top: 0, text: "x".repeat(400), lines: [] }];
    let asked = 0; machineTranslate = async () => { asked++; return { main: "译" }; };
    $("langInput").value = "zh"; rendered.set(1, 1); setTransOn(true); queueTranslate(1);
    await new Promise((r) => setTimeout(r, 50));
    return [asked, !!state.transOn];
  };
  const phone = await app.profileWith(seed(), [390, 844]), wide = await app.profileWith(seed(), [1400, 900]);
  assert.deepEqual(await (await phone.tab()).run(page), [0, false]);
  assert.deepEqual(await (await wide.tab()).run(page), [1, true]);
  await phone.dispose(); await wide.dispose();
});
