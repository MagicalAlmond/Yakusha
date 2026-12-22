/**
 * The GUI handler seam: runGuiCommand() resolves to the exact envelope the
 * CLI prints with --json, so the renderer can branch on outcome + error.code
 * and stay byte-compatible with the command line. Compared here against the
 * child-process CLI on identical state (same method as runner.test.js).
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { GUI_COMMANDS, launchInvocation, runGuiCommand } from "../gui/handlers.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, "..", "bin", "yakusha.js");
const FIXTURE = path.join(HERE, "fixtures", "mini-mz");
const CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-config-"));
process.env.YAKUSHA_CONFIG_DIR = CONFIG_DIR;

/** @returns {string} a private copy of the fixture, safe to mutate */
function tempGame() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-"));
  const game = path.join(dir, "game");
  fs.cpSync(FIXTURE, game, { recursive: true });
  fs.rmSync(path.join(game, "yakusha"), { recursive: true, force: true });
  return game;
}

/** A child environment with every yakusha / provider variable removed. */
function cleanEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^YAKUSHA_/i.test(key) || /^OPENAI_API_KEY$/i.test(key)) delete env[key];
  }
  env.YAKUSHA_CONFIG_DIR = CONFIG_DIR;
  return env;
}

/**
 * A private copy of the fixture whose dictionary holds N pending entries,
 * so translate has a deterministic job without touching a provider.
 * @returns {string} the game root
 */
function tempDictGame(entries) {
  const game = tempGame();
  const dict = { format: "yakusha/1", source: "test", entries: {} };
  for (let i = 0; i < entries; i++) {
    dict.entries["key" + String(i).padStart(3, "0")] = { text: "", contexts: [] };
  }
  fs.mkdirSync(path.join(game, "yakusha"), { recursive: true });
  fs.writeFileSync(path.join(game, "yakusha", "dictionary.json"), JSON.stringify(dict, null, 2) + "\n");
  return game;
}

test("guided resume keeps filtered batches visible and sends only the remaining lines", async t => {
  const game = tempDictGame(3);
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { items } = JSON.parse(JSON.parse(body).messages.at(-1).content);
    requests.push(items.map(item => item.text));
    const content = JSON.stringify({translations:items.map(({i}) => ({i, t:"测试"}))});
    res.end(JSON.stringify({choices:[{finish_reason:requests.length === 1 ? "content_filter" : "stop", message:{content}}]}));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const translate = limit => runGuiCommand("translate", [game], {flags:{
    provider:"compatible", model:"test", "base-url":"http://127.0.0.1:" + server.address().port + "/v1",
    "api-key":"mock-only", "api-format":"chat-completions", "translation-mode":"simple", limit, skipFiltered:true,
  }});
  const first = await translate(2);
  assert.equal(first.filtered, 2);
  assert.equal(first.progress.pending, 3);
  assert.equal(first.rejected, 2);
  assert.equal(first.failedBatches, 0);
  const second = await translate(1);
  assert.equal(second.translated, 1);
  assert.equal(second.progress.pending, 2);
  assert.deepEqual(requests, [["key000","key001"],["key002"]]);
  const { entries } = JSON.parse(fs.readFileSync(path.join(game, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(entries.key000.error, "E_CONTENT_FILTER");
  assert.equal(entries.key000.text, "");
});

test("fallback sends only selected pending text and refuses changed profiles or stale selections", async t => {
  const game = tempDictGame(5);
  const file = path.join(game, "yakusha", "dictionary.json");
  const read = () => JSON.parse(fs.readFileSync(file, "utf8"));
  const data = read();
  data.entries.key000.text = "原有译文保持不变";
  data.entries.key001.error = "E_CONTENT_FILTER";
  data.entries.key002.error = "E_TRUNCATED";
  data.entries.key003.error = "E_REQUEST_FAILED";
  fs.writeFileSync(file, JSON.stringify(data));
  const requests = [];
  const server = http.createServer(async (req,res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const {items} = JSON.parse(JSON.parse(body).input);
    requests.push(items.map(row => row.text));
    if (requests.length === 2) return res.writeHead(502).end();
    const translations = items.map(({i}) => ({i,t:"补译"}));
    res.end(JSON.stringify({output_text:requests.length === 1 ? "bad" : JSON.stringify({translations})}));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const profile = {baseUrl:"http://127.0.0.1:" + server.address().port + "/v1", model:"other", apiFormat:"responses"};
  const config = await runGuiCommand("config", ["set","fallbackService",JSON.stringify(profile)]);
  assert.equal(config.ok, true);
  t.after(async () => { await runGuiCommand("config", ["unset","fallbackService"]); });
  const retry = (retryKeys, flags = {}) => runGuiCommand("translate", [game], {flags:{
    provider:"compatible", model:profile.model, "base-url":profile.baseUrl, "api-format":profile.apiFormat,
    "api-key":"mock-only", "translation-mode":"ocr", "max-length":4, useFallback:true, retryKeys, ...flags,
  }});
  for (const keys of [[], undefined, ["key001","key000"], ["unknown"]]) {
    assert.equal((await retry(keys)).error.code, "E_DICTIONARY");
  }
  for (const flags of [{model:"another"}, {"api-key":""}, {"api-format":"chat-completions"}]) {
    assert.equal((await retry(["key001"],flags)).error.code, "E_CONFIG");
  }
  assert.equal(requests.length, 0);
  assert.equal((await retry(["key001"])).formatRejected, 1);
  const failed = await retry(["key003","key001"]);
  assert.equal(failed.failedBatches, 2);
  assert.deepEqual(failed.retryRequestIndices, [0,1]);
  assert.equal(failed.filtered || 0, 0);
  assert.equal(read().entries.key003.error, "E_REQUEST_FAILED");
  assert.equal(read().entries.key001.error, "E_CONTENT_FILTER");
  const result = await retry(["key001","key003"]);
  assert.equal(result.translationMode, "simple");
  assert.equal(result.translated, 2);
  assert.equal(result.progress.pending, 2);
  assert.equal((await retry(["key001"])).error.code, "E_DICTIONARY");
  assert.deepEqual(requests, [["key001"],["key001","key003"],["key001","key003"]]);
  const {entries} = read();
  for (const k of ["key000","key002","key004"]) assert.deepEqual(entries[k], data.entries[k]);
  for (const k of ["key001","key003"]) {
    assert.equal(entries[k].text, "补译");
    assert.equal(entries[k].error, undefined);
  }
});

test("CLI recovery is opt-in and request options override saved budget and effort", async t => {
  const game = tempDictGame(2);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-cli-budget-"));
  const env = {...cleanEnv(),YAKUSHA_CONFIG_DIR:dir};
  const run = async (...args) => JSON.parse((await promisify(execFile)(process.execPath,[BIN,...args,"--json"],{env})).stdout);
  const calls = [];
  const server = http.createServer(async (req,res) => {
    let raw = "";
    for await (const part of req) raw += part;
    const body = JSON.parse(raw);
    const {items} = JSON.parse(body.input);
    calls.push([items.length,body.max_output_tokens,body.reasoning.effort]);
    if (items.length > 1) return res.end(JSON.stringify({status:"incomplete",incomplete_details:{reason:"max_output_tokens"},
      usage:{output_tokens:body.max_output_tokens,output_tokens_details:{reasoning_tokens:body.max_output_tokens}}}));
    res.end(JSON.stringify({output_text:JSON.stringify({translations:[{i:0,t:"补译"}]})}));
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  t.after(() => server.close());
  await run("config","set","maxTokens","6144");
  await run("config","set","reasoningEffort","medium");
  const args = ["translate",game,"--provider","compatible","--model","demo","--api-format","responses",
    "--base-url","http://127.0.0.1:"+server.address().port+"/v1","--api-key","test"];
  const paused = await run(...args);
  assert.equal(paused.reasoningBudget,2);
  assert.deepEqual(calls,[[2,6144,"medium"]]);
  const recovered = await run(...args,"--max-tokens","8192","--reasoning-effort","low","--recover-truncated");
  assert.deepEqual(calls.slice(1),[[2,8192,"low"],[1,8192,"low"],[1,8192,"low"]]);
  assert.deepEqual([recovered.budgetHits,recovered.reasoningBudget,recovered.recovered,recovered.progress.pending],[1,0,2,0]);
});

test("reasoning-only 502 splits unfinished rows, preserves filter/transport distinctions and bounds costs", async t => {
  const game = tempDictGame(5);
  const file = path.join(game, "yakusha", "dictionary.json");
  const requests = [];
  const server = http.createServer(async (req,res) => {
    let raw = "";
    for await (const piece of req) raw += piece;
    const body = JSON.parse(raw);
    const {items} = JSON.parse(body.messages.at(-1).content);
    requests.push([items.length,body.max_tokens,body.reasoning_effort]);
    const key = items[0].text;
    if (items.length > 1 || key === "key000") {
      return res.writeHead(502).end(JSON.stringify({error:{message:
        "WorkBuddy: an empty reply, cut at its length, the whole output spent on reasoning (sensitive)"}}));
    }
    if (key === "key001") return res.writeHead(502).end("generic gateway error");
    if (key === "key002") return res.end(JSON.stringify({choices:[{finish_reason:"content_filter"}]}));
    if (key === "key003") return req.socket.destroy();
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({translations:[{i:0,t:"已翻译"}]})}}]}));
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  t.after(() => server.close());
  const retryKeys = ["key004","key003","key002","key001","key000"];
  const result = await runGuiCommand("translate",[game],{flags:{
    provider:"compatible",model:"demo","base-url":"http://127.0.0.1:"+server.address().port+"/v1",
    "api-key":"test","max-tokens":8192,"reasoning-effort":"low",retryKeys,
  }});
  assert.deepEqual(requests.map(x=>x[0]),[5,3,2,2,1,1,1,1,1]);
  assert.ok(requests.every(([,limit,effort])=>limit===8192 && effort==="low"));
  assert.deepEqual([result.budgetHits,result.reasoningBudget,result.filtered,result.failedBatches,result.networkFailed],[5,1,1,2,1]);
  assert.deepEqual([result.recoveryRequests,result.recovered,result.translated],[8,1,1]);
  assert.deepEqual(result.retryRequestIndices,[1,3]);
  assert.equal(result.formatRejected,undefined);
  const saved = fs.readFileSync(file,"utf8");
  assert.doesNotMatch(saved+JSON.stringify(result),/sensitive|gateway error/);
  const entries = JSON.parse(saved).entries;
  assert.deepEqual(Object.values(entries).map(e=>e.error),["E_REASONING_BUDGET","E_REQUEST_FAILED","E_CONTENT_FILTER","E_NETWORK",undefined]);
  assert.equal(entries.key004.text,"已翻译");
});

test("GUI counts mixed failures separately, preserves old translations and respects target language", async t => {
  const game = tempDictGame(6);
  const file = path.join(game, "yakusha", "dictionary.json");
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  data.entries.key005.text = "舊譯";
  fs.writeFileSync(file, JSON.stringify(data));
  let calls = 0;
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const {items} = JSON.parse(JSON.parse(body).messages.at(-1).content);
    calls++;
    const key = items[0].text;
    if (key === "key000") return res.writeHead(503).end();
    const finish_reason = key === "key001" ? "content_filter" : key === "key002" ? "length" : "stop";
    const content = key === "key003" ? "malformed" : JSON.stringify({translations:[{i:0,t:"開始遊戲"}]});
    res.end(JSON.stringify({choices:[{finish_reason, message:{content}}]}));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const translate = flags => runGuiCommand("translate", [game], {flags:{
    provider:"compatible", model:"test", "base-url":"http://127.0.0.1:" + server.address().port + "/v1",
    "api-key":"mock-only", "api-format":"chat-completions", "translation-mode":"simple", "batch-size":1, ...flags,
  }});
  const result = await translate({"target-lang":"Traditional Chinese"});
  assert.equal(calls, 5);
  assert.equal(result.rejected, 4);
  assert.deepEqual([result.failedBatches, result.filtered, result.truncated, result.formatRejected], [1,1,1,1]);
  assert.equal(result.corrections, undefined);
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(saved.entries.key004.text, "開始遊戲");
  assert.equal(saved.entries.key000.error, "E_REQUEST_FAILED");
  saved.entries.key004.text = "";
  fs.writeFileSync(file, JSON.stringify(saved));
  const retry = await translate({skipFiltered:true});
  assert.equal(calls, 9);
  assert.equal(retry.corrections.count, 1);
  const {entries} = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(entries.key004.text, "开始游戏");
  assert.equal(entries.key005.text, "舊譯");
  // The renderer must be able to select the network failure alone even if
  // dictionary order differs from selection order and both rows were filtered.
  entries.key000.error = "E_CONTENT_FILTER";
  fs.writeFileSync(file, JSON.stringify({...saved, entries}));
  const mixed = await translate({retryKeys:["key002", "key001", "key000", "key003"]});
  assert.deepEqual(mixed.retryRequestIndices, [2]);
  assert.deepEqual([mixed.failedBatches, mixed.filtered, mixed.truncated, mixed.formatRejected], [1,1,1,1]);
  const latest = JSON.parse(fs.readFileSync(file, "utf8")).entries;
  assert.equal(latest.key000.error, "E_CONTENT_FILTER");
  assert.equal(latest.key001.error, "E_CONTENT_FILTER");
  assert.equal(result.retryRequestIndices, undefined);
});

test("simple translation seeds exact terms, then sends only relevant names and verifies drift", async t => {
  const game = tempDictGame(0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const line = "\\C[2]ミナと港町へ\\C[0]\n出発！";
  const target = "\\C[2]和米娜去港城\\C[0]\n出发！";
  const entries = {
    [line]: { text:"", contexts:["Map001.json:401"] },
    "港町": { text:"", contexts:["MapInfos.json:name"] },
    "ミナ": { text:"", contexts:["Actors.json:name"] },
  };
  fs.writeFileSync(file, JSON.stringify({format:"yakusha/1", entries}));
  fs.writeFileSync(path.join(game, "yakusha", "glossary.json"), "\uFEFF" + JSON.stringify({
    entries: { "港町":"港城", "古都":"故都" }, locked:["港町"],
  }));
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) body += chunk;
    const {messages} = JSON.parse(body);
    const {items} = JSON.parse(messages.at(-1).content);
    requests.push({keys:items.map(item => item.text), prompt:messages[0].content});
    const translations = items.map(({i,text}) => ({ i, text:text === "ミナ" ? "米娜" : target }));
    res.end(JSON.stringify({ choices:[{ message:{ content:JSON.stringify({translations}) } }] }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const result = await runGuiCommand("translate", [game], { flags:{
    provider:"compatible", model:"test", "base-url":"http://127.0.0.1:" + server.address().port + "/v1",
    "api-key":"mock-only", "api-format":"chat-completions", "translation-mode":"simple",
  } });
  assert.equal(result.ok, true, result.error?.message);
  assert.deepEqual(requests.map(r => r.keys), [["ミナ"], [line]]);
  assert.match(requests[1].prompt, /"ミナ" -> "米娜"/);
  assert.match(requests[1].prompt, /"港町" -> "港城"/);
  assert.doesNotMatch(requests[1].prompt, /古都|故都/);
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(saved.entries["港町"].text, "港城");
  assert.equal(saved.entries[line].text, target);
  const verify = () => runGuiCommand("verify", [game], {flags:{"require-complete":true}});
  assert.deepEqual((await verify()).counts, {});
  saved.entries[line].text = target.replace("港城", "港口");
  fs.writeFileSync(file, JSON.stringify(saved));
  assert.deepEqual((await verify()).counts, {term:1});
  saved.entries[line].text = target.replace("米娜", "美娜");
  fs.writeFileSync(file, JSON.stringify(saved));
  const nameDrift = await verify();
  assert.deepEqual(nameDrift.counts, {term:1});
  assert.equal(nameDrift.problems[0].name, "ミナ");
  assert.equal(fs.existsSync(path.join(game, "yakusha", "ocr-results.json")), false);
});

/**
 * Run the CLI as a child process and parse its single --json envelope.
 * @returns {{ code: number, summary: Record<string, unknown> }}
 */
function cliJson(args) {
  const result = spawnSync(process.execPath, [BIN, ...args, "--json"], {
    encoding: "utf8",
    env: cleanEnv(),
    timeout: 60000,
  });
  assert.equal(result.stdout?.endsWith("\n"), true, "stdout must end with a newline");
  const lines = result.stdout.trimEnd().split("\n");
  assert.equal(lines.length, 1, "exactly one JSON line, got: " + lines.length);
  return { code: result.status === null ? 1 : result.status, summary: JSON.parse(lines[0]) };
}

/** Normalize the tmp root so the two runs can be compared. */
function normalizePath(value) {
  return typeof value === "string"
    ? value.split(path.sep).join("/").replace(/-cli\//g, "/")
    : value;
}

/** Compare the GUI envelope against the CLI --json envelope key for key. */
function assertMatchesCli(gui, cli, label) {
  const name = label || String(gui.command);
  assert.equal(gui.schema, cli.summary.schema, name + ": schema");
  assert.equal(gui.command, cli.summary.command, name + ": command");
  assert.equal(gui.ok, cli.summary.ok, name + ": ok");
  assert.equal(gui.outcome, cli.summary.outcome, name + ": outcome");
  assert.deepEqual(gui.error, cli.summary.error, name + ": error");
  for (const key of Object.keys(cli.summary)) {
    if (["schema", "command", "ok", "outcome", "error"].includes(key)) continue;
    if (key === "elapsedMs") {
      assert.equal(typeof gui[key], "number", name + ": elapsedMs type");
      continue;
    }
    assert.deepEqual(normalizePath(gui[key]), normalizePath(cli.summary[key]), name + ": " + key);
  }
}

test("gui handlers: the allowlist includes the image inventory command", () => {
  assert.deepEqual([...GUI_COMMANDS].sort(), [
    "config", "doctor", "export", "extract", "images", "import", "install", "launch", "ocr",
    "scan", "speaker", "status", "terms", "translate", "uninstall", "verify",
  ]);
});

test("gui handlers: scan resolves to the CLI --json envelope", async () => {
  const game = tempGame();
  const gui = await runGuiCommand("scan", [game]);
  assertMatchesCli(gui, cliJson(["scan", game]), "scan");
});

test("gui handlers: the scan envelope carries the engine capabilities", async () => {
  const game = tempGame();
  const gui = await runGuiCommand("scan", [game]);
  assert.deepEqual(gui.capabilities, {
    extract: true,
    export: true,
    runtime: "plugin",
    launch: true,
    debuggable: true,
    attach: false,
    liveReload: false,
  });
});

test("gui handlers: E_NOT_PROJECT comes back as the documented error envelope", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-empty-"));
  const gui = await runGuiCommand("scan", [dir]);
  assert.equal(gui.ok, false);
  assert.equal(gui.outcome, "error");
  assert.equal(gui.error.code, "E_NOT_PROJECT");
  const cli = cliJson(["scan", dir]);
  assert.equal(cli.code, 2);
  assert.deepEqual(gui.error, cli.summary.error);
});

test("gui handlers: unknown commands are refused with E_USAGE", async () => {
  const gui = await runGuiCommand("nosuch", ["x"]);
  assert.equal(gui.ok, false);
  assert.equal(gui.error.code, "E_USAGE");
  assert.match(gui.error.message, /unknown command/);
});

test("gui handlers: install and uninstall round-trip against the CLI", async () => {
  const game = tempGame();
  const cliGame = game + "-cli";
  fs.cpSync(game, cliGame, { recursive: true });
  const installed = await runGuiCommand("install", [game]);
  const cliInstalled = cliJson(["install", cliGame]);
  assertMatchesCli(installed, cliInstalled, "install");
  const removed = await runGuiCommand("uninstall", [game]);
  const cliRemoved = cliJson(["uninstall", cliGame]);
  assertMatchesCli(removed, cliRemoved, "uninstall");
});

test("gui handlers: translate dry-run matches the CLI and never builds a provider", async () => {
  const game = tempDictGame(6);
  const gui = await runGuiCommand("translate", [game], { flags: { "dry-run": true, provider: "mock" } });
  assertMatchesCli(gui, cliJson(["translate", game, "--dry-run", "--provider", "mock"]), "translate --dry-run");
});

test("gui handlers: progress and warning callbacks fire", async () => {
  const game = tempDictGame(6);
  const seen = [];
  const warnings = [];
  const gui = await runGuiCommand("translate", [game], {
    flags: { "dry-run": true, provider: "mock" },
    onProgress: (progress) => seen.push(progress),
    onWarning: (line) => warnings.push(line),
  });
  assert.equal(gui.ok, true);
  assert.ok(seen.length > 0, "progress fired");
  assert.equal(seen[0].done, 0);
  assert.deepEqual(warnings, [], "a dry run over a clean fixture warns nothing");
});

test("gui handlers: launchInvocation mirrors the CLI argv shape", () => {
  assert.deepEqual(launchInvocation("D:/games/x"), { args: ["D:/games/x"], flags: {} });
  assert.deepEqual(launchInvocation("D:/games/x", "D:/games/x/game.exe"), { args: ["D:/games/x"], flags: { exe: "D:/games/x/game.exe" } });
  assert.deepEqual(launchInvocation("D:/games/x", "D:/games/x/game.exe", "japanese"), { args: ["D:/games/x"], flags: { exe: "D:/games/x/game.exe", locale: "japanese" } });
});

test("gui handlers: launch without an .exe resolves to the CLI E_EXE envelope", async () => {
  const game = tempGame();
  const gui = await runGuiCommand("launch", [game]);
  assert.equal(gui.ok, false);
  assert.equal(gui.error.code, "E_EXE");
  const cli = cliJson(["launch", game]);
  assert.equal(cli.code, 2);
  assert.deepEqual(gui.error, cli.summary.error);
  assert.deepEqual(gui.error.details.candidates, []);
});

test("gui handlers: launch refuses non-projects exactly like the CLI", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-gui-empty-"));
  const gui = await runGuiCommand("launch", [dir]);
  assert.equal(gui.ok, false);
  assert.equal(gui.error.code, "E_NOT_PROJECT");
  assert.deepEqual(gui.error, cliJson(["launch", dir]).summary.error);
});

test("gui handlers: --exe that does not exist resolves to the CLI E_EXE envelope", async () => {
  const game = tempGame();
  const gui = await runGuiCommand("launch", [game], { flags: { exe: "nope.exe" } });
  assert.equal(gui.ok, false);
  assert.equal(gui.error.code, "E_EXE");
  const cli = cliJson(["launch", game, "--exe", "nope.exe"]);
  assert.deepEqual(gui.error, cli.summary.error);
  assert.match(gui.error.message, /no nope\.exe in /);
});
