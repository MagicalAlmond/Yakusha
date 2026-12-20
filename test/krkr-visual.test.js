import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";

import { comparePngImages, decodePngRgba } from "../src/engines/krkr/visual.js";

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const name = Buffer.from(type, "ascii");
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  name.copy(out, 4);
  body.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([name, body])), 8 + body.length);
  return out;
}

function png(r, g, b, a = 255, width = 2, height = 2) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const rows = [];
  for (let y = 0; y < height; y += 1) rows.push(Buffer.from([0, ...Array.from({ length: width }, () => [r, g, b, a]).flat()]));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("krkr visual decoder reads RGBA pixels and reports a meaningful replacement", () => {
  const source = png(0, 0, 0);
  const replacement = png(255, 255, 255);
  const decoded = decodePngRgba(replacement);
  assert.deepEqual([decoded.width, decoded.height], [2, 2]);
  assert.deepEqual([...decoded.rgba.subarray(0, 4)], [255, 255, 255, 255]);
  const report = comparePngImages(source, replacement);
  assert.equal(report.visualReady, true);
  assert.equal(report.changedRatio, 1);
  assert.equal(report.changedBounds.width, 2);
  assert.ok(report.replacement.contrast < 1);
});

test("krkr visual check rejects mismatched dimensions and empty replacements", () => {
  assert.throws(() => comparePngImages(png(0, 0, 0), png(255, 255, 255, 255, 1, 1)), (error) => error.code === "E_IMAGE_DIMENSIONS");
  assert.throws(() => comparePngImages(png(0, 0, 0), png(255, 255, 255, 0)), (error) => error.code === "E_IMAGE_VISUAL");
});
