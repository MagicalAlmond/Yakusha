/**
 * Preload: the only bridge between the renderer and the main process.
 *
 * The renderer has no Node access (contextIsolation: true). Everything it may
 * do is one of the functions below — the allowlist mirrors
 * {@link module:gui/handlers} GUI_COMMANDS plus the run/cancel/progress
 * plumbing. No channel is dynamic; adding a capability means editing both
 * allowlists in one commit.
 *
 * @module gui/preload
 */

import { contextBridge, ipcRenderer, webUtils } from "electron";

const WORLD = "yakusha";

contextBridge.exposeInMainWorld(WORLD, {
  /**
   * Run one documented command. Resolves with the CLI-identical envelope.
   * @param {string} command one of window.yakusha.commands
   * @param {string[]} args positionals (the game directory, or config words)
   * @param {Record<string, unknown>} [flags] command options as parsed by the CLI
   * @param {number} [runId] caller-chosen id used to match progress events
   * @param {boolean} [useStoredKey] inject the remembered key inside the main process
   * @returns {Promise<object>} envelope (schema/command/ok/outcome/error + payload)
   */
  run: (command, args, flags, runId, useStoredKey) =>
    ipcRenderer.invoke("gui:run", { command, args, flags: flags || {}, runId: runId || 0, useStoredKey: useStoredKey === true }),

  /** Request cancellation of the running translate; cooperative, in-flight
   *  requests finish, already-translated entries are kept. */
  cancel: () => ipcRenderer.invoke("gui:cancel"),
  monitorList: (root, roots) => ipcRenderer.invoke("gui:monitor-list", root, roots),
  monitorReport: id => ipcRenderer.invoke("gui:monitor-report", id),
  monitorClear: () => ipcRenderer.invoke("gui:monitor-clear"),
  monitorExport: id => ipcRenderer.invoke("gui:monitor-export", id),

  /** Open the native directory picker; resolves to a path or null. */
  pickDirectory: () => ipcRenderer.invoke("gui:pick-directory"),
  /** Native open dialog for an import file; resolves to a path or null. */
  pickOpenFile: (title, filters) => ipcRenderer.invoke("gui:pick-file", { mode: "open", title, filters }),
  /** Native save dialog; resolves to a path or null. */
  pickSaveFile: (defaultPath, title, filters) => ipcRenderer.invoke("gui:pick-file", { mode: "save", defaultPath, title, filters }),

  /** Resolve a dropped path to the folder to scan (a file uses its parent). */
  resolveInput: (value) => ipcRenderer.invoke("gui:resolve-input", value),

  /** The GUI log file: where full command envelopes and warnings are written. */
  logPath: () => ipcRenderer.invoke("gui:log-path"),
  logTail: () => ipcRenderer.invoke("gui:log-tail"),
  openFolder: (root) => ipcRenderer.invoke("gui:open-folder", root),
  // Frozen compatibility APIs kept for old renderer builds and tests. The
  // default player page exposes no save-management controls and does not call
  // backupSaves/externalSaves/migration.
  backupSaves: (root) => ipcRenderer.invoke("gui:backup-saves", root),
  externalSaves: (root, dir) => ipcRenderer.invoke("gui:external-saves", { root, dir }),
  migration: (request) => ipcRenderer.invoke("gui:migration", request),
  desktopShortcut: (root) => ipcRenderer.invoke("gui:desktop-shortcut", root),
  openLog: () => ipcRenderer.invoke("gui:open-log"),

  /** Query the configured endpoint for selectable model ids; mock returns ["mock"]. */
  listModels: (request) => ipcRenderer.invoke("gui:list-models", request || {}),
  /** One tiny completion: proves base URL, API format, model and stored key work. */
  testProvider: (request) => ipcRenderer.invoke("gui:test-provider", request || {}),
  /** Read dictionary/native facts for the launch buttons (read-only). */
  projectState: (root, engine) => ipcRenderer.invoke("gui:project-state", root, engine),
  /** Check a configured Locale Emulator executable without launching a game. */
  checkLocaleLauncher: (file) => ipcRenderer.invoke("gui:locale-check", file || ""),
  checkOcr: (file) => ipcRenderer.invoke("gui:ocr-check", file || ""),
  testRemoteOcr: (request) => ipcRenderer.invoke("gui:ocr-remote-test", request || {}),

  /** Credentials (docs/config.md §8): the key crosses IPC once on save and
   *  is only read back inside the main process; the renderer never stores it. */
  saveApiKey: (key) => ipcRenderer.invoke("gui:save-key", key),
  hasApiKey: () => ipcRenderer.invoke("gui:has-key"),
  clearApiKey: () => ipcRenderer.invoke("gui:clear-key"),

  /** Dictionary editor: read the dictionary, write one entry at a time.
   *  Not CLI commands — separate channels, same core validation. */
  loadDictionary: (root) => ipcRenderer.invoke("gui:dict-load", root),
  saveEntry: (root, key, text) => ipcRenderer.invoke("gui:dict-save", root, key, text),
  saveEntries: (root, updates) => ipcRenderer.invoke("gui:dict-save-many", root, updates),

  /** Project glossary: the yakusha/glossary/1 file translate --glossary reads. */
  terminologyTools: (root, request) => ipcRenderer.invoke("gui:term-tools", root, request),
  memory: (root, request) => ipcRenderer.invoke("gui:memory", root, request),
  loadGlossary: (root, file) => ipcRenderer.invoke("gui:glossary-load", root, file),
  saveGlossary: (root, entries, file) => ipcRenderer.invoke("gui:glossary-save", root, entries, file),
  loadOcr: (file, index) => index === undefined ? ipcRenderer.invoke("gui:ocr-load", file) : ipcRenderer.invoke("gui:ocr-load", file, index),
  saveOcrReview: (file, corrections, index) => index === undefined ? ipcRenderer.invoke("gui:ocr-review", file, corrections) : ipcRenderer.invoke("gui:ocr-review", file, corrections, index),
  saveImageOverride: (root, source, replacement, expectedSourceSha256) => ipcRenderer.invoke("gui:image-override", root, source, replacement, expectedSourceSha256),
  loadOcrImage: (root, source, ...label) => ipcRenderer.invoke("gui:ocr-image-load", root, source, ...label),
  saveReviewedImageOverride: (root, recordFile, replacement, index, visualCheck) => ipcRenderer.invoke("gui:image-override-reviewed", root, recordFile, replacement, index, visualCheck),
  saveGeneratedImageOverride: (root, recordFile, dataUrl, index) => ipcRenderer.invoke("gui:image-override-generated", root, recordFile, dataUrl, index),

  /** @param {(e: {runId: number, command: string, progress: object}) => void} cb */
  onProgress: (cb) => {
    const listener = (_event, body) => cb(body);
    ipcRenderer.on("gui:progress", listener);
    return () => ipcRenderer.removeListener("gui:progress", listener);
  },

  /** @param {(e: {runId: number, command: string, line: string}) => void} cb */
  onWarning: (cb) => {
    const listener = (_event, body) => cb(body);
    ipcRenderer.on("gui:warning", listener);
    return () => ipcRenderer.removeListener("gui:warning", listener);
  },

  /** @param {(e: {runId: number, command: string, envelope: object}) => void} cb */
  onResult: (cb) => {
    const listener = (_event, body) => cb(body);
    ipcRenderer.on("gui:result", listener);
    return () => ipcRenderer.removeListener("gui:result", listener);
  },

  /**
   * Drag and drop: the browser event only gives a File object; the absolute
   * path needs Electron's webUtils (architecture.md §6).
   * @param {File} file a File from a drop event
   * @returns {string} absolute path
   */
  pathForFile: (file) => webUtils.getPathForFile(file),

  /** The commands this shell may drive; the UI greys out what it does not map to. */
  commands: [
    "scan", "images", "extract", "status", "verify", "speaker", "terms", "translate",
    "install", "uninstall", "launch", "export", "import", "doctor", "config", "ocr",
  ],
});
