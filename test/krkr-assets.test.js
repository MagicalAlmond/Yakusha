import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import zlib from "node:zlib";
import crypto from "node:crypto";

import { inspectKrkrImages, loadImageOverrides, saveImageOverride, buildImageOverrides } from "../src/engines/krkr/assets.js";
import { installPatch } from "../src/engines/krkr/patch.js";
import { buildXp3 } from "../src/engines/krkr/xp3writer.js";
import { openXp3 } from "../src/engines/krkr/xp3.js";
import { runCommand } from "../src/cli/runner.js";
import { ocrRemoteKrkrImage, parseTesseractTsv, resolveOcrExecutable, reviewOcrRecord, testRemoteOcr } from "../src/engines/krkr/ocr.js";
import { writeGeneratedImageOverride, writeOcrReview, writeReviewedImageOverride } from "../gui/image-tools.js";

const made = [];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
  return (crc ^ 0xffffffff) >>> 0;
}
function rgbaPng(r, g, b, a = 255) {
  const chunk = (type, body) => { const head = Buffer.from(type); const out = Buffer.alloc(12 + body.length); out.writeUInt32BE(body.length, 0); head.copy(out, 4); body.copy(out, 8); out.writeUInt32BE(crc32(Buffer.concat([head, body])), 8 + body.length); return out; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.from([0, r, g, b, a]))), chunk("IEND", Buffer.alloc(0))]);
}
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
  assert.equal(result.imageEntries, 2);
  const archive = openXp3(result.path);
  assert.deepEqual(archive.entry("graphic/frame/interface/title/title_bt_newgame.png").read(), fs.readFileSync(replacement));
  assert.deepEqual(archive.entry("title_bt_newgame.png").read(), fs.readFileSync(replacement));
});

test("image override replacement paths stay inside the game root", () => {
  const game = project();
  const source = "graphic/frame/interface/title/title_bt_newgame.png";
  const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-krkr-outside-"));
  made.push(outsideDir);
  const outside = path.join(outsideDir, "outside.png");
  fs.writeFileSync(outside, Buffer.concat([png, Buffer.from("outside", "utf8")]));
  const inside = path.join(game.root, "translated-button.png");
  fs.writeFileSync(inside, Buffer.concat([png, Buffer.from("inside", "utf8")]));
  const escapeRelative = "../" + path.basename(outsideDir) + "/outside.png";
  for (const bad of [outside, escapeRelative, path.join(game.root, "yakusha", "..", "..", path.basename(outsideDir), "outside.png")]) {
    assert.throws(() => saveImageOverride(game, source, bad), { code: "E_IMAGE_REPLACEMENT" }, String(bad));
  }
  const linkDir = path.join(game.root, "outside-link");
  fs.symlinkSync(outsideDir, linkDir, "junction");
  assert.throws(() => saveImageOverride(game, source, linkDir), { code: "E_IMAGE_REPLACEMENT" });
  const hard = path.join(game.root, "hard.png");
  fs.linkSync(inside, hard);
  assert.throws(() => saveImageOverride(game, source, hard), { code: "E_IMAGE_REPLACEMENT" });
  fs.unlinkSync(hard);
  assert.throws(() => saveImageOverride(game, source, game.root), { code: "E_IMAGE_REPLACEMENT" });
  assert.throws(() => saveImageOverride(game, source, "yakusha/image-overrides.json"), { code: "E_IMAGE_REPLACEMENT" });
  const relSaved = saveImageOverride(game, source, "translated-button.png");
  assert.equal(relSaved.replacement, "translated-button.png");
  const absSaved = saveImageOverride(game, source, inside);
  assert.equal(absSaved.replacement, "translated-button.png");
  const loaded = loadImageOverrides(game);
  assert.deepEqual(loaded.problems, []);
  assert.equal(loaded.entries.length, 1);
  assert.equal(loaded.entries[0].sourceSha256.length, 64);
  assert.equal(loaded.entries[0].replacementSha256.length, 64);
  const built = buildImageOverrides(game);
  assert.deepEqual(built.problems, []);
  assert.deepEqual(built.files[0].data, fs.readFileSync(inside));
});

test("image overrides accept double-dot name prefixes but reject parent segments", () => {
  const game = project();
  const source = "graphic/frame/interface/title/title_bt_newgame.png";
  fs.mkdirSync(path.join(game.root, "..buttons"));
  for (const name of ["..btn.png", "..buttons/new.png"]) {
    fs.writeFileSync(path.join(game.root, name), png);
    assert.equal(saveImageOverride(game, source, name).replacement, name);
    const built = buildImageOverrides(game);
    assert.deepEqual(built.problems, []);
    assert.deepEqual(built.files[0].data, png);
  }
  assert.throws(() => saveImageOverride(game, source, "..buttons/../..btn.png"), { code: "E_IMAGE_REPLACEMENT" });
});

test("image overrides retain project-relative paths when the game root is a junction", () => {
  const game = project();
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-krkr-alias-"));
  made.push(parent);
  const root = path.join(parent, "game");
  fs.symlinkSync(game.root, root, "junction");
  const dataDir = path.join(root, "data");
  const archive = path.join(dataDir, "data.xp3");
  const alias = { root, dataDir, archives: [archive] };
  fs.writeFileSync(archive, buildXp3([{ name: "start.png", data: png }, { name: "exit.png", data: png }]));
  const start = rgbaPng(255, 0, 0);
  const exit = rgbaPng(0, 255, 0);
  fs.writeFileSync(path.join(dataDir, "new.png"), start);
  fs.writeFileSync(path.join(root, "quit.png"), exit);
  saveImageOverride(alias, "start.png", "data/new.png");
  const saved = saveImageOverride(alias, "exit.png", path.join(root, "quit.png"));
  const config = JSON.parse(fs.readFileSync(saved.file, "utf8"));
  assert.deepEqual(config.entries.map(row => row.replacement), ["data/new.png", "quit.png"]);
  const built = buildImageOverrides(alias);
  assert.deepEqual(built.problems, []);
  assert.deepEqual(built.files, [{ name: "start.png", data: start }, { name: "exit.png", data: exit }]);
  fs.symlinkSync(game.dataDir, path.join(root, "linked"), "junction");
  assert.throws(() => saveImageOverride(alias, "start.png", "linked/new.png"), { code: "E_IMAGE_REPLACEMENT" });
});

test("krkr image overrides avoid root aliases when a basename is ambiguous", () => {
  const game = project();
  const second = path.join(game.dataDir, "extra.xp3");
  fs.writeFileSync(second, buildXp3([{ name: "other/title_bt_newgame.png", data: png }]));
  game.archives.push(second);
  const replacement = path.join(game.root, "translated-button.png");
  fs.writeFileSync(replacement, Buffer.concat([png, Buffer.from("translated", "utf8")]));
  fs.mkdirSync(path.join(game.root, "yakusha"), { recursive: true });
  fs.writeFileSync(path.join(game.root, "yakusha", "image-overrides.json"), JSON.stringify({ entries: [
    { source: "graphic/frame/interface/title/title_bt_newgame.png", replacement: "translated-button.png" },
  ] }));
  const result = installPatch(game, { entries: { "こんにちは": { text: "你好", locator: ["data.xp3:scenario/title.ks:2"] } } });
  const archive = openXp3(result.path);
  assert.equal(result.imageEntries, 1);
  assert.equal(archive.entry("title_bt_newgame.png"), null);
});

test("approved OCR records can generate a reviewed replacement and keep collection rows intact", () => {
  const game = project();
  const file = path.join(game.root, "yakusha", "ocr-results.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const record = {
    ocrSchema: 1, source: "graphic/frame/interface/title/title_bt_newgame.png", sourceSha256: "", segments: [{ text: "新しいゲーム", translation: "新游戏", confidence: 95, box: { left: 0, top: 0, width: 1, height: 1 } }], review: "required",
  };
  record.sourceSha256 = crypto.createHash("sha256").update(png).digest("hex");
  fs.writeFileSync(file, JSON.stringify([record, { ...record, source: "other.png" }], null, 2));
  writeOcrReview(file, [{ index: 0, text: "新しいゲーム" }], 0);
  const generated = "data:image/png;base64," + rgbaPng(255, 255, 255).toString("base64");
  const applied = writeGeneratedImageOverride(game.root, file, generated, 0);
  assert.equal(applied.recordIndex, 0);
  assert.equal(applied.visual.visualReady, true);
  assert.ok(fs.existsSync(applied.generated));
  const rows = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].review, "approved");
  assert.equal(rows[1].review, "required");
});

test("reviewed manual replacement requires approval and translated segments for automatic mode", () => {
  const game = project();
  const file = path.join(game.root, "yakusha", "image-ocr.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ocrSchema: 1, source: "graphic/frame/interface/title/title_bt_newgame.png", sourceSha256: "bad", segments: [{ text: "文字", confidence: 90, box: {} }], review: "required" }));
  assert.throws(() => writeReviewedImageOverride(game.root, file, path.join(game.root, "replacement.png"), 0), (error) => error.code === "E_OCR_REVIEW");
});

test("images command is a local inventory and never needs a provider", async () => {
  const game = project();
  const result = await runCommand("images", [game.root], { sink: { out() {}, warn() {} } });
  assert.equal(result.payload.overrides.configured, 0);
  assert.ok(result.payload.candidates >= 1);
});

test("krkr OCR parses word boxes as reviewable candidates", () => {
  const tsv = [
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
    "5\t1\t1\t1\t1\t1\t10\t20\t30\t40\t87.5\t新しい",
    "5\t1\t1\t1\t1\t2\t45\t20\t30\t40\t42.0\tゲーム",
  ].join("\n");
  const rows = parseTesseractTsv(tsv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].text, "新しい");
  assert.deepEqual(rows[1].box, { left: 45, top: 20, width: 30, height: 40 });
});

test("krkr OCR reports a clear local dependency error without calling a provider", () => {
  assert.throws(
    () => resolveOcrExecutable("C:/yakusha/no-tesseract.exe", {}),
    (error) => error.code === "E_OCR" && /not found/.test(error.message),
  );
});

test("krkr remote OCR accepts a mock JSON service without writing its key", async () => {
  const game = project();
  let requestBody = null;
  let requestAuth = null;
  const server = http.createServer((request, response) => {
    const chunks = [];
    requestAuth = request.headers.authorization || null;
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      requestBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ segments: [{ text: "新しいゲーム", confidence: 96, box: { left: 1, top: 2, width: 30, height: 10 } }] }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    const result = await ocrRemoteKrkrImage(game, "graphic/frame/interface/title/title_bt_newgame.png", {
      url: `http://127.0.0.1:${address.port}/ocr`,
      apiKey: "mock-secret",
      lang: "jpn",
    });
    assert.equal(result.engine, "remote");
    assert.equal(result.segments[0].text, "新しいゲーム");
    assert.equal(result.confidence, 96);
    assert.equal(requestAuth, "Bearer mock-secret");
    assert.equal(requestBody.language, "jpn");
    assert.equal(requestBody.image.mimeType, "image/png");
    assert.equal(typeof requestBody.image.base64, "string");
    assert.equal(result.providerUrl, `http://127.0.0.1:${address.port}/ocr`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("remote OCR rejects a mock service with no text", async () => {
  const game = project();
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ segments: [] }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    await assert.rejects(
      () => ocrRemoteKrkrImage(game, "graphic/frame/interface/title/title_bt_newgame.png", { url: `http://127.0.0.1:${address.port}/ocr` }),
      (error) => error.code === "E_OCR_REMOTE" && /no text/.test(error.message),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("remote OCR retries a transient mock failure and reports attempts", async () => {
  const game = project();
  let calls = 0;
  const server = http.createServer((_request, response) => {
    calls += 1;
    if (calls === 1) {
      response.writeHead(503, { "content-type": "application/json", "retry-after": "0" });
      response.end("{}");
      return;
    }
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ text: "新しいゲーム", confidence: 88 }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    const result = await ocrRemoteKrkrImage(game, "graphic/frame/interface/title/title_bt_newgame.png", {
      url: "http://127.0.0.1:" + address.port + "/ocr",
      maxAttempts: 3,
    });
    assert.equal(calls, 2);
    assert.equal(result.attempts, 2);
    assert.equal(result.segments[0].text, "新しいゲーム");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("remote OCR connection test uses a disposable image request", async () => {
  let request = null;
  const server = http.createServer((_request, response) => {
    const chunks = [];
    _request.on("data", (chunk) => chunks.push(chunk));
    _request.on("end", () => {
      request = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ text: "测试", confidence: 75 }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    const result = await testRemoteOcr({ url: "http://127.0.0.1:" + address.port + "/ocr", apiKey: "mock-connection-key", maxAttempts: 1 });
    assert.equal(result.ok, true);
    assert.equal(result.attempts, 1);
    assert.equal(request.image.filename, "yakusha-connection-test.png");
    assert.equal(typeof request.image.base64, "string");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Responses applies saved guidance to game and OCR translations but not the OCR service", async t => {
  const game = project();
  const previous = process.env.YAKUSHA_CONFIG_DIR;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-prompt-"));
  made.push(dir);
  process.env.YAKUSHA_CONFIG_DIR = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.YAKUSHA_CONFIG_DIR;
    else process.env.YAKUSHA_CONFIG_DIR = previous;
  });
  const translationPrompt = "菜单使用简短动词。\n保留原有语气。";
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify({translationPrompt}));
  const sink = {out() {}, warn() {}};
  await runCommand("extract", [game.root], {sink});
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push({url:req.url, ...JSON.parse(body)});
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(req.url === "/ocr" ? {text:"新しいゲーム", confidence:99} :
      {output_text:JSON.stringify({translations:[{i:0,t:"开始游戏"}]})}));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const local = "http://127.0.0.1:" + server.address().port;
  const result = await runCommand("translate", [game.root], {sink, flags:{
    provider:"compatible", model:"test", "base-url":local + "/v1", "api-format":"responses", "api-key":"test",
    "translation-mode":"ocr", "ocr-provider":"remote", "ocr-url":local + "/ocr", "ocr-api-key":"mock",
  }});
  assert.equal(result.payload.ocr.translated, 1);
  assert.deepEqual(requests.map(r=>r.url), ["/v1/responses", "/ocr", "/v1/responses"]);
  for (const request of [requests[0], requests[2]]) {
    assert.ok(request.instructions.includes(translationPrompt));
    assert.ok(request.instructions.includes("Output shape:"));
  }
  assert.ok(!JSON.stringify(requests[1]).includes("菜单使用简短动词"));
});

test("translate runs plain text and remote OCR through a mock service end to end", async () => {
  const game = project();
  await runCommand("extract", [game.root], { sink: { out() {}, warn() {} } });
  let calls = 0;
  const server = http.createServer((_request, response) => {
    calls += 1;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ text: "新しいゲーム", confidence: 91 }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    const result = await runCommand("translate", [game.root], {
      flags: {
        provider: "mock",
        "translation-mode": "ocr",
        "ocr-provider": "remote",
        "ocr-url": `http://127.0.0.1:${address.port}/ocr`,
      },
      sink: { out() {}, warn() {} },
    });
    assert.equal(result.payload.translationMode, "ocr");
    assert.equal(result.payload.ocr.scanned, 1);
    assert.equal(result.payload.ocr.recognized, 1);
    assert.equal(result.payload.ocr.failed, 0);
    assert.equal(result.payload.ocr.translated, 1);
    assert.equal(calls, 1);
    const sidecar = JSON.parse(fs.readFileSync(path.join(game.root, "yakusha", "ocr-results.json"), "utf8"));
    assert.equal(sidecar.length, 1);
    assert.equal(sidecar[0].segments[0].translation, "译:新しいゲーム");
    const dictionary = JSON.parse(fs.readFileSync(path.join(game.root, "yakusha", "dictionary.json"), "utf8"));
    assert.equal(dictionary.entries["こんにちは"].text, "译:こんにちは");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("ocr command requires a selected image and never falls back to translation", async () => {
  const game = project();
  await assert.rejects(
    () => runCommand("ocr", [game.root], { flags: { "ocr-path": "C:/missing/tesseract.exe" }, sink: { out() {}, warn() {} } }),
    (error) => error.code === "E_USAGE" && /--image/.test(error.message),
  );
});

test("reviewed OCR can be corrected offline and marked approved", () => {
  const record = { ocrSchema: 1, source: "button.png", segments: [
    { text: "新し", confidence: 40, box: { left: 0, top: 0, width: 1, height: 1 } },
    { text: "い", confidence: 80, box: { left: 1, top: 0, width: 1, height: 1 } },
  ], review: "required", translated: false };
  const reviewed = reviewOcrRecord(record, [{ index: 0, text: "新しい" }]);
  assert.equal(reviewed.review, "approved");
  assert.equal(reviewed.text, "新しい い");
  assert.equal(reviewed.segments[0].reviewed, true);
});

test("reviewed OCR can edit the translated text without an LLM call", () => {
  const record = { ocrSchema: 1, source: "button.png", segments: [{ text: "新しい", translation: "新的", confidence: 90, box: {} }], review: "required", translated: true };
  const reviewed = reviewOcrRecord(record, [{ index: 0, text: "新しい", translation: "新按钮" }]);
  assert.equal(reviewed.review, "approved");
  assert.equal(reviewed.segments[0].translation, "新按钮");
  assert.equal(reviewed.translated, true);
});

test("reviewed OCR can remove a decorative false-positive segment", () => {
  const record = { ocrSchema: 1, source: "button.png", segments: [
    { text: "げーむ", confidence: 40, box: { left: 0, top: 0, width: 1, height: 1 } },
    { text: "。", confidence: 0, box: { left: 1, top: 0, width: 1, height: 1 } },
  ], review: "required", translated: false };
  const reviewed = reviewOcrRecord(record, [{ index: 1, text: "" }]);
  assert.equal(reviewed.review, "approved");
  assert.equal(reviewed.segments.length, 1);
  assert.equal(reviewed.text, "げーむ");
});

test("reviewed OCR refuses to approve an empty result", () => {
  const record = { ocrSchema: 1, source: "button.png", segments: [
    { text: "。", confidence: 0, box: { left: 0, top: 0, width: 1, height: 1 } },
  ], review: "required", translated: false };
  assert.throws(() => reviewOcrRecord(record, [{ index: 0, text: "" }]), (error) => error.code === "E_OCR_REVIEW");
});

test("image override helper rejects a replacement with different dimensions", () => {
  const game = project();
  const replacement = path.join(game.root, "wrong-size.png");
  const png2x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  fs.writeFileSync(replacement, png2x1);
  assert.throws(
    () => saveImageOverride(game, "graphic/frame/interface/title/title_bt_newgame.png", replacement),
    (error) => error.code === "E_IMAGE_DIMENSIONS",
  );
});

test("image override helper rejects a stale OCR source hash", () => {
  const game = project();
  const replacement = path.join(game.root, "translated-button.png");
  fs.writeFileSync(replacement, png);
  assert.throws(
    () => saveImageOverride(game, "graphic/frame/interface/title/title_bt_newgame.png", replacement, { expectedSourceSha256: "stale" }),
    (error) => error.code === "E_IMAGE_STALE",
  );
});
