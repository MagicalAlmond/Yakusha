import { buildGlossaryIndex, mentionedKeys } from "./glossary.js";
import { speakerTags } from "./speaker.js";

const categories = {
  Actors:"person", MapInfos:"place", Items:"item", Weapons:"item", Armors:"item",
  Skills:"skill", States:"skill", Enemies:"enemy", Classes:"class",
};

export function categoryOf(entry) {
  for (const context of entry.contexts || []) {
    if (/\.json:101$/.test(context)) return "person";
    if (/^Map\d+\.json:displayName$/.test(context)) return "place";
    const field = /^(Actors|MapInfos|Items|Weapons|Armors|Skills|States|Enemies|Classes)\.(?:json|rxdata|rvdata2?):(name|nickname)$/.exec(context);
    if (field) return field[2] === "nickname" ? "alias" : categories[field[1]];
  }
}

export function plainName(value) {
  return typeof value === "string" && value.length <= 40 && value.trim() === value &&
    /[\p{L}]/u.test(value) && !/[\x00-\x1f\\%<>{}\[\]「」！？。]/.test(value);
}

// Count distinct source lines, including the standalone database entry.
// Frequent katakana are suggestions only, never automatic model instructions.
export function sourceTerms(entries) {
  const terms = new Map(), frequent = new Map();
  function add(source, category) {
    if (category && plainName(source) && !terms.has(source)) {
      const text = Object.hasOwn(entries, source) ? entries[source].text : "";
      terms.set(source, { source, category, target:plainName(text) ? text : "", count:0 });
    }
  }
  const keys = Object.keys(entries);
  for (const key of keys) {
    const entry = entries[key];
    add(key, categoryOf(entry));
    for (const name of speakerTags(key)) add(name, "person");
    for (const name of entry.speakers || []) add(name, "person");
    for (const name of new Set(key.match(/[ァ-ヺ][ァ-ヺー・]{2,19}(?![ァ-ヺー・])/g))) {
      frequent.set(name, (frequent.get(name) || 0) + 1);
    }
  }
  for (const [name, count] of frequent) if (count >= 5) add(name, "candidate");
  const index = buildGlossaryIndex(Object.fromEntries(terms));
  for (const key of keys) {
    const hits = mentionedKeys(index, key);
    for (const name of entries[key].speakers || []) hits.add(name);
    for (const name of hits) if (terms.has(name)) terms.get(name).count++;
  }
  return [...terms.values()].sort((a,b) => (a.category === "candidate") - (b.category === "candidate") || b.count - a.count);
}

// A manually maintained glossary always wins over inferred database translations.
export function databaseGlossary(entries, manual = {}) {
  const terms = Object.create(null);
  for (const [key, entry] of Object.entries(entries)) {
    if (key.length >= 2 && categoryOf(entry) && plainName(key) && plainName(entry.text) && !entry.error) terms[key] = entry.text;
  }
  return Object.assign(terms, manual);
}
