import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { inspectKrkrImages, loadImageOverrides } from "../src/engines/krkr/assets.js";
import { installPatch } from "../src/engines/krkr/patch.js";
import { buildXp3 } from "../src/engines/krkr/xp3writer.js";
import { openXp3 } from "../src/engines/krkr/xp3.js";
import { runCommand } from "../src/cli/runner.js";

const made = [];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-krkr-assets-"));
  made.push(root);
  const dataDir = path.join(root, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const archive = path.join(dataDir, "data.xp3");
  fs.writeFileSync(archive, buildXp3([
    { name: "graphic/frame/interface/title/title_bt_newgame.png", data: png },
    { name: "scenario/title.ks", data: Buffer.from('[image storage="title_bt_newgame"]\nこんにちは\n', "utf8") },
  ]));
  return { root, dataDir, archives: [archive] };
}
test.after(() => { for (const root of made) fs.rmSync(root, { recursive: true, force: true }); });

test("krkr images inventory identifies menu assets and script references", () => {
  const game = project();
  const result = inspectKrkrImages(game);
  const row = result.images.find((item) => item.name.endsWith("title_bt_newgame.png"));
  assert.ok(row);
  assert.equal(row.candidate, true);
  assert.equal(row.referenced, true);
  assert.equal(row.references[0], "scenario/title.ks");
  assert.equal(row.width, 1);
  assert.equal(row.height, 1);
});

test("krkr image overrides are validated and delivered through patch.xp3", () => {
  const game = project();
  const replacement = path.join(game.root, "translated-button.png");
  fs.writeFileSync(replacement, Buffer.concat([png, Buffer.from("translated", "utf8")]));
  fs.mkdirSync(path.join(game.root, "yakusha"), { recursive: true });
  fs.writeFileSync(path.join(game.root, "yakusha", "image-overrides.json"), JSON.stringify({ entries: [
    { source: "graphic/frame/interface/title/title_bt_newgame.png", replacement: "translated-button.png" },
  ] }));
  const loaded = loadImageOverrides(game);
  assert.equal(loaded.entries.length, 1);
  const result = installPatch(game, { entries: { "こんにちは": { text: "你好", locator: ["data.xp3:scenario/title.ks:2"] } } });
  assert.equal(result.imageEntries, 1);
  const archive = openXp3(result.path);
  assert.deepEqual(archive.entry("graphic/frame/interface/title/title_bt_newgame.png").read(), fs.readFileSync(replacement));
});

test("images command is a local inventory and never needs a provider", async () => {
  const game = project();
  const result = await runCommand("images", [game.root], { sink: { out() {}, warn() {} } });
  assert.equal(result.payload.overrides.configured, 0);
  assert.ok(result.payload.candidates >= 1);
});
