// Offline launch pairs for games without the MV/MZ plugin loader.
import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {spawn,spawnSync} from "node:child_process";
import {VERSION} from "../version.js";
import {translatedOnly} from "../core/dict.js";
import {assertInsideRoot} from "../core/paths.js";
import {patchZip} from "./rm/zip.js";
import {renderPatch, readPatchManifest} from "./krkr/patch.js";
import {buildDictionaryText, COMPONENT_FILES, verifyAssets, packageAssetsDir} from "./rgss/native.js";
import {renderTranslationFile} from "./renpy/runtime.js";
import {selectExecutable,childEnvironment,localeEmulatorPath} from "./launch.js";
import {backupLocalSaves,localSaveState} from "./save-files.js";

export const externalEngine = id => ["rgss","renpy","krkr"].includes(id);
const launchers = ["启动中文版.exe","启动原版.exe","清理临时补丁.exe"];
const runner = new URL("./portable-runner.exe",import.meta.url);
const sha = data => createHash("sha256").update(data).digest("hex");
const fail = message => { throw Object.assign(new Error(message),{code:"E_IO"}); };
const folder = root => path.join(root,"YakushaPatch");
const payloadNames = engine => engine === "rgss" ? [...COMPONENT_FILES,"dictionary.txt"] :
  engine === "renpy" ? ["yakusha_portable.rpy"] : ["translation.bin"];

function fileHash(project,file) {
  assertInsideRoot(project,file);
  if (!fs.lstatSync(file).isFile()) fail("需要常规文件。");
  const h = createHash("sha256"), buf = Buffer.alloc(1024*1024);
  const fd = fs.openSync(file,"r");
  try {
    for (let n; (n=fs.readSync(fd,buf))>0;) h.update(buf.subarray(0,n));
    return h.digest("hex");
  } finally { fs.closeSync(fd); }
}

// The same relative-name ordering is used by the Windows runner. Only the
// digest is distributed, not the source filenames or absolute paths.
export function fingerprint(project,sub,omit) {
  const files = [];
  const kind = project.engine;
  function visit(dir) {
    const abs=path.join(project.root,dir);
    assertInsideRoot(project,abs);
    if (!fs.lstatSync(abs).isDirectory()) fail("不能从链接目录导出。");
    for (const row of fs.readdirSync(path.join(project.root,dir),{withFileTypes:true})) {
      const name = row.name, rel = dir ? dir+"/"+name : name;
      if (row.isDirectory() && kind==="renpy" && !/^(cache|saves)$/i.test(name)) {visit(rel); continue;}
      if (kind==="krkr" && (!/\.xp3$/i.test(name) || name===omit)) continue;
      if (kind==="rgss" && !(dir ? /\.(rxdata|rvdata2?)$/i : /^(Game\.ini|.+\.(rgssad|rgss[23]a))$/i).test(name)) continue;
      if (kind==="renpy" && (!/\.(rpyc?|rpa)$/i.test(name) || /^yakusha_translation\.rpyc?$/i.test(name) ||
        (/\.rpyc$/i.test(name) && fs.existsSync(path.join(project.root,rel.slice(0,-1)))))) continue;
      files.push(rel);
    }
  }
  visit(sub);
  if (kind==="rgss" && fs.existsSync(path.join(project.root,"Data"))) visit("Data");
  if (!files.length) fail("未找到可验证的游戏数据。");
  const hash = createHash("sha256");
  for (const rel of files.sort()) hash.update(rel+"\n"+fileHash(project,path.join(project.root,rel))+"\n");
  return hash.digest("hex");
}

export function portableFiles(project,dict,exe) {
  const {engine,root} = project;
  if (!externalEngine(engine)) fail("Unsupported portable engine");
  const target = selectExecutable(root,exe);
  const starter = fs.readFileSync(runner);
  const files = Object.fromEntries(launchers.map(name=>[name,starter]));
  const entries = Object.entries(translatedOnly(dict));
  if (!entries.length) fail("词典没有可导出的译文。");
  const sub = engine==="renpy" ? "game" : engine==="krkr" && project.dataDir!==root ? "data" : "";
  const m = {schema:2,yakusha:VERSION,engine,exe:path.basename(target),executable:fileHash(project,target),
    sub,entries:entries.length,language:"",archive:"",images:0};
  if (engine==="rgss") {
    const assets = packageAssetsDir();
    const verified=verifyAssets(assets);
    if (!verified.ok || COMPONENT_FILES.some(name=>!verified.manifest.files[name])) fail("RGSS 运行组件校验失败。");
    for (const name of COMPONENT_FILES) files[name]=fs.readFileSync(path.join(assets,name));
    files["dictionary.txt"]=Buffer.from(buildDictionaryText(dict).text);
  } else if (engine==="renpy") {
    const japanese = dict.renpySource==="japanese";
    m.language = japanese ? "japanese" : "yakusha_chinese";
    files["yakusha_portable.rpy"]=Buffer.from(renderTranslationFile(entries,{japanese,external:true,language:m.language}));
  } else {
    const {target,built,archive,existingManifest} = renderPatch(project,dict);
    if (existingManifest && fs.existsSync(target.path) && fileHash(project,target.path)!==existingManifest.archiveHash)
      fail("现有 XP3 补丁已被修改，请先核对文件。");
    m.archive=target.name;
    m.applied=built.entries;
    m.images=built.imageEntries;
    files["translation.bin"]=archive;
  }
  m.data=fingerprint(project,sub,m.archive);
  m.hashes=payloadNames(engine).map(name=>sha(files[name]));
  files["manifest.json"]=Buffer.from(JSON.stringify(m,null,2));
  files["使用说明.txt"]=Buffer.from("\uFEFF"+[
    "Yakusha "+VERSION+" · "+engine+" · Windows .NET Framework 4.x",
    "仅使用可信来源的补丁。关闭游戏，先卸载旧的本地翻译，将 YakushaPatch 解压到 "+m.exe+" 旁。",
    "双击「启动中文版.exe」或「启动原版.exe」。请勿同时开启两个入口，等游戏退出后再切换。",
    "沿用游戏自己的存档，建议先自行备份。更新时请移走旧包后再解压。只分发已有授权的内容。",
    engine==="krkr" ? "中文版临时加载 XP3。需要日语区域时，在此目录的 locale.txt 中填写本机 LEProc.exe 的完整路径。" :
    engine==="rgss" ? "中文版使用 Yakusha 的 RGSS 原生运行组件，原版直接启动。" :
    "中文版通过进程专属搜索路径加载译文，需要游戏支持 RENPY_SEARCHPATH。游戏偏好和进度由引擎管理。",
    "移除前关闭游戏，运行「清理临时补丁.exe」，成功后可删除 YakushaPatch。请保留存档和其他文件。",
  ].join("\r\n"));
  return {files,manifest:m};
}

export function exportPortable(project,dict,exe) {
  const {files,manifest}=portableFiles(project,dict,exe);
  files["创建桌面快捷方式.exe"]=files["启动中文版.exe"];
  files["使用说明.txt"]=Buffer.concat([files["使用说明.txt"],Buffer.from(
    "\r\n可选：关闭游戏，双击「创建桌面快捷方式.exe」。移动游戏目录后请重新创建，旧链接可手动删除。")]);
  return {bytes:patchZip(files),manifest};
}

// Local installation is opt-in. A ZIP unpacked by the player has no receipt
// and is never adopted, replaced or removed by the application.
const receipt = ".yakusha-local.json";
const translationDigest = pairs => sha(JSON.stringify(pairs.filter(([,text])=>text)
  .sort(([a],[b])=>a===b ? 0 : a<b ? -1 : 1)));
function checkedDirectory(project,dir) {
  assertInsideRoot(project,dir);
  if (!fs.lstatSync(dir).isDirectory()) fail("补丁路径不是普通目录。");
}

export function portableState(project,pairs) {
  if (!externalEngine(project.engine)) return null;
  const dir=folder(project.root);
  const marker=path.join(dir,receipt);
  if (!fs.existsSync(marker)) return null;
  checkedDirectory(project,dir);
  fileHash(project,marker);
  const record=JSON.parse(fs.readFileSync(marker,"utf8"));
  const names=[...launchers,...payloadNames(project.engine),"manifest.json","使用说明.txt"];
  if (record.engine!==project.engine || !record.files ||
      names.some(name=>fileHash(project,path.join(dir,name))!==record.files[name])) {
    fail("双入口文件已改变，请先核对 YakushaPatch，未覆盖或移除文件。");
  }
  const m=JSON.parse(fs.readFileSync(path.join(dir,"manifest.json"),"utf8"));
  if (m.engine!==project.engine || m.schema!==2) fail("双入口清单与当前游戏不匹配。");
  const launcher=path.join(dir,launchers[0]);
  const dictionaryStale=Boolean(pairs && translationDigest(pairs)!==record.translations);
  return {external:true,target:m.exe,launcher,entries:m.entries,dir,dictionaryStale};
}

export function assertPortableIdle(project) {
  const home=path.join(project.root,"yakusha");
  if (fs.existsSync(home)) checkedDirectory(project,home);
  if (fs.existsSync(path.join(home,"portable-active.txt"))) fail("请先关闭游戏。如仍有残留，请运行清理临时补丁.exe。");
}

// Detach as a unit, including any player-supplied files. Keeping the previous
// folder under yakusha also preserves local settings and engine caches.
function detach(project,state) {
  const home=path.join(project.root,"yakusha");
  fs.mkdirSync(home,{recursive:true});
  const backup=path.join(fs.mkdtempSync(path.join(home,"previous-launchers-")),"YakushaPatch");
  fs.renameSync(state.dir,backup);
  return backup;
}

export function uninstallPortable(project,dryRun) {
  assertPortableIdle(project);
  const state=portableState(project);
  if (!state) return null;
  return {removed:true,restored:false,backupPath:dryRun ? null : detach(project,state)};
}

export function installPortable(project,dict,options={}) {
  const {root,engine}=project;
  const previous=portableState(project), dir=folder(root);
  assertPortableIdle(project);
  if (!previous && fs.existsSync(dir)) fail("已存在外部 YakushaPatch 文件夹，请先移走，未覆盖任何文件。");
  if ((engine==="krkr" && readPatchManifest(project)) ||
      (engine==="rgss" && [...payloadNames(engine),"manifest.json"].some(n=>fs.existsSync(path.join(root,"yakusha","native",n)))) ||
      (engine==="renpy" && [".rpy",".rpyc"].some(ext=>fs.existsSync(path.join(root,"game","yakusha_translation"+ext))))) {
    fail("请先卸载现有本地翻译，再设置双入口。");
  }
  const {files,manifest}=portableFiles(options.copySource || project,dict,options.exe || previous?.target);
  const hashes=Object.fromEntries(Object.entries(files).map(([k,v])=>[k,sha(v)]));
  const translations=translationDigest(Object.entries(translatedOnly(dict)));
  files[receipt]=Buffer.from(JSON.stringify({engine,files:hashes,translations}));
  const launcher=path.join(dir,launchers[0]);
  const result={pluginPath:launcher,registered:true,state:previous?"updated":"installed",
    shared:{external:true,launcher,target:manifest.exe,entries:manifest.entries}};
  if (!previous) {
    const saves=localSaveState(project);
    if (saves.unavailable) fail("请检查游戏内的存档和备份目录，无法安全备份。");
    result.shared.slots=saves.slots;
    if (!options.dryRun) result.shared.backup=backupLocalSaves(project);
  }
  if (options.dryRun) return result;
  const stage=fs.mkdtempSync(path.join(root,".yakusha-stage-"));
  try {
    for (const [name,data] of Object.entries(files)) fs.writeFileSync(path.join(stage,name),data,{flag:"wx"});
    if (previous) result.backupPath=detach(project,previous);
    try { fs.renameSync(stage,dir); }
    catch (error) {
      if (result.backupPath && !fs.existsSync(dir)) fs.renameSync(result.backupPath,dir);
      throw error;
    }
  } finally {
    if (fs.existsSync(stage)) {
      for (const name of Object.keys(files)) fs.rmSync(path.join(stage,name),{force:true});
      fs.rmdirSync(stage);
    }
  }
  return result;
}

export function verifiedPortableLauncher(state, original = false) {
  const exe=path.join(state.dir,launchers[original ? 1 : 0]);
  // A package can contain a matching receipt for an untrusted executable.
  const bytes=fs.readFileSync(exe);
  // Keep local pairs installed before ZIP shortcut support (ffb8bc2) usable.
  if (!bytes.equals(fs.readFileSync(runner)) &&
      sha(bytes)!=="a8b86e135b13eb70f49bfa277a949e70ac91393c763c6a80092e84dc85cdd67e") fail("请使用当前版本重新安装双入口。");
  return exe;
}

export async function launchPortable(project,state,options) {
  const {root}=project;
  if (process.platform!=="win32") fail("双入口需要 Windows。");
  const game=selectExecutable(root,options.exe || state.target);
  if (path.basename(game).toLowerCase()!==state.target.toLowerCase()) fail("启动程序已变更，请重新设置双入口。");
  const exe=verifiedPortableLauncher(state,options.original);
  const env=childEnvironment();
  delete env.YAKUSHA_LOCALE_PATH;
  if (options.locale==="japanese") {
    const locale=localeEmulatorPath(env,options.localePath);
    if (!locale || project.engine==="renpy") throw Object.assign(new Error("请检查区域设置与 LEProc.exe。"),{code:"E_LOCALE"});
    env.YAKUSHA_LOCALE_PATH=locale;
  } else if (options.locale!=="native") throw Object.assign(new Error("Unsupported locale"),{code:"E_LOCALE"});
  const check=spawnSync(exe,["--check"],{env,cwd:root,windowsHide:true,encoding:"utf8",timeout:120000});
  if (check.status!==0) fail(check.stderr?.trim() || "双入口预检失败，请检查游戏版本及补丁文件。");
  return new Promise((resolve,reject)=>{
    const child=spawn(exe,[],{env,cwd:root,detached:true,stdio:"ignore"});
    child.once("error",reject);
    child.once("spawn",()=>{ child.unref(); resolve({root,exe,pid:child.pid}); });
  });
}
