/**
 * Small, dependency-free PNG inspection helpers for reviewed Kirikiri image
 * replacements. This is an asset-level visual check. It deliberately does not
 * claim to be a screenshot of the running game.
 */
import zlib from "node:zlib";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function visualError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Decode the common 8-bit PNG color types into RGBA bytes. */
export function decodePngRgba(input) {
  const data = Buffer.isBuffer(input) ? input : Buffer.from(input || "");
  if (data.length < 33 || !data.subarray(0, 8).equals(SIGNATURE)) throw visualError("E_IMAGE_FORMAT", "replacement visual check requires a PNG image");
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = null;
  let transparency = null;
  const idat = [];
  while (offset + 12 <= data.length) {
    const length = data.readUInt32BE(offset);
    const start = offset + 8;
    const end = start + length;
    if (end + 4 > data.length) throw visualError("E_IMAGE_FORMAT", "truncated PNG chunk");
    const type = data.toString("ascii", offset + 4, offset + 8);
    const body = data.subarray(start, end);
    if (type === "IHDR" && body.length >= 13) {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      if (body[10] !== 0 || body[11] !== 0 || body[12] !== 0) throw visualError("E_IMAGE_FORMAT", "interlaced or compressed PNGs are not supported by the visual check");
    } else if (type === "PLTE") palette = Buffer.from(body);
    else if (type === "tRNS") transparency = Buffer.from(body);
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    offset = end + 4;
  }
  if (!width || !height || bitDepth !== 8 || ![0, 2, 3, 4, 6].includes(colorType) || !idat.length) {
    throw visualError("E_IMAGE_FORMAT", "visual check supports non-interlaced 8-bit PNG color types 0, 2, 3, 4 and 6");
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (width * height > 16777216) throw visualError("E_IMAGE_FORMAT", "PNG exceeds the visual inspection limit");
  const stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(idat),{maxOutputLength:(stride+1)*height});
  const rgba = new Uint8Array(width * height * 4);
  let cursor = 0;
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    if (cursor + stride + 1 > raw.length) throw visualError("E_IMAGE_FORMAT", "PNG scanlines are truncated");
    const filter = raw[cursor++];
    const row = Buffer.from(raw.subarray(cursor, cursor + stride));
    cursor += stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? row[x - channels] : 0;
      const up = previous[x] || 0;
      const upperLeft = x >= channels ? previous[x - channels] || 0 : 0;
      if (filter === 1) row[x] = (row[x] + left) & 255;
      else if (filter === 2) row[x] = (row[x] + up) & 255;
      else if (filter === 3) row[x] = (row[x] + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) row[x] = (row[x] + paeth(left, up, upperLeft)) & 255;
      else if (filter !== 0) throw visualError("E_IMAGE_FORMAT", "unsupported PNG filter: " + filter);
    }
    for (let x = 0; x < width; x += 1) {
      const source = x * channels;
      const target = (y * width + x) * 4;
      if (colorType === 6) rgba.set(row.subarray(source, source + 4), target);
      else if (colorType === 2) { rgba[target] = row[source]; rgba[target + 1] = row[source + 1]; rgba[target + 2] = row[source + 2]; rgba[target + 3] = 255; }
      else if (colorType === 4) { rgba[target] = row[source]; rgba[target + 1] = row[source]; rgba[target + 2] = row[source]; rgba[target + 3] = row[source + 1]; }
      else if (colorType === 0) { const value = row[source]; rgba[target] = value; rgba[target + 1] = value; rgba[target + 2] = value; rgba[target + 3] = transparency && transparency.length >= 2 && value === transparency.readUInt16BE(0) ? 0 : 255; }
      else {
        const index = row[source];
        const paletteOffset = index * 3;
        if (!palette || paletteOffset + 2 >= palette.length) throw visualError("E_IMAGE_FORMAT", "PNG palette index is out of range");
        rgba[target] = palette[paletteOffset]; rgba[target + 1] = palette[paletteOffset + 1]; rgba[target + 2] = palette[paletteOffset + 2]; rgba[target + 3] = transparency && index < transparency.length ? transparency[index] : 255;
      }
    }
    previous = row;
  }
  return { width, height, rgba };
}

export function encodePngRgba({width,height,rgba}) {
  function chunk(type, data) {
    const bytes = Buffer.alloc(12+data.length);
    bytes.writeUInt32BE(data.length);
    bytes.write(type,4,4,"ascii");
    bytes.set(data,8);
    bytes.writeUInt32BE(zlib.crc32(bytes.subarray(4,-4)),bytes.length-4);
    return bytes;
  }
  const header=Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height,4);
  header[8]=8;
  header[9]=6;
  const stride=width*4;
  const raw=Buffer.alloc((stride+1)*height);
  for(let y=0;y<height;y++) raw.set(rgba.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
  return Buffer.concat([SIGNATURE,chunk("IHDR",header),chunk("IDAT",zlib.deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);
}

function imageStats(image) {
  let visible = 0;
  let luma = 0;
  let minLuma = 255;
  let maxLuma = 0;
  for (let i = 0; i < image.rgba.length; i += 4) {
    const alpha = image.rgba[i + 3];
    if (alpha < 8) continue;
    visible += 1;
    const value = 0.2126 * image.rgba[i] + 0.7152 * image.rgba[i + 1] + 0.0722 * image.rgba[i + 2];
    luma += value;
    minLuma = Math.min(minLuma, value);
    maxLuma = Math.max(maxLuma, value);
  }
  const pixels = image.width * image.height;
  return {
    visibleRatio: pixels ? Math.round((visible / pixels) * 10000) / 10000 : 0,
    meanLuma: visible ? Math.round((luma / visible) * 100) / 100 : 0,
    contrast: visible ? Math.round((maxLuma - minLuma) * 100) / 100 : 0,
  };
}

/** Compare a source and replacement PNG for a useful, non-empty visual diff. */
export function comparePngImages(sourceData, replacementData, options = {}) {
  const source = decodePngRgba(sourceData);
  const replacement = decodePngRgba(replacementData);
  if (source.width !== replacement.width || source.height !== replacement.height) {
    throw visualError("E_IMAGE_DIMENSIONS", `visual replacement dimensions ${replacement.width}x${replacement.height} do not match source ${source.width}x${source.height}`);
  }
  let changed = 0;
  let minX = source.width;
  let minY = source.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < source.height; y += 1) for (let x = 0; x < source.width; x += 1) {
    const i = (y * source.width + x) * 4;
    let different = false;
    for (let c = 0; c < 4; c += 1) if (Math.abs(source.rgba[i + c] - replacement.rgba[i + c]) > 8) different = true;
    if (!different) continue;
    changed += 1;
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const pixels = source.width * source.height;
  const changedRatio = pixels ? changed / pixels : 0;
  const stats = imageStats(replacement);
  const minimumChangedRatio = Number.isFinite(Number(options.minimumChangedRatio)) ? Number(options.minimumChangedRatio) : 0.005;
  if (stats.visibleRatio < 0.05) throw visualError("E_IMAGE_VISUAL", "replacement image is effectively transparent or empty");
  if (changedRatio < minimumChangedRatio) throw visualError("E_IMAGE_VISUAL", "replacement image has no meaningful visible pixel change");
  return {
    width: source.width,
    height: source.height,
    changedRatio: Math.round(changedRatio * 10000) / 10000,
    changedPixels: changed,
    changedBounds: maxX < 0 ? null : { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
    replacement: stats,
    visualReady: true,
  };
}

export default { decodePngRgba, comparePngImages };
