import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { approvalFor, dictionaryPath, loadDictionary, saveDictionary } from "../src/core/dict.js";
import { rmProfile } from "../src/engines/profile.js";
import { planCorrections } from "../src/pipeline/corrections.js";
import { saveGlossary, glossaryPath } from "../gui/glossary.js";
import { correctNewTranslations, terminologyTools } from "../gui/term-tools.js";

const row = (text, ...contexts) => ({text, contexts});
const plan = (entries, manual = {}) => planCorrections(entries, Object.keys(entries), manual, rmProfile);

test("simplified Chinese audit and correction agree on state names, menus and placeholders", () => {
  const entries = {
    "燃焼":row("燃烧", "States.json:name"),
    "燃焼した":row("燃燒了！"),
    "はじめる":row("開始遊戲"),
    "%1に戻る":row("返回%1城鎮"),
    "扉が開いた":row("門開了"),
  };
  const result = plan(entries);
  assert.deepEqual(result.changes.map(r=>r.after), ["燃烧了！", "开始游戏", "返回%1城镇", "门开了"]);
  assert.equal(result.remainingTerms, 0);
  assert.equal(result.remainingTraditional, 0);
  assert.equal(entries["燃焼した"].text, "燃燒了！");
});

test("a shared Japanese kanji changes only inside a uniquely matched simplified term", () => {
  const entries = {
    "魔法書":row("魔法书", "Items.json:name"),
    "魔法書と手紙":row("魔法書和信"),
    "魔法書はどこ":row("魔法書在哪里？魔法書！"),
    "古い書":row("旧書"),
    "変数":row("%(書名)s"),
  };
  assert.deepEqual(plan(entries).changes.map(r=>r.after), ["魔法书和信"]);
  assert.deepEqual(plan(entries, {"別名":"魔法書"}).changes, []);
});

test("only a paired RPG Maker name box is normalized, not similar names in dialogue", () => {
  const entries = {
    "ミナ":row("米娜", "Actors.json:name"),
    "ミナちゃん":row("小米", "Actors.json:nickname"),
    "\\N<ミナ>おはよう":row("\\N<美娜>早安"),
    "\\N<ミナ>またね":row("\\N<小米>再见"),
    "\\N<ミナ>ここへ":row("\\N<美娜>来这里\\C[2]"),
    "\\N<ミナ>と\\N<セラ>":row("\\N<美娜>和\\N<塞拉>"),
    "ミナが来た":row("美娜来了"),
    "<ミナ>夜":row("<美娜>晚上"),
  };
  const {changes, remainingTerms} = plan(entries);
  assert.deepEqual(changes.map(c => c.after), ["\\N<米娜>早安"]);
  assert.ok(remainingTerms > 0);
  assert.equal(plan(entries, {"セラ":"米娜"}).changes.length, 0);
  assert.equal(planCorrections(entries, Object.keys(entries), {}, {id:"krkr"}).changes.length, 0);
});

test("a single known old actor name follows the preferred spelling, ambiguous text stays for review", () => {
  const entries = {
    "ミナ":row("米娜", "Actors.json:name"),
    "ミナちゃん":row("小米", "Actors.json:nickname"),
    "ミナの手紙":row("米娜的信"),
    "ミナちゃんです":row("我是米娜酱"),
    "ミナが来た":row("米娜说米娜来了"),
    "ミナはまだ？":row("美娜还没到吗？"),
    "ミナの家":row("米娜的家"),
  };
  const manual = {"ミナ":"蜜娜", "屋敷":"米娜的家"};
  const result = plan(entries, manual);
  assert.deepEqual(result.changes.map(r=>r.after), ["蜜娜的信"]);
  assert.ok(result.remainingTerms > 0);
  assert.deepEqual(plan(entries, {...manual,"別人":"米娜"}).changes, []);
});

test("manual spellings, protected spans, ambiguous characters, marked and approved entries are left intact", () => {
  const entries = {
    "城":row("城鎮"),
    "城へ":row("進入城鎮"),
    "見張り":row("守衛", "Actors.json:name"),
    "呼び出す":row("呼叫守衛"),
    "へんすう":row("[變量]"),
    "マーク":row("{樣式}"),
    "お金":row("\\C[2]金錢\\C[0]"),
    "数字%1":row("數字%2"),
    "保留":row("乾"),
    "テスト":{...row("測試"),review:approvalFor("測試")},
    "あとで":{...row("標記"),review:"marked"},
    "エラー":{...row("錯誤"),error:"invalid"},
    "ラベル":{...row("標籤"),seeded:true},
  };
  assert.deepEqual(plan(entries, {"城":"城鎮"}).changes, []);
});

test("automatic correction only touches new rows and undo restores the exact uncorrected translations", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-correction-"));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const file = dictionaryPath(root);
  const data = {entries:{"旧":row("舊譯"),"はじめる":row("開始遊戲"),"町へ":row("回到城鎮")}};
  saveDictionary(file,data);
  saveGlossary(root,[{source:"町",target:"城鎮",locked:true}]);
  const saved = fs.readFileSync(glossaryPath(root));
  const original = fs.readFileSync(file);
  const run = () => correctNewTranslations({root, data:JSON.parse(original), keys:["はじめる","町へ"],
    glossary:{"町":"城鎮"}, profile:rmProfile});
  assert.equal(run().count, 1);
  const changed = loadDictionary(file).entries;
  assert.equal(changed["旧"].text, "舊譯");
  assert.equal(changed["はじめる"].text, "开始游戏");
  assert.equal(changed["町へ"].text, "回到城鎮");
  assert.equal(terminologyTools(root, {action:"scan"}).automatic, true);
  assert.equal(terminologyTools(root, {action:"undo"}).count, 1);
  assert.deepEqual(fs.readFileSync(file), original);
  assert.deepEqual(fs.readFileSync(glossaryPath(root)), saved);
  assert.equal(run().count, 1);
  saveGlossary(root,{"町":"镇子"});
  assert.throws(() => terminologyTools(root,{action:"undo"}),/stale/);
  assert.equal(loadDictionary(file).entries["はじめる"].text, "开始游戏");
});
