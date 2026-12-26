// Save discovery for the game's own well-known paths plus a frozen legacy
// external-directory capability. Product paths (default GUI, install,
// reinstall, launch, shortcut and uninstall) call these functions with
// `{external:false}`: they must never read `save-paths.json`, so an old
// missing, damaged or stale external configuration cannot block translation.
// The external helpers below stay for old schema 1/2 data, existing backups
// and explicit compatibility callers; do not add them to the default flow.
// Links and hard links are rejected in the game's own save paths as well.
import fs from "node:fs";
import path from "node:path";
import {assertInsideRoot} from "../core/paths.js";
import {writeFileAtomic} from "../core/atomic.js";

const CONFIG = "save-paths.json";
const MAX_CONFIG_BYTES = 16 * 1024;
export const MAX_EXTERNAL_DIRS = 8;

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

/**
 * Validate one legacy external-save directory. Frozen compatibility: keep
 * old config/backup access working, but do not call it from product flows.
 * @param {{root: string, engine?: string}} project
 * @param {string} dir
 */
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

function canonicalExternalDirs(project,list) {
  if (!Array.isArray(list) || list.length>MAX_EXTERNAL_DIRS) invalid("Invalid external save directory list");
  const resolved=list.map(dir=>validateExternalSaveDir(project,dir));
  for (let i=0;i<resolved.length;i+=1) {
    for (let j=i+1;j<resolved.length;j+=1) {
      if (samePath(resolved[i],resolved[j]) || inside(resolved[i],resolved[j]) || inside(resolved[j],resolved[i])) {
        invalid("External save directories must not be duplicate or overlapping");
      }
    }
  }
  return resolved;
}

export function externalPrefix(count,index) {
  return count===1 ? "external/" : "external/"+(index+1)+"/";
}

/**
 * Frozen compatibility reader for `yakusha/save-paths.json` (schema 1 single
 * string, schema 2 ordered list). Keeps old external-directory configs and
 * backups readable; the default product no longer exposes or requires this.
 * @param {{root: string, engine?: string}} project
 * @returns {string[]} resolved external directories in configured order
 */
export function externalSaveDirs(project) {
  const dir=home(project);
  if (!dir) return [];
  const file=configFile(project);
  assertInsideRoot(project,file);
  const stat=checkConfigFile(file);
  if (!stat) return [];
  let data;
  try { data=JSON.parse(fs.readFileSync(file,"utf8")); }
  catch { invalid("Invalid save path config"); }
  if (!data || typeof data!=="object" || Array.isArray(data)) invalid("Invalid save path config");
  let list;
  if (data.schema===1) {
    if (data.external!==null && typeof data.external!=="string") invalid("Invalid save path config");
    list=data.external===null ? [] : [data.external];
  } else if (data.schema===2) {
    if (!Array.isArray(data.external) || data.external.some(value=>typeof value!=="string")) invalid("Invalid save path config");
    list=data.external;
  } else invalid("Invalid save path config");
  return canonicalExternalDirs(project,list);
}

export function externalSaveDir(project) {
  const dirs=externalSaveDirs(project);
  return dirs.length ? dirs[0] : null;
}

/**
 * Frozen compatibility writer for old schema 1/2 external-directory configs.
 * Never called by default GUI or install/launch/shortcut paths.
 * @param {{root: string, engine?: string}} project
 * @param {string[]} dirs
 */
export function setExternalSaveDirs(project,dirs) {
  if (!Array.isArray(dirs) || dirs.length>MAX_EXTERNAL_DIRS) invalid("Invalid external save directory list");
  const resolved=canonicalExternalDirs(project,dirs);
  if (!resolved.length) {
    const folder=home(project);
    if (!folder) return [];
    const file=configFile(project);
    assertInsideRoot(project,file);
    const stat=checkConfigFile(file);
    if (stat) fs.unlinkSync(file);
    return [];
  }
  home(project,true);
  const file=configFile(project);
  assertInsideRoot(project,file);
  checkConfigFile(file);
  const data=resolved.length===1
    ? {schema:1,external:resolved[0]}
    : {schema:2,external:resolved};
  writeFileAtomic(file,JSON.stringify(data,null,2)+"\n");
  return resolved;
}

/** Legacy single-directory compatibility wrapper. */
export function setExternalSaveDir(project,dir) {
  if (dir===null) {
    setExternalSaveDirs(project,[]);
    return null;
  }
  return setExternalSaveDirs(project,[dir])[0];
}

function scan(project, options = {}) {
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
      files.push({source,relative:flat ? name : path.join(relative,name),stat,externalRoot:null});
      local+=1;
    }
    if (files.length>before) locations.push(dir);
  }
  // Compatibility callers may still opt into old external-directory configs.
  // Product callers pass {external:false} and never inspect save-paths.json.
  const externals=options.external===false ? [] : externalSaveDirs(project);
  let externalFiles=0;
  for (let index=0;index<externals.length;index+=1) {
    const root=validateExternalSaveDir(project,externals[index]);
    const prefix=externalPrefix(externals.length,index);
    for (const name of fs.readdirSync(root).sort()) {
      if (!include.test(name)) continue;
      const source=path.join(root,name);
      const stat=fs.lstatSync(source);
      if (!stat.isFile() || stat.nlink>1) invalid();
      const match=name.match(slot);
      if (match) slots.add(prefix+(match[1] || name));
      files.push({source,relative:prefix+name,stat,externalRoot:root});
      externalFiles+=1;
    }
  }
  const dir=locations.length===1 ? locations[0] : (!local && externals.length && externalFiles ? externals[0] : project.root);
  return {parent,files,slots:slots.size,dir,external:externals[0] || "",externals};
}

/**
 * Inspect save files and slots. Defaults to the legacy external-directory
 * behavior for compatibility tests and callers; pass `{external:false}` for
 * the default product path (game's own save layout only).
 * @param {{root: string, engine: string}} project
 * @param {{external?: boolean}} [options]
 */
export function inspectSaves(project, options = {}) {
  const {dir,files,slots,parent,external,externals}=scan(project, options);
  return {dir,files,slots,backups:fs.existsSync(parent) ? parent : "",external,externals};
}

/**
 * Non-throwing save-state view for GUI status. `{external:false}` keeps the
 * default product independent of old `save-paths.json` files.
 * @param {{root: string, engine: string}} project
 * @param {{external?: boolean}} [options]
 */
export function localSaveState(project, options = {}) {
  try {
    const {dir,files,slots,backups,external,externals}=inspectSaves(project, options);
    return {dir,files:files.length,slots,backups,...(externals.length ? {external,externals} : {})};
  } catch {
    return {unavailable:true};
  }
}

/**
 * Create one immutable snapshot under `yakusha/save-backups/`. Product flows
 * use `{external:false}`; omitting it preserves the frozen external-directory
 * compatibility behavior for explicit callers.
 * @param {{root: string, engine: string}} project
 * @param {{external?: boolean}} [options]
 */
export function backupLocalSaves(project, options = {}) {
  const {parent,files,slots,external,externals}=scan(project, options);
  if (!files.length) return null;
  fs.mkdirSync(parent,{recursive:true});
  const stage=fs.mkdtempSync(path.join(parent,".incomplete-"));
  const folder=path.join(parent,new Date().toISOString().replace(/[:.]/g,"-")+"-"+stage.slice(-6));
  try {
    for (const {source,relative,stat,externalRoot} of files) {
      if (externalRoot) {
        const root=validateExternalSaveDir(project,externalRoot);
        if (!samePath(path.dirname(source),root)) invalid();
      } else assertInsideRoot(project,source);
      const dest=path.join(stage,relative);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);
      const now=fs.lstatSync(source);
      if (!now.isFile() || now.nlink>1 || now.ino!==stat.ino || now.size!==stat.size || now.mtimeMs!==stat.mtimeMs) {
        throw Object.assign(new Error("Save changed during backup. Close the game and retry."),{code:"E_IO"});
      }
      if (externalRoot) {
        const root=validateExternalSaveDir(project,externalRoot);
        if (!samePath(path.dirname(fs.realpathSync(source)),root)) invalid();
      }
    }
    fs.renameSync(stage,folder);
  } catch (error) {
    fs.rmSync(stage,{recursive:true,force:true});
    throw error;
  }
  return {folder,slots,files:files.length,...(externals.length ? {external,externals} : {})};
}
