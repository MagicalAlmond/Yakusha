import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {fileURLToPath} from "node:url";
import {detectProject} from "../src/engines/registry.js";
import {GAME_LAUNCHER, listExecutables} from "../src/engines/launch.js";
import {backupSaves, sharedState, installShared} from "../src/engines/rm/shared.js";
import {renderPlugin} from "../src/core/install.js";
import {runGuiCommand} from "../gui/handlers.js";
import {projectState} from "../gui/project-state.js";

function game(t,engine = "mv") {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-dual-"));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const host = path.join(tmp,"Game");
  const root = engine === "mv" ? path.join(host,"www") : host;
  fs.cpSync(fileURLToPath(new URL("./fixtures/mini-"+engine,import.meta.url)),root,{recursive:true});
  fs.writeFileSync(path.join(host,"Game.exe"),"original");
  const save = path.join(root,"save");
  fs.mkdirSync(save,{recursive:true});
  const slot = engine === "mv" ? "save1.rpgsave" : "file0.rmmzsave";
  fs.writeFileSync(path.join(save,slot),"progress");
  fs.writeFileSync(path.join(save,"save1.jpeg"),"preview");
  fs.writeFileSync(path.join(save,"other.txt"),"unrelated");
  return {host,root,save,slot,starter:path.join(host,GAME_LAUNCHER)};
}

for (const engine of ["mv","mz"]) test(engine+" dual setup backs up once, survives a move and uninstalls without removing saves",async t=>{
  const {host,root,save,slot,starter} = game(t,engine);
  const before = fs.readFileSync(path.join(root,"js","plugins.js"));
  const command = flags=>runGuiCommand("install",[host],{flags});
  const plan = await command({dual:true,"dry-run":true});
  assert.equal(plan.shared?.slots,1);
  assert.equal(fs.existsSync(starter),false);
  assert.equal(fs.existsSync(path.join(root,"yakusha","save-backups")),false);
  const setup = await command({dual:true});
  assert.ok(setup.ok);
  assert.equal(setup.shared.backup.files,2);
  assert.equal(fs.readFileSync(path.join(setup.shared.backup.folder,slot),"utf8"),"progress");
  assert.deepEqual(listExecutables(host),["Game.exe"]);
  assert.equal(sharedState(root).target,"Game.exe");
  assert.equal(fs.readFileSync(starter).toString("ascii",0,2),"MZ");
  assert.ok(fs.readFileSync(starter).includes(Buffer.from("Game.exe\0","utf16le")));
  fs.writeFileSync(path.join(save,slot),"new");
  const update = await command({});
  assert.equal(update.shared.target,"Game.exe");
  assert.equal(update.shared.backup,undefined);
  assert.match(fs.readFileSync(update.pluginPath,"utf8"),/const DUAL_START = true/);
  const another = backupSaves(root);
  assert.notEqual(another.folder,setup.shared.backup.folder);
  assert.equal(fs.readFileSync(path.join(another.folder,slot),"utf8"),"new");
  const moved = host+" 中文";
  fs.renameSync(host,moved);
  const now = path.join(moved,path.relative(host,root));
  assert.equal(sharedState(now).target,"Game.exe");
  fs.unlinkSync(path.join(moved,"Game.exe"));
  const result = await runGuiCommand("uninstall",[moved],{flags:{}});
  assert.ok(result.ok);
  assert.equal(fs.existsSync(path.join(moved,GAME_LAUNCHER)),false);
  assert.deepEqual(fs.readFileSync(path.join(now,"js","plugins.js")),before);
  assert.equal(fs.readFileSync(path.join(now,"save",slot),"utf8"),"new");
  assert.equal(fs.readdirSync(sharedState(now).backups).length,2);
});

for (const engine of ["mv","mz"]) test(engine+" product flow ignores broken external save config and preserves saves/config",async t=>{
  const {host,root,save,slot} = game(t,engine);
  const config=path.join(root,"yakusha","save-paths.json");
  fs.mkdirSync(path.dirname(config),{recursive:true});
  fs.writeFileSync(config,JSON.stringify({schema:2,externals:[path.join(path.dirname(host),"missing-external")]}));
  const beforeConfig=fs.readFileSync(config);
  const beforeSave=fs.readFileSync(path.join(save,slot));
  const command=flags=>runGuiCommand("install",[host],{flags});
  assert.ok((await command({dual:true,"dry-run":true})).ok);
  const setup=await command({dual:true});
  assert.ok(setup.ok,setup.error?.message);
  assert.equal(setup.shared.backup.files,2);
  assert.deepEqual(fs.readFileSync(config),beforeConfig);
  assert.deepEqual(fs.readFileSync(path.join(save,slot)),beforeSave);
  const state=projectState(root,engine,{external:false});
  assert.equal(state.shared.unavailable,undefined);
  assert.equal(state.shared.target,"Game.exe");
  assert.equal(state.shared.slots,1);
  assert.equal(state.shared.externals,undefined);
  assert.deepEqual(fs.readFileSync(config),beforeConfig);
  const update=await command({});
  assert.ok(update.ok,update.error?.message);
  assert.equal(update.shared.backup,undefined);
  assert.equal(sharedState(root,{external:false}).target,"Game.exe");
  assert.equal(sharedState(root,{external:false}).slots,1);
  // The launch path resolves the original executable without consulting the
  // frozen external save configuration; spawn is faked, no game starts.
  const {project,adapter}=detectProject(host);
  const calls=[];
  await adapter.launch(project,{platform:"win32",spawn(exe,args,options){
    calls.push({exe,args,options});
    const child=new EventEmitter();
    child.pid=4321;
    child.unref=()=>{};
    queueMicrotask(()=>child.emit("spawn"));
    return child;
  }});
  assert.equal(calls.length,1);
  assert.equal(calls[0].exe,path.join(host,"Game.exe"));
  assert.deepEqual(fs.readFileSync(config),beforeConfig);
  assert.deepEqual(fs.readFileSync(path.join(save,slot)),beforeSave);
  const removed=await runGuiCommand("uninstall",[host],{flags:{}});
  assert.ok(removed.ok,removed.error?.message);
  assert.deepEqual(fs.readFileSync(config),beforeConfig);
  assert.deepEqual(fs.readFileSync(path.join(save,slot)),beforeSave);
  assert.equal(fs.readFileSync(path.join(setup.shared.backup.folder,slot),"utf8"),"progress");
});

test("dual install refuses ambiguous targets and never overwrites or removes an unrelated executable", t=>{  const {host,starter} = game(t);
  const {project,adapter} = detectProject(host);
  const install = exe=>adapter.installRuntime(project,{dual:true,exe});
  fs.writeFileSync(path.join(host,"工具.exe"),"tool");
  assert.throws(()=>install(),{code:"E_EXE"});
  assert.throws(()=>install("../Game.exe"),{code:"E_EXE"});
  fs.writeFileSync(starter,"unrelated");
  assert.throws(()=>install("Game.exe"),{code:"E_IO"});
  fs.unlinkSync(starter);
  install("工具.exe");
  assert.equal(sharedState(project.root).target,"工具.exe");
  const modified = fs.readFileSync(starter);
  modified[0] ^= 1;
  fs.writeFileSync(starter,modified);
  assert.throws(()=>install("Game.exe"),{code:"E_IO"});
  adapter.uninstallRuntime(project);
  assert.deepEqual(fs.readFileSync(starter),modified);
});

test("failed setup rolls back launcher and refuses a redirected save directory",t=>{
  const {host,root,starter,save} = game(t);
  const {project} = detectProject(host);
  const install = ()=>installShared(project,{dual:true},(_project,options)=>{
    if (!options.dryRun) throw Error("install failed");
    return {};
  });
  assert.throws(install,/install failed/);
  assert.equal(fs.existsSync(starter),false);
  fs.renameSync(save,save+"-old");
  fs.symlinkSync(save+"-old",save,"junction");
  assert.equal(sharedState(root).unavailable,true);
  assert.throws(install,{code:"E_IO"});
  assert.equal(fs.existsSync(starter),false);
});

test("direct start leaves the engine intact, Chinese entry localizes actor defaults without rewriting custom names",()=>{
  const plugin = renderPlugin({dual:true,embed:{Alice:"爱丽丝",Scout:"斥候"}});
  for (const mode of [undefined,"original","zh"]) {
    const row = {name:"Alice",nickname:"Scout",profile:""};
    class Actor {
      actor(){ return row; }
      setup(){ this._name = row.name; this._nickname = row.nickname; }
      name(){ return this._name; }
      nickname(){ return this._nickname; }
    }
    const env = {YAKUSHA_GAME_LANGUAGE:mode};
    const c = {window:{},process:{env},Game_Actor:Actor,DataManager:{onXhrLoad(){}}};
    const old = new Actor();
    old.setup();
    vm.runInNewContext(plugin,c);
    if (mode !== "zh") {
      assert.equal(c.window.__YAKUSHA,undefined);
      assert.equal(old.name(),"Alice");
      continue;
    }
    c.window.__YAKUSHA.translateDocument("Actors.json",[null,row]);
    assert.equal(row.name,"爱丽丝");
    assert.equal(old.name(),"爱丽丝");
    assert.equal(old._name,"Alice");
    const fresh = new Actor();
    fresh.setup();
    assert.equal(fresh.nickname(),"斥候");
    assert.equal(fresh._nickname,"Scout");
    assert.equal(fresh._name,"Alice");
    old._name = "My hero";
    assert.equal(old.name(),"My hero");
  }
});
