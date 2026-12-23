import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {detectProject} from "../src/engines/registry.js";
import {planMemory} from "../src/pipeline/memory.js";
import {approvalFor, dictionaryPath, loadDictionary, saveDictionary, stats} from "../src/core/dict.js";
import {translateDictionary, selectPending} from "../src/pipeline/translate.js";
import {memoryTools, passVersion} from "../gui/memory.js";
import {runGuiCommand} from "../gui/handlers.js";
import {writeRgssProject} from "./rgss-fixture.js";
import {writeEntry} from "../gui/dictionary.js";
import {monitorHistory} from "../gui/monitor.js";

const example = fileURLToPath(new URL("./fixtures/mini-mz", import.meta.url));
function game(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-memory-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root = path.join(dir,"game");
  fs.cpSync(example,root,{recursive:true});
  const {adapter,project} = detectProject(root);
  adapter.extract(project);
  const file=dictionaryPath(root),source=path.join(dir,"previous.json");
  const prior=loadDictionary(file);
  prior.entries["アリア"].text="艾莉雅";
  prior.entries["アリ"].text="小雅";
  saveDictionary(source,prior);
  return {file,source,root};
}

const e = (text,extra={})=>({text,contexts:["map"],...extra});

function approve(root,source) {
  const params={guided:true,source};
  const preview=memoryTools(root,{...params,action:"preview"});
  const approval=memoryTools(root,{...params,action:"apply",signature:preview.signature});
  return {preview,...approval};
}

test("first pass estimates gaps after reuse, excludes filtered text and binds the approved files",async t=>{
  const {root,file,source}=game(t);
  const prior=loadDictionary(source);
  prior.entries["プロフィール"].error="E_CONTENT_FILTER";
  saveDictionary(source,prior);
  const pass=approve(root,source);
  assert.equal(pass.preview.counts.reused,2);
  assert.equal(pass.preview.lengths.length,pass.stats.pending-1);
  assert.equal(pass.preview.rows,undefined);
  assert.equal(pass.passVersion,passVersion(root));
  const tx=await runGuiCommand("translate",[root],{flags:{passVersion:pass.passVersion,provider:"mock",skipFiltered:true,limit:1}});
  assert.equal(tx.translated,1);
  assert.equal(tx.passVersion,passVersion(root));
  const d=loadDictionary(file);
  assert.equal(d.entries["プロフィール"].error,"E_CONTENT_FILTER");
  assert.equal(d.entries["アリア"].text,"艾莉雅");
  assert.equal((await runGuiCommand("verify",[root],{flags:{passVersion:pass.passVersion}})).error.code,"E_PASS_STALE");
  fs.writeFileSync(path.join(root,"yakusha","glossary.json"),"{}");
  const stale=await runGuiCommand("install",[root],{flags:{passVersion:tx.passVersion,sourceVersion:pass.sourceVersion}});
  assert.equal(stale.error.code,"E_PASS_STALE");
});

test("a complete first pass works offline and a later source change blocks installation",async t=>{
  const {root,file}=game(t);
  const d=loadDictionary(file);
  for (const [key,entry] of Object.entries(d.entries)) entry.text="译:"+key;
  saveDictionary(file,d);
  const pass=approve(root);
  assert.deepEqual(pass.preview.lengths,[]);
  const tx=await runGuiCommand("translate",[root],{flags:{passVersion:pass.passVersion,provider:"openai","translation-mode":"simple"}});
  assert.equal(tx.provider,"memory");
  assert.equal(tx.translated,0);
  const actor=path.join(root,"data","Actors.json");
  fs.writeFileSync(actor,fs.readFileSync(actor,"utf8").replace("アリア","リナ"));
  const stale=await runGuiCommand("install",[root],{flags:{passVersion:tx.passVersion,sourceVersion:pass.sourceVersion}});
  assert.equal(stale.error.code,"E_PASS_STALE");
  assert.throws(()=>approve(root),/stale/);
});

test("guided VX adds missing menu labels only, respecting saved terminology and existing edits",async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-first-vx-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  writeRgssProject(root,{version:2});
  assert.equal((await runGuiCommand("extract",[root])).ok,true);
  const file=dictionaryPath(root);
  const data=loadDictionary(file);
  data.entries["ニューゲーム"]={text:"新的旅程",contexts:[],seeded:true,origin:"manual"};
  saveDictionary(file,data);
  fs.writeFileSync(path.join(root,"yakusha","glossary.json"),JSON.stringify({"コンティニュー":"读取存档"}));
  const pass=approve(root);
  const tx=await runGuiCommand("translate",[root],{flags:{passVersion:pass.passVersion,provider:"mock","source-lang":"ja"}});
  assert.equal(tx.menuTerms,2);
  const {entries}=loadDictionary(file);
  assert.equal(entries["ニューゲーム"].text,"新的旅程");
  assert.equal(entries["コンティニュー"].text,"读取存档");
  assert.equal(entries["シャットダウン"].seeded,true);
});
const plan = (entries,previous,terms=[],skip=[]) => planMemory({
  current:{entries},history:{entries:previous},engine:"mz",sourceId:"123456789abc",terms,
  skip:new Set(skip),extracted:{entries:new Map(Object.keys(entries).map(text=>[text,{text,contexts:new Set(["map"])}]))},
});

test("memory fills exact matches only, protects edits and approvals and drops old error marks",()=>{
  const current = {
    "こんにちは":e("",{error:"E_CONTENT_FILTER"}),"変更":e("修订",{review:approvalFor("修订")}),
    "空白":e("",{origin:"manual"}),"　":e(""),"同じ":e(""),"__proto__ignored":e(""),
    ["__proto__"]:e(""),
  };
  const previous = {"こんにちは":e("你好"),"変更":e("变更"),"空白":e("历史"),"　":e("　"),
    "同じ！":e("相同"),["__proto__"]:e("原型")};
  const {next,counts}=plan(current,previous);
  assert.equal(counts.reused,3);
  assert.equal(counts.conflicts,2);
  assert.equal(next.entries["こんにちは"].origin,"memory:123456789abc");
  assert.equal(next.entries["こんにちは"].error,undefined);
  assert.equal(next.entries["変更"].review,approvalFor("修订"));
  assert.equal(next.entries["変更"].text,"修订");
  assert.equal(next.entries["空白"].text,"");
  assert.equal(next.entries["同じ"].text,"");
  assert.equal(next.entries.__proto__.text,"原型");
  assert.equal(current["こんにちは"].text,"");
});

test("memory rejects conflicting terms, malformed controls, review flags and speaker or context mismatch",()=>{
  const previous = {
    "リナ":e("莉娜小姐"),"リナの家":e("丽娜的家"),"リナの本":e("莉娜的书"),
    "こんにちは%1":e("你好"),"夜":e("晚上",{review:"marked"}),
    "朝":e("早上",{engine:"rgss"}),"声":e("声音",{speakers:["A"]}),
    "川":e("河流",{contexts:["db"]}),"かな":e("かな"),
  };
  const {rows,counts}=plan(Object.fromEntries(Object.keys(previous).map(k=>[k,e("")])),previous,
    [{source:"リナ",target:"莉娜",locked:true}]);
  assert.equal(counts.reused,1);
  assert.deepEqual(rows.map(r=>r.reason||r.kind),["locked","locked","reuse","invalid","review","context","context","context","invalid"]);
});

test("project update archives removals, detects possible changes and restores exact reappearances",t=>{
  const {file,root}=game(t);
  const actor=path.join(root,"data","Actors.json");
  const original=fs.readFileSync(actor);
  const data=loadDictionary(file);
  data.entries["アリア"].text="艾莉雅";
  data.entries["アリア"].origin="manual";
  data.entries["脚本"]={text:"脚本",contexts:[],seeded:true};
  saveDictionary(file,data);
  const json=JSON.parse(original);
  json[1].name="リナ";
  fs.writeFileSync(actor,JSON.stringify(json));
  const preview=memoryTools(root,{action:"preview"});
  assert.equal(preview.counts.archived,1);
  assert.equal(preview.counts.changed,1);
  assert.equal(preview.rows.find(r=>r.kind==="changed").before,"アリア");
  memoryTools(root,{action:"apply",signature:preview.signature});
  const updated=loadDictionary(file);
  assert.equal(updated.entries["リナ"].text,"");
  assert.equal(updated.entries["リナ"].incremental,true);
  assert.equal(updated.entries["脚本"].seeded,true);
  assert.equal(updated.retired["アリア"].origin,"manual");
  assert.equal(updated.entries["アリア"],undefined);
  fs.writeFileSync(actor,original);
  const p=memoryTools(root,{action:"preview"});
  assert.equal(p.counts.reused,1);
  memoryTools(root,{action:"apply",signature:p.signature});
  assert.equal(loadDictionary(file).entries["アリア"].text,"艾莉雅");
  assert.equal(loadDictionary(file).entries["アリア"].incremental,undefined);
});

test("ordinary re-extraction distinguishes new empty entries from prior gaps",t=>{
  const {root,file,source}=game(t);
  const d=loadDictionary(source);
  saveDictionary(file,d);
  const f=path.join(root,"data","Actors.json");
  const actors=JSON.parse(fs.readFileSync(f));
  actors[1].profile="新しいプロフィール";
  fs.writeFileSync(f,JSON.stringify(actors));
  const {adapter,project}=detectProject(root);
  adapter.extract(project);
  adapter.extract(project);
  const {entries}=loadDictionary(file);
  assert.deepEqual(Object.keys(entries).filter(k=>entries[k].incremental),["新しいプロフィール"]);
  const p=memoryTools(root,{action:"preview"});
  assert.equal(p.counts.changed,1);
  memoryTools(root,{action:"apply",signature:p.signature});
  writeEntry(root,"新しいプロフィール","新的介绍");
  assert.equal(loadDictionary(file).entries["新しいプロフィール"].incremental,undefined);
});

test("multiple translations disagree and cannot silently replace the current draft",()=>{
  const current={entries:{"声":e("")},retired:{"声":e("声音")}};
  const p=planMemory({current,history:{entries:{"声":e("嗓音")}},engine:"mz",terms:[],
    extracted:{entries:new Map([["声",{text:"声",contexts:new Set(["map"])}]])}});
  assert.equal(p.rows[0].reason,"multiple");
  assert.equal(p.next.entries["声"].text,"");
  assert.equal(p.next.retired["声"].text,"声音");
});

test("reappearing lines retain filter protection, manual removals and exact approvals",()=>{
  const current={entries:{},retired:{"声":e("",{error:"E_CONTENT_FILTER"}),"歌":e("",{origin:"manual"}),
    "川":e("河流",{review:approvalFor("河流")})}};
  const p=planMemory({current,history:{entries:{"歌":e("歌曲")}},engine:"mz",terms:[],archiveId:"123456789abc",
    extracted:{entries:new Map(["声","歌","川"].map(text=>[text,{text,contexts:new Set(["map"])}]))}});
  assert.equal(p.next.entries["声"].error,"E_CONTENT_FILTER");
  assert.equal(p.next.entries["歌"].text,"");
  assert.equal(p.next.entries["歌"].origin,"manual");
  assert.equal(p.next.entries["川"].review,approvalFor("河流"));
  assert.deepEqual(selectPending(p.next,{skipFiltered:true}).map(i=>i.key),["歌"]);
});

test("a broken source document never turns its missing entries into removals",t=>{
  const {root,file}=game(t);
  const before=fs.readFileSync(file);
  fs.writeFileSync(path.join(root,"data","Actors.json"),"{");
  assert.throws(()=>memoryTools(root,{action:"preview"}));
  assert.deepEqual(fs.readFileSync(file),before);
});

test("selection is honored, undo restores exact bytes and later manual work blocks undo",t=>{
  const {root,source,file}=game(t);
  const before=fs.readFileSync(file);
  const p=memoryTools(root,{action:"preview",source});
  assert.deepEqual(fs.readFileSync(file),before);
  const request={action:"apply",source,signature:p.signature,skip:["アリ"]};
  const result=memoryTools(root,request);
  assert.equal(result.counts.reused,1);
  assert.equal(loadDictionary(file).entries["アリ"].text,"");
  const again=memoryTools(root,{action:"preview"});
  assert.equal(again.undoId,result.undoId);
  assert.equal(again.modified,false);
  memoryTools(root,{action:"undo",signature:result.undoId});
  assert.deepEqual(fs.readFileSync(file),before);
  const repeat=memoryTools(root,request);
  writeEntry(root,"アリア","手工修订");
  assert.throws(()=>memoryTools(root,{action:"undo",signature:repeat.undoId}),/stale/);
  assert.equal(loadDictionary(file).entries["アリア"].origin,"manual");
});

for (const item of ["source","glossary","dictionary","game"]) {
  test("memory invalidates outdated previews when changing "+item,t=>{
    const {root,file,source}=game(t);
    const {signature}=memoryTools(root,{action:"preview",source});
    if(item==="source") fs.appendFileSync(source," ");
    if(item==="dictionary") fs.appendFileSync(file," ");
    if(item==="glossary") fs.writeFileSync(path.join(root,"yakusha","glossary.json"),JSON.stringify({entries:{}}));
    if(item==="game") {
      const f=path.join(root,"data","Actors.json");
      fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace("アリア","リナ"));
    }
    const before=fs.readFileSync(file);
    assert.throws(()=>memoryTools(root,{action:"apply",signature,source}),/stale/);
    assert.deepEqual(fs.readFileSync(file),before);
  });
}

test("memory leaves only gaps for the model and reports offline reuse without text",async t=>{
  const {root,source,file}=game(t);
  const {signature}=memoryTools(root,{action:"preview",source});
  const out=memoryTools(root,{action:"apply",signature,source});
  const data=loadDictionary(file);
  const sent=[];
  await translateDictionary(data,{provider:{async complete({userPrompt}){
    const {items}=JSON.parse(userPrompt);
    sent.push(...items.map(item=>item.text));
    return JSON.stringify({translations:items.map(({i})=>({i,t:"测试中文"}))});
  }}});
  assert.equal(sent.includes("アリア"),false);
  assert.equal(sent.includes("アリ"),false);
  assert.ok(sent.length);
  assert.equal(data.entries["アリア"].origin.startsWith("memory:"),true);
  assert.equal(data.entries["プロフィール"].origin,"model");
  const dir=path.join(root,"history");
  monitorHistory(dir).recordMemory(root,out.counts,Date.now());
  const saved=monitorHistory(dir).list(root).tasks[0];
  assert.equal(saved.phase,"memory");
  assert.equal(saved.requests,0);
  assert.equal(saved.completion,2/stats(data).total);
  assert.doesNotMatch(JSON.stringify(saved),/アリア|艾莉雅|previous\.json/);
});
