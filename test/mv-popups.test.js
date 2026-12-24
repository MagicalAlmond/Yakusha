import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { openProject } from "../src/core/mzproject.js";
import { extractProject } from "../src/core/extract.js";
import { installPlugin, PLUGIN_NAME, uninstallPlugin } from "../src/core/install.js";
import { readPluginsFile, serialisePluginsJs } from "../src/core/pluginsfile.js";
import { extractIntoDictionary, scanProject } from "../src/engines/rm/base.js";
import { rmDiagnostics } from "../src/engines/rm/diagnostics.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { verifyDictionary } from "../src/pipeline/verify.js";
import { writeEntry } from "../gui/dictionary.js";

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
