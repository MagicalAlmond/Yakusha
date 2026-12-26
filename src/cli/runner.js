/**
 * Shared command runner.
 *
 * The CLI and the GUI are two front ends over the same command
 * implementations: bin/yakusha.js parses argv and prints the envelope,
 * this module holds everything between — payload building, the engine
 * adapters, the dictionary — so the two front ends cannot drift.
 *
 * A command body here is the single source of both the payload (returned
 * to every caller) and the human summary (written through the sink).
 * The sink is optional: the CLI passes one that writes to stdout/stderr
 * when --json is absent; the GUI passes none and renders the payload.
 *
 * @module src/cli/runner
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import * as dict from "../core/dict.js";
import { stats as dictStats, translatedOnly } from "../core/dict.js";
import { pluginCandidateSummary, approvedPluginFields } from "../core/popups.js";
import { readPluginsFile } from "../core/pluginsfile.js";
import { isInstalled } from "../core/install.js";
import { readInstalledPluginFields } from "../engines/rm/diagnostics.js";
import { buildPatch } from "../engines/rm/patch-export.js";
import { assertPortableIdle, exportPortable, exportPortableDelta, externalEngine, installPortable, launchPortable, portableState, uninstallPortable } from "../engines/portable.js";
import { cleanupDesktopShortcuts } from "../engines/desktop-shortcuts.js";
import { writeFileAtomic } from "../core/atomic.js";
import { diagnose } from "../services/doctor.js";
import { detectProject } from "../engines/registry.js";
import { localFormat } from "../pipeline/local-service.js";
import { createProvider } from "../pipeline/provider.js";
import { translateDictionary } from "../pipeline/translate.js";
import { createTrace } from "../pipeline/metrics.js";
import { VERIFY_KINDS, verifyDictionary } from "../pipeline/verify.js";
import { buildReport, buildSarif, namesNeedingInput } from "../pipeline/report.js";
import { repairSpeakerNames } from "../pipeline/speaker.js";
import { SOURCE_LANGUAGES, sourceLanguage } from "../languages/index.js";
import { databaseGlossary, sourceTerms } from "../pipeline/lexicon.js";
import { mineTerms, toGlossary } from "../pipeline/terms.js";
import { inspectKrkrImages, loadImageOverrides } from "../engines/krkr/assets.js";
import { menuRole } from "../engines/krkr/buttons.js";
import { processMenuButton } from "../engines/krkr/menu-ocr.js";
import { ocrKrkrImage, ocrRemoteKrkrImage } from "../engines/krkr/ocr.js";
import {
  API_FORMATS,
  CONFIG_KEYS,
  DEFAULT_BASE_URL,
  DEFAULT_TRANSLATION_PROMPT,
  loadConfig,
  requireUsableConfig,
  resolveEffective,
  validateConfigValue,
  setConfigValue,
  unsetConfigValue,
} from "./config.js";
import { CliError, sanitizeMessage } from "./envelope.js";
import {
  assertNotDictionaryTarget,
  buildExport,
  exportLocationWarning,
  parseExportEntries,
  serialiseExport,
  writeExportFile,
} from "./export.js";
import {
  parseTable,
  parseJsonl,
  serialiseTable,
  serialiseJsonl,
  buildTableRows,
  buildJsonlRows,
} from "./table.js";

/** A sink that drops every line: the GUI calls commands silently. */
export const nullSink = Object.freeze({
  out: () => {},
  warn: () => {},
});

/** A sink that prints human summaries to stdout and warnings to stderr. */
export const consoleSink = Object.freeze({
  out: (line) => console.log(line),
  warn: (text) => process.stderr.write(text),
});

/**
 * Read a numeric flag, falling back when it is absent or not a number.
 *
 * @param {Record<string, unknown>} flags
 * @param {string} name
 * @param {number} fallback
 */
function numberFlag(flags, name, fallback) {
  const raw = flags[name];
  if (raw === undefined || raw === true) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Reject a translate numeric flag that is not a whole number of at least
 * one. Degenerate values silently change the run's request economics: a
 * negative --batch-size or --char-budget collapses batching to one entry
 * per request (a request blowup on a real provider), a negative --timeout
 * aborts every request instantly, and a non-finite value falls through
 * numberFlag into a default the user never asked for. Only commandTranslate
 * uses this; the message names the flag so the error points at the typo.
 *
 * @param {Record<string, unknown>} flags
 * @param {string} name flag name in kebab case as the user typed it
 * @param {string} unit what one unit of the flag counts
 */
function requirePositiveIntFlag(flags, name, unit) {
  if (flags[name] === undefined) return;
  const value = Number(flags[name]);
  if (!Number.isInteger(value) || value < 1) {
    throw new CliError("E_USAGE", "translate --" + name + " must be a whole number of " + unit + " (at least 1), not " + flags[name]);
  }
}

/**
 * Read --source-lang, the language the game text is written in.
 *
 * The value picks the language half of the engine profile: the prompt names
 * the source language and the audit treats untranslated source text as a
 * finding. "ja" is the historical default and resolves to the very same
 * profile object, so existing dictionaries stay byte-identical; an unknown
 * value is a typo, not a silent fallback.
 *
 * @param {Record<string, unknown>} flags
 * @returns {string|undefined}
 */
function sourceLangFlag(flags) {
  const raw = flags["source-lang"];
  if (raw === undefined) return undefined;
  try {
    return sourceLanguage(raw).ID;
  } catch {
    throw new CliError(
      "E_USAGE",
      "--source-lang must be one of: " + SOURCE_LANGUAGES.join(", ") + ", not " + String(raw)
    );
  }
}

/**
 * Write a user-facing text output without leaving a half-written file behind.
 *
 * @param {string} file target path
 * @param {string} text complete contents
 * @param {string} what short noun for the error message
 */
function writeOutputFile(file, text, what) {
  // A directory target would fail deep inside the atomic rename with a
  // system error; report the actual problem instead.
  let stats = null;
  try {
    stats = fs.statSync(file);
  } catch {
    // Absent or unreadable: the write itself reports the real failure.
  }
  if (stats && stats.isDirectory()) {
    throw new CliError("E_IO", "cannot write " + what + ": " + file + " (is a directory)");
  }
  try {
    writeFileAtomic(file, text);
  } catch (error) {
    const code = error && error.code ? error.code : "write failed";
    throw new CliError("E_IO", "cannot write " + what + ": " + file + " (" + code + ")");
  }
}

/**
 * Turn a (possibly repeated) --context value into the shape selectPending
 * expects: undefined when absent, a string for the single value case.
 *
 * @param {unknown} raw
 */
function normalizeContexts(raw) {
  if (raw === undefined || raw === true) return undefined;
  const list = (Array.isArray(raw) ? raw : [raw]).filter((v) => typeof v === "string" && v.length > 0);
  if (list.length === 0) return undefined;
  return list.length === 1 ? list[0] : list;
}

/**
 * Print config warnings on the sink's warning channel in either front end.
 *
 * @param {string[]} warnings
 * @param {{ warn(text: string): void }} sink
 */
function writeConfigWarnings(warnings, sink) {
  for (const warning of warnings || []) {
    sink.warn("warning: " + sanitizeMessage(warning) + "\n");
  }
}

/**
 * Resolve the project and its adapter for a command, or fail with the
 * documented code.
 *
 * The registry's detectProject is the only way a front end learns about a
 * game: expected failures come back as a result, so commands never parse an
 * exception from openProject (which stays throwing for library callers).
 *
 * @param {string|undefined} dir
 */
function requireProject(dir) {
  if (!dir) throw new CliError("E_USAGE", "no game directory given");
  // A typo must not be answered by a parent directory. Every adapter also
  // walks upward (naming a subfolder of a game is a normal way to point at
  // it), so an absent path would silently resolve to whatever project sits
  // above it — and a command that writes (extract, install) would then
  // create files outside the directory the user named. Report the mistake
  // before detection runs.
  const absolute = path.resolve(dir);
  let stats = null;
  try {
    stats = fs.statSync(absolute);
  } catch {
    stats = null;
  }
  if (!stats) throw new CliError("E_NOT_PROJECT", "no such directory: " + absolute);
  if (!stats.isDirectory()) throw new CliError("E_NOT_PROJECT", "not a directory: " + absolute);
  const result = detectProject(absolute);
  if (!result.ok) throw new CliError(result.code, result.message);
  return { project: result.project, adapter: result.adapter };
}

/**
 * Load the dictionary of a project, or fail with E_NO_DICTIONARY / E_DICTIONARY.
 *
 * @param {import("../core/mzproject.js").Project} project
 */
function requireDictionary(project) {
  const file = dict.dictionaryPath(project.root);
  if (!fs.existsSync(file)) throw new CliError("E_NO_DICTIONARY", "no dictionary yet: " + file);
  try {
    return { file, data: dict.loadDictionary(file) };
  } catch (error) {
    throw new CliError("E_DICTIONARY", error && error.message ? error.message : String(error));
  }
}

/**
 * Run a plugin install/uninstall step, mapping a damaged plugins.js to E_IO.
 *
 * @template T
 * @param {() => T} step
 * @returns {Promise<T>}
 */
async function pluginStep(step) {
  try {
    return await step();
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    if (String(message).startsWith("plugins.js:")) {
      throw new CliError("E_IO", "cannot update js/plugins.js: " + message);
    }
    throw error;
  }
}

/**
 * A non-default endpoint is the one config value whose effect is not obvious
 * from the value alone. Warn in both modes, on the warning channel, so the
 * payload channel stays clean.
 *
 * @param {string|null} baseUrl
 * @param {{ warn(text: string): void }} sink
 */
function warnNonDefaultBaseUrl(baseUrl, sink) {
  if (!baseUrl || baseUrl === DEFAULT_BASE_URL) return;
  sink.warn("warning: requests will be sent to " + sanitizeMessage(baseUrl) + "\n");
}

/**
 * Scan a game and report what is translatable.
 *
 * @param {string|undefined} dir
 * @param {{ out(line: string): void }} sink
 */
async function commandScan(dir, sink) {
  const { project, adapter } = requireProject(dir);
  const payload = await adapter.scan(project);
  payload.capabilities = adapter.capabilities;
  sink.out("game      : " + (project.gameTitle || "(untitled)"));
  sink.out("root      : " + project.root);
  sink.out("engine    : " + project.engine + (project.version ? " " + project.version : ""));
  sink.out((adapter.dataUnit === "scripts" ? "scripts   : " : "data files: ") + payload.dataFiles);
  sink.out("strings   : " + payload.uniqueStrings + " unique / " + payload.totalStrings + " total");
  sink.out("w/ codes  : " + payload.stringsWithControlCodes);
  const encodings = Object.entries(payload.encodings || {});
  if (encodings.length > 1 || (encodings.length === 1 && encodings[0][0] !== "json")) {
    sink.out("encodings : " + encodings.map(([k, v]) => k + " " + v).join(", "));
  }
  const rejected = payload.undecodable || [];
  if (rejected.length > 0) {
    // One line per rejection. A packed game whose archive indexes are
    // encrypted rejects every archive it opens, and joining those into a
    // single comma separated line made the only evidence unreadable.
    // Continuation lines indent to the value column of the label lines.
    rejected.forEach((item, index) => {
      sink.out((index === 0 ? "UNDECODED : " : " ".repeat(12)) + item);
    });
  }
  // Rejections with nothing readable in return means the scan never really read
  // the game: the failures are the finding, so this is not a clean run. A scan
  // that reads some strings keeps its historical outcome even with rejections,
  // and a game that simply has no strings is still ok (nothing was rejected).
  const unreadable = payload.uniqueStrings === 0 && rejected.length > 0;
  if (unreadable) {
    const unit = adapter.dataUnit === "scripts" ? "scripts" : "data files";
    sink.out("WARNING   : nothing readable - " + rejected.length + " " + unit + " rejected");
  }
  const top = Object.entries(payload.perFile)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  // padEnd(24) alone glues the count to names that are 24 characters or
  // longer; keep at least one space so the columns stay readable.
  for (const [file, count] of top) sink.out("  " + file.padEnd(24) + (file.length >= 24 ? " " : "") + count);
  return unreadable ? { payload, outcome: "findings" } : { payload };
}

/**
 * Inventory Kirikiri image resources without OCR or model calls.  The result
 * is intentionally a review list. A player can prepare a replacement PNG and
 * list it in yakusha/image-overrides.json before install.
 * @param {string|undefined} dir
 * @param {{out(line:string):void}} sink
 */
async function commandImages(dir, sink) {
  const { project } = requireProject(dir);
  if (project.engine !== "krkr") throw new CliError("E_USAGE", "images is supported for Kirikiri games only");
  const result = inspectKrkrImages(project);
  sink.out("images    : " + result.images.length + " assets");
  sink.out("referenced: " + result.referenced);
  sink.out("candidates: " + result.candidates + " (manual review)");
  sink.out("overrides : " + result.overrides.configured + " configured");
  if (result.overrides.problems.length > 0) {
    for (const problem of result.overrides.problems) sink.out("WARNING   : " + problem);
  }
  for (const row of result.images.filter((item) => item.candidate).slice(0, 50)) {
    const refs = row.references.length ? " [" + row.references.length + " refs]" : "";
    sink.out("  " + row.name + refs + (row.sourceText ? " source=" + row.sourceText : ""));
  }
  return { payload: result };
}

/** Run optional local OCR on one Kirikiri image without calling a provider. */
async function commandOcr(dir, flags, sink) {
  const { project } = requireProject(dir);
  if (project.engine !== "krkr") throw new CliError("E_USAGE", "ocr is supported for Kirikiri games only");
  if (typeof flags.image !== "string" || !flags.image.trim()) {
    throw new CliError("E_USAGE", "ocr requires --image <archive asset path>");
  }
  const loaded = loadConfig({ env: process.env });
  writeConfigWarnings(loaded.warnings, sink);
  const effective = resolveEffective(loaded, { flags, env: process.env });
  const ocrProvider = String(flags["ocr-provider"] || effective.ocrProvider?.value || "local").toLowerCase();
  if (!['local', 'remote'].includes(ocrProvider)) throw new CliError("E_USAGE", "--ocr-provider must be local or remote");
  const options = {
    ocrPath: flags["ocr-path"],
    tessdataDir: flags["tessdata-dir"],
    lang: flags.lang,
    psm: flags.psm,
    url: flags["ocr-url"] || effective.ocrUrl?.value || undefined,
    apiKey: flags["ocr-api-key"] || process.env.YAKUSHA_OCR_API_KEY || undefined,
  };
  const result = ocrProvider === "remote" ? await ocrRemoteKrkrImage(project, flags.image, options) : ocrKrkrImage(project, flags.image, options);
  if (typeof flags.out === "string" && flags.out.trim()) {
    const file = path.resolve(flags.out);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(result, null, 2) + "\n", "utf8");
    result.out = file;
  }
  sink.out("OCR      : " + result.source);
  sink.out("segments : " + result.segments.length);
  sink.out("confidence: " + (result.confidence === null ? "unknown" : result.confidence));
  sink.out("provider : " + ocrProvider);
  sink.out("review   : required before making an image replacement");
  return { payload: result };
}

/**
 * Build or refresh the dictionary of a game.
 *
 * With `flags.prune` the dictionary drops the keys this extraction no longer
 * produced: game updates rename or delete lines, and keys left behind would
 * otherwise keep the pending count inflated forever.
 *
 * @param {string|undefined} dir
 * @param {{ prune?: boolean }} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandExtract(dir, flags, sink) {
  const { project, adapter } = requireProject(dir);
  if (flags["renpy-source"] !== undefined && (project.engine!=="renpy" || flags["renpy-source"]!=="japanese")) {
    throw new CliError("E_USAGE", "--renpy-source japanese needs a Ren'Py project with a Japanese language pack");
  }
  const payload = await adapter.extract(project, { prune: flags.prune === true, japanese:flags["renpy-source"]==="japanese" });
  if (flags.countTerms === true) payload.termCount = sourceTerms(dict.loadDictionary(payload.file).entries).length;
  sink.out("dictionary: " + payload.file);
  sink.out("added     : " + payload.added);
  sink.out(
    "progress  : " + payload.translated + "/" + payload.total + " translated, " + payload.pending + " pending"
  );
  if (payload.stale > 0 && payload.pruned === 0) {
    sink.out(
      "stale     : " + payload.stale + " key(s) no longer in the game (pass --prune to drop them)"
    );
  }
  if (payload.pruned > 0) {
    sink.out("pruned    : " + payload.pruned + " key(s) dropped");
  }
  return { payload };
}

/**
 * Report translation progress of an existing dictionary.
 *
 * @param {string|undefined} dir
 * @param {{ out(line: string): void }} sink
 */
async function commandStatus(dir, sink) {
  const { project } = requireProject(dir);
  const { file, data } = requireDictionary(project);
  const s = dictStats(data);
  const withError = Object.values(data.entries).filter((e) => e.error).length;
  sink.out("progress  : " + s.translated + "/" + s.total + " translated, " + s.pending + " pending");
  if (withError > 0) sink.out("rejected  : " + withError + " (see the error field of those entries)");
  let pluginCandidates = null;
  if (project.engine === "mv" || project.engine === "mz") {
    let plugins = [];
    try { plugins = readPluginsFile(project.pluginsFile); } catch { /* Damaged plugins.js is diagnosed separately. */ }
    pluginCandidates = pluginCandidateSummary(plugins, data, project.engine);
    const installed = isInstalled(project);
    const installedFields = installed.installed ? readInstalledPluginFields(fs.readFileSync(installed.pluginPath,"utf8")) : null;
    const currentApproved = approvedPluginFields(plugins, data, project.engine);
    pluginCandidates.approvedInRuntime = installedFields ? installedFields.length : 0;
    // Mirror doctor's plugin-fields check: an installed runtime without an
    // approval list is just as stale as one with an outdated list when the
    // dictionary already has approved plugin parameters.
    pluginCandidates.needsReinstall = installed.installed && (
      (installedFields === null && currentApproved.length > 0) ||
      (installedFields !== null && (currentApproved.length > 0 || installedFields.length > 0) &&
        !sameApprovals(currentApproved, installedFields))
    );
    if (pluginCandidates.total > 0) {
      sink.out("plugin params: " + pluginCandidates.total + " candidates (" +
        pluginCandidates.translated + " translated, " + pluginCandidates.pending + " pending; " +
        pluginCandidates.approved + " approved)");
      if (pluginCandidates.needsReinstall) {
        sink.out("plugin params: installed runtime approval list is stale - run install again");
      }
    }
  }
  return {
    payload: {
      file, total: s.total, translated: s.translated, pending: s.pending, withError,
      ...(pluginCandidates ? { pluginCandidates } : {}),
    },
  };
}

function sameApprovals(left, right) {
  const a = left.map(row => row.plugin + "\0" + row.field).sort();
  const b = right.map(row => row.plugin + "\0" + row.field).sort();
  return a.length === b.length && a.every((row, i) => row === b[i]);
}

function projectGlossary(project, flags) {
  const local = path.join(project.root, "yakusha", "glossary.json");
  const file = typeof flags.glossary === "string" ? flags.glossary : flags.useProjectTerms && fs.existsSync(local) ? local : null;
  if (file) {
    if (!fs.existsSync(file)) throw new CliError("E_IO", "glossary file not found: " + file);
    let text;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch (error) {
      if (error && error.code === "EISDIR") {
        throw new CliError("E_IO", "cannot read glossary: " + file + " (is a directory)");
      }
      throw new CliError("E_IO", "cannot read glossary: " + file + " (" + (error && error.code ? error.code : error) + ")");
    }
    try {
      const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
      const map = parsed?.entries && typeof parsed.entries === "object" ? parsed.entries : parsed;
      if (!map || typeof map !== "object" || Array.isArray(map) || Object.values(map).some(value => typeof value !== "string")) {
        throw new Error("expected a glossary of source and target strings");
      }
      return Object.fromEntries(Object.entries(map).filter(([key,value]) => key && value.trim()));
    } catch (error) {
      throw new CliError("E_USAGE", "cannot read glossary: " + error.message);
    }
  }
  return {};
}

/**
 * Audit the dictionary for bad entries.
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandVerify(dir, flags, sink) {
  const { project, adapter } = requireProject(dir);
  const { file, data } = requireDictionary(project);
  const maxColumns = numberFlag(flags, "max-length", 0);
  const kinds = typeof flags.kind === "string" ? flags.kind.split(",").map((k) => k.trim()).filter(Boolean) : undefined;
  if (kinds && kinds.length > 0) {
    const unknown = kinds.filter((kind) => !VERIFY_KINDS.includes(kind));
    if (unknown.length > 0) {
      throw new CliError(
        "E_USAGE",
        "unknown verify kind: " + unknown.join(", ") + " (expected one of: " + VERIFY_KINDS.join(", ") + ")"
      );
    }
  }
  // The width check compares every line against --max-length, so asking for it
  // without a limit could only ever produce an empty report. Reject the
  // combination like a misspelt kind (0.19) instead of answering "problems: none".
  if (kinds && kinds.includes("width") && !(maxColumns > 0)) {
    throw new CliError(
      "E_USAGE",
      "verify --kind width needs --max-length <columns>: the width check has no limit to compare against"
    );
  }
  const manualTerms = projectGlossary(project, flags);
  const result = verifyDictionary(data, {
    glossary: flags.prioritizeTerms ? databaseGlossary(data.entries, manualTerms) : manualTerms,
    maxColumns,
    kinds,
    profile: adapter.profile,
    sourceLanguage: sourceLangFlag(flags),
  });
  const shown = numberFlag(flags, "limit", 20);
  // An error makes the command fail, so a release script can gate on it
  // ("verify && install"). The report still goes to the out channel: a caller
  // needs the findings of a failed run most of all.
  if (flags["write-report"] === "-") {
    throw new CliError("E_USAGE", "verify --write-report must be a file path, not -");
  }
  const reportFile = typeof flags["write-report"] === "string" ? path.resolve(flags["write-report"]) : null;
  const reportFormat = typeof flags["report-format"] === "string" ? flags["report-format"] : "markdown";
  if (reportFormat !== "markdown" && reportFormat !== "sarif") {
    throw new CliError("E_USAGE", "verify --report-format must be markdown or sarif, not " + reportFormat);
  }
  if (flags["report-format"] !== undefined && !reportFile) {
    throw new CliError("E_USAGE", "verify --report-format requires --write-report");
  }
  if (reportFile) assertNotDictionaryTarget(reportFile, file, "a verify report is not a dictionary");
  const failOn = typeof flags["fail-on"] === "string" ? flags["fail-on"] : "error";
  if (failOn !== "error" && failOn !== "warning") {
    throw new CliError("E_USAGE", "verify --fail-on must be error or warning, not " + failOn);
  }
  const requireComplete = flags["require-complete"] === true;
  const incomplete = requireComplete && result.pending > 0;
  if (reportFile) {
    const text =
      reportFormat === "sarif"
        ? buildSarif(result, { game: project.gameTitle, file, maxColumns, failOn, requireComplete })
        : buildReport(result, {
            game: project.gameTitle,
            file,
            root: project.root,
            maxColumns,
            failOn,
            requireComplete,
            dictionary: data,
          });
    writeOutputFile(reportFile, text, "report file");
  }
  sink.out("entries   : " + result.total + " (" + result.translated + " translated, " + result.pending + " pending)");
  if (result.rejected > 0) sink.out("rejected  : " + result.rejected + " (see the error field of those entries)");
  if (reportFile) sink.out("report    : " + reportFile + (reportFormat === "sarif" ? " (sarif)" : ""));
  if (result.problems.length === 0) {
    sink.out("problems  : none");
    // Keep the historical clean-run shape (just entries + problems) unless a
    // gate actually fails; --require-complete needs a result line to explain why.
    if (!incomplete) {
      return {
        outcome: "ok",
        payload: {
          file,
          maxColumns,
          ...(reportFile ? { report: reportFile, reportFormat } : {}),
          total: result.total,
          translated: result.translated,
          pending: result.pending,
          errors: result.errors,
          warnings: result.warnings,
          rejected: result.rejected,
          counts: result.counts,
          problems: result.problems,
        },
      };
    }
  } else {
    const kindsSeen = Object.keys(result.counts).sort();
    sink.out(
      "problems  : " +
        result.problems.length +
        " (" +
        kindsSeen.map((k) => k + " " + result.counts[k]).join(", ") +
        ")"
    );
    for (const problem of result.problems.slice(0, shown)) {
      sink.out("  [" + problem.severity + "] " + problem.kind + " " + JSON.stringify(problem.key).slice(0, 58));
      sink.out("        " + problem.detail);
    }
    if (result.problems.length > shown) {
      sink.out("  ... " + (result.problems.length - shown) + " more, raise --limit or pass --json");
    }
  }
  const reasons = [];
  if (result.errors > 0) reasons.push(result.errors + " error(s)");
  else if (failOn === "warning" && result.warnings > 0) reasons.push(result.warnings + " warning(s) (--fail-on warning)");
  if (incomplete) reasons.push(result.pending + " untranslated (--require-complete)");
  if (reasons.length > 0) sink.out("result    : FAILED, " + reasons.join(", "));
  else sink.out("result    : OK with " + result.warnings + " warning(s)");
  return {
    outcome: reasons.length > 0 ? "findings" : "ok",
    payload: {
      file,
      maxColumns,
      // docs/json-contract.md: report is the path to a written file, so it
      // only exists when --write-report asked for one.
      ...(reportFile ? { report: reportFile, reportFormat } : {}),
      total: result.total,
      translated: result.translated,
      pending: result.pending,
      errors: result.errors,
      warnings: result.warnings,
      rejected: result.rejected,
      counts: result.counts,
      problems: result.problems,
    },
  };
}

/**
 * Repair inline speaker names.
 *
 * verify can only report these: a name is wrong in relation to how the rest of
 * the same dictionary renders it, so the fix is "use the rendering this game
 * already uses", not a new translation. That is mechanical, and doing it by
 * hand on 400 entries is not realistic.
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandSpeaker(dir, flags, sink) {
  const { project, adapter } = requireProject(dir);
  const { file, data } = requireDictionary(project);
  const includeDrift = flags["include-drift"] === true;
  const dryRun = flags["dry-run"] === true;
  const shown = numberFlag(flags, "limit", 20);
  let names;
  if (typeof flags.names === "string") {
    const namesFile = path.resolve(flags.names);
    if (!fs.existsSync(namesFile)) throw new CliError("E_IO", "names file not found: " + namesFile);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(namesFile, "utf8"));
    } catch (error) {
      throw new CliError("E_USAGE", "names file is not valid JSON: " + namesFile + " (" + error.message + ")");
    }
    names = parsed && typeof parsed === "object" ? parsed.entries || parsed : null;
    if (!names || typeof names !== "object") {
      throw new CliError("E_USAGE", "names file must be a JSON map of source name -> Chinese name");
    }
  }
  const sourceLang = sourceLangFlag(flags);
  const before = verifyDictionary(data, { kinds: ["speaker"], profile: adapter.profile, sourceLanguage: sourceLang });
  const result = repairSpeakerNames(data, { includeDrift, names });
  const after = verifyDictionary(data, { kinds: ["speaker"], profile: adapter.profile, sourceLanguage: sourceLang });
  // The names repair cannot invent a reading, and a name every line leaves in
  // Japanese has nothing to copy. A template is the cheapest way to ask: the
  // user fills in only the names they care about and reruns with --names.
  const missing = namesNeedingInput(after, data);
  if (flags["write-names"] === "-") {
    throw new CliError("E_USAGE", "speaker --write-names must be a file path, not -");
  }
  const namesFile = typeof flags["write-names"] === "string" ? path.resolve(flags["write-names"]) : null;
  if (namesFile) assertNotDictionaryTarget(namesFile, file, "a names template is not a dictionary");
  if (namesFile) {
    const template = { entries: {} };
    for (const entry of missing) template.entries[entry.name] = "";
    writeOutputFile(namesFile, JSON.stringify(template, null, 2) + "\n", "names file");
  }
  const saved = result.entries > 0 && !dryRun;
  if (saved) dict.saveDictionary(file, data);
  if (namesFile) {
    sink.out(
      "names file: " +
        namesFile +
        (missing.length === 0
          ? " (nothing to fill in)"
          : " (" + missing.length + " name(s) to fill in, then pass --names)")
    );
  }
  if (result.names.length === 0) {
    if (after.errors === 0) {
      sink.out("names     : every speaker tag already matches the rest of this game");
      sink.out("result    : no change");
    } else {
      // Everything left is a name this game never translated, so there is no
      // rendering to copy. Say so, and say what would fix it.
      const remaining = verifyDictionary(data, { kinds: ["speaker"], profile: adapter.profile, sourceLanguage: sourceLang }).problems.filter(
        (p) => p.severity === "error"
      );
      sink.out("names     : nothing left that this dictionary can fix");
      sink.out("untranslated: " + remaining.length + " line(s) use a name this game never translated");
      for (const problem of remaining.slice(0, shown)) {
        sink.out("  " + JSON.stringify(problem.key).slice(0, 58));
      }
      sink.out("result    : no change, pass --names <file> to supply the missing renderings");
    }
  } else {
    sink.out("renamed   : " + result.names.length + " name(s) across " + result.entries + " entries");
    const sorted = result.names.slice().sort((a, b) => b.count - a.count);
    for (const name of sorted.slice(0, shown)) {
      sink.out("  " + JSON.stringify(name.source) + " -> " + JSON.stringify(name.to) + "  x" + name.count);
      if (name.from !== name.source) sink.out("      was " + JSON.stringify(name.from));
    }
    if (sorted.length > shown) sink.out("  ... " + (sorted.length - shown) + " more, raise --limit or pass --json");
    sink.out("speaker   : " + before.errors + " -> " + after.errors + " error(s), " + before.warnings + " -> " + after.warnings + " warning(s)");
    if (dryRun) sink.out("result    : dry run, dictionary not written");
    else sink.out("result    : saved " + file);
  }
  return {
    payload: {
      file,
      includeDrift,
      dryRun,
      supplied: names ? Object.keys(names).length : 0,
      saved,
      entries: result.entries,
      tags: result.tags,
      names: result.names,
      namesFile,
      namesNeeded: missing.length,
      errorsBefore: before.errors,
      errorsAfter: after.errors,
      warningsBefore: before.warnings,
      warningsAfter: after.warnings,
    },
  };
}

/**
 * Mine name renderings from the dictionary and report drift.
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandTerms(dir, flags, sink) {
  const { project } = requireProject(dir);
  const { file, data } = requireDictionary(project);
  const minHolders = numberFlag(flags, "min-holders", 5);
  const minSupport = numberFlag(flags, "min-support", 0.5);
  const maxLength = numberFlag(flags, "max-terms", 0);
  const result = mineTerms(data, { minHolders, minSupport });

  const statuses = typeof flags.status === "string" ? flags.status.split(",").map((s) => s.trim()).filter(Boolean) : null;
  const terms = statuses ? result.terms.filter((term) => statuses.includes(term.status)) : result.terms;
  if (flags.write === "-") {
    throw new CliError("E_USAGE", "terms --write must be a file path, not -");
  }
  const written = typeof flags.write === "string" ? path.resolve(flags.write) : null;
  if (written) assertNotDictionaryTarget(written, file, "a glossary is not a dictionary");
  const glossary = toGlossary(terms, { game: data.game, limit: maxLength, driftOnly: flags["drift-only"] === true });

  // --dry-run here means "show what would be written", because writing a
  // glossary into the dictionary is not what this command touches.
  const save = written !== null && flags["dry-run"] !== true;
  if (save) {
    writeOutputFile(written, JSON.stringify(glossary, null, 2) + "\n", "glossary file");
  }

  sink.out("names     : " + result.names + " mined from " + result.nameEntries + " name entries");
  sink.out(
    "skipped   : " +
      result.skipped.untranslated +
      " untranslated, " +
      result.skipped.short +
      " too short, " +
      result.skipped.prose +
      " prose-like"
  );
  if (terms.length === 0 && result.terms.length === 0) {
    sink.out("terms     : none (needs at least " + result.holdersMin + " translated lines mentioning a name)");
  } else if (terms.length === 0) {
    sink.out("terms     : none match --status (" + result.terms.length + " mined)");
  } else {
    // When --status filters the list, say how many survived out of the full mine.
    const minedNote = terms.length === result.terms.length ? " mined" : " of " + result.terms.length + " mined";
    sink.out(
      "terms     : " +
        terms.length +
        minedNote +
        " (" +
        result.drift.length +
        " drift, " +
        result.missing.length +
        " missing)"
    );
  }
  const shown = numberFlag(flags, "limit", 20);
  for (const term of terms.slice(0, shown)) {
    const support = Math.round(term.support * 100) + "%";
    if (term.status === "ok") {
      sink.out("  ok       " + term.name + " = " + term.suggested + " (" + support + " of " + term.holders + ")");
    } else {
      sink.out(
        "  " + term.status.padEnd(8) + " " + term.name + ": " + (term.db || "(none)") + " -> " + term.dominant
      );
      sink.out(
        "           " +
          Math.round(term.dbSupport * 100) +
          "% of " +
          term.holders +
          " mentions use the name entry, " +
          support +
          " use the dominant rendering"
      );
    }
  }
  if (terms.length > shown) sink.out("  ... " + (terms.length - shown) + " more, raise --limit or pass --json");
  if (save) sink.out("glossary  : " + Object.keys(glossary.entries).length + " entries written to " + written);
  else if (written) sink.out("glossary  : " + Object.keys(glossary.entries).length + " entries (--dry-run, not written)");
  else sink.out("glossary  : " + Object.keys(glossary.entries).length + " entries, pass --write <file> to save them");
  if (save && result.drift.length > 0) {
    // The file this command writes is meant to be fed back in with --overwrite,
    // because drift lives on entries that already have a translation.
    sink.out(
      "apply     : yakusha translate \"" + project.root + "\" --glossary \"" + written + "\" --glossary-only --overwrite"
    );
  }
  return {
    payload: {
      file,
      names: result.names,
      nameEntries: result.nameEntries,
      skipped: result.skipped,
      holdersMin: result.holdersMin,
      supportMin: result.supportMin,
      mined: result.terms.length,
      listed: terms.length,
      drift: result.drift.length,
      missing: result.missing.length,
      glossary: Object.keys(glossary.entries).length,
      written: save ? written : null,
      terms,
    },
  };
}

/**
 * Fill the dictionary through an LLM. The one long-running command.
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void, warn(text: string): void }} sink
 * @param {((progress: {done: number, total: number, translated: number, rejected: number}) => void)|null} onProgress
 *        caller progress hook (the GUI renders it); the CLI wires its stderr
 *        percentage display through this, exactly as before.
 * @param {{signal?: AbortSignal}} [opts] extra controls for front ends: the GUI
 *        cancels a long translate run through signal; the CLI passes nothing.
 */
async function commandTranslate(dir, flags, sink, onProgress, opts = {}) {
  // Run-shape numbers: a zero or negative --limit emptied or shrank the
  // run (0.61), and the request-shape flags below have the same trap.
  requirePositiveIntFlag(flags, "limit", "entries");
  requirePositiveIntFlag(flags, "batch-size", "entries per request");
  requirePositiveIntFlag(flags, "char-budget", "characters per request");
  requirePositiveIntFlag(flags, "concurrency", "parallel requests");
  requirePositiveIntFlag(flags, "timeout", "milliseconds");
  requirePositiveIntFlag(flags, "max-tokens", "tokens");
  if (flags["reasoning-effort"] !== undefined) {
    const checked = validateConfigValue("reasoningEffort", flags["reasoning-effort"]);
    if (!checked.ok) throw new CliError("E_USAGE", checked.message);
  }
  const { project, adapter } = requireProject(dir);
  const { file, data } = requireDictionary(project);

  const glossaryOnly = flags["glossary-only"] === true;
  const dryRun = flags["dry-run"] === true;
  let selectedKeys;
  if (Object.hasOwn(flags, "retryKeys") || flags.useFallback) {
    const keys = flags.retryKeys;
    if (!Array.isArray(keys) || !keys.length || glossaryOnly || dryRun ||
        keys.some(key => typeof key !== "string" || !Object.hasOwn(data.entries,key) || data.entries[key].text)) {
      throw new CliError("E_DICTIONARY", "Selection changed. Reload the dictionary and select untranslated entries.");
    }
    selectedKeys = new Set(keys);
  }
  const requestedProvider = typeof flags.provider === "string" ? flags.provider : null;
  // --dry-run is documented as the mock provider: it must never spend money,
  // even if the user also passed a real --provider.
  if (dryRun && requestedProvider && requestedProvider.toLowerCase() !== "mock") {
    sink.warn("warning: --dry-run always uses the mock provider; --provider " + requestedProvider + " ignored\n");
  }
  // --dry-run must not read the config file at all, so a broken file (or a
  // missing APPDATA) cannot stop an offline preview. Every other mode reads it:
  // a broken file is a warning here, because an offline run should still work.
  const loaded = dryRun ? null : loadConfig({ env: process.env });
  if (loaded) writeConfigWarnings(loaded.warnings, sink);
  const effective = loaded
    ? resolveEffective(loaded, { flags, env: process.env })
    : {
        provider: { value: null, source: "none" },
        model: { value: null, source: "none" },
        baseUrl: { value: null, source: "none" },
        apiFormat: { value: "chat-completions", source: "default" },
        maxTokens: { value:"4096", source:"default" },
        reasoningEffort: { value:"default", source:"default" },
        apiKey: { set: false, source: null },
        ocrProvider: { value: "local", source: "default" },
        ocrUrl: { value: null, source: "default" },
        ocrPath: { value: null, source: "default" },
        ocrLanguage: { value: "jpn", source: "default" },
        ocrPsm: { value: "6", source: "default" },
        tessdataDir: { value: null, source: "default" },
      };
  const saved = flags.useFallback ? JSON.parse(effective.fallbackService?.value || "null") : null;
  if (flags.useFallback) {
    if (!saved || flags.provider !== "compatible" || saved.baseUrl !== flags["base-url"] ||
        saved.model !== flags.model || saved.apiFormat !== flags["api-format"] ||
        (!localFormat(saved.apiFormat) && (typeof flags["api-key"] !== "string" || !flags["api-key"].trim()))) {
      throw new CliError("E_CONFIG", "Check the saved fallback service and its separate credential.");
    }
  }
  const translationMode = selectedKeys ? "simple" : String(flags["translation-mode"] || effective.translationMode?.value || "simple").trim().toLowerCase();
  const ocrScope = flags["ocr-scope"] || effective.ocrScope?.value || "all";
  if (!["all", "menu", "review"].includes(ocrScope)) throw new CliError("E_USAGE", "--ocr-scope must be all, menu or review");
  if (!["simple", "ocr"].includes(translationMode)) {
    throw new CliError("E_USAGE", "--translation-mode must be simple or ocr");
  }
  // 0.10 has no default provider: the flag, the config file or nothing.
  const menuOnly = translationMode === "ocr" && ocrScope === "menu" && project.engine === "krkr" &&
    !flags.overwrite && !dictStats(data).pending;
  const providerName = glossaryOnly ? null : dryRun ? "mock" : menuOnly ? "menu" : effective.provider.value;
  if (!glossaryOnly && !dryRun && !providerName) {
    throw new CliError(
      "E_CONFIG",
      "no provider configured: pass --provider openai or --provider compatible, or run: yakusha config set provider openai"
    );
  }
  const providerKey = providerName === null ? null : String(providerName).toLowerCase();
  // A third-party endpoint has no sensible default, and sending the key to
  // api.openai.com because baseUrl was omitted would be both wrong and surprising.
  if (!API_FORMATS.includes(effective.apiFormat.value)) {
    throw new CliError(
      "E_USAGE",
      "--api-format must be chat-completions or responses or sakura or strata, not " + effective.apiFormat.value
    );
  }
  if (providerKey === "compatible" && !effective.baseUrl.value) {
    throw new CliError(
      "E_CONFIG",
      "no base URL configured for provider compatible: pass --base-url, set YAKUSHA_BASE_URL, or run: yakusha config set baseUrl <url>"
    );
  }
  // A complete offline reuse needs neither a provider connection nor credentials.
  const memoryOnly = flags.passVersion && translationMode === "simple" && !dictStats(data).pending;
  let provider;
  try {
    provider = glossaryOnly || memoryOnly || menuOnly
      ? { name: glossaryOnly ? "glossary" : menuOnly ? "menu" : "memory", complete: () => Promise.reject(new Error("offline mode makes no requests")) }
      : createProvider(providerName, {
          baseUrl: effective.baseUrl.value || undefined,
          model: effective.model.value || undefined,
          apiFormat: effective.apiFormat.value,
          apiKey: typeof flags["api-key"] === "string" ? flags["api-key"] : undefined,
          temperature: numberFlag(flags, "temperature", undefined),
          timeoutMs: numberFlag(flags, "timeout", undefined),
          maxTokens: saved ? (saved.maxTokens ? Number(saved.maxTokens) : undefined)
            : numberFlag(flags, "max-tokens", effective.apiFormat.value === "sakura" ? 512 : Number(effective.maxTokens.value)),
          reasoningEffort: saved ? saved.reasoningEffort : flags["reasoning-effort"] ?? effective.reasoningEffort.value,
        });
  } catch (error) {
    // Missing configuration stays E_CONFIG so the user is told to configure the
    // tool; anything else from provider construction is the provider's fault.
    const code = error && typeof error.code === "string" && /^E_[A-Z][A-Z_]*$/.test(error.code) ? error.code : "E_PROVIDER";
    throw new CliError(code, error && error.message ? error.message : String(error));
  }

  const glossary = projectGlossary(project, flags);

  // Stock VX draws these labels in Ruby, outside the extractor. Only seed
  // missing keys for a guided Japanese first pass. User terms take priority.
  let menuTerms = 0;
  if (flags.passVersion && !selectedKeys && !dryRun && !glossaryOnly &&
      adapter.id === "rgss" && project.version === "2" && flags["source-lang"] === "ja") {
    for (const [key, text] of Object.entries({"ニューゲーム":"新游戏","コンティニュー":"继续游戏","シャットダウン":"退出游戏"})) {
      if (Object.hasOwn(data.entries,key)) continue;
      dict.addEntry(data,key,glossary[key] || text);
      menuTerms++;
    }
  }

  const contextFilter = normalizeContexts(flags.context);
  // An optional desktop pass may edit newly translated rows only. Do not
  // include exact glossary fills, historical translations or other languages.
  const correct = opts.afterTranslation && !dryRun && !glossaryOnly && !flags.glossary &&
    (!flags["target-lang"] || flags["target-lang"] === "Simplified Chinese");
  const pendingKeys = correct ? Object.keys(data.entries).filter(key => !data.entries[key].text) : [];
  const started = Date.now();
  let lastPercent = -1;
  const maxLength = numberFlag(flags, "max-length", 0);
  // A full run over a large game is tens of thousands of entries, so a crash or
  // a Ctrl-C must never throw away an hour of paid requests. The dictionary is
  // written back every --save-every translated entries (0 disables it).
  const saveEvery = numberFlag(flags, "save-every", 200);
  // progress.translated counts translations made *during this run*, so the
  // mark has to start at 0 — not at the entries the dictionary already had.
  let lastSaved = 0;
  const flush = () => dict.saveDictionary(file, data);
  const recoverTruncated = flags.recoverTruncated === true || flags["recover-truncated"] === true;
  const trace = !dryRun && !glossaryOnly ? createTrace(opts.onMetric, selectedKeys ? "retry" : "text", provider, flags.useFallback) : null;
  const result = await translateDictionary(data, {
    trace,
    selectedKeys,
    prioritizeTerms: flags.prioritizeTerms === true,
    recoverTruncated,
    skipFiltered: flags.skipFiltered === true,
    provider,
    profile: adapter.profile,
    signal: opts.signal,
    targetLang: typeof flags["target-lang"] === "string" ? flags["target-lang"] : undefined,
    translationPrompt: effective.translationPrompt?.value,
    sourceLanguage: sourceLangFlag(flags),
    glossary,
    batchSize: numberFlag(flags, "batch-size", undefined),
    charBudget: numberFlag(flags, "char-budget", undefined),
    concurrency: numberFlag(flags, "concurrency", undefined),
    limit: numberFlag(flags, "limit", undefined),
    onlyContext: contextFilter,
    glossaryOnly,
    overwriteExisting: flags["overwrite"] === true,
    strictCodes: flags["allow-code-drift"] ? false : undefined,
    // Message windows are a fixed size and MZ never wraps horizontally, so a
    // translation that is wider than the window is silently clipped. --max-length
    // breaks long lines ourselves; 0 (the default) leaves text untouched.
    maxColumns: maxLength,
    // Existing translations are re-fitted too, so adding the flag later repairs
    // a dictionary instead of only affecting new entries.
    rewrapExisting: !selectedKeys && maxLength > 0 && !flags["no-rewrap"] && !dryRun,
    onProgress: (progress) => {
      // Persist periodically so an interrupted run resumes instead of restarting.
      if (saveEvery > 0 && !dryRun) {
        const translatedNow = progress.translated;
        if (translatedNow - lastSaved >= saveEvery) {
          lastSaved = translatedNow;
          try {
            flush();
          } catch (error) {
            sink.warn("warning: cannot save progress: " + sanitizeMessage(error.message) + "\n");
          }
        }
      }
      if (onProgress) onProgress(progress);
    },
  });

  // Commit the text stage independently. An OCR failure cannot lose the
  // final batch or inflate the text-only latency with image scanning time.
  let corrections;
  if (!dryRun) {
    dict.saveDictionary(file, data);
    if (correct && result.translated && !result.cancelled && !result.stopReason) {
      const keys = pendingKeys.filter(key => data.entries[key].text);
      corrections = opts.afterTranslation({root:project.root, data, keys, glossary, profile:adapter.profile});
    }
    trace?.finish(result, data, corrections?.count);
  }
  let ocr = { mode: translationMode, scanned: 0, recognized: 0, failed: 0, records: [] };
  if (translationMode === "ocr" && !dryRun && !glossaryOnly && !result.stopReason && !result.cancelled) {
    if (project.engine !== "krkr") {
      sink.warn("warning: OCR mode is currently available for Kirikiri only; text translation was kept");
    } else {
      const manifest = inspectKrkrImages(project);
      const candidates = manifest.images.filter(image => image.candidate && (ocrScope !== "menu" || menuRole(image.name)));
      const manual = new Set(loadImageOverrides(project).entries.filter(entry => !entry.automatic).map(entry => entry.sourceKey));
      const current = [];
      Object.assign(ocr, {scope:ocrScope, generated:0, generatedStates:0, preserved:0, needsReview:0});
      const resultsFile = path.join(project.root, "yakusha", "ocr-results.json");
      let records = [];
      if (fs.existsSync(resultsFile)) {
        try { records = JSON.parse(fs.readFileSync(resultsFile, "utf8")); }
        catch { records = null; }
        if (!Array.isArray(records)) throw new CliError("E_OCR_REVIEW", "Cannot safely update ocr-results.json. Check the existing file.");
      }
      const bySource = new Map(records.filter((item) => item && item.source).map((item) => [String(item.source).toLowerCase(), item]));
      for (const image of candidates) {
        // Give the worker a chance to receive a cancel message between local OCR calls.
        await new Promise(resolve => setImmediate(resolve));
        if (opts.signal?.aborted) { result.cancelled = true; break; }
        const key = image.name.toLowerCase();
        if (bySource.get(key)?.review === "approved" || manual.has(key)) { ocr.preserved++; continue; }
        ocr.scanned += 1;
        try {
          const ocrProvider = String(flags["ocr-provider"] || effective.ocrProvider?.value || "local").toLowerCase();
          if (!['local', 'remote'].includes(ocrProvider)) throw new CliError("E_USAGE", "--ocr-provider must be local or remote");
          const ocrOptions = {
            signal: opts.signal,
            ocrPath: flags["ocr-path"] || effective.ocrPath?.value || undefined,
            tessdataDir: flags["tessdata-dir"] || effective.tessdataDir?.value || undefined,
            lang: flags["ocr-lang"] || effective.ocrLanguage?.value || "jpn",
            psm: flags["ocr-psm"] || effective.ocrPsm?.value || "6",
            url: flags["ocr-url"] || effective.ocrUrl?.value || undefined,
            apiKey: flags["ocr-api-key"] || process.env.YAKUSHA_OCR_API_KEY || undefined,
          };
          const remote = ocrProvider === "remote" ? await ocrRemoteKrkrImage(project, image.name, ocrOptions) : null;
          if (opts.signal?.aborted) { result.cancelled = true; break; }
          const automatic = ocrScope !== "review" && menuRole(image.name) &&
            (sourceLangFlag(flags) || "ja") === "ja" && ocrOptions.lang.split("+").includes("jpn") &&
            (!flags["target-lang"] || ["Simplified Chinese","zh","zh-CN"].includes(flags["target-lang"]));
          const button = automatic ? processMenuButton(project,image.name,ocrOptions,glossary,remote) : null;
          const record = button || remote || ocrKrkrImage(project, image.name, ocrOptions);
          record.mode = "ocr";
          if (record.review === "automatic") { ocr.generated++; ocr.generatedStates += record.button.frames; }
          else ocr.needsReview++;
          current.push(record);
          bySource.set(key,record);
          ocr.recognized += 1;
        } catch (error) {
          if (opts.signal?.aborted) { result.cancelled = true; break; }
          ocr.failed += 1;
          sink.warn("warning: OCR failed for " + image.name + ": " + sanitizeMessage(error.message));
        }
      }
      ocr.records = [...bySource.values()];
      // Never send historical, manually reviewed or locally resolved text.
      const imageSources = new Map();
      for (const record of current) {
        if (record.translated || ocrScope === "menu" || result.cancelled) continue;
        for (const segment of record.segments || []) {
          const source = String(segment.text || "").trim();
          if (source && !imageSources.has(source)) imageSources.set(source, []);
          if (source) imageSources.get(source).push({ record, segment });
        }
      }
      let finishTrace;
      if (imageSources.size > 0) {
        const imageDict = dict.emptyDictionary(project.title || null);
        for (const source of imageSources.keys()) imageDict.entries[source] = { text: "", contexts: [] };
        const imageTrace = createTrace(opts.onMetric, "ocr", provider);
        const imageResult = await translateDictionary(imageDict, {
          trace:imageTrace,
          provider,
          recoverTruncated,
          profile: adapter.profile,
          sourceLanguage: sourceLangFlag(flags),
          targetLang: typeof flags["target-lang"] === "string" ? flags["target-lang"] : undefined,
          translationPrompt: effective.translationPrompt?.value,
          glossary,
          batchSize: numberFlag(flags, "batch-size", undefined),
          charBudget: numberFlag(flags, "char-budget", undefined),
          concurrency: numberFlag(flags, "concurrency", undefined),
          maxColumns: maxLength,
          signal: opts.signal,
        });
        for (const [source, holders] of imageSources) {
          const translation = imageDict.entries[source]?.text || "";
          for (const holder of holders) holder.segment.translation = translation;
        }
        ocr.translated = imageResult.translated;
        finishTrace = () => imageTrace?.finish(imageResult, imageDict);
        ocr.translationRejected = imageResult.rejected.length;
        if (imageResult.stopReason) result.stopReason = imageResult.stopReason;
        if (imageResult.cancelled) result.cancelled = true;
        if (imageResult.budgetHits) {
          ocr.budgetHits = imageResult.budgetHits;
          ocr.reasoningBudget = imageResult.reasoningBudget;
        }
      }
      fs.mkdirSync(path.dirname(resultsFile), { recursive: true });
      for (const record of current) {
        record.translated = record.segments.length > 0 && record.segments.every(s => !!s.translation?.trim());
      }
      ocr.menuTranslated = current.filter(r => r.button && r.translated).length;
      ocr.translated = (ocr.translated || 0) + ocr.menuTranslated;
      writeFileAtomic(resultsFile, JSON.stringify(ocr.records, null, 2) + "\n");
      sink.out("OCR       : " + ocr.generated + " generated, " + ocr.needsReview + " for review, " + ocr.preserved + " preserved");
      ocr.file = resultsFile;
      finishTrace?.();
    }
  }

  const overwritten = result.overwritten || 0;
  // Glossary-only mode seeds entries the extractor never saw (script-drawn UI
  // labels), so the run can grow the dictionary as well as fill it.
  const seeded = result.added || 0;
  // The payload names the provider family (openai / mock), never the model and
  // never the key; the text output may still show the model.
  const providerLabel = String(provider.name).split(":")[0];

  // A --context filter that matches nothing must not read as a finished run:
  // say so instead of printing a bare "0/0 this run" (0.63).
  if (contextFilter && result.total === 0 && dictStats(data).pending > 0) {
    sink.warn("warning: no pending entries match --context " + (Array.isArray(contextFilter) ? contextFilter.join(", ") : contextFilter));
  }

  if (dryRun) {
    sink.out("dry run   : " + result.translated + " of " + result.total + " would be translated (not saved)");
    return {
      payload: {
        dryRun: true,
        provider: providerLabel,
        total: result.total,
        translated: result.translated,
        seeded,
        rejected: result.rejected.length,
        translationMode,
        ocr,
      },
    };
  }

  const s = dictStats(data);
  if (result.truncated) sink.warn("Output limit reached. " + result.truncated + " entries remain untranslated.");
  const filtered = result.rejected.filter(item => item.reason === "E_CONTENT_FILTER").length;
  const formatRejected = result.rejected.length - result.failed - filtered - result.truncated - result.reasoningBudget;
  if (result.budgetHits) sink.warn("Reasoning exhausted the output budget on " + result.budgetHits +
    " requests. Still pending: " + result.reasoningBudget + ". Increase --max-tokens or lower --reasoning-effort.");
  if (result.networkFailed) sink.warn("Connection or timeout failures: " + result.networkFailed + " entries.");
  // A previous content filter must remain sticky for home-screen resume.
  // Identify transport failures for this selection by index, never by raw text
  // or provider messages (the result envelope is written to the desktop log).
  let retryRequestIndices;
  if (selectedKeys && result.failed) {
    const failed = new Set(result.rejected.filter(row => row.requestFailed).map(row => row.key));
    retryRequestIndices = [...selectedKeys].flatMap((key, i) => failed.has(key) ? [i] : []);
  }
  if (filtered) sink.warn("Service filtered batches containing " + filtered + " entries. They remain untranslated.");
  if (result.stopReason) sink.warn("Insufficient provider balance (HTTP 402). Progress saved. Top up and resume translation.");
  sink.out("provider  : " + provider.name);
  sink.out("translated: " + result.translated + "/" + result.total + " this run");
  if (overwritten > 0) sink.out("overwritten: " + overwritten + " existing translations replaced by --glossary");
  if (seeded > 0) sink.out("seeded    : " + seeded + " new entries the extractor never saw, taken from --glossary");
  if (result.rewrapped > 0) sink.out("rewrapped : " + result.rewrapped + " existing entries fitted to " + maxLength + " columns");
  sink.out("progress  : " + s.translated + "/" + s.total + " translated, " + s.pending + " pending");
  if (result.rejected.length > 0) {
    sink.out("rejected  : " + result.rejected.length + " (kept untranslated, first 5 below)");
    for (const item of result.rejected.slice(0, 5)) {
      sink.out("  - " + JSON.stringify(item.key).slice(0, 60) + " : " + item.reason);
    }
  }
  sink.out("elapsed   : " + ((Date.now() - started) / 1000).toFixed(1) + "s");
  return {
    outcome: result.stopReason ? "findings" : "ok",
    payload: {
      ...(result.stopReason ? { stopReason:result.stopReason } : {}),
      file,
      provider: providerLabel,
      elapsedMs: Date.now() - started,
      total: result.total,
      translated: result.translated,
      ...(flags.passVersion ? {menuTerms, preparedTerms:Object.keys(databaseGlossary(data.entries,glossary)).length} : {}),
      seeded,
      overwritten,
      rejected: result.rejected.length,
      translationMode,
      ocr,
      failedBatches: result.failed,
      ...(result.budgetHits ? {budgetHits:result.budgetHits, reasoningBudget:result.reasoningBudget} : {}),
      ...(result.networkFailed ? {networkFailed:result.networkFailed} : {}),
      ...(retryRequestIndices ? {retryRequestIndices} : {}),
      ...(formatRejected > 0 ? {formatRejected} : {}),
      ...(result.recoveryRequests || result.truncated ? {
        recoveryRequests:result.recoveryRequests, recovered:result.recovered, truncated:result.truncated,
      } : {}),
      ...(corrections ? {corrections} : {}),
      ...(filtered ? { filtered } : {}),
      rewrapped: result.rewrapped,
      progress: s,
      // True when the run stopped early through the cancellation signal (the
      // GUI's stop button). The CLI never cancels, so this is false there.
      cancelled: result.cancelled === true,
    },
  };
}

/**
 * Copy the runtime plugin into the game (or the engine's translation file).
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void, warn(text: string): void }} sink
 */
async function commandInstall(dir, flags, sink) {
  const { project, adapter } = requireProject(dir);
  const nativeRequested = flags.native === true;
  if (nativeRequested && adapter.id !== "rgss") {
    throw new CliError("E_USAGE", "install --native applies to RGSS games only");
  }
  // Every engine has exactly one delivery layer, so `install` picks it from
  // the adapter: the RPG Maker plugin, the Ren'Py translation script, or the
  // RGSS native injector. `--native` remains as a compatibility alias for
  // scripts written for 0.18-0.70; it no longer changes what RGSS does.
  const native = adapter.id === "rgss";
  if (native && flags.embed) {
    throw new CliError("E_USAGE", "install --embed cannot be used with RGSS: the injector reads dictionary.txt at run time");
  }
  // --embed compiles the dictionary into the RPG Maker plugin file. The Ren'Py
  // translation script and the Kirikiri patch archive always contain their
  // translations inline, so the flag has no separate delivery to select there;
  // like --native outside RGSS (0.18) it is a usage error instead of a
  // silently ignored flag.
  let embed = null;
  if (flags.embed && adapter.capabilities && adapter.capabilities.runtime === "translation") {
    throw new CliError(
      "E_USAGE",
      "install --embed applies to RPG Maker games only: the Ren'Py translation script already contains the translations"
    );
  }
  if (flags.embed && adapter.capabilities && adapter.capabilities.runtime === "patch") {
    throw new CliError(
      "E_USAGE",
      "install --embed applies to RPG Maker games only: the Kirikiri patch archive already contains the translations"
    );
  }
  if (flags.embed && adapter.capabilities && adapter.capabilities.runtime === "plugin") {
    const file = dict.dictionaryPath(project.root);
    if (!fs.existsSync(file)) {
      throw new CliError("E_NO_DICTIONARY", "--embed needs a dictionary, run: yakusha extract \"" + project.root + "\"");
    }
    embed = translatedOnly(dict.loadDictionary(file), {scenes:true});
    if (Object.keys(embed).length === 0) throw new CliError("E_NO_DICTIONARY", "--embed found no translated entries");
  }
  if (flags.exe && !flags.dual) throw new CliError("E_USAGE","install --exe requires --dual");
  if (externalEngine(adapter.id)) assertPortableIdle(project);
  if (externalEngine(adapter.id) && (flags.dual || portableState(project))) {
    const {data}=requireDictionary(project);
    const review=verifyDictionary(data,{profile:adapter.profile,sourceLanguage:sourceLangFlag(flags)});
    if (review.errors) throw new CliError("E_IO","请先修复 "+review.errors+" 个译文校验错误。");
    const payload=installPortable(project,data,{exe:flags.exe,dryRun:flags["dry-run"]===true});
    sink.out("launcher  : "+payload.pluginPath);
    if (flags["dry-run"]) sink.out("dry run   : nothing written");
    return {payload};
  }
  const result = await pluginStep(() => adapter.installRuntime(project, { embed, native, dryRun: flags["dry-run"] === true,
    ...(flags.dual ? {dual:true, exe:flags.exe} : {}) }));
  if (result.staleBackup) {
    sink.warn(
      "warning: " + (project.bundled ? "index.html" : "plugins.js") +
      " changed after the backup was taken; uninstall will keep those edits and only remove the yakusha entry\n"
    );
  }
  if (result.native) {
    // RGSS: the delivery is a directory of native components next to the game.
    // There is no registry entry, no backup and no embedded payload: the hook
    // loads dictionary.txt at run time.
    sink.out("native    : " + result.native.dir);
    sink.out("components: " + result.native.files.length + " files");
    sink.out("dictionary: " + result.native.dictionaryEntries + " strings");
    if (result.native.dryRun) sink.out("dry run   : nothing written");
    sink.out("uninstall : yakusha uninstall \"" + project.root + "\"");
  } else if (adapter.capabilities && adapter.capabilities.runtime === "translation") {
    // Ren'Py: the delivered file is the translation script, there is no
    // registry entry and no backup to take.
    sink.out("translation: " + result.pluginPath);
    sink.out("strings    : " + (result.entries || 0) + " (" + (result.language || "unknown") + ")");
    sink.out("uninstall  : yakusha uninstall \"" + project.root + "\"");
  } else if (adapter.capabilities && adapter.capabilities.runtime === "patch") {
    // Kirikiri: one archive the engine loads after the game's own data.
    sink.out("patch      : " + result.patch.path);
    sink.out("strings    : " + (result.patch.entries || 0) + " in " + (result.patch.files || 0) + " files");
    sink.out("uninstall  : yakusha uninstall \"" + project.root + "\"");
  } else {
    sink.out("plugin    : " + result.pluginPath);
    sink.out("registered: " + (result.registered ? "yes" : "already present"));
    sink.out("backup    : " + (result.backupPath === null ? "(none)" : result.backupPath));
    if (embed) sink.out("embedded  : " + Object.keys(embed).length + " translations");
    else sink.out("dictionary: yakusha/dictionary.json (loaded at runtime)");
  }
  if (flags["dry-run"] === true && !result.native) sink.out("dry run   : nothing written");
  const payload = {
    pluginPath: result.pluginPath,
    registered: result.registered,
    backupPath: result.backupPath,
    createdBackup: result.createdBackup,
    staleBackup: result.staleBackup,
    state: result.state,
  };
  // The native layer is one optional object, not a different envelope: a
  // consumer that does not know RGSS keeps reading the six keys above.
  if (result.native) payload.native = result.native;
  if (result.patch) payload.patch = result.patch;
  if (result.shared) {
    payload.shared = result.shared;
    sink.out("launcher  : " + result.shared.launcher);
    if (result.shared.backup) sink.out("save backup: " + result.shared.backup.folder);
  }
  return { payload };
}

/**
 * Remove the runtime plugin (or the engine's translation file).
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandUninstall(dir, flags, sink) {
  const dryRun = flags["dry-run"] === true;
  const { project, adapter } = requireProject(dir);
  const cleanupShortcuts = () => {
    try { cleanupDesktopShortcuts(project); }
    catch { /* Files were already uninstalled; shortcut cleanup metadata must not undo that. */ }
  };
  if (externalEngine(adapter.id)) {
    const payload=uninstallPortable(project,dryRun);
    if (payload) {
      if (!dryRun && payload.removed) cleanupShortcuts();
      sink.out(dryRun ? "dry run   : nothing written" : "launchers archived: "+payload.backupPath);
      return {payload};
    }
  }
  const result = await pluginStep(() => adapter.uninstallRuntime(project, { dryRun }));
  if (!dryRun && result.removed) cleanupShortcuts();
  if (result.native) {
    sink.out(result.removed ? "native components removed" : "the native components are not installed");
  } else if (adapter.capabilities && adapter.capabilities.runtime === "translation") {
    sink.out(result.removed ? "translation removed" : "translation file was not installed");
  } else if (adapter.capabilities && adapter.capabilities.runtime === "patch") {
    sink.out(result.removed ? "patch removed" : "patch was not installed");
  } else {
    sink.out(result.removed ? "plugin removed" : "plugin was not installed");
    if (result.restored) {
      sink.out((project.bundled ? "index.html" : "plugins.js") + " restored from backup");
    } else if (result.keptBackup) {
      sink.out((project.bundled ? "index.html" : "plugins.js") + " changed after install: removed only the yakusha entry");
      sink.out("backup kept : " + result.keptBackup);
    }
  }
  if (dryRun) sink.out("dry run   : nothing written");
  const payload = {
    removed: result.removed,
    restored: result.restored,
    backupPath: result.backupPath,
    drifted: result.drifted,
    keptBackup: result.keptBackup,
  };
  if (result.native) payload.native = result.native;
  if (result.patch) payload.patch = result.patch;
  return { payload };
}

/**
 * Write a JSON snapshot (or a TSV/CSV table) of the translations.
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void, warn(text: string): void }} sink
 */
async function commandExport(dir, flags, sink) {
  const rawOut = typeof flags.out === "string" ? flags.out : null;
  if (!rawOut) throw new CliError("E_USAGE", "export needs --out <file>");
  if (rawOut === "-") throw new CliError("E_USAGE", "export --out must be a file path, not -");
  const formatName = typeof flags.format === "string" ? flags.format.toLowerCase() : "json";
  if (flags.base && formatName !== "delta") throw new CliError("E_USAGE","--base requires --format delta");
  if (formatName === "patch" || formatName === "delta") {
    if (flags.flat || !/\.zip$/i.test(rawOut)) throw new CliError("E_USAGE","Patch export requires --out <file.zip> without --flat");
    if (formatName === "delta" && (!flags.base || path.relative(path.resolve(flags.base),path.resolve(rawOut)) === "")) {
      throw new CliError("E_USAGE","请选择上一版完整补丁和不同的输出文件，不能覆盖基准包。");
    }
    const {project,adapter} = requireProject(dir);
    const external=externalEngine(adapter.id);
    if (!external && !["mv","mz"].includes(adapter.id)) throw new CliError("E_USAGE","Delta export requires a supported Windows patch engine");
    const {file,data} = requireDictionary(project);
    const out = path.resolve(rawOut);
    assertNotDictionaryTarget(out,file);
    const review = verifyDictionary(data,{profile:adapter.profile,sourceLanguage:sourceLangFlag(flags)});
    if (review.errors) throw new CliError("E_IO","请先修复 "+review.errors+" 个译文校验错误，再导出补丁。");
    const {bytes,manifest} = await pluginStep(()=>external ?
      (formatName==="delta" ? exportPortableDelta(project,data,flags.exe,flags.base) : exportPortable(project,data,flags.exe)) :
      buildPatch(project,data,flags.exe,flags.base));
    writeExportFile(out,bytes,{force:flags.force === true});
    sink.out("exported "+manifest.entries+" translations to "+out+" ("+bytes.length+" B)");
    return {payload:{out,format:formatName,entries:manifest.entries,bytes:bytes.length,exe:manifest.exe,pending:review.pending}};
  }
  if (flags.exe || flags["source-lang"]) throw new CliError("E_USAGE","--exe and --source-lang only apply to patch export");
  if (formatName !== "json" && formatName !== "tsv" && formatName !== "csv" && formatName !== "jsonl") {
    throw new CliError("E_USAGE", "export supports --format json, tsv, csv, jsonl, patch or delta, not " + formatName);
  }
  if (formatName !== "json" && flags.flat === true) {
    throw new CliError("E_USAGE", "--flat applies to --format json only");
  }
  const out = path.resolve(rawOut);
  const { project } = requireProject(dir);
  const { file, data } = requireDictionary(project);
  assertNotDictionaryTarget(out, file);
  const flat = flags.flat === true;
  let text;
  let entries;
  if (formatName === "json") {
    const document = buildExport(data, { flat });
    text = serialiseExport(document);
    entries = Object.keys(document.entries).length;
  } else if (formatName === "jsonl") {
    const rows = buildJsonlRows(data);
    text = serialiseJsonl(rows);
    entries = rows.length;
  } else {
    const rows = buildTableRows(data);
    text = serialiseTable(rows, formatName);
    entries = rows.length;
  }
  const { bytes } = writeExportFile(out, text, { force: flags.force === true });
  const warning = exportLocationWarning(project.root, out);
  if (warning) sink.warn("warning: " + sanitizeMessage(warning) + "\n");
  sink.out(
    "exported " + entries + " " + (entries === 1 ? "entry" : "entries") + " to " + out + " (" + bytes + " B)"
  );
  return { payload: { out, format: formatName, flat, entries, bytes } };
}

/**
 * Fill the dictionary from a previously exported file.
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandImport(dir, flags, sink) {
  const rawFrom = typeof flags.from === "string" ? flags.from : null;
  if (!rawFrom) throw new CliError("E_USAGE", "import needs --from <file>");
  if (rawFrom === "-") throw new CliError("E_USAGE", "import --from must be a file path, not -");
  const from = path.resolve(rawFrom);
  let formatName = typeof flags.format === "string" ? flags.format.toLowerCase() : null;
  const strategy = typeof flags.strategy === "string"
    ? flags.strategy.toLowerCase()
    : "only-empty";
  if (strategy !== "only-empty" && strategy !== "overwrite") {
    throw new CliError("E_USAGE", "--strategy must be only-empty or overwrite, not " + strategy);
  }
  const dryRun = flags["dry-run"] === true;
  if (!formatName) {
    const ext = path.extname(from).toLowerCase();
    if (ext === ".tsv" || ext === ".csv" || ext === ".json" || ext === ".jsonl") {
      formatName = ext.slice(1);
    }
  }
  if (formatName !== "tsv" && formatName !== "csv" && formatName !== "json" && formatName !== "jsonl") {
    throw new CliError("E_USAGE", "import --format must be tsv, csv, json or jsonl (or a .tsv/.csv/.json/.jsonl file), not " + (formatName === null ? "(missing)" : formatName));
  }
  const { project } = requireProject(dir);
  const file = dict.dictionaryPath(project.root);
  let text;
  try {
    text = fs.readFileSync(from, "utf8");
  } catch (error) {
    throw new CliError(
      "E_IO",
      "cannot read " + from + ": " + (error && error.code === "ENOENT" ? "the file does not exist" : error && error.code === "EISDIR" ? "is a directory" : String(error && error.code ? error.code : error))
    );
  }
  let rows;
  if (formatName === "jsonl") rows = parseJsonl(text);
  else if (formatName === "json") rows = parseExportEntries(text);
  else rows = parseTable(text, formatName);
  let dictionary;
  if (!fs.existsSync(file)) {
    if (flags.create !== true) {
      throw new CliError("E_NO_DICTIONARY", "no dictionary yet: " + file +
        " (pass --create to start one from this import)");
    }
    if (dryRun) {
      dictionary = dict.emptyDictionary(project.gameTitle);
      sink.warn("dry run: would create an empty dictionary: " + file);
    } else {
      dict.saveDictionary(file, dict.emptyDictionary(project.gameTitle));
      sink.warn("created an empty dictionary: " + file);
      dictionary = dict.loadDictionary(file);
    }
  } else {
    dictionary = dict.loadDictionary(file);
  }
  let applied = 0;
  let skipped = 0;
  // Rows repeating the same source and target are redundant, not a second
  // translation: the first occurrence applies, later ones only count (0.59).
  // Conflicting duplicates never reach this loop - the parsers reject the
  // whole file before anything is merged or written.
  const firstSeen = new Map();
  let duplicates = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (typeof row.target !== "string" || row.target.length === 0) continue;
    if (firstSeen.has(row.source)) duplicates += 1;
    else firstSeen.set(row.source, index);
  }
  const entries = {};
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (typeof row.target !== "string" || row.target.length === 0) {
      skipped += 1;
      continue;
    }
    if (firstSeen.get(row.source) !== index) continue;
    const existing = dictionary.entries[row.source];
    const current = existing && typeof existing.text === "string" ? existing.text : "";
    if (current.length > 0 && strategy === "only-empty") {
      skipped += 1;
      continue;
    }
    if (current === row.target) {
      skipped += 1;
      continue;
    }
    // Spread the existing entry so its provenance survives an import that only
    // replaces the text. A freshly applied translation clears a stale rejection.
    const base = existing && typeof existing === "object" ? { ...existing } : { contexts: [] };
    delete base.error;
    const contexts = Array.isArray(base.contexts) && base.contexts.length > 0
      ? base.contexts
      : Array.isArray(row.contexts) && row.contexts.length > 0
        ? row.contexts
        : [];
    const entry = { ...base, text: row.target, contexts };
    if (base.origin) entry.origin = "import";
    if (typeof entry.engine !== "string" && typeof row.engine === "string") entry.engine = row.engine;
    if (!Array.isArray(entry.locator) && Array.isArray(row.locator) && row.locator.length > 0) {
      entry.locator = row.locator.slice();
    }
    Object.defineProperty(entries, row.source, {
      value: entry,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    applied += 1;
  }
  if (!dryRun && applied > 0) {
    for (const [source, entry] of Object.entries(entries)) {
      Object.defineProperty(dictionary.entries, source, {
        value: entry,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    // reload through loadDictionary's shape so the write keeps every field
    // the loader would produce, then let saveDictionary stamp updatedAt.
    dict.saveDictionary(file, dictionary);
  }
  sink.out("from      : " + from);
  sink.out("format    : " + formatName + " (strategy " + strategy + (dryRun ? ", dry run" : "") + ")");
  sink.out("read      : " + rows.length + (rows.length === 1 ? " row" : " rows"));
  sink.out("applied   : " + applied);
  sink.out("skipped   : " + skipped);
  if (duplicates > 0) sink.out("duplicates: " + duplicates);
  if (!dryRun && applied > 0) sink.out("dictionary: " + file);
  if (dryRun) sink.out("dry run: nothing written");
  return { payload: { file: from, format: formatName, strategy, dryRun, read: rows.length, applied, skipped, entries, ...(duplicates > 0 ? { duplicates } : {}) } };
}

/**
 * Start the game executable (Windows only).
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandLaunch(dir, flags, sink) {
  const { project, adapter } = requireProject(dir);
  const locale = flags.locale === undefined ? "native" : String(flags.locale);
  if (externalEngine(adapter.id)) assertPortableIdle(project);
  const portable=portableState(project);
  const launch=portable ? options=>launchPortable(project,portable,options) : options=>adapter.launch(project,options);
  const result = await launch({
    exe: flags.exe,
    original: flags.original === true,
    locale,
    localePath: flags["locale-path"],
  });
  sink.out("launched  : " + result.exe);
  sink.out("pid       : " + result.pid);
  return { payload: { root: result.root, exe: result.exe, pid: result.pid, locale } };
}

/**
 * Check the install, the backup and the dictionary against this build.
 *
 * @param {string|undefined} dir
 * @param {Record<string, unknown>} flags
 * @param {{ out(line: string): void }} sink
 */
async function commandDoctor(dir, flags, sink) {
  const { project, adapter } = requireProject(dir);
  const file = dict.dictionaryPath(project.root);
  let data = null;
  if (fs.existsSync(file)) {
    try {
      data = dict.loadDictionary(file);
    } catch {
      data = null;
    }
  }
  // The adapter owns the engine-specific bits doctor needs: its extractor, its
  // file count and the state of whatever it delivers. The service asks for
  // those facts after it has read the dictionary and checked plugins.js.
  const result = diagnose(project, {
    dictionary: data,
    dictionaryFile: file,
    maxColumns: numberFlag(flags, "max-length", 0),
    engineLabel: adapter.name,
    profile: adapter.profile,
    sourceLanguage: sourceLangFlag(flags),
    versions: adapter.versions || null,
    diagnostics: adapter.diagnostics && ((game,options)=>{
      const own=adapter.diagnostics(game,options);
      if (!externalEngine(game.engine)) return own;
      const state=portableState(game,data && Object.entries(translatedOnly(data)));
      if (!state) return own;
      const mode=adapter.capabilities.runtime;
      return {...own,delivery:{mode,exists:true,intact:true,path:state.launcher,entries:state.entries,dictionaryStale:state.dictionaryStale}};
    }),
  });
  const game = result.game;
  sink.out(
    "game      : " +
      (game.title || "(untitled)") +
      " (" +
      adapter.name +
      (game.engineVersion ? " " + game.engineVersion : "") +
      ", " +
      game.dataFiles +
      " " +
      (adapter.dataUnit === "scripts" ? (game.dataFiles === 1 ? "script" : "scripts") : "data files") +
      ")"
  );
  for (const check of result.checks) {
    sink.out(("  " + check.id).padEnd(14) + check.level.padEnd(6) + check.message);
    for (const sample of check.samples || []) sink.out("              - " + JSON.stringify(sample).slice(0, 70));
  }
  if (result.verdict === "broken") sink.out("verdict   : broken - " + result.failure);
  else if (result.verdict === "not-installed") sink.out("verdict   : not installed yet - run: yakusha install <game>");
  else if (result.verdict === "usable") {
    const warnings = result.checks.filter((check) => check.level === "warn").length;
    sink.out("verdict   : usable with " + warnings + " warning(s)");
  } else sink.out("verdict   : ready");
  return {
    outcome: result.verdict === "broken" ? "findings" : "ok",
    payload: {
      verdict: result.verdict,
      checks: result.checks,
      failure: result.failure,
      game: result.game,
      dictionary: result.dictionary,
      sync: result.sync,
      install: result.install,
      runtime: result.runtime,
      verify: result.verify,
    },
  };
}

const CONFIG_ACTION_NAMES = new Set(["list", "get", "set", "unset"]);
const CONFIG_KEY_NAMES = new Set(CONFIG_KEYS);

/**
 * Reject a key the config command does not manage. apiKey is a special case
 * because the contract says it is never stored, and a generic "unknown key"
 * would hide that decision.
 *
 * @param {string} key
 */
function requireConfigKey(key) {
  if (String(key).toLowerCase() === "apikey") {
    throw new CliError(
      "E_USAGE",
      "the API key is not stored in the config file; use --api-key or YAKUSHA_API_KEY"
    );
  }
  if (!CONFIG_KEY_NAMES.has(key)) {
    throw new CliError("E_USAGE", "unknown config key: " + key + " (expected a documented translation or OCR setting)");
  }
}

/** @param {{value: string|null, source: string}} entry */
function configEntryText(entry) {
  if (entry.value === null) return "(not set)";
  return entry.value + " (" + entry.source + ")";
}

/**
 * config list|get|set|unset. Unlike every other command this one takes no game
 * directory: the file belongs to the user, not to a project.
 *
 * @param {string[]} args positionals after "config"
 * @param {{ out(line: string): void, warn(text: string): void }} sink
 */
async function commandConfig(args, sink) {
  const action = args[0];
  if (!action) throw new CliError("E_USAGE", "config needs a subcommand: list, get, set or unset");
  if (!CONFIG_ACTION_NAMES.has(action)) throw new CliError("E_USAGE", "unknown config action: " + action);

  if (action === "list") {
    if (args.length > 1) throw new CliError("E_USAGE", "unexpected argument: " + args[1]);
    const loaded = loadConfig({ env: process.env });
    writeConfigWarnings(loaded.warnings, sink);
    requireUsableConfig(loaded);
    const resolved = resolveEffective(loaded, { env: process.env });
    sink.out("file    : " + loaded.file);
    sink.out("exists  : " + loaded.exists);
    sink.out("provider: " + configEntryText(resolved.provider));
    sink.out("model   : " + configEntryText(resolved.model));
    sink.out("baseUrl : " + configEntryText(resolved.baseUrl));
    sink.out("apiFormat: " + configEntryText(resolved.apiFormat));
    sink.out("maxTokens: " + configEntryText(resolved.maxTokens));
    sink.out("reasoningEffort: " + configEntryText(resolved.reasoningEffort));
    sink.out("translationMode: " + configEntryText(resolved.translationMode));
    sink.out("translationPrompt: " + resolved.translationPrompt.source);
    sink.out("fallbackService: " + configEntryText(resolved.fallbackService));
    sink.out("ocrProvider: " + configEntryText(resolved.ocrProvider));
    sink.out("ocrScope   : " + configEntryText(resolved.ocrScope));
    sink.out("ocrUrl: " + configEntryText(resolved.ocrUrl));
    sink.out("ocrPath: " + configEntryText(resolved.ocrPath));
    sink.out("ocrLanguage: " + configEntryText(resolved.ocrLanguage));
    sink.out("ocrPsm: " + configEntryText(resolved.ocrPsm));
    sink.out("tessdataDir: " + configEntryText(resolved.tessdataDir));
    sink.out("apiKey  : " + (resolved.apiKey.set ? "set (" + resolved.apiKey.source + ")" : "(not set)"));
    warnNonDefaultBaseUrl(resolved.baseUrl.value, sink);
    return {
      payload: {
        action: "list",
        file: loaded.file,
        exists: loaded.exists,
        values: {
          provider: resolved.provider,
          model: resolved.model,
          baseUrl: resolved.baseUrl,
          apiFormat: resolved.apiFormat,
          maxTokens: resolved.maxTokens,
          reasoningEffort: resolved.reasoningEffort,
          translationMode: resolved.translationMode,
          translationPrompt: { ...resolved.translationPrompt, defaultValue:DEFAULT_TRANSLATION_PROMPT },
          fallbackService: resolved.fallbackService,
          ocrProvider: resolved.ocrProvider,
          ocrScope: resolved.ocrScope,
          ocrUrl: resolved.ocrUrl,
          ocrPath: resolved.ocrPath,
          ocrLanguage: resolved.ocrLanguage,
          ocrPsm: resolved.ocrPsm,
          tessdataDir: resolved.tessdataDir,
        },
        apiKey: resolved.apiKey,
      },
    };
  }

  if (action === "get") {
    if (args.length < 2) throw new CliError("E_USAGE", "config get needs a key");
    if (args.length > 2) throw new CliError("E_USAGE", "unexpected argument: " + args[2]);
    const key = args[1];
    requireConfigKey(key);
    const loaded = loadConfig({ env: process.env });
    writeConfigWarnings(loaded.warnings, sink);
    requireUsableConfig(loaded);
    const resolved = resolveEffective(loaded, { env: process.env });
    const entry = resolved[key];
    sink.out(key.padEnd(9) + ": " + configEntryText(entry));
    return { payload: { action: "get", key, value: entry.value, source: entry.source } };
  }

  if (action === "set") {
    if (args.length < 3) throw new CliError("E_USAGE", "config set needs a key and a value");
    if (args.length > 3) throw new CliError("E_USAGE", "unexpected argument: " + args[3]);
    const key = args[1];
    requireConfigKey(key);
    const result = setConfigValue(key, args[2], { env: process.env });
    writeConfigWarnings(result.warnings, sink);
    if (result.changed) sink.out(key + " = " + result.value);
    else sink.out(key + " is already " + result.value + " (no change)");
    sink.out("file    : " + result.file);
    return { payload: { action: "set", key, value: result.value, file: result.file, changed: result.changed } };
  }

  if (args.length < 2) throw new CliError("E_USAGE", "config unset needs a key");
  if (args.length > 2) throw new CliError("E_USAGE", "unexpected argument: " + args[2]);
  const key = args[1];
  requireConfigKey(key);
  const result = unsetConfigValue(key, { env: process.env });
  writeConfigWarnings(result.warnings, sink);
  sink.out(result.changed ? key + " unset" : key + " was not set (no change)");
  sink.out("file    : " + result.file);
  return { payload: { action: "unset", key, file: result.file, changed: result.changed } };
}

/** The command table: name → handler. The CLI and the GUI dispatch through it. */
const commands = {
  scan: (dir, flags, sink) => commandScan(dir, sink),
  images: (dir, flags, sink) => commandImages(dir, sink),
  ocr: (dir, flags, sink) => commandOcr(dir, flags, sink),
  extract: (dir, flags, sink) => commandExtract(dir, flags, sink),
  status: (dir, flags, sink) => commandStatus(dir, sink),
  verify: (dir, flags, sink) => commandVerify(dir, flags, sink),
  speaker: (dir, flags, sink) => commandSpeaker(dir, flags, sink),
  terms: (dir, flags, sink) => commandTerms(dir, flags, sink),
  translate: (dir, flags, sink, onProgress, opts) => commandTranslate(dir, flags, sink, onProgress, opts),
  install: (dir, flags, sink) => commandInstall(dir, flags, sink),
  uninstall: (dir, flags, sink) => commandUninstall(dir, flags, sink),
  export: (dir, flags, sink) => commandExport(dir, flags, sink),
  import: (dir, flags, sink) => commandImport(dir, flags, sink),
  launch: (dir, flags, sink) => commandLaunch(dir, flags, sink),
  doctor: (dir, flags, sink) => commandDoctor(dir, flags, sink),
  config: (args, flags, sink) => commandConfig(args, sink),
};

/**
 * Run one command end to end: detect the project, do the work, build the
 * payload. This is the seam both front ends sit on:
 *
 * - the CLI parses argv, asserts options, calls this, prints the envelope and
 *   maps the failure to the documented exit code;
 * - the GUI calls this from the main process and renders the payload.
 *
 * @param {string} command one of the names in {@link commands}
 * @param {string[]} args positionals after the command name. Every command but
 *        config takes exactly one (the game directory); config takes the
 *        subcommand and its arguments.
 * @param {{flags?: Record<string, unknown>, sink?: {out(line: string): void, warn(text: string): void}, onProgress?: ((progress: {done: number, total: number, translated: number, rejected: number}) => void)|null, signal?: AbortSignal|null}} [opts]
 *        flags: the parsed option map. sink: where human summaries go; pass
 *        null (or omit it) to run silently. onProgress: long-run progress hook
 *        (translate only today). signal: cooperative cancellation for long runs;
 *        today only translate observes it.
 * @returns {Promise<{command: string, outcome: "ok"|"findings", payload: object}>}
 * @throws {import("./envelope.js").CliError} every failure, with the documented
 *         error code; the front end decides how to report it.
 */
export async function runCommand(command, args, opts = {}) {
  if (!Object.hasOwn(commands, command)) {
    throw new CliError("E_USAGE", "unknown command: " + command);
  }
  const flags = opts.flags || {};
  const sink = opts.sink || nullSink;
  const onProgress = opts.onProgress || null;
  const signal = opts.signal || null;
  if (command === "config") {
    const result = await commands.config(args, flags, sink);
    return finalize(command, result);
  }
  const result = await commands[command](args[0], flags, sink, onProgress, { signal, afterTranslation:opts.afterTranslation, onMetric:opts.onMetric });
  return finalize(command, result);
}

/** Normalize a handler result into the documented shape. */
function finalize(command, result) {
  return { command, outcome: result.outcome || "ok", payload: result.payload };
}

export { commands };
