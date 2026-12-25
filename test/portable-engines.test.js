import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {writeRgssProject} from "./rgss-fixture.js";
import {writeKrkrProject} from "./krkr-fixture.js";
import {runGuiCommand} from "../gui/handlers.js";
import {projectState} from "../gui/project-state.js";
import {backupLocalSaves,localSaveState} from "../src/engines/save-files.js";

async function setup(t,engine) {
  const base=fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-portable-"));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const root=path.join(base,"游戏 空格");
  fs.mkdirSync(root);
  if (engine==="renpy") {
    fs.mkdirSync(path.join(root,"game"));
    fs.writeFileSync(path.join(root,"game","script.rpy"),'label start:\n    "Hello, world!"\n    return\n');
  }
  if (engine==="rgss") writeRgssProject(root);
  if (engine==="krkr") writeKrkrProject(base,{name:path.basename(root),archives:[{
    archiveName:"data.xp3",files:[{name:"scenario/story.ks",data:Buffer.from("こんにちは\n[p]\n"),mode:1}],
  }]});
  fs.writeFileSync(path.join(root,"Game.exe"),"game-stub");
  const cmd=(name,flags={})=>runGuiCommand(name,[root],{flags});
  const extract=await cmd("extract");
  assert.equal(extract.ok,true,extract.error?.message);
  const translated=await cmd("translate",{provider:"mock","source-lang":engine==="renpy"?"en":"ja"});
  assert.ok(translated.translated>0,translated.error?.message);
  const dir=path.join(root,"YakushaPatch");
  return {cmd,root,dir,zip:path.join(base,"patch.zip"),dictionary:path.join(root,"yakusha","dictionary.json")};
}

function check(dir,action="--check") {
  const r=spawnSync(path.join(dir,"启动中文版.exe"),[action],{windowsHide:true,encoding:"utf8",timeout:10000});
  if (r.error) throw r.error;
  return r.status;
}

for (const engine of ["rgss","krkr","renpy"]) {
  test(engine+" backs up game-local slots and metadata once, separately from packages",async t=>{
    const {root,cmd,zip}=await setup(t,engine);
    const project={root,engine};
    const files={
      rgss:["Save1.rvdata","Save/Save1.rvdata2","Save/Save3.rxdata"],
      krkr:["savedata/data0.bmp","savedata/data0.kdt","savedata/data1.ksd","savedata/data999.ksd","savedata/datasc.ksd","savedata/record_1234-abcd.ksd"],
      renpy:["game/saves/1-2-LT1.save","game/saves/auto-1-LT1.save","game/saves/quick-1.save","game/saves/persistent"],
    }[engine];
    const skip={rgss:"Actors.rvdata",krkr:"savedata/icon.bmp",renpy:"game/saves/_tracesave-1.save"}[engine];
    assert.equal(backupLocalSaves(project),null);
    const slots={rgss:3,krkr:2,renpy:1}[engine];
    const initial=await cmd("export",{format:"patch",out:zip});
    assert.ok(initial.ok,initial.error?.message);
    for (const rel of [...files,skip]) {
      const file=path.join(root,rel);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,"private slot "+rel);
    }
    const state=projectState(root,engine);
    assert.equal(state.shared,undefined);
    assert.equal(state.saves.slots,slots);
    assert.equal(state.saves.files,files.length);
    const other=await cmd("export",{format:"patch",out:zip+".2.zip"});
    assert.equal(other.bytes,initial.bytes);
    const dry=await cmd("install",{dual:true,"dry-run":true});
    assert.equal(dry.shared.slots,slots);
    assert.equal(localSaveState(project).backups,"");
    const installed=await cmd("install",{dual:true});
    const backup=installed.shared.backup;
    assert.equal(backup.slots,slots);
    assert.equal(fs.existsSync(path.join(backup.folder,skip)),false);
    assert.ok((await cmd("install",{dual:true})).ok);
    const parent=localSaveState(project).backups;
    assert.equal(fs.readdirSync(parent).length,1);
    const manual=backupLocalSaves(project);
    assert.notEqual(manual.folder,backup.folder);
    assert.ok((await cmd("uninstall")).ok);
    for (const dir of [root,backup.folder,manual.folder]) {
      for (const rel of files) assert.equal(fs.readFileSync(path.join(dir,rel),"utf8"),"private slot "+rel);
    }
  });

  test(engine+" portable ZIP, dual installation, version guard and rollback",async t=>{
    const {cmd,root,dir,zip,dictionary}=await setup(t,engine);
    const original=fs.readFileSync(dictionary);
    const out=await cmd("export",{format:"patch",out:zip,exe:"Game.exe"});
    assert.equal(out.ok,true,out.error?.message);
    assert.equal(out.bytes,fs.statSync(zip).size);
    assert.equal(fs.existsSync(dir),false);
    const dry=await cmd("install",{dual:true,"dry-run":true});
    assert.equal(dry.ok,true,dry.error?.message);
    assert.equal(fs.existsSync(dir),false);
    const result=await cmd("install",{dual:true,exe:"Game.exe"});
    assert.ok(result.shared?.external,result.error?.message);
    const state=projectState(root,engine);
    assert.equal(state.shared.target,"Game.exe");
    assert.equal(state.installed,true);
    assert.equal(state.needsRepair,false);
    const draft=JSON.parse(original);
    Object.values(draft.entries)[0].text+="!";
    fs.writeFileSync(dictionary,JSON.stringify(draft));
    assert.equal(projectState(root,engine).needsRepair,true);
    fs.writeFileSync(dictionary,original);
    const m=JSON.parse(fs.readFileSync(path.join(dir,"manifest.json")));
    assert.equal(m.entries,out.entries);
    assert.equal(m.engine,engine);
    assert.ok(!JSON.stringify(m).includes(path.basename(root)));
    assert.ok(!fs.existsSync(path.join(dir,"dictionary.json")));
    assert.ok(fs.existsSync(path.join(dir,"启动原版.exe")));
    assert.ok(fs.existsSync(path.join(dir,"清理临时补丁.exe")));
    if (engine==="renpy") assert.doesNotMatch(fs.readFileSync(path.join(dir,"yakusha_portable.rpy"),"utf8"),/config.default_language\s*=/);
    if (process.platform==="win32") {
      assert.equal(check(dir),0);
      const exe=path.join(root,"Game.exe");
      fs.writeFileSync(exe,"wrong-game");
      assert.equal(check(dir),1);
      fs.writeFileSync(exe,"game-stub");
      const data=engine==="krkr" ? "data/data.xp3" : engine==="rgss" ? "Game.ini" : "game/change.rpy";
      const file=path.join(root,data);
      const old=fs.existsSync(file) && fs.readFileSync(file);
      fs.appendFileSync(file,"changed");
      assert.equal(check(dir),1);
      if (old) fs.writeFileSync(file,old); else fs.unlinkSync(file);
      assert.equal(check(dir),0);
    }
    fs.writeFileSync(path.join(dir,"player-note.txt"),"keep");
    const updated=await cmd("install");
    assert.ok(updated.shared?.external);
    assert.equal(fs.readFileSync(path.join(updated.backupPath,"player-note.txt"),"utf8"),"keep");
    const lease=path.join(root,"yakusha","portable-active.txt");
    fs.writeFileSync(lease,"active");
    assert.equal((await cmd("uninstall")).ok,false);
    fs.unlinkSync(lease);
    assert.ok((await cmd("uninstall",{"dry-run":true})).ok);
    assert.equal(fs.existsSync(dir),true);
    assert.ok((await cmd("uninstall")).removed);
    assert.equal(fs.existsSync(dir),false);
    assert.deepEqual(fs.readFileSync(dictionary),original);
    assert.equal(projectState(root,engine).installed,false);
    fs.writeFileSync(lease,"standalone");
    assert.equal((await cmd("install")).ok,false);
    assert.equal((await cmd("uninstall")).ok,false);
    assert.equal(fs.readFileSync(lease,"utf8"),"standalone");
  });
}

test("linked saves and backup folders block dual setup without writing outside the project",async t=>{
  const {root,cmd,dir}=await setup(t,"krkr");
  const outside=path.join(path.dirname(root),"other-profile");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside,"data0.bmp"),"private");
  const project={root,engine:"krkr"};
  for (const rel of ["savedata","yakusha/save-backups"]) {
    const link=path.join(root,rel);
    fs.symlinkSync(outside,link,"junction");
    assert.equal(localSaveState(project).unavailable,true);
    assert.throws(()=>backupLocalSaves(project),{code:"E_IO"});
    assert.equal((await cmd("install",{dual:true})).ok,false);
    assert.equal(fs.existsSync(dir),false);
    fs.unlinkSync(link);
  }
  fs.mkdirSync(path.join(root,"savedata"));
  fs.linkSync(path.join(outside,"data0.bmp"),path.join(root,"savedata","data0.bmp"));
  assert.throws(()=>backupLocalSaves(project),{code:"E_IO"});
  assert.deepEqual(fs.readdirSync(outside),["data0.bmp"]);
});

test("unmanaged folders, mixed installs and altered launchers are never overwritten",async t=>{
  const {cmd,dir}=await setup(t,"renpy");
  fs.mkdirSync(dir);
  assert.equal((await cmd("install",{dual:true})).ok,false);
  fs.rmdirSync(dir);
  assert.ok((await cmd("install")).ok);
  assert.equal((await cmd("install",{dual:true})).ok,false);
  assert.ok((await cmd("uninstall")).ok);
  assert.ok((await cmd("install",{dual:true})).ok);
  fs.writeFileSync(path.join(dir,"启动原版.exe"),"external");
  assert.equal((await cmd("install",{dual:true})).ok,false);
  assert.equal((await cmd("uninstall")).ok,false);
  assert.equal(fs.readFileSync(path.join(dir,"启动原版.exe"),"utf8"),"external");
});

test("Kirikiri recovery only removes a recorded byte-identical temporary archive",{skip:process.platform!=="win32"},async t=>{
  const {cmd,root,dir}=await setup(t,"krkr");
  assert.ok((await cmd("install",{dual:true})).ok);
  const m=JSON.parse(fs.readFileSync(path.join(dir,"manifest.json")));
  const dest=path.join(root,m.sub,m.archive);
  const lease=path.join(root,"yakusha","portable-active.txt");
  const token=createHash("sha256").update([m.engine,m.exe,m.executable,m.sub,m.archive,m.data,m.hashes.join(",")].join("\n")).digest("hex");
  fs.copyFileSync(path.join(dir,"translation.bin"),dest);
  assert.equal(check(dir),1);
  fs.writeFileSync(lease,token+"\n");
  assert.equal(check(dir,"--uninstall"),0);
  assert.ok(fs.existsSync(dest));
  fs.writeFileSync(lease,token+"\n"+m.archive+"\n");
  fs.appendFileSync(dest,"user edit");
  assert.equal(check(dir,"--uninstall"),1);
  assert.ok(fs.existsSync(dest));
  fs.copyFileSync(path.join(dir,"translation.bin"),dest);
  assert.equal(check(dir,"--uninstall"),0);
  assert.ok(!fs.existsSync(dest) && !fs.existsSync(lease));
});
