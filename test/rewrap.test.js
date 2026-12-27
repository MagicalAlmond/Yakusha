import test from "node:test";
import assert from "node:assert/strict";

import { emptyDictionary } from "../src/core/dict.js";
import { krkrProfile } from "../src/engines/krkr/profile.js";
import { renpyProfile } from "../src/engines/renpy/profile.js";
import { translateDictionary, validateTranslation } from "../src/pipeline/translate.js";
import { displayColumns } from "../src/pipeline/wrap.js";

function dictOf(entries) {
  const d = emptyDictionary("test");
  for (const [key, text] of Object.entries(entries)) d.entries[key] = { text, contexts: [] };
  return d;
}

const neverProvider = {
  name: "never",
  complete: async () => {
    assert.fail("no request expected");
  },
};

test("translate: rewrapExisting re-fits already translated entries", async () => {
  const wide = "中".repeat(40);
  const d = dictOf({ "あ": wide, "い": "短" });
  const result = await translateDictionary(d, {
    provider: neverProvider,
    maxColumns: 10,
    rewrapExisting: true,
  });
  assert.equal(result.rewrapped, 1);
  for (const line of d.entries["あ"].text.split("\n")) assert.ok(displayColumns(line) <= 10);
  assert.equal(d.entries["い"].text, "短");
});

for (const [profile, source, target, wrapped] of [
  [renpyProfile, "[[戻る]{{開始}100%%[name]", "[[返回]{{开始}100%%[name]", "[[返回]\n{{开始}\n100%%[name]"],
  [krkrProfile, "[[戻る][r]次の頁", "[[返回][r]下一页", "[[返回][r]\n下一页"],
]) {
  test(`translate: ${profile.id} wrapping preserves doubled escapes and real codes`, async () => {
    const d = dictOf({ [source]: "" });
    const options = { provider: neverProvider, profile, maxColumns: 6, glossaryOnly: true };
    const result = await translateDictionary(d, { ...options, glossary: { [source]: target } });
    assert.equal(result.translated, 1);
    const stored = d.entries[source].text;
    assert.equal(stored, wrapped);
    assert.deepEqual(profile.grammar.controlCodes(stored), profile.grammar.controlCodes(source));
    const second = await translateDictionary(d, { ...options, rewrapExisting: true });
    assert.equal(second.rewrapped, 0);
  });
}

test("translate: Kirikiri wrapping keeps a quoted array index inside the tag", async () => {
  const tag = '[emb exp="f.items[0]"]';
  const source = "今日は" + tag + "です";
  const target = "今天" + tag + "晴天";
  const dict = dictOf({ [source]: "" });
  const options = { provider: neverProvider, profile: krkrProfile, maxColumns: 4, glossaryOnly: true };
  await translateDictionary(dict, { ...options, glossary: { [source]: target } });
  assert.equal(dict.entries[source].text, "今天" + tag + "\n晴天");
  assert.equal(displayColumns(target, krkrProfile.grammar.tokenize), 8);
  assert.equal(validateTranslation(source, target.replace("0]", "0]+1"), options).ok, false);
});

test("translate: Kirikiri validation and rewrap preserve a backtick-quoted string containing ]", async () => {
  const tag = '[emb exp="`"[]x`""]';
  const source = "今日は" + tag + "です";
  const target = "今天" + tag + "晴天";
  const dict = dictOf({ [source]: target });
  const options = { provider: neverProvider, profile: krkrProfile, maxColumns: 4, rewrapExisting: true };
  assert.equal(validateTranslation(source, target.replace("]x", "]y"), options).ok, false);
  await translateDictionary(dict, options);
  assert.equal(dict.entries[source].text, "今天" + tag + "\n晴天");
});

test("translate: rewrapExisting is off unless asked for", async () => {
  const wide = "中".repeat(40);
  const d = dictOf({ "あ": wide });
  const result = await translateDictionary(d, { provider: neverProvider, maxColumns: 10 });
  assert.equal(result.rewrapped, 0);
  assert.equal(d.entries["あ"].text, wide);
});

test("translate: rewrapExisting does nothing without a width", async () => {
  const wide = "中".repeat(40);
  const d = dictOf({ "あ": wide });
  const result = await translateDictionary(d, { provider: neverProvider, rewrapExisting: true });
  assert.equal(result.rewrapped, 0);
  assert.equal(d.entries["あ"].text, wide);
});

test("translate: re-wrapping twice changes nothing the second time", async () => {
  const d = dictOf({ "あ": "中".repeat(40) });
  const options = { provider: neverProvider, maxColumns: 10, rewrapExisting: true };
  await translateDictionary(d, options);
  const once = d.entries["あ"].text;
  const second = await translateDictionary(d, options);
  assert.equal(second.rewrapped, 0);
  assert.equal(d.entries["あ"].text, once);
});
