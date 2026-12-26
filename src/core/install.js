/**
 * Install / remove the runtime plugin inside a game folder.
 *
 * Installing is deliberately boring and reversible:
 *
 *   1. js/plugins.js is copied to js/plugins.js.yakusha-backup once.
 *   2. Register the plugin, ahead of MV plugins that cache translated parameters.
 *   3. YAKUSHA_Translator.js is written next to the game's own plugins.
 *
 * Uninstalling reverses exactly those three steps, so a game that never had
 * yakusha is byte identical afterwards.
 *
 * @module core/install
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildRules } from "./fields.js";
import {
  readPluginsFile,
  parsePluginsJs,
  serialisePluginsJs,
  pluginsJsLayout,
  upsertPlugin,
  removePlugin,
} from "./pluginsfile.js";
import { VERSION } from "../version.js";
import { copyFileAtomic, writeFileAtomic } from "./atomic.js";
import { assertInsideRoot } from "./paths.js";
import { collectBundleCommands } from "./mv-bundle.js";
import { platePattern, numericArgs, dynamicPlate } from "./mv-nameplate.js";
import { htmlEntry, htmlBackup, installHtml, uninstallHtml } from "./mv-html.js";
import { popupIndex, questHeaders, approvedPluginFields, POPUP } from "./popups.js";
import { dictionaryPath, loadDictionary } from "./dict.js";

export const PLUGIN_NAME = "YAKUSHA_Translator";
export const PLUGIN_FILE = "YAKUSHA_Translator.js";
export const BACKUP_SUFFIX = ".yakusha-backup";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = path.join(HERE, "..", "plugin", PLUGIN_FILE);

/**
 * @typedef {{ pluginPath: string, registered: boolean, backupPath: string|null, createdBackup: boolean, staleBackup: boolean, state: "added"|"enabled"|"unchanged", dryRun?: true }} InstallResult
 */

/**
 * Render the plugin source for a game.
 *
 * The rules blob is regenerated from {@link buildRules} on every install so the
 * shipped plugin can never disagree with the extractor.
 *
 * @param {{ embed?: Record<string,string>|null }} [options]
 * @returns {string}
 */
export function renderPlugin(options = {}) {
  const template = fs.readFileSync(TEMPLATE, "utf8");
  // The template carries a placeholder version; package.json is the single
  // source of truth (docs/engines.md §11), so render it on every install.
  const versionPattern = /const VERSION = "[^"]*";/;
  if (!versionPattern.test(template)) throw new Error("plugin template is missing the VERSION constant");
  let versioned = template.replace(versionPattern, "const VERSION = " + JSON.stringify(VERSION) + ";")
    .replace("const DUAL_START = false;", "const DUAL_START = " + (options.dual === true) + ";");
  if (options.portable) {
    versioned = versioned.replace('const PLUGIN_NAME = "YAKUSHA_Translator";','const PLUGIN_NAME = "YAKUSHA_Portable";')
      .replace("params.questHeaders", () => JSON.stringify(JSON.stringify(options.portable.headers)));
  }
  const rules = JSON.stringify(buildRules(options));
  const withRules = replaceBlock(versioned, "RULES", rules);
  if (!options.embed) return withRules;
  const json = JSON.stringify(options.embed);
  return replaceBlock(withRules, "EMBEDDED", options.portable ? "JSON.parse(" + JSON.stringify(json) + ")" : json);
}

/**
 * @param {string} source
 * @param {string} name
 * @param {string} body
 * @returns {string}
 */
function replaceBlock(source, name, body) {
  const begin = "//<<<" + name + ">>>";
  const end = "//<<<END-" + name + ">>>";
  const from = source.indexOf(begin);
  const to = source.indexOf(end);
  if (from < 0 || to < 0 || to < from) {
    throw new Error("plugin template is missing the " + name + " block");
  }
  const head = source.slice(0, from + begin.length);
  const tail = source.slice(to);
  return head + "\n    const " + name + " = " + body + ";\n    " + tail;
}

/**
 * @param {import("./mzproject.js").Project} project
 * @returns {{ installed: boolean, registered: boolean, pluginPath: string }}
 */
export function isInstalled(project) {
  const pluginPath = path.join(project.pluginDir, PLUGIN_FILE);
  if (!fs.existsSync(pluginPath)) return { installed: false, registered: false, pluginPath };
  let registered = false;
  try {
    registered = project.bundled ? htmlEntry(project)?.status === true :
      readPluginsFile(project.pluginsFile).some((entry) => entry && entry.name === PLUGIN_NAME);
  } catch {
    registered = false;
  }
  return { installed: true, registered, pluginPath };
}

/**
 * Fields that decide whether two plugin lists are "the same file after our
 * entry was added". Only the fields RPG Maker stores matter: a reformat or a
 * different key order is not an edit worth protecting.
 *
 * @param {Record<string, unknown>|null} plugin
 * @returns {Record<string, unknown>|null}
 */
function normalisePlugin(plugin) {
  if (!plugin) return null;
  const parameters = {};
  const keys = Object.keys(plugin.parameters || {}).sort();
  for (const key of keys) parameters[key] = plugin.parameters[key];
  return { name: plugin.name, status: plugin.status, description: plugin.description, parameters };
}

/**
 * @param {Array<Record<string, unknown>>} a
 * @param {Array<Record<string, unknown>>} b
 * @returns {boolean}
 */
function samePlugins(a, b) {
  return JSON.stringify(a.map(normalisePlugin)) === JSON.stringify(b.map(normalisePlugin));
}

/**
 * @param {import("./mzproject.js").Project} project
 * @param {{ embed?: Record<string,string>|null, parameters?: Record<string,string>, dryRun?: boolean }} [options]
 * @returns {string}
 */
export function renderProjectPlugin(project, options = {}) {
  if (!project.bundled) return renderPlugin(options);
  const commands = [];
  collectBundleCommands(project.root, (text, context, locator) => {
    commands.push([context.split(":")[1], locator.split("/").pop(), text]);
  });
  const template = replaceBlock(renderPlugin(options), "BUNDLE", JSON.stringify({
    styles: project.styles || [], plate:platePattern.source, args:numericArgs.source, dynamic:dynamicPlate.source,
  }));
  return replaceBlock(template, "BUNDLE_COMMANDS", JSON.stringify(commands));
}

/**
 * Build the explicit plugin+field+source approval list embedded in the runtime
 * plugin. The dictionary is the translator's confirmation surface: only
 * entries with a valid translation and a generic candidate context are
 * approved. Missing or damaged dictionaries yield an empty list; install
 * must never fail because of an optional dictionary.
 * @param {import("./mzproject.js").Project} project
 * @param {Array<Record<string, unknown>>} plugins
 * @param {{pluginFields?: Array<{plugin:string, field:string, source?:string}>}} options
 */
function approvedPluginFieldsFor(project, plugins, options = {}) {
  if (Array.isArray(options.pluginFields)) {
    // Bind legacy explicit overrides to the value present at installation too.
    return options.pluginFields.slice(0, POPUP.candidate.maxEntries).flatMap(row => {
      if (!row || typeof row.plugin !== "string" || typeof row.field !== "string") return [];
      const source = plugins.find(p => p?.status === true && p.name === row.plugin)?.parameters?.[row.field];
      if (typeof source !== "string" || (row.source !== undefined && source !== row.source)) return [];
      return [{plugin: row.plugin, field: row.field, source}];
    });
  }
  const file = dictionaryPath(project.root);
  if (!fs.existsSync(file)) return [];
  try {
    return approvedPluginFields(plugins, loadDictionary(file), project.engine);
  } catch {
    return [];
  }
}

/** @returns {InstallResult} */
export function installPlugin(project, options = {}) {
  if (fs.existsSync(path.join(project.pluginDir,"YAKUSHA_Portable.js"))) {
    throw Object.assign(new Error("请先从 YakushaPatch 卸载独立汉化补丁，再使用本地安装。"),{code:"E_IO"});
  }
  let renderOptions;
  if (project.bundled) {
    let bundledPlugins = [];
    try {
      bundledPlugins = parsePluginsJs(fs.readFileSync(path.join(project.root,"js","plugins.js"),"utf8")).plugins;
    } catch { /* Bundled MV without a plugins.js has no generic plugin params. */ }
    renderOptions = {...options, pluginFields: approvedPluginFieldsFor(project, bundledPlugins, options)};
    const script = renderProjectPlugin(project,renderOptions);
    return installHtml(project, path.join(project.pluginDir, PLUGIN_FILE),
      project.indexPath + BACKUP_SUFFIX, script, options.dryRun === true);
  }
  const backupPath = project.pluginsFile + BACKUP_SUFFIX;
  const pluginPath = path.join(project.pluginDir, PLUGIN_FILE);
  // Check every path before touching the disk: a project object with a
  // pluginDir outside the root must not leave a half-installed game behind.
  assertInsideRoot(project, project.pluginsFile);
  assertInsideRoot(project, backupPath);
  assertInsideRoot(project, pluginPath);
  const original = fs.readFileSync(project.pluginsFile, "utf8");
  const plugins = parsePluginsJs(original).plugins;
  renderOptions = {...options, pluginFields: approvedPluginFieldsFor(project, plugins, options)};

  const createdBackup = !fs.existsSync(backupPath);
  let staleBackup = false;
  if (!createdBackup) {
    // The backup only describes the file it was taken from. If the game
    // updated or another mod rewrote plugins.js since then, restoring it on
    // uninstall would silently throw those edits away (see uninstallPlugin).
    const backup = parsePluginsJs(fs.readFileSync(backupPath, "utf8")).plugins;
    staleBackup = !samePlugins(plugins.filter((plugin) => !plugin || plugin.name !== PLUGIN_NAME), backup);
  }

  const layout = pluginsJsLayout(original);
  const headers = project.engine === "mz" ? questHeaders(project.root,plugins) : [];
  const state = upsertPlugin(plugins, {
    name: PLUGIN_NAME,
    description: "Runtime translation driven by a yakusha dictionary.",
    parameters: {
      dictionaryPath: "yakusha/dictionary.json",
      strictCodes: "true",
      debug: "false",
      ...(headers.length ? {questHeaders:JSON.stringify(headers)} : {}),
      ...(options.parameters || {}),
    },
  });

  // Translate in memory before any supported plugin caches its parameters.
  if (project.engine === "mv" || project.engine === "mz") {
    const before = popupIndex(plugins,project.engine);
    const ours = plugins.findIndex(p => p?.name === PLUGIN_NAME);
    // upsertPlugin keeps the user's plugin parameters on reinstall. Only the
    // generated header list must track changes to the original game script.
    if (project.engine === "mz") {
      const entry = plugins[ours];
      if (headers.length) entry.parameters = {...entry.parameters, questHeaders:JSON.stringify(headers)};
      else if (entry.parameters) delete entry.parameters.questHeaders;
    }
    if (before >= 0 && ours > before) plugins.splice(before, 0, plugins.splice(ours, 1)[0]);
  }

  // A dry run reports the same plan but leaves the game byte for byte intact:
  // no backup, no plugins.js rewrite, no plugin file. Keeping the read path
  // above shared is what makes the predicted state trustworthy.
  if (options.dryRun === true) {
    return {
      pluginPath,
      registered: true,
      backupPath: createdBackup ? backupPath : null,
      createdBackup,
      staleBackup,
      state,
      dryRun: true,
    };
  }

  if (createdBackup) copyFileAtomic(project.pluginsFile, backupPath);
  writeFileAtomic(project.pluginsFile, serialisePluginsJs(plugins, layout));

  fs.mkdirSync(project.pluginDir, { recursive: true });
  writeFileAtomic(pluginPath, renderPlugin(renderOptions));

  return { pluginPath, registered: true, backupPath: createdBackup ? backupPath : null, createdBackup, staleBackup, state };
}

/**
 * Remove the plugin and, when it is still safe, restore plugins.js byte for
 * byte.
 *
 * "Safe" means everything except our own entry still matches the backup. If
 * the file was changed after install (a game update, another mod, a hand
 * edit in the editor), restoring the backup would delete those changes, so
 * this removes only our entry and leaves the backup on disk for review.
 *
 * @param {import("./mzproject.js").Project} project
 * @param {{ dryRun?: boolean }} [options] when dryRun is true the removal is
 *   predicted but nothing on disk is deleted, written or restored
 * @returns {{ removed: boolean, restored: boolean, backupPath: string|null, drifted: boolean, keptBackup: string|null, dryRun?: true }}
 */
export function uninstallPlugin(project, options = {}) {
  const dryRun = options.dryRun === true;
  if (project.bundled) return uninstallHtml(project, path.join(project.pluginDir, PLUGIN_FILE),
    project.indexPath + BACKUP_SUFFIX, dryRun);
  const backupPath = project.pluginsFile + BACKUP_SUFFIX;
  const pluginPath = path.join(project.pluginDir, PLUGIN_FILE);
  assertInsideRoot(project, project.pluginsFile);
  assertInsideRoot(project, backupPath);
  assertInsideRoot(project, pluginPath);
  let removed = false;

  if (fs.existsSync(pluginPath)) {
    if (!dryRun) fs.rmSync(pluginPath);
    removed = true;
  }

  const current = fs.readFileSync(project.pluginsFile, "utf8");
  const layout = pluginsJsLayout(current);
  const plugins = parsePluginsJs(current).plugins;
  if (removePlugin(plugins, PLUGIN_NAME)) {
    removed = true;
    if (!dryRun) writeFileAtomic(project.pluginsFile, serialisePluginsJs(plugins, layout));
  }

  let restored = false;
  let drifted = false;
  let keptBackup = null;
  if (fs.existsSync(backupPath)) {
    const backup = parsePluginsJs(fs.readFileSync(backupPath, "utf8")).plugins;
    drifted = !samePlugins(plugins, backup);
    if (drifted) {
      keptBackup = backupPath;
    } else {
      restored = true;
      if (!dryRun) {
        copyFileAtomic(backupPath, project.pluginsFile);
        fs.rmSync(backupPath);
      }
    }
  }

  const result = { removed, restored, backupPath: restored ? backupPath : null, drifted, keptBackup };
  if (dryRun) result.dryRun = true;
  return result;
}

/**
 * Read our own entry out of js/plugins.js, if it is still there.
 *
 * @param {import("./mzproject.js").Project} project
 * @returns {Record<string, unknown>|null}
 */
export function installedEntry(project) {
  try {
    if (project.bundled) return htmlEntry(project);
    const plugins = readPluginsFile(project.pluginsFile);
    return plugins.find((plugin) => plugin && plugin.name === PLUGIN_NAME) || null;
  } catch {
    return null;
  }
}

/**
 * Describe the backup without touching it: exists, and whether it still
 * matches the file it was taken from (see uninstallPlugin for why that
 * decides whether an uninstall can restore byte for byte).
 *
 * @param {import("./mzproject.js").Project} project
 * @returns {{ path: string, exists: boolean, stale: boolean }}
 */
export function backupStatus(project) {
  if (project.bundled) return htmlBackup(project, project.indexPath + BACKUP_SUFFIX);
  const backupPath = project.pluginsFile + BACKUP_SUFFIX;
  if (!fs.existsSync(backupPath)) return { path: backupPath, exists: false, stale: false, readable: true };
  // A backup that already holds our entry is not a pre-install snapshot; it
  // can never be restored safely (that would add the entry back).
  try {
    const plugins = parsePluginsJs(fs.readFileSync(project.pluginsFile, "utf8")).plugins;
    const backup = parsePluginsJs(fs.readFileSync(backupPath, "utf8")).plugins;
    const stale = !samePlugins(
      plugins.filter((plugin) => !plugin || plugin.name !== PLUGIN_NAME),
      backup
    );
    return { path: backupPath, exists: true, stale, readable: true };
  } catch {
    // A hand-edited or half-written plugins.js is exactly when somebody runs
    // the diagnosis; it must report the damage, not crash on it.
    return { path: backupPath, exists: true, stale: true, readable: false };
  }
}
