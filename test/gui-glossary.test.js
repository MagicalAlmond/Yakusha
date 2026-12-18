/**
 * The GUI glossary seam: project-local glossary files reuse the exact
 * yakusha/glossary/1 document that `translate --glossary` reads.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { GLOSSARY_FORMAT, glossaryPath, readGlossary, saveGlossary } from "../gui/glossary.js";

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "yakusha-glossary-"));
}

test("glossary: the default path lives under the project yakusha folder", () => {
  const root = tempRoot();
  assert.equal(glossaryPath(root), path.join(root, "yakusha", "glossary.json"));
  const explicit = path.join(root, "shared", "terms.json");
  assert.equal(glossaryPath(root, explicit), explicit);
  assert.equal(glossaryPath(root, "shared/terms.json"), path.resolve(root, "shared/terms.json"));
});

test("glossary: a missing default file is an empty glossary, an explicit one is E_NO_GLOSSARY", () => {
  const root = tempRoot();
  const empty = readGlossary(root);
  assert.equal(empty.exists, false);
  assert.deepEqual(empty.entries, []);
  assert.equal(empty.count, 0);
  assert.throws(() => readGlossary(root, path.join(root, "missing.json")), (error) => error.code === "E_NO_GLOSSARY");
});

test("glossary: both the wrapped document and a flat map read as sorted entries", () => {
  const root = tempRoot();
  const dir = path.join(root, "yakusha");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "glossary.json"), JSON.stringify({
    format: GLOSSARY_FORMAT,
    entries: { MP: "魔力", HP: "生命" },
  }));
  const wrapped = readGlossary(root);
  assert.equal(wrapped.exists, true);
  assert.equal(wrapped.count, 2);
  assert.deepEqual(wrapped.entries.map((entry) => entry.source), ["HP", "MP"]);
  const flatFile = path.join(root, "flat.json");
  fs.writeFileSync(flatFile, JSON.stringify({ ATK: "攻击" }));
  const flat = readGlossary(root, flatFile);
  assert.deepEqual(flat.entries, [{ source: "ATK", target: "攻击" }]);
});

test("glossary: a malformed file or a non-string target is E_GLOSSARY", () => {
  const root = tempRoot();
  const dir = path.join(root, "yakusha");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "glossary.json"), "{not json");
  assert.throws(() => readGlossary(root), (error) => error.code === "E_GLOSSARY");
  fs.writeFileSync(path.join(dir, "glossary.json"), JSON.stringify({ HP: 42 }));
  assert.throws(() => readGlossary(root), (error) => error.code === "E_GLOSSARY");
});

test("glossary: save writes the documented format and round-trips", () => {
  const root = tempRoot();
  const saved = saveGlossary(root, [{ source: "HP", target: "生命" }, { source: "MP", target: "魔力" }]);
  assert.equal(saved.exists, true);
  assert.equal(saved.count, 2);
  assert.equal(saved.file, path.join(root, "yakusha", "glossary.json"));
  const onDisk = JSON.parse(fs.readFileSync(saved.file, "utf8"));
  assert.equal(onDisk.format, GLOSSARY_FORMAT);
  assert.deepEqual(onDisk.entries, { HP: "生命", MP: "魔力" });
  assert.match(onDisk.generatedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(readGlossary(root).entries, saved.entries);
});

test("glossary: save accepts a flat map, an explicit path and rejects duplicates or bad pairs", () => {
  const root = tempRoot();
  const out = path.join(root, "export", "terms.json");
  const saved = saveGlossary(root, { HP: "生命" }, out);
  assert.equal(saved.file, out);
  assert.ok(fs.existsSync(out));
  assert.throws(() => saveGlossary(root, [{ source: "HP", target: "生命" }, { source: "HP", target: "血量" }]),
    (error) => error.code === "E_USAGE" && /duplicate/.test(error.message));
  assert.throws(() => saveGlossary(root, [{ source: "", target: "x" }]), (error) => error.code === "E_USAGE");
  assert.throws(() => saveGlossary(root, [{ source: "HP", target: 1 }]), (error) => error.code === "E_USAGE");
});

test("shared glossary tables accept quoted CSV, BOM, TSV and dictionary exports", () => {
  const root = tempRoot();
  const csv = path.join(root, "shared.CSV");
  fs.writeFileSync(csv, '\uFEFFsource,target\r\n"A,B","甲""乙\n丙"\r\nEmpty,\r\n');
  assert.deepEqual(readGlossary(root, csv).entries, [{ source: "A,B", target: '甲"乙\n丙' }]);
  fs.writeFileSync(path.join(root, "shared.tsv"), "source\ttarget\tcontexts\nMP\t魔力\tSYS\nMP\t魔力\tSYS2\n");
  assert.deepEqual(readGlossary(root, "shared.tsv").entries, [{ source: "MP", target: "魔力" }]);
  for (const bad of ["source,target\nx,a\nx,b", "key,value\nx,b", "source,target\nx", "source,target\n,x"]) {
    fs.writeFileSync(csv, bad);
    assert.throws(() => readGlossary(root, csv), { code: "E_GLOSSARY" });
  }
  assert.equal(readGlossary(root).exists, false);
});
