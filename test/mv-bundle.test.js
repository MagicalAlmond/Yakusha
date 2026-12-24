import test from "node:test";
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
  const a = installPlugin(project,{embed:{Begin:"出发",Scout:"侦察员","\\fiRun\\fi":"\\fi跑\\fi"}});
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
