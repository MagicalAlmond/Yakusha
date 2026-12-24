import { speakerTags } from "./speaker.js";

// A gap may contain a branch, transfer, choice, etc. Bridge one missing command
// only if extraction actually saw a Show Text header there.
const slot = /^((?:Map\d+|CommonEvents|Troops)\.(?:json|rvdata2?|rxdata))#((?:\/@?\w+)*\/@?list)\/(\d+)\/@?param(?:eter)?s\/(0|4)$/;
const order = new Intl.Collator("en", {numeric:true});
const address = /先生|さん|さま|様|くん|ちゃん|先輩|殿/;
const self = /僕|俺|わたし|私|あたし|わし/;

// Omitting a title or a subject can be idiomatic. These are review cues only.
export function voiceHint(source, target) {
  if (!target) return "";
  if (address.test(source) && !/小姐|先生|老师|大人|阁下|同学|酱|君|前辈|女士|殿下|桑|小|哥|姐/.test(target)) return "address";
  if (self.test(source) && !/[我咱]|人家|老子|本人/.test(target)) return "pronoun";
  return "";
}

export function dialogueRows(entries) {
  const headers = new Map(), rows = [];
  for (const [key, entry] of Object.entries(entries)) {
    const contexts = new Set(entry.contexts || []);
    const starts = new Set(entry.headers || []);
    for (const loc of entry.locator || []) {
      const match = slot.exec(loc);
      if (!match) continue;
      const [,file,path,n,param] = match;
      const scene = file+"#"+path;
      const index = Number(n);
      if (param === "4") {
        if (contexts.has(file+":101")) headers.set(scene+"/"+index,key);
        continue;
      }
      if (!contexts.has(file+":401") || contexts.has(file+":405") ||
          (!file.endsWith(".json") && contexts.has(file+":101"))) continue;
      const editable = /^(mv|mz)$/.test(entry.engine) && file.endsWith(".json") && !!entry.text;
      const custom = editable && entry.sceneText?.[loc];
      rows.push({key,loc,scene,index,header:starts.has(loc),editable,
        base:entry.text,text:custom || entry.text,custom:!!custom});
    }
  }
  rows.sort((a,b)=>order.compare(a.scene,b.scene) || a.index-b.index);
  const counts = new Map();
  let previous, speaker, group = 0;
  for (const [i,row] of rows.entries()) {
    counts.set(row.key,(counts.get(row.key)||0)+1);
    const name = headers.get(row.scene+"/"+(row.index-1));
    const newBox = row.header || !!name;
    if (!previous || previous.scene !== row.scene || row.index !== previous.index+(newBox ? 2 : 1)) {
      group++;
      speaker = "";
    }
    if (newBox) speaker = name || "";
    // Older games often draw the name as a separate, sometimes coloured,
    // line. Require a real message start and a quoted line in the same box.
    const next = rows[i+1];
    if (newBox && !name && next?.scene === row.scene && next.index === row.index+1 && /^[「『]/.test(next.key)) {
      const color = /^\\C\[\d+\]([\p{L}ー]{1,10})\\C\[0\]$/iu.exec(row.key);
      if (color) speaker = color[1];
      else if (entries[row.key].contexts.some(c=>/^Actors\.json:name$/.test(c))) speaker = row.key;
    }
    const tags = speakerTags(row.key);
    if (tags.length === 1) speaker = tags[0];
    row.speaker = speaker;
    row.voice = address.test(row.key) || self.test(row.key);
    row.group = group;
    previous = row;
  }
  for (const row of rows) row.uses = counts.get(row.key);
  return rows;
}

// Order only the authorised items. Never attach raw paths, other lines or
// names to the prompt. A repeated source has no single reliable speaker.
export function orderDialogue(items, entries) {
  if (!items.some(item=>item.contexts?.some(c=>typeof c==="string" && c.endsWith(":401")))) return items;
  const selected = new Map(items.map(item=>[item.key,item]));
  const ordered = [];
  let previous, sequence = 0;
  const roles = new Map();
  for (const row of dialogueRows(entries)) {
    const item = selected.get(row.key);
    if (!item || row.uses !== 1) { previous = null; continue; }
    if (previous?.group !== row.group) sequence++;
    if (row.speaker && !roles.has(row.speaker)) roles.set(row.speaker,roles.size+1);
    ordered.push({...item,sequence,role:roles.get(row.speaker),position:ordered.length});
    previous = row;
    selected.delete(row.key);
  }
  return [...ordered,...selected.values()];
}

export function promptItems(batch) {
  const roles = new Map();
  let scene = 0;
  return batch.map(({key,sequence,role},i)=>{
    const item = {i,text:key};
    if (!sequence) return item;
    if (batch[i-1]?.sequence !== sequence || batch[i-1].position+1 !== batch[i].position) scene++;
    item.scene = scene;
    if (role) {
      if (!roles.has(role)) roles.set(role,roles.size+1);
      item.speaker = roles.get(role);
    }
    return item;
  });
}
