import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { start, papers, note, paperKey, LIB, CURRENT, INS } from "./helper.mjs";

let app;
before(async () => { app = await start(); });
after(() => app?.stop());
const seed = (extra = {}) => ({ [LIB]: papers("a", "b"), [CURRENT]: "a", [paperKey("a")]: { pass: "read", v8: true, annotations: [note("n1", "mine")] }, ...extra });
const insight = (id, title, paper, created) => ({ id, kind: "concept", title, body: `body of ${id}`, anchors: [], sources: [{ paper, short: paper, page: 1, quote: "" }], created, updated: created });

test("neither Obsidian link asks to overwrite a note", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.equal([...html.matchAll(/obsidian:\/\/new\?/g)].length, 2);
  assert.doesNotMatch(html, /params\.set\("(overwrite|append|prepend)"/);
});
