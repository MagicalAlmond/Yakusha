/**
 * Dictionary access for the GUI shell.
 *
 * Electron-free and testable: the main process needs to read the dictionary
 * for the editor and write one entry back, but the on-disk format and the
 * validation stay with {@link module:core/dict} — the exact module the CLI
 * trusts. Single and batch edits share validation and an atomic save.
 *
 * @module gui/dictionary
 */

import fs from "node:fs";

import * as dict from "../src/core/dict.js";
import { samePlate } from "../src/core/mv-nameplate.js";
import { isPopup, validPopup } from "../src/core/popups.js";

/**
 * Read a project's dictionary for the editor.
 *
 * @param {string} projectRoot game root directory
 * @returns {{ file: string, entries: { key: string, text: string, contexts: string[], error?: string, review?: string, pending: boolean }[],
 *   translated: number, pendingCount: number }} sorted by key (UTF-16 order, the
 *   order the CLI's JSON output uses)
 * @throws {Error & { code: string }} E_NO_DICTIONARY / E_DICTIONARY like the runner
 */
export function readDictionary(projectRoot) {
  const file = dict.dictionaryPath(projectRoot);
  if (!fs.existsSync(file)) {
    return fail("E_NO_DICTIONARY", "no dictionary yet: " + file);
  }
  let data;
  try {
    data = dict.loadDictionary(file);
  } catch (error) {
    return fail("E_DICTIONARY", error && error.message ? error.message : String(error));
  }
  const entries = Object.keys(data.entries).sort().map((key) => {
    const entry = data.entries[key];
    return {
      key,
      text: entry.text,
      contexts: entry.contexts,
      ...(entry.origin ? {origin:entry.origin} : {}),
      ...(entry.incremental ? {incremental:true} : {}),
      error: entry.error,
      pending: entry.text === "",
      ...(entry.review ? { review: entry.review === "marked" ? "marked" : "approved" } : {}),
    };
  });
  const translated = entries.length - entries.filter((entry) => entry.pending).length;
  return { file, entries, translated, pendingCount: entries.length - translated };
}

/**
 * Write one entry's translation and save the dictionary.
 *
 * @param {string} projectRoot game root directory
 * @param {string} key source string (the dictionary key)
 * @param {string} text new target text ("" resets to pending)
 * @returns {{ file: string, key: string, translated: number, pendingCount: number }}
 * @throws {Error & { code: string }} E_NO_DICTIONARY / E_DICTIONARY / E_USAGE
 *   (unknown key)
 */
export function writeEntry(projectRoot, key, text) {
  const { file, translated, pendingCount } = writeEntries(projectRoot, [{ key, text }]);
  return { file, key, translated, pendingCount };
}

/**
 * Write several entries in one load/save pass. This is the batch form of
 * {@link writeEntry}; unknown keys fail the whole batch before anything is
 * written, so a partially applied bulk edit cannot happen.
 *
 * @param {string} projectRoot game root directory
 * @param {{ key: string, text?: string, review?: string, expectedText?: string }[]} updates
 * @returns {{ file: string, keys: string[], translated: number, pendingCount: number }}
 * @throws {Error & { code: string }} E_NO_DICTIONARY / E_DICTIONARY / E_USAGE
 */
export function writeEntries(projectRoot, updates) {
  if (!Array.isArray(updates)) return fail("E_USAGE", "a list of dictionary updates is required");
  for (const update of updates) {
    if (!update || typeof update.key !== "string" || update.key.length === 0) {
      return fail("E_USAGE", "a dictionary entry key is required");
    }
    if (Object.hasOwn(update, "review")) {
      if (!["marked", "approved", ""].includes(update.review) || typeof update.expectedText !== "string" ||
          Object.hasOwn(update, "text")) return fail("E_USAGE", "invalid review update");
    } else if (typeof update.text !== "string") return fail("E_USAGE", "the entry text must be a string");
  }
  const file = dict.dictionaryPath(projectRoot);
  if (!fs.existsSync(file)) return fail("E_NO_DICTIONARY", "no dictionary yet: " + file);
  let data;
  try {
    data = dict.loadDictionary(file);
  } catch (error) {
    return fail("E_DICTIONARY", error && error.message ? error.message : String(error));
  }
  for (const update of updates) {
    if (!Object.hasOwn(data.entries, update.key)) return fail("E_USAGE", "no such dictionary entry: " + update.key);
  }
  for (const update of updates) {
    const entry = data.entries[update.key];
    if (entry.engine === "mv" && update.text && !samePlate(update.key, update.text)) {
      return fail("E_NAMEPLATE", "Keep the name box, font size and portrait parameters intact.");
    }
    if (update.text && isPopup(entry) && !validPopup(update.key, update.text)) {
      return fail("E_POPUP_TOKENS", "Keep the popup icons, colours, line breaks and fields in order.");
    }
    if (Object.hasOwn(update, "expectedText") && update.expectedText !== entry.text) {
      return fail("E_DICTIONARY", "translation changed, reload dictionary: " + update.key);
    }
    if (update.review === "approved" && !entry.text) return fail("E_USAGE", "cannot approve an empty translation");
    if (update.review === "approved") entry.review = dict.approvalFor(entry.text);
    else if (update.review === "marked") entry.review = "marked";
    else if (update.review === "") delete entry.review;
    else {
      entry.text = update.text;
      entry.origin = "manual";
      if (entry.text) delete entry.error;
    }
  }
  try {
    dict.saveDictionary(file, data);
  } catch (error) {
    return fail("E_IO", "cannot write " + file + ": " + ((error && error.code) || "write failed"));
  }
  const translated = Object.values(data.entries).filter((entry) => entry.text !== "").length;
  return {
    file,
    keys: updates.map((update) => update.key),
    translated,
    pendingCount: Object.keys(data.entries).length - translated,
  };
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
