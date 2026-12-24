/**
 * Sakura v1 translates numbered lines, not JSON. Keep the mapping and all
 * engine tokens on this side of the wire. Reject a malformed sequence before
 * handing even the first translation to the normal dictionary validator.
 */
const system = "你是一个轻小说翻译模型，可以流畅通顺地以轻小说的风格将日文翻译成简体中文，并联系上下文正确使用人称代词，不擅自添加原文中没有的代词。";
// Keep literal numeric labels out of the same namespace as our line numbers.
// Don't treat arbitrary underscore words or backslash-prefixed kana as codes.
const separators = /(\\I\[_icon\]|\\[a-zA-Z]+(?:\[\d+\])?|\\[\\$.|^!><{}]|_(?:name|num|desc[12]|icon)(?![a-zA-Z\d])|%\d+|\r\n?|\n|【\d+】)/g;
const number = i => "【"+String(i+1).padStart(2,"0")+"】";

export function sakuraHasText(key) {
  return Boolean(key.replace(separators, "").trim());
}

export function sakuraPlan(items, glossary) {
  const lines = [];
  const parts = items.map(({key}) => key.split(separators).map((part,i) => {
    if (i%2 || !part.trim()) return part;
    const text = part.trim();
    const index = lines.length;
    lines.push(number(index)+text);
    return {index, prefix:part.slice(0,part.length-part.trimStart().length), suffix:part.slice(part.trimEnd().length)};
  }));
  // Bound the term block separately, even when the game has a huge glossary.
  let terms = "";
  for (const [from,to] of Object.entries(glossary || {})) {
    const row = from+"->"+to;
    if (!/[\r\n]/.test(row) && terms.length+row.length < 128) terms += row+"\n";
  }
  const header = terms ? "根据以下术语表（可以为空）：\n"+terms+
    "将下面的日文文本根据上述术语表的对应关系和备注翻译成中文：\n" : "将下面的日文文本翻译成中文：\n";
  const prompt = header + lines.join("\n");
  function readLines(content, count) {
    const output = content.trim().split(/\r?\n/);
    const invalid = () => { throw Object.assign(new Error("Sakura line identifiers do not match the request"), {code:"E_SAKURA_ALIGNMENT"}); };
    if (output.length !== count) invalid();
    return output.map((line,i) => {
      const tag = number(i);
      if (!line.startsWith(tag)) invalid();
      const text = line.slice(tag.length).trim();
      if (!text || /【\d+】|[\r\n]/.test(text)) invalid();
      return text;
    });
  }
  function assemble(texts) {
    return JSON.stringify({translations:parts.map((row,i) => ({
      i,t:row.map(p => typeof p === "string" ? p : p.prefix+texts[p.index]+p.suffix).join(""),
    }))});
  }
  // If even a single multi-line item loses numbering, retry small sections.
  // Assemble only after every section passes the same strict numbering test.
  function sections(size) {
    const result = [];
    for (let start = 0; start < lines.length; start += size) {
      const chunk = lines.slice(start, start + size).map((line,i) =>
        number(i) + line.slice(number(start + i).length));
      result.push({prompt:header + chunk.join("\n"), read:reply => readLines(reply, chunk.length)});
    }
    return result;
  }
  return {system, prompt, decode:reply => assemble(readLines(reply, lines.length)),
    count:lines.length, sections, assemble};
}
