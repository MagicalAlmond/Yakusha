// Only a complete MV name-box line, with optional font size and portrait.
// The plugin also receives these patterns at install time. No matching on
// generic <...> tags, expressions or commands embedded in dialogue.
export const platePattern = /^(\\nc<(?:\\fs\[\d+\])?)([^<>\\\r\n]{1,64})(>(?:\\fs\[\d+\])?(?:\\bustA\[\d+(?:, *\d+)?\])*)$/i;
export const dynamicPlate = /^\\nc<\\(?:cname|sname)>$/i;
export const numericArgs = /^\[\d+(?:, *\d+)+\]/;

export function nameplate(text) {
  if (typeof text !== "string") return null;
  const m = platePattern.exec(text);
  if (!m || !m[2].trim()) return null;
  return {prefix:m[1], name:m[2], suffix:m[3]};
}

// A name may be translated, but changing the portrait, font, brackets or
// inserting another control code must be rejected even on a manual edit.
export function samePlate(a,b) {
  if (dynamicPlate.test(a) || dynamicPlate.test(b)) return a === b;
  const left = nameplate(a), right = nameplate(b);
  if (!left && !right) return true;
  return !!left && !!right && left.prefix === right.prefix && left.suffix === right.suffix;
}

export function plateAction(text) {
  const plate = nameplate(text);
  if (!plate || !/^[\p{L}\p{M}\d .!?&'’\-]+$/u.test(plate.name) || !/\p{L}/u.test(plate.name)) return null;
  return {
    source: plate.name,
    restore(name) {
      const clean = name.trim();
      return clean && !/[<>\\\x00-\x1f{}\[\]]/.test(clean) ? plate.prefix + clean + plate.suffix : "";
    },
  };
}
