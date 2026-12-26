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

// A folder in the browser's private file system behaves like the one the reader picks.
const saveInto = async (id) => {
  const root = await navigator.storage.getDirectory(), dir = await root.getDirectoryHandle("vault", { create: true });
  window.showDirectoryPicker = async () => dir; kvGet = async () => null; window.__said = [];
  alert = (m) => __said.push(m); showToast = (m) => __said.push(m); downloadZip = (f) => { window.__zip = f.map((x) => x.path); };
  await exportMarkdown(null, id);
  const out = {};
  const walk = async (d, at) => { for await (const [n, h] of d.entries()) h.kind === "directory" ? await walk(h, `${at}${n}/`) : out[at + n] = await (await h.getFile()).text(); };
  await walk(dir, "");
  return { files: out, said: window.__said, zip: window.__zip };
};
const writeByHand = async (path, text) => {
  let d = await (await navigator.storage.getDirectory()).getDirectoryHandle("vault");
  const parts = path.split("/"); for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
  const w = await (await d.getFileHandle(parts.at(-1))).createWritable(); await w.write(text); await w.close();
};

test("saving again keeps handwriting, and a note that can't be read is left alone", async () => {
  const p = await app.profileWith(seed()), t = await p.tab();
  const [path, text] = Object.entries((await t.run(saveInto, "a")).files)[0];
  await t.run(writeByHand, path, `${text}\nmy handwriting\n`);
  await t.run(() => { state.annotations[0].text = "changed"; save(); });
  const again = (await t.run(saveInto, "a")).files[path];
  assert.match(again, /changed/); assert.match(again, /my handwriting/);

  await t.run(() => { state.annotations[0].text = "third"; save(); window.__real = File.prototype.text; File.prototype.text = async () => { throw new DOMException("busy", "NotReadableError"); }; });
  const r = await t.run(saveInto, "a").catch(() => null);
  await t.run(() => { File.prototype.text = window.__real; });
  assert.equal(r, null);   // the listing itself could not read either
  const said = await t.run(() => window.__said), zip = await t.run(() => window.__zip);
  const now = (await t.run(async () => { const o = {}; const walk = async (d, a) => { for await (const [n, h] of d.entries()) h.kind === "directory" ? await walk(h, `${a}${n}/`) : o[a + n] = await (await h.getFile()).text(); }; await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle("vault"), ""); return o; }))[path];
  assert.match(now, /my handwriting/); assert.match(now, /changed/);
  assert.match(said.join(), /读不出来/); assert.equal(zip, undefined);
  await p.dispose();
});
test("insights and papers whose names clean up to the same file each get their own", async () => {
  const list = [insight("idnewer22", "A:B", "a", "2026-02-02"), insight("idolder11", "a/b", "a", "2026-01-01")];
  const same = papers("a", "b").map((p) => ({ ...p, title: "Same", plate: { author: "X", year: "2020" } }));
  const p = await app.profileWith(seed({ [INS]: list, [LIB]: same, [paperKey("b")]: { annotations: [note("n2", "b's")] } })), t = await p.tab();
  const files = await t.run(() => buildExport());
  const paths = files.map((f) => f.path);
  assert.equal(new Set(paths.map((x) => x.toLowerCase())).size, paths.length);
  assert.ok(paths.includes("理解/概念/a b.md"));
  const newer = files.find((f) => f.text.includes("body of idnewer22"));
  assert.notEqual(newer.path.toLowerCase(), "理解/概念/a b.md");
  const index = files.find((f) => f.path.endsWith("INDEX.md")).text;
  assert.ok(index.includes(`[[${newer.path.replace(/\.md$/, "")}|A:B]]`));
  assert.equal(paths.filter((x) => x.startsWith("论文/")).length, 2);
  await p.dispose();
});
test("a zip of one paper does not list the other papers' insights", async () => {
  const p = await app.profileWith(seed({ [INS]: [insight("i1", "private thought", "b", "2026-01-01")] })), t = await p.tab();
  const zip = await t.run(async () => { let z; delete window.showDirectoryPicker; Object.defineProperty(window, "showDirectoryPicker", { value: undefined }); downloadZip = (f) => { z = f; }; await exportMarkdown(null, "a"); return z; });
  assert.equal(zip.length, 1);
  assert.doesNotMatch(JSON.stringify(zip), /private thought/);
  await p.dispose();
});
