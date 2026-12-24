import fs from "node:fs";
import { assertInsideRoot } from "./paths.js";
import { copyFileAtomic, writeFileAtomic } from "./atomic.js";
import { gameScript } from "./mv-bundle.js";

// The game bundle declares the engine and its plugins together. Load only
// after that script, before window.onload starts loading the database.
const tag = '<script data-yakusha-mv="1" src="js/plugins/YAKUSHA_Translator.js"></script>';
const owner = "// Yakusha bundled MV runtime\n";
function refuse(message) {
  throw Object.assign(new Error("index.html: " + message), {code:"E_IO"});
}

function inspect(project) {
  const file = project.indexPath;
  assertInsideRoot(project,file);
  const raw = fs.readFileSync(file);
  const html = raw.toString("utf8");
  if (!Buffer.from(html).equals(raw)) refuse("expected UTF-8");
  const at = gameScript(html);
  if (!at) refuse("expected one blocking js/game.js script");
  const clean = html.replace(tag,"");
  if (/YAKUSHA_Translator\.js|data-yakusha-mv/i.test(clean)) refuse("conflicting translation script");
  return {html, clean, at, registered:html !== clean};
}

export function htmlEntry(project) {
  const {html,registered,at} = inspect(project);
  return registered ? {status:html.startsWith(tag,at), parameters:{}} : null;
}

export function htmlBackup(project, path) {
  assertInsideRoot(project,path);
  if (!fs.existsSync(path)) return {path, exists:false, stale:false, readable:true};
  try {
    return {path, exists:true, readable:true, stale:!fs.readFileSync(path).equals(Buffer.from(inspect(project).clean))};
  } catch { return {path, exists:true, readable:false, stale:true}; }
}

function owned(project, plugin) {
  assertInsideRoot(project,plugin);
  const present = fs.existsSync(plugin);
  if (present && !fs.readFileSync(plugin,"utf8").startsWith(owner)) refuse("existing plugin is not managed by Yakusha");
  return present;
}

export function installHtml(project, pluginPath, backupPath, script, dryRun) {
  const {html,clean,registered} = inspect(project);
  const backup = htmlBackup(project,backupPath);
  const present = owned(project,pluginPath);
  if (backup.exists && !present && !registered) refuse("existing backup must be checked before installation");
  if (!backup.readable) refuse("cannot verify the original backup");
  if (registered && !backup.exists) refuse("the original backup is missing");
  const at = gameScript(clean);
  const patched = clean.slice(0,at) + tag + clean.slice(at);
  if (!dryRun) {
    const previous = present && fs.readFileSync(pluginPath,"utf8");
    if (!backup.exists) copyFileAtomic(project.indexPath,backupPath);
    try {
      writeFileAtomic(pluginPath,owner + script);
      if (patched !== html) writeFileAtomic(project.indexPath,patched);
    } catch (error) {
      if (present) writeFileAtomic(pluginPath,previous);
      else fs.rmSync(pluginPath,{force:true});
      if (!backup.exists) fs.rmSync(backupPath,{force:true});
      throw error;
    }
  }
  return {pluginPath,registered:true,backupPath:backup.exists ? null : backupPath,
    createdBackup:!backup.exists,staleBackup:backup.stale,state:!registered ? "added" : patched === html ? "unchanged" : "enabled",
    ...(dryRun ? {dryRun:true} : {})};
}

export function uninstallHtml(project, plugin, backupPath, dryRun) {
  const {clean,registered} = inspect(project);
  const present = owned(project,plugin);
  const backup = htmlBackup(project,backupPath);
  const removed = registered || present;
  const restored = removed && backup.exists && !backup.stale;
  if (!dryRun && removed) {
    // Strip the exact managed tag only. Never copy an old page over updates.
    if (registered) writeFileAtomic(project.indexPath,clean);
    if (present) fs.rmSync(plugin);
    if (restored) fs.rmSync(backupPath);
  }
  return {removed, restored, drifted:backup.stale, backupPath:restored ? backupPath : null,
    keptBackup:backup.stale ? backupPath : null, ...(dryRun ? {dryRun:true} : {})};
}
