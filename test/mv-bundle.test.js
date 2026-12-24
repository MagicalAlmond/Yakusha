import test from "node:test";
import { sourceProfile } from "../src/engines/language-pair.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import vm from "node:vm";
import { detectProject } from "../src/engines/registry.js";
import { bundledMvVersion, gameScript, unpackDatabase } from "../src/core/mv-bundle.js";
import { extractProject } from "../src/core/extract.js";
import { installPlugin, uninstallPlugin, backupStatus, isInstalled } from "../src/core/install.js";
import { projectState } from "../gui/project-state.js";
import { translateDictionary, validateTranslation } from "../src/pipeline/translate.js";
import { verifyDictionary } from "../src/pipeline/verify.js";
import { speakerTags, rewriteSpeakerTags } from "../src/pipeline/speaker.js";

// Synthetic literal-only LZ stream for [null,{"id":1,"name":"Scout"}].
const actor = "NoOwrgNgNgNA3gIgJYBMBEAuAjAGgEQB2AhgLYCmARAFwBEAygMYD2ArgC4BEAvgLpA";
const script = '<script type="text/javascript" src="./js/game.js"></script>';
const html = "\uFEFF<html>\r\n<body>" + script + "\r\n</body></html>\r\n";
function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-mvb-"));
  t.after(() => fs.rmSync(base, {recursive:true, force:true}));
  const root = path.join(base, "www");
  fs.mkdirSync(path.join(root,"data"),{recursive:true});
  fs.mkdirSync(path.join(root,"js"));
  const write = (name, text) => fs.writeFileSync(path.join(root, name), text);
  write("index.html",html);
  write("js/game.js",String.raw`throw Error("do not execute");
    Utils.RPGMAKER_NAME='MV'; Utils.RPGMAKER_VERSION="1.6.1";
    DataManager.loadDataFile=function(){}; DataManager.onLoad=function(){};
    text.replace(/\x1bFI/gi,"");
    Window_TitleCommand.prototype.makeCommandList=function(){
      this.addCommand("Begin","newGame",true);
      this.addCommand(this.name,"other");
    };
    Window_TitleCommand.prototype.unrelated=function(){this.addCommand("No","x")};`);
  write("data/System.json",'\uFEFF{"locale":"en_US","gameTitle":"Demo"}');
  write("data/Actors.fishwife",actor);
  write("data/Other.fishwife",actor);
  write("data/Map001.json",'{"displayName":"Field","events":[]}');
  const found = detectProject(base);
  assert.ok(found.ok);
  return {...found, root, base, write};
}

test("bundled MV recognizes only one synchronous, versioned MV entry", t => {
  const {root,write,project,adapter} = fixture(t);
  assert.equal(project.bundled,true);
  assert.equal(project.version,"1.6.1");
  assert.equal(project.pluginsFile,null);
  assert.equal(adapter.id,"mv");
  assert.equal(gameScript("<!--"+script+"-->"+script),script.length*2+7);
  for (const page of [script+script,script.replace("script ","script defer "),script.replace("text/javascript","module"),
      script.replace("text/javascript","application/json"),
      '<script data-src="js/game.js"></script>',"<!--"+script+"-->"]) assert.equal(gameScript(page),null);
  write("js/plugins.js","var $plugins=[];");
  assert.equal(bundledMvVersion(root),null);
  fs.unlinkSync(path.join(root,"js/plugins.js"));
  write("js/game.js","DataManager.loadDataFile();");
  assert.equal(bundledMvVersion(root),null);
});

test("packed database and static command captions have stable logical locations", t => {
  const {project,adapter,root,write} = fixture(t);
  const scan = adapter.scan(project);
  assert.equal(scan.sourceLanguage,"en");
  assert.equal(scan.dataFiles,3);
  assert.equal(scan.encodings["lz-string"],1);
  const data = extractProject(root);
  assert.ok(data.entries.get("Scout").contexts.has("Actors.json:name"));
  assert.ok(data.entries.get("Begin").locators.has("js/game.js#/Window_TitleCommand/makeCommandList/newGame"));
  assert.ok(!data.entries.has("No"));
  assert.ok(adapter.extract(project).added > 0);
  assert.equal(adapter.extract(project).added,0);
  write("data/Actors.fishwife",actor.slice(0,-6));
  assert.deepEqual(adapter.scan(project).undecodable,["Actors.fishwife"]);
  for (const value of ["","!", "A", "AAAAAA", "A".repeat(16*1024*1024+1)]) assert.throws(()=>unpackDatabase(value));
});

test("style switches are fixed-width only for bundles advertising the matching expansion", t => {
  const {adapter} = fixture(t);
  const grammar = adapter.profile.grammar;
  assert.deepEqual(grammar.controlCodes("\\fiRun\\fi\\fbHello"),["\\fi","\\fi","\\fbHello"]);
  assert.equal(grammar.visibleText("\\fiRun\\fi"),"Run");
  assert.deepEqual(grammar.controlCodes("\\C[8]Go"),["\\C[8]"]);
});

const plateA = "\\nc<\\fs[18]Alice>\\bustA[10, 5]";
const plateB = "\\nc<Alice>\\bustA[10,7]";
const plateC = "\\nc<Alice>\\bustA[20,1]";
const entry = () => ({engine:"mv", contexts:["Map001.json:401"],text:""});
test("English MV name plates translate once per selected name, keeping every portrait and font local", async t => {
  const {adapter} = fixture(t);
  const entries = {[plateA]:entry(),[plateB]:entry(),[plateC]:entry()};
  const requests = [];
  const provider = {async complete({userPrompt}) {
    requests.push(JSON.parse(userPrompt).items);
    return JSON.stringify({translations:[{i:0,t:"艾丽丝"}]});
  }};
  const opts = {provider,profile:adapter.profile,sourceLanguage:"en",prioritizeTerms:true,maxColumns:6};
  const result = await translateDictionary({entries},{...opts,selectedKeys:new Set([plateA,plateB])});
  assert.equal(result.translated,2);
  assert.deepEqual(requests,[[{i:0,text:"Alice"}]]);
  for (const k of [plateA,plateB]) assert.equal(entries[k].text,k.replace("Alice","艾丽丝"));
  assert.equal(entries[plateC].text,"");
  await translateDictionary({entries},{...opts,glossary:{Alice:"爱丽丝"}});
  assert.equal(entries[plateC].text,plateC.replace("Alice","爱丽丝"));
  assert.equal(requests.length,1);
  assert.deepEqual(speakerTags(plateA),["Alice"]);
  assert.equal(rewriteSpeakerTags(plateA,()=>"艾丽丝"),entries[plateA].text);
  assert.deepEqual(speakerTags("<Alice>"),[]);
  assert.deepEqual(speakerTags("\\nc<\\V[2]>"),[]);
});

test("bundled MV keeps dynamic names local and reuses only unambiguous translated poses on resume", async t => {
  const {adapter} = fixture(t);
  const dynamic = "\\nc<\\cname>";
  const unknown = "\\nc<???>\\bustA[3,4]";
  const double = "\\nc<Alice>\\bustA[1]\\bustA[5, 2]";
  const entries = {[dynamic]:entry(),[unknown]:entry(),[double]:entry(),[plateA]:{...entry(),text:plateA.replace("Alice","小明")}};
  let calls = 0;
  const provider = {async complete(){calls++;return JSON.stringify({translations:[{i:0,t:"小红"}]});}};
  const opts = {provider,profile:adapter.profile,sourceLanguage:"en",prioritizeTerms:true};
  const result = await translateDictionary({entries},opts);
  assert.equal(result.translated,3);
  assert.equal(calls,0);
  assert.equal(entries[dynamic].text,dynamic);
  assert.equal(entries[unknown].text,unknown);
  assert.equal(entries[double].text,double.replace("Alice","小明"));
  assert.equal(validateTranslation(dynamic,"\\nc\\cname",opts).ok,false);
  entries[plateB]={...entry(),text:plateB.replace("Alice","小蓝")};
  entries[plateC]=entry();
  await translateDictionary({entries},opts);
  assert.equal(calls,1);
  assert.equal(entries[plateC].text,plateC.replace("Alice","小红"));
});

test("local bundled retries give each rejected line its own code list and omit accepted lines", async t => {
  const {adapter} = fixture(t);
  const first = "Hi \\cname!", second = "Come on!", third = "Follow the path.";
  const entries = {[first]:entry(),[second]:entry(),[third]:entry()};
  const prompts = [];
  const provider = {strata:true, async complete({systemPrompt,userPrompt}) {
    const items = JSON.parse(userPrompt).items;
    const retry = prompts.length > 0;
    prompts.push({systemPrompt,items});
    return JSON.stringify({translations:items.map(({i,text})=>({i,t:
      text === third ? "沿着路走。" : retry ? (text.includes("%1") ? "你好%1！" : "快来！") :
        text === first ? "快来！" : "你好\\cname！"
    }))});
  }};
  const result = await translateDictionary({entries},{provider,profile:adapter.profile,sourceLanguage:"en"});
  assert.equal(result.translated,3);
  assert.equal(prompts.length,2);
  assert.deepEqual(prompts[1].items.map(i=>i.text).sort(),["Hi %1!",second].sort());
  const codes = prompts[1].items.map(i=>i.text==="Hi %1!" ? ["%1"] : []);
  assert.ok(prompts[1].systemPrompt.includes(JSON.stringify(codes)));
  assert.equal(entries[first].text,"你好\\cname！");
});

test("MV protected retries reject reordered, missing or additional slots and preserve literal numbers", async t => {
  const {adapter} = fixture(t);
  for (const target of ["%2你好%1", "%1你好", "%1你好%2%3", "%1你好%2"]) {
    const key = "\\fiHello\\fi";
    const entries = {[key]:entry()};
    let tries = 0;
    const provider = {strata:true, async complete({userPrompt}) {
      if (tries++) assert.equal(JSON.parse(userPrompt).items[0].text,"%1Hello%2");
      return JSON.stringify({translations:[{i:0,t:tries===1?"你好":target}]});
    }};
    await translateDictionary({entries},{provider,profile:adapter.profile,sourceLanguage:"en"});
    assert.equal(entries[key].text,target === "%1你好%2" ? "\\fi你好\\fi" : "");
  }
  const key = "Raise \\C[3]140%\\C[0]";
  const entries = {[key]:entry()};
  const inputs = [];
  const provider = {strata:true, async complete({userPrompt}) {
    inputs.push(JSON.parse(userPrompt).items[0].text);
    return JSON.stringify({translations:[{i:0,t:"提升"}]});
  }};
  await translateDictionary({entries},{provider,profile:adapter.profile,sourceLanguage:"en"});
  assert.deepEqual(inputs,[key,key]);
  assert.equal(entries[key].text,"");
});

test("English terms match independent words in both prompts and review", async t => {
  const {adapter} = fixture(t);
  const entries = {"Annex":entry(),"Annex / Ann's home":entry()};
  const glossary = {Ann:"安妮", nex:"误报"};
  const requests = [];
  const provider = {async complete({systemPrompt,userPrompt}) {
    requests.push([JSON.parse(userPrompt).items[0].text,systemPrompt]);
    return JSON.stringify({translations:[{i:0,t:"附楼住宅"}]});
  }};
  const opts = {profile:adapter.profile,sourceLanguage:"en",glossary};
  await translateDictionary({entries},{...opts,provider,batchSize:1});
  assert.equal(requests.length,2);
  for (const [source, prompt] of requests) {
    assert.equal(prompt.includes("安妮"),source.includes("/"));
    assert.ok(!prompt.includes("误报"));
  }
  const audit = verifyDictionary({entries},opts);
  assert.deepEqual(audit.problems.filter(p=>p.kind==="term").map(p=>p.key),["Annex / Ann's home"]);
});

test("an English line cannot be reduced to punctuation behind intact controls", t => {
  const {adapter} = fixture(t);
  const opts = {profile:sourceProfile(adapter.profile,"en")};
  assert.equal(validateTranslation("\\fiWait...\\fi","\\fi……\\fi",opts).ok,false);
  assert.equal(validateTranslation("\\fiWait...\\fi","\\fi等等……\\fi",opts).ok,true);
  assert.equal(validateTranslation("...","……",opts).ok,true);
  const audit = verifyDictionary({entries:{"Wait...":{text:"……"}}},{...opts,sourceLanguage:"en"});
  assert.ok(audit.problems.some(p=>p.kind==="no-text" && p.severity==="error"));
});

test("missing or malformed plates and changed numeric arguments cannot be accepted", async t => {
  const {adapter} = fixture(t);
  const opts = {profile:adapter.profile,sourceLanguage:"en"};
  for (const bad of [plateA.replace("10, 5","10, 6"),plateA.replace(">",""),plateA.replace("18","20")]) {
    assert.equal(validateTranslation(plateA,bad,opts).ok,false);
    const audit = verifyDictionary({entries:{[plateA]:{...entry(),text:bad}}},opts);
    assert.ok(audit.problems.some(p=>p.kind==="codes"));
  }
  assert.equal(validateTranslation("A\\move[1,2]","甲\\move[1,3]",opts).ok,false);
  const entries = {[plateA]:entry(),[plateB]:entry()};
  const provider = {async complete(){throw new Error("offline");}};
  const result = await translateDictionary({entries},{...opts,provider});
  assert.equal(result.failed,2);
  assert.ok(Object.values(entries).every(e=>!e.text && e.error==="E_REQUEST_FAILED"));
});

test("HTML install, reinstall, dry runs, GUI diagnostics and byte exact uninstall", t => {
  const {project,root,adapter} = fixture(t);
  const read = () => fs.readFileSync(project.indexPath,"utf8");
  const preview = installPlugin(project,{dryRun:true});
  assert.equal(read(),html);
  assert.ok(!fs.existsSync(preview.pluginPath));
  assert.ok(!fs.existsSync(preview.backupPath));
  const a = installPlugin(project);
  assert.ok(isInstalled(project).registered);
  assert.ok(projectState(root,"mv").installed);
  assert.match(adapter.diagnostics(project).install.message,/index.html/);
  assert.equal(fs.readFileSync(a.backupPath,"utf8"),html);
  const patched = read();
  assert.ok(patched.indexOf("YAKUSHA_Translator.js") > patched.indexOf(script));
  assert.equal(installPlugin(project).createdBackup,false);
  assert.equal(read(),patched);
  assert.equal(backupStatus(project).stale,false);
  assert.ok(uninstallPlugin(project,{dryRun:true}).restored);
  assert.equal(read(),patched);
  assert.ok(uninstallPlugin(project).restored);
  assert.equal(read(),html);
  assert.ok(!fs.existsSync(a.pluginPath) && !fs.existsSync(a.backupPath));
  assert.equal(uninstallPlugin(project).removed,false);
});

test("HTML rollback preserves later edits and refuses foreign files or outside paths", t => {
  const {project,root,base,write} = fixture(t);
  assert.throws(()=>installPlugin({...project,pluginDir:base}),{code:"E_IO"});
  fs.mkdirSync(project.pluginDir);
  write("js/plugins/YAKUSHA_Translator.js","foreign");
  assert.throws(()=>installPlugin(project),/not managed/);
  assert.throws(()=>uninstallPlugin(project),/not managed/);
  fs.unlinkSync(path.join(project.pluginDir,"YAKUSHA_Translator.js"));
  const a = installPlugin(project);
  const page = fs.readFileSync(project.indexPath,"utf8");
  write("index.html",page.replace('data-yakusha-mv="1"','data-yakusha-mv="2"'));
  assert.throws(()=>uninstallPlugin(project),/conflicting/);
  write("index.html",page+"<!-- update -->");
  assert.equal(backupStatus(project).stale,true);
  assert.equal(uninstallPlugin(project).keptBackup,a.backupPath);
  assert.equal(fs.readFileSync(project.indexPath,"utf8"),html+"<!-- update -->");
  assert.equal(fs.readFileSync(a.backupPath,"utf8"),html);
  assert.ok(!fs.existsSync(path.join(root,"js/plugins.js")));
});

test("a missing backup or unreadable entry never triggers a destructive repair", t => {
  const {project,write} = fixture(t);
  const a = installPlugin(project);
  const installed = fs.readFileSync(project.indexPath);
  fs.unlinkSync(a.backupPath);
  assert.throws(()=>installPlugin(project),/missing/);
  assert.deepEqual(fs.readFileSync(project.indexPath),installed);
  assert.equal(uninstallPlugin(project).restored,false);
  assert.equal(fs.readFileSync(project.indexPath,"utf8"),html);
  write("index.html",Buffer.concat([Buffer.from(html),Buffer.from([255])]));
  assert.throws(()=>installPlugin(project),/UTF-8/);
  assert.ok(!fs.existsSync(a.pluginPath) && !fs.existsSync(a.backupPath));
});

test("bundle runtime respects boot order, exact caption, symbol, selection and fallback drawing", t => {
  const {project} = fixture(t);
  const a = installPlugin(project,{embed:{Begin:"出发",Scout:"侦察员","\\fiRun\\fi":"\\fi跑\\fi",
    [plateA]:plateA.replace("Alice","艾丽丝").replace("10, 5","99, 5"),[plateB]:plateB.replace("Alice","艾丽丝")}});
  class Window_Command {
    addCommand(...args) {this.args=args;return 42;}
  }
  class Window_TitleCommand extends Window_Command {
    drawCom() {}
    drawItem(){this.original=true;}
    itemRectForText(){return {x:3,y:4,width:50};}
    index(){return 0;}
    systemColor(){return "gold";}
    changeTextColor(v){this.contents.textColor=v;}
    isCommandEnabled(){return true;}
    changePaintOpacity(){this.contents.paintOpacity=255;}
    drawText(...args){this.drawn=args;}
  }
  const actors = [null,{name:"Scout"}];
  class Scene_Boot {terminate(){assert.equal(actors[1].name,"Scout");}}
  const DataManager = {loadDataFile(){},onLoad(){}};
  const window = {$dataActors:actors};
  vm.runInNewContext(fs.readFileSync(a.pluginPath,"utf8"),{window,DataManager,Window_Command,Window_TitleCommand,Scene_Boot,console});
  DataManager.loadDataFile("$dataActors","Actors.json");
  DataManager.onLoad(actors);
  new Scene_Boot().terminate();
  assert.equal(actors[1].name,"侦察员");
  assert.equal(window.__YAKUSHA.translate("\\fiRun\\fi"),"\\fi跑\\fi");
  assert.equal(window.__YAKUSHA.translate(plateA),plateA);
  assert.equal(window.__YAKUSHA.translate(plateB),plateB.replace("Alice","艾丽丝"));
  const title = new Window_TitleCommand();
  assert.equal(title.addCommand("Begin","newGame",false,77),42);
  assert.deepEqual(title.args,["出发","newGame",false,77]);
  title._comBitmap={};
  title.contents={textColor:"white",paintOpacity:127};
  title._list=[{name:"出发",symbol:"newGame"},{name:"Other",symbol:"other"}];
  title.drawItem(0);
  assert.deepEqual(title.drawn,["出发",3,4,50,"center"]);
  assert.deepEqual(title.contents,{textColor:"white",paintOpacity:127});
  title.drawItem(1);
  assert.ok(title.original);
  title.addCommand("Begin","other");
  assert.equal(title.args[0],"Begin");
  const other = new Window_Command();
  other.addCommand("Begin","newGame");
  assert.equal(other.args[0],"Begin");
});
