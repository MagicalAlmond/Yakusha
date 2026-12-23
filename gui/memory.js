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
  const signature = hash(JSON.stringify([id,glossId,sourceId,adapter.id,
    [...extracted.entries.values()].map(s=>[s.text,[...s.contexts],[...(s.locators||[])],[...(s.speakers||[])]])]));
  if (action === "preview") {
    return {rows,counts,signature,undoId:canUndo?id:null,sourceId:sourceId?.slice(0,12),
      modified:!isDeepStrictEqual(current,next)};
  }
  if (signature !== request.signature || id !== version(file) || glossId !== version(glossary) ||
      source && version(source) !== sourceId) throw Error("stale");
  if (isDeepStrictEqual(current,next)) throw Error("unchanged");
  const bytes = gzipSync(original);
  saveDictionary(file,next);
  undo.set(file,{id:version(file),glossId,bytes,archived:counts.archived});
  return {counts,stats:stats(next),undoId:undo.get(file).id};
}
