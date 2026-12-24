import fs from "node:fs";
import path from "node:path";
import { assertInsideRoot } from "../../core/paths.js";
import { writeBytesAtomic } from "../../core/atomic.js";
import { launchDirectory, selectExecutable, isBareExecutableName, GAME_LAUNCHER } from "../launch.js";

const SLOT = Buffer.from("YAKUSHA_GAME_BASENAME_V1", "utf16le");
const SIZE = 260 * 2;
const template = new URL("./game-launcher.exe", import.meta.url);

function refuse(message) {
  throw Object.assign(new Error(message), {code:"E_IO"});
}

// No scripts, user-supplied arguments, absolute paths or configuration lookup.
// The starter can only address one sibling EXE selected at install time.
function render(name) {
  if (!isBareExecutableName(name) || name.length >= 260 || /[:*?"<>|\x00-\x1f]/.test(name) ||
      name.toLowerCase() === GAME_LAUNCHER) refuse("Invalid game launcher name");
  const bytes = fs.readFileSync(template);
  const pos = bytes.indexOf(SLOT);
  if (pos < 0 || pos !== bytes.lastIndexOf(SLOT) || pos+SIZE > bytes.length) refuse("Invalid Yakusha launcher template");
  bytes.fill(0, pos, pos+SIZE);
  bytes.write(name, pos, SIZE-2, "utf16le");
  return bytes;
}

function owned(file) {
  const stat = fs.lstatSync(file,{throwIfNoEntry:false});
  if (!stat) return null;
  if (!stat.isFile() || stat.size !== fs.statSync(template).size) return false;
  const bytes = fs.readFileSync(file);
  const pos = fs.readFileSync(template).indexOf(SLOT);
  const name = bytes.toString("utf16le",pos,pos+SIZE).split("\0")[0];
  try { return bytes.equals(render(name)) ? name : false; }
  catch { return false; }
}

function saves(root) {
  const dir = path.join(root,"save");
  const stat = fs.lstatSync(dir,{throwIfNoEntry:false});
  if (!stat) return {dir, files:[], slots:0};
  if (!stat.isDirectory()) refuse("Cannot back up a linked or invalid save directory");
  const files = fs.readdirSync(dir,{withFileTypes:true}).filter(e=>{
    if (!/\.(?:rpgsave|rmmzsave|jpeg|jpg|png|bak)$/i.test(e.name)) return false;
    if (!e.isFile()) refuse("Cannot back up a linked or invalid save file");
    return true;
  }).map(e=>e.name);
  return {dir, files, slots:files.filter(n=>/^(?:file|save)\d+\.(?:rpgsave|rmmzsave)$/i.test(n)).length};
}

export function sharedState(root) {
  const file = path.join(launchDirectory({root}),GAME_LAUNCHER);
  const target = owned(file);
  const backups = path.join(root,"yakusha","save-backups");
  const state = {target:target || "", conflict:target === false, backups:fs.existsSync(backups) ? backups : ""};
  try {
    const {files,slots,dir} = saves(root);
    return {...state, slots, dir, files:files.length};
  } catch { return {...state, unavailable:true}; }
}

export function backupSaves(root) {
  const {dir,files,slots} = saves(root);
  if (!files.length) return null;
  const parent = path.join(root,"yakusha","save-backups");
  assertInsideRoot({root},parent);
  fs.mkdirSync(parent,{recursive:true});
  const folder = fs.mkdtempSync(path.join(parent,new Date().toISOString().replace(/[:.]/g,"-")+"-"));
  for (const name of files) {
    const source = path.join(dir,name);
    assertInsideRoot({root},source);
    fs.copyFileSync(source,path.join(folder,name),fs.constants.COPYFILE_EXCL);
  }
  return {folder,slots,files:files.length};
}

export function installShared(project, options, install) {
  const folder = launchDirectory(project);
  const file = path.join(folder,GAME_LAUNCHER);
  const previous = owned(file);
  if (!options.dual && !previous) return install(project,options);
  if (previous === false) refuse("Reserved launcher already exists or was modified: " + file);
  const target = path.basename(selectExecutable(folder,options.exe || previous || undefined));
  const bytes = render(target);
  const plan = {...options, dual:true};
  const preview = install(project,{...plan,dryRun:true});
  const shared = {launcher:file,target,slots:saves(project.root).slots};
  if (options.dryRun) return {...preview,shared};
  if (!previous) shared.backup = backupSaves(project.root);
  if (previous !== target) writeBytesAtomic(file,bytes);
  try {
    return {...install(project,plan),shared};
  } catch (error) {
    if (previous !== target && owned(file) === target) {
      if (previous) writeBytesAtomic(file,render(previous));
      else fs.unlinkSync(file);
    }
    throw error;
  }
}

export function uninstallShared(project, options, uninstall) {
  const file = path.join(launchDirectory(project),GAME_LAUNCHER);
  const managed = owned(file);
  const result = uninstall(project,options);
  if (managed && !options.dryRun && owned(file) === managed) fs.unlinkSync(file);
  if (managed) result.removed = true;
  return result;
}
