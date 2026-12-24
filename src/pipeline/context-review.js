import { characterHints } from "./characters.js";
import { databaseGlossary, sourceTerms } from "./lexicon.js";
import { verifyDictionary } from "./verify.js";

// Offline quality review grouped for a player. It never rewrites text or calls a model.
export function reviewContext(entries, glossary = [], options = {}) {
  const terms = options.terms ?? sourceTerms(entries);
  const hints = options.hints ?? characterHints(entries, terms, glossary);
  const groups = { nameVariant: [], sameName: [], untranslated: [], glossaryMissing: [] };
  const savedNames = new Map(glossary.map(t=>[t.source,t]));
  const people = new Map();
  for (const {source,category,target} of terms) {
    const term = savedNames.get(source);
    const name = term?.target || target;
    if (category !== "person" || !name || term?.owner) continue;
    if (!people.has(name)) people.set(name,[]);
    people.get(name).push(source);
  }
  for (const [text,names] of people) {
    if (names.length > 1) groups.sameName.push({key:names[0],names,source:names.join(" / "),text});
  }
  for (const [source, hint] of Object.entries(hints)) {
    for (const variant of hint.variants || []) groups.nameVariant.push({ source, ...variant });
  }
  // Use the same visible-text and compound-term rules as the install check.
  const saved = databaseGlossary(entries, Object.fromEntries(glossary.filter(t => t.target?.trim()).map(t => [t.source, t.target])));
  const audit = verifyDictionary({ entries }, { profile:options.profile, kinds:["kana", "term"], glossary:saved });
  for (const { key, target:text, kind, name, sceneLocation } of audit.problems) {
    const location = sceneLocation ? {sceneLocation} : {};
    if (kind === "kana") groups.untranslated.push({ key, text, contexts:entries[key].contexts || [], ...location });
    if (kind === "term") groups.glossaryMissing.push({ key, source:name, expected:saved[name], text, ...location });
  }
  return { groups, counts:Object.fromEntries(Object.entries(groups).map(([k,v]) => [k,v.length])), terms };
}
