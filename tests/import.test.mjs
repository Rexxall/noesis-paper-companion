import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { start, papers, note, paperKey, LIB, CURRENT } from "./helper.mjs";

let app;
before(async () => { app = await start(); });
after(() => app?.stop());
const seed = (extra = {}) => ({ [LIB]: papers("a"), [CURRENT]: "a", [paperKey("a")]: { pass: "read", v8: true, annotations: [note("n1", "mine")] }, "noesis.reader.v6.route": "1", ...extra });
const restore = async (settings) => {
  confirm = () => true;
  await importAll(new File([JSON.stringify({ app: "noesis-paper-reader", library: [], papers: { a: { pass: "read", annotations: [{ id: "z", kind: "note", page: 1, rects: [], y: 0, text: "from backup", quote: "" }] } }, settings })], "b.json"));
  const sent = []; fetch = async (u, o) => { sent.push([String(u), o?.headers?.Authorization || ""]); return new Response("{}"); };
  await callAi("hi").catch(() => {});
  return { base: $("baseInput").value, key: $("apiKey").value, model: $("modelInput").value, sent, note: state.annotations.map((a) => a.text) };
};

test("restoring a backup never sends this device's key to another address", async () => {
  const p = await app.profileWith(seed({ "noesis.reader.v4.provider": "custom", "noesis.reader.v4.baseUrl": "https://mine.example/v1", "noesis.reader.v2.model": "m1", "noesis.reader.v5.key.custom": "SECRET" })), t = await p.tab();
  const r = await t.run(restore, { provider: "custom", base: "https://other.example/v1", model: "m2" });
  assert.deepEqual([r.base, r.key, r.model], ["https://mine.example/v1", "SECRET", "m1"]);
  assert.deepEqual(r.sent, [["https://mine.example/v1/chat/completions", "Bearer SECRET"]]);
  assert.deepEqual(r.note, ["from backup"]);
  await p.dispose();
});
test("on a device without a key the backup's address is taken over", async () => {
  const p = await app.profileWith(seed()), t = await p.tab();
  const r = await t.run(restore, { provider: "custom", base: "https://other.example/v1", model: "m2" });
  assert.deepEqual([r.base, r.model, r.sent.length], ["https://other.example/v1", "m2", 0]);
  await p.dispose();
});
