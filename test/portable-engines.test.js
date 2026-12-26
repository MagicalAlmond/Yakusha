import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createHash,randomBytes} from "node:crypto";
import {crc32,inflateRawSync} from "node:zlib";
import {writeRgssProject} from "./rgss-fixture.js";
import {writeKrkrProject} from "./krkr-fixture.js";
import {nativeAssets} from "./rgss-native-fixture.js";
import {runGuiCommand} from "../gui/handlers.js";
import {projectState} from "../gui/project-state.js";
import {backupLocalSaves,localSaveState} from "../src/engines/save-files.js";
import {rememberDesktopShortcut,setDesktopShortcutTestRoot} from "../src/engines/desktop-shortcuts.js";
import {writeShortcut} from "./helpers/shortcut-links.js";

// CI has no untracked native/prebuilt directory; RGSS installs use the fixture.
process.env.YAKUSHA_NATIVE_ASSETS = nativeAssets().dir;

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

const portablePayloadNames = engine => engine==="rgss" ?
  ["yakusha_rgss_hook.dll","libunwind.dll","yakusha_injector.exe","bootstrap.rb","dictionary.txt"] :
  engine==="krkr" ? ["translation.bin"] : ["yakusha_portable.rpy"];

function treeSnapshot(dir,skip=new Set()) {
  const rows={};
  const walk=current=>{
    for (const entry of fs.readdirSync(current,{withFileTypes:true})) {
      const absolute=path.join(current,entry.name);
      const relative=path.relative(dir,absolute).replaceAll("\\","/");
      if (skip.has(relative)) continue;
      if (entry.isDirectory()) walk(absolute);
      else if (entry.isFile()) rows[relative]=createHash("sha256").update(fs.readFileSync(absolute)).digest("hex");
    }
  };
  walk(dir);
  return rows;
}

// Unpack the project's fixed ZIP format in-process. Windows tar decodes UTF-8
// names only through the active ANSI code page, so an English runner cannot
// read entries like "使用说明.txt" at all. Read local headers with the UTF-8
// flag (0x800), inflateRawSync, verify lengths/CRC and reject unsafe paths.
function extractZip(file,dir) {
  const bytes=fs.readFileSync(file), root=path.resolve(dir);
  const fail=message=>{ throw new Error("invalid ZIP "+file+": "+message); };
  let pos=0, count=0;
  while(pos+4<=bytes.length && bytes.readUInt32LE(pos)===0x04034b50) {
    if(pos+30>bytes.length) fail("truncated local header");
    const flags=bytes.readUInt16LE(pos+6), method=bytes.readUInt16LE(pos+8);
    const crc=bytes.readUInt32LE(pos+14), compressedSize=bytes.readUInt32LE(pos+18);
    const size=bytes.readUInt32LE(pos+22), nameLength=bytes.readUInt16LE(pos+26);
    const extraLength=bytes.readUInt16LE(pos+28);
    if(flags!==0x800 || method!==8 || extraLength!==0) fail("unexpected header flags at "+pos);
    const nameEnd=pos+30+nameLength, dataStart=nameEnd+extraLength, dataEnd=dataStart+compressedSize;
    if(nameEnd>bytes.length || dataEnd>bytes.length) fail("truncated entry payload at "+pos);
    const name=bytes.toString("utf8",pos+30,nameEnd);
    const parts=name.split("/");
    if(!name || name.includes("\\") || name.includes("\0") ||
       !parts.every(part=>part && part!=="." && part!==".." && !part.includes(":"))) fail("unsafe entry name "+JSON.stringify(name));
    const target=path.resolve(root,...parts);
    if(!target.startsWith(root+path.sep)) fail("entry escapes destination: "+name);
    const body=inflateRawSync(bytes.subarray(dataStart,dataEnd));
    if(body.length!==size) fail("uncompressed length mismatch for "+name);
    if(crc32(body)!==crc) fail("CRC mismatch for "+name);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,body);
    count++;
    pos=dataEnd;
  }
  if(count===0) fail("no local entries");
  if(pos+4>bytes.length || bytes.readUInt32LE(pos)!==0x02014b50) fail("missing central directory");
  if(bytes.length<22 || bytes.readUInt32LE(bytes.length-22)!==0x06054b50) fail("missing end record");
  if(bytes.readUInt32LE(bytes.length-6)!==pos) fail("central directory offset mismatch");
  return count;
}

// Shortcut fields are read and edited through Shell.Application's
// FolderItem.GetLink object, which marshals Path, WorkingDirectory, Arguments
// and icon strings through Unicode BSTRs. The probe copy keeps only the outer
// .lnk path ASCII; bytes saved on the probe are copied back to the real path.
function withShortcutProbe(file,base,callback) {
  const roots=[base,os.tmpdir()].filter(value=>typeof value==="string" && /^[\x20-\x7e]+$/.test(value));
  assert.ok(roots.length>0,"a pure ASCII scratch directory is required for the shortcut probe");
  const probe=path.join(roots[0],"yakusha-link-"+randomBytes(8).toString("hex")+".lnk");
  assert.match(probe,/^[\x20-\x7e]+$/);
  assert.equal(fs.existsSync(probe),false);
  fs.copyFileSync(file,probe);
  try {
    const run=command=>{
      const result=spawnSync("powershell.exe",["-NoProfile","-NonInteractive","-Command",command],
        {env:{...process.env,LINK_FILE:probe},windowsHide:true,timeout:30000,encoding:"utf8"});
      assert.equal(result.status,0,result.error?.message || result.stderr);
      return result;
    };
    return callback(run,probe);
  } finally {
    fs.rmSync(probe,{force:true});
    assert.equal(fs.existsSync(probe),false,"shortcut probe file must be cleaned up");
  }
}
// ShellLink canonicalizes 8.3 short temp paths to long paths; compare the
// resolved file names on both sides of each shortcut assertion.
function realPath(file) {
  try { return fs.realpathSync.native(file); } catch { return path.resolve(file); }
}

const READ_LINK_PS=[
  "$ErrorActionPreference='Stop'",
  "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
  "$shell=New-Object -ComObject Shell.Application",
  "$path=$env:LINK_FILE",
  "$folder=$shell.NameSpace([IO.Path]::GetDirectoryName($path))",
  "$link=$folder.ParseName([IO.Path]::GetFileName($path)).GetLink",
  "$icon=''",
  "$iconIndex=$link.GetIconLocation([ref]$icon)",
  "[pscustomobject]@{target=$link.Path;workingDirectory=$link.WorkingDirectory;arguments=$link.Arguments;iconPath=$icon;iconIndex=$iconIndex} | ConvertTo-Json -Compress",
].join("; ");
function editLinkScript(value) {
  return [
    "$ErrorActionPreference='Stop'",
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    "$shell=New-Object -ComObject Shell.Application",
    "$path=$env:LINK_FILE",
    "$folder=$shell.NameSpace([IO.Path]::GetDirectoryName($path))",
    "$name=[IO.Path]::GetFileName($path)",
    "$link=$folder.ParseName($name).GetLink",
    "$icon=''",
    "$iconIndex=$link.GetIconLocation([ref]$icon)",
    "$before=[pscustomobject]@{target=$link.Path;workingDirectory=$link.WorkingDirectory;arguments=$link.Arguments;iconPath=$icon;iconIndex=$iconIndex}",
    "$link.Arguments='"+value+"'",
    "$link.Save()",
    "$link2=$folder.ParseName($name).GetLink",
    "$icon2=''",
    "$iconIndex2=$link2.GetIconLocation([ref]$icon2)",
    "$after=[pscustomobject]@{target=$link2.Path;workingDirectory=$link2.WorkingDirectory;arguments=$link2.Arguments;iconPath=$icon2;iconIndex=$iconIndex2}",
    "[pscustomobject]@{before=$before;after=$after} | ConvertTo-Json -Compress -Depth 4",
  ].join("; ");
}
function readShortcut(file,base) {
  return withShortcutProbe(file,base,run=>{
    const read=run(READ_LINK_PS);
    const link=JSON.parse(read.stdout.trim());
    assert.equal(typeof link.target,"string");
    assert.equal(typeof link.workingDirectory,"string");
    assert.equal(typeof link.arguments,"string");
    assert.equal(typeof link.iconPath,"string");
    assert.equal(typeof link.iconIndex,"number");
    return link;
  });
}
function editShortcutArguments(file,base,value) {
  assert.match(value,/^[A-Za-z0-9 _-]+$/);
  return withShortcutProbe(file,base,(run,probe)=>{
    const edit=run(editLinkScript(value));
    const change=JSON.parse(edit.stdout.trim());
    assert.equal(change.after.arguments,value);
    assert.equal(change.after.target,change.before.target);
    assert.equal(change.after.workingDirectory,change.before.workingDirectory);
    assert.equal(change.after.iconPath,change.before.iconPath);
    assert.equal(change.after.iconIndex,change.before.iconIndex);
    fs.copyFileSync(probe,file);
    return change;
  });
}

for (const engine of ["rgss","krkr","renpy"]) {
  test(engine+" product install, update, launch state and uninstall ignore broken external save config",async t=>{
    const {cmd,root,dictionary}=await setup(t,engine);
    const rel={
      rgss:"Save1.rvdata",
      krkr:"savedata/data0.bmp",
      renpy:"game/saves/1-2-LT1.save",
    }[engine];
    const saveFile=path.join(root,...rel.split("/"));
    fs.mkdirSync(path.dirname(saveFile),{recursive:true});
    fs.writeFileSync(saveFile,"original progress");
    const config=path.join(root,"yakusha","save-paths.json");
    fs.mkdirSync(path.dirname(config),{recursive:true});
    fs.writeFileSync(config,"{broken external config");
    const beforeConfig=fs.readFileSync(config);
    const beforeSave=fs.readFileSync(saveFile);
    assert.ok((await cmd("install",{dual:true,"dry-run":true})).ok);
    const installed=await cmd("install",{dual:true});
    assert.ok(installed.ok,installed.error?.message);
    assert.equal(installed.shared.slots,1);
    assert.equal(fs.readFileSync(path.join(installed.shared.backup.folder,...rel.split("/")),"utf8"),"original progress");
    assert.deepEqual(fs.readFileSync(config),beforeConfig);
    assert.deepEqual(fs.readFileSync(saveFile),beforeSave);
    const state=projectState(root,engine,{external:false});
    assert.equal(state.ok,true);
    assert.equal(state.installed,true);
    assert.equal(state.shared?.external,true);
    assert.equal(state.saves.unavailable,undefined);
    assert.equal(state.saves.slots,1);
    assert.equal(state.saves.externals,undefined);
    assert.deepEqual(fs.readFileSync(config),beforeConfig);
    const updated=await cmd("install");
    assert.ok(updated.ok,updated.error?.message);
    assert.equal(updated.shared?.external,true);
    assert.deepEqual(fs.readFileSync(config),beforeConfig);
    assert.deepEqual(fs.readFileSync(saveFile),beforeSave);
    const removed=await cmd("uninstall");
    assert.ok(removed.ok,removed.error?.message);
    assert.equal(projectState(root,engine,{external:false}).installed,false);
    assert.deepEqual(fs.readFileSync(config),beforeConfig);
    assert.deepEqual(fs.readFileSync(saveFile),beforeSave);
    assert.ok(fs.existsSync(dictionary));
  });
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

  test(engine+" relocated offline ZIP creates a verified Windows shortcut without overwriting files",
    {skip:process.platform!=="win32"},async t=>{
    const {cmd,root,zip}=await setup(t,engine);
    const out=await cmd("export",{format:"patch",out:zip,exe:"Game.exe"});
    assert.ok(out.ok,out.error?.message);
    const base=path.dirname(root), desktop=path.join(base,"Desktop"), copy=path.join(base,"移动 后");
    fs.mkdirSync(desktop);
    extractZip(zip,root);
    fs.renameSync(root,copy);
    const dir=path.join(copy,"YakushaPatch"), launcher=path.join(dir,"启动中文版.exe");
    const tool=path.join(dir,"创建桌面快捷方式.exe");
    assert.equal(fs.existsSync(path.join(dir,".yakusha-local.json")),false);
    assert.match(fs.readFileSync(path.join(dir,"使用说明.txt"),"utf8"),/创建桌面快捷方式/);
    const create=expected=>{
      const proc=spawnSync(tool,["--shortcut",desktop],{windowsHide:true,timeout:15000,encoding:"utf8"});
      assert.equal(proc.status,expected,proc.error?.message || proc.stderr);
    };
    const existing="移动 后 - 中文版.lnk", name="移动 后 - 中文版 (2).lnk";
    fs.writeFileSync(path.join(desktop,existing),"keep");
    const bytes=fs.readFileSync(launcher);
    fs.unlinkSync(launcher);
    create(1);
    fs.writeFileSync(launcher,"modified");
    create(1);
    assert.deepEqual(fs.readdirSync(desktop),[existing]);
    fs.writeFileSync(launcher,bytes);
    create(0);
    create(0);
    assert.deepEqual(fs.readdirSync(desktop).sort(),[existing,name].sort());
    assert.equal(fs.readFileSync(path.join(desktop,existing),"utf8"),"keep");
    const link=readShortcut(path.join(desktop,name),base);
    assert.equal(realPath(link.target),realPath(launcher));
    assert.equal(realPath(link.workingDirectory),realPath(copy));
    assert.equal(realPath(link.iconPath),realPath(path.join(copy,"Game.exe")));
    assert.equal(link.iconIndex,0);
    assert.equal(link.arguments,"");
    fs.appendFileSync(path.join(copy,"Game.exe"),"changed");
    create(1);
  });

  test(engine+" offline ZIP shortcut rejects invalid inputs and never overwrites collisions",
    {skip:process.platform!=="win32"},async t=>{
    const {cmd,root,zip}=await setup(t,engine);
    const out=await cmd("export",{format:"patch",out:zip,exe:"Game.exe"});
    assert.ok(out.ok,out.error?.message);
    const base=path.dirname(root),desktop=path.join(base,"桌面 目录");
    fs.mkdirSync(desktop);
    extractZip(zip,root);
    const dir=path.join(root,"YakushaPatch"),tool=path.join(dir,"创建桌面快捷方式.exe");
    const launcher=path.join(dir,"启动中文版.exe"),game=path.join(root,"Game.exe");
    const run=(args,exe=tool)=>spawnSync(exe,args,{windowsHide:true,timeout:15000,encoding:"utf8"});
    const expect=(args,status,exe=tool)=>{
      const proc=run(args,exe);
      assert.equal(proc.status,status,proc.error?.message || proc.stderr);
    };
    expect(["--shortcut"],2);
    expect(["--shortcut","relative"],2);
    expect(["--shortcut",desktop,"extra"],2);
    expect(["--shortcut",desktop],2,launcher);
    expect(["--unknown"],2);
    expect(["--shortcut",path.join(base,"missing")],1);
    const desktopFile=path.join(base,"desktop-file");
    fs.writeFileSync(desktopFile,"not a directory");
    expect(["--shortcut",desktopFile],1);
    assert.deepEqual(fs.readdirSync(desktop),[]);
    const gameBytes=fs.readFileSync(game);
    fs.unlinkSync(game);
    expect(["--shortcut",desktop],1);
    fs.writeFileSync(game,gameBytes);
    fs.appendFileSync(game,"!");
    expect(["--shortcut",desktop],1);
    fs.writeFileSync(game,gameBytes);
    const payload=path.join(dir,engine==="rgss"?"dictionary.txt":engine==="krkr"?"translation.bin":"yakusha_portable.rpy");
    const payloadBytes=fs.readFileSync(payload);
    fs.appendFileSync(payload,"!");
    expect(["--shortcut",desktop],1);
    fs.writeFileSync(payload,payloadBytes);
    const manifest=path.join(dir,"manifest.json"),manifestBytes=fs.readFileSync(manifest);
    fs.writeFileSync(manifest,"{");
    expect(["--shortcut",desktop],1);
    fs.writeFileSync(manifest,manifestBytes);
    assert.deepEqual(fs.readdirSync(desktop),[]);
    const title=path.basename(root)+" - 中文版",collision=path.join(desktop,title+".lnk");
    fs.mkdirSync(collision);
    expect(["--shortcut",desktop],0);
    const valid=path.join(desktop,title+" (2).lnk");
    assert.ok(fs.statSync(collision).isDirectory());
    assert.ok(fs.statSync(valid).isFile());
    const validBytes=fs.readFileSync(valid);
    expect(["--shortcut",desktop],0);
    assert.ok(fs.readFileSync(valid).equals(validBytes));
    editShortcutArguments(valid,base,"--keep");
    const edited=fs.readFileSync(valid);
    const editedLink=readShortcut(valid,base);
    assert.equal(realPath(editedLink.target),realPath(launcher));
    assert.equal(realPath(editedLink.workingDirectory),realPath(root));
    assert.equal(realPath(editedLink.iconPath),realPath(game));
    assert.equal(editedLink.iconIndex,0);
    assert.equal(editedLink.arguments,"--keep");
    expect(["--shortcut",desktop],0);
    const third=path.join(desktop,title+" (3).lnk");
    assert.ok(fs.readFileSync(valid).equals(edited));
    assert.ok(fs.statSync(third).isFile());
    const link=readShortcut(third,base);
    assert.equal(realPath(link.target),realPath(launcher));
    assert.equal(realPath(link.workingDirectory),realPath(root));
    assert.equal(realPath(link.iconPath),realPath(game));
    assert.equal(link.iconIndex,0);
    assert.equal(link.arguments,"");
    assert.deepEqual(fs.readdirSync(desktop).sort(),[title+".lnk",title+" (2).lnk",title+" (3).lnk"].sort());
  });

  test(engine+" offline delta validates base, updates payloads and rolls back",
    {skip:process.platform!=="win32"},async t=>{
    const {cmd,root,zip}=await setup(t,engine);
    const dictionaryPath=path.join(root,"yakusha","dictionary.json");
    const originalDictionary=fs.readFileSync(dictionaryPath);
    const full=await cmd("export",{format:"patch",out:zip,exe:"Game.exe"});
    assert.ok(full.ok,full.error?.message);
    const baseBytes=fs.readFileSync(zip);
    const updateZip=zip+".update.zip";
    const opts={format:"delta",base:zip,out:updateZip};
    assert.equal((await cmd("export",{...opts,base:undefined})).ok,false);
    assert.equal((await cmd("export",{...opts,out:zip})).ok,false);
    assert.equal((await cmd("export",opts)).ok,false);
    fs.writeFileSync(zip,baseBytes.subarray(0,baseBytes.length-4));
    assert.equal((await cmd("export",opts)).ok,false);
    fs.writeFileSync(zip,baseBytes);
    const draft=JSON.parse(originalDictionary);
    Object.values(draft.entries)[0].text+="!";
    fs.writeFileSync(dictionaryPath,JSON.stringify(draft));
    const game=path.join(root,"Game.exe");
    const gameBytes=fs.readFileSync(game);
    fs.appendFileSync(game,"!");
    assert.equal((await cmd("export",opts)).ok,false);
    fs.writeFileSync(game,gameBytes);
    const delta=await cmd("export",opts);
    assert.ok(delta.ok,delta.error?.message);
    assert.equal(delta.bytes,fs.statSync(updateZip).size);
    assert.ok(fs.readFileSync(zip).equals(baseBytes));
    extractZip(zip,root);
    const patchDir=path.join(root,"YakushaPatch");
    const manifestFile=path.join(patchDir,"manifest.json");
    const oldManifest=fs.readFileSync(manifestFile);
    const oldLauncher=fs.readFileSync(path.join(patchDir,"启动中文版.exe"));
    const oldNotes=fs.readFileSync(path.join(patchDir,"使用说明.txt"));
    const beforePatch=treeSnapshot(patchDir);
    const beforeGame=treeSnapshot(root,new Set(["YakushaPatch","YakushaUpdate"]));
    extractZip(updateZip,root);
    const updateDir=path.join(root,"YakushaUpdate");
    assert.deepEqual(fs.readdirSync(updateDir).sort(),
      ["manifest.json","payload.delta","使用说明.txt","更新汉化.exe"].sort());
    const notes=fs.readFileSync(path.join(updateDir,"使用说明.txt"),"utf8");
    assert.match(notes,/YakushaUpdate/);
    assert.match(notes,/更新汉化\.exe/);
    const newManifestBytes=fs.readFileSync(path.join(updateDir,"manifest.json"));
    const newManifest=JSON.parse(newManifestBytes);
    assert.ok(!oldManifest.equals(newManifestBytes));
    const names=portablePayloadNames(engine);
    assert.equal(newManifest.hashes.length,names.length);
    const apply=expected=>{
      const proc=spawnSync(path.join(updateDir,"更新汉化.exe"),["--update"],
        {windowsHide:true,timeout:15000,encoding:"utf8"});
      assert.equal(proc.status,expected,proc.error?.message || proc.stderr);
    };
    const deltaFile=path.join(updateDir,"payload.delta");
    const deltaBytes=fs.readFileSync(deltaFile);
    for (const pos of [0,5,Math.min(40,deltaBytes.length-1),deltaBytes.length-1]) {
      const bad=Buffer.from(deltaBytes);
      bad[pos]^=128;
      fs.writeFileSync(deltaFile,bad);
      apply(1);
      assert.deepEqual(treeSnapshot(patchDir),beforePatch);
    }
    fs.writeFileSync(deltaFile,deltaBytes);
    const receipt=path.join(patchDir,".yakusha-local.json");
    fs.writeFileSync(receipt,"{}");
    const withReceipt=treeSnapshot(patchDir);
    apply(1);
    assert.deepEqual(treeSnapshot(patchDir),withReceipt);
    fs.unlinkSync(receipt);
    fs.renameSync(deltaFile,deltaFile+".bak");
    apply(1);
    assert.deepEqual(treeSnapshot(patchDir),beforePatch);
    fs.renameSync(deltaFile+".bak",deltaFile);
    fs.chmodSync(manifestFile,0o444);
    try {
      apply(1);
      assert.deepEqual(treeSnapshot(patchDir),beforePatch);
    } finally { fs.chmodSync(manifestFile,0o666); }
    fs.appendFileSync(game,"!");
    apply(1);
    assert.deepEqual(treeSnapshot(patchDir),beforePatch);
    fs.writeFileSync(game,gameBytes);
    apply(0);
    assert.ok(fs.readFileSync(manifestFile).equals(newManifestBytes));
    for (let i=0;i<names.length;i++) {
      assert.equal(createHash("sha256").update(fs.readFileSync(path.join(patchDir,names[i]))).digest("hex"),
        newManifest.hashes[i]);
    }
    assert.ok(fs.readFileSync(path.join(patchDir,"启动中文版.exe")).equals(oldLauncher));
    assert.ok(fs.readFileSync(path.join(patchDir,"使用说明.txt")).equals(oldNotes));
    assert.deepEqual(treeSnapshot(root,new Set(["YakushaPatch","YakushaUpdate"])),beforeGame);
    assert.equal(check(patchDir),0);
    const afterPatch=treeSnapshot(patchDir);
    apply(0);
    assert.deepEqual(treeSnapshot(patchDir),afterPatch);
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
    assert.equal(fs.existsSync(path.join(dir,"创建桌面快捷方式.exe")),false);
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

  test(engine+" local uninstall removes verified tracked desktop shortcuts",
    {skip:process.platform!=="win32"},async t=>{
    const {cmd,root,dir}=await setup(t,engine);
    assert.ok((await cmd("install",{dual:true,exe:"Game.exe"})).ok);
    const desktop=path.join(path.dirname(root),"桌面 "+engine);
    fs.mkdirSync(desktop);
    setDesktopShortcutTestRoot(desktop);
    t.after(()=>setDesktopShortcutTestRoot(null));
    const launcher=path.join(dir,"启动中文版.exe"),game=path.join(root,"Game.exe");
    const ledger=path.join(root,"yakusha","desktop-shortcuts.json");
    const ours=path.join(desktop,"游戏 空格 - 中文版.lnk"),kept=path.join(desktop,"Kept.lnk");
    writeShortcut(ours,{target:launcher,cwd:root,iconPath:game});
    writeShortcut(kept,{target:launcher,cwd:root,iconPath:game,args:"--keep"});
    rememberDesktopShortcut(root,{file:ours,target:launcher,cwd:root,icon:game+",0"});
    rememberDesktopShortcut(root,{file:kept,target:launcher,cwd:root,icon:game+",0"});
    const dry=await cmd("uninstall",{"dry-run":true});
    assert.ok(dry.ok,dry.error?.message);
    assert.ok(fs.existsSync(ours));
    assert.ok(fs.existsSync(kept));
    assert.equal(fs.existsSync(ledger),true);
    const out=await cmd("uninstall");
    assert.ok(out.ok,out.error?.message);
    assert.equal(out.removed,true);
    assert.equal(fs.existsSync(ours),false);
    assert.equal(fs.existsSync(kept),true);
    assert.equal(fs.existsSync(ledger),false);
    assert.ok((await cmd("uninstall")).ok);
    assert.equal(fs.existsSync(kept),true);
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
