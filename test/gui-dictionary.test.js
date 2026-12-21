/**
 * The GUI dictionary editor seam: readDictionary()/writeEntry() reuse
 * src/core/dict.js exactly as the CLI does, so a damaged file fails with the
 * same wording, and one entry write round-trips through the real format.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readDictionary, writeEntries, writeEntry } from "../gui/dictionary.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, "fixtures", "mini-mz");

/** A private copy of the fixture with a small synthetic dictionary. */
function tempDictGame() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-dict-"));
  const game = path.join(dir, "game");
  fs.cpSync(FIXTURE, game, { recursive: true });
  fs.rmSync(path.join(game, "yakusha"), { recursive: true, force: true });
  const dict = {
    format: "yakusha/1",
    source: "test",
    entries: {
      "Hello world": { text: "", contexts: ["game/script.rpy:1"] },
      "Second entry": { text: "第二", contexts: [] },
      "Legacy string form": "旧式字符串",
    },
  };
  fs.mkdirSync(path.join(game, "yakusha"));
  fs.writeFileSync(path.join(game, "yakusha", "dictionary.json"), JSON.stringify(dict, null, 2) + "\n");
  return game;
}

test("readDictionary lists entries sorted with pending flags", () => {
  const game = tempDictGame();
  const result = readDictionary(game);
  assert.equal(result.ok, undefined);
  assert.equal(result.entries.length, 3);
  assert.deepEqual(result.entries.map((entry) => entry.key),
    ["Hello world", "Legacy string form", "Second entry"].sort());
  assert.equal(result.pendingCount, 1);
  assert.equal(result.translated, 2);
  const legacy = result.entries.find((entry) => entry.key === "Legacy string form");
  assert.equal(legacy.text, "旧式字符串");
  assert.deepEqual(legacy.contexts, []);
});

test("readDictionary on a project without a dictionary throws E_NO_DICTIONARY", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-dict-none-"));
  assert.throws(() => readDictionary(dir), (error) => error.code === "E_NO_DICTIONARY");
});

test("readDictionary reports a damaged file as E_DICTIONARY", () => {
  const game = tempDictGame();
  fs.writeFileSync(path.join(game, "yakusha", "dictionary.json"), "{not json");
  assert.throws(() => readDictionary(game), (error) => error.code === "E_DICTIONARY");
});

test("writeEntry updates one entry and keeps the rest byte-faithful", () => {
  const game = tempDictGame();
  const result = writeEntry(game, "Hello world", "你好");
  assert.equal(result.key, "Hello world");
  assert.equal(result.translated, 3);
  assert.equal(result.pendingCount, 0);
  const onDisk = JSON.parse(fs.readFileSync(path.join(game, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(onDisk.entries["Hello world"].text, "你好");
  assert.deepEqual(onDisk.entries["Hello world"].contexts, ["game/script.rpy:1"]);
  assert.equal(onDisk.entries["Second entry"].text, "第二");
});

test("manual translation clears the previous provider rejection, review marks alone do not", () => {
  const game = tempDictGame();
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  const key = "Hello world";
  dict.entries[key].error = "E_CONTENT_FILTER";
  fs.writeFileSync(file, JSON.stringify(dict));
  writeEntries(game, [{ key, expectedText:"", review:"marked" }]);
  assert.equal(readDictionary(game).entries[0].error, "E_CONTENT_FILTER");
  writeEntry(game, key, "你好");
  assert.equal(readDictionary(game).entries[0].error, undefined);
});

test("writeEntry rejects unknown keys and non-string text with E_USAGE", () => {
  const game = tempDictGame();
  assert.throws(() => writeEntry(game, "missing", "x"), (error) => error.code === "E_USAGE");
  assert.throws(() => writeEntry(game, "Hello world", 42), (error) => error.code === "E_USAGE");
});

test("writeEntry without a dictionary throws E_NO_DICTIONARY", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-dict-none2-"));
  assert.throws(() => writeEntry(dir, "k", "v"), (error) => error.code === "E_NO_DICTIONARY");
});

test("writeEntries updates a batch in one save and reports the new totals", () => {
  const game = tempDictGame();
  const result = writeEntries(game, [
    { key: "Hello world", text: "你好" },
    { key: "Second entry", text: "" },
  ]);
  assert.equal(result.keys.length, 2);
  // The legacy string entry was already translated, so only one key is pending.
  assert.equal(result.translated, 2);
  assert.equal(result.pendingCount, 1);
  const onDisk = JSON.parse(fs.readFileSync(path.join(game, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(onDisk.entries["Hello world"].text, "你好");
  assert.equal(onDisk.entries["Second entry"].text, "");
  assert.equal(onDisk.entries["Legacy string form"].text, "旧式字符串");
});

test("writeEntries validates the whole batch before writing anything", () => {
  const game = tempDictGame();
  const file = path.join(game, "yakusha", "dictionary.json");
  const before = fs.readFileSync(file, "utf8");
  assert.throws(() => writeEntries(game, [
    { key: "Hello world", text: "你好" },
    { key: "missing", text: "x" },
  ]), (error) => error.code === "E_USAGE");
  assert.equal(fs.readFileSync(file, "utf8"), before);
  assert.throws(() => writeEntries(game, "nope"), (error) => error.code === "E_USAGE");
  assert.throws(() => writeEntries(game, [{ key: "Hello world", text: 1 }]), (error) => error.code === "E_USAGE");
});

test("writeEntries without a dictionary throws E_NO_DICTIONARY", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-dict-none3-"));
  assert.throws(() => writeEntries(dir, []), (error) => error.code === "E_NO_DICTIONARY");
});

test("review status persists, rejects stale edits and expires when a translation changes", () => {
  const game = tempDictGame();
  const key = "Second entry";
  const status = () => readDictionary(game).entries.find((e) => e.key === key).review;
  writeEntries(game, [{ key, expectedText: "第二", review: "approved" }]);
  assert.equal(status(), "approved");
  assert.throws(() => writeEntries(game, [
    { key, expectedText: "第二", text: "" },
    { key: "Legacy string form", expectedText: "stale", text: "" },
  ]), { code: "E_DICTIONARY" });
  assert.equal(status(), "approved");
  writeEntry(game, key, "新版");
  assert.equal(status(), undefined);
  assert.throws(() => writeEntries(game, [{ key: "Hello world", expectedText: "", review: "approved" }]), { code: "E_USAGE" });
  writeEntries(game, [{ key, expectedText: "新版", review: "marked" }]);
  writeEntry(game, key, "");
  assert.equal(status(), "marked");
  writeEntries(game, [{ key, expectedText: "", review: "" }]);
  assert.equal(status(), undefined);
});
