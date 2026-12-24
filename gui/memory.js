import fs from "node:fs";
import path from "node:path";
import {isDeepStrictEqual} from "node:util";
import {createHash} from "node:crypto";
import {gzipSync, gunzipSync} from "node:zlib";
import {dictionaryPath, loadDictionary, saveDictionary, stats, FORMAT} from "../src/core/dict.js";
import {writeFileAtomic} from "../src/core/atomic.js";
import {detectProject} from "../src/engines/registry.js";
import {planMemory} from "../src/pipeline/memory.js";
import {readGlossary, glossaryPath} from "./glossary.js";

const undo = new Map();
const hash = text => createHash("sha256").update(text).digest("hex");
const version = file => fs.existsSync(file) ? hash(fs.readFileSync(file)) : null;

// A guided approval is valid for one project and one exact set of translations
// and term rules. Recheck across worker boundaries, especially before install.
export function passVersion(root) {
  return hash(JSON.stringify([path.resolve(root),version(dictionaryPath(root)),version(glossaryPath(root))]));
}

function fingerprint(adapter,project,extracted) {
  return hash(JSON.stringify([adapter.id,project.version,
    [...extracted.entries.values()].map(s=>[s.text,[...s.contexts],[...(s.locators||[])],[...(s.speakers||[])],[...(s.headers||[])]])]));
}

export function unchangedSources(root, expected) {
  const {ok,project,adapter} = detectProject(root);
  if (!ok || path.resolve(root) !== path.resolve(project.root)) return false;
  const extracted = adapter.diagnostics(project).extract();
  return !extracted.undecodable?.length && fingerprint(adapter,project,extracted) === expected;
}

// Rebuild the preview from trusted files on apply. The renderer may exclude
// matches, never supply replacement text, locations or a destination path.
export function memoryTools(root, request) {
  const {action,source} = request;
  const {ok,project,adapter} = detectProject(root);
  if (!ok || path.resolve(root) !== path.resolve(project.root)) throw Error("project");
  const file = dictionaryPath(root), glossary = glossaryPath(root);
  const original = fs.readFileSync(file,"utf8");
  const id = hash(original), glossId = version(glossary);
  const backup = undo.get(file);
  const canUndo = backup?.id === id && backup.glossId === glossId;
  if (action === "undo") {
    if (!canUndo || request.signature !== id) throw Error("stale");
    writeFileAtomic(file,gunzipSync(backup.bytes).toString("utf8"));
    undo.delete(file);
    return {stats:stats(loadDictionary(file)),stale:backup.archived};
  }
  if (!["preview","apply"].includes(action)) throw Error("invalid");
  const current = loadDictionary(file);
  const history = source ? loadDictionary(source) : null;
  const sourceId = source ? version(source) : null;
  if (current.format !== FORMAT || history && (history.format !== FORMAT ||
      !path.isAbsolute(source) || sourceId === id || !Object.keys(history.entries).length)) throw Error("invalid");
  const terms = readGlossary(root).entries;
  const extracted = adapter.diagnostics(project).extract();
  if (extracted.undecodable?.length || !extracted.entries.size) throw Error("incomplete");
  const {next,rows,counts} = planMemory({
    current,history,terms,extracted,engine:adapter.id,profile:adapter.profile,
    sourceId:sourceId?.slice(0,12),archiveId:id.slice(0,12),
    skip:new Set(action === "apply" ? request.skip : []),
  });
  const sourceVersion = fingerprint(adapter,project,extracted);
  const signature = hash(JSON.stringify([path.resolve(root),id,glossId,sourceId,sourceVersion]));
  if (request.guided) {
    // Added/removed sources require a new scan, never silently archive them
    // or increase the approved request set when the game has changed.
    if (counts.archived || [...extracted.entries.values()].some(s=>!Object.hasOwn(current.entries,s.text))) throw Error("stale");
    if (action === "preview") {
      const lengths = Object.entries(next.entries).flatMap(([key,e]) =>
        !e.text && e.error !== "E_CONTENT_FILTER" ? [key.length] : []);
      return {counts,signature,lengths,sourceId:sourceId?.slice(0,12)};
    }
  }
  if (action === "preview") {
    return {rows,counts,signature,undoId:canUndo?id:null,sourceId:sourceId?.slice(0,12),
      modified:!isDeepStrictEqual(current,next)};
  }
  if (signature !== request.signature || id !== version(file) || glossId !== version(glossary) ||
      source && version(source) !== sourceId) throw Error("stale");
  if (isDeepStrictEqual(current,next)) {
    if (request.guided) return {counts,stats:stats(current),passVersion:passVersion(root),sourceVersion};
    throw Error("unchanged");
  }
  const bytes = gzipSync(original);
  saveDictionary(file,next);
  undo.set(file,{id:version(file),glossId,bytes,archived:counts.archived});
  return {counts,stats:stats(next),undoId:undo.get(file).id,...(request.guided ? {passVersion:passVersion(root),sourceVersion} : {})};
}
