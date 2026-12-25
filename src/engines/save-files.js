// Only inspect well-known paths under the game plus one user-selected external
// save directory. Never evaluate game settings or follow a configured save
// path into a player's other profiles. Links and hard links are rejected.
import fs from "node:fs";
import path from "node:path";
import {assertInsideRoot} from "../core/paths.js";
import {writeFileAtomic} from "../core/atomic.js";

const CONFIG = "save-paths.json";
const MAX_CONFIG_BYTES = 4096;

export const layouts = {
  mv: {
    dirs:["save"],
    include:/\.(?:rpgsave|rmmzsave|jpe?g|png|bak)$/i,
    slot:/^((?:file|save)\d+)\.(?:rpgsave|rmmzsave)$/i,
    flat:true,
  },
  mz: {
    dirs:["save"],
    include:/\.(?:rpgsave|rmmzsave|jpe?g|png|bak)$/i,
    slot:/^((?:file|save)\d+)\.(?:rpgsave|rmmzsave)$/i,
    flat:true,
  },
  rgss: {
    dirs:["", "Save"],
    include:/^save\d+\.(?:rxdata|rvdata2?)$/i,
    slot:/^(save\d+)\./i,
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

function invalid(message = "Cannot back up a linked or invalid save path") {
  throw Object.assign(new Error(message),{code:"E_IO"});
}

function samePath(a,b) {
  const left=path.resolve(a), right=path.resolve(b);
  return process.platform==="win32" ? left.toLowerCase()===right.toLowerCase() : left===right;
}

function inside(parent,child) {
  const norm=value => process.platform==="win32" ? value.toLowerCase() : value;
  const rel=path.relative(norm(path.resolve(parent)),norm(path.resolve(child)));
  return rel==="" || (!path.isAbsolute(rel) && rel!==".." && !rel.startsWith(".."+path.sep));
}

function checkRoot(project) {
  const root=project?.root;
  if (typeof root!=="string" || !path.isAbsolute(root)) invalid("Invalid project directory");
  const stat=fs.lstatSync(root,{throwIfNoEntry:false});
  if (!stat?.isDirectory() || stat.isSymbolicLink()) invalid("Invalid project directory");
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

function home(project,create=false) {
  checkRoot(project);
  const dir=path.join(project.root,"yakusha");
  assertInsideRoot(project,dir);
  let stat=fs.lstatSync(dir,{throwIfNoEntry:false});
  if (!stat && create) {
    try { fs.mkdirSync(dir); }
    catch (error) { if (error.code!=="EEXIST") throw error; }
    stat=fs.lstatSync(dir,{throwIfNoEntry:false});
  }
  if (!stat) return null;
  if (!stat.isDirectory() || stat.isSymbolicLink()) invalid("Invalid yakusha directory");
  return dir;
}

function configFile(project) {
  return path.join(project.root,"yakusha",CONFIG);
}

function checkConfigFile(file) {
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if (stat && (!stat.isFile() || stat.isSymbolicLink() || stat.nlink!==1)) invalid("Invalid save path config");
  if (stat && stat.size>MAX_CONFIG_BYTES) invalid("Invalid save path config");
  return stat;
}

export function validateExternalSaveDir(project,dir) {
  if (typeof dir!=="string" || !path.isAbsolute(dir) || dir.includes("\0")) invalid("External save directory must be an absolute path");
  const resolved=path.resolve(dir);
  let stat;
  try { stat=fs.lstatSync(resolved); } catch { invalid("External save directory does not exist"); }
  if (!stat.isDirectory() || stat.isSymbolicLink()) invalid("External save directory must be a plain directory");
  if (path.parse(resolved).root===resolved) invalid("External save directory cannot be a drive root");
  let real;
  try { real=fs.realpathSync(resolved); } catch { invalid("External save directory does not exist"); }
  if (!samePath(resolved,real)) invalid("External save directory cannot contain links");
  if (inside(project.root,resolved) || inside(resolved,project.root)) invalid("External save directory must be outside the game directory");
  return resolved;
}

// Read and validate the opt-in external save directory. Missing config means
// no external directory; malformed or linked metadata is refused rather than
// silently ignored.
export function externalSaveDir(project) {
  const dir=home(project);
  if (!dir) return null;
  const file=configFile(project);
  assertInsideRoot(project,file);
  const stat=checkConfigFile(file);
  if (!stat) return null;
  let data;
  try { data=JSON.parse(fs.readFileSync(file,"utf8")); }
  catch { invalid("Invalid save path config"); }
  if (!data || typeof data!=="object" || Array.isArray(data) || data.schema!==1 ||
      (data.external!==null && typeof data.external!=="string")) invalid("Invalid save path config");
  return data.external===null ? null : validateExternalSaveDir(project,data.external);
}

export function setExternalSaveDir(project,dir) {
  if (dir===null) {
    const folder=home(project);
    if (!folder) return null;
    const file=configFile(project);
    assertInsideRoot(project,file);
    const stat=checkConfigFile(file);
    if (stat) fs.unlinkSync(file);
    return null;
  }
  const resolved=validateExternalSaveDir(project,dir);
  home(project,true);
  const file=configFile(project);
  assertInsideRoot(project,file);
  checkConfigFile(file);
  writeFileAtomic(file,JSON.stringify({schema:1,external:resolved},null,2)+"\n");
  return resolved;
}

function scan(project) {
  const layout=layouts[project.engine];
  if (!layout) invalid("Unsupported save layout");
  checkRoot(project);
  const {dirs,include,slot,flat}=layout;
  const files=[], slots=new Set(), locations=[];
  const parent=directory(project,"yakusha/save-backups");
  let local=0;
  for (const relative of dirs) {
    const dir=directory(project,relative);
    if (!fs.existsSync(dir)) continue;
    const before=files.length;
    for (const name of fs.readdirSync(dir).sort()) {
      if (!include.test(name)) continue;
      const source=path.join(dir,name);
      const stat=fs.lstatSync(source);
      if (!stat.isFile() || stat.nlink>1) invalid();
      const match=name.match(slot);
      if (match) slots.add(relative+"/"+(match[1] || name));
      files.push({source,relative:flat ? name : path.join(relative,name),stat,external:false});
      local+=1;
    }
    if (files.length>before) locations.push(dir);
  }
  const external=externalSaveDir(project);
  let externalFiles=0;
  if (external) {
    const root=validateExternalSaveDir(project,external);
    for (const name of fs.readdirSync(root).sort()) {
      if (!include.test(name)) continue;
      const source=path.join(root,name);
      const stat=fs.lstatSync(source);
      if (!stat.isFile() || stat.nlink>1) invalid();
      const match=name.match(slot);
      if (match) slots.add("external/"+(match[1] || name));
      files.push({source,relative:"external/"+name,stat,external:true});
      externalFiles+=1;
    }
  }
  const dir=locations.length===1 ? locations[0] : (!local && external && externalFiles ? external : project.root);
  return {parent,files,slots:slots.size,dir,external:external || ""};
}

export function inspectSaves(project) {
  const {dir,files,slots,parent,external}=scan(project);
  return {dir,files,slots,backups:fs.existsSync(parent) ? parent : "",external};
}

export function localSaveState(project) {
  try {
    const {dir,files,slots,backups,external}=inspectSaves(project);
    return {dir,files:files.length,slots,backups,...(external ? {external} : {})};
  } catch {
    return {unavailable:true};
  }
}

export function backupLocalSaves(project) {
  const {parent,files,slots,external}=scan(project);
  if (!files.length) return null;
  fs.mkdirSync(parent,{recursive:true});
  const stage=fs.mkdtempSync(path.join(parent,".incomplete-"));
  const folder=path.join(parent,new Date().toISOString().replace(/[:.]/g,"-")+"-"+stage.slice(-6));
  try {
    for (const {source,relative,stat,external:isExternal} of files) {
      if (isExternal) {
        const root=validateExternalSaveDir(project,external);
        if (!samePath(path.dirname(source),root)) invalid();
      } else assertInsideRoot(project,source);
      const dest=path.join(stage,relative);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);
      const now=fs.lstatSync(source);
      if (!now.isFile() || now.nlink>1 || now.ino!==stat.ino || now.size!==stat.size || now.mtimeMs!==stat.mtimeMs) {
        throw Object.assign(new Error("Save changed during backup. Close the game and retry."),{code:"E_IO"});
      }
      if (isExternal) {
        const root=validateExternalSaveDir(project,external);
        if (!samePath(path.dirname(fs.realpathSync(source)),root)) invalid();
      }
    }
    fs.renameSync(stage,folder);
  } catch (error) {
    fs.rmSync(stage,{recursive:true,force:true});
    throw error;
  }
  return {folder,slots,files:files.length,...(external ? {external} : {})};
}
