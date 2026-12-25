import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {VERSION} from "../../version.js";
import {translatedOnly} from "../../core/dict.js";
import {assertInsideRoot} from "../../core/paths.js";
import {backupStatus, installedEntry, renderProjectPlugin} from "../../core/install.js";
import {gameScript} from "../../core/mv-bundle.js";
import {parsePluginsJs} from "../../core/pluginsfile.js";
import {questHeaders} from "../../core/popups.js";
import {launchDirectory, selectExecutable} from "../launch.js";
import {patchZip} from "./zip.js";

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const fail = message => { throw Object.assign(new Error(message), {code:"E_IO"}); };

function read(project, file) {
  assertInsideRoot(project,file);
  if (!fs.lstatSync(file).isFile()) fail("Expected a regular game file: " + path.basename(file));
  return fs.readFileSync(file);
}

// Fingerprint data without shipping the source files, their names or any paths.
function databaseDigest(project) {
  const hash = createHash("sha256");
  const names = fs.readdirSync(project.dataDir).filter(n=>/\.(json|fishwife)$/i.test(n)).sort();
  if (!names.length) fail("No game data found");
  for (const name of names) {
    hash.update(name+"\n"+digest(read(project,path.join(project.dataDir,name)))+"\n");
  }
  return hash.digest("hex");
}

function entryPlan(project) {
  const file = project.bundled ? project.indexPath : project.pluginsFile;
  // Never publish the author's patched entry, including other plugins' settings.
  let original = file;
  if (installedEntry(project)) {
    const backup = backupStatus(project);
    if (!backup.exists || backup.stale || !backup.readable) fail("游戏入口备份缺失或已变化，请先检查安装状态。");
    original = backup.path;
  }
  const bytes = read(project,original);
  const source = bytes.toString("utf8");
  if (!Buffer.from(source).equals(bytes) || /YAKUSHA_(?:Translator|Portable)/i.test(source)) {
    fail("需要未安装补丁的 UTF-8 游戏入口或有效的原始备份。");
  }
  let at, headers = [];
  if (project.bundled) {
    at = gameScript(source);
    if (!at) fail("Missing bundled MV entry");
  } else {
    const list = parsePluginsJs(source);
    at = list.start + 1;
    if (project.engine === "mz") headers = questHeaders(project.root,list.plugins);
  }
  return {entry:digest(bytes), offset:Buffer.byteLength(source.slice(0,at)), headers};
}

export function buildPatch(project, dictionary, exe) {
  if (!["mv","mz"].includes(project.engine)) fail("独立汉化补丁目前支持 Windows MV/MZ。");
  const entries = translatedOnly(dictionary,{scenes:true});
  // Scene overrides are indexed only by in-game RPG Maker command pointers.
  // Don't ship unrelated editor locators (including paths from imported files).
  for (const [key,value] of Object.entries(entries)) {
    if (!value.sceneText) continue;
    const sceneText = Object.fromEntries(Object.entries(value.sceneText).filter(([loc]) =>
      /^(Map\d+|CommonEvents|Troops)\.json#\/(?:[A-Za-z0-9_]+\/)*parameters\/0$/.test(loc)));
    entries[key] = Object.keys(sceneText).length ? {text:value.text,sceneText} : value.text;
  }
  const count = Object.keys(entries).length;
  if (!count) fail("词典没有可导出的译文。");
  const host = launchDirectory(project);
  const target = selectExecutable(host,exe);
  const {entry,offset,headers} = entryPlan(project);
  const core = project.bundled ? "game.js" : project.engine === "mz" ? "rmmz_core.js" : "rpg_core.js";
  // The loader uses a separate plugin name so a locally managed installation
  // and a distributed patch cannot silently replace each other's files.
  const runtime = Buffer.from(renderProjectPlugin(project,{dual:true,embed:{entries},portable:{headers}}));
  const manifest = {
    schema:1, yakusha:VERSION, engine:project.engine, bundled:!!project.bundled,
    www:host !== project.root, exe:path.basename(target), executable:digest(fs.readFileSync(target)),
    core:digest(read(project,path.join(project.root,"js",core))), data:databaseDigest(project),
    entry, offset, runtime:digest(runtime), entries:count,
  };
  const runner = fs.readFileSync(new URL("./patch-runner.exe",import.meta.url));
  const notes = [
    "Yakusha "+VERSION+"  ·  "+project.engine.toUpperCase()+"  ·  "+count+" 条译文",
    "请仅使用可信来源的补丁，先关闭游戏。需要 Windows 和 .NET Framework 4.x。",
    "解压到游戏目录，让 YakushaPatch 文件夹与 "+manifest.exe+" 同级。",
    "双击「启动中文版.exe」。首次启动会验证版本、备份已有本地存档并安装补丁。",
    "原游戏程序仍打开原版，两种语言共用进度。备份保存在资产目录的 yakusha/save-backups。",
    "更新时关闭游戏，用同一版本游戏的新补丁替换 YakushaPatch 文件夹，再启动中文版。",
    "卸载时先运行「卸载补丁.exe」，成功后可移除 YakushaPatch 文件夹。请保留存档和备份。",
    "若已有 Yakusha 本地安装或其他入口修改，请先还原。请勿覆盖不同版本的游戏。",
  ].join("\r\n");
  const bytes = patchZip({
    "启动中文版.exe":runner, "卸载补丁.exe":runner,
    "manifest.json":JSON.stringify(manifest,null,2), "runtime.js":runtime, "使用说明.txt":"\uFEFF"+notes,
  });
  return {bytes, manifest};
}
