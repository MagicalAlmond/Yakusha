import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {verifiedPortableLauncher} from "../src/engines/portable.js";

test("verifiedPortableLauncher accepts current and legacy runners and rejects tampered bytes", t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-launcher-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const current=fs.readFileSync(new URL("../src/engines/portable-runner.exe",import.meta.url));
  const legacy=fs.readFileSync(new URL("./fixtures/portable-runner-legacy.exe",import.meta.url));
  const zh=path.join(dir,"启动中文版.exe"), original=path.join(dir,"启动原版.exe");
  fs.writeFileSync(zh,current);
  assert.equal(verifiedPortableLauncher({dir}),zh);
  fs.writeFileSync(zh,legacy);
  assert.equal(verifiedPortableLauncher({dir}),zh);
  fs.writeFileSync(original,legacy);
  assert.equal(verifiedPortableLauncher({dir},true),original);
  const tampered=Buffer.from(legacy);
  tampered[Math.floor(tampered.length/2)]^=1;
  fs.writeFileSync(zh,tampered);
  assert.throws(()=>verifiedPortableLauncher({dir}),{code:"E_IO"});
  fs.writeFileSync(zh,Buffer.concat([current,Buffer.from([0])]));
  assert.throws(()=>verifiedPortableLauncher({dir}),{code:"E_IO"});
});
