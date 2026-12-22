/** GetInformation reads these six MV parameters once, during script load. */
export const POPUP = {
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
const prefix = "plugins.js:" + POPUP.plugin + ":";

export function isPopup(entry) {
  return Array.isArray(entry?.contexts) && entry.contexts.some(context => typeof context === "string" && context.startsWith(prefix));
}

export function validPopup(source, target) {
  if (skip.test(target)) return false;
  const a = source.match(tokens) || [];
  const b = target.match(tokens) || [];
  return a.length === b.length && a.every((token, i) => token === b[i]);
}

export function popupIndex(plugins) {
  return plugins.findIndex(p => p?.status === true && p.name === POPUP.plugin &&
    POPUP.fields.some(field => typeof p.parameters?.[field] === "string" && !skip.test(p.parameters[field])));
}

export function collectPopups(plugins, add) {
  const index = popupIndex(plugins);
  if (index < 0) return;
  for (const field of POPUP.fields) {
    const text = plugins[index].parameters[field];
    if (typeof text !== "string" || skip.test(text)) continue;
    add(text, prefix + field, "plugins.js#/" + index + "/parameters/" + field);
  }
}
