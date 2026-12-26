import fs from "node:fs";
import path from "node:path";
import { writeBytesAtomic } from "../../core/atomic.js";
import { launchDirectory, selectExecutable, isBareExecutableName, GAME_LAUNCHER } from "../launch.js";
import { inspectSaves, backupLocalSaves } from "../save-files.js";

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

/**
 * Legacy shared-state view. Omitting `options` keeps the frozen external
 * directory behavior for compatibility callers; default GUI/install/launch
 * pass `{external:false}` so only the game's own save files are inspected.
 */
export function sharedState(root, options = {}) {
  const file = path.join(launchDirectory({root}),GAME_LAUNCHER);
  const target = owned(file);
  const backups = path.join(root,"yakusha","save-backups");
  const state = {target:target || "", conflict:target === false, backups:fs.existsSync(backups) ? backups : ""};
  try {
    const saves = inspectSaves({root,engine:"mv"}, options);
    return {...state, slots:saves.slots, dir:saves.dir, files:saves.files.length,
      ...(saves.externals.length ? {externals:saves.externals} : {})};
  } catch { return {...state, unavailable:true}; }
}

/** Legacy explicit backup operation; `{external:false}` is local-only. */
export function backupSaves(root, options = {}) {
  return backupLocalSaves({root,engine:"mv"}, options);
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
  // Default product path: only the game's own save layout. Old saved external
  // directories are a frozen compatibility feature and never a prerequisite.
  const saves = inspectSaves({root:project.root,engine:"mv"},{external:false});
  const shared = {launcher:file,target,slots:saves.slots};
  if (options.dryRun) return {...preview,shared};
  if (!previous) shared.backup = backupSaves(project.root,{external:false});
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
