/**
 * Traditional-only characters shared by every language pair.
 *
 * The audit and the correction pass use the same traditional/simplified pairs.
 *
 * @module languages/traditional
 */

import { TRADITIONAL_JOINED } from "../data/traditional.js";

// The generated table omits 開, common in Chinese game menus.
const pairs = new Map([["開", "开"]]);
for (let i = 0; i + 1 < TRADITIONAL_JOINED.length; i += 2) {
  pairs.set(TRADITIONAL_JOINED[i], TRADITIONAL_JOINED[i + 1]);
}
export const TRADITIONAL = new Set(pairs.keys());
export const simplify = text => Array.from(text, ch => pairs.get(ch) ?? ch).join("");
