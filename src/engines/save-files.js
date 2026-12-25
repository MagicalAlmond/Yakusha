// Only inspect well-known paths under the game. Never evaluate game settings
// or follow a configured save path into a player's other profiles.
import fs from "node:fs";
import path from "node:path";
import {assertInsideRoot} from "../core/paths.js";

export const layouts = {
  rgss: {
    dirs:["", "Save"],
    include:/^save\d+\.(?:rxdata|rvdata2?)$/i,
    slot:/^save\d+\./i,
  },
  krkr: {
    dirs:["savedata"],
    // KAG can append a serialized bookmark to a BMP thumbnail.
    include:/^(?:data\d+\.bmp|data(?:\d+|sc|su)?\.(?:ksd|kdt)|record_[\da-f-]+\.ksd)$/i,
    slot:/^data(?!999\.ksd$)(\d+)\./i,
  },
  renpy: {
    dirs:["game/saves"],
    include:/^(?:persistent|(?!_tracesave-).+\.save)$/i,
    slot:/^(?!auto-|quick-).+\.save$/i,
  },
};

function invalid() {
  throw Object.assign(new Error("Cannot back up a linked or invalid save path"),{code:"E_IO"});
}

// Check each existing component, including junctions and dangling symlinks.
function directory(project,relative) {
  let dir=project.root;
  for (const part of relative.split("/").filter(Boolean)) {
    dir=path.join(dir,part);
    const stat=fs.lstatSync(dir,{throwIfNoEntry:false});
    if (stat && !stat.isDirectory()) invalid();
  }
  assertInsideRoot(project,dir);
  return dir;
}

function scan(project) {
  const {dirs,include,slot}=layouts[project.engine];
  const files=[], slots=new Set(), locations=[];
  const parent=directory(project,"yakusha/save-backups");
  for (const relative of dirs) {
    const dir=directory(project,relative);
    if (!fs.existsSync(dir)) continue;
    const before=files.length;
    for (const name of fs.readdirSync(dir)) {
      if (!include.test(name)) continue;
      const source=path.join(dir,name);
      const stat=fs.lstatSync(source);
      if (!stat.isFile() || stat.nlink>1) invalid();
      const match=name.match(slot);
      if (match) slots.add(relative+"/"+(match[1] || name));
      files.push({source,relative:path.join(relative,name),stat});
    }
    if (files.length>before) locations.push(dir);
  }
  return {parent,files,slots:slots.size,dir:locations.length===1 ? locations[0] : project.root};
}

export function localSaveState(project) {
  try {
    const {parent,dir,files,slots}=scan(project);
    return {dir,files:files.length,slots,backups:fs.existsSync(parent) ? parent : ""};
  } catch {
    return {unavailable:true};
  }
}

export function backupLocalSaves(project) {
  const {parent,files,slots}=scan(project);
  if (!files.length) return null;
  fs.mkdirSync(parent,{recursive:true});
  const stage=fs.mkdtempSync(path.join(parent,".incomplete-"));
  const folder=path.join(parent,new Date().toISOString().replace(/[:.]/g,"-")+"-"+stage.slice(-6));
  try {
    for (const {source,relative,stat} of files) {
      assertInsideRoot(project,source);
      const dest=path.join(stage,relative);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);
      const now=fs.lstatSync(source);
      if (!now.isFile() || now.ino!==stat.ino || now.size!==stat.size || now.mtimeMs!==stat.mtimeMs) {
        throw Object.assign(new Error("Save changed during backup. Close the game and retry."),{code:"E_IO"});
      }
    }
    fs.renameSync(stage,folder);
  } catch (error) {
    fs.rmSync(stage,{recursive:true,force:true});
    throw error;
  }
  return {folder,slots,files:files.length};
}
