import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { extractProject } from "../src/core/extract.js";
import { dictionaryPath, loadDictionary, mergeExtracted, saveDictionary, translatedOnly } from "../src/core/dict.js";
import { dialogueRows, orderDialogue, promptItems, voiceHint } from "../src/pipeline/dialogue.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { verifyDictionary } from "../src/pipeline/verify.js";
import { reviewContext } from "../src/pipeline/context-review.js";
import { planMemory } from "../src/pipeline/memory.js";
import { terminologyTools } from "../gui/term-tools.js";

function game(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-scene-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,"data"));
  const line = key=>({code:401,parameters:[key]});
  const header = name=>({code:101,parameters:["",0,0,2,name]});
  const list = [header("ミナ"),line("はい。"),line("私は行く。"),header("ユキ"),
    line("先生、待って！"),{code:111,parameters:[]},line("はい。"),header(""),line("どうぞ。")];
  const events=[null,{pages:[{list},{list:[header(""),line("あした")] }]}];
  fs.writeFileSync(path.join(root,"data","Map001.json"),JSON.stringify({events}));
  const extracted = extractProject(root);
  const entries = {};
  mergeExtracted(entries,extracted.entries.values(),"mz");
  entries["はい。"].text="是。";
  const file = dictionaryPath(root);
  saveDictionary(file,{entries});
  return {root,file,entries:loadDictionary(file).entries,extracted};
}

test("message headers bridge only consecutive boxes, never unknown commands or pages",t=>{
  const {entries}=game(t);
  const rows=dialogueRows(entries);
  assert.deepEqual(rows.map(r=>[r.index,r.group,r.speaker,r.uses]),[
    [1,1,"ミナ",2],[2,1,"ミナ",1],[4,1,"ユキ",1],[6,2,"",2],[8,2,"",1],[1,3,"",1],
  ]);
  assert.equal(rows[4].header,true);
  assert.equal(rows[0].editable,true);
});

test("VX coloured names require a real header and quoted next line, no scene writes",()=>{
  const loc=i=>"Map011.rvdata#/@events/7/@pages/0/@list/"+i+"/@parameters/0";
  const line=(...positions)=>({text:"测试",engine:"rgss",contexts:["Map011.rvdata:401"],locator:positions.map(loc)});
  const rows=dialogueRows({"「待って」":line(11,3),"\\C[4]ミナ\\C[0]":{...line(10,2),headers:[loc(2)]}});
  assert.deepEqual(rows.map(r=>[r.index,r.speaker]),[[2,"ミナ"],[3,"ミナ"],[10,""],[11,""]]);
  assert(!rows.some(row=>row.editable));
});

test("authorised lines are ordered with anonymous speakers and never leak neighbours",async t=>{
  const {entries}=game(t);
  const selectedKeys=new Set(["先生、待って！","私は行く。","どうぞ。"]);
  const requests=[];
  const result=await translateDictionary({entries},{selectedKeys,provider:{async complete({userPrompt}){
    requests.push(userPrompt);
    return JSON.stringify({translations:JSON.parse(userPrompt).items.map(({i})=>({i,t:"测试译文"}))});
  }}});
  assert.equal(result.translated,3);
  assert.equal(requests.length,1);
  assert.doesNotMatch(requests[0],/ミナ|ユキ|あした|はい。|Map001/);
  assert.deepEqual(JSON.parse(requests[0]).items,[
    {i:0,text:"私は行く。",scene:1,speaker:1},
    {i:1,text:"先生、待って！",scene:1,speaker:2},
    {i:2,text:"どうぞ。",scene:2},
  ]);
  const repeated=promptItems(orderDialogue([{key:"はい。",contexts:entries["はい。"].contexts}],entries));
  assert.deepEqual(repeated,[{i:0,text:"はい。"}]);
  const retry=promptItems([{key:"a",sequence:2,position:0},{key:"c",sequence:2,position:2}]);
  assert.deepEqual(retry.map(r=>r.scene),[1,2]);
});

test("scene edits reject stale or invalid input, isolate warnings and reset independently",t=>{
  const {root,file}=game(t);
  const scan=()=>terminologyTools(root,{action:"dialogue"});
  const {rows,version}=scan();
  const {key,loc}=rows[0];
  const change={action:"sceneText",key,loc,version,text:"あ、好。"};
  for(const text of ["   ","はい。","\\C[1]是。","是。\n是。","%1是"]) {
    assert.throws(()=>terminologyTools(root,{...change,text}),/invalid/);
  }
  assert.throws(()=>terminologyTools(root,{...change,loc:rows[1].loc}),/invalid/);
  const result=terminologyTools(root,change);
  assert.throws(()=>terminologyTools(root,change),/stale/);
  const now=loadDictionary(file);
  assert.equal(now.entries[key].text,"是。");
  assert.equal(translatedOnly(now)[key],"是。");
  assert.equal(translatedOnly(now,{scenes:true})[key].sceneText[loc],change.text);
  assert.equal(verifyDictionary(now).problems.find(p=>p.kind==="kana").sceneLocation,loc);
  const next=scan().rows.filter(r=>r.key===key);
  assert.deepEqual(next.map(r=>r.issues),[["untranslated"],[]]);
  assert.deepEqual(next.map(r=>r.text),["あ、好。","是。"]);
  terminologyTools(root,{...change,version:result.version,text:""});
  assert.equal(loadDictionary(file).entries[key].sceneText,undefined);
});

test("incremental extraction preserves only matching local positions, not external overrides",t=>{
  const {entries,extracted}=game(t);
  const key="はい。",loc=entries[key].locator[0];
  entries[key].sceneText={[loc]:"好。"};
  const plan = (current,history)=>planMemory({engine:"mz",current,history,extracted,terms:[]}).next.entries[key];
  assert.deepEqual(plan({entries}).sceneText,{[loc]:"好。"});
  assert.equal(plan({entries:{}},{entries}).sceneText,undefined);
  extracted.entries.get(key).locators.delete(loc);
  assert.equal(plan({entries}).sceneText,undefined);
  mergeExtracted(entries,extracted.entries.values(),"mz");
  assert.equal(entries[key].sceneText,undefined);
});

test("review distinguishes tentative voice cues and name collisions from confirmed aliases",()=>{
  assert.equal(voiceHint("先生、待って！","等等！"),"address");
  assert.equal(voiceHint("僕だよ","是我"),"");
  assert.equal(voiceHint("私です","是的"),"pronoun");
  const person={contexts:["Actors.json:name"],text:"米娜"};
  const entries={"ミナ":person,"みな":person};
  assert.equal(reviewContext(entries).counts.sameName,1);
  assert.equal(reviewContext(entries,[{source:"みな",owner:"ミナ",target:"米娜"}]).counts.sameName,0);
});
