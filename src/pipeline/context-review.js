import { characterHints } from "./characters.js";
import { sourceTerms } from "./lexicon.js";
const japanese = /[\u3040-\u30ff]/u;

// Offline quality review grouped for a player. It never rewrites text or calls a model.
export function reviewContext(entries, glossary = []) {
  const terms = sourceTerms(entries);
  const hints = characterHints(entries, terms, glossary);
  const groups = { nameVariant: [], untranslated: [], glossaryMissing: [] };
  for (const [source, hint] of Object.entries(hints)) {
    for (const variant of hint.variants || []) groups.nameVariant.push({ source, ...variant });
  }
  for (const [key, entry] of Object.entries(entries || {})) {
    if (!entry || typeof entry !== "object") continue;
    const text = typeof entry.text === "string" ? entry.text : "";
    if (text && japanese.test(text)) groups.untranslated.push({ key, text, contexts:entry.contexts || [] });
    for (const term of glossary) {
      if (term?.source && term.target && key.includes(term.source) && !text.includes(term.target)) {
        groups.glossaryMissing.push({ key, source:term.source, expected:term.target, text });
      }
    }
  }
  return { groups, counts:Object.fromEntries(Object.entries(groups).map(([k,v]) => [k,v.length])), terms };
}
