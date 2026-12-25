import {createHash} from "node:crypto";

// YKD1: base SHA-256, result length, then signed little-endian lengths.
// Positive records copy from a base offset; negative ones contain literal bytes.
export function encodeDelta(base, next) {
  const int = n => { const bytes = Buffer.alloc(4); bytes.writeInt32LE(n); return bytes; };
  const chunks = [Buffer.from("YKD1"),createHash("sha256").update(base).digest(),int(next.length)];
  let pos = 0, cursor = 0, literal = 0;
  function flush() {
    if (pos > literal) chunks.push(int(literal-pos),next.subarray(literal,pos));
  }
  while (pos < next.length) {
    let run = 0;
    while (pos+run < next.length && next[pos+run] === base[cursor+run]) run++;
    if (run >= 32) {
      flush();
      chunks.push(int(run),int(cursor));
      pos += run;
      cursor += run;
      literal = pos;
      continue;
    }
    // Resynchronize after additions or deletions. Bound search work for unrelated inputs.
    if (next.length-pos < 32) break;
    const lo = Math.max(0,cursor-4096);
    const match = base.subarray(lo,cursor+4096).indexOf(next.subarray(pos,pos+32));
    if (match < 0) {
      pos += 64;
      cursor += 64;
    } else cursor = lo+match;
  }
  pos = next.length;
  flush();
  return Buffer.concat(chunks);
}
