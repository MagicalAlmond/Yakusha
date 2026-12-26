/**
 * Read-only project facts the GUI needs outside the command runner.
 *
 * The dictionary count drives the Translated/Pending stats and the launch
 * buttons; RGSS additionally needs the native injector state to tell the
 * original game apart from the translated one. This module is electron-free so
 * the logic can be tested with plain node.
 *
 * @module gui/project-state
 */

import path from "node:path";
import { bundledMvVersion } from "../src/core/mv-bundle.js";
import { installedEntry, isInstalled } from "../src/core/install.js";
import { translationStatus } from "../src/engines/renpy/runtime.js";
import { openKrkrProject } from "../src/engines/krkr/project.js";
import { patchStatus } from "../src/engines/krkr/patch.js";
import { nativeStatus } from "../src/engines/rgss/native.js";
import { readDictionary } from "./dictionary.js";
import { sharedState } from "../src/engines/rm/shared.js";
import { portableState,externalEngine } from "../src/engines/portable.js";
import { localSaveState } from "../src/engines/save-files.js";

/**
 * @param {string} root project root
 * @param {string} [engine] engine id reported by scan
 * @param {{external?: boolean}} [options] Default GUI passes `{external:false}`
 *   so old `save-paths.json` files never affect status or block install/launch.
 *   Omitting it keeps the frozen external-directory behavior for old callers.
 * @returns {{ ok: true, dictionary: { exists: boolean, translated: number, pending: number, total: number }, native: { installed: boolean, intact: boolean } } | { ok: false, error: { code: string, message: string } }}
 */
export function projectState(root, engine, options = {}) {
  const result = {
    ok: true,
    installed: false,
    needsRepair: false,
    dictionary: { exists: false, translated: 0, pending: 0, total: 0 },
    native: { installed: false, intact: false },
  };
  if (!root) return result;

  let pairs;
  try {
    const dictionary = readDictionary(root);
    if (engine!=="mv" && engine!=="mz") pairs=dictionary.entries.map(row=>[row.key,row.text]);
    const filtered = dictionary.entries.filter(row => row.pending && row.error === "E_CONTENT_FILTER").length;
    result.dictionary = {
      exists: true,
      translated: dictionary.translated,
      pending: dictionary.pendingCount,
      ...(filtered ? { filtered } : {}),
      total: dictionary.entries.length,
    };
  } catch (error) {
    if (!error || error.code !== "E_NO_DICTIONARY") {
      return {
        ok: false,
        error: {
          code: error && error.code ? error.code : "E_INTERNAL",
          message: String(error && error.message ? error.message : error),
        },
      };
    }
  }

  if (externalEngine(engine)) result.saves=localSaveState({root,engine}, options);
  try {
    const portable=portableState({root,engine},pairs);
    if (portable) {
      result.shared=portable;
      result.installed=true;
      result.needsRepair=portable.dictionaryStale;
    } else if (engine === "rgss") {
      const status = nativeStatus({ root });
      result.native = { installed: status.installed === true, intact: status.intact === true };
      result.installed = result.native.installed && result.native.intact;
      result.needsRepair = result.native.installed && !result.installed;
    } else if (engine === "mz" || engine === "mv") {
      if (process.platform === "win32") result.shared = sharedState(root, options);
      const project = { pluginDir: path.join(root, "js", "plugins"), pluginsFile: path.join(root, "js", "plugins.js") };
      if (engine === "mv" && bundledMvVersion(root)) {
        Object.assign(project, {root, bundled:true, indexPath:path.join(root, "index.html"), pluginsFile:null});
      }
      const status = isInstalled(project);
      const registration = installedEntry(project);
      result.installed = status.installed && registration?.status === true;
      result.needsRepair = Boolean(status.installed || registration) && !result.installed;
    } else if (engine === "renpy") {
      const status = translationStatus({ gameDir: path.join(root, "game") });
      result.installed = status.exists && status.entries > 0;
      result.needsRepair = status.exists && !result.installed;
    } else if (engine === "krkr") {
      const status = patchStatus(openKrkrProject(root));
      result.installed = status.exists && status.intact && !status.dictionaryStale;
      result.needsRepair = status.exists && !result.installed;
    }
  } catch {
    result.needsRepair = true;
  }
  return result;
}
