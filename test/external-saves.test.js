import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {
  backupLocalSaves,
  externalSaveDir,
  inspectSaves,
  localSaveState,
  setExternalSaveDir,
  validateExternalSaveDir,
} from "../src/engines/save-files.js";
import {backupSaves, sharedState} from "../src/engines/rm/shared.js";
import {projectState} from "../gui/project-state.js";
import {applyMigration, previewMigration} from "../src/engines/migration.js";
import {writeRgssProject} from "./rgss-fixture.js";
import {writeKrkrProject} from "./krkr-fixture.js";

const read=(root,name)=>fs.readFileSync(path.join(root,name),"utf8");
function put(root,name,data) {
  const file=path.join(root,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,data);
}
function copyFixture(from,to) {
  fs.cpSync(from,to,{recursive:true,filter:()=>true});
}
function temp(t,prefix="yakusha-ext-save-") {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),prefix));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function createProject(t,engine,prefix="yakusha-ext-save-") {
  const base=temp(t,prefix);
  const root=path.join(base,"Game");
  fs.mkdirSync(root,{recursive:true});
  if (engine==="rgss") writeRgssProject(root);
  else if (engine==="krkr") writeKrkrProject(base,{name:"Game",archives:[{
    archiveName:"data.xp3",files:[{name:"scenario/story.ks",data:Buffer.from("こんにちは\n[p]\n"),mode:1}],
  }]});
  else if (engine==="renpy") put(root,"game/script.rpy",'label start:\n    "Hello"\n    return\n');
  else copyFixture(fileURLToPath(new URL("./fixtures/mini-"+engine,import.meta.url)),root);
  return {base,root,project:{root,engine}};
}

test("external save directory config validates paths, refuses links and can be cleared",t=>{
  const {base,root,project}=createProject(t,"mv");
  const external=path.join(base,"External Saves");
  const outside=path.join(base,"outside");
  fs.mkdirSync(external);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(base,"file"),"x");
  assert.equal(externalSaveDir(project),null);
  assert.equal(setExternalSaveDir(project,external),path.resolve(external));
  assert.equal(externalSaveDir(project),path.resolve(external));
  assert.deepEqual(JSON.parse(read(root,"yakusha/save-paths.json")),{schema:1,external:path.resolve(external)});
  for (const bad of [
    "relative/path",
    path.join(base,"missing"),
    path.join(base,"file"),
    root,
    path.join(root,"save"),
    base,
    path.parse(root).root,
  ]) {
    assert.throws(()=>setExternalSaveDir(project,bad),{code:"E_IO"},bad);
    assert.equal(externalSaveDir(project),path.resolve(external));
  }
  const link=path.join(base,"linked-saves");
  fs.symlinkSync(outside,link,process.platform==="win32"?"junction":"dir");
  assert.throws(()=>setExternalSaveDir(project,link),{code:"E_IO"});
  assert.equal(externalSaveDir(project),path.resolve(external));
  const fresh=createProject(t,"mv");
  assert.throws(()=>setExternalSaveDir(fresh.project,path.join(fresh.base,"missing")),{code:"E_IO"});
  assert.equal(fs.existsSync(path.join(fresh.root,"yakusha")),false);
  assert.equal(setExternalSaveDir(project,null),null);
  assert.equal(externalSaveDir(project),null);
  assert.equal(fs.existsSync(path.join(root,"yakusha","save-paths.json")),false);
  assert.equal(setExternalSaveDir(project,null),null);

  assert.equal(setExternalSaveDir(project,external),path.resolve(external));
  const config=path.join(root,"yakusha","save-paths.json");
  const hard=path.join(base,"hard-config");
  fs.copyFileSync(config,hard);
  fs.unlinkSync(config);
  fs.linkSync(hard,config);
  assert.throws(()=>externalSaveDir(project),{code:"E_IO"});
  fs.unlinkSync(config);
  fs.writeFileSync(config,"{");
  assert.throws(()=>externalSaveDir(project),{code:"E_IO"});
  fs.writeFileSync(config,JSON.stringify({schema:1,external:path.join(base,"missing")}));
  assert.throws(()=>externalSaveDir(project),{code:"E_IO"});
  assert.equal(localSaveState(project).unavailable,true);
  fs.unlinkSync(config);
  fs.mkdirSync(config);
  assert.throws(()=>setExternalSaveDir(project,external),{code:"E_IO"});
});

test("external save directory is validated independently of its config",t=>{
  const {base,root,project}=createProject(t,"mv");
  const external=path.join(base,"External");
  fs.mkdirSync(external);
  assert.equal(validateExternalSaveDir(project,external),path.resolve(external));
  assert.throws(()=>validateExternalSaveDir(project,path.join(root,"save")),{code:"E_IO"});
  assert.throws(()=>validateExternalSaveDir(project,path.join(base,"missing")),{code:"E_IO"});
});

for (const [engine,local,external,expectedSlots,expectedFiles] of [
  ["mv","save/file1.rpgsave",["file2.rpgsave","file2.jpeg","notes.txt"],2,3],
  ["mz","save/file0.rmmzsave",["file1.rmmzsave"],2,2],
  ["rgss","Save/Save1.rvdata2",["Save2.rvdata2"],2,2],
  ["krkr","savedata/data0.ksd",["data1.bmp","data1.kdt"],2,3],
  ["renpy","game/saves/1-1.save",["2-2.save","persistent"],2,3],
]) test(engine+" backup includes configured external files under external/",t=>{
  const {base,root,project}=createProject(t,engine);
  const dir=path.join(base,"External Saves");
  fs.mkdirSync(dir);
  assert.equal(backupLocalSaves(project),null);
  put(root,local,"local progress");
  for (const name of external) fs.writeFileSync(path.join(dir,name),"external "+name);
  fs.mkdirSync(path.join(dir,"nested"));
  fs.writeFileSync(path.join(dir,"nested","file9.rpgsave"),"ignored");
  setExternalSaveDir(project,dir);
  const state=localSaveState(project);
  assert.equal(state.external,path.resolve(dir));
  assert.equal(state.files,expectedFiles);
  assert.equal(state.slots,expectedSlots);
  const scanned=inspectSaves(project);
  assert.ok(scanned.files.some(file=>file.relative==="external/"+external[0]));
  const backup=backupLocalSaves(project);
  assert.equal(backup.files,expectedFiles);
  assert.equal(backup.slots,expectedSlots);
  assert.equal(backup.external,path.resolve(dir));
  const localBackup=engine==="mv" || engine==="mz" ? path.basename(local) : local;
  assert.equal(read(backup.folder,localBackup),"local progress");
  for (const name of external.filter(name=>name!=="notes.txt")) {
    assert.equal(read(backup.folder,"external/"+name),"external "+name);
  }
  assert.equal(fs.existsSync(path.join(backup.folder,"external","notes.txt")),false);
  assert.equal(fs.existsSync(path.join(backup.folder,"external","nested")),false);
});

test("linked or hard-linked external save entries are refused before backup writes",t=>{
  const {base,root,project}=createProject(t,"mv");
  const dir=path.join(base,"External Saves");
  fs.mkdirSync(dir);
  put(root,"save/file1.rpgsave","local");
  const source=path.join(dir,"file2.rpgsave");
  fs.writeFileSync(source,"external");
  setExternalSaveDir(project,dir);
  const other=path.join(dir,"other.rpgsave");
  fs.linkSync(source,other);
  assert.throws(()=>backupLocalSaves(project),{code:"E_IO"});
  assert.equal(fs.existsSync(path.join(root,"yakusha","save-backups")),false);
  fs.unlinkSync(other);
  fs.mkdirSync(path.join(dir,"file3.rpgsave"));
  assert.throws(()=>backupLocalSaves(project),{code:"E_IO"});
});

test("MV and MZ shared backup uses the same external files and refuses linked backup folders",t=>{
  const {base,root,project}=createProject(t,"mv");
  fs.writeFileSync(path.join(base,"Game.exe"),"game");
  const dir=path.join(base,"External Saves");
  fs.mkdirSync(dir);
  put(root,"save/file1.rpgsave","local");
  fs.writeFileSync(path.join(dir,"file2.rpgsave"),"external");
  setExternalSaveDir(project,dir);
  const state=sharedState(root);
  assert.equal(state.external,path.resolve(dir));
  assert.equal(state.slots,2);
  assert.equal(state.files,2);
  assert.equal(projectState(root,"mv").shared.external,path.resolve(dir));
  const backup=backupSaves(root);
  assert.equal(read(backup.folder,"file1.rpgsave"),"local");
  assert.equal(read(backup.folder,"external/file2.rpgsave"),"external");
  const outside=path.join(base,"outside");
  fs.mkdirSync(outside);
  fs.rmSync(path.join(root,"yakusha","save-backups"),{recursive:true,force:true});
  fs.symlinkSync(outside,path.join(root,"yakusha","save-backups"),"junction");
  assert.equal(sharedState(root).unavailable,true);
  assert.throws(()=>backupSaves(root),{code:"E_IO"});
  assert.deepEqual(fs.readdirSync(outside),[]);
});

function migrationPair(t) {
  const base=temp(t,"yakusha-ext-migration-");
  const source=path.join(base,"source");
  const target=path.join(base,"target");
  fs.mkdirSync(source);
  copyFixture(fileURLToPath(new URL("./fixtures/mini-mv",import.meta.url)),source);
  copyFixture(source,target);
  const sourceExternal=path.join(base,"source-external");
  const targetExternal=path.join(base,"target-external");
  fs.mkdirSync(sourceExternal);
  fs.mkdirSync(targetExternal);
  return {base,source,target,sourceExternal,targetExternal};
}

test("migration aligns configured external save directories and backs up overwritten files",t=>{
  const {base,source,target,sourceExternal,targetExternal}=migrationPair(t);
  put(source,"save/file1.rpgsave","local source");
  put(target,"save/file1.rpgsave","local target");
  fs.writeFileSync(path.join(sourceExternal,"file2.rpgsave"),"external source");
  fs.writeFileSync(path.join(sourceExternal,"file2.jpeg"),"thumb source");
  fs.writeFileSync(path.join(sourceExternal,"file3.rpgsave"),"new external");
  fs.writeFileSync(path.join(targetExternal,"file2.rpgsave"),"external target");
  fs.writeFileSync(path.join(targetExternal,"file4.rpgsave"),"target only");
  setExternalSaveDir({root:source,engine:"mv"},sourceExternal);
  setExternalSaveDir({root:target,engine:"mv"},targetExternal);
  const preview=previewMigration(source,target);
  assert.equal(preview.external.source,path.resolve(sourceExternal));
  assert.equal(preview.external.target,path.resolve(targetExternal));
  const rows=new Map(preview.rows.map(row=>[row.path,row]));
  assert.equal(rows.get("external/file2.rpgsave").status,"conflict");
  assert.equal(rows.get("external/file2.jpeg").status,"source-only");
  assert.equal(rows.get("external/file3.rpgsave").status,"source-only");
  assert.equal(rows.get("external/file4.rpgsave").status,"target-only");
  assert.equal(rows.get("save/file1.rpgsave").status,"conflict");
  assert.equal(fs.readFileSync(path.join(targetExternal,"file2.rpgsave"),"utf8"),"external target");
  const applied=applyMigration(source,target,preview.token,["external/file2.rpgsave","external/file3.rpgsave"]);
  assert.equal(applied.files,2);
  assert.equal(fs.readFileSync(path.join(targetExternal,"file2.rpgsave"),"utf8"),"external source");
  assert.equal(fs.readFileSync(path.join(targetExternal,"file3.rpgsave"),"utf8"),"new external");
  assert.equal(fs.readFileSync(path.join(targetExternal,"file4.rpgsave"),"utf8"),"target only");
  assert.equal(fs.existsSync(path.join(targetExternal,"file2.jpeg")),false);
  assert.equal(fs.readFileSync(path.join(sourceExternal,"file2.rpgsave"),"utf8"),"external source");
  assert.equal(read(target,"save/file1.rpgsave"),"local target");
  assert.equal(read(applied.backup,"external/file2.rpgsave"),"external target");
  assert.equal(read(applied.backup,"external/file4.rpgsave"),"target only");
  assert.equal(read(applied.backup,"save/file1.rpgsave"),"local target");
  assert.throws(()=>applyMigration(source,target,preview.token,["external/file2.rpgsave"]));
});

test("migration rejects one-sided or changed external directories and forged paths",t=>{
  const {base,source,target,sourceExternal,targetExternal}=migrationPair(t);
  fs.writeFileSync(path.join(sourceExternal,"file2.rpgsave"),"external source");
  fs.writeFileSync(path.join(targetExternal,"file2.rpgsave"),"external target");
  setExternalSaveDir({root:source,engine:"mv"},sourceExternal);
  assert.throws(()=>previewMigration(source,target),/外部存档目录/);
  setExternalSaveDir({root:target,engine:"mv"},targetExternal);
  const preview=previewMigration(source,target);
  const other=path.join(base,"other-external");
  fs.mkdirSync(other);
  fs.copyFileSync(path.join(sourceExternal,"file2.rpgsave"),path.join(other,"file2.rpgsave"));
  setExternalSaveDir({root:source,engine:"mv"},other);
  assert.throws(()=>applyMigration(source,target,preview.token,["external/file2.rpgsave"]));
  const fresh=previewMigration(source,target);
  for (const name of ["external/../Game.exe","../Game.exe",path.join(other,"file2.rpgsave"),"external/nested/file.rpgsave"]) {
    assert.throws(()=>applyMigration(source,target,fresh.token,["external/file2.rpgsave",name]));
    assert.equal(fs.readFileSync(path.join(targetExternal,"file2.rpgsave"),"utf8"),"external target");
  }
});

test("migration rollback restores overwritten external files and removes new ones",t=>{
  const {source,target,sourceExternal,targetExternal}=migrationPair(t);
  fs.writeFileSync(path.join(sourceExternal,"file2.rpgsave"),"new 2");
  fs.writeFileSync(path.join(sourceExternal,"file3.rpgsave"),"new 3");
  fs.writeFileSync(path.join(targetExternal,"file2.rpgsave"),"old 2");
  setExternalSaveDir({root:source,engine:"mv"},sourceExternal);
  setExternalSaveDir({root:target,engine:"mv"},targetExternal);
  const {token}=previewMigration(source,target);
  const copy=fs.copyFileSync;
  const failure=Object.assign(new Error("simulated disk full"),{code:"ENOSPC"});
  t.mock.method(fs,"copyFileSync",(from,to,...args)=>{
    if (to===path.join(targetExternal,"file3.rpgsave")) throw failure;
    return copy(from,to,...args);
  });
  assert.throws(()=>applyMigration(source,target,token,["external/file2.rpgsave","external/file3.rpgsave"]),error=>error===failure);
  assert.equal(fs.readFileSync(path.join(targetExternal,"file2.rpgsave"),"utf8"),"old 2");
  assert.equal(fs.existsSync(path.join(targetExternal,"file3.rpgsave")),false);
  assert.equal(fs.readFileSync(path.join(sourceExternal,"file2.rpgsave"),"utf8"),"new 2");
});

test("creating a Chinese copy leaves external save configuration behind",async t=>{
  const {createChineseCopy}=await import("../src/engines/migration.js");
  const {saveDictionary,dictionaryPath}=await import("../src/core/dict.js");
  const {base,root,project}=createProject(t,"mv");
  const dir=path.join(base,"External");
  fs.mkdirSync(dir);
  setExternalSaveDir(project,dir);
  saveDictionary(dictionaryPath(root),{game:"fixture",entries:{"はい":{text:"是"}}});
  fs.writeFileSync(path.join(root,"Game.exe"),"game");
  const destination=path.join(base,"独立 中文版");
  createChineseCopy(root,destination,"Game.exe");
  assert.equal(fs.existsSync(path.join(destination,"yakusha","save-paths.json")),false);
});
