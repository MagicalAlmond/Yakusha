import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { dictionaryPath, saveDictionary, loadDictionary, approvalFor } from "../src/core/dict.js";
import { sourceTerms } from "../src/pipeline/lexicon.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { verifyDictionary } from "../src/pipeline/verify.js";
import { readGlossary, saveGlossary, glossaryPath } from "../gui/glossary.js";
import { terminologyTools, planRename, roleCards } from "../gui/term-tools.js";
import { runGuiCommand } from "../gui/handlers.js";
import { characterHints, validateGroups } from "../src/pipeline/characters.js";

const entry = (text, ...contexts) => ({text, contexts});
const rename = {source:"リーナ", before:"莉娜", after:"丽娜", locked:true};
const example = () => ({
  "リーナ":entry("莉娜","Actors.json:name"),
  "リーナの手紙":entry("莉娜的信"),
  "別人":entry("莉娜的朋友"),
  "リーナが来た":entry(""),
});
function game(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-terms-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  saveDictionary(dictionaryPath(root), {entries:example()});
  return root;
}

test("role cards keep canonical names, aliases, counts and first locations", () => {
  const entries = {
    "アリス": entry("莉娜", "Actors.json:name"),
    "アリスの手紙": entry("莉娜的信", "Map001.json:401"),
  };
  const cards = roleCards(entries, [{source:"アリス", category:"person", target:"莉娜", count:2}], {
    "アリス": { related:[{source:"アリスちゃん", target:"莉娜酱"}], variants:[{word:"丽娜",count:2}] },
  });
  assert.deepEqual(cards[0], {
    source:"アリス", target:"莉娜", count:2, first:"アリス", locations:["Actors.json:name","Map001.json:401"],
    aliases:[{source:"アリスちゃん",target:"莉娜酱"}], variants:[{word:"丽娜",count:2}],
  });
});

test("role cards include speaker-only locations and count a line only once", () => {
  const cards = roleCards({
    "こんにちは": {text:"你好", contexts:["opening.ks:2"], speakers:["ミナ"]},
    "ミナです": {text:"我是米娜", contexts:["opening.ks:3"], speakers:["ミナ"]},
  }, [{source:"ミナ", category:"person"}]);
  assert.equal(cards[0].count, 2);
  assert.equal(cards[0].first, "こんにちは");
  assert.deepEqual(cards[0].locations, ["opening.ks:2","opening.ks:3"]);
});

test("scan source with no translations, deduplicate fields and count distinct lines", () => {
  const entries = {
    "リーナ":entry("", "Actors.rvdata:name", "Map001.json:101"),
    "リーナとリーナ":entry(""),
    "港町":entry("", "MapInfos.rxdata:name"),
    "古都":entry("", "Map003.json:displayName"),
    "薬草":entry("", "Items.json:name"),
    "セラ":entry("", "Map004.json:101"),
    "台詞":{...entry(""), speakers:["葵"]},
    "\\N<美月>こんにちは":entry(""),
  };
  for (let i=0;i<5;i++) entries["クレスト"+i]=entry("");
  const terms = new Map(sourceTerms(entries).map(t => [t.source,t]));
  assert.deepEqual(terms.get("リーナ"), {source:"リーナ",category:"person",count:2,target:""});
  for (const name of ["葵","美月","セラ"]) assert.equal(terms.get(name).category,"person");
  for (const name of ["港町","古都"]) assert.equal(terms.get(name).category,"place");
  assert.equal(terms.get("薬草").category,"item");
  assert.equal(terms.get("クレスト").category,"candidate");
});

test("translate names before mentioning lines and reuse validated terms without extra calls", async () => {
  const entries = {"リーナ":entry("", "Actors.json:name"),"リーナの手紙":entry("")};
  const calls = [];
  const provider = {async complete({userPrompt,systemPrompt}) {
    const items = JSON.parse(userPrompt).items;
    calls.push({items,systemPrompt});
    return JSON.stringify({translations:items.map(({i,text})=>({i,t:text==="リーナ"?"莉娜":"莉娜的信"}))});
  }};
  await translateDictionary({entries}, {prioritizeTerms:true, provider});
  assert.equal(calls.length,2);
  assert.equal(calls[0].items[0].text,"リーナ");
  assert.match(calls[1].systemPrompt,/リーナ.*莉娜/);
  entries["リーナの手紙"].text="";
  await translateDictionary({entries}, {prioritizeTerms:true, glossary:{"リーナ":"丽娜"}, provider, limit:1});
  assert.equal(calls.length,3);
  assert.match(calls[2].systemPrompt,/リーナ.*丽娜/);
  assert.equal(entries["リーナ"].text,"莉娜");
});

test("402 in the names phase never starts the dialogue phase", async () => {
  const entries = {"リーナ":entry("", "Actors.json:name"),"リーナの手紙":entry("")};
  let calls=0;
  const provider={async complete(){ calls++; throw Object.assign(new Error(),{code:"E_BALANCE"}); }};
  const result = await translateDictionary({entries},{provider,prioritizeTerms:true});
  assert.equal(result.stopReason,"E_BALANCE");
  assert.equal(calls,1);
});

test("rename respects source, placeholders, overlapping names and approval", () => {
  const entries = {...example(),
    "リーナとリーナ":entry("莉娜"),
    "リーナ様":entry("莉娜大人"),
    "リーナ！":{...entry("莉娜！"),review:approvalFor("莉娜！")},
    "リーナ[1]":entry("[莉娜]"),
    "リーナと%1":entry("\\C[2]莉娜和%1"),
  };
  const plan=planRename(entries,[{source:"リーナ様",target:"莉娜大人"}],rename);
  assert.equal(plan.skipped,1);
  assert.equal(plan.rows.length,6);
  assert.deepEqual(plan.rows.filter(r=>r.reason).map(r=>r.reason),["ambiguous","ambiguous","approved"]);
  assert.equal(plan.rows.at(-1).next,"\\C[2]丽娜和%1");
  const tag = planRename({"\\N<リーナ>こんにちは":entry("\\N<莉娜>你好")},[],rename);
  assert.equal(tag.rows[0].next,"\\N<丽娜>你好");
  assert.equal(planRename(example(),[],{...rename,after:"莉娜娜"}).rows.length,2);
  assert.throws(()=>planRename(entries,[],{...rename,after:"\\V[1]"}),/invalid/);
});

test("offline apply updates only selected rows and undo restores both files exactly", t => {
  const root=game(t);
  saveGlossary(root,[{source:"リーナ",target:"莉娜"},{source:"港",target:"港口",locked:true}]);
  const bytes = () => [dictionaryPath(root),glossaryPath(root)].map(f=>fs.readFileSync(f,"utf8"));
  const original = bytes();
  const {signature}=terminologyTools(root,{action:"preview",...rename});
  assert.deepEqual(bytes(),original);
  const apply = {...rename,signature,action:"apply",keys:["リーナの手紙"]};
  assert.throws(()=>terminologyTools(root,{...apply,after:"其他"}),/stale/);
  assert.throws(()=>terminologyTools(root,{...apply,keys:["別人"]}),/stale/);
  assert.equal(terminologyTools(root,apply).count,1);
  const entries=loadDictionary(dictionaryPath(root)).entries;
  assert.equal(entries["リーナの手紙"].text,"丽娜的信");
  assert.equal(entries["リーナ"].text,"莉娜");
  assert.ok(readGlossary(root).entries.every(e=>e.locked));
  assert.equal(terminologyTools(root,{action:"undo"}).count,1);
  assert.deepEqual(bytes(),original);
});

test("preview and undo reject concurrent dictionary or glossary changes", t => {
  const root=game(t);
  const preview=()=>terminologyTools(root,{action:"preview",...rename}).signature;
  const apply=signature=>terminologyTools(root,{...rename,signature,action:"apply",keys:["リーナ"]});
  const original=preview();
  fs.appendFileSync(dictionaryPath(root)," ");
  assert.throws(()=>apply(original),/stale/);
  apply(preview());
  saveGlossary(root,{A:"甲"});
  assert.throws(()=>terminologyTools(root,{action:"undo"}),/stale/);
  assert.equal(readGlossary(root).entries[0].source,"A");
});

test("terms warn on missed mentions, avoid nested terms and ignore pending lines", () => {
  const entries = {...example(),"リーナ城":entry("黎城")};
  const result = verifyDictionary({entries},{kinds:["term"],glossary:{"リーナ":"丽娜","リーナ城":"黎城"}});
  assert.equal(result.errors,0);
  assert.deepEqual(result.problems.map(p=>p.key),["リーナ","リーナの手紙"]);
});

test("GUI loads saved terms on translate and verify without explicit flags", async t => {
  const root=game(t);
  fs.cpSync(path.join(import.meta.dirname,"fixtures","mini-mz","data"),path.join(root,"data"),{recursive:true});
  fs.cpSync(path.join(import.meta.dirname,"fixtures","mini-mz","js"),path.join(root,"js"),{recursive:true});
  saveGlossary(root,{"リーナ":"丽娜","リーナが来た":"丽娜来了"});
  const translated=await runGuiCommand("translate",[root],{flags:{provider:"mock"}});
  assert.equal(translated.ok,true,JSON.stringify(translated.error));
  assert.equal(loadDictionary(dictionaryPath(root)).entries["リーナが来た"].text,"丽娜来了");
  const checked=await runGuiCommand("verify",[root]);
  assert.equal(checked.counts.term,2);
});

test("character hints separate honorific aliases and repeated Chinese variants", () => {
  const entries = {
    "アリス":entry("爱丽丝","Actors.json#/1/name"),
    "アリスちゃんが来た":entry("爱丽丝来了"),
    "アリス様に会う":entry("爱丽丝大人"),
    "アリスは笑った":entry("艾丽丝笑了"),
    "アリスと話す":entry("艾丽丝说话"),
    "別の人":entry("艾丽丝的朋友"),
  };
  const candidates=[{source:"アリス",category:"person",target:"爱丽丝",count:5}];
  const hints=characterHints(entries,candidates,[]);
  assert.equal(hints["アリス"].related[0].source,"アリスちゃん");
  assert.ok(hints["アリス"].variants.some(v=>v.word==="艾丽丝"));
  assert.throws(()=>validateGroups([{source:"アリスちゃん",target:"",owner:"アリス"},{source:"アリスちゃん",target:"",owner:"別人"}]),/conflict/);
});
