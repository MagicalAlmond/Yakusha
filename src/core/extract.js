/**
 * Offline extraction: walk every `data/*.json` file and collect the strings a
 * player can read, keyed by their exact source text.
 *
 * The key is the raw string as it appears in JSON, so the runtime plugin can
 * look translations up with a plain object index - no fuzzy matching, no
 * re-tokenising, no normalisation drift.
 *
 * @module core/extract
 */

import path from "node:path";
import fs from "node:fs";
import { readPluginsFile } from "./pluginsfile.js";
import { collectPopups } from "./popups.js";
import { DB_FIELDS, SYSTEM_FIELDS, OPTION_HELP_FIELDS, COMMAND_PATHS, collectAtPaths, pickParamsWithSlots, walkCommands } from "./fields.js";
import { readDataDir } from "./datafile.js";
import { collectBundleCommands } from "./mv-bundle.js";

/** Files that hold nothing but records with event command lists. */
const COMMAND_ONLY_FILES = new Set(["CommonEvents.json", "Troops.json"]);

/**
 * @typedef {object} ExtractedEntry
 * @property {string} text source string
 * @property {Set<string>} contexts where it was found, e.g. "Map003.json:401"
 * @property {Set<string>} locators exact positions as JSON Pointers, e.g.
 *   "Map003.json#/events/0/pages/0/list/4/parameters/0"
 * @property {number} count number of occurrences
 */

/**
 * @typedef {object} ExtractionResult
 * @property {Map<string, ExtractedEntry>} entries
 * @property {Record<string, number>} perFile number of strings per file
 * @property {number} totalStrings strings seen, duplicates included
 * @property {Record<string, number>} commandCounts occurrences per command code
 * @property {string[]} undecodable files that could not be read as JSON
 * @property {Record<string, number>} encodings count of files per encoding
 */

/**
 * @typedef {object} FileMatcher
 * @property {(name: string) => boolean} matches decide whether this rule owns a file
 * @property {(data: any, name: string, add: (text: string, context: string, locator?: string) => void, counts: Record<string, number>) => void} collect
 *   pull every player visible string out of the parsed document
 */

/**
 * @typedef {object} ExtractPlan
 * @property {string} dataDir directory below the project root holding the data files
 * @property {FileMatcher[]} files ordered rules; the first matches() hit owns the file
 * @property {FileMatcher} [fallback] rule for files no listed rule claimed
 */

/**
 * The RPG Maker file plan: which data files exist and which fields of each hold
 * player visible text. Kept beside the other engine facts so a new engine ships
 * its own plan instead of editing this loop (docs/engines.md).
 *
 * @type {ExtractPlan}
 */
export const rmFilePlan = {
  dataDir: "data",
  files: [
    {
      matches: (name) => name === "System.json",
      collect: (data, name, add) => {
        for (const field of SYSTEM_FIELDS) {
          for (const hit of collectAtPaths(data, field)) {
            add(hit.value, name + ":" + field, name + "#" + hit.path);
          }
        }
      },
    },
    {
      matches: (name) => name === "SystemTexts.json",
      collect: (data, name, add) => {
        if (!data || typeof data !== "object" || Array.isArray(data)) return;
        for (const field of OPTION_HELP_FIELDS) {
          const value = Object.getOwnPropertyDescriptor(data, field)?.value;
          if (typeof value === "string") add(value, name + ":" + field, name + "#/" + field);
        }
      },
    },
    {
      matches: (name) => name === "MapInfos.json",
      collect: (data, name, add) => {
        if (!Array.isArray(data)) return;
        data.forEach((info, index) => {
          if (info && typeof info.name === "string") {
            add(info.name, name + ":name", name + "#/" + index + "/name");
          }
        });
      },
    },
    {
      matches: (name) => /^Map\d+\.json$/i.test(name),
      collect: (data, name, add, counts) => {
        if (data && typeof data.displayName === "string") {
          add(data.displayName, name + ":displayName", name + "#/displayName");
        }
        extractCommands(data, name, add, counts);
      },
    },
    {
      matches: (name) => COMMAND_ONLY_FILES.has(name),
      // CommonEvents entries also carry a name; both surfaces are translated by
      // the runtime plugin, so both are extracted here.
      collect: (data, name, add, counts) => {
        const fields = DB_FIELDS[name];
        if (fields && Array.isArray(data)) {
          data.forEach((record, index) => {
            if (!record || typeof record !== "object") return;
            for (const field of fields) {
              if (typeof record[field] === "string") {
                add(record[field], name + ":" + field, name + "#/" + index + "/" + field);
              }
            }
          });
        }
        extractCommands(data, name, add, counts);
      },
    },
  ],
  fallback: {
    matches: () => true,
    collect: (data, name, add) => {
      const fields = DB_FIELDS[name];
      if (!fields || !Array.isArray(data)) return;
      data.forEach((record, index) => {
        if (!record || typeof record !== "object") return;
        for (const field of fields) {
          const value = record[field];
          if (typeof value === "string") add(value, name + ":" + field, name + "#/" + index + "/" + field);
        }
      });
    },
  },
};
/**
 * Collect every player visible string of a project.
 *
 * @param {string} projectRoot directory containing data/
 * @param {ExtractPlan} [plan] engine file plan; defaults to the RPG Maker plan
 * @returns {ExtractionResult}
 */
export function extractProject(projectRoot, plan) {
  const enginePlan = plan || rmFilePlan;
  /** @type {ExtractionResult} */
  const result = { entries: new Map(), perFile: {}, totalStrings: 0, commandCounts: {}, undecodable: [], encodings: {} };
  const dataDir = path.join(projectRoot, enginePlan.dataDir);

  const add = (text, context, locator, header = false) => {
    if (typeof text !== "string" || text.length === 0) return;
    result.totalStrings += 1;
    const existing = result.entries.get(text);
    if (existing) {
      existing.count += 1;
      existing.contexts.add(context);
      if (header) (existing.headers ??= new Set()).add(locator);
      if (typeof locator === "string" && locator.length > 0) existing.locators.add(locator);
      return;
    }
    const locators = new Set();
    if (typeof locator === "string" && locator.length > 0) locators.add(locator);
    result.entries.set(text, { text, contexts: new Set([context]), locators, count: 1,
      ...(header ? {headers:new Set([locator])} : {}) });
  };

  for (const file of readDataDir(dataDir)) {
    result.encodings[file.encoding] = (result.encodings[file.encoding] || 0) + 1;
    if (file.data === null) {
      // A zero byte placeholder holds no text at all; only a file that really
      // has content we cannot read is worth reporting to the user.
      if (file.encoding !== "empty") result.undecodable.push(file.name);
      continue;
    }
    const name = file.name;
    const data = file.data;
    const before = result.totalStrings;

    // The first matching rule owns the file; the plan's fallback catches the
    // ordinary database files. A different engine swaps the plan, not this loop.
    const rule = enginePlan.files.find((candidate) => candidate.matches(name)) || enginePlan.fallback;
    if (rule) rule.collect(data, name, add, result.commandCounts);

    const strings = result.totalStrings - before;
    if (strings > 0) result.perFile[name] = strings;
  }

  const mz = fs.existsSync(path.join(projectRoot, "js/rmmz_core.js"));
  if (enginePlan === rmFilePlan && (mz || fs.existsSync(path.join(projectRoot, "js/rpg_core.js")))) {
    const before = result.totalStrings;
    let plugins = [];
    try {
      plugins = readPluginsFile(path.join(projectRoot, "js/plugins.js"));
    } catch {
      // Never evaluate a custom JS manifest. Database extraction can continue.
      result.undecodable.push("plugins.js");
    }
    collectPopups(plugins.filter(p => p?.name !== "YAKUSHA_Translator"), add, mz ? "mz" : "mv", projectRoot);
    if (result.totalStrings > before) result.perFile["plugins.js"] = result.totalStrings - before;
  } else if (enginePlan === rmFilePlan) {
    const before = result.totalStrings;
    collectBundleCommands(projectRoot,add);
    if (result.totalStrings > before) result.perFile["js/game.js"] = result.totalStrings - before;
  }
  return result;
}

/**
 * @param {string} dataDir
 * @returns {string[]}
 */
export function listJsonFiles(dataDir) {
  let entries;
  try {
    entries = readDataDir(dataDir);
  } catch {
    return [];
  }
  return entries.map((entry) => entry.name);
}

/**
 * Collect the player visible text of every event command in a file.
 *
 * Maps keep commands under `events[].pages[].list`, common events under
 * `[].list` and troops under `[].pages[].list`; walking the whole document
 * covers all three without hard coding each shape.
 *
 * @param {any} data parsed JSON document
 * @param {string} name file name, used to build contexts
 * @param {(text: string, context: string) => void} add
 * @param {Record<string, number>} counts
 */
function extractCommands(data, name, add, counts) {
  let header;
  walkCommands(data, ({ code, params, pointer, paramKey }) => {
    const followsHeader = code === 401 && pointer === header;
    header = code === 101 ? pointer.replace(/\d+$/, n=>String(Number(n)+1)) : null;
    counts[code] = (counts[code] || 0) + 1;
    const spec = COMMAND_PATHS[String(code)];
    if (!spec) return;
    for (const hit of pickParamsWithSlots(params, spec)) {
      add(hit.value, name + ":" + code, name + "#" + pointer + "/" + paramKey + "/" + hit.path, followsHeader);
    }
  });
}

/**
 * Convert an {@link ExtractionResult} into a plain sorted array, for stable
 * dictionary output and reproducible diffs.
 *
 * @param {ExtractionResult} result
 * @returns {Array<{ text: string, contexts: string[], count: number }>}
 */
export function toSortedArray(result) {
  return [...result.entries.values()]
    .map((entry) => ({
      text: entry.text,
      contexts: [...entry.contexts].sort(),
      locators: [...entry.locators].sort(),
      count: entry.count,
    }))
    .sort((a, b) => b.count - a.count || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
}
