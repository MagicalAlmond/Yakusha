import { buildGlossaryIndex, mentionedKeys } from "./glossary.js";
import { plainName } from "./lexicon.js";

const suffix = /^(ちゃん|さん|さま|たん|くん|先輩|先生|様|君|殿|嬢)/;
const han = /[\p{Script=Han}]+/gu;

function increment(map, value) {
  map.set(value, (map.get(value) || 0) + 1);
}

// Only propose spellings. A frequent substring is not proof of identity.
function alternatives(text, preferred, key, source) {
  const found = new Set();
  const add = name => {
    if (plainName(name) && name !== preferred && name.length >= 2 && name.length <= 10) found.add(name);
  };
  if (key === source) add(text);
  if (key.includes("<" + source + ">") && key.split("<").length === 2) {
    const tags = [...text.matchAll(/<([^<>]+)>/g)];
    if (tags.length === 1) add(tags[0][1]);
  }
  if (preferred.length < 2 || preferred.length > 8 || text.includes(preferred)) return found;
  // Repeated alternate spellings often differ by one Chinese character.
  for (const part of text.match(han) || []) {
    for (let i = 0; i + preferred.length <= part.length; i++) {
      const word = part.slice(i, i + preferred.length);
      let different = 0;
      for (let j = 0; j < word.length; j++) if (word[j] !== preferred[j]) different++;
      if (different === 1) add(word);
    }
  }
  return found;
}

export function characterHints(entries, candidates, glossary) {
  const saved = new Map(glossary.map(t => [t.source,t]));
  const people = new Map();
  const actors = new Map();
  for (const term of [...candidates, ...glossary]) {
    if (term.category !== "person" && !saved.has(term.source)) continue;
    const source = term.source;
    if (!plainName(source)) continue;
    const target = saved.get(source)?.target || term.target;
    people.set(source, {source,target, aliases:new Map(), counts:new Map(), direct:new Set()});
  }
  for (const [name,entry] of Object.entries(entries)) {
    for (const locator of entry.locator || []) {
      const m = /^(Actors\.(?:json|rxdata|rvdata2?)#\/\d+\/)@?(name|nickname)$/.exec(locator);
      if (!m) continue;
      if (!actors.has(m[1])) actors.set(m[1], {});
      actors.get(m[1])[m[2]] = name;
    }
  }
  for (const {name,nickname} of actors.values()) {
    if (nickname && name !== nickname) people.get(name)?.aliases.set(nickname,"actor");
  }
  const index = buildGlossaryIndex(Object.fromEntries(people));
  const variantPool = new Set();
  for (const [key,entry] of Object.entries(entries)) {
    for (const name of mentionedKeys(index,key)) {
      const person = people.get(name);
      for (const tail of key.split(name).slice(1)) {
        const honorific = suffix.exec(tail)?.[0];
        if (honorific && !suffix.test(name.slice(-1))) person.aliases.set(name+honorific,"honorific");
      }
      if (!entry.text || !person.target) continue;
      for (const word of alternatives(entry.text, person.target, key, name)) {
        increment(person.counts, word);
        if (key === name || (key.includes("<"+name+">") && entry.text.includes("<"+word+">"))) person.direct.add(word);
        if (person.counts.get(word) >= 2) variantPool.add(word);
      }
    }
  }
  // Exclude fragments that occur mostly in unrelated sentences.
  const total = new Map();
  if (variantPool.size) {
    const variants = buildGlossaryIndex(Object.fromEntries([...variantPool].map(k=>[k,true])));
    for (const entry of Object.values(entries)) {
      for (const word of mentionedKeys(variants, entry.text)) increment(total,word);
    }
  }
  const hints = new Map();
  for (const {source, aliases, counts, direct} of people.values()) {
    const variants = [...counts].filter(([word,n]) => direct.has(word) || (n >= 2 && n * 2 >= total.get(word)))
      .sort((a,b)=>b[1]-a[1]).slice(0,12).map(([word,count])=>({word,count}));
    const related = [];
    for (const [name,kind] of aliases) {
      if (!plainName(name) || saved.get(name)?.owner) continue;
      related.push({source:name,kind,target:saved.get(name)?.target || (Object.hasOwn(entries,name) ? entries[name].text : "")});
    }
    if (variants.length || related.length) hints.set(source,{variants,related});
  }
  return Object.fromEntries(hints);
}

// A project may have one canonical owner per alias. Reject conflicting
// imports instead of silently moving a nickname to a different character.
export function validateGroups(terms) {
  const byName = new Map(terms.map(t=>[t.source,t]));
  for (const term of terms) {
    if (!term.owner) continue;
    const parent = byName.get(term.owner);
    if (!parent || parent.owner || term.owner === term.source) throw new Error("conflict");
  }
}
