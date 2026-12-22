import { simplify } from "../languages/traditional.js";
import { buildGlossaryIndex, mentionedKeys } from "./glossary.js";
import { categoryOf, databaseGlossary } from "./lexicon.js";
import { validateTranslation } from "./translate.js";
import { verifyDictionary } from "./verify.js";

// Only a single explicit RPG Maker name box identifies the translated span
// independently of the spelling chosen by the model. Never guess in prose.
function speaker(text) {
  if (!text.includes("<") || text.indexOf("<") !== text.lastIndexOf("<") || /[[\]{}]/.test(text)) return null;
  return /(?<!\\)\\[Nn]<([\p{Script=Han}ぁ-ゖァ-ヺー]{2,40})>/u.exec(text)?.[1];
}

function namesByTarget(glossary) {
  const owners = new Map();
  for (const [source, target] of Object.entries(glossary)) {
    if (!owners.has(target)) owners.set(target, source);
    else owners.set(target, null);
  }
  return owners;
}

// When a saved spelling overrides an old database name, both sides can be
// identified exactly. A second source/target match or a compound is ambiguous.
function knownRenames(entries, manual, owners) {
  const renames = new Map();
  const db = databaseGlossary(entries);
  const oldOwners = namesByTarget(db);
  for (const [source, after] of Object.entries(manual)) {
    const before = db[source];
    if (!before || before === after || categoryOf(entries[source]) !== "person") continue;
    if (oldOwners.get(before) !== source || owners.has(before) || owners.get(after) !== source) continue;
    if (![before, after].every(name => /^[\p{Script=Han}]{2,40}$/u.test(name))) continue;
    renames.set(source, {before, after});
  }
  return renames;
}

// Work only on this run's model output. Keep approved/marked rows, manual
// exact translations and the database names that supplied the prompt intact.
export function planCorrections(entries, keys, manual, profile) {
  const glossary = databaseGlossary(entries, manual);
  const owners = namesByTarget(glossary);
  const renames = knownRenames(entries, manual, owners);
  const sourceIndex = renames.size && buildGlossaryIndex(glossary);
  const targetIndex = renames.size && buildGlossaryIndex(Object.fromEntries([...owners.keys()].map(t=>[t,true])));
  const protectedTargets = buildGlossaryIndex(Object.fromEntries(
    [...owners.keys()].filter(t => t && simplify(t) !== t).map(t => [t, true])
  ));
  const candidates = Object.create(null);
  for (const key of keys) {
    const row = entries[key];
    if (!row?.text || row.review || row.error || row.seeded || Object.hasOwn(manual, key) || categoryOf(row)) continue;
    candidates[key] = row;
  }
  const audit = rows => verifyDictionary({entries:rows}, {profile, glossary, kinds:["trad","term"]});
  const before = audit(candidates);
  const traditional = new Set(before.problems.filter(p => p.kind === "trad").map(p => p.key));
  const termDrift = new Map();
  for (const {key, kind, name} of before.problems) {
    if (kind !== "term") continue;
    termDrift.set(key, termDrift.has(key) ? null : name);
  }
  const changes = [];
  for (const [key, row] of Object.entries(candidates)) {
    let text = row.text;
    const simple = !/[\\[\]{}<>]|%\(/.test(text);
    // Rich markup may contain script arguments, filenames or substitutions.
    // Leave those lines for review, except the paired speaker case below.
    if (simple && !mentionedKeys(protectedTargets, text).size) {
      if (traditional.has(key)) text = simplify(text);
      else if (termDrift.get(key)) {
        // A kanji shared with the source won't trigger the general audit.
        // Correct only the uniquely matched term, leaving other kanji alone.
        const name = termDrift.get(key), expected = glossary[name];
        const normalized = simplify(text);
        const start = normalized.indexOf(expected);
        if (expected.length >= 2 && owners.get(expected) === name && start >= 0 &&
            start === normalized.lastIndexOf(expected) && key.split(name).length === 2) {
          text = text.slice(0, start) + expected + text.slice(start + expected.length);
        }
      }
    }
    if (renames.size && simple && !/[\\[\]{}<>]/.test(key)) {
      const hits = [...mentionedKeys(sourceIndex, key)];
      const rename = hits.length === 1 && renames.get(hits[0]);
      if (rename && key.split(hits[0]).length === 2 && text.split(rename.before).length === 2 &&
          !mentionedKeys(targetIndex, text).size) {
        text = text.replace(rename.before, rename.after);
      }
    }
    if (profile?.id === "rpg-maker" || profile?.id === "rgss") {
      const source = speaker(key), actual = speaker(text);
      const expected = source && glossary[source];
      if (source && actual && expected && actual !== expected &&
          /^[\p{Script=Han}]{2,40}$/u.test(expected) && owners.get(expected) === source &&
          !owners.has(actual) && (categoryOf(entries[source] || {}) === "person" || Object.hasOwn(manual, source))) {
        text = text.replace(/(\\[Nn]<)[^<>]+>/u, (_, open) => open + expected + ">");
      }
    }
    if (text === row.text || !validateTranslation(key, text, {profile}, row).ok) continue;
    changes.push({key, before:row.text, after:text});
    candidates[key] = {...row, text};
  }
  const after = changes.length ? audit(candidates) : before;
  return {changes, remainingTerms:after.counts.term || 0, remainingTraditional:after.counts.trad || 0};
}
