import fs from "node:fs";
import path from "node:path";
import { assertInsideRoot } from "./paths.js";

// A bundle has no plugin registry. Only accept a single, blocking script
// and the MV runtime's own version assignments. Never evaluate game code.
export function gameScript(html) {
  const scripts = [];
  for (const match of html.matchAll(/<!--[\s\S]*?-->|<script\b([^>]*)>[\s\S]*?<\/script\s*>/gi)) {
    const attrs = match[1];
    if (!attrs || !/(?:^|\s)src\s*=\s*(["'])(?:\.\/)?js\/game\.js\1/i.test(attrs)) continue;
    if (/(?:^|\s)(?:async|defer|nomodule)\b/i.test(attrs)) return null;
    const type = /(?:^|\s)type\s*=\s*["']?([^\s"']+)/i.exec(attrs);
    if (type && !/^(?:text|application)\/javascript$/i.test(type[1])) return null;
    scripts.push(match.index + match[0].length);
  }
  return scripts.length === 1 ? scripts[0] : null;
}

export function bundledMvVersion(root, styles) {
  const script = path.join(root, "js", "game.js");
  const index = path.join(root, "index.html");
  if (!fs.existsSync(script) || fs.existsSync(path.join(root,"js","plugins.js")) ||
      fs.existsSync(path.join(root,"js","rpg_core.js")) || fs.existsSync(path.join(root,"js","rmmz_core.js"))) return null;
  try {
    for (const file of [script,index]) assertInsideRoot({root},file);
    if (!gameScript(fs.readFileSync(index,"utf8"))) return null;
    const source = fs.readFileSync(script,"utf8");
    const version = /\bUtils\.RPGMAKER_VERSION\s*=\s*["'](1\.\d+\.\d+)["']/.exec(source);
    if (!version || !/\bUtils\.RPGMAKER_NAME\s*=\s*["']MV["']/.test(source) ||
        !source.includes("DataManager.loadDataFile") || !source.includes("DataManager.onLoad")) return null;
    // Some message plugins expand these fixed-width style switches before
    // MV's greedy escape-code scanner sees the adjoining English word.
    if (styles) {
      for (const code of ["FI", "FB"]) {
        if (source.includes("replace(/\\x1b" + code + "/gi,")) styles.push(code);
      }
    }
    return version[1];
  } catch { return null; }
}

// LZ-String's Base64 transport packs little-endian codes into six-bit
// symbols, most significant bit first. Limit both output and table size.
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function unpackDatabase(input) {
  const source = input.trim();
  if (!source || source.length > 16 * 1024 * 1024 || /[^A-Za-z0-9+/=]/.test(source)) throw Error("Invalid compressed data");
  let pos = 0, mask = 0, value;
  function read(width) {
    let result = 0;
    for (let bit = 0; bit < width; bit++) {
      if (!mask) {
        if (pos >= source.length || (value = alphabet.indexOf(source[pos++])) < 0) throw Error("Incomplete compressed data");
        mask = 32;
      }
      if (value & mask) result |= 1 << bit;
      mask >>= 1;
    }
    return result;
  }
  const literal = tag => String.fromCharCode(read(tag ? 16 : 8));
  const first = read(2);
  if (first > 1) throw Error("Missing first literal");
  let previous = literal(first);
  const table = [null, null, null, previous];
  let width = 3, remaining = 4;
  function append(text) {
    if (table.length >= 1_000_000) throw Error("Compressed table too large");
    table.push(text);
    if (!--remaining) remaining = 1 << width++;
  }
  const result = [previous];
  let size = 1;
  for (;;) {
    const code = read(width);
    if (code === 2) break;
    let entry;
    if (code < 2) {
      entry = literal(code);
      append(entry);
    } else {
      entry = code === table.length ? previous + previous[0] : table[code];
    }
    if (!entry || (size += entry.length) > 16 * 1024 * 1024) throw Error("Invalid compressed sequence");
    result.push(entry);
    append(previous + entry[0]);
    previous = entry;
  }
  const data = JSON.parse(result.join("").replace(/^\uFEFF/, ""));
  if (!Array.isArray(data) || data.some(row => row !== null &&
      (typeof row !== "object" || Array.isArray(row)))) throw Error("Expected an MV database array");
  return data;
}

const database = /^(Actors|Armors|Classes|CommonEvents|Enemies|Items|Skills|States|Troops|Weapons)\.fishwife$/;
export function databaseFiles(dataDir, bundled) {
  const names = fs.readdirSync(dataDir,{withFileTypes:true}).filter(entry => entry.isFile()).map(entry => entry.name);
  const selected = new Map(names.filter(name => /\.json$/i.test(name)).map(name => [name,name]));
  if (bundled) {
    for (const name of names) {
      const match = database.exec(name);
      if (match) selected.set(match[1]+".json", name);
    }
  }
  return [...selected.keys()].sort().map(name => ({name, file:path.join(dataDir, selected.get(name))}));
}

// Only literal captions in command builders. Keep the symbol, enable flags
// and callbacks out of the dictionary. Do not evaluate bundled JavaScript.
export function collectBundleCommands(root, add) {
  if (!bundledMvVersion(root)) return;
  const src = fs.readFileSync(path.join(root,"js","game.js"),"utf8");
  const builders = /\b(Window_\w+)\.prototype\.(makeCommandList|addOriginalCommands)\s*=\s*function\s*\([^)]*\)\s*\{([^}]{0,16000})/g;
  const literal = /\bthis\.addCommand\s*\(\s*("(?:[^"\\\r\n]|\\.){1,160}")\s*,\s*"(\w+)"\s*[,)]/g;
  for (const [,win,method,body] of src.matchAll(builders)) {
    for (const [,label,symbol] of body.matchAll(literal)) {
      let text;
      try { text = JSON.parse(label); } catch { continue; }
      if (!/\p{L}/u.test(text)) continue;
      add(text,"game.js:" + win + ":command","js/game.js#/" + win + "/" + method + "/" + symbol);
    }
  }
}
