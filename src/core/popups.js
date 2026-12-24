import fs from "node:fs";
import path from "node:path";
import { assertInsideRoot } from "./paths.js";

/** Only player-visible fields read by the supported versions at script load. */
export const POPUP = {
  menus: {
    mv: {autobattle:["Auto Attack Text Party"], AlchemySystem:["TargetItemText"]},
    mz: {
      MNKR_SupponShopStockMZ:["Label of sold out"],
      CreateShop:["MenuCommand","BuyName","SellName","CancelName"],
      MasterVolumeOption:["itemName"],
      QuestListMenu_v9:["MenuCommandName"],
    },
  },
  questFields:["QuestName","QuestLocation","QuestDetail"],
  plugin: "GetInformation",
  fields: ["Get Gold Text", "Lost Gold Text", "Get Item Text", "Lost Item Text",
    "Get Item Text Num", "Lost Item Text Num"],
  // Compare a single ordered sequence. Moving _num across a colour change
  // changes the rendering, even if all the individual tokens still exist.
  tokens: /\\I\[_icon\]|\\[a-zA-Z]+(?:\[\d+\])?|\\.|_[a-zA-Z]+\d*|%\d+|\r?\n/g.source,
  skip: /^\s*(?:$|null\s*$|_se\[|[\[{])/i.source,
};
const skip = new RegExp(POPUP.skip, "i");
const tokens = new RegExp(POPUP.tokens, "g");
const prefixes = [POPUP.plugin, ...Object.keys(POPUP.menus.mv), ...Object.keys(POPUP.menus.mz)]
  .map(name => "plugins.js:" + name + ":");

export function isPopup(entry) {
  return Array.isArray(entry?.contexts) && entry.contexts.some(context =>
    typeof context === "string" && prefixes.some(prefix => context.startsWith(prefix)));
}

export function validPopup(source, target) {
  if (skip.test(target)) return false;
  const a = source.match(tokens) || [];
  const b = target.match(tokens) || [];
  return a.length === b.length && a.every((token, i) => token === b[i]);
}

function fieldsFor(name,engine) {
  if (engine === "mv" && name === POPUP.plugin) return POPUP.fields;
  const menus = POPUP.menus[engine];
  return menus && Object.hasOwn(menus,name) ? menus[name] : [];
}

export function popupIndex(plugins,engine="mv") {
  return plugins.findIndex(p => p?.status === true &&
    ((engine === "mz" && p.name === "QuestListMenu_v9") ||
      fieldsFor(p.name,engine).some(field => typeof p.parameters?.[field] === "string" && !skip.test(p.parameters[field]))));
}

// The quest window draws an empty-list message and two constant prefixes.
// Read only these literal calls in its class, without evaluating any script.
export function questHeaders(root,plugins) {
  if (!root || !plugins.some(p=>p?.status===true && p.name==="QuestListMenu_v9")) return [];
  const file=path.join(root,"js","plugins","QuestListMenu_v9.js");
  let lines;
  try {
    assertInsideRoot({root}, file);
    lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  } catch { return []; }
  const headers=[];
  let indent, inComment = false;
  for (const [i,line] of lines.entries()) {
    if (inComment || line.trimStart().startsWith("/*")) {
      inComment = !line.includes("*/");
      continue;
    }
    if (indent===undefined) {
      const start=/^(\s*)class Window_QuestDetail extends Window_Base\s*\{\s*$/.exec(line);
      if (start) indent=start[1];
      continue;
    }
    if (line.trim()==="}" && line.indexOf("}")===indent.length) break;
    const call=/^\s*this\.drawText\("([^"\\]{1,80})"\s*(?:\+\s*(name|location))?\s*,\s*0,\s*(?:0|y),\s*this\.contents\.width\);\s*$/.exec(line);
    if (call && /[ぁ-ヿ一-龥]/.test(call[1])) headers.push({text:call[1],field:call[2]||"empty",line:i+1});
  }
  return headers;
}

export function collectPopups(plugins, add, engine="mv", root) {
  for (const [index,p] of plugins.entries()) {
    if (p?.status!==true) continue;
    const prefix="plugins.js:"+p.name+":";
    const base="plugins.js#/"+index+"/parameters/";
    function put(text,field,locator=base+field) {
      if (typeof text==="string" && !skip.test(text)) add(text,prefix+field,locator);
    }
    for (const field of fieldsFor(p.name,engine)) put(p.parameters?.[field],field);
    if (engine!=="mz" || p.name!=="QuestListMenu_v9") continue;
    for (const header of questHeaders(root,plugins)) {
      put(header.text,"draw."+header.field,"js/plugins/QuestListMenu_v9.js:"+header.line);
    }
    let rows;
    try { rows=JSON.parse(p.parameters?.QuestList); } catch { continue; }
    if (!Array.isArray(rows)) continue;
    for (const [i,row] of rows.entries()) {
      let quest;
      try { quest=JSON.parse(row); } catch { continue; }
      for (const field of POPUP.questFields) {
        let value=quest?.[field];
        if (field==="QuestDetail" && typeof value==="string" && value.startsWith('"')) {
          try { value=JSON.parse(value); } catch { continue; }
        }
        put(value,field,base+"QuestList/"+i+"/"+field);
      }
    }
  }
}
