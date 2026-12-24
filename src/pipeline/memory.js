import { recordExtracted, copySceneText } from "../core/dict.js";
import { buildGlossaryIndex, mentionedKeys } from "./glossary.js";
import { validateTranslation } from "./translate.js";

const own = (map,key) => map && Object.hasOwn(map,key) ? map[key] : null;
const same = (a=[],b=[]) => a.length === b.length && a.every(x=>b.includes(x));

// A locator is evidence of a possible edit, never a translation match.
// Restrict the comparison to one-to-one replacements of missing keys.
function missingLocations(entries, fresh) {
  const result = new Map();
  for (const [key,entry] of Object.entries(entries)) {
    if (entry.seeded || own(fresh,key) || entry.locator?.length !== 1) continue;
    const pos = entry.locator[0];
    result.set(pos,result.has(pos) ? null : key);
  }
  return result;
}

function blocker(key, entry, previous, locked, index, profile) {
  if (entry.text || entry.origin === "manual") return "current";
  if (entry.review === "marked" || previous.review === "marked" || previous.error) return "review";
  if (previous.seeded || previous.engine && previous.engine !== entry.engine ||
      !same(entry.speakers,previous.speakers) ||
      previous.contexts.length && !entry.contexts.some(c=>previous.contexts.includes(c))) return "context";
  const spacer = key.length > 0 && !key.trim() && key === previous.text;
  if (!spacer && !validateTranslation(key,previous.text,{profile},entry).ok) return "invalid";
  for (const name of mentionedKeys(index,key)) {
    const target = locked[name];
    if (key === name ? previous.text !== target : !previous.text.includes(target)) return "locked";
  }
  return "";
}

// Work on a new dictionary. Only the fresh extraction supplies active keys,
// contexts, locations and speakers. Script-only glossary labels stay active.
export function planMemory({current, history, extracted, engine, profile, terms, sourceId, archiveId, skip = new Set()}) {
  const fresh = {}, rows = [], archive = new Map(Object.entries(current.retired || {}));
  const counts = {kept:0, eligible:0, reused:0, conflicts:0, archived:0, changed:0, added:0, pending:0, manual:0};
  for (const source of extracted.entries.values()) recordExtracted(fresh,source,engine);
  const old = history?.entries || current.entries;
  const positions = missingLocations(old,fresh);
  const locked = Object.fromEntries(terms.filter(t=>t.locked).map(t=>[t.source,t.target]));
  const index = buildGlossaryIndex(locked);
  for (const [key,entry] of Object.entries(current.entries)) {
    if (own(fresh,key)) continue;
    if (entry.seeded) {
      Object.defineProperty(fresh,key,{value:entry,enumerable:true,writable:true,configurable:true});
      continue;
    }
    // A previously archived translation survives a reappearance with no translation.
    if (entry.text || entry.origin === "manual" || !archive.has(key)) archive.set(key,entry);
    counts.archived++;
    rows.push({kind:"archive",key,text:entry.text});
  }
  for (const [key,entry] of Object.entries(fresh)) {
    if (entry.seeded) {
      if (entry.text) counts.kept++;
      else counts.pending++;
      continue;
    }
    const present = own(current.entries,key);
    if (present) {
      copySceneText(entry,present);
      for (const k of ["text","review","origin","error","incremental"]) if (present[k]) entry[k] = present[k];
    }
    if (entry.text) counts.kept++;
    else counts.eligible++;
    const external = own(history?.entries,key);
    const local = archive.get(key);
    // An old rejection is still a rejection after a line disappears for one
    // version. Never silently opt it into a guided model request on return.
    if (!entry.text) {
      if (!local?.text && local?.origin === "manual") entry.origin = "manual";
      if (local?.review === "marked") entry.review = "marked";
      if (local?.error === "E_CONTENT_FILTER" || external?.error === "E_CONTENT_FILTER") {
        entry.error = "E_CONTENT_FILTER";
      }
    }
    const prev = external?.text ? external : local;
    if (prev?.text && prev.text !== entry.text) {
      const reason = external?.text && local?.text && external.text !== local.text ? "multiple" :
        blocker(key,entry,prev,locked,index,profile);
      const row = {key,text:entry.text,previous:prev.text};
      if (reason) {
        counts.conflicts++;
        rows.push({...row,kind:"conflict",reason,...(reason==="multiple"?{other:local.text}:{})});
      } else {
        rows.push({...row,kind:"reuse"});
        if (!skip.has(key)) {
          entry.text = prev.text;
          entry.origin = "memory:"+(prev===external?sourceId:archiveId);
          delete entry.error;
          delete entry.incremental;
          counts.reused++;
        }
      }
    } else if (!entry.text) {
      const before = entry.locator?.length === 1 && positions.get(entry.locator[0]);
      if (before) {
        entry.incremental = true;
        counts.changed++;
        rows.push({kind:"changed",key,before,previous:old[before].text});
      } else {
        const added = history ? !external : !present || present.incremental;
        if (added) {
          counts.added++;
          entry.incremental = true;
        }
        rows.push({kind:added?"added":"pending",key});
      }
    }
    if (entry.text && entry.text === local?.text) {
      if (!present?.text && local.review?.startsWith("approved:")) entry.review = local.review;
      archive.delete(key);
    }
    if (entry.origin === "manual" && entry.text) counts.manual++;
    if (!entry.text) counts.pending++;
  }
  const next = {...current,entries:fresh};
  if (archive.size) next.retired = Object.fromEntries(archive);
  else delete next.retired;
  return {next,rows,counts};
}
