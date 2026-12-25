import fs from "node:fs";
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { dictionaryPath, loadDictionary, saveDictionary } from "../src/core/dict.js";
import { writeFileAtomic } from "../src/core/atomic.js";
import { characterHints } from "../src/pipeline/characters.js";
import { plainName, sourceTerms } from "../src/pipeline/lexicon.js";
import { reviewContext } from "../src/pipeline/context-review.js";
import { planCorrections } from "../src/pipeline/corrections.js";
import { dialogueRows, voiceHint } from "../src/pipeline/dialogue.js";
import { validateTranslation } from "../src/pipeline/translate.js";
import { getAdapter } from "../src/engines/registry.js";
import { buildGlossaryIndex, mentionedKeys } from "../src/pipeline/glossary.js";
import { readGlossary, saveGlossary, glossaryPath } from "./glossary.js";

// Build player-facing role cards entirely from extracted dictionary metadata.
export function roleCards(entries, terms = [], hints = {}) {
  const bySource = new Map(terms.filter(t => t.category === "person").map(t => [t.source, t]));
  const index = buildGlossaryIndex(Object.fromEntries(bySource));
  const seen = new Map();
  for (const [key, entry] of Object.entries(entries)) {
    const names = mentionedKeys(index, key);
    for (const speaker of entry.speakers || []) if (bySource.has(speaker)) names.add(speaker);
    for (const name of names) {
      if (!seen.has(name)) seen.set(name, { first:key, count:0, locations:new Set() });
      const row = seen.get(name);
      row.count++;
      for (const context of entry.contexts || []) {
        if (row.locations.size === 8) break;
        row.locations.add(context);
      }
    }
  }
  const cards = [];
  for (const [source, term] of bySource) {
    const hint = hints[source] || {related:[],variants:[]};
    const row = seen.get(source);
    cards.push({source, target:term.target || "", aliases:hint.related || [], variants:hint.variants || [], count:term.count || row?.count || 0,
      first:row?.first || "", locations:[...(row?.locations || [])]});
  }
  return cards.sort((a,b)=>b.count-a.count || a.source.localeCompare(b.source));
}

export function contextFindings(entries, terms = []) {
  const canonical = new Map(terms.filter(t => t.target).map(t => [t.source,t.target]));
  const findings = [];
  for (const [source, entry] of Object.entries(entries)) {
    if (!entry.text || !entry.text.trim()) continue;
    for (const [name, target] of canonical) if (source.includes(name) && !entry.text.includes(target))
      findings.push({kind:"term-drift", source, text:entry.text, term:name, expected:target, contexts:entry.contexts || []});
    if (/[぀-ヿ]/u.test(entry.text) && !/[぀-ゟ]/u.test(source))
      findings.push({kind:"residual-japanese", source, text:entry.text, contexts:entry.contexts || []});
  }
  return findings;
}

const protectedPart = /\\[a-zA-Z]+(?:\[[^\]\n]*\])?|\[[^\]\n]*\]|\{[^}\n]*\}|<[^>\n]*>|%\d+|%\([^)]+\)\w/g;
function count(text, name) { return text.split(name).length - 1; }
function protectedHit(text, name) {
  // RPG Maker's explicit name box is display text, unlike an arbitrary tag.
  const body = text.replace(/\\N<([^<>]*)>/gi, (tag, value) => value === name ? " " : tag);
  return body.match(protectedPart)?.some(token => token.includes(name));
}

// Only literal occurrences in text. A player can explicitly opt into
// ambiguous counts, short words or previously approved lines.
export function planRename(entries, terms, {source, before, after}) {
  if (!source?.trim() || !plainName(before) || !plainName(after) || before === after) throw new Error("invalid");
  const rows = [];
  let skipped = 0;
  const conflicts = terms.filter(t => t.source !== source && (t.source.includes(source) || t.target.includes(before)));
  for (const [key, entry] of Object.entries(entries)) {
    const text = entry.text;
    if (!key.includes(source) || !text.includes(before)) continue;
    // Never touch markup, even if the same name also occurs in plain text.
    if (protectedHit(text, before) || protectedHit(key, source) ||
        (after.includes(before) && text.includes(after))) {
      skipped++;
      continue;
    }
    const ambiguous = key === source ? text !== before : (source.length < 2 || before.length < 2 ||
      count(key, source) !== count(text, before) || text.includes(after) ||
      conflicts.some(t => key.includes(t.source) || (t.target !== before && text.includes(t.target))));
    const reason = entry.review?.startsWith("approved:") ? "approved" : ambiguous ? "ambiguous" : "";
    rows.push({ key, text, next:text.replaceAll(before, () => after), reason });
  }
  return { rows, skipped };
}

function snapshot(root) {
  const file = dictionaryPath(root), glossary = glossaryPath(root);
  const original = fs.readFileSync(file, "utf8");
  const saved = fs.existsSync(glossary) ? fs.readFileSync(glossary, "utf8") : null;
  const version = createHash("sha256").update(original).update(saved === null ? "\0" : "\x01").update(saved ?? "").digest("hex");
  return { file, glossary, original, saved, version };
}

function restoreGlossary(state) {
  if (state.saved !== null) writeFileAtomic(state.glossary, state.saved);
  else if (fs.existsSync(state.glossary)) fs.unlinkSync(state.glossary);
}

// One undo per project for this application session. Never trust edits or
// backup filenames supplied by a renderer or a game directory.
const history = new Map();
export function rememberCorrections(record) {
  history.set(record.file, record);
}

// Keep the same one-level, version-checked undo as a manual rename. The
// snapshot is taken *after* translation, so undo never discards paid work.
export function correctNewTranslations({root, data, keys, glossary, profile}, remember = rememberCorrections) {
  try {
    const {changes, ...review} = planCorrections(data.entries, keys, glossary, profile);
    if (!changes.length) return review.remainingTerms || review.remainingTraditional ? {count:0, ...review} : null;
    const state = snapshot(root);
    if (state.original !== JSON.stringify(data, null, 2) + "\n") throw new Error("stale");
    const manual = readGlossary(root).entries.filter(t => t.target.trim());
    if (manual.length !== Object.keys(glossary).length || manual.some(t => glossary[t.source] !== t.target)) throw new Error("stale");
    const original = gzipSync(state.original, {level:1});
    for (const {key, after} of changes) data.entries[key].text = after;
    saveDictionary(state.file, data);
    remember({file:state.file, original, version:snapshot(root).version, count:changes.length, automatic:true});
    return {count:changes.length, ...review};
  } catch {
    // The unmodified model output has already been saved by the runner.
    return {count:0, failed:true};
  }
}

export function terminologyTools(root, request) {
  const { action } = request;
  const file = dictionaryPath(root);
  if (action === "scan") {
    const data = loadDictionary(file), terms = sourceTerms(data.entries);
    const glossary = readGlossary(root).entries;
    const hints = characterHints(data.entries, terms, glossary);
    const engine = Object.values(data.entries).find(entry => entry.engine)?.engine;
    const review = reviewContext(data.entries, glossary, { terms, hints, profile:getAdapter(engine)?.profile });
    const findings = Object.entries(review.groups).flatMap(([kind, rows]) => rows.map(row => ({kind, ...row})));
    return { terms, hints, cards:roleCards(data.entries, terms, hints), findings, review, undo:history.has(file),
      automatic:history.get(file)?.automatic || false };
  }
  const state = snapshot(root);
  if (action === "dialogue" || action === "sceneText") {
    const data = loadDictionary(file);
    const rows = dialogueRows(data.entries);
    if (action === "dialogue") {
      const {groups} = reviewContext(data.entries,readGlossary(root).entries);
      const issues = new Map(), local = new Map();
      for (const [kind,findings] of Object.entries(groups)) {
        for (const finding of findings) {
          const index = finding.sceneLocation ? local : issues;
          for (const key of finding.names || [finding.sceneLocation || finding.key || finding.source]) {
            if (!index.has(key)) index.set(key,new Set());
            index.get(key).add(kind);
          }
        }
      }
      for (const row of rows) {
        row.issues = [...((row.custom ? local.get(row.loc) : issues.get(row.key)) || [])];
        const hint = voiceHint(row.key,row.text);
        if (hint) row.issues.push(hint);
      }
      return {rows,version:state.version};
    }
    if (request.version !== state.version) throw new Error("stale");
    const row = rows.find(r=>r.loc===request.loc && r.key===request.key);
    const text = request.text;
    if (!row?.editable || typeof text !== "string" ||
        (text && !validateTranslation(row.key,text).ok)) throw new Error("invalid");
    const entry = data.entries[row.key];
    const overrides = entry.sceneText ??= {};
    if (!text || text===entry.text) delete overrides[row.loc];
    else overrides[row.loc] = text;
    if (!Object.keys(overrides).length) delete entry.sceneText;
    if (entry.review?.startsWith("approved:")) delete entry.review;
    saveDictionary(file,data);
    return {version:snapshot(root).version,text:overrides[row.loc] || entry.text,custom:!!overrides[row.loc]};
  }
  if (action === "undo") {
    const last = history.get(file);
    if (!last || state.version !== last.version) throw new Error("stale");
    if (last.automatic) {
      writeFileAtomic(file, gunzipSync(last.original).toString("utf8"));
      history.delete(file);
      return {count:last.count, automatic:true};
    }
    restoreGlossary({ ...state, saved:last.saved });
    try { writeFileAtomic(file, gunzipSync(last.original).toString("utf8")); }
    catch (error) { restoreGlossary(state); throw error; }
    history.delete(file);
    return { count:last.count };
  }
  const data = loadDictionary(file);
  const terms = readGlossary(root).entries;
  const { source, before, after, locked } = request;
  if (typeof source !== "string" || !source.trim() || !plainName(after)) throw new Error("invalid");
  const index = terms.findIndex(e => e.source === source);
  const signature = createHash("sha256").update(JSON.stringify([state.version, source, before, after, locked])).digest("hex");
  const plan = before && before !== after ? planRename(data.entries, terms, request) : {rows:[], skipped:0};
  if (action === "preview") return { ...plan, signature };
  if (action !== "apply" || request.signature !== signature || !Array.isArray(request.keys)) throw new Error("stale");
  const selected = new Set(request.keys);
  const changes = plan.rows.filter(row => selected.has(row.key));
  if (changes.length !== selected.size) throw new Error("stale");
  const term = {source, target:after, locked:locked === true, ...(request.owner ? {owner:request.owner} : {})};
  if (index < 0) terms.push(term);
  else terms[index] = term;
  for (const row of changes) {
    const entry = data.entries[row.key];
    entry.text = row.next;
    entry.origin = "manual";
    delete entry.error;
    if (entry.review !== "marked") delete entry.review;
  }
  const original = gzipSync(state.original, { level:1 });
  saveGlossary(root, terms);
  try { if (changes.length) saveDictionary(file, data); }
  catch (error) { restoreGlossary(state); throw error; }
  history.set(file, { original, saved:state.saved, version:snapshot(root).version, count:changes.length });
  return { count:changes.length };
}
