import { crc32, deflateRawSync } from "node:zlib";

// Fixed, small set of in-memory package files. UTF-8 names, no extra fields,
// fixed DOS timestamp (1980-01-01) and no machine-specific filesystem metadata.
export function patchZip(files) {
  const chunks = [], directory = [];
  let offset = 0;
  for (const [leaf, value] of Object.entries(files)) {
    if (!leaf || /[\\/:]/.test(leaf) || leaf === "..") throw Error("Invalid patch filename");
    const name = Buffer.from("YakushaPatch/" + leaf);
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
    const compressed = deflateRawSync(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(0x800,6);
    local.writeUInt16LE(8,8);
    local.writeUInt16LE(33,12);
    local.writeUInt32LE(crc32(bytes),14);
    local.writeUInt32LE(compressed.length,18);
    local.writeUInt32LE(bytes.length,22);
    local.writeUInt16LE(name.length,26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(20,4);
    local.copy(record,6,4);
    record.writeUInt32LE(offset,42);
    directory.push(record,name);
    chunks.push(local,name,compressed);
    offset += local.length + name.length + compressed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length/2,8);
  end.writeUInt16LE(directory.length/2,10);
  end.writeUInt32LE(index.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...chunks,index,end]);
}
