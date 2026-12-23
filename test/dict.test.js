/**
 * The dictionary reader/writer and the provenance fields added in 0.17
 * (engine/locator). Everything here is in-process: no CLI, no project.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { addEntry, emptyDictionary, loadDictionary, mergeExtracted, note, recordExtracted, saveDictionary, translatedOnly } from "../src/core/dict.js";

const created = [];

test.after(() => {
  for (const dir of created) fs.rmSync(dir, { recursive: true, force: true });
});

function tempFile(entries, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-dict-"));
  created.push(dir);
  const file = path.join(dir, "dictionary.json");
  const document = { format: "yakusha/1", game: "Test", updatedAt: "2024-01-01T00:00:00.000Z", entries, ...extra };
  fs.writeFileSync(file, JSON.stringify(document, null, 2) + "\n", "utf8");
  return file;
}

test("load: engine and locator survive a load", () => {
  const file = tempFile({
    "Map001.json:401": {
      text: "译",
      contexts: ["Map001.json:401"],
      engine: "mz",
      locator: ["Map001.json#/events/1/pages/0/list/0/parameters/0"],
    },
  });
  const dict = loadDictionary(file);
  assert.deepEqual(dict.entries["Map001.json:401"], {
    text: "译",
    contexts: ["Map001.json:401"],
    engine: "mz",
    locator: ["Map001.json#/events/1/pages/0/list/0/parameters/0"],
  });
});

test("load: malformed provenance is dropped, never fatal", () => {
  const file = tempFile({
    a: { text: "一", contexts: [], engine: "", locator: [] },
    b: { text: "二", contexts: [], engine: 7, locator: "not-an-array" },
    c: { text: "三", contexts: [], locator: ["ok", "", 3] },
  });
  const dict = loadDictionary(file);
  assert.deepEqual(dict.entries.a, { text: "一", contexts: [] });
  assert.deepEqual(dict.entries.b, { text: "二", contexts: [] });
  assert.deepEqual(dict.entries.c, { text: "三", contexts: [], locator: ["ok"] });
});

test("save: a round-trip keeps every provenance field", () => {
  const file = tempFile({});
  const dict = emptyDictionary("Game");
  dict.entries["x"] = { text: "y", contexts: ["f:1"], engine: "krkr", locator: ["f:1"] };
  saveDictionary(file, dict);
  const reloaded = loadDictionary(file);
  assert.deepEqual(reloaded.entries.x, { text: "y", contexts: ["f:1"], engine: "krkr", locator: ["f:1"] });
  assert.equal(reloaded.format, "yakusha/1");
});

test("recordExtracted: a new key starts empty with engine and sorted locators", () => {
  const entries = {};
  const added = recordExtracted(
    entries,
    { text: "line", contexts: new Set(["f:2", "f:1"]), locators: new Set(["f#/b", "f#/a"]) },
    "renpy"
  );
  assert.equal(added, true);
  assert.deepEqual(entries.line, { text: "", contexts: ["f:1", "f:2"], engine: "renpy", locator: ["f#/a", "f#/b"] });
});

test("recordExtracted: an existing key keeps its translation and gains contexts", () => {
  const entries = { line: { text: "译文", contexts: ["old:1"], engine: "renpy" } };
  const added = recordExtracted(entries, { text: "line", contexts: new Set(["new:1"]), locators: new Set() }, "krkr");
  assert.equal(added, false);
  assert.deepEqual(entries.line, { text: "译文", contexts: ["old:1", "new:1"], engine: "renpy" });
});

test("recordExtracted: a re-extraction replaces locators instead of appending", () => {
  const entries = { line: { text: "译", contexts: ["f:1"], engine: "mz", locator: ["f#/old"] } };
  recordExtracted(entries, { text: "line", contexts: new Set(["f:1"]), locators: new Set(["f#/new"]) }, "mz");
  assert.deepEqual(entries.line.locator, ["f#/new"]);
});

test("emptyDictionary: starts at yakusha/1 with no entries", () => {
  const dict = emptyDictionary();
  assert.equal(dict.format, "yakusha/1");
  assert.equal(dict.game, null);
  assert.deepEqual(dict.entries, {});
});

test("load: a __proto__ key stays an ordinary entry, not the prototype", () => {
  const file = tempFile(JSON.parse('{"__proto__":{"text":"译","contexts":["f:1"]},"constructor":{"text":"二","contexts":[]}}'));
  const dict = loadDictionary(file);
  assert.equal(Object.hasOwn(dict.entries, "__proto__"), true);
  assert.deepEqual(dict.entries["__proto__"], { text: "译", contexts: ["f:1"] });
  assert.equal(Object.hasOwn(dict.entries, "constructor"), true);
  assert.equal(Object.getPrototypeOf(dict.entries), Object.prototype);
  assert.equal(Object.prototype.text, undefined, "the load must not pollute Object.prototype");
});

test("note/translatedOnly: a __proto__ source is stored as a normal translation key", () => {
  const dict = emptyDictionary();
  note(dict, "__proto__", "f:1");
  dict.entries["__proto__"].text = "译";
  assert.equal(Object.hasOwn(dict.entries, "__proto__"), true);
  const translated = translatedOnly(dict);
  assert.equal(Object.hasOwn(translated, "__proto__"), true);
  assert.equal(translated["__proto__"], "译");
  assert.equal(Object.prototype.text, undefined);
});

test("recordExtracted: a __proto__ source creates an own dictionary entry", () => {
  const entries = {};
  assert.equal(recordExtracted(entries, { text: "__proto__", contexts: new Set(["f:1"]), locators: new Set() }, "mz"), true);
  assert.equal(Object.hasOwn(entries, "__proto__"), true);
  assert.deepEqual(entries["__proto__"], { text: "", contexts: ["f:1"], engine: "mz" });
  assert.equal(Object.prototype.text, undefined);
});

test("save: the dictionary is replaced without leaving a temporary file", () => {
  const file = tempFile({ a: { text: "", contexts: [] } });
  const dict = loadDictionary(file);
  dict.entries.a.text = "译";
  saveDictionary(file, dict);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["dictionary.json"]);
  assert.equal(loadDictionary(file).entries.a.text, "译");
});

test("mergeExtracted: a fresh extraction adds keys and reports keys it no longer has", () => {
  const entries = {
    gone: { text: "译", contexts: ["Map001.json:401"], engine: "mz" },
    kept: { text: "", contexts: ["Map001.json:402"], engine: "mz" },
  };
  const result = mergeExtracted(entries, [{ text: "kept", contexts: new Set(["Map001.json:402"]), locators: new Set() }, { text: "new", contexts: new Set(["Map001.json:403"]), locators: new Set() }], "mz");
  assert.deepEqual(result, { added: 1, stale: 1, pruned: 0 });
  assert.deepEqual(entries.new, { text: "", contexts: ["Map001.json:403"], engine: "mz", incremental:true });
  assert.equal(entries.gone.text, "译", "without prune the stale key survives with its translation");
});

test("mergeExtracted: prune drops the stale keys, including translated ones", () => {
  const entries = {
    gone: { text: "译", contexts: ["Map001.json:401"], engine: "mz" },
    kept: { text: "留", contexts: ["Map001.json:402"], engine: "mz" },
  };
  const result = mergeExtracted(entries, [{ text: "kept", contexts: new Set(["Map001.json:402"]), locators: new Set() }], "mz", { prune: true });
  assert.deepEqual(result, { added: 0, stale: 1, pruned: 1 });
  assert.equal(Object.hasOwn(entries, "gone"), false);
  assert.deepEqual(entries.kept, { text: "留", contexts: ["Map001.json:402"], engine: "mz" });
});

test("script labels survive a save, reload and prune until extraction sees them", () => {
  const dict = emptyDictionary("test");
  addEntry(dict, "ニューゲーム", "新游戏");
  const file = tempFile({});
  saveDictionary(file, dict);
  const {entries} = loadDictionary(file);
  assert.equal(mergeExtracted(entries, [], "rgss", {prune:true}).stale, 0);
  assert.equal(entries["ニューゲーム"].text, "新游戏");
  recordExtracted(entries, {text:"ニューゲーム",contexts:new Set(["DB"])}, "rgss");
  assert.equal(mergeExtracted(entries, [], "rgss", {prune:true}).pruned, 1);
});
