import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { start, papers, until, LIB, CURRENT } from "./helper.mjs";

let app;
before(async () => { app = await start(); });
after(() => app?.stop());
const XP = "noesis.reader.v10.cross";
const session = (n, patch = {}) => {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  return { xid: "q1", q: "Q", docs: [{ id: "d", kind: "web", label: "Web", tag: "W" }], passages: Object.fromEntries(ids.map((id) => [id, { id, doc: "d", text: `text ${id}`, v: "", cite: "", ...patch[id] }])), order: ids, searched: true, showSetup: false, claim: patch.claim || "" };
};

test("the twelfth and later sources from one web page get labels of their own", async () => {
  const p = await app.profileWith({ [LIB]: papers("a"), [CURRENT]: "a", [XP]: session(30) }), t = await p.tab();
  const hung = new Promise((_, no) => setTimeout(() => no(new Error("the page hangs")), 12000).unref());
  await Promise.race([hung, t.run(() => { noesisCross.open(); for (let i = 0; i < 30; i++) document.querySelector(`.xp-card[data-id="p${i}"] .xp-act[data-v="s"]`).click(); })]);
  const s = await until(async () => { const x = await p.read(XP); return Object.values(x.passages).every((q) => q.v) && x; });
  const cites = Object.values(s.passages).map((x) => x.cite);
  assert.equal(new Set(cites).size, 30);
  assert.deepEqual([cites[0], cites[1], cites[9], cites[10], cites[25], cites[26]], ["W", "Wb", "Wj", "Wk", "Wz", "Waa"]);
  // the claim check recognises every one of them
  await t.run((c) => { document.querySelector("#xpCedit").value = c; document.querySelector("#xpCedit").dispatchEvent(new Event("input")); }, cites.map((c) => `It holds [${c}].`).join(" "));
  await t.run(() => { document.querySelector("#xpCedit").classList.remove("hidden"); noesisCross.close(); noesisCross.open(); });
  assert.equal(await t.run(() => document.querySelectorAll("#xpCtext .xp-fn").length), 30);
  assert.equal(await t.run(() => document.querySelectorAll("#xpCtext .xp-fn.bad").length), 0);
  await p.dispose();
});
test("a label an older version broke is repaired in the claim as well", async () => {
  const p = await app.profileWith({ [LIB]: papers("a"), [CURRENT]: "a", [XP]: session(2, { p0: { v: "s", cite: "W" }, p1: { v: "s", cite: "Wundefined" }, claim: "So [Wundefined]." }) }), t = await p.tab("/index.html?xpdebug=1");
  assert.deepEqual(await t.run(() => { noesisCross.open(); const s = __xpdbg.S(); return [s.passages.p1.cite, s.claim]; }), ["Wb", "So [Wb]."]);
  await p.dispose();
});
