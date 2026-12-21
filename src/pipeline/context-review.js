import { characterHints } from "./characters.js";
import { databaseGlossary, sourceTerms } from "./lexicon.js";
import { verifyDictionary } from "./verify.js";

// Offline quality review grouped for a player. It never rewrites text or calls a model.
export function reviewContext(entries, glossary = [], options = {}) {
  const terms = options.terms ?? sourceTerms(entries);
  const hints = options.hints ?? characterHints(entries, terms, glossary);
  const groups = { nameVariant: [], untranslated: [], glossaryMissing: [] };
  for (const [source, hint] of Object.entries(hints)) {
    for (const variant of hint.variants || []) groups.nameVariant.push({ source, ...variant });
  }
  // Use the same visible-text and compound-term rules as the install check.
  const saved = databaseGlossary(entries, Object.fromEntries(glossary.filter(t => t.target?.trim()).map(t => [t.source, t.target])));
  const audit = verifyDictionary({ entries }, { profile:options.profile, kinds:["kana", "term"], glossary:saved });
  for (const { key, target:text, kind, name } of audit.problems) {
    if (kind === "kana") groups.untranslated.push({ key, text, contexts:entries[key].contexts || [] });
    if (kind === "term") groups.glossaryMissing.push({ key, source:name, expected:saved[name], text });
  }
  return { groups, counts:Object.fromEntries(Object.entries(groups).map(([k,v]) => [k,v.length])), terms };
}
