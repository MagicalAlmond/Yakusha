import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { openProject } from "../src/core/mzproject.js";
import { extractProject } from "../src/core/extract.js";
import { installPlugin, PLUGIN_NAME, uninstallPlugin, renderPlugin, isInstalled } from "../src/core/install.js";
import { readPluginsFile, serialisePluginsJs } from "../src/core/pluginsfile.js";
import { extractIntoDictionary, scanProject } from "../src/engines/rm/base.js";
import { rmDiagnostics } from "../src/engines/rm/diagnostics.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { verifyDictionary } from "../src/pipeline/verify.js";
import { writeEntry } from "../gui/dictionary.js";
import { dictionaryPath, saveDictionary, loadDictionary } from "../src/core/dict.js";
import { POPUP, isSafePluginParamValue, approvedPluginFields, pluginCandidateSummary } from "../src/core/popups.js";
import { runCommand } from "../src/cli/runner.js";

const source = String.raw`\I[_icon]_nameを\C[4]_num個入手！\n_desc1`;
const target = String.raw`获得\I[_icon]_name × \C[4]_num！\n_desc1`;
const contexts = ["plugins.js:GetInformation:Get Item Text Num"];
const params = {
  "Get Item Text Num":source, "Lost Item Text Num":"消費 _name × _num",
  "Get Item Text":"入手 _name", "Lost Item Text":"紛失 _name",
  "Get Gold Text":"収入 _num", "Lost Gold Text":"支出 _num",
  "Gold Icon Index":"25", "Get Skill Text":"別の文字列", "Script":"never()",
};
const plugin = {name:"GetInformation", status:true, parameters:params};
const other = {name:"Other", status:true, parameters:{"Get Gold Text":"not a game string"}};

function project(t, plugins, engine = "mv") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-popup-"));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  fs.cpSync(fileURLToPath(new URL("./fixtures/mini-" + engine, import.meta.url)), root, {recursive:true});
  const game = openProject(root);
  fs.writeFileSync(game.pluginsFile, serialisePluginsJs(plugins));
  return game;
}

test("MV menu whitelist ignores disabled plugins and internal parameter values", t => {
  const game = project(t, [
    {name:"autobattle",status:true,parameters:{"Auto Attack Text Party":"自動戦闘",Command:"触れない"}},
    {name:"AlchemySystem",status:false,parameters:{TargetItemText:"調合先"}},
  ]);
  const data = extractProject(game.root);
  assert.ok(data.entries.has("自動戦闘"));
  assert.equal(data.entries.has("触れない"),false);
  assert.equal(data.entries.has("調合先"),false);
});

test("MZ quest menu preserves JSON layers and IDs and limits custom drawing to known quest fields", t => {
  const detail = "北の森\n\n橋を渡る";
  const quest = {QuestName:"遠い町",QuestLocation:"北の森",QuestDetail:JSON.stringify(detail),
    SwitchID:"5", QuestCompleteSwitch:"8",Script:"不明"};
  const rows = [JSON.stringify(quest), "malformed", JSON.stringify({...quest,QuestDetail:'"broken'})];
  const game = project(t, [other,{name:"QuestListMenu_v9",status:true,
    parameters:{QuestList:JSON.stringify(rows),MenuCommandName:"依頼"}}], "mz");
  const folder = path.join(game.root,"js","plugins");
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,"QuestListMenu_v9.js"),[
    "throw Error('never execute');", "class Window_QuestDetail extends Window_Base {",
    "  /*", '  this.drawText("注釈", 0, 0, this.contents.width);', "  */",
    '  this.drawText("未登録", 0, 0, this.contents.width);',
    '  this.drawText("場所：" + location, 0, y, this.contents.width);',
    '  this.drawText("依頼：" + name, 0, y, this.contents.width);',
    '  this.drawText("他所" + unknown, 0, y, this.contents.width);', "}",
    'this.drawText("別の窓", 0, 0, this.contents.width);',
  ].join("\n"));
  const data = extractProject(game.root);
  const embed = {"遠い町":"远方的小镇","北の森":"北方森林",[detail]:"北方森林\n\n过桥",
    "未登録":"暂无任务","場所：":"地点：","依頼：":"任务：","依頼":"任务"};
  for (const key of Object.keys(embed)) assert.ok(data.entries.has(key), key);
  for (const key of ["不明","注釈","他所","別の窓",'"broken']) assert.equal(data.entries.has(key),false);
  assert.equal(data.entries.get("遠い町").locators.size,2);
  const original = fs.readFileSync(game.pluginsFile);
  const {pluginPath} = installPlugin(game,{embed});
  const legacy = readPluginsFile(game.pluginsFile);
  delete legacy.find(p=>p.name===PLUGIN_NAME).parameters.questHeaders;
  fs.writeFileSync(game.pluginsFile,serialisePluginsJs(legacy));
  installPlugin(game,{embed});
  assert.deepEqual(extractProject(game.root).entries.get(detail).locators,data.entries.get(detail).locators);
  const plugins = readPluginsFile(game.pluginsFile);
  assert.deepEqual(plugins.map(p=>p.name), ["Other",PLUGIN_NAME,"QuestListMenu_v9"]);
  const table = new Map(plugins.map(p=>[p.name,p.parameters]));
  class Window_Base { drawText(value){ return value; } }
  class Window_QuestDetail extends Window_Base {}
  vm.runInNewContext(fs.readFileSync(pluginPath,"utf8"),{window:{},Utils:{RPGMAKER_NAME:"MZ"},Window_Base,
    PluginManager:{parameters:name=>table.get(name),setParameters:(name,value)=>table.set(name,value)}});
  const cached = table.get("QuestListMenu_v9");
  const translated = JSON.parse(cached.QuestList);
  assert.equal(cached.MenuCommandName,"任务");
  assert.deepEqual(JSON.parse(translated[0]),{...quest,QuestName:"远方的小镇",QuestLocation:"北方森林",
    QuestDetail:JSON.stringify(embed[detail])});
  assert.equal(translated[1],"malformed");
  assert.equal(JSON.parse(translated[2]).QuestDetail,'"broken');
  const win = new Window_QuestDetail();
  assert.equal(win.drawText("未登録"), "暂无任务");
  assert.equal(win.drawText("場所：北方森林"), "地点：北方森林");
  assert.equal(win.drawText("依頼：远方的小镇"), "任务：远方的小镇");
  assert.equal(win.drawText("場所：未知"), "場所：未知");
  assert.equal(new Window_Base().drawText("未登録"), "未登録");
  uninstallPlugin(game);
  assert.deepEqual(fs.readFileSync(game.pluginsFile),original);
});

test("MV scans only enabled GetInformation reward templates, with precise locations", t => {
  const game = project(t, [other,plugin]);
  const result = extractProject(game.root);
  assert.equal(scanProject(game).perFile["plugins.js"], 6);
  assert.deepEqual([...result.entries.get(source).contexts], contexts);
  assert.deepEqual([...result.entries.get(source).locators], ["plugins.js#/1/parameters/Get Item Text Num"]);
  for (const key of ["別の文字列","25","never()","not a game string"]) assert.equal(result.entries.has(key),false);
  extractIntoDictionary(game);
  assert.throws(() => writeEntry(game.root,source,target.replace("_num","")), {code:"E_POPUP_TOKENS"});
  writeEntry(game.root,source,target);
  assert.equal(extractIntoDictionary(game).added,0);
  assert.equal(extractIntoDictionary(game).translated,1);
});

test("MV ignores disabled plugins, non-text parameters and executable manifests, MZ stays unchanged", t => {
  const inactive = project(t,[{...plugin,status:false}]);
  assert.equal(extractProject(inactive.root).perFile["plugins.js"],undefined);
  const game = project(t,[{...plugin,parameters:{
    "Get Item Text":"null","Get Gold Text":"", "Lost Gold Text":"_se[effect]音",
    "Lost Item Text":'{"script":"code"}',"Lost Item Text Num":42,
  }}]);
  assert.equal(extractProject(game.root).perFile["plugins.js"],undefined);
  fs.writeFileSync(game.pluginsFile, "var $plugins = [require('fs').readFileSync('never')];");
  assert.deepEqual(extractProject(game.root).undecodable, ["plugins.js"]);
  assert.equal(extractProject(project(t,[plugin],"mz").root).perFile["plugins.js"],undefined);
});

test("MV validates the ordered popup tokens before accepting a reply, without hard wrapping",async () => {
  const dict = {entries:{[source]:{text:"",contexts}}};
  const prompts = [];
  const provider = {async complete(request) {
    prompts.push(request.systemPrompt);
    return JSON.stringify({translations:[{i:0,t:prompts.length === 1 ? target.replace("_num","") : target}]});
  }};
  const result = await translateDictionary(dict,{provider, maxColumns:4});
  assert.equal(prompts.length,2);
  assert.match(prompts[0], /_icon.*_num/);
  assert.equal(result.translated,1);
  assert.equal(dict.entries[source].text,target);
  assert.equal((await translateDictionary(dict,{provider,maxColumns:4,rewrapExisting:true})).rewrapped,0);
  assert.equal(verifyDictionary(dict).errors,0);
});

test("MV rejects corrupt glossary and imported popup fields even when ordinary codes match",async () => {
  for (const bad of [target.replace("_name",""),target.replace("[_icon]","_icon"),
      target.replace("_desc1","_desc2"),target.replace("\\C[4]_num","_num\\C[4]"),
      target + "_num", "_se[sound]" + target, target.replace("\\n","\n")]) {
    const dict = {entries:{[source]:{text:"",contexts}}};
    const result = await translateDictionary(dict,{provider:{complete:assert.fail},glossaryOnly:true,glossary:{[source]:bad}});
    assert.equal(result.translated,0);
    dict.entries[source].text = bad;
    assert.equal(verifyDictionary(dict).counts.slots,1);
  }
  const ordinary = {entries:{"file_name":{text:"文件名",contexts:["Items.json:name"]}}};
  assert.equal(verifyDictionary(ordinary).errors,0);
});

test("reinstall repairs legacy popup load order without disturbing the plugin list backup",t => {
  const game = project(t,[other,plugin]);
  const original = fs.readFileSync(game.pluginsFile);
  installPlugin(game);
  const plugins = readPluginsFile(game.pluginsFile);
  plugins.push(plugins.splice(1,1)[0]);
  fs.writeFileSync(game.pluginsFile,serialisePluginsJs(plugins));
  const needsUpdate = () => rmDiagnostics(game).checks.some(c=>c.id === "popup-order" && c.level === "warn");
  assert.equal(needsUpdate(),true);
  installPlugin(game);
  assert.equal(needsUpdate(),false);
  uninstallPlugin(game);
  assert.deepEqual(fs.readFileSync(game.pluginsFile),original);
});

test("installed MV script translates before caching and leaves other parameters and original files intact",t => {
  const game = project(t,[other,plugin,{name:"Last",status:true,parameters:{}}]);
  const original = fs.readFileSync(game.pluginsFile);
  const embed = {[source]:target, "収入 _num":"收入 _num", "支出 _num":"丢失", "25":"99", "別の文字列":"ignored"};
  installPlugin(game,{embed});
  const {pluginPath,staleBackup} = installPlugin(game,{embed});
  assert.equal(staleBackup,false);
  const plugins = readPluginsFile(game.pluginsFile);
  assert.deepEqual(plugins.map(p=>p.name),["Other",PLUGIN_NAME,"GetInformation","Last"]);
  const table = new Map(plugins.map(p=>[p.name,p.parameters]));
  const context = {
    window:{}, Utils:{RPGMAKER_NAME:"MV"},
    PluginManager:{parameters:name=>table.get(name), setParameters:(name,value)=>table.set(name,value)},
  };
  let cached;
  for (const p of plugins) {
    if (p.name === PLUGIN_NAME) vm.runInNewContext(fs.readFileSync(pluginPath,"utf8"),context);
    if (p.name === plugin.name) cached = table.get(p.name);
  }
  assert.equal(cached["Get Item Text Num"],target);
  assert.equal(cached["Get Gold Text"],"收入 _num");
  assert.equal(cached["Lost Gold Text"],"支出 _num");
  assert.equal(cached["Gold Icon Index"],"25");
  assert.equal(cached["Get Skill Text"],params["Get Skill Text"]);
  assert.deepEqual(plugins[2].parameters,params);
  assert.equal(uninstallPlugin(game).restored,true);
  assert.deepEqual(fs.readFileSync(game.pluginsFile),original);
});

for (const engine of ["mv","mz"]) test(engine+" extracts bounded visible candidates from enabled third-party plugin params",t=>{
  const safe = {
    "Menu Caption":"メニュー",
    "Help Text":"ようこそ",
    "Bad Path":"data/icon.png",
    "Bad Url":"https://example.com/help",
    "Bad Json":'{"label":"メニュー"}',
    "Nested JSON":'[{"label":"依頼"}]',
    "Bad Tokens":"\\C[4]色付き",
    "Bad Switch":"true",
    "Bad Numeric":"42",
    "Bad Long":"あ".repeat(121),
    "Bad Color Text":"赤い文字",
    "Bad Script Text":"コード",
    "Bad English":"not a game string",
    "Message":"",
  };
  const game=project(t,[
    {name:"SafeMenu",status:true,parameters:safe},
    {name:"DisabledMenu",status:false,parameters:{"Menu Caption":"無効な表示"}},
    {name:"GetInformation",status:true,parameters:params},
    {name:"YAKUSHA_Translator",status:true,parameters:{"Menu Caption":"自身"}},
  ],engine);
  const data=extractProject(game.root);
  const caption=data.entries.get("メニュー");
  assert.ok(caption,engine);
  assert.deepEqual([...caption.contexts],["plugins.js:SafeMenu:Menu Caption"]);
  assert.deepEqual([...caption.locators],["plugins.js#/0/parameters/Menu Caption"]);
  assert.deepEqual([...data.entries.get("ようこそ").contexts],["plugins.js:SafeMenu:Help Text"]);
  for (const bad of ["data/icon.png","https://example.com/help",'{"label":"メニュー"}',
    '[{"label":"依頼"}]',"\\C[4]色付き","true","42","あ".repeat(121),"赤い文字",
    "コード","not a game string","無効な表示","自身"]) {
    assert.equal(data.entries.has(bad),false,engine+" "+bad);
  }
  // Curated plugins keep their original contexts and are not duplicated by the
  // generic candidate scanner.
  if (engine==="mv") {
    assert.deepEqual([...data.entries.get(source).contexts],contexts);
    assert.equal(data.entries.get(source).locators.size,1);
  }
  assert.equal(isSafePluginParamValue("メニュー"),true);
  assert.equal(isSafePluginParamValue('{"a":"メニュー"}'),false);
  assert.equal(isSafePluginParamValue("メニュー\\n続き"),false);
});

test("third-party plugin candidate extraction respects per-plugin and total limits",t=>{
  const many=Object.fromEntries(Array.from({length:30},(_,i)=>["Field"+i,"設定"+i]));
  const game=project(t,[{name:"Many",status:true,parameters:many}]);
  const data=extractProject(game.root);
  const hits=[...data.entries.values()].filter(entry=>[...entry.contexts].some(c=>c.startsWith("plugins.js:Many:")));
  assert.equal(hits.length,POPUP.candidate.maxFieldsPerPlugin);
});

test("translated dictionary entries approve only explicit plugin fields and runtime preserves other params",t=>{
  const pluginsList=[
    {name:"SafeMenu",status:true,parameters:{"Menu Caption":"メニュー","Help Text":"ようこそ","Switch":"on"}},
    {name:"OtherMenu",status:true,parameters:{"Menu Caption":"開始"}},
    {name:"DisabledMenu",status:false,parameters:{"Menu Caption":"無効"}},
  ];
  const game=project(t,pluginsList,"mz");
  const original=fs.readFileSync(game.pluginsFile);
  const extracted=extractProject(game.root).entries;
  saveDictionary(dictionaryPath(game.root),{game:"fixture",entries:{
    "メニュー":{text:"菜单",contexts:[...extracted.get("メニュー").contexts]},
    "開始":{text:"开始",contexts:[...extracted.get("開始").contexts]},
    "ようこそ":{text:"",contexts:[...extracted.get("ようこそ").contexts]},
  }});
  const {pluginPath}=installPlugin(game);
  const rules=JSON.parse(fs.readFileSync(pluginPath,"utf8").match(/const RULES = (\{.*?\});\n/)[1]);
  assert.deepEqual(rules.pluginFields,[
    {plugin:"OtherMenu",field:"Menu Caption",source:"開始"},
    {plugin:"SafeMenu",field:"Menu Caption",source:"メニュー"},
  ]);
  assert.deepEqual(approvedPluginFields(readPluginsFile(game.pluginsFile),
    {entries:{"メニュー":{text:"菜单",contexts:["plugins.js:SafeMenu:Menu Caption"]}}},"mz"),
    [{plugin:"SafeMenu",field:"Menu Caption",source:"メニュー"}]);
  const plugins=readPluginsFile(game.pluginsFile);
  assert.deepEqual(plugins.map(p=>p.name),[PLUGIN_NAME,"SafeMenu","OtherMenu","DisabledMenu"]);
  const table=new Map(plugins.map(p=>[p.name,p.parameters]));
  const runtime=renderPlugin({embed:{"メニュー":"菜单","開始":"开始","ようこそ":""},pluginFields:rules.pluginFields});
  vm.runInNewContext(runtime,{
    window:{},Utils:{RPGMAKER_NAME:"MZ"},$plugins:plugins,
    DataManager:{onXhrLoad(){}},
    PluginManager:{parameters:name=>table.get(name),setParameters:(name,value)=>table.set(name,value)},
  });
  assert.equal(table.get("SafeMenu")["Menu Caption"],"菜单");
  assert.equal(table.get("SafeMenu")["Help Text"],"ようこそ");
  assert.equal(table.get("SafeMenu")["Switch"],"on");
  assert.equal(table.get("OtherMenu")["Menu Caption"],"开始");
  assert.equal(table.get("DisabledMenu")["Menu Caption"],"無効");
  assert.equal(uninstallPlugin(game).restored,true);
  assert.deepEqual(fs.readFileSync(game.pluginsFile),original);
});

test("invalid dictionary targets and missing dictionaries never change approved plugin params",t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{"Menu Caption":"メニュー","Help Text":"ようこそ"}}],"mz");
  const extracted=extractProject(game.root).entries;
  saveDictionary(dictionaryPath(game.root),{game:"fixture",entries:{
    "メニュー":{text:"菜单 %1",contexts:[...extracted.get("メニュー").contexts]},
    "ようこそ":{text:"欢迎\n continuation",contexts:[...extracted.get("ようこそ").contexts]},
  }});
  const {pluginPath}=installPlugin(game);
  const rules=JSON.parse(fs.readFileSync(pluginPath,"utf8").match(/const RULES = (\{.*?\});\n/)[1]);
  assert.equal(rules.pluginFields,undefined);
  // Even when an explicit approval list is embedded, runtime re-checks the
  // target and skips unsafe or token-mismatched translations.
  const forced=fs.readFileSync(game.pluginsFile,"utf8");
  assert.ok(forced.includes(PLUGIN_NAME));
  const source=renderPlugin({embed:{"メニュー":"菜单 %1","ようこそ":"欢迎\n continuation"},
    pluginFields:[{plugin:"SafeMenu",field:"Menu Caption"},{plugin:"SafeMenu",field:"Help Text"}]});
  const table=new Map([[ "SafeMenu",{ "Menu Caption":"メニュー","Help Text":"ようこそ","Switch":"on" }]]);
  vm.runInNewContext(source,{
    window:{},Utils:{RPGMAKER_NAME:"MZ"},$plugins:[{name:"SafeMenu",status:true}],
    DataManager:{onXhrLoad(){}},
    PluginManager:{parameters:name=>table.get(name),setParameters:(name,value)=>table.set(name,value)},
  });
  assert.equal(table.get("SafeMenu")["Menu Caption"],"メニュー");
  assert.equal(table.get("SafeMenu")["Help Text"],"ようこそ");
  assert.equal(table.get("SafeMenu")["Switch"],"on");
});

test("status surfaces plugin parameter candidates with translated, pending and approved state",async t=>{
  const game=project(t,[
    {name:"SafeMenu",status:true,parameters:{"Caption":"メニュー","Help":"ようこそ","Nested":'[{"label":"依頼"}]'}},
    {name:"Bilingual",status:true,parameters:{"Japanese":"設定","English":"Settings"}},
  ],"mz");
  const extracted=extractProject(game.root).entries;
  saveDictionary(dictionaryPath(game.root),{game:"fixture",entries:{
    "メニュー":{text:"菜单",contexts:[...extracted.get("メニュー").contexts]},
    "設定":{text:"设置",contexts:[...extracted.get("設定").contexts]},
    "ようこそ":{text:"",contexts:[...extracted.get("ようこそ").contexts]},
  }});
  const lines=[];
  const result=await runCommand("status",[game.root],{sink:{out:line=>lines.push(line),warn:()=>{}}});
  const c=result.payload.pluginCandidates;
  assert.equal(c.total,3);
  assert.equal(c.translated,2);
  assert.equal(c.pending,1);
  assert.equal(c.approved,2);
  assert.equal(c.needsReinstall,false);
  assert.deepEqual(c.fields.map(row=>row.plugin+":"+row.field+":"+row.status+":"+row.approved),[
    "Bilingual:Japanese:translated:true",
    "SafeMenu:Caption:translated:true",
    "SafeMenu:Help:pending:false",
  ]);
  assert.ok(lines.some(line=>line.includes("plugin params: 3 candidates (2 translated, 1 pending; 2 approved)")));
  assert.equal(lines.some(line=>line.includes("stale")),false);
  const summary=pluginCandidateSummary(readPluginsFile(game.pluginsFile),
    loadDictionary(dictionaryPath(game.root)),"mz");
  assert.equal(summary.total,3);
  assert.equal(summary.fields.some(row=>row.text==="依頼" || row.text==="Settings"),false);
});

test("doctor detects stale approved plugin fields after translation, disable or field rename",t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{"Caption":"メニュー","Help":"ようこそ"}}],"mz");
  const extracted=extractProject(game.root).entries;
  const dict={entries:{
    "メニュー":{text:"菜单",contexts:[...extracted.get("メニュー").contexts]},
    "ようこそ":{text:"",contexts:[...extracted.get("ようこそ").contexts]},
  }};
  saveDictionary(dictionaryPath(game.root),{game:"fixture",entries:dict.entries});
  installPlugin(game);
  const check=()=>rmDiagnostics(game,{dictionary:dict}).checks.some(c=>c.id==="plugin-fields" && c.level==="warn");
  assert.equal(check(),false);
  dict.entries["ようこそ"].text="欢迎";
  saveDictionary(dictionaryPath(game.root),{game:"fixture",entries:dict.entries});
  assert.equal(check(),true,"translating a new candidate requires reinstalling the approval list");
  installPlugin(game);
  assert.equal(check(),false);
  const plugins=readPluginsFile(game.pluginsFile);
  const entry=plugins.find(p=>p.name==="SafeMenu");
  entry.parameters.Title=entry.parameters.Caption;
  delete entry.parameters.Caption;
  fs.writeFileSync(game.pluginsFile,serialisePluginsJs(plugins));
  assert.equal(check(),true,"field rename invalidates the previous approval");
  installPlugin(game);
  assert.equal(check(),false);
  entry.status=false;
  fs.writeFileSync(game.pluginsFile,serialisePluginsJs(plugins));
  assert.equal(check(),true,"disabling a plugin invalidates the previous approval");
  installPlugin(game);
  assert.equal(check(),false);
  const removed=uninstallPlugin(game);
  assert.equal(removed.removed,true);
  assert.equal(removed.restored,false,"plugins.js was edited after install, so uninstall keeps those edits");
  assert.equal(readPluginsFile(game.pluginsFile).some(p=>p.name===PLUGIN_NAME),false);
});

test("doctor warns when an older installed runtime lacks approved parameter support",t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{"Caption":"メニュー"}}],"mz");
  const extracted=extractProject(game.root).entries;
  const dict={entries:{"メニュー":{text:"菜单",contexts:[...extracted.get("メニュー").contexts]}}};
  saveDictionary(dictionaryPath(game.root),{game:"fixture",entries:dict.entries});
  installPlugin(game);
  const {pluginPath}=installPlugin(game);
  const source=fs.readFileSync(pluginPath,"utf8");
  const match=source.match(/const RULES = (\{.*?\});\n/);
  const rules=JSON.parse(match[1]);
  delete rules.pluginFields;
  const old=source.replace(match[1],JSON.stringify(rules))
    .replace("function translateApprovedParams()","function oldApprovedParams()");
  fs.writeFileSync(pluginPath,old);
  const checks=rmDiagnostics(game,{dictionary:dict}).checks;
  assert.ok(checks.some(c=>c.id==="popup-order" && c.level==="warn"));
  assert.ok(checks.some(c=>c.id==="plugin-fields" && c.level==="warn"));
  installPlugin(game);
  assert.equal(rmDiagnostics(game,{dictionary:dict}).checks.some(c=>c.level==="warn"),false);
});

test("duplicate source across contexts approves only selected plugin fields",t=>{
  const game=project(t,[
    {name:"First",status:true,parameters:{"Caption":"メニュー","Label":"メニュー"}},
    {name:"Second",status:true,parameters:{"Caption":"メニュー","Nested":'{"label":"メニュー"}'}},
  ],"mz");
  const extracted=extractProject(game.root).entries;
  assert.deepEqual([...extracted.get("メニュー").contexts].sort(),[
    "plugins.js:First:Caption","plugins.js:First:Label","plugins.js:Second:Caption",
  ]);
  const dict={entries:{"メニュー":{text:"菜单",contexts:[
    "plugins.js:First:Caption","plugins.js:Second:Caption",
  ]}}};
  assert.deepEqual(approvedPluginFields(readPluginsFile(game.pluginsFile),dict,"mz"),[
    {plugin:"First",field:"Caption",source:"メニュー"},{plugin:"Second",field:"Caption",source:"メニュー"},
  ]);
  const rules=JSON.parse(renderPlugin({pluginFields:approvedPluginFields(readPluginsFile(game.pluginsFile),dict,"mz")})
    .match(/const RULES = (\{.*?\});\n/)[1]);
  const table=new Map([
    ["First",{"Caption":"メニュー","Label":"メニュー"}],
    ["Second",{"Caption":"メニュー","Nested":'{"label":"メニュー"}'}],
  ]);
  vm.runInNewContext(renderPlugin({embed:{"メニュー":"菜单"},pluginFields:rules.pluginFields}),{
    window:{},Utils:{RPGMAKER_NAME:"MZ"},$plugins:[{name:"First",status:true},{name:"Second",status:true}],
    DataManager:{onXhrLoad(){}},
    PluginManager:{parameters:name=>table.get(name),setParameters:(name,value)=>table.set(name,value)},
  });
  assert.equal(table.get("First").Caption,"菜单");
  assert.equal(table.get("First").Label,"メニュー","unapproved context keeps the source");
  assert.equal(table.get("Second").Caption,"菜单");
  assert.equal(table.get("Second").Nested,'{"label":"メニュー"}');
});

test("plugin approvals bind the current source and exact context across game updates",async t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{Caption:"メニュー"}}],"mz");
  const file=dictionaryPath(game.root);
  const context="plugins.js:SafeMenu:Caption";
  const dict={game:"fixture",entries:{
    "メニュー":{text:"菜单",contexts:[context]},
    "新規開始":{text:"开始游戏",contexts:["System.json","plugins.js:SafeMenu:CaptionExtra"]},
  }};
  saveDictionary(file,dict);
  const {pluginPath}=installPlugin(game);
  const caption=()=>{
    const plugins=readPluginsFile(game.pluginsFile);
    const table=new Map(plugins.map(p=>[p.name,p.parameters]));
    vm.runInNewContext(fs.readFileSync(pluginPath,"utf8"),{
      window:{},Utils:{RPGMAKER_NAME:"MZ"},$plugins:plugins,DataManager:{onXhrLoad(){}},
      process:{cwd:()=>game.root},require:id=>id==="fs"?fs:id==="path"?path:null,
      PluginManager:{parameters:name=>table.get(name),setParameters:(name,value)=>table.set(name,value)},
    });
    return table.get("SafeMenu").Caption;
  };
  const status=async ()=>(await runCommand("status",[game.root])).payload.pluginCandidates;
  const stale=()=>rmDiagnostics(game,{dictionary:loadDictionary(file)}).checks.some(c=>c.id==="plugin-fields");
  assert.equal(caption(),"菜单");
  const plugins=readPluginsFile(game.pluginsFile);
  plugins.find(p=>p.name==="SafeMenu").parameters.Caption="新規開始";
  fs.writeFileSync(game.pluginsFile,serialisePluginsJs(plugins));
  assert.equal(caption(),"新規開始","the previously installed runtime must skip a changed source");
  const pending=await status();
  assert.equal(pending.pending,1);
  assert.equal(pending.approved,0);
  assert.equal(pending.needsReinstall,true);
  assert.equal(stale(),true);
  assert.deepEqual(approvedPluginFields(plugins,dict,"mz"),[]);
  assert.equal((await runCommand("extract",[game.root])).outcome,"ok");
  const refreshed=loadDictionary(file);
  assert.ok(refreshed.entries["新規開始"].contexts.includes(context));
  assert.equal((await status()).approved,1);
  assert.equal((await status()).needsReinstall,true,"same field with a new source needs new rules");
  assert.equal(stale(),true);
  installPlugin(game);
  assert.equal(caption(),"开始游戏");
  assert.equal(stale(),false);
  assert.equal((await status()).needsReinstall,false);

  refreshed.entries["新規開始"].text="";
  saveDictionary(file,refreshed);
  assert.equal((await status()).approved,0,"older translated entries must not approve an untranslated source");
  installPlugin(game);
  assert.equal((await status()).approvedInRuntime,0);
  assert.equal(caption(),"新規開始");
});

test("MV status and doctor flag legacy field-only approvals until reinstall",async t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{Caption:"メニュー"}}],"mv");
  const dict={game:"fixture",entries:{"メニュー":{text:"菜单",contexts:["plugins.js:SafeMenu:Caption"]}}};
  saveDictionary(dictionaryPath(game.root),dict);
  const pluginFields=[{plugin:"SafeMenu",field:"Caption"}];
  const {pluginPath}=installPlugin(game,{pluginFields});
  assert.equal(rmDiagnostics(game,{dictionary:dict}).checks.some(c=>c.id==="plugin-fields"),false);
  fs.writeFileSync(pluginPath,renderPlugin({pluginFields}));
  const status=async ()=>(await runCommand("status",[game.root])).payload.pluginCandidates;
  const stale=()=>rmDiagnostics(game,{dictionary:dict}).checks.some(c=>c.id==="plugin-fields");
  assert.equal((await status()).needsReinstall,true);
  assert.equal(stale(),true);
  installPlugin(game);
  assert.equal((await status()).needsReinstall,false);
  assert.equal(stale(),false);
});

test("status and doctor agree that an installed runtime without approvals is stale",async t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{"Caption":"メニュー"}}],"mz");
  const extracted=extractProject(game.root).entries;
  const dict={entries:{"メニュー":{text:"菜单",contexts:[...extracted.get("メニュー").contexts]}}};
  saveDictionary(dictionaryPath(game.root),{game:"fixture",entries:dict.entries});
  installPlugin(game);
  const readStatus=async () => {
    const lines=[];
    const result=await runCommand("status",[game.root],{sink:{out:line=>lines.push(line),warn:()=>{}}});
    return {candidate:result.payload.pluginCandidates,lines};
  };
  const installed=isInstalled(game);
  assert.equal((await readStatus()).candidate.needsReinstall,false);
  const source=fs.readFileSync(installed.pluginPath,"utf8");
  const match=source.match(/const RULES = (\{.*?\});\n/);
  const rules=JSON.parse(match[1]);
  delete rules.pluginFields;
  fs.writeFileSync(installed.pluginPath,source.replace(match[1],JSON.stringify(rules)));
  const stale=await readStatus();
  assert.equal(stale.candidate.needsReinstall,true);
  assert.equal(stale.candidate.approvedInRuntime,0);
  assert.ok(stale.lines.some(line=>line.includes("installed runtime approval list is stale")));
  assert.ok(rmDiagnostics(game,{dictionary:dict}).checks.some(c=>c.id==="plugin-fields" && c.level==="warn"));
  installPlugin(game);
  const fresh=await readStatus();
  assert.equal(fresh.candidate.needsReinstall,false);
  assert.equal(rmDiagnostics(game,{dictionary:dict}).checks.some(c=>c.id==="plugin-fields"),false);
});

test("third-party plugin params close the extract, translate, install and runtime loop",async t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{"Caption":"メニュー"}}],"mz");
  const extracted=await runCommand("extract",[game.root]);
  assert.equal(extracted.outcome,"ok");
  const dict=loadDictionary(dictionaryPath(game.root));
  assert.deepEqual([...dict.entries["メニュー"].contexts],["plugins.js:SafeMenu:Caption"]);
  const translated=await translateDictionary(dict,{glossaryOnly:true,glossary:{"メニュー":"菜单"},
    provider:{name:"mock",complete(){throw new Error("glossary-only must not call a provider");}}});
  assert.equal(translated.translated,1);
  assert.equal(translated.rejected.length,0);
  saveDictionary(dictionaryPath(game.root),dict);
  const installed=await runCommand("install",[game.root]);
  assert.equal(installed.outcome,"ok");
  const pluginPath=path.join(game.root,"js","plugins","YAKUSHA_Translator.js");
  const rules=JSON.parse(fs.readFileSync(pluginPath,"utf8").match(/const RULES = (\{.*?\});\n/)[1]);
  assert.deepEqual(rules.pluginFields,[{plugin:"SafeMenu",field:"Caption",source:"メニュー"}]);
  const plugins=readPluginsFile(game.pluginsFile);
  const table=new Map(plugins.map(p=>[p.name,p.parameters]));
  vm.runInNewContext(fs.readFileSync(pluginPath,"utf8"),{
    window:{},Utils:{RPGMAKER_NAME:"MZ"},$plugins:plugins,DataManager:{onXhrLoad(){}},
    process:{cwd:()=>game.root},require:id=>id==="fs"?fs:id==="path"?path:null,
    PluginManager:{parameters:name=>table.get(name),setParameters:(name,value)=>table.set(name,value)},
  });
  assert.equal(table.get("SafeMenu").Caption,"菜单");
});

test("runCommand translate with a mock provider closes the plugin param command loop",async t=>{
  const game=project(t,[{name:"SafeMenu",status:true,parameters:{"Caption":"メニュー"}}],"mz");
  const extracted=await runCommand("extract",[game.root]);
  assert.equal(extracted.outcome,"ok");
  const translated=await runCommand("translate",[game.root],{flags:{provider:"mock",context:"plugins.js:"}});
  assert.equal(translated.outcome,"ok");
  assert.equal(translated.payload.translated,1);
  assert.equal(translated.payload.rejected,0);
  const dict=loadDictionary(dictionaryPath(game.root));
  assert.deepEqual([...dict.entries["メニュー"].contexts],["plugins.js:SafeMenu:Caption"]);
  assert.equal(dict.entries["メニュー"].text,"译:メニュー");
  const installed=await runCommand("install",[game.root]);
  assert.equal(installed.outcome,"ok");
  const pluginPath=path.join(game.root,"js","plugins","YAKUSHA_Translator.js");
  const rules=JSON.parse(fs.readFileSync(pluginPath,"utf8").match(/const RULES = (\{.*?\});\n/)[1]);
  assert.deepEqual(rules.pluginFields,[{plugin:"SafeMenu",field:"Caption",source:"メニュー"}]);
  const plugins=readPluginsFile(game.pluginsFile);
  const table=new Map(plugins.map(p=>[p.name,p.parameters]));
  vm.runInNewContext(fs.readFileSync(pluginPath,"utf8"),{
    window:{},Utils:{RPGMAKER_NAME:"MZ"},$plugins:plugins,DataManager:{onXhrLoad(){}},
    process:{cwd:()=>game.root},require:id=>id==="fs"?fs:id==="path"?path:null,
    PluginManager:{parameters:name=>table.get(name),setParameters:(name,value)=>table.set(name,value)},
  });
  assert.equal(table.get("SafeMenu").Caption,"译:メニュー");
});
