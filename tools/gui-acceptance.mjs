#!/usr/bin/env node
/**
 * Real-window GUI acceptance walkthrough.
 *
 * This is the 0.78 complement to test/gui-e2e.test.js: that test drives the
 * GUI handler seam, while this tool drives the actual Electron window through
 * CDP — real clicks, real DOM, real worker, same commands and same envelopes.
 * It covers the five delivery chains the GUI promises: MZ, MV, Ren'Py, RGSS, Kirikiri.
 *
 * Usage:
 *   node tools/gui-acceptance.mjs                 # all five chains
 *   node tools/gui-acceptance.mjs --quality-only  # isolated 40k-entry workbench
 *   node tools/gui-acceptance.mjs --only mz,renpy
 *   node tools/gui-acceptance.mjs --timeout 60000
 *   node tools/gui-acceptance.mjs --exe dist/yakusha-0.79.0-win-x64/Yakusha.exe
 *
 * The tool is intentionally not part of `npm test`: it needs an Electron
 * window and is meant for the real-machine walkthrough recorded in
 * docs/gui.md §9 and docs/evidence.md. It writes screenshots, a JSON summary
 * and the GUI log under .dsh-scratch/ (gitignored) and never touches the user profile.
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { writeRgssProject } from "../test/rgss-fixture.js";
import { localServiceUrl } from "../src/pipeline/local-service.js";
import { writeKrkrProject, menuStripFixture } from "../test/krkr-fixture.js";
import { encodePngRgba } from "../src/engines/krkr/visual.js";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ELECTRON = path.join(ROOT, "node_modules", "electron", "dist", "electron.exe");
const NATIVE_ASSETS = path.join(ROOT, "native", "prebuilt");

export const CHAINS = Object.freeze([
  Object.freeze({ id: "mz", engine: "mz", runtime: "plugin", tier: "L4-plugin", fixture: "test/fixtures/mini-mz", sourceLang: "ja" }),
  Object.freeze({ id: "mv", engine: "mv", runtime: "plugin", tier: "L4-plugin", fixture: "test/fixtures/mini-mv", sourceLang: "ja" }),
  Object.freeze({ id: "renpy", engine: "renpy", runtime: "translation", tier: "L4-resource", fixture: "test/fixtures/renpy-extract/rpy", sourceLang: "en" }),
  Object.freeze({ id: "rgss", engine: "rgss", runtime: "inject", tier: "L4-inject", fixture: null, sourceLang: "ja" }),
  Object.freeze({ id: "krkr", engine: "krkr", runtime: "patch", tier: "L4-patch", fixture: null, sourceLang: "ja" }),
]);

export function selectChains(only) {
  if (!only) return CHAINS.slice();
  const wanted = new Set(String(only).split(",").map((value) => value.trim()).filter(Boolean));
  const picked = CHAINS.filter((chain) => wanted.has(chain.id));
  const missing = [...wanted].filter((id) => !CHAINS.some((chain) => chain.id === id));
  if (missing.length > 0) throw new Error("unknown chain(s): " + missing.join(", "));
  if (picked.length === 0) throw new Error("--only selected no chains");
  return picked;
}

function parseArgs(argv) {
  const options = { only: null, timeout: 45000, port: null, exe: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--only") options.only = argv[++index];
    else if (arg === "--playthrough") options.playthrough = true;
    else if (arg === "--deepseek-test") options.deepseek = true;
    else if (arg === "--magpie-test") options.magpie = true;
    else if (arg === "--sakura-test" || arg === "--strata-test") {
      options.localFormat = arg.slice(2,-5);
      options.localUrl = argv[++index];
      if (!localServiceUrl(options.localUrl)) throw new Error(arg+" requires a local /v1 URL");
    }
    else if (arg === "--navigation") options.navigation = true;
    else if (arg === "--player-only") options.playerOnly = true;
    else if (arg === "--quality-only") options.qualityOnly = true;
    else if (arg === "--timeout") options.timeout = Number(argv[++index]);
    else if (arg === "--port") options.port = Number(argv[++index]);
    else if (arg === "--exe") {
      options.exe = argv[++index];
      if (!options.exe) throw new Error("--exe requires a path");
    }
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error("unknown argument: " + arg);
  }
  if (!Number.isFinite(options.timeout) || options.timeout < 5000) throw new Error("--timeout must be >= 5000 ms");
  return options;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      // Windows may assign an IRC port even on loopback. Fetch blocks
      // 6665–6669 before the CDP discovery request reaches Electron.
      server.close(() => resolve(address.port >= 6665 && address.port <= 6669 ? freePort() : address.port));
    });
  });
}

async function waitForTarget(port, timeout) {
  const deadline = Date.now() + timeout;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/json/list");
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
        if (page) return page;
      }
    } catch (error) {
      lastError = String(error && error.message ? error.message : error);
    }
    await sleep(250);
  }
  throw new Error("Electron CDP target did not appear: " + lastError);
}

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !this.pending.has(message.id)) return;
      const request = this.pending.get(message.id);
      clearTimeout(request.timer);
      this.pending.delete(message.id);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    };
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(new Error("WebSocket connection failed"));
    });
    return new Cdp(socket);
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("CDP timed out during " + method));
      }, method.startsWith("Input.") ? 5000 : 60000);
      timer.unref();
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error("Runtime.evaluate failed: " + JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }

  close() {
    try { this.socket.close(); } catch { /* already closed */ }
  }
}

async function waitFor(cdp, expression, timeout, label) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await cdp.evaluate(expression)) return;
    await sleep(100);
  }
  throw new Error("timed out waiting for " + (label || expression));
}

function readEvents(logFile) {
  if (!fs.existsSync(logFile)) return [];
  const text = fs.readFileSync(logFile, "utf8");
  const events = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { events.push(JSON.parse(line)); } catch { /* a partially written line */ }
  }
  return events;
}

function countResults(logFile, command) {
  return readEvents(logFile).filter((event) => event.event === "run.result" && event.command === command).length;
}

async function waitForRunResult(logFile, command, before, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const results = readEvents(logFile).filter((event) => event.event === "run.result" && event.command === command);
    if (results.length > before) return results[before];
    await sleep(100);
  }
  throw new Error("timed out waiting for run.result of " + command);
}

async function clickSelector(cdp, selector) {
  const prepared = await cdp.evaluate(
    '(() => { const el = document.querySelector(' + JSON.stringify(selector) + '); if (!el) return false; el.scrollIntoView({block: "center", behavior: "instant"}); return !el.disabled; })()'
  );
  if (!prepared) throw new Error("cannot click " + selector + " (missing or disabled)");
  await sleep(120);
  const rect = JSON.parse(await cdp.evaluate(
    "JSON.stringify(document.querySelector(" + JSON.stringify(selector) + ").getBoundingClientRect())"
  ));
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
}

async function clickJs(cdp, selector) {
  const clicked = await cdp.evaluate('(() => { const el = document.querySelector(' + JSON.stringify(selector) + '); if (!el) return false; el.click(); return true; })()');
  if (!clicked) throw new Error("cannot click " + selector);
  await sleep(150);
}

async function clickCommand(cdp, logFile, selector, command, timeout) {
  const before = countResults(logFile, command);
  await clickSelector(cdp, selector);
  let confirmation = "";
  if (["translate", "install", "uninstall"].includes(command)) {
    await waitFor(cdp, '$("player-confirm").open', timeout, command + " confirmation");
    if (command === "install") {
      confirmation = await cdp.evaluate('$("confirm-info").textContent || ""');
      if (!/Preview:|安装预览/.test(confirmation) || !/translated|已翻译/.test(confirmation) || !/pending|untranslated|未翻译/.test(confirmation)) {
        throw new Error("install confirmation did not show the offline delivery preview: " + confirmation);
      }
    }
    await clickJs(cdp, "#confirm-yes");
  }
  const event = await waitForRunResult(logFile, command, before, timeout);
  if (confirmation) event.confirmation = confirmation;
  return event.envelope;
}

async function capture(cdp, file) {
  await cdp.evaluate('(() => { const stack = document.getElementById("toasts"); if (stack) stack.replaceChildren(); const pages = document.querySelector(".pages"); if (pages) pages.scrollTop = 0; const workspace = document.querySelector(".workspace"); if (workspace) workspace.scrollTop = 0; window.scrollTo(0, 0); return true; })()');
  const result = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(file, Buffer.from(result.data, "base64"));
  return file;
}

function prepareGame(chain, gamesDir) {
  const dir = path.join(gamesDir, chain.id);
  if (chain.id === "rgss") {
    fs.mkdirSync(dir, { recursive: true });
    writeRgssProject(dir);
    return dir;
  }
  if (chain.id === "krkr") {
    writeKrkrProject(gamesDir, {
      name: chain.id,
      archives: [{
        archiveName: "data.xp3",
        files: [{ name: "scenario/s1.ks", data: Buffer.from("[name_set name='Aoi']\nこんにちは\n[p]\n", "utf8"), mode: 1 }],
      }],
    });
    return dir;
  }
  fs.cpSync(path.join(ROOT, chain.fixture), dir, { recursive: true });
  const previous = path.join(dir, "yakusha");
  if (fs.existsSync(previous)) fs.rmSync(previous, { recursive: true, force: true });
  return dir;
}

function assertEnvelope(step, envelope, chain) {
  if (!envelope || envelope.ok !== true) {
    throw new Error(chain.id + " " + step + " failed: " + JSON.stringify(envelope && envelope.error ? envelope.error : envelope));
  }
}

function checkInstalled(chain, dir, envelope) {
  if (chain.runtime === "plugin") {
    const plugin = path.join(dir, "js", "plugins", "YAKUSHA_Translator.js");
    if (!fs.existsSync(plugin)) throw new Error(chain.id + " install did not write " + plugin);
    if (envelope.registered !== true) throw new Error(chain.id + " install did not register the plugin");
  } else if (chain.runtime === "translation") {
    const translation = path.join(dir, "game", "yakusha_translation.rpy");
    if (!fs.existsSync(translation)) throw new Error(chain.id + " install did not write " + translation);
    if (envelope.registered !== true) throw new Error(chain.id + " install did not register the translation file");
  } else if (chain.runtime === "inject") {
    const nativeDir = path.join(dir, "yakusha", "native");
    if (!fs.existsSync(path.join(nativeDir, "manifest.json"))) throw new Error(chain.id + " install did not write native/manifest.json");
    if (!envelope.native || envelope.native.removed === true) throw new Error(chain.id + " install did not report native components");
  } else if (chain.runtime === "patch") {
    if (!envelope.patch || !envelope.patch.archive) throw new Error(chain.id + " install did not report a patch archive");
    if (!(envelope.patch.entries > 0)) throw new Error(chain.id + " install wrote an empty patch");
    const archive = path.join(dir, "data", envelope.patch.archive);
    if (!fs.existsSync(archive)) throw new Error(chain.id + " install did not write " + archive);
    if (!fs.existsSync(path.join(dir, "yakusha", "krkr-patch.json"))) throw new Error(chain.id + " install did not write the patch manifest");
  }
}

function checkUninstalled(chain, dir, envelope, originalPlugins, originalArchive) {
  if (envelope.removed !== true) throw new Error(chain.id + " uninstall did not report removed:true");
  if (chain.runtime === "plugin") {
    const plugin = path.join(dir, "js", "plugins", "YAKUSHA_Translator.js");
    const pluginsFile = path.join(dir, "js", "plugins.js");
    if (fs.existsSync(plugin)) throw new Error(chain.id + " uninstall left the plugin file behind");
    if (envelope.restored !== true) throw new Error(chain.id + " uninstall did not restore js/plugins.js");
    if (originalPlugins && !fs.readFileSync(pluginsFile).equals(originalPlugins)) {
      throw new Error(chain.id + " uninstall did not restore js/plugins.js byte for byte");
    }
  } else if (chain.runtime === "translation") {
    const translation = path.join(dir, "game", "yakusha_translation.rpy");
    if (fs.existsSync(translation)) throw new Error(chain.id + " uninstall left the translation file behind");
  } else if (chain.runtime === "inject") {
    const nativeDir = path.join(dir, "yakusha", "native");
    if (fs.existsSync(nativeDir)) throw new Error(chain.id + " uninstall left yakusha/native behind");
  } else if (chain.runtime === "patch") {
    if (!envelope.patch || !envelope.patch.archive) throw new Error(chain.id + " uninstall did not report the patch archive");
    if (fs.existsSync(path.join(dir, "data", envelope.patch.archive))) throw new Error(chain.id + " uninstall left the patch archive behind");
    if (fs.existsSync(path.join(dir, "yakusha", "krkr-patch.json"))) throw new Error(chain.id + " uninstall left the patch manifest behind");
    if (originalArchive && !fs.readFileSync(path.join(dir, "data", "data.xp3")).equals(originalArchive)) {
      throw new Error(chain.id + " uninstall changed the original data.xp3 bytes");
    }
  }
}

async function runChain(cdp, chain, dir, logFile, artifacts, timeout) {
  const portable = ["renpy","rgss","krkr"].includes(chain.id);
  const slot={rgss:"Save1.rvdata",krkr:"savedata/data0.bmp",renpy:"game/saves/1-1-LT1.save"}[chain.id];
  if (portable) {
    fs.writeFileSync(path.join(dir,"Game.exe"),"offline test stub",{flag:"wx"});
    fs.mkdirSync(path.dirname(path.join(dir,slot)),{recursive:true});
    fs.writeFileSync(path.join(dir,slot),"original slot",{flag:"wx"});
  }
  await clickSelector(cdp, "#nav-overview");
  await waitFor(cdp, 'document.getElementById("page-overview").hidden === false', timeout, "overview before workflow");
  await clickSelector(cdp, "#nav-workflow");
  await waitFor(cdp, 'document.getElementById("page-workflow").hidden === false', timeout, "workflow page");
  await cdp.evaluate("currentDir = " + JSON.stringify(dir) + "; String(currentDir)");
  await cdp.evaluate('document.getElementById("source-lang").value = ' + JSON.stringify(chain.sourceLang) + '; document.getElementById("source-lang").value');
  const originalPlugins = chain.runtime === "plugin"
    ? fs.readFileSync(path.join(dir, "js", "plugins.js"))
    : null;
  const originalArchive = chain.runtime === "patch"
    ? fs.readFileSync(path.join(dir, "data", "data.xp3"))
    : null;
  const steps = [];
  const scan = await clickCommand(cdp, logFile, "[data-cmd=scan]", "scan", timeout);
  assertEnvelope("scan", scan, chain);
  if (scan.engine !== chain.engine) throw new Error(chain.id + " scan reported engine " + scan.engine);
  const launchUi = JSON.parse(await cdp.evaluate('JSON.stringify({ run: { hidden: document.getElementById("launch-run").hidden, disabled: document.getElementById("launch-run").disabled }, original: { hidden: document.getElementById("launch-original").hidden, disabled: document.getElementById("launch-original").disabled }, translated: { hidden: document.getElementById("launch-translated").hidden, disabled: document.getElementById("launch-translated").disabled, title: document.getElementById("launch-translated").title } })'));
  const localeUi = JSON.parse(await cdp.evaluate('JSON.stringify({ exists: !!document.getElementById("launch-locale"), hidden: document.getElementById("launch-locale-wrap")?.hidden ?? true, value: document.getElementById("launch-locale")?.value || "" })'));
  if (chain.engine === "rgss" || chain.engine === "mz" || chain.engine === "mv" || chain.engine === "renpy" || chain.engine === "krkr") {
    if (!localeUi.exists || localeUi.hidden || localeUi.value !== "native") throw new Error(chain.id + " locale selector is not visible with native default: " + JSON.stringify(localeUi));
  }
  if (chain.engine === "rgss") {
    if (launchUi.run.hidden !== true || launchUi.original.hidden !== false || launchUi.translated.hidden !== false) throw new Error(chain.id + " launch buttons do not show the RGSS original/translated pair");
    if (launchUi.translated.disabled !== true || launchUi.translated.title !== "The game has not been translated yet") throw new Error(chain.id + " translated launch button is not gated before translation");
  } else if (launchUi.run.hidden !== false || launchUi.original.hidden !== true || launchUi.translated.hidden !== true) {
    throw new Error(chain.id + " launch buttons do not show the single launch button");
  }
  const tier = await cdp.evaluate('document.getElementById("delivery-tier").textContent');
  if (tier !== chain.tier) throw new Error(chain.id + " delivery card shows " + JSON.stringify(tier) + ", expected " + chain.tier);
  const cardHidden = await cdp.evaluate('document.getElementById("delivery").hidden');
  if (cardHidden) throw new Error(chain.id + " delivery card is hidden after scan");
  const recentVisible = await cdp.evaluate(
    'document.getElementById("recent").hidden === false && document.getElementById("recent-list").children.length > 0',
  );
  if (!recentVisible) throw new Error(chain.id + " recent row did not record the scanned project");
  const screenshot = await capture(cdp, path.join(artifacts, chain.id + "-scan.png"));
  const stageAfterScan = await readStages(cdp);
  if (stageAfterScan !== "Now|Later|Later") throw new Error(chain.id + " stage band after scan is " + JSON.stringify(stageAfterScan));
  steps.push({ command: "scan", ok: scan.ok, engine: scan.engine, uniqueStrings: scan.uniqueStrings, deliveryTier: tier, stageBand: stageAfterScan, launchButtons: launchUi, locale: localeUi });

  const extract = await clickCommand(cdp, logFile, "[data-cmd=extract]", "extract", timeout);
  assertEnvelope("extract", extract, chain);
  if (!(extract.added > 0)) throw new Error(chain.id + " extract found no strings");
  const stageAfterExtract = await readStages(cdp);
  if (stageAfterExtract !== "Done|Now|Later") throw new Error(chain.id + " stage band after extract is " + JSON.stringify(stageAfterExtract));
  steps.push({ command: "extract", ok: extract.ok, added: extract.added, total: extract.total, stageBand: stageAfterExtract });

  const translate = await clickCommand(cdp, logFile, "[data-cmd=translate]", "translate", timeout);
  assertEnvelope("translate", translate, chain);
  const pending = translate.progress ? translate.progress.pending : undefined;
  if (!(translate.translated > 0) || pending !== 0) throw new Error(chain.id + " translate did not finish: " + JSON.stringify({ translated: translate.translated, pending }));
  steps.push({ command: "translate", ok: translate.ok, translated: translate.translated, total: translate.total, provider: translate.provider });

  const verify = await clickCommand(cdp, logFile, "[data-cmd=verify]", "verify", timeout);
  assertEnvelope("verify", verify, chain);
  steps.push({ command: "verify", ok: verify.ok, errors: verify.errors, warnings: verify.warnings });

  const install = await clickCommand(cdp, logFile, "[data-cmd=install]", "install", timeout);
  assertEnvelope("install", install, chain);
  checkInstalled(chain, dir, install);
  const restored = await cdp.evaluate('window.yakusha.projectState(currentDir, ui.engine)');
  if (!restored.installed) throw new Error(chain.id + " failed to detect installation: " + JSON.stringify(restored));
  steps.push({ command: "install", ok: install.ok, pluginPath: install.pluginPath });

  const uninstall = await clickCommand(cdp, logFile, "[data-cmd=uninstall]", "uninstall", timeout);
  assertEnvelope("uninstall", uninstall, chain);
  checkUninstalled(chain, dir, uninstall, originalPlugins, originalArchive);
  if (await cdp.evaluate('window.yakusha.projectState(currentDir, ui.engine).then(state => state.installed)')) {
    throw new Error(chain.id + " still reported installed after removal");
  }
  steps.push({ command: "uninstall", ok: uninstall.ok, removed: uninstall.removed, restored: uninstall.restored });

  const doctor = await clickCommand(cdp, logFile, "[data-cmd=doctor]", "doctor", timeout);
  assertEnvelope("doctor", doctor, chain);
  steps.push({ command: "doctor", ok: doctor.ok, verdict: doctor.verdict });

  await clickSelector(cdp, "#nav-overview");
  await sleep(300);
  const projectShot = await capture(cdp, path.join(artifacts, chain.id + "-project.png"));
  if (portable) {
    const wait=(expr,what)=>waitFor(cdp,expr,timeout,chain.id+" "+what);
    await wait('!playerView.busy() && !$("export-patch").hidden && !$("play-dual").hidden',"portable controls");
    await clickJs(cdp,"#export-patch");
    await wait('$("player-confirm").open && !$("delta-row").hidden && $("confirm-info").textContent.includes("YakushaPatch")',"delta choice");
    await clickJs(cdp,"#delta-mode");
    await wait('$("confirm-info").textContent.includes("YakushaUpdate") && $("confirm-yes").textContent.includes("ZIP")',"delta preview");
    await cdp.evaluate('$("player-confirm").close("cancel")');
    await wait('!playerView.busy()',"cancel delta ZIP");
    const out=path.join(artifacts,chain.id+"-patch.zip");
    const exported=await cdp.evaluate('run("export",[currentDir],{format:"patch",exe:"Game.exe",out:'+JSON.stringify(out)+'})');
    if (!exported.ok || exported.bytes!==fs.statSync(out).size) throw Error("Portable ZIP failed "+exported.error?.message);
    await clickJs(cdp,"#play-dual");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("YakushaPatch")',"install pair");
    await clickJs(cdp,"#confirm-yes");
    await wait('!playerView.busy() && ui.shared?.external && !$("play-original").hidden && !$("desktop-shortcut").hidden',"dual launch controls");
    await wait('ui.saves?.slots===1 && !$("backup-saves").hidden && !$("open-backups").hidden',"local save controls");
    const parent=path.join(dir,"yakusha","save-backups");
    if (fs.readdirSync(parent).length!==1) throw Error("First install should back up once");
    await clickJs(cdp,"#backup-saves");
    await wait('!$("backup-saves").disabled',"manual save backup");
    const copies=fs.readdirSync(parent);
    if (copies.length!==2 || copies.some(name=>fs.readFileSync(path.join(parent,name,slot),"utf8")!=="original slot")) throw Error("Save backup mismatch");
    await capture(cdp,path.join(artifacts,chain.id+"-pair.png"));
    await clickJs(cdp,"#play-restore");
    await wait('$("player-confirm").open',"uninstall launchers");
    await clickJs(cdp,"#confirm-yes");
    await wait('!playerView.busy() && !ui.installed && !ui.shared && $("desktop-shortcut").hidden',"restore standard mode");
    if (fs.existsSync(path.join(dir,"YakushaPatch"))) throw Error("Launcher archive failed");
    if (fs.readFileSync(path.join(dir,slot),"utf8")!=="original slot") throw Error("Uninstall changed save");
    steps.push({command:"portable",ok:true,bytes:exported.bytes,backups:copies.length});
  }
  await clickSelector(cdp, "#nav-workflow");
  steps.push({ screenshot: projectShot });

  return { engine: chain.engine, runtime: chain.runtime, deliveryTier: tier, steps, screenshot };
}

async function readStages(cdp) {
  return cdp.evaluate('["stage-prepare-status", "stage-translate-status", "stage-deliver-status"].map((id) => document.getElementById(id).textContent).join("|")');
}

async function setLanguage(cdp, lang, timeout) {
  await cdp.evaluate('(() => { const select = document.getElementById("ui-language"); select.value = "' + lang + '"; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()');
  await waitFor(cdp, 'document.getElementById("ui-language").value === "' + lang + '"', timeout, "language " + lang);
}

async function checkLanguage(cdp, artifacts, timeout) {
  const initial = await cdp.evaluate('document.documentElement.lang');
  await setLanguage(cdp, "zh", timeout);
  await waitFor(cdp, 'document.querySelector("[data-i18n=\'topnav.workspace\']").textContent === "我的游戏"', timeout, "Chinese nav");
  const nav = await cdp.evaluate('document.querySelector("[data-i18n=\'topnav.workspace\']").textContent');
  const stages = await readStages(cdp);
  if (!/完成|当前|下一步|稍后/.test(stages)) throw new Error("Chinese stage band is " + JSON.stringify(stages));
  const shot = await capture(cdp, path.join(artifacts, "language-zh.png"));
  await setLanguage(cdp, "en", timeout);
  return { initial, chineseNav: nav, chineseStages: stages, screenshot: shot };
}

async function checkNavigation(cdp, shots, timeout) {
  const checks = [];
  for (const width of [980, 1180, 1440]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height:760, deviceScaleFactor:1, mobile:false });
    for (const lang of ["zh", "en"]) {
      await setLanguage(cdp, lang, timeout);
      const bounds = () => cdp.evaluate(`Array.from(document.querySelectorAll("#top-nav button"), (el) => {
        const r = el.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height];
      }).flat()`);
      const initial = await bounds();
      let drift = 0;
      for (const page of ["settings","monitor","dictionary","workflow","overview"]) {
        await clickSelector(cdp, "#nav-" + page);
        await waitFor(cdp, 'document.body.dataset.page === ' + JSON.stringify(page), timeout, page);
        if (page === "settings") {
          await clickSelector(cdp, "#rail-toggle");
          const folded = await bounds();
          drift = Math.max(drift, ...folded.map((n, i) => Math.abs(n - initial[i])));
          await clickSelector(cdp, "#rail-toggle");
          const offset = await cdp.evaluate('($("workspace").scrollTo({top:100, behavior:"instant"}), $("workspace").scrollTop)');
          for (const [key, target] of [["Home","overview"],["ArrowRight","workflow"],["End","settings"]]) {
            await cdp.evaluate('document.querySelector("#top-nav .is-active").dispatchEvent(new KeyboardEvent("keydown", {key:"' + key + '"}))');
            await waitFor(cdp, 'document.activeElement.id === "nav-' + target + '" && document.body.dataset.page === "' + target + '"', timeout, key);
          }
          if (!offset || await cdp.evaluate('$("workspace").scrollTop') !== offset) throw new Error("scroll not restored");
        }
        const current = await bounds();
        drift = Math.max(drift, ...current.map((n, i) => Math.abs(n - initial[i])));
        if (page === "settings" && width === 980 && lang === "zh") {
          await capture(cdp, path.join(shots, "settings-compact.png"));
        }
      }
      checks.push({ width, lang, drift });
    }
  }
  return checks;
}

async function checkPages(cdp, artifacts, timeout) {
  const order = ["overview", "workflow", "dictionary", "settings", "overview"];
  const seen = [];
  const screenshots = {};
  for (const page of order) {
    await clickSelector(cdp, "#nav-" + page);
    await waitFor(cdp, 'document.getElementById("page-' + page + '").hidden === false', timeout, "page " + page);
    seen.push(page);
    if (!screenshots[page]) screenshots[page] = await capture(cdp, path.join(artifacts, "page-" + page + ".png"));
  }
  return { order: seen, screenshots };
}

async function checkRailCollapse(cdp, artifacts, timeout) {
  await clickSelector(cdp, "#nav-dictionary");
  await clickSelector(cdp, "#rail-toggle");
  await waitFor(cdp, 'document.body.classList.contains("rail-collapsed") === true', timeout, "rail collapse");
  const width = await cdp.evaluate('getComputedStyle(document.querySelector(".app-shell")).gridTemplateColumns');
  const icon = await cdp.evaluate('document.getElementById("rail-toggle-icon").textContent');
  if (!width.startsWith("76px")) throw new Error("collapsed rail width is " + JSON.stringify(width));
  if (icon !== "»") throw new Error("collapsed rail glyph is " + JSON.stringify(icon));
  const shot = await capture(cdp, path.join(artifacts, "rail-collapsed.png"));
  await clickSelector(cdp, "#rail-toggle");
  await waitFor(cdp, 'document.body.classList.contains("rail-collapsed") === false', timeout, "rail expand");
  return { width, icon, screenshot: shot };
}

async function checkLogDock(cdp, artifacts, timeout) {
  await clickSelector(cdp, "#log-toggle");
  await waitFor(cdp, 'document.getElementById("log-dock").hidden === false', timeout, "log dock");
  await waitFor(cdp, 'document.getElementById("log-lines").children.length > 0', timeout, "log lines");
  const lines = await cdp.evaluate('document.getElementById("log-lines").children.length');
  const shot = await capture(cdp, path.join(artifacts, "log-dock.png"));
  await clickSelector(cdp, "#log-close");
  await waitFor(cdp, 'document.getElementById("log-dock").hidden === true', timeout, "log dock close");
  return { lines, screenshot: shot };
}

async function checkConfigForm(cdp, logFile, artifacts, timeout) {
  await clickSelector(cdp, "#nav-settings");
  await clickSelector(cdp, "#tab-service");
  await clickCommand(cdp, logFile, "[data-cmd=config]", "config", timeout);
  await waitFor(cdp, 'document.getElementById("config-provider").value === "mock"', timeout, "config load");
  await cdp.evaluate('(() => { document.getElementById("config-provider").value = "mock"; document.getElementById("config-api-format").value = "responses"; document.getElementById("config-base-url").value = "http://127.0.0.1:9/v1"; return true; })()');
  await clickSelector(cdp, "#config-query-models");
  await waitFor(cdp, 'document.getElementById("config-model-list").hidden === false && document.getElementById("config-model-list").children.length > 0', timeout, "model list");
  const firstModel = await cdp.evaluate('document.getElementById("config-model-list").children[0].textContent');
  await clickSelector(cdp, "#config-model-list .model-option:first-child");
  const selectedModel = await cdp.evaluate('document.getElementById("config-model").value');
  const modelStatus = await cdp.evaluate('document.getElementById("config-model-status").textContent');
  if (selectedModel !== firstModel) throw new Error("clicking a model row did not select it: " + JSON.stringify({ firstModel, selectedModel }));
  if (!modelStatus.startsWith("Selected ")) throw new Error("model selection status is " + JSON.stringify(modelStatus));
  await cdp.evaluate('(() => { document.getElementById("config-model").value = "demo-model"; return true; })()');
  await clickSelector(cdp, "#config-save");
  await waitFor(cdp, 'document.getElementById("config-state").textContent === "Service saved"', timeout, "config save");
  const saved = await cdp.evaluate('window.yakusha.run("config", ["list"], {}, 0, false)');
  if (!saved || saved.ok !== true) throw new Error("config list failed after save");
  if (!saved.values.model || saved.values.model.value !== "demo-model") throw new Error("config save did not persist model");
  if (!saved.values.baseUrl || saved.values.baseUrl.value !== "http://127.0.0.1:9/v1") throw new Error("config save did not persist baseUrl");
  if (!saved.values.apiFormat || saved.values.apiFormat.value !== "responses") throw new Error("config save did not persist apiFormat");
  const savedShot = await capture(cdp, path.join(artifacts, "settings-saved.png"));
  await clickSelector(cdp, "#config-clear");
  await waitFor(cdp, 'document.getElementById("config-state").textContent === "Service cleared"', timeout, "config clear");
  const cleared = await cdp.evaluate('window.yakusha.run("config", ["list"], {}, 0, false)');
  if (!cleared || cleared.ok !== true) throw new Error("config list failed after clear");
  if (cleared.values.provider && cleared.values.provider.value) throw new Error("config clear left a provider behind");
  const clearedUi = await cdp.evaluate('JSON.stringify({ provider: document.getElementById("config-provider").value, banner: document.getElementById("service-banner").hidden, summary: document.getElementById("config-summary").textContent })');
  const clearedState = JSON.parse(clearedUi);
  if (clearedState.provider !== "") throw new Error("config clear did not blank the provider field");
  if (clearedState.banner !== false) throw new Error("config clear did not show the service banner");
  if (!clearedState.summary.startsWith("No service configured")) throw new Error("config clear summary is " + JSON.stringify(clearedState.summary));
  await cdp.evaluate('(() => { document.getElementById("config-provider").value = "mock"; return true; })()');
  await clickSelector(cdp, "#config-save");
  await waitFor(cdp, 'document.getElementById("config-state").textContent === "Service saved"', timeout, "config restore");
  return { savedScreenshot: savedShot, model: "demo-model", baseUrl: "http://127.0.0.1:9/v1", apiFormat: "responses", fetchedModels: [firstModel] };
}

async function checkMenuOcr(cdp, games) {
  const source = "graphic/title_bt_newgame.png";
  const {root} = writeKrkrProject(games, {name:"ocr",archives:[{archiveName:"data.xp3", files:[
    {name:"scenario/main.ks",data:Buffer.from("こんにちは\n")},
    {name:source,data:encodePngRgba(menuStripFixture())},
  ]}]});
  let requests = 0;
  const server = http.createServer((req,res) => {
    requests++;
    req.resume();
    res.setHeader("Content-Type","application/json");
    res.end(JSON.stringify({text:"ニューゲーム",confidence:95}));
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  try {
    const invoke = (cmd,flags={}) => cdp.evaluate(`window.yakusha.run("${cmd}",[${JSON.stringify(root)}],${JSON.stringify(flags)},0,false)`);
    if (!(await invoke("extract")).ok) throw Error("OCR fixture extraction failed");
    const result = await invoke("translate",{provider:"mock","translation-mode":"ocr","ocr-scope":"menu",
      "ocr-provider":"remote","ocr-url":"http://127.0.0.1:"+server.address().port+"/ocr"});
    if (requests!==1 || result.ocr?.generatedStates!==3) throw Error("OCR worker failed: "+JSON.stringify(result.ocr || result.error));
    const preview = await cdp.evaluate(`window.yakusha.loadOcrImage(${JSON.stringify(root)},"${source}","新的游戏")`);
    if (!preview?.ok || !preview.dataUrl?.startsWith("data:image/png")) throw Error("button preview unavailable");
    if (!(await invoke("install")).ok || !(await invoke("uninstall")).ok) throw Error("OCR fixture install or rollback failed");
    return {requests, states:result.ocr.generatedStates, preview:true, rollback:true};
  } finally { server.close(); }
}

async function checkLocaleLauncherConfig(cdp) {
  const configured = "C:\\Locale Emulator\\LEProc.exe";
  const result = await cdp.evaluate(`(() => {
    localStorage.setItem("yakusha.locale-emulator-path", ${JSON.stringify(configured)});
    renderLocaleLauncher();
    return { value: $("locale-path-input")?.value || "", status: $("locale-path-state")?.textContent || "" };
  })()`);
  if (result.value !== configured || !result.status) throw new Error("Locale Emulator settings did not retain the selected path");
  await cdp.evaluate('localStorage.removeItem("yakusha.locale-emulator-path"); renderLocaleLauncher();');
  return { saved: true, restored: (await cdp.evaluate('$("locale-path-input")?.value || ""')) === "" };
}

async function checkQuality(cdp, logFile, artifacts, timeout) {
  await clickJs(cdp, "#nav-dictionary");
  await waitFor(cdp, 'document.getElementById("page-dictionary").hidden === false', timeout, "dictionary page");
  await clickJs(cdp, "#dict-load");
  await waitFor(cdp, 'document.getElementById("dict-table-body").children.length > 0', timeout, "dictionary rows");
  const total = await cdp.evaluate('document.getElementById("dict-stat-total").textContent');
  const firstRow = await cdp.evaluate('document.getElementById("dict-table-body").children[0].textContent');
  await clickJs(cdp, "#dict-table-body .table-row");
  const detail = JSON.parse(await cdp.evaluate('JSON.stringify({ source: document.getElementById("dict-selected-source").textContent, text: document.getElementById("dict-text").value, saveHidden: document.getElementById("dict-save").hidden })'));
  if (!detail.source || detail.saveHidden) throw new Error("dictionary detail did not open for editing: " + JSON.stringify(detail));
  const dictionaryShot = await capture(cdp, path.join(artifacts, "quality-dictionary.png"));
  await clickJs(cdp, "#nav-workflow");
  const beforeVerify = countResults(logFile, "verify");
  await clickJs(cdp, "[data-cmd=verify]");
  await waitForRunResult(logFile, "verify", beforeVerify, timeout);
  await clickJs(cdp, "#nav-dictionary");
  await waitFor(cdp, 'document.getElementById("page-dictionary").hidden === false && document.getElementById("verify-panel").hidden === false', timeout, "verify panel");
  const verify = JSON.parse(await cdp.evaluate('JSON.stringify({ summary: document.getElementById("verify-summary").textContent, problems: document.getElementById("verify-problems").children.length, empty: document.getElementById("verify-empty").hidden })'));
  if (!/errors/.test(verify.summary) || verify.problems < 1) throw new Error("verify panel is empty: " + JSON.stringify(verify));
  await clickJs(cdp, "#verify-problems .problem-row");
  const jumped = await cdp.evaluate('document.getElementById("dict-selected-source").textContent');
  if (!jumped) throw new Error("clicking a verify problem did not select its dictionary entry");
  const verifyShot = await capture(cdp, path.join(artifacts, "quality-verify.png"));
  await clickJs(cdp, "#nav-settings");
  await clickJs(cdp, "#tab-glossary");
  await waitFor(cdp, 'document.getElementById("settings-glossary").hidden === false', timeout, "glossary tab");
  await cdp.evaluate('(() => { document.getElementById("glossary-source").value = "HP"; document.getElementById("glossary-target").value = "Health"; return true; })()');
  await clickJs(cdp, "#glossary-add");
  await waitFor(cdp, 'document.getElementById("glossary-table-body").children.length === 1', timeout, "glossary row");
  await clickJs(cdp, "#glossary-save");
  await waitFor(cdp, 'document.getElementById("glossary-state").textContent === "Glossary saved"', timeout, "glossary save");
  const glossary = JSON.parse(await cdp.evaluate('JSON.stringify({ count: document.getElementById("glossary-count").textContent, file: document.getElementById("glossary-file").textContent, state: document.getElementById("glossary-state").textContent })'));
  const glossaryShot = await capture(cdp, path.join(artifacts, "quality-glossary.png"));
  await clickJs(cdp, "#tab-service");
  await clickJs(cdp, "#config-test");
  await waitFor(cdp, 'document.getElementById("settings-status-reply").textContent !== "Test the connection to see a reply."', timeout, "provider reply");
  const probe = JSON.parse(await cdp.evaluate('JSON.stringify({ reply: document.getElementById("settings-status-reply").textContent, roundtrip: document.getElementById("settings-status-roundtrip").textContent })'));
  if (!probe.reply || !/ms/.test(probe.roundtrip)) throw new Error("provider probe did not report a reply: " + JSON.stringify(probe));
  return { total, firstRow, detail, verify, jumped, glossary, probe, screenshots: { dictionary: dictionaryShot, verify: verifyShot, glossary: glossaryShot } };
}

/** Use only the private fixture prepared under this run's artifact directory. */
async function checkMemory(cdp, root, shots, timeout) {
  const wait = (expr,label)=>waitFor(cdp,expr,timeout,label);
  const click = selector=>clickJs(cdp,selector);
  const file = path.join(root,"yakusha","dictionary.json");
  await setLanguage(cdp,"zh",timeout);
  await cdp.evaluate('run("scan",['+JSON.stringify(root)+'])');
  await wait('ui.extracted && !playerView.busy()', "memory baseline");
  const data = JSON.parse(fs.readFileSync(file,"utf8"));
  data.retired = {
    "アリア":{text:"艾莉雅",contexts:[]},
    "アリ":{text:"小雅",contexts:[]},
    "プロフィール":{text:"历史介绍",contexts:[]},
  };
  data.entries["プロフィール"].text="当前介绍";
  data.entries["プロフィール"].origin="manual";
  data.entries["旧台詞"]={text:"旧台词",contexts:[]};
  const gap = Object.keys(data.entries).find(key=>!data.retired[key] && key!=="旧台詞");
  delete data.entries[gap];
  fs.writeFileSync(file,JSON.stringify(data));
  await cdp.evaluate('run("extract")');
  await wait('!playerView.busy() && $("play-action").dataset.action==="update"', "update shortcut");
  const before = fs.readFileSync(file,"utf8");
  await click("#play-action");
  await wait('$("memory-dialog").open && !$("memory-apply").disabled', "memory preview");
  await cdp.evaluate('$("memory-filter").value="reuse"; $("memory-filter").dispatchEvent(new Event("change"))');
  await wait('$("memory-list").querySelectorAll("input").length===2', "two reusable entries");
  await click("#memory-list input");
  await cdp.evaluate('$("memory-filter").value=""; $("memory-filter").dispatchEvent(new Event("change"))');
  await capture(cdp,path.join(shots,"memory.png"));
  await click("#memory-apply");
  await wait('!$("memory-dialog").open', "apply memory");
  const saved = JSON.parse(fs.readFileSync(file,"utf8"));
  if (Object.values(saved.entries).filter(e=>e.origin?.startsWith("memory:")).length!==1 ||
      saved.entries["プロフィール"].text!=="当前介绍" || !saved.retired["旧台詞"] || saved.entries["旧台詞"]) {
    throw new Error("memory selection or protection failed");
  }
  await click("#nav-monitor");
  await wait('document.querySelector(".mon-grid")?.innerText.includes("复用率")', "memory metrics");
  await click("#nav-dictionary");
  await click("#dict-filter-pending");
  await cdp.evaluate('$("pending-reason").value="incremental"; $("pending-reason").dispatchEvent(new Event("change"))');
  await wait('visibleDictionaryEntries().length===1 && visibleDictionaryEntries()[0].key==='+JSON.stringify(gap),"only new source selected");
  await cdp.evaluate('setDictionaryFilter("all")');
  await click("#dict-memory");
  await wait('!$("memory-undo").hidden && !$("memory-undo").disabled', "memory undo");
  await click("#memory-undo");
  await click("#memory-undo");
  await wait('!$("memory-dialog").open', "undo memory");
  if (fs.readFileSync(file,"utf8")!==before) throw new Error("memory undo did not restore exact bytes");
  return {reused:1,excluded:1,protected:1,archived:1,monitor:true,undo:true};
}

async function checkBundledMv(cdp, games, timeout) {
  const game = path.join(games, "BundledMV");
  const root = path.join(game, "www");
  const page = '<html><script src="js/game.js"></script></html>';
  fs.mkdirSync(path.join(root,"js"),{recursive:true});
  fs.mkdirSync(path.join(root,"data"));
  fs.writeFileSync(path.join(root,"index.html"),page);
  fs.writeFileSync(path.join(root,"js/game.js"),'Utils.RPGMAKER_NAME="MV";Utils.RPGMAKER_VERSION="1.6.1";' +
    'DataManager.loadDataFile=function(){};DataManager.onLoad=function(){};' +
    'Window_TitleCommand.prototype.makeCommandList=function(){this.addCommand("Start","newGame")}');
  fs.writeFileSync(path.join(root,"data/System.json"),'{"locale":"en_US","gameTitle":"Example"}');
  fs.writeFileSync(path.join(root,"data/Actors.fishwife"),"NoOwrgNgNgNA3gIgJYBMBEAuAjAGgEQB2AhgLYCmARAFwBEAygMYD2ArgC4BEAvgLpA");
  await cdp.evaluate('showPage("overview");void run("scan",['+JSON.stringify(game)+'])');
  await waitFor(cdp,'ui.engine==="mv" && ui.extracted && !playerView.busy() && sourceLang()==="en"',timeout,"bundled MV language");
  const file = path.join(root,"yakusha/dictionary.json");
  const data = JSON.parse(fs.readFileSync(file,"utf8"));
  if (!data.entries.Scout || !data.entries.Start) throw new Error("bundled MV caption or actor missing");
  data.entries.Scout.text = "侦察员";
  data.entries.Start.text = "开始";
  fs.writeFileSync(file,JSON.stringify(data));
  for (const command of ["install","uninstall"]) {
    await cdp.evaluate('void run("'+command+'")');
    await waitFor(cdp,'$("player-confirm").open && $("confirm-info").textContent.includes("index.html")',timeout,"bundled MV "+command);
    await clickJs(cdp,"#confirm-yes");
    await waitFor(cdp,'!playerView.busy() && ui.installed === '+(command==="install"),timeout,"bundled MV "+command+" finished");
    const actual = fs.readFileSync(path.join(root,"index.html"),"utf8");
    if (command === "install" ? !actual.includes("YAKUSHA_Translator.js") : actual !== page) {
      throw new Error("bundled MV entry mismatch at "+command);
    }
  }
  return {language:"en", compressed:true, installed:true, restored:true};
}

async function checkRenpySource(cdp, games, shots, timeout) {
  const root = path.join(games, "JapanesePack");
  fs.cpSync(path.join(ROOT,"test/fixtures/renpy-extract/rpy"),root,{recursive:true});
  const pack = path.join(root,"game","tl","japanese");
  fs.mkdirSync(pack,{recursive:true});
  fs.writeFileSync(path.join(pack,"screens.rpy"),'translate japanese strings:\n    old "Load"\n    new "ロード"\n');
  await setLanguage(cdp,"zh",timeout);
  const scan = 'run("scan",['+JSON.stringify(root)+'])';
  await cdp.evaluate('showPage("overview"); void '+scan);
  const dialog = '$("renpy-source").open';
  await waitFor(cdp,dialog,timeout,"Japanese pack chooser");
  await capture(cdp,path.join(shots,"renpy-source.png"));
  await clickJs(cdp,'#renpy-source button[value=cancel]');
  const file = path.join(root,"yakusha","dictionary.json");
  await waitFor(cdp,'!$("renpy-source").open && !playerView.busy()',timeout,"cancel pack selection");
  if (fs.existsSync(file)) throw Error("Cancelled selection created a dictionary");
  await clickJs(cdp,"#play-action");
  await waitFor(cdp,dialog,timeout,"retry Japanese source selection");
  await clickJs(cdp,'#renpy-source button[value=japanese]');
  await waitFor(cdp,'ui.extracted && ui.total === 1 && sourceLang() === "ja" && !playerView.busy()',timeout,"Japanese extraction");
  const data = JSON.parse(fs.readFileSync(file,"utf8"));
  if (data.renpySource !== "japanese" || !data.entries["ロード"]) throw Error("Wrong Japanese pack contents");
  await cdp.evaluate(scan+'.then(r=>r.ok)');
  await waitFor(cdp,'ui.total === 1 && !playerView.busy() && !$("renpy-source").open',timeout,"rescan remembers pack");
  return true;
}

async function checkLargeDictionary(cdp, root, shots, timeout) {
  const file = path.join(root, "yakusha", "dictionary.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const entries = {};
  for (let i = 0; i < 40002; i++) {
    const id = String(i).padStart(5, "0");
    entries["台詞 " + id] = { text: (i >= 39901 ? "かな" : "台词") + id, contexts: ["Map001"] };
  }
  fs.writeFileSync(file, JSON.stringify({ format: "yakusha/1", entries }));
  await setLanguage(cdp, "zh", timeout);
  await cdp.evaluate('showProjectRoot(' + JSON.stringify(root) + ', "Quality"); showPage("dictionary")');
  await clickJs(cdp, "#dict-load");
  await waitFor(cdp, '$("dict-table-body").children.length === 100 && $("dict-page").max === "401"', timeout, "large dictionary");
  await clickJs(cdp, "#dict-approve");
  await waitFor(cdp, '$("dict-count-approved").textContent === "1"', timeout, "review approval");
  await clickJs(cdp, "#dict-select-all");
  await clickJs(cdp, "#dict-bulk-clear");
  await clickJs(cdp, "#dict-cancel");
  await cdp.evaluate('$("dict-page").value = "401"; $("dict-page").dispatchEvent(new Event("change"))');
  await waitFor(cdp, '$("dict-table-body").children.length === 2 && !$("dict-select-all").checked', timeout, "last page");
  await clickJs(cdp, "#dict-table-body .table-row");
  await clickJs(cdp, "#dict-mark");
  await waitFor(cdp, '$("dict-count-marked").textContent === "1"', timeout, "manual mark");
  await cdp.evaluate('run("verify").then(result => result.ok)');
  await waitFor(cdp, '!$("verify-pager").hidden', timeout, "multiple pages of findings");
  await clickJs(cdp, "#verify-next");
  await clickJs(cdp, "#verify-problems .problem-row");
  await waitFor(cdp, 'Number($("dict-page").value) >= 400', timeout, "jump to finding");
  const screenshot = await capture(cdp, path.join(shots, "large-dictionary.png"));
  await cdp.evaluate('$("dict-page").value = "401"; $("dict-page").dispatchEvent(new Event("change"))');
  await clickJs(cdp, "#dict-select-all");
  await clickJs(cdp, "#dict-bulk-clear");
  await clickJs(cdp, "#dict-confirm-clear");
  await waitFor(cdp, '$("dict-stat-pending").textContent === "2" && !$("verify-stale").hidden', timeout, "confirmed clear");
  const after = JSON.parse(fs.readFileSync(file, "utf8")).entries;
  if (!after["台詞 00000"].review?.startsWith("approved:") || after["台詞 40000"].review !== "marked" ||
      Object.keys(entries).some((key, i) => after[key].text !== (i >= 40000 ? "" : entries[key].text))) {
    throw new Error("unexpected changes outside the selected translations or lost review status");
  }
  after["アリス"] = {text:"莉娜",contexts:["Actors.json:name"]};
  after["アリスの手紙"] = {text:"莉娜的信",contexts:["Map001.json:401"]};
  after["アリスの友達"] = {text:"アリスの友達",contexts:["Map001.json:402"]};
  after["別の人"] = {text:"莉娜的朋友",contexts:[]};
  fs.writeFileSync(file, JSON.stringify({format:"yakusha/1",entries:after}));
  const original = fs.readFileSync(file,"utf8");
  const click = selector => clickJs(cdp, selector);
  await click("#nav-settings");
  await click("#tab-glossary");
  await click("#terms-scan");
  await waitFor(cdp, '$("terms-dialog").open && $("terms-list").textContent.includes("アリス")',timeout,"source terms");
  await click("#terms-list button");
  await cdp.evaluate('$("terms-after").value = "丽娜"');
  await click("#terms-submit");
  await waitFor(cdp, '$("terms-list").querySelectorAll("input:checked").length === 2',timeout,"two offline matches");
  await capture(cdp,path.join(shots,"term-preview.png"));
  await click("#terms-submit");
  await waitFor(cdp, '!$("terms-dialog").open && !$("terms-undo").hidden && $("glossary-state").textContent.includes("2")',timeout,"saved rename");
  const changed = JSON.parse(fs.readFileSync(file,"utf8")).entries;
  if (changed["アリスの手紙"].text !== "丽娜的信" || changed["別の人"].text !== "莉娜的朋友") throw new Error("offline rename escaped its source");
  await click("#terms-undo");
  await waitFor(cdp, '$("terms-undo").hidden && $("glossary-state").textContent.includes("已恢复")', timeout,"undo rename");
  if (fs.readFileSync(file,"utf8") !== original) throw new Error("undo did not restore exact dictionary");
  await click("#role-cards");
  await waitFor(cdp, '$("quality-review-dialog").open && $("quality-review-list").textContent.includes("アリス")', timeout, "role cards");
  const roleCardText = await cdp.evaluate('$("quality-review-list").textContent');
  await click("#quality-review-close");
  await click("#context-review");
  await waitFor(cdp, '$("quality-review-dialog").open && $("quality-review-list").textContent.includes("アリスの友達")', timeout, "context review");
  const contextReviewText = await cdp.evaluate('$("quality-review-list").textContent');
  await click("#quality-review-close");
  await checkDialogue(cdp,file,shots,timeout);
  return { total: 40002, pages: 401, cleared: 2, renamed:2, undo:true, roleCards:roleCardText.includes("アリス"), contextReview:contextReviewText.includes("アリスの友達"), dialogue:true, screenshot };
}

async function checkDialogue(cdp,file,shots,timeout) {
  const click = selector => clickJs(cdp,selector);
  const wait = (condition,name) => waitFor(cdp,condition,timeout,name);
  const loc = (i,p=0) => "Map001.json#/events/1/pages/0/list/"+i+"/parameters/"+p;
  const line = (text,...indices)=>({text,contexts:["Map001.json:401"],engine:"mz",locator:indices.map(i=>loc(i))});
  const entries = {
    "ミナ":{text:"米娜",contexts:["Map001.json:101"],locator:[loc(1,4)]},
    "はい。":line("好的。",10,2),
    "先生、待って！":line("等等！",3),
    "明日も来ますか？":line("明天还来吗？",4),
  };
  for (let i=0;i<21;i++) entries["手紙 "+i] = line("信件 "+i,20+i);
  fs.writeFileSync(file,JSON.stringify({format:"yakusha/1",entries}));
  await click("#nav-dictionary");
  await cdp.evaluate('loadDictionary("はい。").then(()=>true)');
  await cdp.evaluate('$("dict-text").value="draft"; $("dict-dialogue").click()');
  if (await cdp.evaluate('$("scene-dialog").open || $("dict-text").value!=="draft"')) throw Error("scene review lost unsaved text");
  await cdp.evaluate('$("dict-text").value="好的。"');
  await click("#dict-dialogue");
  await wait('$("scene-dialog").open && document.querySelectorAll(".scene-row").length===20',"scene page");
  await cdp.evaluate('$("scene-search").value="地图 1 · 事件 1 · 第 1 页"; $("scene-search").dispatchEvent(new Event("input"))');
  await wait('document.querySelectorAll(".scene-row").length===20 && document.querySelector("#scene-list h3").title.includes("Map001.json")',"readable scene locations");
  await cdp.evaluate('$("scene-search").value=""; $("scene-search").dispatchEvent(new Event("input"))');
  await click("#scene-next");
  await wait('document.querySelectorAll(".scene-row").length===5',"next scene page");
  await cdp.evaluate('$("scene-filter").value="issues"; $("scene-filter").dispatchEvent(new Event("change"))');
  await wait('document.querySelectorAll(".scene-row").length===1 && $("scene-list").textContent.includes("核对称谓")',"address cue");
  await click(".scene-near");
  await wait('document.querySelectorAll(".scene-row").length===3 && document.querySelector(".scene-row strong").textContent.startsWith("#2 · ミナ")',"scene order and speaker");
  await capture(cdp,path.join(shots,"dialogue.png"));
  await click(".scene-back");
  await cdp.evaluate('$("scene-filter").value="uses"; $("scene-filter").dispatchEvent(new Event("change"))');
  await wait('document.querySelectorAll(".scene-row").length===2',"shared dialogue");
  await click(".scene-edit");
  await cdp.evaluate('document.querySelector(".scene-row textarea").value="是的。"');
  await click(".scene-save");
  await wait('!$("scene-close").disabled && $("scene-list").textContent.includes("是的。")',"local translation");
  const saved = JSON.parse(fs.readFileSync(file,"utf8")).entries["はい。"];
  if (saved.text!=="好的。" || saved.sceneText[loc(2)]!=="是的。" || Object.keys(saved.sceneText).length!==1) throw Error("scene edit scope");
  await click(".scene-edit");
  await click(".scene-reset");
  await wait('!$("scene-close").disabled && !$("scene-list").textContent.includes("是的。")',"restore shared translation");
  if (JSON.parse(fs.readFileSync(file,"utf8")).entries["はい。"].sceneText) throw Error("scene reset");
  await click(".scene-common");
  await wait('!$("scene-dialog").open && $("dict-selected-source").textContent==="はい。" && $("dict-text").value==="好的。"',"jump to shared line");
}

// No external accounts or billed calls. Exercise the real HTTP adapter, worker,
// game files, modal confirmations and saved service configuration on loopback.
// Explicit opt-in only. Two billable requests, using synthetic text in a disposable game.
async function checkDeepSeek(cdp, root, shots, timeout) {
  const wait = (expr, name) => waitFor(cdp, expr, timeout, name);
  const click = selector => clickJs(cdp, selector);
  await setLanguage(cdp, "zh", timeout);
  await click("#nav-settings");
  await click("#tab-service");
  await click("#deepseek-preset");
  await click("#config-save");
  await wait('configStateKey === "service.state.saved"', "saved service");
  await wait('$("config-base-url").value === "https://api.deepseek.com" && $("config-model").value === "deepseek-flash" && !$("key-use").checked', "official endpoint");
  await click("#config-query-models");
  await wait('$("config-model-list").textContent.includes("deepseek-flash")', "authenticated model list");
  await click("#config-test");
  await wait('["ready","error"].includes(settingsStatusState.kind)', "service probe");
  const probe = await cdp.evaluate('({...settingsStatusState})');
  if (probe.kind !== "ready" || !probe.reply.includes("天")) throw new Error("sample probe failed");
  await capture(cdp, path.join(shots, "service.png"));
  await click("#nav-overview");
  await cdp.evaluate('run("scan", [' + JSON.stringify(root) + '])');
  await wait('ui.extracted && !playerView.busy()', "automatic extraction");
  const file = path.join(root, "yakusha", "dictionary.json");
  const keys = ["おはようございます。","ここで少し休みましょう。"];
  const entries = Object.fromEntries(keys.map(key => [key, {text:"", contexts:[]}]));
  fs.writeFileSync(file, JSON.stringify({format:"yakusha/1", entries}));
  await cdp.evaluate("loadDictionary().then(() => true)");
  await wait('ui.pending === 2', "two synthetic entries");
  await click("#play-action");
  await wait('$("player-confirm").open', "translation confirmation");
  await click("#confirm-yes");
  await wait('!playerView.busy() && ui.verified && ui.pending === 0', "translation and automatic check");
  const saved = JSON.parse(fs.readFileSync(file, "utf8")).entries;
  const translations = keys.map(key => saved[key].text);
  if (!translations[0].includes("早") || !translations[1].includes("休")) throw new Error("unexpected translation");
  await capture(cdp, path.join(shots, "translated.png"));
  return { model:"deepseek-flash", reply:probe.reply, roundTrip:probe.roundTrip, translations, verified:true };
}

// A disposable Windows host exercises the installed plugin's MZ onXhrLoad hook.
// No commercial engine files or player data are needed.
function preparePlayableMZ(root) {
  fs.mkdirSync(path.join(root,"save"), {recursive:true});
  fs.writeFileSync(path.join(root,"save","file1.rmmzsave"),"fixture");
  if (process.platform !== "win32") throw new Error("--playthrough requires Windows");
  // Only this isolated test host uses the same Electron test flags as the GUI harness.
  const source = path.join(root,"Launcher.cs");
  fs.writeFileSync(source, `
    using System.Diagnostics;
    class Launcher {
      static void Main() {
        Process.Start(@"${ELECTRON.replaceAll('"','""')}", "--mute-audio --no-sandbox --disable-gpu resources/app");
      }
    }
  `);
  const compiler = path.join(process.env.SystemRoot,"Microsoft.NET","Framework64","v4.0.30319","csc.exe");
  execFileSync(compiler,["/nologo","/target:winexe","/out:"+path.join(root,"Game.exe"),source],{windowsHide:true});
  fs.writeFileSync(path.join(root, "Settings.exe"), "non-executable test candidate");
  const app = path.join(root, "resources", "app");
  fs.mkdirSync(app, {recursive:true});
  fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({name:"yakusha-test-game", main:"main.js"}));
  // Mirror the one NW.js environment field visible to the game plugin.
  fs.writeFileSync(path.join(app,"bridge.js"), 'require("electron").contextBridge.exposeInMainWorld("process",{env:{YAKUSHA_GAME_LANGUAGE:process.env.YAKUSHA_GAME_LANGUAGE}})');
  fs.writeFileSync(path.join(app, "main.js"), `
    const {app,BrowserWindow} = require("electron");
    const fs = require("fs"), path = require("path");
    const root = path.resolve(__dirname,"../..");
    app.setPath("userData", path.join(root,"profile"));
    setTimeout(() => app.exit(1), 12000);
    app.whenReady().then(async () => {
      const win = new BrowserWindow({width:760,height:440,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,"bridge.js")}});
      win.webContents.setAudioMuted(true);
      await win.loadFile(path.join(root,"index.html"));
      const result = await win.webContents.executeJavaScript("window.result");
      await new Promise(resolve => setTimeout(resolve,350));
      fs.writeFileSync(path.join(root,"game.png"),(await win.webContents.capturePage()).toPNG());
      fs.writeFileSync(path.join(root,"result.json"),JSON.stringify(result));
      app.quit();
    });
  `);
  fs.writeFileSync(path.join(root,"index.html"), `
    <!doctype html><meta charset="utf-8"><title>Yakusha · MZ test</title>
    <style>body{background:#123449;color:#fff;font:24px system-ui;margin:9%}h2{color:#ffcc84}
    p{padding:24px;border:2px solid #89b4b8;border-radius:16px;background:#0b2536}</style>
    <h2></h2><p></p>
    <script src="js/plugins.js"></script>
    <script>
      const DataManager = {onXhrLoad(xhr,name){ window[name] = JSON.parse(xhr.responseText); }};
      window.result = (async () => {
        const plugin = $plugins.find(p => p.name === "YAKUSHA_Translator" && p.status);
        if (plugin) await new Promise((resolve,reject) => {
          const script = document.createElement("script");
          script.src = "js/plugins/" + plugin.name + ".js";
          script.onload = resolve; script.onerror = reject; document.head.append(script);
        });
        for (const [name,src] of [["$dataActors","Actors.json"],["$dataMap","Map001.json"]]) {
          const xhr = new XMLHttpRequest();
          xhr.open("GET","data/"+src,false); xhr.send();
          DataManager.onXhrLoad(xhr,name,src,"data/"+src);
        }
        const actor = $dataActors[1].name;
        const line = $dataMap.events[1].pages[0].list.find(c=>c.code===401).parameters[0].split(String.fromCharCode(92))[0];
        document.querySelector("h2").textContent = actor;
        document.querySelector("p").textContent = line;
        return {actor,line,stats:window.__YAKUSHA?.stats()};
      })();
    </script>
  `);
}

async function checkPlaythrough(cdp, root, shots, timeout) {
  preparePlayableMZ(root);
  const mutedLauncher = fs.readFileSync(path.join(root,"Game.exe"));
  function requireMutedHost() {
    if (!mutedLauncher.includes(Buffer.from("--mute-audio ","utf16le")) ||
        !mutedLauncher.equals(fs.readFileSync(path.join(root,"Game.exe")))) throw new Error("Unverified audio settings");
  }
  const wait = (expr, name) => waitFor(cdp, expr, timeout, name);
  const click = selector => clickSelector(cdp,selector);
  const translate = text => text.replace("アリア","艾莉娅").replace("旅の途中で古い橋に差し掛かった…","旅途中，我们来到了一座古桥前……");
  const server = http.createServer(async (req,res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const prompt = JSON.parse(body).messages.at(-1).content;
    const items = prompt.startsWith("{") ? JSON.parse(prompt).items : null;
    const content = items ? { translations:items.map(({i,text}) => ({i,t:translate(text) === text ? "译:"+text : translate(text)})) }
      : {translation:"今天天气真好。"};
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(content)}}]}));
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  const gameResult = path.join(root,"result.json");
  async function checkWindow(name, original = false) {
    const deadline = Date.now()+timeout;
    while (!fs.existsSync(gameResult) && Date.now()<deadline) await sleep(100);
    if (!fs.existsSync(gameResult)) throw new Error("No game window report: " + name);
    const result = JSON.parse(fs.readFileSync(gameResult,"utf8"));
    if (original) {
      if (result.actor !== "アリア" || result.stats) throw new Error("Original launch used translations");
    } else if (result.actor !== "艾莉娅" || result.line !== "旅途中，我们来到了一座古桥前……" ||
        !result.stats?.hookInstalled || result.stats.translated < 2) throw new Error(JSON.stringify(result));
    fs.copyFileSync(path.join(root,"game.png"),path.join(shots,name+".png"));
    fs.unlinkSync(gameResult);
    await cdp.send("Page.bringToFront");
    return result;
  }
  try {
    for (const type of ["dragEnter","dragOver","drop"]) {
      await cdp.send("Input.dispatchDragEvent",{type,x:430,y:300,data:{items:[],files:[root],dragOperationsMask:1}});
    }
    await wait('ui.extracted && !playerView.busy()', "add game via drop");
    await setLanguage(cdp,"zh",timeout);
    await click("#play-action");
    await wait('$("setup-choice").open', "choose service");
    await click('#setup-choice button[value=local]');
    await wait('!$("settings-service").hidden && document.body.dataset.page==="settings"', "local setup");
    await cdp.evaluate('$("config-base-url").value="http://127.0.0.1:'+server.address().port+'/v1"; $("config-model").value="local-test"');
    await click("#config-test");
    await wait('$("probe-feedback").textContent.includes("今天天气")', "probe");
    await click("#config-save");
    await wait('!$("setup-back").hidden', "saved");
    await click("#setup-back");
    for (const action of ["start","apply"]) {
      await wait('!playerView.busy() && $("play-action").dataset.action === "'+action+'"',action);
      await click("#play-action");
      await wait('$("player-confirm").open',"confirm "+action);
      await click("#confirm-yes");
    }
    await wait('ui.installed && !playerView.busy()', "applied");
    await wait('ui.shared?.target==="Game.exe" && !$("play-original").hidden && $("open-saves").textContent.includes("1")',"shared saves");
    const backups = path.join(root,"yakusha","save-backups");
    if (fs.readdirSync(backups).length !== 1 || !fs.existsSync(path.join(root,"启动中文版.exe"))) throw new Error("Missing first install backup or launcher");
    await click("#backup-saves");
    await wait('!$("backup-saves").disabled', "manual backup");
    if (fs.readdirSync(backups).length !== 2) throw new Error("Manual backup failed");
    await wait('!$("create-copy").hidden && !$("migrate-saves").hidden',"migration controls");
    const copy = root + "-independent";
    const migrate = async request => {
      const result = await cdp.evaluate("window.yakusha.migration("+JSON.stringify({source:root,target:copy,...request})+")");
      if (!result.ok) throw new Error("Migration failed: "+result.message);
      return result;
    };
    await migrate({action:"create",exe:"Game.exe"});
    const slot = "save/file1.rmmzsave";
    if (fs.existsSync(path.join(copy,slot)) || !fs.existsSync(path.join(copy,"启动中文版.exe"))) throw new Error("Invalid copy");
    const preview = await migrate({action:"preview"});
    if (!preview.rows.some(r=>r.path===slot && r.status==="source-only")) throw new Error("Missing slot");
    await migrate({action:"apply",token:preview.token,paths:[slot]});
    const reverse = await migrate({action:"preview",source:copy,target:root});
    if (!reverse.rows.some(r=>r.path===slot && r.status==="same")) throw new Error("Migration mismatch");
    await click("#export-patch");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("YakushaPatch") && $("confirm-info").textContent.includes("Game.exe")', "offline patch preview");
    await capture(cdp,path.join(shots,"patch-preview.png"));
    await click("#delta-mode");
    await wait('$("confirm-info").textContent.includes("YakushaUpdate") && $("confirm-yes").textContent.includes("ZIP") && !$("desktop-shortcut").hidden',"delta preview and shortcut");
    await capture(cdp,path.join(shots,"delta-preview.png"));
    await cdp.evaluate('$("player-confirm").close("cancel")');
    await wait('!playerView.busy()', "cancel patch export");
    await click("#export-patch");
    await wait('$("player-confirm").open && !$("delta-mode").checked && $("confirm-info").textContent.includes("YakushaPatch")',"default full ZIP");
    await cdp.evaluate('$("player-confirm").close("cancel")');
    await wait('!playerView.busy()', "close patch dialog");
    const out = path.join(root,"patch.zip");
    const patch = await cdp.evaluate('run("export",[currentDir],{format:"patch",exe:"Game.exe",out:'+JSON.stringify(out)+'})');
    if (!patch.ok || patch.entries !== 32 || patch.bytes !== fs.statSync(out).size) throw new Error("Offline patch export failed: "+patch.error?.code);
    await click("#play-action");
    await wait('$("launch-choice").open',"choose executable");
    await capture(cdp,path.join(shots,"launch-choice.png"));
    await click("#launch-cancel");
    await wait('!playerView.busy() && !$("launch-choice").open',"cancel launch");
    await click("#play-action");
    await wait('$("launch-choice").open',"reopen launcher");
    await wait('$("launch-options").firstElementChild.textContent === "Game.exe"', "expected game executable");
    requireMutedHost();
    await click("#launch-options button");
    await wait('!playerView.busy() && $("play-action").disabled', "prevent double launch");
    const first = await checkWindow("first-launch");
    await wait('$("player-hint").textContent.includes("Game.exe")',"launch feedback");
    await cdp.send("Page.reload");
    await wait('document.readyState==="complete" && !!document.querySelector(".game-open")', "library restored");
    await click(".game-open");
    await wait('!playerView.busy() && $("play-action").dataset.action==="play"', "ready to replay");
    const mouse = await cdp.evaluate('(() => { const r = $("play-action").getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()');
    await cdp.send("Input.dispatchMouseEvent",{type:"mouseMoved",...mouse});
    await wait('$("play-action").matches(":hover") && getComputedStyle($("play-action")).color === "rgb(52, 33, 18)"', "readable launch button");
    await capture(cdp,path.join(shots,"replay.png"));
    requireMutedHost();
    await click("#play-action");
    const second = await checkWindow("replay-window");
    await wait('!$("play-action").disabled', "launch available again");
    requireMutedHost();
    await click("#play-original");
    await checkWindow("original-window",true);
    await wait('!$("play-action").disabled', "original launch finished");
    await click("#choose-launcher");
    await wait('$("launch-choice").open', "change launcher");
    await click("#launch-cancel");
    await wait('!playerView.busy() && $("choose-launcher").textContent.includes("Game.exe")', "selection preserved");
    // Simulate a game update removing the chosen launcher. The remaining
    // settings tool must never be started automatically.
    const game = path.join(root, "Game.exe");
    fs.renameSync(game, game + ".offline");
    try {
      await click(".game-open");
      await wait('!playerView.busy() && ui.launchers.length === 1 && $("play-action").dataset.action === "play"', "removed launcher detected");
      await click("#play-action");
      await wait('$("launch-choice").open && $("launch-options").textContent === "Settings.exe"', "no fallback to settings tool");
      await click("#launch-cancel");
    } finally { fs.renameSync(game + ".offline",game); }
    return { first, second, missingLauncherPrompt:true };
  } finally { server.close(); }
}

// Explicit opt-in. Only list models on the local gateway, never send a completion.
async function checkMagpie(cdp, root, shots, timeout) {
  const wait = (expression, name) => waitFor(cdp, expression, timeout, name);
  await setLanguage(cdp, "zh", timeout);
  await cdp.evaluate('run("scan", [' + JSON.stringify(root) + '])');
  await wait('ui.extracted && !playerView.busy()', "Magpie sample extraction");
  await clickJs(cdp, "#play-action");
  await wait('$("setup-choice").open', "Magpie service wizard");
  await cdp.evaluate('$("key-use").checked = true');
  await clickJs(cdp, '#setup-choice button[value=magpie]');
  await wait('!$("key-use").checked && $("settings-status-provider").textContent === "Magpie" && $("config-base-url").value === "http://127.0.0.1:3425/v1" && $("config-provider").value === "compatible" && $("config-api-format").value === "chat-completions"', "Magpie defaults");
  await wait('["provider","base-url","api-format"].every(id => $("config-"+id).classList.contains("is-prefilled"))', "editable gray defaults");
  await wait('!$("magpie-model").hidden && $("magpie-model").options.length > 2 && !$("config-model").value', "Magpie models");
  const count = await cdp.evaluate('$("magpie-model").options.length - 2');
  await clickJs(cdp, "#magpie-preset");
  await wait('!$("magpie-model").hidden && $("magpie-model").options.length > 2', "Magpie settings preset");
  const shot = await capture(cdp, path.join(shots, "magpie.png"));
  await cdp.evaluate('$("magpie-model").selectedIndex = 1; $("magpie-model").dispatchEvent(new Event("change"))');
  await wait('$("config-model").value && $("config-model").value === $("magpie-model").value', "Magpie selection");
  await clickJs(cdp, "#config-save");
  await wait('configStateKey === "service.state.saved" && configValues.model.value === $("config-model").value', "Magpie saved");
  await cdp.evaluate('$("config-api-format").value = "responses"; $("config-api-format").dispatchEvent(new Event("input"))');
  await wait('!$("config-api-format").classList.contains("is-prefilled") && $("config-base-url").classList.contains("is-prefilled")', "edited format");
  await cdp.evaluate('$("magpie-model").selectedIndex = $("magpie-model").options.length - 1; $("magpie-model").dispatchEvent(new Event("change"))');
  await wait('!$("config-model").hidden && $("magpie-model").hidden', "manual model entry");
  await clickJs(cdp, "#cloud-preset");
  await clickJs(cdp, "#config-load");
  await wait('$("settings-status-provider").textContent === "Magpie" && $("config-model").value && $("config-api-format").value === "chat-completions"', "restored Magpie settings");
  await clickJs(cdp, "#nav-overview");
  await clickJs(cdp, "#play-action");
  await wait('$("player-confirm").open && $("confirm-info").textContent.includes($("config-model").value) && $("confirm-info").textContent.includes("http://127.0.0.1:3425/v1") && !$("confirm-key").checked', "Magpie destination and selected model");
  await clickJs(cdp, '#player-confirm button[value=no]');
  await wait('!playerView.busy() && !$("player-confirm").open', "Magpie cancellation");
  return { count, saved:true, restored:true, manual:true, cancelledBeforeTranslation:true, shot };
}

async function checkFallback(cdp, file, shots, timeout) {
  const click = selector => clickJs(cdp, selector);
  const wait = (expression, detail) => waitFor(cdp, expression, timeout, detail);
  const incoming = [], credential = "mock-fallback-" + process.pid;
  let wrongCredential = false;
  const server = http.createServer(async (request, response) => {
    if (request.headers.authorization !== "Bearer " + credential) wrongCredential = true;
    if (request.url === "/v1/models") return response.end(JSON.stringify({data:[{id:"second-model"}]}));
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = JSON.parse(raw);
    if (request.url !== "/v1/responses" || body.model !== "second-model") return response.writeHead(400).end();
    if (body.max_output_tokens !== 8192 || body.reasoning?.effort !== "low") return response.writeHead(400).end();
    if (!body.input.startsWith("{")) return response.end(JSON.stringify({output_text:"试译成功"}));
    const {items} = JSON.parse(body.input);
    incoming.push(items.map(row => row.text));
    if (incoming.length <= 2) return response.writeHead(502).end();
    response.end(JSON.stringify({model:"reported-model", usage:{input_tokens:100,output_tokens:16,
      input_tokens_details:{cached_tokens:60},output_tokens_details:{reasoning_tokens:8}},
      output_text:JSON.stringify({translations:items.map(({i})=>({i,t:"来自备用模型"}))})}));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/v1";
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    const errors = ["E_CONTENT_FILTER","E_CONTENT_FILTER","E_TRUNCATED","E_REQUEST_FAILED","E_RESPONSE_FORMAT",null];
    for (const [i,error] of errors.entries()) data.entries["保留テスト" + i] = {text:"",contexts:[],error};
    fs.writeFileSync(file, JSON.stringify(data));
    await click("#nav-dictionary");
    await cdp.evaluate('loadDictionary().then(() => true)');
    await click("#dict-filter-pending-2");
    await wait('!$("pending-tools").hidden && $("pending-reason").options.length === 8 && ui.pending === 6', "untranslated reasons");
    await cdp.evaluate('$("pending-reason").value="filtered"; $("pending-reason").dispatchEvent(new Event("change"))');
    await wait('dictRows.length === 2 && $("retry-run").textContent.includes("2")', "filtered scope");
    await cdp.evaluate('$("dict-search").value="保留テスト1"; $("dict-search").dispatchEvent(new Event("input"))');
    await wait('dictRows.length === 1 && $("retry-run").textContent.includes("1")', "search narrows retry scope");
    await cdp.evaluate('$("dict-search").value=""; $("dict-search").dispatchEvent(new Event("input"))');
    await wait('dictRows.length === 2', "reset retry search");
    await click("#dict-table-body .row-check");
    await click("#retry-run");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("acceptance") && $("confirm-info").textContent.includes("勾选")', "primary confirmation");
    await click('#player-confirm button[value=no]');
    await wait('!playerView.busy() && !$("retry-run").disabled', "cancel primary");
    await click("#retry-settings");
    await click("#fallback-magpie");
    await wait('$("fallback-url").value.includes("3425")', "fallback local preset");
    await cdp.evaluate('$("fallback-url").value=' + JSON.stringify(url) + '; $("fallback-url").dispatchEvent(new Event("input")); $("fallback-key").value=' + JSON.stringify(credential) + '; $("fallback-format").value="responses"');
    await click("#fallback-list");
    await wait('$("fallback-models").options[0]?.value === "second-model"', "fallback models");
    await click("#fallback-options summary");
    await cdp.evaluate('$("fallback-max-tokens").value="8192"; $("fallback-reasoning").value="low"; $("fallback-reasoning").dispatchEvent(new Event("change"))');
    await cdp.evaluate('$("fallback-model").value="second-model"; $("fallback-model").dispatchEvent(new Event("input"))');
    await click("#fallback-test");
    await wait('$("fallback-state").textContent.includes("已连接")', "fallback connection");
    await click("#fallback-save");
    await wait('$("fallback-state").textContent.includes("已保存")', "fallback saved");
    await capture(cdp, path.join(shots, "fallback-service.png"));
    await click("#fallback-back");
    await wait('dictSelection.size === 1 && $("retry-run").textContent.includes("1")', "keep checked rows");
    await capture(cdp, path.join(shots, "untranslated.png"));
    await click("#retry-run");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("second-model") && $("confirm-info").textContent.includes("过滤")', "fallback confirmation");
    await click('#player-confirm button[value=no]');
    await wait('!playerView.busy() && !$("retry-run").disabled', "cancel fallback");
    if (incoming.length) throw new Error("sent before confirmation");
    await click("#retry-run");
    await wait('$("player-confirm").open', "retry one row");
    await click("#confirm-yes");
    await wait('!playerView.busy() && ui.pending === 6 && dictRows.length === 2 && $("retry-info").textContent.includes("请求失败 1")', "latest failure separate from historical filter");
    await cdp.evaluate('$("pending-reason").value="lastRequest"; $("pending-reason").dispatchEvent(new Event("change"))');
    await wait('dictRows.length === 1 && $("retry-run").textContent.includes("1")', "only retry latest request failure");
    await click("#retry-run");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("16") && $("confirm-info").textContent.includes("过滤")', "smaller request with filter warning");
    await click("#confirm-yes");
    await wait('!$("player-confirm").open && !playerView.busy() && !$("retry-run").disabled && dictRows.length === 1 && $("pending-reason").value === "lastRequest"', "retry failure stays scoped");
    await click("#retry-run");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("最多重试 6 条")', "second reduction after repeated failure");
    await click("#confirm-yes");
    await wait('!playerView.busy() && ui.pending === 5 && dictRows.length === 0 && $("retry-run").disabled && $("retry-info").textContent.includes("1/1")', "success leaves retry scope empty");
    await cdp.evaluate('$("pending-reason").value="filtered"; $("pending-reason").dispatchEvent(new Event("change"))');
    await wait('dictRows.length === 1', "other filtered row remains");
    await click("#retry-run");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("全部筛选结果")', "retry filtered scope");
    await click("#confirm-yes");
    await wait('!playerView.busy() && ui.pending === 4 && dictRows.length === 0', "retry remaining match");
    if (wrongCredential || incoming.length !== 4 || incoming.some(batch => batch.length !== 1) ||
        incoming.slice(0,3).some(batch => batch[0] !== incoming[0][0]) ||
        incoming.slice(2).flat().sort().join() !== "保留テスト0,保留テスト1") throw new Error("fallback credential or scope mismatch");
    const config = await cdp.evaluate('window.yakusha.run("config", ["list"], {}, 0, false)');
    if (config.values.model.value !== "acceptance" || JSON.stringify(config).includes(credential)) throw new Error("changed primary or stored credential");
    const updated = JSON.parse(fs.readFileSync(file, "utf8"));
    for (const [key,entry] of Object.entries(data.entries)) {
      if (key === "保留テスト0" || key === "保留テスト1") {
        if (!updated.entries[key].text || updated.entries[key].error) throw new Error("fallback did not clear rejection");
      } else if (entry.text !== updated.entries[key].text || (entry.error || null) !== (updated.entries[key].error || null)) {
        throw new Error("fallback changed an unrelated row");
      }
    }
    await click("#retry-settings");
    await cdp.evaluate('$("fallback-url").value += "/edit"; $("fallback-url").dispatchEvent(new Event("input"))');
    await wait('!$("fallback-key").value && !$("fallback-models").options.length', "editing URL clears credentials and model list");
    await click("#fallback-clear");
    await wait('!$("fallback-key").value && !$("fallback-url").value', "clear fallback");
    const cleared = await cdp.evaluate('window.yakusha.run("config", ["list"], {}, 0, false)');
    if (cleared.values.fallbackService.value || cleared.values.model.value !== "acceptance") throw new Error("fallback reset damaged service configuration");
    await click("#nav-monitor");
    await wait('$("mon-body").textContent.includes("reported-model") && $("mon-body").textContent.includes("60%")', "monitor usage");
    const report = await cdp.evaluate('window.yakusha.monitorReport($("mon-task").value)');
    if (report.summary.tokens !== 116 || report.summary.phase !== "retry" || report.summary.done !== 1 ||
        report.summary.maxTokens !== 8192 || report.summary.effort !== "low" ||
        JSON.stringify(report).includes(credential) || JSON.stringify(report).includes("保留テスト")) throw new Error("monitor report mismatch");
    await capture(cdp, path.join(shots, "monitor.png"));
    await click("#mon-tabs button:nth-child(2)");
    await wait('$("mon-body").textContent.includes("116") && !!$("mon-body").querySelector("table")', "trend buckets");
    await click("#mon-tabs button:nth-child(3)");
    await wait('$("mon-body").textContent.includes("#1") && $("mon-body").textContent.includes("200")', "request trace");
    await click("#mon-tabs button:nth-child(4)");
    await wait('$("mon-body").textContent.includes("术语匹配")', "model comparison");
    await cdp.evaluate('$("mon-phase").value="retry"; $("mon-phase").dispatchEvent(new Event("change"))');
    await wait('$("mon-task").options.length === 4', "connection test separated");
    await click("#mon-clear");
    await click("#mon-dialog [value=cancel]");
    await wait('!$("mon-dialog").open && $("mon-task").options.length === 4', "history clear cancelled");
    await click("#mon-clear");
    await click("#mon-confirm");
    await wait('$("mon-export").disabled && $("mon-body").textContent.includes("尚无任务")', "history cleared");
    return {confirmed:incoming.length, cancelled:true, isolated:true, monitor:true};
  } finally { server.close(); }
}

// Explicit local integration test. Only synthetic text is sent to the server.
async function checkLocalModel(cdp, root, url, shots, timeout, format) {
  const sakura = format === "sakura";
  const service = sakura ? "Sakura" : "Strata";
  const wait = (expr, label) => waitFor(cdp,expr,timeout,label);
  const click = selector => clickJs(cdp, selector);
  const input = (id,value) => cdp.evaluate('$("'+id+'").value='+JSON.stringify(value)+'; $("'+id+'").dispatchEvent(new Event("input"))');
  await setLanguage(cdp,"zh",timeout);
  await cdp.evaluate('run("scan", [' + JSON.stringify(root) + '])');
  await wait('ui.extracted && !playerView.busy()', "Local model extraction");
  await click("#play-action");
  await wait('$("setup-choice").open',"setup");
  await click('#setup-choice button[value='+format+']');
  await wait('$("config-api-format").value==="'+format+'" && $("config-options").hidden==='+sakura+' && !$("key-use").checked',"local template");
  await input("config-base-url",url);
  await click("#config-query-models");
  await wait('$("config-model").value && !$("magpie-model").hidden',"Local model discovery");
  await click("#config-test");
  await wait('settingsStatusState.kind==="ready" && settingsStatusState.reply.length>0',"real translation probe");
  await capture(cdp,path.join(shots,format+".png"));
  await click("#config-save");
  await wait('configStateKey==="service.state.saved" && configValues.apiFormat.value==="'+format+'"',"Local model save");
  await click("#tab-fallback");
  await click("#fallback-"+format);
  await input("fallback-url",url);
  await click("#fallback-list");
  await wait('$("fallback-model").value && $("fallback-options").hidden==='+sakura,"Local model fallback");
  await click("#fallback-test");
  await wait('$("fallback-state").textContent.includes("已连接")',"Local model secondary probe");
  await click("#fallback-save");
  await wait('$("fallback-state").textContent.includes("已保存")',"Local model secondary save");
  await capture(cdp,path.join(shots,format+"-fallback.png"));
  const file = path.join(root,"yakusha","dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file,"utf8"));
  const controlled = "\\C[1]勇者\\C[0]、お帰りなさい！\n今日は晴れですね。";
  const rows = [controlled,"薬草を%1個手に入れた！",...Array.from({length:22},(_,i)=>"村人"+(i+1)+"の家に行きましょう。")];
  dict.entries = Object.fromEntries(rows.map(key=>[key,{text:"",contexts:[]}]));
  fs.writeFileSync(file,JSON.stringify(dict));
  await click("#nav-overview");
  await cdp.evaluate('loadDictionary().then(()=>true)');
  await click("#play-action");
  await wait('$("player-confirm").open && $("price-row").hidden && $("confirm-info").textContent.includes("本机")',"local confirmation");
  await click("#confirm-yes");
  await wait('!playerView.busy() && ui.pending===0',"Local model translation");
  const {entries} = JSON.parse(fs.readFileSync(file,"utf8"));
  if (!entries[controlled].text.startsWith("\\C[1]") || !entries[controlled].text.includes("\\C[0]") ||
      !entries[controlled].text.includes("\n") || !entries[rows[1]].text.includes("%1") ||
      rows.some(k=>!entries[k].text || entries[k].text===k)) throw new Error("Local model preservation failed");
  await click("#play-monitor");
  await wait('$("mon-body").textContent.includes("'+service+'") && $("mon-body").textContent.includes("24 / 24")',"Local model report");
  const {summary} = await cdp.evaluate('window.yakusha.monitorReport($("mon-task").value)');
  if (summary.phase!=="text" || summary.service!==service || summary.batchSize!==(sakura?6:16) ||
      (sakura ? summary.effort : summary.effort!=="none" || summary.concurrency!==1 || summary.reasoning!==0 || summary.cached==null)) throw new Error("Local model telemetry");
  await capture(cdp,path.join(shots,format+"-monitor.png"));
  const retry = "明日も一緒に遊びましょう。";
  fs.writeFileSync(file,JSON.stringify({...dict,entries:{...entries,[retry]:{text:"",contexts:[],error:"E_CONTENT_FILTER"}}}));
  await click("#nav-dictionary");
  await cdp.evaluate('loadDictionary().then(()=>true)');
  await click("#dict-filter-pending-2");
  await wait('ui.pending===1 && !$("retry-run").disabled',"Local model retry scope");
  await cdp.evaluate('$("retry-service").value="fallback"; $("retry-service").dispatchEvent(new Event("change"))');
  await click("#retry-run");
  await wait('$("player-confirm").open && $("confirm-info").textContent.includes("备用") && $("confirm-info").textContent.includes("本机")',"Local model fallback confirmation");
  await click("#confirm-yes");
  await wait('!playerView.busy() && ui.pending===0',"Local model fallback translation");
  const updated = JSON.parse(fs.readFileSync(file,"utf8")).entries;
  if (!updated[retry]?.text || updated[retry].error || rows.some(key=>entries[key].text !== updated[key].text)) {
    throw new Error("Local model fallback changed the wrong entries");
  }
  return {completed:summary.done, requests:summary.requests, tokens:summary.tokens, controlCodes:true, fallback:true};
}

async function checkPlayer(cdp, root, shots, timeout) {
  let exhausted = true;
  let calls = 0, wrongKey = false, failNext = false, retryBatch = 0, filterNext = false;
  const guidance = "对白请保留角色语气。\n道具名保持一致。";
  let guidedBatches = 0;
  const recoveryFixture = new Map([["遊びを始める", "開始遊戲"], ["まちに戻る", "返回城鎮"]]);
  const recoverySizes = [];
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== "Bearer local") wrongKey = true;
    let body = "";
    for await (const chunk of req) body += chunk;
    const params = JSON.parse(body);
    const prompt = params.messages.at(-1).content;
    if (params.max_tokens !== 6144 || params.reasoning_effort !== "medium") return res.writeHead(400).end();
    if (exhausted) {
      res.writeHead(402);
      res.end(JSON.stringify({ error:{ message:"Insufficient Balance" } }));
      return;
    }
    let content = "今天天气真好。";
    if (prompt.startsWith("{")) {
      calls++;
      const system = params.messages[0].content;
      if (system.includes(guidance) && system.includes("Output shape:") && system.includes("%1") &&
          !system.includes("NSFW")) guidedBatches++;
      const { items } = JSON.parse(prompt);
      if (items.every(item => recoveryFixture.has(item.text))) {
        recoverySizes.push(items.length);
        const content = JSON.stringify({translations:items.map(({i,text}) => ({i,t:recoveryFixture.get(text)}))});
        if (items.length > 1) return res.writeHead(502).end(JSON.stringify({error:{message:
          "WorkBuddy: empty reply, cut at its length, the whole output spent on reasoning"}}));
        res.end(JSON.stringify({choices:[{finish_reason:"stop", message:{content}}]}));
        return;
      }
      if (filterNext) {
        filterNext = false;
        res.end(JSON.stringify({choices:[{finish_reason:"content_filter", message:{content:""}}]}));
        return;
      }
      if (failNext) {
        failNext = false;
        res.writeHead(503);
        res.end();
        return;
      }
      if (retryBatch < 0) retryBatch = items.length;
      content = JSON.stringify({ translations: items.map(({ i, text }) => ({ i, t: "译:" + text })) });
      await sleep(350);
    }
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const wait = (expression, name) => waitFor(cdp, expression, timeout, name);
  const click = selector => clickJs(cdp, selector);
  const capturePage = name => capture(cdp, path.join(shots, name + ".png"));
  const file = path.join(root, "yakusha", "dictionary.json");
  try {
    await setLanguage(cdp, "zh", timeout);
    await capturePage("player-start");
    await click("#nav-settings");
    await click("#deepseek-preset");
    await wait('$("service-technical").hidden && $("config-model").value === "deepseek-flash"', "simple DeepSeek setup");
    await wait('$("config-summary").hidden && $("settings-status-provider").textContent === "DeepSeek" && settingsStatusState.kind === "draft"', "unsaved preset");
    await capturePage("deepseek-setup");
    await click("#service-details");
    await wait('!$("service-technical").hidden', "expand service settings");
    await click("#nav-overview");
    await cdp.evaluate('run("scan", [' + JSON.stringify(root) + '])');
    await wait('ui.extracted && !playerView.busy()', "automatic extraction");
    await click("#play-action");
    await wait('$("setup-choice").open', "service setup");
    await click('#setup-choice button[value=local]');
    await wait('document.body.dataset.page === "settings" && $("config-base-url").value === "http://127.0.0.1:11434/v1"', "local preset applied");
    await cdp.evaluate('$("config-base-url").value = "http://127.0.0.1:' + server.address().port + '/v1"; $("config-model").value = "acceptance"');
    await click("#config-options summary");
    await cdp.evaluate('$("config-max-tokens").value="6144"; $("config-reasoning").value="medium"; $("config-reasoning").dispatchEvent(new Event("change"))');
    await cdp.evaluate('$("config-options").scrollIntoView({block:"center"})');
    await capturePage("output-options");
    await click("#config-test");
    await wait('$("probe-feedback").textContent.includes("余额不足")', "insufficient balance on service test");
    exhausted = false;
    await click("#config-test");
    await wait('$("settings-status-reply").textContent.includes("今天天气")', "sample translation");
    await wait('!$("probe-feedback").hidden && $("probe-feedback").textContent.includes("今天天气")', "inline probe");
    await click("#config-save");
    await wait('!$("setup-back").hidden', "saved service");
    await click("#tab-prompt");
    await wait('!$("settings-prompt").hidden && $("translation-prompt").value.includes("NSFW")', "localization guidance");
    await capturePage("translation-prompt");
    await cdp.evaluate('$("translation-prompt").value = ' + JSON.stringify(guidance) + '; $("translation-prompt").dispatchEvent(new Event("input"))');
    await click("#prompt-save");
    await wait('$("prompt-status").textContent === "自定义" && $("prompt-save").disabled', "persisted custom prompt");
    await click("#tab-service");
    await click("#setup-back");
    // Simulate a game update in the source database. Dictionary-only entries
    // would be obsolete and correctly trigger the archive preview.
    const addLines = lines => {
      const itemsFile = path.join(root,"data","Items.json");
      const items = JSON.parse(fs.readFileSync(itemsFile,"utf8"));
      for (const description of lines) items.push({id:items.length,name:"",description});
      fs.writeFileSync(itemsFile,JSON.stringify(items));
    };
    addLines(Array.from({length:480},(_,i)=>"村の人"+i));
    await click("#play-check");
    await wait('ui.pending > 480 && !playerView.busy()', "incremental scan");
    await click("#play-action");
    await wait('$("player-confirm").open', "translation confirmation");
    await cdp.evaluate('$("price").value = "10"; $("entry-limit").value = "10"; $("entry-limit").dispatchEvent(new Event("input"))');
    await capturePage("player-price");
    await click('#player-confirm button[value=no]');
    await wait('!playerView.busy() && !$("player-confirm").open', "cancelled confirmation");
    if (calls !== 0) throw new Error("translation began before confirmation");
    await click("#play-action");
    await wait('$("player-confirm").open', "limit dialog");
    if (await cdp.evaluate('$("pass-install").checked || $("pass-options").hidden')) throw new Error("automatic installation must be opt-in");
    await click("#pass-install");
    await cdp.evaluate('$("entry-limit").value = "10"; $("entry-limit").dispatchEvent(new Event("input"))');
    await wait('$("player-confirm").open', "confirmation dialog");
    await click("#confirm-yes");
    await wait('!playerView.busy() && ui.translatedCount === 10', "translation limit");
    if (await cdp.evaluate('ui.installed || !$("pass-report").textContent.includes("未自动安装")')) throw new Error("installed after a limited run");
    await click("#play-action");
    await wait('$("player-confirm").open', "confirmation dialog");
    if (await cdp.evaluate('$("pass-install").checked')) throw new Error("approval leaked to resume");
    await click("#confirm-yes");
    await wait('$("live-example").textContent.includes("译:")', "live preview");
    await wait('$("live-source").textContent.length && $("live-target").textContent.includes("译:")', "live comparison");
    await capturePage("player-translate");
    await click("#nav-monitor");
    await wait('$("mon-body").textContent.includes("进行中") && $("mon-body").textContent.includes("已通过校验")', "live monitoring");
    await click("#nav-overview");
    await click("#cancel");
    await wait('!playerView.busy() && ui.translatedCount > 0 && ui.pending > 0', "pause");
    const pausedAt = await cdp.evaluate("ui.translatedCount");
    exhausted = true;
    await click("#play-action");
    await wait('$("player-confirm").open', "balance check confirmation");
    await click("#confirm-yes");
    await wait('!playerView.busy() && $("player-hint").textContent.includes("余额不足") && $("play-action").dataset.action === "continue"', "balance pause");
    if (await cdp.evaluate("ui.translatedCount") !== pausedAt) throw new Error("credit pause lost progress");
    await capturePage("player-balance");
    exhausted = false;
    failNext = true;
    await click("#play-action");
    await wait('$("player-confirm").open', "failed batch setup");
    await cdp.evaluate('$("entry-limit").value = "30"; $("entry-limit").dispatchEvent(new Event("input"))');
    await click("#confirm-yes");
    await wait('!playerView.busy() && $("play-action").dataset.action === "retry"', "retry after service interruption");
    await wait('$("player-hint").textContent.includes("服务请求失败")', "request failure is distinct from invalid output");
    retryBatch = -1;
    await click("#play-action");
    await wait('$("player-confirm").open', "confirmation dialog");
    await wait('$("confirm-info").textContent.includes("16")', "retry size and cost notice");
    await click("#confirm-yes");
    await click("#nav-settings");
    await wait('!playerView.busy() && ui.verified && ui.pending === 0', "resume and automatic check");
    await click("#nav-overview");
    await click("#play-compare");
    await wait('$("compare").open && $("compare-prev").disabled && $("compare-target").textContent.includes("译:")', "compare saved translations");
    await click("#compare-next");
    await wait('$("compare-count").textContent === "2 / 512"', "next translation");
    for (const [key, count] of [["ArrowLeft",1], ["ArrowRight",2]]) {
      await cdp.send("Input.dispatchKeyEvent", {type:"keyDown", key});
      await cdp.send("Input.dispatchKeyEvent", {type:"keyUp", key});
      await wait('$("compare-count").textContent === "' + count + ' / 512"', "compare shortcut " + key);
    }
    await capturePage("player-compare");
    const selected = await cdp.evaluate('$("compare-source").textContent');
    await click("#compare-edit");
    await wait('document.body.dataset.page === "dictionary" && dictSelectedKey === ' + JSON.stringify(selected), "edit selected translation");
    await cdp.evaluate('$("dict-text").value = "temporary draft"');
    await click("#nav-overview");
    await click("#play-compare");
    await wait('$("compare").open', "compare with unsaved draft");
    await click("#compare-edit");
    await wait('document.body.dataset.page === "dictionary" && $("dict-text").value === "temporary draft"', "preserve dictionary draft");
    await cdp.evaluate('loadDictionary().then(() => true)');
    await click("#nav-overview");
    await click("#play-action");
    await wait('$("player-confirm").open', "confirmation dialog");
    await click("#confirm-yes");
    await wait('ui.installed && !playerView.busy()', "apply");
    await click(".game-footer button");
    await click("#only-stars");
    await click(".game-open");
    await wait('!playerView.busy() && $("play-action").textContent === "启动中文版"', "reopen installed game");
    await capturePage("player-library");
    await click("#play-more");
    await wait('dictState && dictSelectedKey !== ""', "open dictionary");
    const original = fs.readFileSync(file, "utf8");
    await cdp.evaluate('$("dict-text").value = "draft"');
    await click("#suggest");
    await wait('$("player-confirm").open', "confirmation dialog");
    await click("#confirm-yes");
    await wait('$("dict-text").value.startsWith("译:")', "single suggestion");
    if (fs.readFileSync(file, "utf8") !== original) throw new Error("draft saved without approval");
    await click("#to-terms");
    await wait('$("glossary-source").value === dictSelectedKey && $("glossary-target").value === $("dict-text").value', "copy term");
    await click("#nav-overview");
    await click("#theme");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width:980, height:700, deviceScaleFactor:1, mobile:false });
    await capturePage("player-dark");
    await cdp.send("Page.reload");
    await wait('document.readyState === "complete" && !!window.playerView && document.querySelector(".game-open") && document.body.dataset.theme === "dark"', "persistent library");
    await wait('$("config-provider").value === "compatible"', "loaded service");
    await click("#only-stars");
    await click(".game-open");
    await wait('!playerView.busy() && $("play-action").dataset.action === "play"', "restored play action");
    if (await cdp.evaluate('$("workspace").scrollWidth > $("workspace").clientWidth || document.body.scrollWidth > innerWidth')) {
      throw new Error("horizontal overflow");
    }
    await click("#play-restore");
    await wait('$("player-confirm").open', "confirmation dialog");
    await click("#confirm-yes");
    await wait('!ui.installed && !playerView.busy()', "restore original");
    if (wrongKey || !calls || !fs.existsSync(file)) throw new Error("credentials or dictionary not isolated");
    const total = await cdp.evaluate("ui.total");
    addLines(["町からの手紙"]);
    await click("#play-check");
    await wait('!playerView.busy() && ui.pending === 1', "one newly added line");
    filterNext = true;
    const beforeFilter = calls;
    await click("#play-action");
    await wait('$("player-confirm").open', "filter confirmation");
    await click("#pass-install");
    await click("#confirm-yes");
    await wait('!playerView.busy() && $("play-action").dataset.action === "reviewPending" && $("player-hint").textContent.includes("过滤")', "filtered batch review");
    if (await cdp.evaluate("ui.installed")) throw new Error("filtered text did not block installation");
    await click("#play-action");
    await wait('document.body.dataset.page === "dictionary" && dictFilter === "pending" && visibleDictionaryEntries()[0]?.error === "E_CONTENT_FILTER"', "filtered line selected");
    await cdp.evaluate('$("dict-text").value = "城里寄来的信"');
    await click("#dict-save");
    await wait('!ui.pending && !ui.filtered && !dictionaryEntries().some(row => row.error === "E_CONTENT_FILTER")', "manual review clears rejection");
    if (calls !== beforeFilter + 1) throw new Error("filtered batch was submitted again");
    await click("#nav-overview");
    addLines(recoveryFixture.keys());
    await click("#play-check");
    await wait('!playerView.busy() && ui.pending === 2', "two pending for recovery");
    await click("#play-action");
    await wait('$("player-confirm").open && $("confirm-info").textContent.includes("追加")', "retry cost details");
    await click("#confirm-yes");
    await wait('!playerView.busy() && !ui.pending && !$("terms-undo").hidden && $("terms-undo").textContent.includes("自动校正")', "automatic correction ready");
    if (recoverySizes.join(",") !== "2,1,1") throw new Error("unexpected budget recovery requests");
    const corrected = JSON.parse(fs.readFileSync(file, "utf8")).entries;
    if (corrected["遊びを始める"].text !== "开始游戏" || corrected["まちに戻る"].text !== "返回城镇") throw new Error("automatic correction missing");
    await click("#nav-settings");
    await click("#tab-glossary");
    await wait('glossaryState.loadedFor === currentDir', "loaded glossary before undo");
    await click("#terms-undo");
    await wait('$("terms-undo").hidden && $("glossary-state").textContent.includes("校正前")', "undo automatic corrections");
    const undone = JSON.parse(fs.readFileSync(file, "utf8")).entries;
    for (const [key, value] of recoveryFixture) if (undone[key].text !== value) throw new Error("lost provider results during undo");
    await click("#nav-overview");
    const historyFile = path.join(root,"previous.json");
    const oldLine = "空の宝箱", newLine = "川辺の村";
    addLines([oldLine,newLine]);
    await click("#play-check");
    await wait('!playerView.busy() && ui.pending === 2',"first pass fixture");
    const current = JSON.parse(fs.readFileSync(file,"utf8"));
    const history = JSON.stringify({...current,entries:{[oldLine]:{...current.entries[oldLine],text:"空宝箱"}}});
    fs.writeFileSync(historyFile,history);
    const selectHistory = async () => {
      await click("#play-action");
      await wait('$("player-confirm").open && !$("pass-install").checked',"single-use consent");
      const {root:doc} = await cdp.send("DOM.getDocument");
      const {nodeId} = await cdp.send("DOM.querySelector",{nodeId:doc.nodeId,selector:"#pass-file"});
      await cdp.send("DOM.setFileInputFiles",{nodeId,files:[historyFile]});
      await wait('$("pass-counts").textContent.includes("复用 1 条") && $("entry-limit").max==="1" && !$("confirm-yes").disabled',"exact reuse estimate");
      await click("#pass-install");
      await wait('!$("pass-delivery").hidden && $("pass-delivery").textContent.length>0',"delivery details");
    };
    const beforePass = calls;
    await selectHistory();
    fs.appendFileSync(historyFile," ");
    await click("#confirm-yes");
    await wait('!playerView.busy() && !$("player-confirm").open',"outdated history blocked");
    if (calls !== beforePass || JSON.parse(fs.readFileSync(file,"utf8")).entries[oldLine].text) throw new Error("stale confirmation applied");
    await selectHistory();
    await capturePage("pass-confirm");
    await click("#confirm-yes");
    await wait('!playerView.busy() && ui.installed && ui.verified && !ui.pending && !$("player-confirm").open',"one-click verify and install");
    await capturePage("pass-result");
    const automated = JSON.parse(fs.readFileSync(file,"utf8")).entries;
    if (calls !== beforePass+1 || automated[oldLine].text !== "空宝箱" || automated[newLine].text !== "译:"+newLine ||
        !await cdp.evaluate('$("pass-report").textContent.includes("已安装中文补丁")')) throw new Error("unexpected first pass result");
    await click("#play-restore");
    await wait('$("player-confirm").open && $("pass-options").hidden',"restore after first pass");
    await click("#confirm-yes");
    await wait('!ui.installed && !playerView.busy()', "first pass rollback");
    // Exercise a fully offline pass with a pre-existing malformed manual
    // translation. No service call or install is allowed, even with consent.
    const good = fs.readFileSync(file,"utf8");
    const broken = JSON.parse(good);
    broken.entries[oldLine].text = "";
    broken.entries[newLine].text = "村庄\\C[3]";
    fs.writeFileSync(file,JSON.stringify(broken));
    await click("#play-check");
    await wait('!playerView.busy() && ui.pending === 1',"one offline gap");
    await click("#play-action");
    await wait('$("player-confirm").open', "offline first pass");
    const {root:doc} = await cdp.send("DOM.getDocument");
    const {nodeId} = await cdp.send("DOM.querySelector",{nodeId:doc.nodeId,selector:"#pass-file"});
    await cdp.send("DOM.setFileInputFiles",{nodeId,files:[historyFile]});
    await wait('$("confirm-info").textContent.includes("本机复用") && $("entry-limit").disabled && $("price-row").hidden', "offline confirmation");
    await click("#pass-install");
    await click("#confirm-yes");
    await wait('!playerView.busy() && !ui.pending && !ui.installed && verifyState.errors && $("pass-report").textContent.includes("未自动安装")',"verification blocked automatic installation");
    if (calls !== beforePass+1) throw new Error("offline pass contacted service");
    fs.writeFileSync(file,good);
    await click("#nav-overview");
    await click("#play-check");
    await wait('!playerView.busy() && ui.verified',"restored verification");
    await click("#nav-settings");
    if (!guidedBatches || guidedBatches !== calls) throw new Error("requests with prompt and formatting rules: " + guidedBatches + "/" + calls);
    await click("#tab-prompt");
    await click("#prompt-reset");
    await wait('$("translation-prompt").value.includes("NSFW") && !$("prompt-save").disabled', "default prompt draft");
    await click("#prompt-save");
    await wait('$("prompt-status").textContent === "默认" && $("prompt-save").disabled', "restored prompt");
    const reset = await cdp.evaluate('window.yakusha.run("config", ["get","translationPrompt"], {}, 0, false)');
    if (reset.source !== "default") throw new Error("default prompt did not reset");
    const beforeFallback = calls;
    const fallback = await checkFallback(cdp, file, shots, timeout);
    if (beforeFallback !== calls) throw new Error("fallback contacted primary service");
    await click("#nav-overview");
    fs.writeFileSync(file, "{invalid");
    await click(".game-open");
    await wait('!playerView.busy() && ui.readable === false', "damaged dictionary warning");
    if (fs.readFileSync(file,"utf8") !== "{invalid") throw new Error("damaged dictionary overwritten");
    fs.writeFileSync(file, original);
    if (retryBatch !== 16) throw new Error("retry did not reduce the batch size");
    return { calls, guidedBatches, fallback, promptReset:true, pausedAt, retryBatch, total, restored:true, recoverySizes, corrected:2, correctionUndo:true,
      firstPass:{reused:1,translated:1,staleBlocked:true,installed:true,rolledBack:true,offline:true,verifyBlocked:true} };
  } finally {
    server.close();
  }
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32" && child.pid) {
    try {
      execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      return;
    } catch { /* fall through */ }
  }
  try { child.kill("SIGKILL"); } catch { /* already gone */ }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log("Usage: node tools/gui-acceptance.mjs [--playthrough] [--deepseek-test (billable)] [--magpie-test] [--sakura-test|--strata-test http://127.0.0.1:8080/v1] [--only mz,mv,renpy,rgss,krkr] [--quality-only] [--player-only] [--navigation] [--timeout ms] [--port n] [--exe path/to/Yakusha.exe]");
    return;
  }
  const executable = options.exe ? path.resolve(options.exe) : ELECTRON;
  if (!fs.existsSync(executable)) {
    throw new Error(options.exe ? "portable executable is missing: " + executable : "Electron is not installed; run pnpm install first");
  }
  if (!options.exe && !fs.existsSync(path.join(NATIVE_ASSETS, "manifest.json"))) throw new Error("native/prebuilt/manifest.json is missing");
  const chains = selectChains((options.playthrough || options.deepseek || options.magpie || options.localUrl || options.playerOnly || options.qualityOnly) ? "mz" : options.only);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const artifactDir = path.join(ROOT, ".dsh-scratch", "gui-acceptance-" + stamp + "-" + process.pid);
  const profile = path.join(artifactDir, "profile");
  const config = path.join(artifactDir, "config");
  const games = path.join(artifactDir, "games");
  const shots = path.join(artifactDir, "screenshots");
  for (const dir of [profile, config, games, shots]) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(config, "config.json"), JSON.stringify({ schema: 1, provider: "mock" }, null, 2));
  const prepared = chains.map((chain) => ({ chain, dir: prepareGame(chain, games) }));
  const port = options.port || await freePort();
  const env = { ...process.env, YAKUSHA_GUI_PROFILE: profile, YAKUSHA_CONFIG_DIR: config };
  if (!options.exe) env.YAKUSHA_NATIVE_ASSETS = NATIVE_ASSETS;
  delete env.ELECTRON_RUN_AS_NODE;
  // A covered test window still needs animation frames for dialog close events.
  const launchArgs = [
    ...(options.exe ? [] : ["gui/main.js"]),
    "--remote-debugging-port=" + port, "--user-data-dir=" + profile, "--mute-audio", "--disable-gpu", "--no-sandbox",
    "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-features=CalculateNativeWinOcclusion",
  ];
  const child = spawn(executable, launchArgs, {
    cwd: options.exe ? path.dirname(executable) : ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  let cdp = null;
  const summary = { schema: 1, command: "gui-acceptance", ok: false, startedAt: new Date().toISOString(), artifactDir, port, executable, mode: options.exe ? "portable" : "dev", chains: [] };
  try {
    const target = await waitForTarget(port, options.timeout);
    cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    await cdp.send("Page.bringToFront");
    await waitFor(cdp, "document.readyState === \"complete\" && typeof currentDir !== \"undefined\" && !!document.querySelector(\"[data-cmd=scan]\")", options.timeout, "renderer ready");
    summary.detectedLanguage = await cdp.evaluate('document.documentElement.lang');
    if (!options.playthrough) await setLanguage(cdp, "en", options.timeout);
    const logFile = path.join(config, "logs", "gui.log");
    if (options.playthrough) {
      summary.playthrough = await checkPlaythrough(cdp, prepared[0].dir, shots, options.timeout);
      summary.ok = true;
      return;
    }
    if (options.localUrl) {
      summary[options.localFormat] = await checkLocalModel(cdp, prepared[0].dir, options.localUrl, shots, options.timeout, options.localFormat);
      summary.ok = true;
      return;
    }
    if (options.magpie) {
      summary.magpie = await checkMagpie(cdp, prepared[0].dir, shots, options.timeout);
      summary.ok = true;
      return;
    }
    if (options.deepseek) {
      summary.deepseek = await checkDeepSeek(cdp, prepared[0].dir, shots, options.timeout);
      summary.ok = true;
      return;
    }
    if (options.navigation) {
      summary.navigation = await checkNavigation(cdp, shots, options.timeout);
      if (summary.navigation.some(row => row.drift > 0.5)) throw new Error("navigation buttons moved");
      summary.ok = true;
      return;
    }
    if (options.playerOnly) {
      summary.player = await checkPlayer(cdp, prepared[0].dir, shots, options.timeout);
      summary.ok = true;
      return;
    }
    if (options.qualityOnly) {
      summary.renpySource = await checkRenpySource(cdp, games, shots, options.timeout);
      summary.bundledMv = await checkBundledMv(cdp, games, options.timeout);
      summary.memory = await checkMemory(cdp, prepared[0].dir, shots, options.timeout);
      summary.quality = await checkLargeDictionary(cdp, prepared[0].dir, shots, options.timeout);
      summary.ok = true;
      return;
    }
    summary.overviewScreenshot = await capture(cdp, path.join(shots, "overview.png"));
    summary.stageInitial = await readStages(cdp);
    if (summary.stageInitial !== "Now|Later|Later") throw new Error("initial stage band is " + JSON.stringify(summary.stageInitial) + ", expected Now|Later|Later");
    const pageCheck = await checkPages(cdp, shots, options.timeout);
    summary.pages = pageCheck.order;
    summary.pageShots = pageCheck.screenshots;
    summary.rail = await checkRailCollapse(cdp, shots, options.timeout);
    summary.config = await checkConfigForm(cdp, logFile, shots, options.timeout);
    summary.localeLauncher = await checkLocaleLauncherConfig(cdp);
    await clickJs(cdp, "#tab-translation");
    for (const scope of ["menu", "review", "all"]) {
      const saved = await cdp.evaluate(`(async () => {
        $("translation-mode").value = ${JSON.stringify(scope === "all" ? "simple" : "ocr")};
        $("ocr-scope").value = ${JSON.stringify(scope)};
        await saveOcrConfig();
        return (await window.yakusha.run("config", ["list"], {}, 0, false)).values.ocrScope;
      })()`);
      if (saved?.value !== scope || saved.source !== "file") throw Error("OCR scope did not persist: " + scope);
    }
    summary.ocrScopes = true;
    if (process.platform === "win32") summary.ocrButtons = await checkMenuOcr(cdp,games);
    await sleep(4500);
    for (const item of prepared) {
      summary.chains.push(await runChain(cdp, item.chain, item.dir, logFile, shots, options.timeout));
    }
    summary.quality = await checkQuality(cdp, logFile, shots, options.timeout);
    summary.logDock = await checkLogDock(cdp, shots, options.timeout);
    summary.language = await checkLanguage(cdp, shots, options.timeout);
    summary.ok = true;
  } catch (error) {
    summary.error = String(error && error.stack ? error.stack : error);
    summary.guiStderr = stderr.slice(-4000);
    process.exitCode = 1;
  } finally {
    if (cdp) {
      // The portable launcher can exit while its Electron child still runs.
      if (options.exe) cdp.send("Browser.close").catch(() => {});
      cdp.close();
    }
    killTree(child);
    summary.finishedAt = new Date().toISOString();
    summary.summaryPath = path.join(artifactDir, "summary.json");
    fs.writeFileSync(summary.summaryPath, JSON.stringify(summary, null, 2) + "\n");
    console.log(JSON.stringify(summary, null, 2));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(String(error && error.stack ? error.stack : error));
    process.exitCode = 1;
  });
}
