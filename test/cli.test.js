/**
 * End to end CLI tests.
 *
 * These run the real binary the way a user would, on a throwaway copy of the
 * fixture, so argument parsing, JSON output, exit codes and the install /
 * uninstall round trip are all exercised together.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, "..", "bin", "yakusha.js");
const FIXTURE = path.join(HERE, "fixtures", "mini-mz");
// The config file is user level, so a developer machine would otherwise leak a
// real provider/model/key into every command. One empty directory per process
// keeps the suite hermetic without giving each spawn a fresh file.
const CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-cli-config-"));

/** @returns {string} a private copy of the fixture, safe to mutate */
export function tempGame() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-cli-"));
  const game = path.join(dir, "game");
  fs.cpSync(FIXTURE, game, { recursive: true });
  return game;
}

/**
 * A child environment with every yakusha / provider variable removed.
 *
 * The suite must not inherit a developer's YAKUSHA_* or OPENAI_API_KEY: a
 * machine with a real key configured would otherwise change what a test sees.
 *
 * @returns {Record<string, string|undefined>}
 */
function cleanEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^YAKUSHA_/i.test(key) || /^OPENAI_API_KEY$/i.test(key)) delete env[key];
  }
  env.YAKUSHA_CONFIG_DIR = CONFIG_DIR;
  return env;
}

/** @returns {{ code: number, stdout: string, stderr: string }} */
function run(args) {
  try {
    const stdout = execFileSync(process.execPath, [BIN, ...args], { encoding: "utf8", env: cleanEnv() });
    return { code: 0, stdout, stderr: "" };
  } catch (error) {
    return {
      code: error.status === undefined ? 1 : error.status,
      stdout: error.stdout || "",
      stderr: error.stderr || "",
    };
  }
}

test("cli: scan reports the fixture and exits 0", () => {
  const game = tempGame();
  const result = run(["scan", game, "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.engine, "mz");
  assert.equal(summary.uniqueStrings, 32);
  assert.equal(summary.totalStrings, 32);
  assert.equal(summary.perFile["CommonEvents.json"] > 0, true);
});

test("cli: scan keeps long file names apart from their counts", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-cli-renpy-"));
  const game = path.join(dir, "game");
  fs.cpSync(path.join(HERE, "fixtures", "renpy-extract", "rpy"), game, { recursive: true });
  const name = "very_long_script_name_that_exceeds_24.rpy";
  fs.writeFileSync(path.join(game, "game", name), 'label start:\n    "Hello."\n    return\n', "utf8");

  const result = run(["scan", game]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, new RegExp("  game/" + name + " 1\\n"));
});

test("cli: install --embed on Ren'Py is a usage error, not a silent no-op", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-cli-renpy-embed-"));
  const game = path.join(dir, "game");
  fs.cpSync(path.join(HERE, "fixtures", "renpy-extract", "rpy"), game, { recursive: true });
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["Alpha line one."].text = "第一行。";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  // The Ren'Py delivery is a translation script whose old/new pairs are inline,
  // so --embed has no separate mode to select: like --native outside RGSS, it
  // must fail loudly instead of falling back to the plain install.
  const result = run(["install", game, "--embed", "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_USAGE");
  assert.match(body.error.message, /install --embed applies to RPG Maker games only/);
  // And nothing was written: the translation file only appears on a plain
  // install, which still works.
  assert.equal(fs.existsSync(path.join(game, "game", "yakusha_translation.rpy")), false);
  const plain = run(["install", game, "--json"]);
  assert.equal(plain.code, 0, plain.stdout + plain.stderr);
  assert.equal(fs.existsSync(path.join(game, "game", "yakusha_translation.rpy")), true);
});
test("cli: extract writes a dictionary with empty targets", () => {
  const game = tempGame();
  assert.equal(run(["extract", game, "--json"]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  assert.equal(fs.existsSync(file), true);
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(dict.format, "yakusha/1");
  assert.equal(Object.keys(dict.entries).length, 32);
  assert.equal(Object.values(dict.entries).every((e) => e.text === ""), true);
});

test("cli: extract keeps existing translations and only adds new keys", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["ポーション"].text = "药水";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const again = run(["extract", game, "--json"]);
  assert.equal(again.code, 0);
  assert.equal(JSON.parse(again.stdout).added, 0);
  const kept = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(kept.entries["ポーション"].text, "药水");
});

test("cli: status counts translated entries", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const before = JSON.parse(run(["status", game, "--json"]).stdout);
  assert.deepEqual([before.translated, before.total, before.pending], [0, 32, 32]);

  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["ポーション"].text = "药水";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const after = JSON.parse(run(["status", game, "--json"]).stdout);
  assert.deepEqual([after.translated, after.total, after.pending], [1, 32, 31]);
});

test("cli: --dry-run uses the mock provider and writes nothing", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const before = fs.readFileSync(file, "utf8");

  const result = run(["translate", game, "--dry-run", "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.dryRun, true);
  assert.equal(summary.translated, 32);
  assert.equal(fs.readFileSync(file, "utf8"), before);
});

test("cli: translate --limit below 1 is a usage error, not a smaller run", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  for (const raw of ["0", "-3", "2.5", "abc"]) {
    const result = run(["translate", game, "--dry-run", "--limit", raw, "--json"]);
    assert.equal(result.code, 2, "limit " + raw + ": " + result.stderr);
    const body = JSON.parse(result.stdout);
    assert.equal(body.error.code, "E_USAGE", "limit " + raw);
    assert.equal(body.error.message, "translate --limit must be a whole number of entries (at least 1), not " + raw);
  }
  const result = run(["translate", game, "--dry-run", "--limit", "1", "--json"]);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).translated, 1);
});

test("cli: translate run-shape numbers below 1 are usage errors", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const cases = [
    [["--batch-size", "0"], "translate --batch-size must be a whole number of entries per request (at least 1), not 0"],
    [["--batch-size", "-5"], "translate --batch-size must be a whole number of entries per request (at least 1), not -5"],
    [["--batch-size", "abc"], "translate --batch-size must be a whole number of entries per request (at least 1), not abc"],
    [["--char-budget", "-100"], "translate --char-budget must be a whole number of characters per request (at least 1), not -100"],
    [["--concurrency", "0"], "translate --concurrency must be a whole number of parallel requests (at least 1), not 0"],
    [["--timeout", "-1"], "translate --timeout must be a whole number of milliseconds (at least 1), not -1"],
    [["--max-tokens", "-100"], "translate --max-tokens must be a whole number of tokens (at least 1), not -100"],
  ];
  for (const [extra, message] of cases) {
    const result = run(["translate", game, "--dry-run", ...extra, "--json"]);
    assert.equal(result.code, 2, extra.join(" ") + ": " + result.stderr);
    const body = JSON.parse(result.stdout);
    assert.equal(body.error.code, "E_USAGE", extra.join(" "));
    assert.equal(body.error.message, message);
  }
  const ok = run(["translate", game, "--dry-run", "--batch-size", "2", "--char-budget", "100", "--concurrency", "1", "--timeout", "5000", "--max-tokens", "512", "--json"]);
  assert.equal(ok.code, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).translated, 32);
});

test("cli: translate --glossary pointing at a directory is an I/O error", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const dir = path.join(game, "glossdir");
  fs.mkdirSync(dir);
  const result = run(["translate", game, "--dry-run", "--glossary", dir, "--json"]);
  assert.equal(result.code, 2, result.stderr);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_IO");
  // The message echoes the absolute path, but the envelope rewrites the home
  // directory to ~, so only the shape is stable here.
  assert.ok(body.error.message.startsWith("cannot read glossary: "), body.error.message);
  assert.ok(body.error.message.endsWith(" (is a directory)"), body.error.message);
});

test("cli: import --from pointing at a directory is an I/O error", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const from = path.join(game, "data");
  const result = run(["import", game, "--from", from, "--format", "json", "--json"]);
  assert.equal(result.code, 2, result.stderr);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_IO");
  assert.ok(body.error.message.startsWith("cannot read "), body.error.message);
  assert.ok(body.error.message.endsWith(": is a directory"), body.error.message);
});

test("cli: translate --context that matches nothing warns instead of a silent 0/0", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);

  // execFileSync drops stderr when the process succeeds, so this one test uses
  // spawnSync to see the warning channel.
  const spawn = (args) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", env: cleanEnv() });

  const result = spawn(["translate", game, "--provider", "mock", "--context", "Nowhere.json", "--json"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).translated, 0);
  assert.match(result.stderr, /no pending entries match --context Nowhere\.json/);

  const repeated = spawn(["translate", game, "--provider", "mock", "--context", "A.json", "--context", "B.json", "--json"]);
  assert.equal(repeated.status, 0, repeated.stderr);
  assert.match(repeated.stderr, /no pending entries match --context A\.json, B\.json/);

  const matching = spawn(["translate", game, "--provider", "mock", "--context", "Items.json", "--json"]);
  assert.equal(matching.status, 0, matching.stderr);
  assert.doesNotMatch(matching.stderr, /no pending entries match/);
});

test("cli: --glossary-only applies a term base without a provider", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const glossary = path.join(game, "terms.json");
  fs.writeFileSync(glossary, JSON.stringify({ entries: { "ポーション": "药水", "はい": "是" } }), "utf8");

  const result = run(["translate", game, "--glossary-only", "--glossary", glossary, "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.translated, 2);
  assert.equal(summary.provider, "glossary");

  const dict = JSON.parse(fs.readFileSync(path.join(game, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(dict.entries["ポーション"].text, "药水");
});

test("cli: repeating --context widens the filter instead of overwriting it", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);

  // Items.json:name and Skills.json:name are disjoint contexts, so a single
  // value can never select both. The repeated form must union them.
  const items = JSON.parse(run(["translate", game, "--dry-run", "--context", "Items.json", "--json"]).stdout);
  const skills = JSON.parse(run(["translate", game, "--dry-run", "--context", "Skills.json", "--json"]).stdout);
  const both = JSON.parse(run(["translate", game, "--dry-run", "--context", "Items.json", "--context", "Skills.json", "--json"]).stdout);
  assert.ok(items.translated > 0, "Items.json should match something");
  assert.ok(skills.translated > 0, "Skills.json should match something");
  assert.equal(both.translated, items.translated + skills.translated);
});

test("cli: install then uninstall restores plugins.js byte for byte", () => {
  const game = tempGame();
  const before = fs.readFileSync(path.join(game, "js", "plugins.js"));

  const installed = run(["install", game, "--json"]);
  assert.equal(installed.code, 0, installed.stderr);
  const info = JSON.parse(installed.stdout);
  assert.equal(info.registered, true);
  assert.equal(info.state, "added");
  assert.equal(fs.existsSync(info.pluginPath), true);
  assert.equal(fs.existsSync(path.join(game, "js", "plugins.js.yakusha-backup")), true);
  // RPG Maker writes one compact object per line, and so must we.
  assert.match(fs.readFileSync(path.join(game, "js", "plugins.js"), "utf8"), /\{"name":"YAKUSHA_Translator"/);

  const removed = run(["uninstall", game, "--json"]);
  assert.equal(removed.code, 0, removed.stderr);
  assert.equal(JSON.parse(removed.stdout).restored, true);
  assert.deepEqual(fs.readFileSync(path.join(game, "js", "plugins.js")), before);
  assert.equal(fs.existsSync(info.pluginPath), false);
});

test("cli: install --dry-run writes nothing on the plugin tier", () => {
  const game = tempGame();
  const plugins = path.join(game, "js", "plugins.js");
  const before = fs.readFileSync(plugins);

  const result = run(["install", game, "--dry-run"]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /dry run   : nothing written/);
  assert.equal(fs.existsSync(path.join(game, "js", "plugins", "YAKUSHA_Translator.js")), false);
  assert.equal(fs.existsSync(plugins + ".yakusha-backup"), false);
  assert.deepEqual(fs.readFileSync(plugins), before);
});

test("cli: uninstall --dry-run reports the plan and leaves the install alone", () => {
  const game = tempGame();
  assert.equal(run(["install", game]).code, 0);
  const plugins = path.join(game, "js", "plugins.js");
  const plugin = path.join(game, "js", "plugins", "YAKUSHA_Translator.js");
  const installed = fs.readFileSync(plugins);
  const backup = plugins + ".yakusha-backup";

  const result = run(["uninstall", game, "--dry-run"]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /plugin removed/);
  assert.match(result.stdout, /plugins\.js restored from backup/);
  assert.match(result.stdout, /dry run   : nothing written/);
  assert.equal(fs.existsSync(plugin), true);
  assert.equal(fs.existsSync(backup), true);
  assert.deepEqual(fs.readFileSync(plugins), installed);

  const real = run(["uninstall", game, "--json"]);
  assert.equal(real.code, 0, real.stderr);
  assert.equal(JSON.parse(real.stdout).removed, true);
  assert.equal(fs.existsSync(plugin), false);
});

test("cli: install --embed writes the translations into the plugin file", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["ポーション"].text = "药水";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const result = run(["install", game, "--embed", "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const source = fs.readFileSync(JSON.parse(result.stdout).pluginPath, "utf8");
  assert.match(source, /const EMBEDDED = \{/);
  assert.match(source, /药水/);
});

test("cli: an unknown command fails with a usage message", () => {
  const result = run(["nope", tempGame()]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /unknown command: nope/);
});

test("cli: a directory that is not a game fails politely", () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-empty-"));
  const result = run(["scan", empty]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /not an RPG Maker project/);
});

test("cli: a path that does not exist is reported as missing, not searched upward", () => {
  // The adapters walk up from the directory they are given, so a typo used to
  // resolve to the nearest parent that looks like a game — and extract would
  // write a dictionary there. The parent here holds a stray .xp3, which the
  // Kirikiri adapter accepts as a project root, so this is the exact shape of
  // the accident rather than a hypothetical one.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-missing-"));
  fs.writeFileSync(path.join(dir, "stray.xp3"), "XP3\r\n \n\x1a", "latin1");
  const missing = path.join(dir, "no-such-game");

  const result = run(["scan", missing, "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_NOT_PROJECT");
  assert.match(body.error.message, /^no such directory: /);
  // The envelope rewrites the home directory to "~", so compare the tail.
  assert.equal(body.error.message.endsWith("no-such-game"), true);
});

test("cli: a file path is reported as not a directory", () => {
  const game = tempGame();
  const file = path.join(game, "js", "rmmz_core.js");
  const result = run(["extract", file, "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_NOT_PROJECT");
  assert.match(body.error.message, /^not a directory: /);
});

test("cli: an empty option value is a usage error, not a path into the cwd", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  // "" resolves to the current directory, so a lenient parser would try to
  // write a report over a folder and report E_IO instead of the real mistake.
  const result = run(["verify", game, "--write-report", "", "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_USAGE");
  assert.match(body.error.message, /option --write-report requires a value/);

  const inline = run(["verify", game, "--write-report=", "--json"]);
  assert.equal(inline.code, 2);
  assert.equal(JSON.parse(inline.stdout).error.code, "E_USAGE");
});

test("cli: a game nested in a subfolder is found from the parent", () => {
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-outer-"));
  const inner = path.join(outer, "the game");
  fs.cpSync(FIXTURE, inner, { recursive: true });
  const result = run(["scan", outer, "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, true);
  assert.equal(path.resolve(summary.root), path.resolve(inner));
  assert.equal(summary.uniqueStrings, 32);
});

test("cli: two games in one folder ask for a specific one", () => {
  const outer = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-many-"));
  fs.cpSync(FIXTURE, path.join(outer, "a"), { recursive: true });
  fs.cpSync(FIXTURE, path.join(outer, "b"), { recursive: true });
  const result = run(["scan", outer]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /found 2 RPG Maker projects/);
});

test("cli: verify reports problems and sets ok from the error count", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["ポーション"].text = "药水";
  // An echo of a Japanese source is the defect that must fail a release.
  const echoed = Object.keys(dict.entries).find((key) => key !== "ポーション" && /[\u3041-\u3096\u30a1-\u30fa]/.test(key));
  assert.equal(typeof echoed, "string");
  dict.entries[echoed].text = echoed;
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  // A release script gates on the exit code ("verify && install"), so an error
  // must fail the command while still printing the full report on stdout.
  const result = run(["verify", game, "--json"]);
  assert.equal(result.code, 1, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, false);
  assert.equal(summary.translated, 2);
  assert.equal(summary.errors, 1);
  assert.equal(summary.counts.echo, 1);
  assert.equal(path.resolve(summary.file), path.resolve(file));
});

test("cli: verify exits 0 when every finding is a warning", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  // A kana leftover is a style finding, not corruption: it must not stop a
  // release, otherwise every run of onomatopoeia turns the gate red.
  dict.entries["ポーション"].text = "药水";
  dict.entries["はい"].text = "是ッ";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const result = run(["verify", game]);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /OK with \d+ warning/);
});

test("cli: verify --fail-on warning fails a run that only has warnings", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["ポーション"].text = "药水";
  dict.entries["はい"].text = "是ッ";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const relaxed = run(["verify", game, "--fail-on", "error", "--json"]);
  assert.equal(relaxed.code, 0, relaxed.stderr);
  assert.equal(JSON.parse(relaxed.stdout).ok, true);

  const strict = run(["verify", game, "--fail-on", "warning", "--json"]);
  assert.equal(strict.code, 1, strict.stdout + strict.stderr);
  const summary = JSON.parse(strict.stdout);
  assert.equal(summary.ok, false);
  assert.equal(summary.errors, 0);
  assert.ok(summary.warnings > 0);

  const text = run(["verify", game, "--fail-on", "warning"]);
  assert.equal(text.code, 1, text.stdout + text.stderr);
  assert.match(text.stdout, /FAILED, \d+ warning\(s\) \(--fail-on warning\)/);
});

test("cli: verify rejects an unknown --fail-on level", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const result = run(["verify", game, "--fail-on", "warn", "--json"]);
  assert.equal(result.code, 2, result.stderr);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_USAGE");
  assert.match(body.error.message, /verify --fail-on must be error or warning, not warn/);
});

test("cli: verify on a dictionary with no translations is clean", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const result = run(["verify", game, "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, true);
  assert.deepEqual(summary.problems, []);
  assert.equal(summary.translated, 0);
});

test("cli: verify --require-complete fails while entries are untranslated", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);

  // An empty target is not a finding: the default gate stays green.
  const relaxed = run(["verify", game, "--json"]);
  assert.equal(relaxed.code, 0, relaxed.stderr);
  assert.ok(JSON.parse(relaxed.stdout).pending > 0);

  const strict = run(["verify", game, "--require-complete", "--json"]);
  assert.equal(strict.code, 1, strict.stdout + strict.stderr);
  const summary = JSON.parse(strict.stdout);
  assert.equal(summary.ok, false);
  assert.ok(summary.pending > 0);
  assert.deepEqual(summary.problems, []);

  const text = run(["verify", game, "--require-complete"]);
  assert.equal(text.code, 1, text.stdout + text.stderr);
  assert.match(text.stdout, /result    : FAILED, \d+ untranslated \(--require-complete\)/);
});

test("cli: verify --fail-on warning writes a failed markdown report", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["ポーション"].text = "药水";
  dict.entries["はい"].text = "是ッ";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const report = path.join(game, "verify-report.md");
  const result = run(["verify", game, "--fail-on", "warning", "--write-report", report]);
  assert.equal(result.code, 1, result.stdout + result.stderr);
  const markdown = fs.readFileSync(report, "utf8");
  assert.match(markdown, /\| fail-on \| warning \|/);
  assert.match(markdown, /\*\*FAILED: \d+ warning\(s\) under --fail-on warning\*\*/);
  assert.doesNotMatch(markdown, /nothing blocks a release/);
});

test("cli: verify --glossary flags only translations missing the expected term", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  const glossary = path.join(game, "custom.json");
  fs.writeFileSync(glossary, JSON.stringify({ entries: { "ポーション": "药水" } }));
  const args = ["verify", game, "--glossary", glossary, "--kind", "term", "--fail-on", "warning", "--json"];

  dict.entries["ポーション"].text = "药水";
  fs.writeFileSync(file, JSON.stringify(dict));
  const match = run(args);
  assert.equal(match.code, 0, match.stdout);
  assert.deepEqual(JSON.parse(match.stdout).counts, {});

  dict.entries["ポーション"].text = "药剂";
  fs.writeFileSync(file, JSON.stringify(dict));
  const mismatch = run(args);
  assert.equal(mismatch.code, 1, mismatch.stdout);
  assert.deepEqual(JSON.parse(mismatch.stdout).counts, { term: 1 });
});

test("cli: verify --kind limits the report to one kind", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  const key = Object.keys(dict.entries).find((k) => /[\u3041-\u3096\u30a1-\u30fa]/.test(k));
  dict.entries[key].text = key;
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const kana = JSON.parse(run(["verify", game, "--kind", "kana", "--json"]).stdout);
  assert.equal(kana.counts.echo, undefined);
  assert.equal(kana.counts.kana >= 1, true);
  const echo = JSON.parse(run(["verify", game, "--kind=echo", "--json"]).stdout);
  assert.deepEqual(echo.counts, { echo: 1 });
});

test("cli: verify rejects an unknown --kind instead of filtering it away", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const result = run(["verify", game, "--kind", "bogus", "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.ok, false);
  assert.equal(body.outcome, "error");
  assert.equal(body.error.code, "E_USAGE");
  assert.match(body.error.message, /unknown verify kind: bogus/);
  assert.match(
    body.error.message,
    /expected one of: kana, echo, codes, slots, lines, width, no-text, trad, speaker, rejected/
  );
});

test("cli: verify --kind width without --max-length is a usage error", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  // Without a limit the width check has nothing to compare against, so the
  // report could only ever be empty: reject the combination like 0.19
  // rejects a misspelt kind instead of answering "problems: none".
  const bare = run(["verify", game, "--kind", "width", "--json"]);
  assert.equal(bare.code, 2);
  const body = JSON.parse(bare.stdout);
  assert.equal(body.ok, false);
  assert.equal(body.outcome, "error");
  assert.equal(body.error.code, "E_USAGE");
  assert.match(body.error.message, /verify --kind width needs --max-length/);
  // The guard also fires when width is only one of the requested kinds, and
  // an explicit 0 is the same "off" value as omitting the flag.
  const mixed = run(["verify", game, "--kind", "kana,width", "--json"]);
  assert.equal(mixed.code, 2);
  assert.equal(JSON.parse(mixed.stdout).error.code, "E_USAGE");
  const zero = run(["verify", game, "--kind", "width", "--max-length", "0", "--json"]);
  assert.equal(zero.code, 2);
  // With a real limit the combination is valid and the run stays clean.
  const ok = run(["verify", game, "--kind", "width", "--max-length", "5", "--json"]);
  assert.equal(ok.code, 0, ok.stdout + ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout).counts, {});
});
test("cli: verify needs a dictionary first", () => {
  const game = tempGame();
  const result = run(["verify", game]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /no dictionary yet/);
});

test("cli: verify --write-report writes the findings even when the run fails", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  const echoed = Object.keys(dict.entries).find((key) => /[\u3041-\u3096\u30a1-\u30fa]/.test(key));
  assert.equal(typeof echoed, "string");
  dict.entries[echoed].text = echoed;
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const report = path.join(game, "yakusha", "verify-report.md");
  const result = run(["verify", game, "--write-report", report, "--json"]);
  // The echo is an error, so the command fails - and the report is written
  // anyway, because a failed run is exactly when somebody needs to read it.
  assert.equal(result.code, 1, result.stderr);
  assert.equal(path.resolve(JSON.parse(result.stdout).report), path.resolve(report));
  const markdown = fs.readFileSync(report, "utf8");
  assert.match(markdown, /# yakusha verify report/);
  assert.match(markdown, /FAILED: 1 error/);
  assert.ok(markdown.includes(echoed), "the echoed line should be quoted in the report");
});

test("cli: verify --write-report prints the path and creates parent folders", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const report = path.join(game, "out", "nested", "report.md");
  const result = run(["verify", game, "--write-report", report]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /report    : /);
  assert.ok(fs.existsSync(report));
  assert.match(fs.readFileSync(report, "utf8"), /\*\*OK\*\*/);
});

test("cli: verify --write-report reports an unusable path as E_IO", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const blocker = path.join(game, "blocked");
  fs.writeFileSync(blocker, "not a directory\n", "utf8");
  const result = run(["verify", game, "--write-report", path.join(blocker, "report.md"), "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_IO");
  assert.match(body.error.message, /cannot write report file/);
});
test("cli: verify --report-format sarif writes a SARIF 2.1.0 document", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  const echoed = Object.keys(dict.entries).find((key) => /[\u3041-\u3096\u30a1-\u30fa]/.test(key));
  assert.equal(typeof echoed, "string");
  dict.entries[echoed].text = echoed;
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  const report = path.join(game, "yakusha", "verify-report.sarif");
  const result = run(["verify", game, "--write-report", report, "--report-format", "sarif", "--json"]);
  assert.equal(result.code, 1, result.stderr);
  const body = JSON.parse(result.stdout);
  assert.equal(body.reportFormat, "sarif");
  assert.equal(path.resolve(body.report), path.resolve(report));
  const document = JSON.parse(fs.readFileSync(report, "utf8"));
  assert.equal(document.version, "2.1.0");
  assert.equal(document.runs[0].tool.driver.name, "yakusha");
  assert.ok(document.runs[0].results.some((entry) => entry.ruleId === "yakusha/verify/echo"));
});

test("cli: verify rejects an unknown --report-format", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const result = run(["verify", game, "--write-report", path.join(game, "x.txt"), "--report-format", "json", "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_USAGE");
  assert.match(body.error.message, /verify --report-format must be markdown or sarif, not json/);
});

test("cli: verify --report-format requires --write-report", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const result = run(["verify", game, "--report-format", "sarif", "--json"]);
  assert.equal(result.code, 2);
  const body = JSON.parse(result.stdout);
  assert.equal(body.error.code, "E_USAGE");
  assert.match(body.error.message, /verify --report-format requires --write-report/);
});


/**
 * Build a dictionary that has something to mine: a name entry plus dialogue
 * lines that mention it. The CLI fixture is too small to mine anything on its
 * own (one name, mentioned nowhere), so the corpus is written here.
 *
 * @param {string} game
 * @param {Array<[string, string, string[]?]>} rows
 */
function writeDictionary(game, rows) {
  const entries = {};
  for (const [key, text, contexts] of rows) entries[key] = { text, contexts: contexts || ["Map001.json:401"] };
  const dict = { format: "yakusha/1", game: "fixture", updatedAt: new Date(0).toISOString(), entries };
  fs.mkdirSync(path.join(game, "yakusha"), { recursive: true });
  const file = path.join(game, "yakusha", "dictionary.json");
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");
  return file;
}

/** Name entry plus six mentions, five of which use `spelling`. */
function miningRows(name, db, spelling, total = 6, mine = 5) {
  const rows = [[name, db, ["Actors.json:name"]]];
  for (let i = 0; i < total; i += 1) {
    rows.push([name + " line " + i, (i < mine ? spelling : "other") + " line " + i]);
  }
  return rows;
}

test("cli: terms reports drift and a glossary count", () => {
  const game = tempGame();
  writeDictionary(game, miningRows("ゴブリン", "哥布", "哥布林"));
  const result = run(["terms", game, "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.names, 1);
  assert.equal(summary.mined, 1);
  assert.equal(summary.glossary, 1);
  assert.equal(summary.written, null);
  assert.equal(summary.terms[0].suggested, "哥布林");
});

test("cli: terms --status filters what is listed but not what is mined", () => {
  const game = tempGame();
  writeDictionary(game, [
    ...miningRows("ゴブリン", "哥布林", "哥布林"),
    ...miningRows("アリア", "艾莉亚", "阿莉亚"),
  ]);
  const all = JSON.parse(run(["terms", game, "--json"]).stdout);
  assert.equal(all.listed, 2);
  const drift = JSON.parse(run(["terms", game, "--status", "drift", "--json"]).stdout);
  assert.equal(drift.mined, 2);
  assert.equal(drift.listed, 1);
  assert.equal(drift.terms[0].name, "アリア");
});

test("cli: terms human output stays complete when --status matches nothing", () => {
  const game = tempGame();
  writeDictionary(game, miningRows("ゴブリン", "哥布林", "哥布林"));
  // Regression: an early return used to hide the trailing glossary line, so the
  // report looked truncated exactly when the user was filtering.
  const filtered = run(["terms", game, "--status", "drift"]);
  assert.equal(filtered.code, 0, filtered.stderr);
  assert.match(filtered.stdout, /none match --status \(1 mined\)/);
  assert.match(filtered.stdout, /glossary  : 0 entries/);

  const empty = run(["terms", game, "--min-holders", "99"]);
  assert.match(empty.stdout, /terms     : none \(needs at least 99/);
  assert.match(empty.stdout, /glossary  : 0 entries/);
});

test("cli: terms --write saves a glossary translate can read", () => {
  const game = tempGame();
  writeDictionary(game, miningRows("アリア", "艾莉亚", "阿莉亚"));
  const file = path.join(game, "yakusha", "glossary.json");
  const result = run(["terms", game, "--drift-only", "--write", file, "--json"]);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).written, path.resolve(file));
  const glossary = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(glossary.entries["アリア"], "阿莉亚");

  // The file has to be accepted by translate without any conversion step.
  const applied = run(["translate", game, "--glossary", file, "--glossary-only", "--overwrite", "--json"]);
  assert.equal(applied.code, 0, applied.stderr);
  const dict = JSON.parse(fs.readFileSync(path.join(game, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(dict.entries["アリア"].text, "阿莉亚");
  assert.equal(dict.entries["アリア line 0"].text, "阿莉亚 line 0");
});

test("cli: terms --dry-run reports without writing", () => {
  const game = tempGame();
  writeDictionary(game, miningRows("ゴブリン", "哥布林", "哥布林"));
  const file = path.join(game, "yakusha", "glossary.json");
  const result = run(["terms", game, "--write", file, "--dry-run", "--json"]);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).written, null);
  assert.equal(fs.existsSync(file), false);
});

test("cli: terms needs a dictionary first", () => {
  const game = tempGame();
  const result = run(["terms", game]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /no dictionary yet/);
});

/** A source line carrying one inline speaker tag. */
function speakerLine(name, body) {
  return "<" + name + ">\u201c" + body + "\u201d";
}

test("cli: speaker repairs a kana leftover from the game's own rendering", () => {
  const game = tempGame();
  writeDictionary(game, [
    [speakerLine("ひなた", "a"), speakerLine("日向", "a")],
    [speakerLine("ひなた", "b"), speakerLine("日向", "b")],
    [speakerLine("ひなた", "c"), speakerLine("ひなた", "c")],
  ]);
  const summary = JSON.parse(run(["speaker", game, "--json"]).stdout);
  assert.equal(summary.saved, true);
  assert.equal(summary.tags, 1);
  assert.equal(summary.errorsBefore, 1);
  assert.equal(summary.errorsAfter, 0);
  const dict = JSON.parse(fs.readFileSync(path.join(game, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(dict.entries[speakerLine("ひなた", "c")].text, speakerLine("日向", "c"));
});

test("cli: speaker --dry-run reports without writing", () => {
  const game = tempGame();
  const file = writeDictionary(game, [
    [speakerLine("ひなた", "a"), speakerLine("日向", "a")],
    [speakerLine("ひなた", "b"), speakerLine("ひなた", "b")],
  ]);
  const before = fs.readFileSync(file, "utf8");
  const summary = JSON.parse(run(["speaker", game, "--dry-run", "--json"]).stdout);
  assert.equal(summary.saved, false);
  assert.equal(summary.tags, 1);
  assert.equal(fs.readFileSync(file, "utf8"), before);
});

test("cli: speaker reports no change when every name already matches", () => {
  const game = tempGame();
  writeDictionary(game, [[speakerLine("ひなた", "a"), speakerLine("日向", "a")]]);
  const result = run(["speaker", game]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /no change/);
});

test("cli: speaker --names supplies a rendering the dictionary never had", () => {
  const game = tempGame();
  writeDictionary(game, [[speakerLine("水泳部員", "a"), speakerLine("水泳部員", "a")]]);
  // No house rendering exists anywhere, so the mechanical repair cannot help.
  const stuck = JSON.parse(run(["speaker", game, "--json"]).stdout);
  assert.equal(stuck.tags, 0);
  assert.equal(stuck.errorsAfter, 1);

  const file = path.join(game, "names.json");
  fs.writeFileSync(file, JSON.stringify({ entries: { 水泳部員: "游泳社员" } }), "utf8");
  const fixed = JSON.parse(run(["speaker", game, "--names", file, "--json"]).stdout);
  assert.equal(fixed.supplied, 1);
  assert.equal(fixed.tags, 1);
  assert.equal(fixed.errorsAfter, 0);
  const dict = JSON.parse(fs.readFileSync(path.join(game, "yakusha", "dictionary.json"), "utf8"));
  assert.equal(dict.entries[speakerLine("水泳部員", "a")].text, speakerLine("游泳社员", "a"));
});

test("cli: speaker --write-names writes a template --names can consume", () => {
  const game = tempGame();
  writeDictionary(game, [[speakerLine("水泳部員", "a"), speakerLine("水泳部員", "a")]]);
  const namesFile = path.join(game, "names.json");
  const summary = JSON.parse(run(["speaker", game, "--write-names", namesFile, "--json"]).stdout);
  // The template asks for exactly the names the mechanical repair cannot fix.
  assert.equal(summary.namesNeeded, 1);
  assert.equal(path.resolve(summary.namesFile), path.resolve(namesFile));
  const template = JSON.parse(fs.readFileSync(namesFile, "utf8"));
  assert.deepEqual(template, { entries: { 水泳部員: "" } });

  template.entries["水泳部員"] = "游泳社员";
  fs.writeFileSync(namesFile, JSON.stringify(template), "utf8");
  const fixed = JSON.parse(run(["speaker", game, "--names", namesFile, "--json"]).stdout);
  assert.equal(fixed.supplied, 1);
  assert.equal(fixed.errorsAfter, 0);
});

test("cli: speaker without --names explains what is left", () => {
  const game = tempGame();
  writeDictionary(game, [[speakerLine("水泳部員", "a"), speakerLine("水泳部員", "a")]]);
  const result = run(["speaker", game]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /nothing left that this dictionary can fix/);
  assert.match(result.stdout, /--names <file>/);
});

test("cli: speaker --names rejects a missing file", () => {
  const game = tempGame();
  writeDictionary(game, [[speakerLine("ひなた", "a"), speakerLine("ひなた", "a")]]);
  const result = run(["speaker", game, "--names", path.join(game, "nope.json")]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /names file not found/);
});

test("cli: speaker on a dictionary with no tags is a no-op", () => {
  const game = tempGame();
  writeDictionary(game, [["おはよう", "早上好"]]);
  const summary = JSON.parse(run(["speaker", game, "--json"]).stdout);
  assert.equal(summary.entries, 0);
  assert.equal(summary.saved, false);
});

test("cli: uninstall keeps a plugins.js edit made after install", () => {
  const game = tempGame();
  assert.equal(run(["install", game, "--json"]).code, 0);

  // Simulate another mod (or a game update) adding a plugin after us.
  const file = path.join(game, "js", "plugins.js");
  const text = fs.readFileSync(file, "utf8");
  const patched = text.replace(/\[\r?\n/, "[\n" + JSON.stringify({ name: "OtherMod", status: true, description: "", parameters: {} }) + ",\n");
  assert.notEqual(patched, text, "the fixture should start with a plugin array");
  fs.writeFileSync(file, patched, "utf8");

  const result = run(["uninstall", game]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /plugins.js changed after install/);
  assert.match(result.stdout, /backup kept/);

  const after = fs.readFileSync(file, "utf8");
  assert.ok(after.includes("OtherMod"), "the later edit was lost");
  assert.ok(!after.includes("YAKUSHA_Translator"), "our entry is still registered");
  assert.equal(fs.existsSync(file + ".yakusha-backup"), true);
});

test("cli: doctor reports a missing dictionary as the failure", () => {
  const game = tempGame();
  const result = run(["doctor", game]);
  assert.equal(result.code, 1, "a broken game must fail the command");
  assert.match(result.stdout, /dictionary {2}fail/);
  assert.match(result.stdout, /verdict {3}: broken - /);
});

test("cli: doctor turns usable once the plugin and the dictionary agree", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  assert.equal(run(["install", game]).code, 0);

  const result = run(["doctor", game, "--json"]);
  assert.equal(result.code, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.verdict, "usable", "an untranslated dictionary is usable but not ready");
  assert.equal(summary.install.entryPresent, true);
  assert.equal(summary.runtime.found, path.join(game, "yakusha", "dictionary.json"));

  assert.match(run(["doctor", game]).stdout, /verdict {3}: usable with \d+ warning/);
});

test("cli: report outputs refuse to replace the dictionary", () => {
  const commands = [
    ["verify", "--write-report"],
    ["speaker", "--write-names"],
    ["terms", "--write"],
  ];
  for (const [command, option] of commands) {
    const game = tempGame();
    const file = writeDictionary(game, [["おはよう", "早上好"]]);
    const before = fs.readFileSync(file);
    const result = run([command, game, option, file, "--json"]);
    assert.equal(result.code, 2, command + ": " + result.stderr);
    const body = JSON.parse(result.stdout);
    assert.equal(body.error.code, "E_EXISTS", command);
    assert.match(body.error.message, /project dictionary/, command);
    assert.deepEqual(fs.readFileSync(file), before, command + " must not touch the dictionary");
  }
});

test("cli: report outputs reject the dash path like export and import", () => {
  const commands = [
    ["verify", "--write-report", "verify --write-report must be a file path, not -"],
    ["speaker", "--write-names", "speaker --write-names must be a file path, not -"],
    ["terms", "--write", "terms --write must be a file path, not -"],
  ];
  for (const [command, option, message] of commands) {
    const game = tempGame();
    writeDictionary(game, [["おはよう", "早上好"]]);
    const before = fs.readdirSync(process.cwd()).filter((name) => name === "-");
    const result = run([command, game, option, "-", "--json"]);
    assert.equal(result.code, 2, command + ": " + result.stderr);
    const body = JSON.parse(result.stdout);
    assert.equal(body.error.code, "E_USAGE", command);
    assert.equal(body.error.message, message, command);
    // The guard fires before any file is touched: no file literally named
    // "-" may appear next to the report the caller meant to redirect.
    assert.deepEqual(fs.readdirSync(process.cwd()).filter((name) => name === "-"), before, command);
  }
});

test("cli: report outputs refuse a directory target with a plain reason", () => {
  const commands = [
    ["verify", "--write-report", "report file"],
    ["speaker", "--write-names", "names file"],
    ["terms", "--write", "glossary file"],
  ];
  for (const [command, option, noun] of commands) {
    const game = tempGame();
    writeDictionary(game, [["おはよう", "早上好"]]);
    const dir = path.join(game, "out");
    fs.mkdirSync(dir);
    const result = run([command, game, option, dir, "--json"]);
    assert.equal(result.code, 2, command + ": " + result.stderr);
    const body = JSON.parse(result.stdout);
    assert.equal(body.error.code, "E_IO", command);
    // sanitizeMessage abbreviates the home directory to ~, so compare around the path
    assert.match(body.error.message, /^cannot write [a-z ]+: .+ \(is a directory\)$/, command);
    assert.ok(body.error.message.endsWith(" (is a directory)"), command);
  }
});

test("cli: extract --prune drops the keys the game no longer contains", () => {
  const game = tempGame();
  assert.equal(run(["extract", game]).code, 0);
  const file = path.join(game, "yakusha", "dictionary.json");

  // Give a key a real translation, then rewrite the game data so that
  // "ポーション" no longer exists anywhere: a game update that renames or
  // removes lines must be visible, and repairable, through extract.
  const dict = JSON.parse(fs.readFileSync(file, "utf8"));
  dict.entries["ポーション"].text = "药水";
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + "\n", "utf8");

  // RPG Maker data arrays are 1-based (index 0 stays null), so the shape
  // must survive the rewrite for the extractor to still read the file.
  const items = path.join(game, "data", "Items.json");
  fs.writeFileSync(items, JSON.stringify([null, { id: 1, name: "回復薬", description: "HPを50回復する。" }], null, 1), "utf8");

  const report = run(["extract", game, "--json"]);
  assert.equal(report.code, 0, report.stderr);
  const staleRun = JSON.parse(report.stdout);
  assert.deepEqual([staleRun.added, staleRun.stale, staleRun.pruned], [1, 1, 0], "the renamed item lands, the old key is reported stale");
  const kept = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(Object.hasOwn(kept.entries, "ポーション"), true, "without --prune the stale key survives");
  assert.equal(kept.entries["ポーション"].text, "药水");

  const text = run(["extract", game]);
  assert.match(text.stdout, /1 key\(s\) no longer in the game/);

  const pruned = run(["extract", game, "--prune", "--json"]);
  assert.equal(pruned.code, 0, pruned.stderr);
  const done = JSON.parse(pruned.stdout);
  assert.deepEqual([done.added, done.stale, done.pruned], [0, 1, 1]);
  const after = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(Object.hasOwn(after.entries, "ポーション"), false, "prune drops the stale key");
  assert.equal(Object.hasOwn(after.entries, "回復薬"), true, "the renamed key keeps its extraction");
  assert.equal(Object.keys(after.entries).length, 32, "one key out, one key in");

  const quiet = run(["extract", game, "--json"]);
  const settled = JSON.parse(quiet.stdout);
  assert.deepEqual([settled.added, settled.stale, settled.pruned], [0, 0, 0], "a second run is clean");
});
