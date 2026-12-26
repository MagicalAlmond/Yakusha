// FROZEN COMPATIBILITY ONLY (2026-12-26 scope correction). Independent
// Chinese copies, bidirectional save migration and external-directory pairing
// are not part of the default product or future roadmap. The default GUI no
// longer exposes them and normal install/launch/shortcut flows never call this
// module. Keep it, its data formats and its tests for old GUI IPC clients and
// existing copies/backups; do not extend this file as a product feature.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {detectProject} from "./registry.js";
import {externalEngine, fingerprint, assertPortableIdle, installPortable} from "./portable.js";
import {databaseDigest, entryPlan} from "./rm/patch-export.js";
import {layouts, externalSaveDirs, validateExternalSaveDir, externalPrefix} from "./save-files.js";
import {writeBytesAtomic} from "../core/atomic.js";
import {launchDirectory, GAME_LAUNCHER} from "./launch.js";
import {sharedState} from "./rm/shared.js";
import {readPatchManifest} from "./krkr/patch.js";
import {dictionaryPath, loadDictionary, translatedOnly} from "../core/dict.js";
import {verifyDictionary} from "../pipeline/verify.js";

const fail = message => { throw Object.assign(new Error(message),{code:"E_IO"}); };
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const stat = file => fs.lstatSync(file,{throwIfNoEntry:false});
const digest = file => hash(fs.readFileSync(file));
const inside = (root,file) => {
  const rel=path.relative(root,file);
  return !path.isAbsolute(rel) && rel!==".." && !rel.startsWith(".."+path.sep);
};

function directory(dir) {
  const info=stat(dir);
  if (info && !info.isDirectory()) fail("目录包含链接或无效路径。");
  return !!info;
}

function regular(file) {
  const info=stat(file);
  if (!info?.isFile() || info.nlink!==1) fail("拒绝链接或无效文件。");
}

function game(root) {
  if (!path.isAbsolute(root) || !directory(root) || path.relative(fs.realpathSync(root),root)) fail("请选择无链接的游戏目录。");
  const result=detectProject(root);
  if (!result.ok) fail("无法识别游戏。");
  const {project}=result;
  if (path.relative(root,project.root) && path.relative(root,launchDirectory(project))) fail("请直接选择游戏目录。");
  directory(project.root);
  directory(path.join(project.root,"yakusha"));
  if (externalEngine(project.engine)) assertPortableIdle(project);
  return result;
}

function version(project) {
  const {engine,root,dataDir}=project;
  if (externalEngine(engine)) {
    const sub=engine==="renpy" ? "game" : engine==="krkr" && dataDir!==root ? "data" : "";
    return fingerprint(project,sub);
  }
  directory(dataDir);
  directory(path.join(root,"js"));
  const core=path.join(root,"js",project.bundled ? "game.js" : engine==="mv" ? "rpg_core.js" : "rmmz_core.js");
  regular(core);
  return databaseDigest(project)+digest(core)+entryPlan(project).entry;
}

function classify(project,name,bytes) {
  const {engine}=project;
  if (engine==="mv" || engine==="mz") {
    if (/^(file|save)\d+\.(png|jpe?g)$/i.test(name)) return "thumbnail";
    if (!name.toLowerCase().endsWith(engine==="mv" ? ".rpgsave" : ".rmmzsave")) return "unknown";
    const base=path.parse(name).name.toLowerCase();
    if (/^(file|save)\d+$/.test(base)) return "slot";
    if (base==="global") return "global";
    return base==="config" ? "system" : "unknown";
  }
  if (!layouts[engine].include.test(name)) return "unknown";
  if (engine==="rgss" && !name.toLowerCase().endsWith([null,".rxdata",".rvdata",".rvdata2"][project.version])) return "unknown";
  if (engine==="krkr" && /\.bmp$/i.test(name)) {
    // KAG appends the bookmark after the BMP's declared file size. The entire
    // file is needed to load that slot. Never split or interpret the bookmark.
    if (bytes.length>=54 && bytes.toString("latin1",0,2)==="BM") {
      const size=bytes.readUInt32LE(2), pixels=bytes.readUInt32LE(10);
      if (pixels>=26 && pixels<size && size<bytes.length) return "slot";
    }
    return "thumbnail";
  }
  return layouts[engine].slot.test(name) ? "slot" : "system";
}

function scan(project,externals) {
  const files=new Map();
  for (const dir of layouts[project.engine]?.dirs || ["save"]) {
    let folder=project.root;
    for (const part of dir.split("/").filter(Boolean)) {
      folder=path.join(folder,part);
      if (!directory(folder)) break;
    }
    if (!fs.existsSync(folder)) continue;
    for (const name of fs.readdirSync(folder).sort()) {
      if (!dir && !layouts.rgss.include.test(name)) continue;
      const file=path.join(folder,name);
      if (stat(file)?.isDirectory()) continue;
      regular(file);
      const relative=dir ? dir+"/"+name : name;
      const key=relative.toLowerCase();
      if (files.has(key)) fail("存档文件名重复。");
      const bytes=fs.readFileSync(file);
      files.set(key,{path:relative,kind:classify(project,name,bytes),hash:hash(bytes)});
    }
  }
  const include=layouts[project.engine]?.include;
  for (let index=0;index<externals.length;index+=1) {
    const root=externals[index];
    const prefix=externalPrefix(externals.length,index);
    for (const name of fs.readdirSync(root).sort()) {
      if (!include || !include.test(name)) continue;
      const file=path.join(root,name);
      regular(file);
      const relative=prefix+name;
      const key=relative.toLowerCase();
      if (files.has(key)) fail("存档文件名重复。");
      const bytes=fs.readFileSync(file);
      files.set(key,{path:relative,kind:classify(project,name,bytes),hash:hash(bytes)});
    }
  }
  return files;
}

function savePath(project,relative,externals) {
  if (!relative.startsWith("external/")) return path.join(project.root,relative);
  if (!externals.length) fail("外部存档路径无效。");
  let root, name;
  if (externals.length===1) {
    root=externals[0];
    name=relative.slice("external/".length);
  } else {
    const match=/^external\/(\d+)\/([^/\\]+)$/.exec(relative);
    if (!match) fail("外部存档路径无效。");
    const index=Number(match[1]);
    if (!Number.isInteger(index) || index<1 || index>externals.length) fail("外部存档路径无效。");
    root=externals[index-1];
    name=match[2];
  }
  if (!name || name==="." || name===".." || name.includes("/") || name.includes("\\")) {
    fail("外部存档路径无效。");
  }
  return path.join(validateExternalSaveDir(project,root),name);
}

function plan(source,target) {
  const a=game(source).project, b=game(target).project;
  if (inside(a.root,b.root) || inside(b.root,a.root)) fail("请选择两个互不包含的游戏目录。");
  if (a.engine!==b.engine || a.version!==b.version) fail("游戏引擎或版本不匹配。");
  const id=version(a);
  if (id!==version(b)) fail("游戏数据版本不匹配。");
  const sourceExternal=externalSaveDirs(a), targetExternal=externalSaveDirs(b);
  if (sourceExternal.length!==targetExternal.length) {
    fail("外部存档目录需要在两边都配置且数量一致（来源 "+sourceExternal.length+" 个，目标 "+targetExternal.length+" 个）。");
  }
  const left=scan(a,sourceExternal), right=scan(b,targetExternal);
  if (a.engine==="rgss") {
    const locations=new Set([...left.values(),...right.values()]
      .filter(row=>row.kind==="slot" && !row.path.startsWith("external/"))
      .map(row=>path.posix.dirname(row.path)));
    if (locations.size>1) fail("RGSS 存档分布在不同目录，请先核对存档布局。");
  }
  const token=hash(JSON.stringify([a.root,b.root,a.engine,id,sourceExternal,targetExternal,[...left],[...right]]));
  const rows=Array.from(new Set([...left.keys(),...right.keys()]),key=>{
    const from=left.get(key), to=right.get(key);
    const {path,kind}=from || to;
    const status=kind==="unknown" ? "unknown" : !from ? "target-only" : !to ? "source-only" :
      from.hash===to.hash ? "same" : "conflict";
    return {path,kind,status};
  });
  return {token,rows,left,right,a,b,external:{
    source:sourceExternal[0] || "", target:targetExternal[0] || "",
    sources:sourceExternal, targets:targetExternal,
  }};
}

export function previewMigration(source,target) {
  const {token,rows,external}=plan(source,target);
  return {token,rows,external};
}

function checkedCopy(src,dest,expected) {
  regular(src);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL);
  if (digest(dest)!==expected) fail("文件已变化，请重新预览。");
}

export function applyMigration(source,target,token,paths) {
  const current=plan(source,target);
  if (current.token!==token) fail("预览已过期，请重新预览。");
  const {a,b,left,right,rows,external}=current;
  const allowed=new Set(rows.filter(r=>["source-only","conflict"].includes(r.status)).map(r=>r.path));
  if (!Array.isArray(paths) || new Set(paths).size!==paths.length || paths.some(p=>!allowed.has(p))) fail("无效的存档选择。");
  if (!paths.length) return {files:0,backup:""};
  for (const dir of external.sources) validateExternalSaveDir(a,dir);
  for (const dir of external.targets) validateExternalSaveDir(b,dir);
  const parent=path.join(b.root,"yakusha","save-backups");
  directory(parent);
  fs.mkdirSync(parent,{recursive:true});
  const backup=fs.mkdtempSync(path.join(parent,"migration-"));
  const stage=fs.mkdtempSync(path.join(parent,".staging-"));
  const changes=[];
  try {
    for (const old of right.values()) {
      if (old.kind!=="unknown") checkedCopy(savePath(b,old.path,external.targets),path.join(backup,old.path),old.hash);
    }
    for (const p of paths) checkedCopy(savePath(a,p,external.sources),path.join(stage,p),left.get(p.toLowerCase()).hash);
    for (const p of paths) {
      const old=right.get(p.toLowerCase());
      const dest=savePath(b,old?.path || p,external.targets);
      const dir=path.dirname(dest);
      const isExternal=p.startsWith("external/");
      if (b.engine==="renpy") directory(path.join(b.root,"game"));
      if (!isExternal) directory(dir);
      if (!isExternal) fs.mkdirSync(dir,{recursive:true});
      if (old) {
        regular(dest);
        if (digest(dest)!==old.hash) fail("目标存档已变化，请重新预览。");
        if (isExternal) writeBytesAtomic(dest,fs.readFileSync(path.join(stage,p)));
        else fs.renameSync(path.join(stage,p),dest);
      } else {
        fs.copyFileSync(path.join(stage,p),dest,fs.constants.COPYFILE_EXCL);
      }
      changes.push({dest,old,isExternal});
    }
    return {files:paths.length,backup};
  } catch (error) {
    let failed=false;
    for (const {dest,old,isExternal} of changes.reverse()) {
      try {
        if (old) {
          if (isExternal) writeBytesAtomic(dest,fs.readFileSync(path.join(backup,old.path)));
          else fs.copyFileSync(path.join(backup,old.path),dest);
        } else fs.unlinkSync(dest);
      } catch { failed=true; }
    }
    if (failed) fail("回滚不完整，请从备份恢复："+backup);
    throw error;
  } finally {
    fs.rmSync(stage,{recursive:true,force:true});
  }
}

// Reserve a new directory before copying. Never merge with an existing tree.
// Rebuild the launchers from the working dictionary, leaving editor state behind.
export function createChineseCopy(root,destination,exe) {
  const {project,adapter}=game(root);
  const external=externalEngine(project.engine);
  const host=external ? project.root : launchDirectory(project);
  if (project.engine==="krkr" && readPatchManifest(project)) fail("请先卸载本地 XP3 翻译补丁。");
  if (!path.isAbsolute(destination) || stat(destination) || inside(host,destination) ||
      path.relative(fs.realpathSync(path.dirname(destination)),path.dirname(destination))) {
    fail("请选择游戏目录外尚不存在的新目录。");
  }
  const file=dictionaryPath(project.root);
  regular(file);
  const dict=loadDictionary(file);
  const embed=translatedOnly(dict,{scenes:true});
  if (!Object.keys(embed).length) fail("词典没有可用译文。");
  if (verifyDictionary(dict,{profile:adapter.profile}).errors) fail("请先修复译文校验错误。");
  const skip=new Set(["yakusha",...(layouts[project.engine]?.dirs || ["save"])].filter(Boolean).map(name=>name.toLowerCase()));
  if (external) skip.add("yakushapatch");
  else if (sharedState(project.root).conflict) fail("中文启动器与已有文件冲突。");
  const output=path.join(destination,path.relative(host,project.root));
  const include = src => {
    const rel=path.relative(project.root,src).replaceAll("\\","/").toLowerCase();
    if (skip.has(rel) || (project.engine==="rgss" && layouts.rgss.include.test(rel))) return false;
    if (!external && src===path.join(host,GAME_LAUNCHER)) return false;
    if (!stat(src)?.isDirectory()) regular(src);
    return true;
  };
  // Reserve the new directory first, then copy each top-level entry into a
  // path that does not exist yet. Node 24.24 rejects cpSync onto an existing
  // destination even with recursive:true (ERR_FS_CP_EEXIST).
  fs.mkdirSync(destination);
  try {
    for (const name of fs.readdirSync(host)) {
      fs.cpSync(path.join(host,name),path.join(destination,name),{recursive:true,force:false,errorOnExist:true,filter:include});
    }
    const copy=game(output).project;
    if (copy.engine!==project.engine || version(copy)!==version(project)) fail("副本数据校验失败。");
    if (external) installPortable(copy,dict,{exe,copySource:project});
    else adapter.installRuntime(copy,{dual:true,exe,embed});
    return {root:output};
  } catch (error) {
    fs.rmSync(destination,{recursive:true,force:true});
    throw error;
  }
}
