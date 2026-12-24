/**
 * RPG Maker MV adapter.
 *
 * Thin wrapper around the shared engine plumbing: MV shares the plumbing with
 * MZ but has no usable CDP debug path in the tested 1.6.x runtime.
 *
 * @module engines/mv/adapter
 */

import { capabilities, notImplemented } from "../contract.js";
import {
  detectFor,
  extractIntoDictionary,
  installRuntime as installRuntimeCore,
  scanProject,
  uninstallRuntime as uninstallRuntimeCore,
} from "../rm/base.js";
import { rmProfile } from "../profile.js";
import { tokenize } from "../../core/textkey.js";
import { nameplate, plateAction, samePlate } from "../../core/mv-nameplate.js";
import { rmDiagnostics } from "../rm/diagnostics.js";
import { launchProject } from "../launch.js";

export const adapter = {
  id: "mv",
  name: "RPG Maker MV",

  capabilities: capabilities({
    extract: true,
    export: true,
    runtime: "plugin",
    launch: true,
    debuggable: false,
  }),

  // See docs/engines.md section 5.1: the tested MV releases are the 1.6.x line.
  versions: { kind: "range", min: "1.6.1", max: "1.6.2", tested: ["1.6.1", "1.6.2"] },

  detect(startDir) {
    return detectFor("mv", startDir);
  },

  scan(project) {
    return scanProject(project);
  },

  extract(project, options = {}) {
    return extractIntoDictionary(project, options);
  },

  installRuntime(project, options = {}) {
    return installRuntimeCore(project, options);
  },

  uninstallRuntime(project, options = {}) {
    return uninstallRuntimeCore(project, options);
  },

  launch(project, options = {}) {
    return launchProject(project, options);
  },

  attach() {
    throw notImplemented("attach");
  },

  diagnostics(project, options = {}) {
    return rmDiagnostics(project, options);
  },

  rules: { controlCodes: true, maxColumns: 0 },

  /**
   * Grammar, prompt wording and language-pair judgements the pipeline reads.
   * The frozen contract on `rules` is untouched; this field is additive.
   */
  profile: rmProfile,

  profileFor(project) {
    if (!project.bundled) return rmProfile;
    const split = text => tokenize(text, project.styles || []);
    const parts = (text, kind) => typeof text === "string"
      ? split(text).filter(t => t.t === kind).map(t => t.v) : [];
    const plainText = text => parts(text, "text").join("");
    const grammar = {
      tokenize: split, plainText,
      controlCodes: text => parts(text, "code"),
      visibleText: text => nameplate(text)?.name ?? plainText(text).replace(/<[^>]*>/g, ""),
      plateAction, samePlate,
    };
    return { ...rmProfile, grammar };
  },
};

export default adapter;
