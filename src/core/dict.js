/**
 * Translation memory: a flat map from MZ source text to translated text, plus
 * per key provenance so a translator can tell where a string came from.
 *
 * On disk (`yakusha/dictionary.json`):
 * {
 *   "format": "yakusha/1",
 *   "game": "Example Game",
 *   "updatedAt": "2026-...",
 *   "entries": {
 *     "<source>": {
 *       "text": "<translation>",
 *       "contexts": ["Map003.json:401"],
 *       "engine": "mz",
 *       "locator": ["Map003.json#/events/0/pages/0/list/4/parameters/0"]
 *     }
 *   }
 * }
 *
 * `engine` and `locator` are optional provenance added in 0.17. A dictionary
 * written by an older version has neither and still loads; both are dropped
 * from an entry only when they are malformed.
 *
 * @module core/dict
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { writeFileAtomic } from "./atomic.js";

export const FORMAT = "yakusha/1";

/**
 * Define an entry without treating a key such as "__proto__" as the prototype
 * setter. Object.defineProperty creates an ordinary own property even for
 * names that exist on Object.prototype.
 *
 * @param {Record<string, unknown>} map
 * @param {string} key
 * @param {unknown} value
 */
function defineEntry(map, key, value) {
  Object.defineProperty(map, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/**
 * Add an entry that extraction never saw, such as a UI label drawn from a game
 * script. The key goes through defineEntry so a source string like "__proto__"
 * stays an ordinary own property.
 *
 * @param {Dictionary} dict
 * @param {string} key
 * @param {string} text
 */
export function addEntry(dict, key, text) {
  defineEntry(dict.entries, key, { text, contexts: [], seeded: true });
}

export const DICT_DIR = "yakusha";
export const DICT_FILE = "dictionary.json";

/**
 * @typedef {{ text: string, contexts: string[], seeded?: boolean, engine?: string, locator?: string[], error?: string, review?: string, origin?: string }} Entry
 * @typedef {{ format: string, game: string|null, updatedAt: string, entries: Record<string, Entry> }} Dictionary
 */

/** @returns {Dictionary} */
export function emptyDictionary(game = null) {
  return { format: FORMAT, game, updatedAt: new Date().toISOString(), entries: {} };
}

/**
 * @param {string} projectRoot
 * @returns {string}
 */
export function dictionaryPath(projectRoot) {
  return path.join(projectRoot, DICT_DIR, DICT_FILE);
}

/** A manual approval applies only to the exact translation reviewed. */
export function approvalFor(text) {
  return "approved:" + createHash("sha256").update(text).digest("hex");
}

function validReview(entry) {
  return entry.review === "marked" || (entry.text && entry.review === approvalFor(entry.text));
}

/**
 * @param {string} file
 * @returns {Dictionary}
 */
export function loadDictionary(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!raw || !raw.entries || typeof raw.entries !== "object" || Array.isArray(raw.entries)) {
    throw new Error("not a yakusha dictionary: " + file);
  }
  return {
    format: typeof raw.format === "string" ? raw.format : FORMAT,
    game: typeof raw.game === "string" ? raw.game : null,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
    entries: readEntries(raw.entries),
    ...(raw.renpySource === "japanese" ? {renpySource:"japanese"} : {}),
    ...(raw.retired && typeof raw.retired === "object" && !Array.isArray(raw.retired)
      ? {retired:readEntries(raw.retired)} : {}),
  };
}

function readEntries(values) {
  const entries = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") defineEntry(entries, key, { text: value, contexts: [] });
    else if (value && typeof value.text === "string") {
      const entry = { text: value.text, contexts: Array.isArray(value.contexts) ? value.contexts : [] };
      // Optional provenance (0.17). Malformed values are dropped rather than
      // failing the whole dictionary: they never change what is translated.
      if (typeof value.engine === "string" && value.engine.length > 0) entry.engine = value.engine;
      if (Array.isArray(value.speakers)) entry.speakers = value.speakers.filter(s => typeof s === "string");
      if (value.seeded === true) entry.seeded = true;
      if (!entry.text && value.incremental === true) entry.incremental = true;
      if (Array.isArray(value.locator)) {
        const locator = value.locator.filter((item) => typeof item === "string" && item.length > 0);
        if (locator.length > 0) entry.locator = locator;
        if (Array.isArray(value.headers)) entry.headers = value.headers.filter(s=>typeof s==="string");
        copySceneText(entry,value);
      }
      // A previous run may have recorded why a translation was rejected; keep
      // it so `status` can report it without guessing.
      if (typeof value.error === "string" && value.error.length > 0) entry.error = value.error;
      if (typeof value.review === "string" && validReview(value)) entry.review = value.review;
      if (typeof value.origin === "string" && /^(?:model|manual|glossary|import|layout|memory:[a-f0-9]{12})$/.test(value.origin)) entry.origin = value.origin;
      defineEntry(entries, key, entry);
    }
  }
  return entries;
}

/**
 * @param {string} file
 * @param {Dictionary} dict
 */
export function saveDictionary(file, dict) {
  for (const entry of Object.values(dict.entries)) {
    if (entry.review && !validReview(entry)) delete entry.review;
    if (entry.text) delete entry.incremental;
  }
  dict.updatedAt = new Date().toISOString();
  writeFileAtomic(file, JSON.stringify(dict, null, 2) + "\n");
}

/**
 * Record an untranslated source string.
 *
 * @param {Dictionary} dict
 * @param {string} source
 * @param {string} context e.g. "Map003.json:401"
 */
export function note(dict, source, context) {
  if (typeof source !== "string" || source.length === 0) return;
  const existing = Object.hasOwn(dict.entries, source) ? dict.entries[source] : undefined;
  if (existing) {
    if (context && !existing.contexts.includes(context)) existing.contexts.push(context);
    return;
  }
  defineEntry(dict.entries, source, { text: "", contexts: context ? [context] : [] });
}

/**
 * Record one freshly extracted entry in the dictionary.
 *
 * A new key starts empty; an existing key keeps its translation and only gains
 * the contexts, engine and locators the new extraction found. Locators are
 * positions in the current game files, so a re-extraction replaces them
 * wholesale instead of accumulating stale ones.
 *
 * @param {Record<string, Entry>} entries dictionary entries
 * @param {{ text: string, contexts: Set<string>, locators?: Set<string> }} source extracted entry
 * @param {string} engine engine id, e.g. "mz" or "rgss"
 * @returns {boolean} true when a new key was added
 */
export function recordExtracted(entries, source, engine) {
  const locator = [...(source.locators || [])].sort();
  const before = Object.hasOwn(entries, source.text) ? entries[source.text] : undefined;
  if (!before) {
    const entry = { text: "", contexts: [...source.contexts].sort(), engine };
    if (source.headers?.size) entry.headers = [...source.headers].sort();
    if (locator.length > 0) entry.locator = locator;
    if (source.speakers?.size) entry.speakers = [...source.speakers].sort();
    defineEntry(entries, source.text, entry);
    return true;
  }
  if (source.speakers?.size) before.speakers = [...source.speakers].sort();
  else delete before.speakers;
  delete before.seeded;
  if (source.headers?.size) before.headers = [...source.headers].sort();
  else delete before.headers;
  for (const context of source.contexts) {
    if (!before.contexts.includes(context)) before.contexts.push(context);
  }
  if (typeof before.engine !== "string" || before.engine.length === 0) before.engine = engine;
  if (locator.length > 0) before.locator = locator;
  if (before.sceneText) copySceneText(before, before, locator);
  return false;
}

// A local exception belongs to this exact source at this exact event slot.
// Never carry it to a different position or import it from another project.
export function copySceneText(entry, previous, locations = entry.locator) {
  if (!previous?.sceneText || typeof previous.sceneText !== "object") return;
  const overrides = Object.fromEntries((locations || []).flatMap(loc => {
    const text = previous.sceneText[loc];
    return typeof text === "string" && text.trim() ? [[loc,text]] : [];
  }));
  if (Object.keys(overrides).length) entry.sceneText = overrides;
  else delete entry.sceneText;
}

/**
 * Merge one extraction into dictionary entries and report keys it no longer
 * produces.
 *
 * Every extractor calls this with the entries the current run found. New keys
 * are recorded through {@link recordExtracted}; existing keys keep their
 * translation and only gain the fresh contexts. With `options.prune` the keys
 * this run did not find are dropped as well: a game update renames or removes
 * lines, and keys left behind would otherwise sit in the dictionary forever,
 * inflating the pending count that `status`, `doctor` and
 * `verify --require-complete` read.
 *
 * @param {Record<string, Entry>} entries dictionary entries, mutated in place
 * @param {Iterable<{ text: string, contexts: Set<string>, locators?: Set<string> }>} extracted what this run found
 * @param {string} engine engine id, e.g. "mz" or "rgss"
 * @param {{ prune?: boolean }} [options]
 * @returns {{ added: number, stale: number, pruned: number }} added keys, keys the game no longer has, and how many were dropped
 */
export function mergeExtracted(entries, extracted, engine, options = {}) {
  const found = [...extracted];
  const updating = Object.values(entries).some(e=>!e.seeded && e.text);
  let added = 0;
  for (const entry of found) {
    if (recordExtracted(entries, entry, engine)) {
      added += 1;
      if (updating) entries[entry.text].incremental = true;
    }
  }
  const current = new Set(found.map((entry) => entry.text));
  const stale = Object.keys(entries).filter((key) => !current.has(key) && !entries[key].seeded);
  let pruned = 0;
  if (options.prune === true) {
    for (const key of stale) {
      delete entries[key];
      pruned += 1;
    }
  }
  return { added, stale: stale.length, pruned };
}
/**
 * Only translated entries. RPG Maker embedded builds can opt into per-location
 * exceptions. Other exports and engine adapters retain a flat string map.
 *
 * @param {Dictionary} dict
 * @param {{scenes?: boolean}} [options]
 * @returns {Record<string, string | {text:string,sceneText:Record<string,string>}>}
 */
export function translatedOnly(dict, { scenes = false } = {}) {
  const out = {};
  for (const [key, value] of Object.entries(dict.entries)) {
    if (value && typeof value.text === "string" && value.text.length > 0) {
      defineEntry(out, key, scenes && value.sceneText ? {text:value.text,sceneText:value.sceneText} : value.text);
    }
  }
  return out;
}

/**
 * @param {Dictionary} dict
 * @returns {{ total: number, translated: number, pending: number }}
 */
export function stats(dict) {
  const keys = Object.keys(dict.entries);
  const translated = keys.filter((k) => dict.entries[k].text).length;
  return { total: keys.length, translated, pending: keys.length - translated };
}
