import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {dictionaryPath,saveDictionary} from "../src/core/dict.js";
import {createChineseCopy,previewMigration,applyMigration} from "../src/engines/migration.js";
import {writeRgssProject} from "./rgss-fixture.js";
import {nativeAssets} from "./rgss-native-fixture.js";
import {writeKrkrProject} from "./krkr-fixture.js";
import {runGuiCommand} from "../gui/handlers.js";

// CI has no untracked native/prebuilt directory; RGSS installs use the fixture.
process.env.YAKUSHA_NATIVE_ASSETS = nativeAssets().dir;

const slot="save/file1.rpgsave", second="save/file2.rpgsave", third="save/file3.rpgsave";
const read=(root,name)=>fs.readFileSync(path.join(root,name),"utf8");
const exists=(root,name)=>fs.existsSync(path.join(root,name));
function put(root,name,data) {
  const file=path.join(root,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,data);
}

// Force the filtered copy path. Unfiltered cpSync can corrupt non-ASCII
// directory names on Windows with Node 24.14.0.
function copyFixture(from,to) {
  fs.cpSync(from,to,{recursive:true,filter:()=>true});
}

function game(root,engine) {
  fs.mkdirSync(root,{recursive:true});
  if (engine==="rgss") writeRgssProject(root);
  else if (engine==="renpy") put(root,"game/script.rpy",'label start:\n    "Hello"\n    return\n');
  else if (engine==="krkr") writeKrkrProject(path.dirname(root),{name:path.basename(root),archives:[{
    archiveName:"data.xp3",files:[{name:"scenario/story.ks",data:Buffer.from("こんにちは\n[p]\n"),mode:1}],
  }]});
  else copyFixture(fileURLToPath(new URL("./fixtures/mini-"+engine,import.meta.url)),root);
  put(root,"Game.exe","inert fixture");
}

function pair(t,engine="mv") {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-migration-"));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const source=path.join(tmp,"原版"),target=path.join(tmp,"中文 副本");
  game(source,engine);
  copyFixture(source,target);
  return {tmp,source,target};
}

test("preview compares bytes, separates metadata and leaves both save trees untouched",t=>{
  const {source,target}=pair(t);
  const cases=[
    [slot,"slot","conflict","ABC","XYZ"],
    [second,"slot","source-only","new"],
    [third,"slot","target-only",null,"keep"],
    ["save/file1.jpeg","thumbnail","same","image","image"],
    ["save/global.rpgsave","global","conflict","index","other"],
    ["save/config.rpgsave","system","source-only","prefs"],
    ["save/plugin.rpgsave","unknown","unknown","opaque"],
  ];
  for (const [name,,,a,b] of cases) {
    if (a) put(source,name,a);
    if (b) put(target,name,b);
  }
  for (const root of [source,target]) fs.utimesSync(path.join(root,slot),1000000,1000000);
  const snapshot=()=>[source,target].map(root=>fs.readdirSync(root,{recursive:true}).sort()
    .map(name=>[name,fs.statSync(path.join(root,name)).isFile() ? fs.readFileSync(path.join(root,name)) : null]));
  const before=snapshot();
  const {rows,token}=previewMigration(source,target);
  assert.ok(token);
  assert.deepEqual(snapshot(),before);
  assert.equal(rows.length,cases.length);
  for (const [name,kind,status] of cases) {
    const row=rows.find(r=>r.path===name);
    assert.equal(row?.kind,kind,name);
    assert.equal(row.status,status,name);
  }
});

test("only selected files migrate, and explicit overwrite preserves the previous target in backup",t=>{
  const {source,target}=pair(t);
  put(source,slot,"source");
  put(target,slot,"target");
  put(source,second,"new");
  put(target,third,"keep");
  put(source,"save/global.rpgsave","index");
  const {token}=previewMigration(source,target);
  assert.equal(applyMigration(source,target,token,[second]).files,1);
  assert.equal(read(target,second),"new");
  assert.equal(read(target,slot),"target");
  assert.equal(exists(target,"save/global.rpgsave"),false);
  assert.throws(()=>applyMigration(source,target,token,[slot]));
  const fresh=previewMigration(source,target);
  assert.equal(fresh.rows.find(r=>r.path===second).status,"same");
  const {files,backup}=applyMigration(source,target,fresh.token,[slot]);
  assert.equal(files,1);
  assert.equal(read(backup,slot),"target");
  assert.equal(read(target,slot),"source");
  assert.equal(read(target,third),"keep");
  assert.equal(read(source,slot),"source");
  assert.throws(()=>applyMigration(source,target,fresh.token,[slot]));
  assert.equal(read(backup,slot),"target");
});

for (const side of ["source","target"]) {
  test("changed "+side+" bytes invalidate the entire selection even with identical size and mtime",t=>{
    const {source,target}=pair(t);
    put(source,slot,"one");
    put(source,second,"two");
    put(target,second,"old");
    const root=side==="source" ? source : target;
    const file=path.join(root,second);
    fs.utimesSync(file,1000000,1000000);
    const {token}=previewMigration(source,target);
    put(root,second,"alt");
    fs.utimesSync(file,1000000,1000000);
    assert.throws(()=>applyMigration(source,target,token,[slot,second]));
    assert.equal(exists(target,slot),false);
    assert.equal(read(target,second),side==="target" ? "alt" : "old");
  });

  for (const link of ["junction","hardlink"]) test(side+" "+link+" cannot redirect a preview or a pending write",t=>{
    const {tmp,source,target}=pair(t);
    for (const root of [source,target]) put(root,slot,root===source ? "new" : "old");
    const root=side==="source" ? source : target;
    const outside=path.join(tmp,"outside");
    const original=read(root,slot);
    put(outside,slot,original);
    const {token}=previewMigration(source,target);
    fs.unlinkSync(path.join(root,slot));
    if (link==="junction") {
      fs.rmdirSync(path.join(root,"save"));
      fs.symlinkSync(path.join(outside,"save"),path.join(root,"save"),"junction");
    } else fs.linkSync(path.join(outside,slot),path.join(root,slot));
    assert.throws(()=>applyMigration(source,target,token,[slot]));
    assert.throws(()=>previewMigration(source,target));
    assert.equal(read(outside,slot),original);
    assert.equal(read(target,slot),"old");
  });
}

test("rejects forged, unclassified or traversing selections before writing any valid slot",t=>{
  const {source,target}=pair(t);
  put(source,slot,"new");
  put(source,"save/plugin.rpgsave","opaque");
  put(target,third,"keep");
  const {token}=previewMigration(source,target);
  assert.equal(applyMigration(source,target,token,[]).files,0);
  assert.throws(()=>applyMigration(source,target,"forged",[slot]));
  for (const name of ["../Game.exe","save/../Game.exe",path.join(source,slot),"save/plugin.rpgsave",third,slot]) {
    assert.throws(()=>applyMigration(source,target,token,[slot,name]),name);
    assert.equal(exists(target,slot),false);
  }
  assert.equal(read(target,third),"keep");
});

test("a redirected backup directory stops migration before any save is changed",t=>{
  const {tmp,source,target}=pair(t);
  put(source,slot,"new");
  put(target,slot,"old");
  const {token}=previewMigration(source,target);
  const outside=path.join(tmp,"outside");
  fs.mkdirSync(outside);
  fs.mkdirSync(path.join(target,"yakusha"));
  fs.symlinkSync(outside,path.join(target,"yakusha","save-backups"),"junction");
  assert.throws(()=>applyMigration(source,target,token,[slot]));
  assert.deepEqual(fs.readdirSync(outside),[]);
  assert.equal(read(target,slot),"old");
});

test("a late copy failure restores overwritten slots and removes newly created ones",t=>{
  const {source,target}=pair(t);
  for (const name of [slot,second,third]) put(source,name,"new "+name);
  put(target,slot,"original");
  const {token}=previewMigration(source,target);
  const copy=fs.copyFileSync;
  const failure=Object.assign(new Error("simulated disk full"),{code:"ENOSPC"});
  t.mock.method(fs,"copyFileSync",(from,to,...args)=>{
    if (to===path.join(target,third)) {
      assert.equal(read(target,slot),"new "+slot);
      assert.equal(read(target,second),"new "+second);
      throw failure;
    }
    return copy(from,to,...args);
  });
  assert.throws(()=>applyMigration(source,target,token,[slot,second,third]),error=>error===failure);
  assert.equal(read(target,slot),"original");
  assert.equal(exists(target,second),false);
  assert.equal(exists(target,third),false);
  for (const name of [slot,second,third]) assert.equal(read(source,name),"new "+name);
});

test("same root, different engines and different game versions are incompatible",t=>{
  const {tmp,source,target}=pair(t);
  const mz=path.join(tmp,"MZ");
  game(mz,"mz");
  put(source,slot,"progress");
  assert.throws(()=>previewMigration(source,source));
  assert.throws(()=>previewMigration(source,mz));
  const {token}=previewMigration(source,target);
  const system="data/System.json";
  put(target,system,JSON.stringify({...JSON.parse(read(target,system)),versionId:12345}));
  assert.throws(()=>previewMigration(source,target));
  assert.throws(()=>applyMigration(source,target,token,[slot]));
  assert.equal(exists(target,slot),false);
});

for (const [engine,name] of [
  ["mz","save/file0.rmmzsave"],["rgss","Save/Save1.rvdata2"],
  ["krkr","savedata/data1.ksd"],["renpy","game/saves/1-2-LT1.save"],
]) test(engine+" migrates a local slot between matching unmarked games",t=>{
  const {source,target}=pair(t,engine);
  put(source,name,"progress");
  const {rows,token}=previewMigration(source,target);
  assert.equal(rows.find(r=>r.path===name && r.kind==="slot")?.status,"source-only");
  assert.equal(applyMigration(source,target,token,[name]).files,1);
  assert.equal(read(target,name),"progress");
  assert.equal(read(source,name),"progress");
});

test("independent copy refuses linked assets and cleans up the partial destination",t=>{
  const {tmp,source}=pair(t);
  const destination=path.join(tmp,"edition");
  saveDictionary(dictionaryPath(source),{game:"fixture",entries:{"はい":{text:"是"}}});
  const outside=path.join(tmp,"outside");
  put(outside,"asset","untouched");
  fs.symlinkSync(outside,path.join(source,"assets"),"junction");
  assert.throws(()=>createChineseCopy(source,destination,"Game.exe"));
  assert.equal(fs.existsSync(destination),false);
  assert.equal(read(outside,"asset"),"untouched");
});

test("independent Chinese copy excludes saves, keeps the original intact and accepts later migration",t=>{
  const {tmp,source,target}=pair(t);
  const destination=path.join(tmp,"独立 中文版");
  put(source,slot,"private progress");
  put(source,"yakusha/save-backups/old/file1.rpgsave","old progress");
  saveDictionary(dictionaryPath(source),{game:"fixture",entries:{"はい":{text:"是"}}});
  const plugins=read(source,"js/plugins.js");
  assert.throws(()=>createChineseCopy(source,target,"Game.exe"));
  assert.throws(()=>createChineseCopy(source,path.join(source,"nested"),"Game.exe"));
  const {root}=createChineseCopy(source,destination,"Game.exe");
  assert.equal(path.resolve(root),destination);
  assert.equal(read(root,"Game.exe"),"inert fixture");
  assert.equal(exists(root,slot),false);
  assert.equal(exists(root,"yakusha/save-backups"),false);
  assert.equal(fs.existsSync(dictionaryPath(root)),false);
  assert.equal(read(source,slot),"private progress");
  assert.equal(read(source,"js/plugins.js"),plugins);
  assert.notEqual(read(root,"js/plugins.js"),plugins);
  const {token}=previewMigration(source,root);
  applyMigration(source,root,token,[slot]);
  assert.equal(read(root,slot),"private progress");
  put(root,slot,"later progress");
  assert.equal(read(source,slot),"private progress");
});

test("independent copy never passes an existing directory to cpSync (Node 24.24)",t=>{
  const {tmp,source}=pair(t);
  const destination=path.join(tmp,"24.24 副本");
  saveDictionary(dictionaryPath(source),{game:"fixture",entries:{"はい":{text:"是"}}});
  const cp=fs.cpSync;
  t.mock.method(fs,"cpSync",(from,to,options)=>{
    if (fs.existsSync(to)) throw Object.assign(new Error("cpSync destination already exists"),{code:"ERR_FS_CP_EEXIST"});
    return cp(from,to,options);
  });
  const {root}=createChineseCopy(source,destination,"Game.exe");
  assert.equal(path.resolve(root),destination);
  assert.equal(exists(root,"Game.exe"),true);
});

test("preview refuses different RGSS save layouts",t=>{
  const {source,target}=pair(t,"rgss");
  put(source,"Save1.rvdata2","old");
  put(target,"Save/Save1.rvdata2","new");
  assert.throws(()=>previewMigration(source,target),/RGSS/);
});

test("KAG bookmarks appended to a BMP migrate as complete slots, plain thumbnails stay separate",t=>{
  const {source,target}=pair(t,"krkr");
  const image=Buffer.alloc(58);
  image.write("BM");
  image.writeUInt32LE(image.length,2);
  image.writeUInt32LE(54,10);
  const slot="savedata/data0.bmp", thumb="savedata/data1.bmp";
  const bookmark=Buffer.concat([image,Buffer.from("bookmark")]);
  put(source,slot,bookmark);
  put(source,thumb,image);
  const {rows,token}=previewMigration(source,target);
  assert.equal(rows.find(r=>r.path===slot).kind,"slot");
  assert.equal(rows.find(r=>r.path===thumb).kind,"thumbnail");
  applyMigration(source,target,token,[slot]);
  assert.deepEqual(fs.readFileSync(path.join(target,slot)),bookmark);
  assert.equal(exists(target,thumb),false);
});

for (const [engine,save] of [
  ["rgss","Save/Save1.rvdata2"],["krkr","savedata/data1.ksd"],
  ["renpy","game/saves/1-2-LT1.save"],["mz","save/file1.rmmzsave"],
]) test(engine+" independent copy builds a launcher without leaking saves or the working dictionary", async t=>{
  const {tmp,source}=pair(t,engine);
  put(source,save,"progress");
  if (engine==="krkr") {
    assert.ok((await runGuiCommand("extract",[source])).ok);
    assert.ok((await runGuiCommand("translate",[source],{flags:{provider:"mock"}})).translated>0);
  } else saveDictionary(dictionaryPath(source),{game:"fixture",entries:{"こんにちは":{text:"你好"}}});
  const {root}=createChineseCopy(source,path.join(tmp,"独立版"),"Game.exe");
  assert.ok(exists(root,(engine==="mz" ? "" : "YakushaPatch/")+"启动中文版.exe"));
  assert.equal(fs.existsSync(dictionaryPath(root)),false);
  assert.equal(exists(root,save),false);
  assert.equal(previewMigration(source,root).rows.find(r=>r.path===save)?.status,"source-only");
});
