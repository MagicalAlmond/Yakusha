/**
 * The Ren'Py engine profile: text-tag grammar, prompt wording and the
 * Japanese-to-Chinese judgements the pipeline needs.
 *
 * Ren'Py text is not RPG Maker text. Where an RPG Maker line carries escape
 * codes such as \C[6], a Ren'Py line carries text tags such as {b} or
 * {color=#fff} and variable interpolations such as [player_name]. Both must
 * survive translation untouched, so both are treated as zero-width codes here:
 * the model is told to keep them (prompt), the validator rejects a candidate
 * that drops or reorders them (validate), and the audit reports the same
 * problem later (verify).
 *
 * Three doubling escapes matter: {{ displays a literal {, [[ a literal [, and
 * %% a literal %. They are visible characters, so tokenize() emits them as a
 * single text character instead of a code.
 *
 * @module engines/renpy/profile
 */

import { japaneseToChinese } from "../../languages/ja.js";

/** Doubling escapes: source pair, and the single character it displays. */
const DOUBLED = new Map([
  ["{{", "{"],
  ["[[", "["],
  ["%%", "%"],
]);

/**
 * Split a line into visible text and zero-width codes.
 *
 * A code is one of:
 *   - a text tag, {b} {/b} {color=#fff} {size=+4} {w} {nw} {#no-translate}
 *   - a variable interpolation, [player_name] [var!q] [var:.2f] [obj.attr]
 *
 * An unbalanced { or [ is returned as ordinary text: a half tag is what the
 * player sees, and treating it as a code would hide a broken line.
 *
 * @param {string} line
 * @returns {Array<{ t: "text"|"code", v: string, raw?: string }>}
 */
export function tokenize(line) {
  if (typeof line !== "string" || line.length === 0) return [];
  /** @type {Array<{ t: string, v: string, raw?: string }>} */
  const out = [];
  let buf = "";
  const flush = () => {
    if (buf.length > 0) {
      out.push({ t: "text", v: buf });
      buf = "";
    }
  };
  let i = 0;
  while (i < line.length) {
    const pair = line.slice(i, i + 2);
    const replaced = DOUBLED.get(pair);
    if (replaced) {
      flush();
      out.push({ t: "text", v: replaced, raw: pair });
      i += 2;
      continue;
    }
    const ch = line[i];
    if (ch === "{") {
      const end = line.indexOf("}", i + 1);
      // A tag never spans a newline; a stray { before one is a typo, not a tag.
      const lineEnd = line.indexOf("\n", i + 1);
      if (end > i && (lineEnd === -1 || end < lineEnd)) {
        flush();
        out.push({ t: "code", v: line.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
    }
    if (ch === "[") {
      let depth = 0;
      let j = i;
      for (; j < line.length; j += 1) {
        if (line[j] === "[") depth += 1;
        else if (line[j] === "]") {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      if (j < line.length) {
        flush();
        out.push({ t: "code", v: line.slice(i, j + 1) });
        i = j + 1;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out;
}

/**
 * The codes of a line, in source order.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function controlCodes(text) {
  if (typeof text !== "string" || (text.indexOf("{") === -1 && text.indexOf("[") === -1)) return [];
  return tokenize(text)
    .filter((token) => token.t === "code")
    .map((token) => token.v);
}

/**
 * The text the player reads, with every tag and interpolation removed.
 *
 * @param {string} text
 * @returns {string}
 */
export function plainText(text) {
  if (typeof text !== "string") return "";
  return tokenize(text)
    .filter((token) => token.t === "text")
    .map((token) => token.v)
    .join("");
}

/**
 * Whether a screen literal still contains text after markup and slots are removed.
 *
 * A value such as "[message!tq]" or a lone "▸" is a placeholder or a glyph, not
 * a translatable label. Adding it to the dictionary would either do nothing or
 * put a translated prefix in front of a value the engine fills in at runtime.
 *
 * @param {string} text decoded screen text
 * @returns {boolean} true when at least one letter or digit remains
 */
export function hasVisibleScreenText(text) {
  return /[\p{L}\p{N}]/u.test(plainText(text));
}

/**
 * Fallback pattern for simple placeholders, including those inside text tags.
 */
const SLOTS = /\[[^[\]]*\]/g;

function placeholders(text) {
  return controlCodes(text).flatMap((code) => code.startsWith("[") ? [code] : code.match(SLOTS) || []);
}

/**
 * The Ren'Py profile.
 *
 * @type {import("../profile.js").EngineProfile}
 */
export const renpyProfile = {
  id: "renpy",

  prompt: {
    task(lang, sourceName = "Japanese") {
      return "You translate Ren'Py game text from " + sourceName + " into " + lang + ".";
    },
    escapeExamples: [
      "{b}",
      "{/b}",
      "{i}",
      "{color=#ff0000}",
      "{size=+4}",
      "{w}",
      "{nw}",
      "{#no-translate}",
      "[player_name]",
      "[var!q]",
      "[var:.2f]",
      "[[",
      "{{",
    ].join(", "),
  },

  grammar: { tokenize, controlCodes, placeholders, plainText, visibleText: plainText },

  slots: SLOTS,

  ...japaneseToChinese({ tokenize, controlCodes, plainText, visibleText: plainText }, SLOTS),
};

export default renpyProfile;
