/**
 * Project glossary access for the GUI shell.
 *
 * A glossary is the file `translate --glossary` already reads: a
 * `yakusha/glossary/1` document whose `entries` map source text to target
 * text. This module owns only the project-local file at
 * `<game>/yakusha/glossary.json` (or an explicitly chosen import/export
 * path). CSV/TSV imports are converted to terms in memory. It never writes the
 * dictionary.
 *
 * @module gui/glossary
 */

import fs from "node:fs";
import path from "node:path";

import { validateGroups } from "../src/pipeline/characters.js";
import { parseDelimitedRows } from "../src/cli/table.js";
import { writeFileAtomic } from "../src/core/atomic.js";

export const GLOSSARY_FORMAT = "yakusha/glossary/1";
export const GLOSSARY_DIR = "yakusha";
export const GLOSSARY_FILE = "glossary.json";

/**
 * @param {string} projectRoot
 * @param {string} [file] absolute path or a path relative to the game root
 * @returns {string}
 */
export function glossaryPath(projectRoot, file) {
  if (typeof file === "string" && file.trim().length > 0) {
    return path.isAbsolute(file) ? file : path.resolve(projectRoot, file);
  }
  return path.join(projectRoot, GLOSSARY_DIR, GLOSSARY_FILE);
}

/**
 * Read a glossary file. A missing default file is an empty glossary (the
 * project simply has not made one yet); a missing explicitly chosen file is
 * an error, because the caller asked for that exact file.
 *
 * @param {string} projectRoot
 * @param {string} [file]
 * @returns {{ file: string, exists: boolean, entries: { source: string, target: string }[], count: number }}
 * @throws {Error & { code: string }}
 */
export function readGlossary(projectRoot, file) {
  const explicit = typeof file === "string" && file.trim().length > 0;
  const target = glossaryPath(projectRoot, file);
  if (!fs.existsSync(target)) {
    if (!explicit) return { file: target, exists: false, entries: [], count: 0 };
    return fail("E_NO_GLOSSARY", "no glossary file: " + target);
  }
  let raw;
  try {
    const text = fs.readFileSync(target, "utf8");
    const ext = path.extname(target).toLowerCase();
    if (ext === ".csv" || ext === ".tsv") {
      const rows = parseDelimitedRows(text, ext === ".csv" ? "," : "\t");
      const header = rows.shift();
      if (!header || ![2, 3].includes(header.length) || header[0] !== "source" ||
          header[1] !== "target" || (header.length === 3 && header[2] !== "contexts")) {
        throw new Error("expected source,target or source,target,contexts");
      }
      const terms = new Map();
      for (const [index, row] of rows.entries()) {
        const [source, translation] = row;
        if (row.length !== header.length || !source.trim()) throw new Error("invalid row " + (index + 2));
        if (!translation.trim()) continue;
        if (terms.has(source) && terms.get(source) !== translation) throw new Error("conflicting row " + (index + 2));
        terms.set(source, translation);
      }
      raw = { entries: Object.fromEntries(terms) };
    } else {
      raw = JSON.parse(text.replace(/^\uFEFF/, ""));
    }
  } catch (error) {
    return fail("E_GLOSSARY", "cannot read glossary " + target + ": " + ((error && error.message) || "invalid JSON"));
  }
  const map = raw && typeof raw === "object" && raw.entries && typeof raw.entries === "object" ? raw.entries : raw;
  if (!map || typeof map !== "object" || Array.isArray(map)) {
    return fail("E_GLOSSARY", "not a yakusha glossary: " + target);
  }
  const locked = new Set(Array.isArray(raw.locked) ? raw.locked : []);
  const entries = [];
  for (const [source, targetText] of Object.entries(map)) {
    if (typeof targetText !== "string") {
      return fail("E_GLOSSARY", "glossary entry is not a string: " + source);
    }
    if (source.length === 0) continue;
    const owner = raw.entries && raw.owners && Object.hasOwn(raw.owners, source) ? raw.owners[source] : null;
    entries.push({ source, target: targetText, ...(locked.has(source) ? {locked:true} : {}), ...(typeof owner === "string" && owner ? {owner} : {}) });
  }
  validateGroups(entries);
  entries.sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : 0));
  return { file: target, exists: true, entries, count: entries.length };
}

/**
 * Write a glossary. `entries` may be an array of `{source,target}` pairs or
 * the plain source-to-target object the CLI accepts.
 *
 * @param {string} projectRoot
 * @param {{ source: string, target: string }[] | Record<string, string>} entries
 * @param {string} [file]
 * @returns {{ file: string, exists: true, entries: { source: string, target: string }[], count: number }}
 * @throws {Error & { code: string }}
 */
export function saveGlossary(projectRoot, entries, file) {
  const target = glossaryPath(projectRoot, file);
  const list = normalizeEntries(entries);
  validateGroups(list);
  const map = {};
  for (const entry of list) {
    if (Object.hasOwn(map, entry.source)) return fail("E_USAGE", "duplicate glossary source: " + entry.source);
    Object.defineProperty(map, entry.source, {
      value: entry.target,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const document = {
    format: GLOSSARY_FORMAT,
    game: null,
    generatedAt: new Date().toISOString(),
    entries: map,
    ...(list.some(e => e.owner) ? { owners:Object.fromEntries(list.filter(e=>e.owner).map(e=>[e.source,e.owner])) } : {}),
    ...(list.some(e => e.locked) ? { locked:list.filter(e => e.locked).map(e => e.source) } : {}),
  };
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    writeFileAtomic(target, JSON.stringify(document, null, 2) + "\n");
  } catch (error) {
    return fail("E_IO", "cannot write " + target + ": " + ((error && error.code) || "write failed"));
  }
  return { file: target, exists: true, entries: list, count: list.length };
}

/**
 * @param {{ source: string, target: string }[] | Record<string, string>} entries
 * @returns {{ source: string, target: string }[]}
 */
export function normalizeEntries(entries) {
  if (Array.isArray(entries)) {
    const out = [];
    for (const entry of entries) {
      if (!entry || typeof entry.source !== "string" || entry.source.length === 0) {
        return fail("E_USAGE", "a glossary source is required");
      }
      if (typeof entry.target !== "string") {
        return fail("E_USAGE", "a glossary target must be a string");
      }
      out.push({ source: entry.source, target: entry.target, ...(typeof entry.owner === "string" && entry.owner ? {owner:entry.owner} : {}), ...(entry.locked === true ? {locked:true} : {}) });
    }
    return out;
  }
  if (!entries || typeof entries !== "object") {
    return fail("E_USAGE", "glossary entries must be an object or an array");
  }
  return Object.entries(entries).map(([source, target]) => {
    if (typeof target !== "string") return fail("E_USAGE", "a glossary target must be a string: " + source);
    return { source, target };
  });
}

/**
 * @param {string} code
 * @param {string} message
 * @returns {never}
 */
function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
