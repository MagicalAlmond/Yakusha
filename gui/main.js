/**
 * Electron main process for the Yakusha GUI.
 *
 * Architecture contract (docs/architecture.md §6): the GUI is a second
 * front end over the same core the CLI drives — this process imports
 * {@link module:gui/handlers} (which wraps {@link module:cli/runner}), it
 * never spawns the CLI and never touches game files outside the runner.
 *
 * Hard rules enforced here:
 * - the renderer gets no Node: `contextIsolation: true`, no nodeIntegration,
 *   a preload with an explicit allowlist, and no remote content is loaded;
 * - every IPC channel is in one allowlist, keyed to the documented commands;
 * - every command runs on the worker thread from gui/worker.js, so the main
 *   process keeps pumping events while translate streams; progress is pushed
 *   with `webContents.send`, cancellation is an AbortController owned by the
 *   main process — the renderer can only request a cancel;
 * - drag-and-drop resolves real paths in the renderer through
 *   `webUtils.getPathForFile` (exposed by preload), never from untrusted
 *   event data.
 *
 * @module gui/main
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from "electron";

import { GUI_COMMANDS } from "./commands.js";
import { runGuiCommandInWorker } from "./worker-host.js";
import { Worker } from "node:worker_threads";
import { appendGuiLog, ensureGuiLog, guiLogPath, readLogTail, sanitizeFlags } from "./log.js";
import {
  clearApiKey,
  credentialsFile,
  hasApiKey,
  readApiKey,
  saveApiKey,
} from "./credentials.js";
import { readDictionary, writeEntries, writeEntry } from "./dictionary.js";
import { terminologyTools } from "./term-tools.js";
import { memoryTools } from "./memory.js";
import { readGlossary, saveGlossary } from "./glossary.js";
import { translateDictionary } from "../src/pipeline/translate.js";
import { createTrace } from "../src/pipeline/metrics.js";
import { localFormat, localServiceUrl } from "../src/pipeline/local-service.js";
import { monitorHistory } from "./monitor.js";
import { getAdapter, detectProject } from "../src/engines/registry.js";
import { verifiedPortableLauncher } from "../src/engines/portable.js";
import { rememberDesktopShortcut } from "../src/engines/desktop-shortcuts.js";
import { backupSaves } from "../src/engines/rm/shared.js";
import { backupLocalSaves, setExternalSaveDirs } from "../src/engines/save-files.js";
import { dictionaryPath, loadDictionary } from "../src/core/dict.js";
import { databaseGlossary } from "../src/pipeline/lexicon.js";
import { projectState } from "./project-state.js";
import { resolveProfileDir } from "./profile.js";
import { readWindowState, WINDOW_STATE_FILE, writeWindowState } from "./window-state.js";
import { listExecutables, launchDirectory, localeEmulatorPath, GAME_LAUNCHER } from "../src/engines/launch.js";
import { configFilePath, DEFAULT_TRANSLATION_PROMPT, loadConfig, validateConfigValue } from "../src/cli/config.js";
import { createProvider, listModels, isDeepSeekEndpoint } from "../src/pipeline/provider.js";
import { buildErrorEnvelope } from "../src/cli/envelope.js";
import { readOcrReview, writeOcrReview, writeImageOverride, writeReviewedImageOverride, writeGeneratedImageOverride, readOcrImage } from "./image-tools.js";
import { resolveOcrExecutable, testRemoteOcr } from "../src/engines/krkr/ocr.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Long translate runs: one at a time, cancelled through this controller. */
let activeRun = null;
let monitor;
/** Remembered directory so the dialog reopens where the user last was. */
let currentDir = null;

/** The credentials file lives next to the config file (docs/config.md §8). */
function credentialsPath() {
  try {
    return credentialsFile(path.dirname(configFilePath(process.env)));
  } catch {
    // No APPDATA and no YAKUSHA_CONFIG_DIR: nowhere to store; the save/read
    // handlers report this instead of writing somewhere random.
    return null;
  }
}

/** The GUI log follows the config directory; fall back to Electron's profile. */
function logFilePath() {
  const configured = guiLogPath(process.env);
  if (configured) return configured;
  try {
    return path.join(app.getPath("userData"), "logs", "gui.log");
  } catch {
    return null;
  }
}

/**
 * @param {Electron.BrowserWindow} win
 * @param {string} command
 * @param {string[]} args
 * @param {Record<string, unknown>} flags
 * @param {number} runId identifier the renderer uses to match progress events
 * @param {AbortSignal} [signal] cooperative cancellation for long runs; the
 *   gui:run handler owns the controller and gui:cancel aborts it
 */
async function runInWindow(win, command, args, flags, runId, signal) {
  const send = (channel, body) => {
    if (!win.isDestroyed()) win.webContents.send(channel, body);
  };
  const logFile = logFilePath();
  const startedAt = Date.now();
  appendGuiLog(logFile, {
    event: "run.start",
    command,
    args,
    flags: sanitizeFlags(flags),
    runId,
  });
  const session = command === "translate" ? monitor.session(args[0], flags.monitorPrice) : null;
  try {
    const envelope = await runGuiCommandInWorker(command, args, {
      flags,
      onMetric:session?.emit,
      onProgress: (progress) => send("gui:progress", { runId, command, progress }),
      onWarning: (line) => {
        appendGuiLog(logFile, { event: "run.warning", command, line, runId });
        send("gui:warning", { runId, command, line });
      },
      signal: signal || null,
    });
    appendGuiLog(logFile, {
      event: "run.result",
      command,
      runId,
      durationMs: Date.now() - startedAt,
      envelope,
    });
    send("gui:result", { runId, command, envelope });
    return envelope;
  } catch (error) {
    // handlers turn everything into an envelope; this is a last-resort guard
    // so the renderer still gets exactly one result per run.
    const envelope = {
      schema: 1,
      command,
      ok: false,
      outcome: "error",
      error: { code: "E_INTERNAL", message: String(error && error.message ? error.message : error) },
    };
    appendGuiLog(logFile, {
      event: "run.result",
      command,
      runId,
      durationMs: Date.now() - startedAt,
      envelope,
    });
    send("gui:result", { runId, command, envelope });
    return envelope;
  } finally {
    session?.close();
  }
}

/**
 * Register the IPC allowlist. Called once per app start; every channel is a
 * closed set — a renderer asking for anything else gets an error envelope.
 */
function registerIpc() {
  const log = logFilePath();
  monitor = monitorHistory(log && path.join(path.dirname(log), "monitor"));
  ipcMain.handle("gui:monitor-list", (_, root, roots) => monitor.list(typeof root === "string" ? root : null,
    Array.isArray(roots) ? roots.map(s => typeof s === "string" ? s : null) : []));
  ipcMain.handle("gui:monitor-report", (_, id) => monitor.report(id));
  ipcMain.handle("gui:monitor-clear", () => monitor.clear());
  ipcMain.handle("gui:monitor-export", async (_, id) => {
    const report = monitor.report(id);
    if (!report) return false;
    const result = await dialog.showSaveDialog({defaultPath:"yakusha-monitor.json", filters:[{name:"JSON", extensions:["json"]}]});
    if (result.canceled || !result.filePath) return null;
    try {
      await fs.promises.writeFile(result.filePath, JSON.stringify(report, null, 2), {mode:0o600});
      return true;
    } catch { return false; }
  });
  ipcMain.handle("gui:run", (_event, request) => {
    const command = request && typeof request.command === "string" ? request.command : "";
    const args = Array.isArray(request && request.args) ? request.args.map(String) : [];
    // let (not const): the stored-key path below rebinds it
    let flags = request && typeof request.flags === "object" && request.flags ? request.flags : {};
    const runId = request && Number.isInteger(request.runId) ? request.runId : 0;
    if (!GUI_COMMANDS.includes(command)) {
      return Promise.resolve({
        schema: 1,
        command,
        ok: false,
        outcome: "error",
        error: { code: "E_USAGE", message: "unknown command: " + command },
      });
    }
    // One command at a time: the worker thread is a single writer to the same
    // dictionary, so a second run is refused instead of racing. Translate also
    // owns the single AbortController that gui:cancel aborts.
    if (activeRun) {
      const message = activeRun.command === command
        ? "a " + command + " run is already in progress"
        : "another command is already in progress: " + activeRun.command;
      return Promise.resolve({
        schema: 1,
        command,
        ok: false,
        outcome: "error",
        error: { code: "E_USAGE", message },
      });
    }
    if (command === "translate") {
      if (localFormat(flags["api-format"])) {
        if (!localServiceUrl(flags["base-url"])) return Promise.resolve(buildErrorEnvelope("translate","E_CONFIG","Local models require a loopback URL"));
        flags = {...flags};
        delete flags["api-key"];
      } else if (flags.useFallback) {
        const key = fallbackKey(flags["base-url"], flags["api-key"]);
        if (!key || request.useStoredKey) return Promise.resolve(buildErrorEnvelope("translate", "E_CONFIG", "A separate fallback credential is required."));
        flags = {...flags, "api-key":key};
      } else if (!request.useStoredKey && localEndpoint(flags.provider, flags["base-url"])) {
        flags = { ...flags, "api-key": "local" };
      }
      // Opt-in secret reuse: the renderer asks for the stored key with a
      // checkbox; the key itself crosses IPC once (input) and never returns.
      if (request.useStoredKey === true && flags["api-key"] === undefined) {
        const file = credentialsPath();
        if (!file) {
          return Promise.resolve({
            schema: 1,
            command,
            ok: false,
            outcome: "error",
            error: { code: "E_CONFIG", message: "no configuration directory is available; cannot read the stored key" },
          });
        }
        const stored = readApiKey(file, safeStorage);
        if (stored.error) {
          return Promise.resolve({
            schema: 1,
            command,
            ok: false,
            outcome: "error",
            error: { code: "E_CONFIG", message: stored.error },
          });
        }
        flags = { ...flags, "api-key": stored.key };
      }
      const controller = new AbortController();
      activeRun = { command, controller };
      return runInWindow(winOf(), command, args, flags, runId, controller.signal).finally(() => {
        activeRun = null;
      });
    }
    activeRun = { command, controller: null };
    return runInWindow(winOf(), command, args, flags, runId).finally(() => {
      activeRun = null;
    });
  });
  ipcMain.handle("gui:cancel", () => {
    if (activeRun && activeRun.controller) activeRun.controller.abort();
    return true;
  });
  ipcMain.handle("gui:log-path", () => logFilePath());
  ipcMain.handle("gui:log-tail", () => {
    const file = logFilePath();
    return { ok: true, path: file, lines: readLogTail(file, { limit: 200, maxBytes: 256 * 1024 }) };
  });
  // A local, unauthenticated service must never receive a cloud credential.
  function localEndpoint(provider, url) {
    if (provider !== "compatible") return false;
    try {
      return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
    } catch { return false; }
  }
  function fallbackKey(url, value) {
    if (!validateConfigValue("baseUrl", url).ok) return "";
    const key = typeof value === "string" ? value.trim() : "";
    return key || (localEndpoint("compatible", url) ? "local" : "");
  }
  ipcMain.handle("gui:list-models", async (_event, request) => {
    const provider = request && typeof request.provider === "string" ? request.provider.trim().toLowerCase() : "openai";
    const baseUrl = request && typeof request.baseUrl === "string" && request.baseUrl.trim() ? request.baseUrl.trim() : undefined;
    let apiKey;
    if (localFormat(request?.apiFormat)) {
      if (!localServiceUrl(baseUrl)) return {ok:false,error:{code:"E_CONFIG",message:"Local models require a loopback URL"}};
    } else if (request?.useFallback) {
      apiKey = fallbackKey(baseUrl, request.apiKey);
      if (!apiKey || request.useStoredKey || provider !== "compatible") return {ok:false, error:{code:"E_CONFIG", message:"Check the fallback URL and credential."}};
    } else if (localEndpoint(provider, baseUrl) && !request.useStoredKey) apiKey = "local";
    else if (provider !== "mock" && request?.useStoredKey === true) {
      const file = credentialsPath();
      if (file && hasApiKey(file)) {
        const stored = readApiKey(file, safeStorage);
        if (stored.error) {
          return { ok: false, error: { code: "E_CONFIG", message: stored.error } };
        }
        apiKey = stored.key;
      }
    }
    try {
      const models = await listModels({ provider, baseUrl, apiKey, apiFormat:request?.apiFormat });
      return { ok: true, models };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: error && error.code ? error.code : "E_INTERNAL",
          message: String(error && error.message ? error.message : error),
        },
      };
    }
  });
  ipcMain.handle("gui:open-folder", async (_event, root) => {
    if (typeof root !== "string" || !path.isAbsolute(root) || !fs.statSync(root, { throwIfNoEntry:false })?.isDirectory()) return false;
    return !(await shell.openPath(root));
  });
  ipcMain.handle("gui:desktop-shortcut", (_event, root) => {
    try {
      if (process.platform !== "win32" || typeof root !== "string" || !path.isAbsolute(root)) return {ok:false};
      const result = detectProject(root);
      if (!result.ok) return {ok:false};
      const {shared,installed} = projectState(result.project.root,result.adapter.id,{external:false});
      if (!installed || !shared?.target) return {ok:false};
      const {target} = shared;
      const cwd = shared.external ? result.project.root : launchDirectory(result.project);
      if (!listExecutables(cwd).includes(target)) return {ok:false};
      const launcher = shared.external ? verifiedPortableLauncher(shared) : path.join(cwd,GAME_LAUNCHER);
      const icon = path.join(cwd,target);
      const desktop = app.getPath("desktop");
      const title = path.basename(cwd)+" - 中文版";
      const remember = file => {
        try { rememberDesktopShortcut(result.project.root,{file,target:launcher,cwd,icon:icon+",0"}); }
        catch { /* The shortcut still works; automatic cleanup simply will not own it. */ }
      };
      for (let i=1; i<=100; i++) {
        const file = path.join(desktop,title+(i===1 ? "" : " ("+i+")")+".lnk");
        const stat = fs.lstatSync(file,{throwIfNoEntry:false});
        if (stat) {
          if (stat.isFile()) {
            try {
              const old = shell.readShortcutLink(file);
              if (!old.args && path.relative(old.target,launcher) === "") {
                remember(file);
                return {ok:true,file};
              }
            } catch { /* Keep unrelated or damaged shortcuts intact. */ }
          }
          continue;
        }
        const ok = shell.writeShortcutLink(file,"create",{target:launcher,cwd,icon,iconIndex:0,description:title});
        if (ok) remember(file);
        return {ok,file};
      }
      return {ok:false};
    } catch (error) { return {ok:false,message:error.message}; }
  });
  // Frozen compatibility-only channels below (`gui:migration`,
  // `gui:backup-saves`, `gui:external-saves`) stay for old IPC clients and
  // existing tests. The default renderer no longer exposes or invokes them;
  // do not wire them into default install, launch or shortcut flows.
  ipcMain.handle("gui:migration", async (_event, request) => {
    if (activeRun) return {ok:false, message:"Another operation is in progress."};
    const {action,source,target,exe,token,paths} = request || {};
    if (!["create","preview","apply"].includes(action) ||
        ![source,target].every(p => typeof p === "string" && path.isAbsolute(p)) ||
        (action === "create" && (typeof exe !== "string" || !exe || path.basename(exe) !== exe)) ||
        (action === "apply" && (typeof token !== "string" || !token || !Array.isArray(paths) ||
          !paths.length || !paths.every(p => typeof p === "string" && p)))) {
      return {ok:false, message:"Invalid migration request."};
    }
    // Copying an entire game can take minutes. Keep the window responsive.
    activeRun = {command:"migration", controller:null};
    try {
      const result = await new Promise((resolve,reject) => {
        const worker = new Worker(new URL("./migration-worker.js",import.meta.url), {
          workerData:{action,source,target,exe,token,paths},
        });
        worker.once("message",resolve);
        worker.once("error",reject);
        worker.once("exit",() => reject(new Error("Migration worker exited without a result.")));
      });
      return {ok:true,...result};
    } catch (error) {
      return {ok:false,message:error.message};
    } finally {
      activeRun = null;
    }
  });
  ipcMain.handle("gui:backup-saves", (_event, root) => {
    try {
      if (typeof root !== "string" || !path.isAbsolute(root)) return {ok:false};
      const result = detectProject(root);
      if (!result.ok || path.relative(root,result.project.root)!=="") return {ok:false};
      if (["rgss","krkr","renpy"].includes(result.adapter.id)) {
        return {ok:true, backup:backupLocalSaves({root,engine:result.adapter.id})};
      }
      if (!["mv","mz"].includes(result.adapter.id)) return {ok:false};
      return {ok:true, backup:backupSaves(root)};
    } catch (error) { return {ok:false, message:error.message}; }
  });
  ipcMain.handle("gui:external-saves", (_event, request) => {
    try {
      const {root, dir} = request || {};
      let dirs;
      if (dir === null) dirs = [];
      else if (typeof dir === "string" && path.isAbsolute(dir)) dirs = [dir];
      else if (Array.isArray(dir) && dir.every(value => typeof value === "string" && path.isAbsolute(value))) dirs = dir;
      else return {ok:false, message:"Invalid external save directory request."};
      if (typeof root !== "string" || !path.isAbsolute(root)) return {ok:false, message:"Invalid external save directory request."};
      const result = detectProject(root);
      if (!result.ok || path.relative(root,result.project.root)!=="") return {ok:false, message:"Invalid game directory."};
      const externals = setExternalSaveDirs(result.project, dirs);
      return {ok:true, external:externals[0] || "", externals};
    } catch (error) { return {ok:false, message:error.message}; }
  });
  // Default GUI uses the game's own save layout only. Old save-paths.json
  // files are never read in this status path, so corrupt or missing external
  // directories cannot block install, launch or shortcut creation.
  ipcMain.handle("gui:project-state", async (_event, root, engine) => {
    try {
      const state = projectState(String(root || ""), typeof engine === "string" ? engine : undefined, {external:false});
      if (state.ok && root) {
        try {
          const folder = launchDirectory({ root });
          const games = listExecutables(folder);
          state.launchers = games;
          const exe = games.find(name => /^game[.]exe$/i.test(name)) || (games.length === 1 ? games[0] : null);
          if (exe && app.getFileIcon) {
            const icon = await app.getFileIcon(path.join(folder, exe), { size:"large" });
            if (!icon.isEmpty()) state.icon = icon.toDataURL();
          }
        } catch { /* The launch command reports inaccessible directories. */ }
      }
      return state;
    } catch (error) {
      return {
        ok: false,
        error: {
          code: error && error.code ? error.code : "E_INTERNAL",
          message: String(error && error.message ? error.message : error),
        },
      };
    }
  });
  ipcMain.handle("gui:locale-check", (_event, file) => {
    const configured = typeof file === "string" ? file.trim() : "";
    const found = localeEmulatorPath(process.env, configured);
    if (found) return { ok: true, path: found, configured: Boolean(configured) };
    return {
      ok: false,
      error: {
        code: "E_LOCALE",
        message: configured
          ? "configured Locale Emulator path is invalid or unavailable: " + configured
          : "Locale Emulator (LEProc.exe) was not found in PATH",
      },
    };
  });
  ipcMain.handle("gui:ocr-check", (_event, file) => {
    try {
      const resolved = resolveOcrExecutable(typeof file === "string" ? file : "", process.env);
      return { ok: true, path: resolved };
    } catch (error) {
      return { ok: false, error: { code: error?.code || "E_OCR", message: String(error?.message || error) } };
    }
  });
  ipcMain.handle("gui:ocr-remote-test", async (_event, request) => {
    try {
      const url = typeof request?.url === "string" ? request.url.trim() : "";
      const result = await testRemoteOcr({
        url,
        apiKey: process.env.YAKUSHA_OCR_API_KEY,
        lang: typeof request?.language === "string" ? request.language : "jpn",
        psm: typeof request?.psm === "string" || typeof request?.psm === "number" ? request.psm : "6",
        timeoutMs: 10000,
        maxAttempts: 2,
      });
      return result;
    } catch (error) {
      return { ok: false, error: { code: error?.code || "E_OCR_REMOTE", message: String(error?.message || error) } };
    }
  });
  ipcMain.handle("gui:open-log", async () => {
    const file = logFilePath();
    if (!file) {
      return { ok: false, path: null, error: "no configuration directory is available" };
    }
    if (!ensureGuiLog(file)) {
      return { ok: false, path: file, error: "could not create the log file" };
    }
    const error = await shell.openPath(file);
    return error ? { ok: false, path: file, error } : { ok: true, path: file };
  });
  // Drag and drop may hand the renderer a file (a game executable) rather than
  // a folder. Only the path shape is inspected here — stat metadata, never
  // file contents — so the renderer can scan the containing project directory.
  ipcMain.handle("gui:resolve-input", (_event, value) => {
    const input = typeof value === "string" ? value.trim() : "";
    if (!input) return { input: "", path: "", kind: "missing" };
    try {
      const stat = fs.statSync(input);
      if (stat.isFile()) return { input, path: path.dirname(input), kind: "file" };
      if (stat.isDirectory()) return { input, path: input, kind: "directory" };
    } catch {
      // A missing path is still useful: scan will report its normal E_NOT_PROJECT.
    }
    return { input, path: input, kind: "missing" };
  });
  // The one file-system affordance the renderer gets: a native open dialog.
  // It returns a path string; every other check stays in the runner (the path
  // is untrusted input like any other).
  // Credentials (docs/config.md §8): DPAPI-encrypted envelope next to the
  // config file, opt-in only, never plaintext, the CLI never reads it.
  ipcMain.handle("gui:save-key", (_event, key) => {
    const file = credentialsPath();
    if (typeof key !== "string" || key.length === 0 || !file) {
      return { saved: false, reason: "no key or no configuration directory" };
    }
    return saveApiKey(file, key, safeStorage);
  });
  ipcMain.handle("gui:has-key", () => {
    const file = credentialsPath();
    return file ? hasApiKey(file) : false;
  });
  ipcMain.handle("gui:clear-key", () => {
    const file = credentialsPath();
    return file ? clearApiKey(file) : { cleared: false };
  });
  // Dictionary editor: read for the list, write one entry at a time. These are
  // not CLI commands, so they stay out of GUI_COMMANDS; the format and the
  // validation live in src/core/dict.js exactly as for the CLI.
  ipcMain.handle("gui:dict-load", (_event, root) => {
    try {
      return readDictionary(String(root));
    } catch (error) {
      return {
        ok: false,
        error: { code: error && error.code ? error.code : "E_INTERNAL", message: String(error && error.message ? error.message : error) },
      };
    }
  });
  ipcMain.handle("gui:dict-save", (_event, root, key, text) => {
    try {
      return writeEntry(String(root), String(key), String(text));
    } catch (error) {
      return {
        ok: false,
        error: { code: error && error.code ? error.code : "E_INTERNAL", message: String(error && error.message ? error.message : error) },
      };
    }
  });
  ipcMain.handle("gui:dict-save-many", (_event, root, updates) => {
    try {
      return writeEntries(String(root), Array.isArray(updates) ? updates : []);
    } catch (error) {
      return {
        ok: false,
        error: { code: error && error.code ? error.code : "E_INTERNAL", message: String(error && error.message ? error.message : error) },
      };
    }
  });
  // Native file dialogs for Import and Export. The renderer gets a path string;
  // the command still validates that path like any other untrusted input.
  ipcMain.handle("gui:pick-file", async (_event, request) => {
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const input = request && typeof request === "object" ? request : {};
    const mode = input.mode === "save" ? "save" : "open";
    const title = typeof input.title === "string" && input.title ? input.title : mode === "save" ? "Save file" : "Open file";
    const defaultPath = typeof input.defaultPath === "string" && input.defaultPath ? input.defaultPath : undefined;
    const filters = normalizeDialogFilters(input.filters);
    if (mode === "save") {
      const result = await dialog.showSaveDialog(win, { title, defaultPath, filters });
      return result.canceled || !result.filePath ? null : result.filePath;
    }
    const result = await dialog.showOpenDialog(win, { title, defaultPath, filters, properties: ["openFile"] });
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
  });
  // A real generation probe, not just a model list: one tiny completion proves
  // the base URL, API format, model and stored key all work together.
  ipcMain.handle("gui:test-provider", async (_event, request) => {
    const started = Date.now();
    const session = monitor.session(typeof request?.entry?.root === "string" ? request.entry.root : null);
    let probe, trace;
    try {
      const input = request && typeof request === "object" ? request : {};
      const provider = String(input.provider || "openai").toLowerCase();
      const model = typeof input.model === "string" ? input.model.trim() : "";
      const baseUrl = typeof input.baseUrl === "string" ? input.baseUrl.trim() : "";
      const apiFormat = ["responses","sakura","strata"].includes(input.apiFormat) ? input.apiFormat : "chat-completions";
      let apiKey = "";
      if (localFormat(apiFormat)) {
        if (!localServiceUrl(baseUrl) || !model || provider !== "compatible" || input.useFallback && input.entry) {
          return {ok:false,error:{code:"E_CONFIG",message:"Check local URL and model"}};
        }
      } else if (input.useFallback) {
        apiKey = fallbackKey(baseUrl, input.apiKey);
        if (!apiKey || input.useStoredKey || provider !== "compatible" || !model || input.entry) {
          return {ok:false, error:{code:"E_CONFIG", message:"Check the fallback URL, model and credential."}};
        }
      } else if (localEndpoint(provider, baseUrl) && !input.useStoredKey) apiKey = "local";
      else if (provider !== "mock" && (!isDeepSeekEndpoint(baseUrl) || input.useStoredKey)) {
        if (!input.useStoredKey) return { ok: false, error: { code: "E_CONFIG", message: "Enable the stored key under Credentials to test this service." } };
        if (!model) return { ok: false, error: { code: "E_CONFIG", message: "no model configured" } };
        const file = credentialsPath();
        const stored = file ? readApiKey(file, safeStorage) : null;
        apiKey = stored && typeof stored.key === "string" ? stored.key : "";
        if (!apiKey) return { ok: false, error: { code: "E_CONFIG", message: "no API key stored for this service" } };
      }
      const instance = createProvider(provider, {
        baseUrl: baseUrl || undefined,
        model: model || undefined,
        apiFormat,
        apiKey: apiKey || undefined,
        maxTokens: input.maxTokens ? Number(input.maxTokens) : undefined,
        reasoningEffort: input.reasoningEffort || "default",
        timeoutMs: localFormat(apiFormat) ? 90000 : 20000,
      });
      trace = createTrace(session.emit, input.entry ? "trial" : "connection", instance, !!input.useFallback);
      // A suggestion uses the engine's normal validation in a disposable dictionary.
      // It becomes a project edit only when the player saves the draft.
      if (input.entry) {
        const adapter = getAdapter(input.engine);
        const source = input.entry.key;
        if (!adapter || typeof source !== "string" || !source) throw new Error("invalid selection");
        const entry = { text:"", contexts:[] };
        const dictionary = { entries:{ [source]: entry } };
        const root = input.entry.root;
        const terms = root ? readGlossary(root).entries : [];
        const file = root && dictionaryPath(root);
        const existing = file && fs.existsSync(file) ? loadDictionary(file).entries : {};
        entry.contexts = existing[source]?.contexts || [];
        // Don't use the discarded translation itself as an inferred exact match.
        delete existing[source];
        const result = await translateDictionary(dictionary, {
          trace,
          translationPrompt:loadConfig().config.translationPrompt ?? DEFAULT_TRANSLATION_PROMPT,
          glossary:databaseGlossary(existing, Object.fromEntries(terms.filter(t => t.target.trim()).map(t => [t.source, t.target]))),
          provider:instance, profile:adapter.profile, sourceLanguage:input.lang === "en" ? "en" : "ja",
        });
        trace.finish(result, dictionary);
        if (result.stopReason) return { ok:false, error:{ code:result.stopReason, message:"Insufficient provider balance (HTTP 402)" } };
        if (!entry.text) {
          const reason = result.rejected[0]?.reason;
          return {ok:false, error:{code:result.networkFailed ? "E_NETWORK" : /^E_[A-Z_]+$/.test(reason) ? reason : "E_PROVIDER",
            message:reason || "no suggestion"}};
        }
        return { ok:true, reply:entry.text };
      }
      if (localFormat(apiFormat)) {
        const entry = {text:"",contexts:[]};
        const dictionary = {entries:{"今日はいい天気ですね。":entry}};
        const result = await translateDictionary(dictionary,{provider:instance,trace,batchSize:1,concurrency:1});
        trace.finish(result,dictionary);
        if (!entry.text) return {ok:false,error:{code:result.networkFailed ? "E_NETWORK" : "E_PROVIDER",message:"No valid local translation"}};
        return {ok:true,latencyMs:Date.now()-started,reply:entry.text,provider,model};
      }
      const userPrompt = provider === "mock"
        ? JSON.stringify({ items: [{ i: 0, text: "ping" }] })
        : "今日はいい天気ですね。";
      trace.begin([{key:"probe"}], 0, {batchSize:1, concurrency:1});
      probe = trace.attempt(1, null, 1, Date.now());
      const reply = await instance.complete({
        onResponse:probe.response,
        systemPrompt: 'Translate Japanese to Simplified Chinese. Reply as JSON: {"translation":"..."}',
        userPrompt,
      });
      probe.received();
      let sample = String(reply || "").trim();
      if (provider !== "mock" && sample.startsWith("{")) {
        sample = JSON.parse(sample).translation;
      }
      if (typeof sample !== "string" || !sample.trim()) throw new Error("Empty translation sample");
      probe.end(1);
      trace.finish({translated:1,total:1});
      return {
        ok: true,
        latencyMs: Date.now() - started,
        reply: sample.trim().slice(0, 200),
        provider,
        model: model || "mock",
      };
    } catch (error) {
      if (probe) {
        probe.end(0, error.code || "E_RESPONSE_FORMAT");
        trace.finish({translated:0,total:1,stopReason:error.code === "E_BALANCE" ? error.code : null});
      }
      return {
        ok: false,
        latencyMs: Date.now() - started,
        error: { code: error && error.code ? error.code : "E_PROVIDER", message: String(error && error.message ? error.message : error) },
      };
    } finally {
      session.close();
    }
  });
  // Project glossary: the same yakusha/glossary/1 document translate --glossary
  // reads. Reading a missing default file is an empty glossary; saving writes
  // atomically and validates every source/target pair first.
  ipcMain.handle("gui:memory", (_event, root, request) => {
    if (activeRun) return {ok:false, reason:"busy"};
    const started = Date.now();
    try {
      const result = memoryTools(String(root),request);
      if (request.action === "apply" && (!request.guided || result.counts.reused)) monitor.recordMemory(root,result.counts,started);
      return {ok:true,...result};
    } catch (error) {
      return {ok:false,reason:["stale","invalid","incomplete","unchanged"].includes(error.message)?error.message:"failed"};
    }
  });
  ipcMain.handle("gui:term-tools", (_event, root, request) => {
    if (activeRun) return {ok:false, reason:"busy"};
    try { return {ok:true, ...terminologyTools(String(root), request)}; }
    catch (error) {
      return {ok:false, reason:["stale","invalid"].includes(error.message) ? error.message : "failed"};
    }
  });
  ipcMain.handle("gui:glossary-load", (_event, root, file) => {
    try {
      return readGlossary(String(root), typeof file === "string" && file ? file : undefined);
    } catch (error) {
      return {
        ok: false,
        error: { code: error && error.code ? error.code : "E_INTERNAL", message: String(error && error.message ? error.message : error) },
      };
    }
  });
  ipcMain.handle("gui:glossary-save", (_event, root, entries, file) => {
    try {
      return saveGlossary(String(root), entries, typeof file === "string" && file ? file : undefined);
    } catch (error) {
      return {
        ok: false,
        error: { code: error && error.code ? error.code : "E_INTERNAL", message: String(error && error.message ? error.message : error) },
      };
    }
  });
  ipcMain.handle("gui:ocr-load", (_event, file, index) => {
    try { return { ok: true, ...readOcrReview(file, index) }; }
    catch (error) { return { ok: false, error: { code: error?.code || "E_OCR_REVIEW", message: error?.message || String(error) } }; }
  });
  ipcMain.handle("gui:ocr-review", (_event, file, corrections, index) => {
    try { return { ok: true, ...writeOcrReview(file, corrections, index) }; }
    catch (error) { return { ok: false, error: { code: error?.code || "E_OCR_REVIEW", message: error?.message || String(error) } }; }
  });
  ipcMain.handle("gui:image-override", (_event, root, source, replacement, expectedSourceSha256) => {
    try { return { ok: true, ...writeImageOverride(root, source, replacement, expectedSourceSha256) }; }
    catch (error) { return { ok: false, error: { code: error?.code || "E_IMAGE", message: error?.message || String(error) } }; }
  });
  ipcMain.handle("gui:ocr-image-load", (_event, root, source, label) => {
    try { return { ok: true, ...readOcrImage(root, source, label) }; }
    catch (error) { return { ok: false, error: { code: error?.code || "E_OCR_IMAGE", message: error?.message || String(error) } }; }
  });
  ipcMain.handle("gui:image-override-reviewed", (_event, root, recordFile, replacement, index, visualCheck) => {
    try { return { ok: true, ...writeReviewedImageOverride(root, recordFile, replacement, index, { visualCheck: visualCheck === true }) }; }
    catch (error) { return { ok: false, error: { code: error?.code || "E_IMAGE", message: error?.message || String(error) } }; }
  });
  ipcMain.handle("gui:image-override-generated", (_event, root, recordFile, dataUrl, index) => {
    try { return { ok: true, ...writeGeneratedImageOverride(root, recordFile, dataUrl, index) }; }
    catch (error) { return { ok: false, error: { code: error?.code || "E_IMAGE", message: error?.message || String(error) } }; }
  });
  ipcMain.handle("gui:pick-directory", async () => {
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const result = await dialog.showOpenDialog(win, {
      properties: ["openDirectory"],
      title: "Open a game folder",
      defaultPath: currentDir || undefined,
    });
    const picked = result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0];
    if (picked) currentDir = picked;
    return picked;
  });
}

/**
 * Electron file filters use `{name, extensions}`; the renderer sends a plain
 * extension list so it never has to know the dialog API.
 *
 * @param {unknown} filters
 * @returns {{ name: string, extensions: string[] }[]}
 */
function normalizeDialogFilters(filters) {
  if (!Array.isArray(filters)) return [];
  const extensions = filters
    .map((item) => String(item || "").replace(/^\./, "").trim())
    .filter((item) => /^[A-Za-z0-9*]+$/.test(item));
  return extensions.length > 0 ? [{ name: "Supported files", extensions }] : [];
}

/** The window progress is pushed to; main.js keeps a module-level handle. */
let mainWindow = null;
/** @returns {Electron.BrowserWindow} the main window or a dead stub guard */
function winOf() {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  // No window (tests, headless): handlers still run, events go nowhere —
  // send() already guards isDestroyed.
  return /** @type {Electron.BrowserWindow} */ (/** @type {unknown} */ ({}));
}

/** The saved window state lives beside Electron's other profile files. */
function windowStatePath() {
  try {
    return path.join(app.getPath("userData"), WINDOW_STATE_FILE);
  } catch {
    return null;
  }
}

function createWindow() {
  const stateFile = windowStatePath();
  const saved = stateFile ? readWindowState(stateFile) : null;
  mainWindow = new BrowserWindow({
    ...(saved ? { width: saved.width, height: saved.height, ...(saved.x === undefined ? {} : { x: saved.x }), ...(saved.y === undefined ? {} : { y: saved.y }) } : { width: 1180, height: 820 }),
    minWidth: 980,
    minHeight: 700,
    show: false,
    title: "Yakusha",
    icon: path.join(HERE, "assets", "app-icon.ico"),
    backgroundColor: "#f5f1e9",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(HERE, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // preload needs webUtils for drag paths
      spellcheck: false,
    },
  });
  // No remote content, ever: the renderer is a local file and the window
  // refuses navigation away from it.
  mainWindow.on("will-navigate", (event) => event.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.loadFile(path.join(HERE, "renderer", "index.html"));
  mainWindow.once("ready-to-show", () => {
    if (saved && saved.maximized) mainWindow.maximize();
    mainWindow.show();
  });
  mainWindow.on("close", (event) => {
    if (activeRun?.command === "migration") return event.preventDefault();
    if (!stateFile) return;
    try {
      if (mainWindow.isFullScreen && mainWindow.isFullScreen()) return;
      const bounds = typeof mainWindow.getNormalBounds === "function" ? mainWindow.getNormalBounds() : mainWindow.getBounds();
      writeWindowState(stateFile, {
        ...bounds,
        maximized: typeof mainWindow.isMaximized === "function" ? mainWindow.isMaximized() : false,
      });
    } catch {
      // A window that is already gone must not block quitting.
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// Pick a profile folder Electron can actually write before it takes the
// single-instance lock. A confined environment (an application sandbox, a
// security product that contains programs living in a data folder) leaves the
// default profile unwritable, and Electron then fails the lock with the same
// message as "another window is already open" (docs/gui.md §10). Falling back
// to a folder next to the app turns that dead end into a working window.
const profileDir = resolveProfileDir({
  requested: app.commandLine.getSwitchValue("user-data-dir"),
  userData: app.getPath("userData"),
  appDir: path.dirname(HERE),
  env: process.env,
});
if (profileDir.fellBack) {
  app.setPath("userData", profileDir.dir);
  console.error(
    "[yakusha] the default profile folder is not writable; using " +
      profileDir.dir +
      " (set YAKUSHA_GUI_PROFILE to pick another folder)",
  );
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // Electron reports two different situations the same way: another window
  // already holds the lock, or the lock file could not be created at all
  // (a read-only or sandboxed profile directory). Quitting silently made the
  // second case look like "the GUI does not start", so name the folder and the
  // way out instead (docs/gui.md §10).
  // --user-data-dir moves the Chromium profile but does not change
  // app.getPath("userData"), so name whichever folder is actually in play —
  // and after a fallback that is the fallback, not the switch that failed.
  const profile = profileDir.fellBack
    ? profileDir.dir
    : app.commandLine.getSwitchValue("user-data-dir") || app.getPath("userData");
  const reason =
    "Yakusha could not take its single-instance lock.\n\n" +
    "Another Yakusha window may already be open. If it is not, Electron " +
    "cannot write to this folder:\n" +
    profile +
    "\n\nStart it with a writable profile folder instead:\n" +
    "  npx electron gui/main.js --user-data-dir=<writable folder>\n\n" +
    "If this machine confines the program to the folder it lives in (an " +
    "application sandbox, or a security product), a writable folder is not " +
    "enough: run Electron from outside the project folder.";
  console.error("[yakusha] " + reason.replace(/\s*\n+\s*/g, " "));
  try {
    dialog.showErrorBox("Yakusha", reason);
  } catch {
    // No window station (headless CI): the stderr line above is the record.
  }
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(() => {
    registerIpc();
    createWindow();
  });
  app.on("window-all-closed", () => {
    // A translate run in flight has already saved its dictionary through
    // --save-every semantics inside the runner; closing is a cancel.
    if (activeRun && activeRun.controller) activeRun.controller.abort();
    app.quit();
  });
}
