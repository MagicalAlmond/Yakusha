import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {inflateRawSync,crc32} from "node:zlib";
import {runGuiCommand} from "../gui/handlers.js";
import {parsePluginsJs} from "../src/core/pluginsfile.js";
import {dictionaryPath,saveDictionary} from "../src/core/dict.js";

const location = "CommonEvents.json#/1/list/0/parameters/0";

function fixture(t,engine) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-patch-"));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const host = path.join(tmp,"author");
  const root = engine === "mv" ? path.join(host,"www") : host;
  const copy = path.join(tmp,"游戏 副本");
  const dest = engine === "mv" ? path.join(copy,"www") : copy;
  fs.cpSync(fileURLToPath(new URL("./fixtures/mini-"+engine,import.meta.url)),root,{recursive:true});
  fs.writeFileSync(path.join(host,"Game.exe"),"private-host-file");
  fs.mkdirSync(path.join(root,"save"));
  fs.writeFileSync(path.join(root,"save","save1.rpgsave"),"private-save");
  const staging = path.join(tmp,"copy");
  fs.cpSync(host,staging,{recursive:true});
  fs.renameSync(staging,copy);
  const out = path.join(tmp,"test.zip");
  const update = (text="是")=>saveDictionary(dictionaryPath(root),{game:"private-title",entries:{
    "はい":{text,contexts:["private-context"],locator:[location,"D:/private-path"],sceneText:{[location]:"好","D:/private-path":"secret"}},
    "private-pending":{text:"",contexts:[]},
  }});
  update();
  const pack = (flags={})=>runGuiCommand("export",[host],{flags:{format:"patch",out,...flags}});
  return {host,root,copy,dest,out,update,pack};
}

function unpack(out,copy,delta=false) {
  const bytes = fs.readFileSync(out);
  const folder = delta ? "YakushaUpdate" : "YakushaPatch";
  const dir = path.join(copy,folder);
  fs.mkdirSync(dir,{recursive:true});
  const names = [];
  let pos = 0;
  while (bytes.readUInt32LE(pos) === 0x04034b50) {
    const end = pos+30+bytes.readUInt16LE(pos+26);
    const name = bytes.toString("utf8",pos+30,end);
    assert.match(name,/^Yakusha(?:Patch|Update)\/[^\\/]+$/);
    assert.equal(name.split("/")[0],folder);
    const next = end+bytes.readUInt32LE(pos+18);
    const body = inflateRawSync(bytes.subarray(end,next));
    assert.equal(crc32(body),bytes.readUInt32LE(pos+14));
    assert.equal(body.length,bytes.readUInt32LE(pos+22));
    assert.doesNotMatch(body.toString(),/private-(?:save|host-file|context|pending|title|path)/);
    fs.writeFileSync(path.join(copy,name),body);
    names.push(path.basename(name));
    pos = next;
  }
  assert.equal(bytes.readUInt32LE(pos),0x02014b50);
  assert.equal(bytes.readUInt32LE(bytes.length-6),pos);
  const extra = delta ? ["runtime.delta","更新汉化.exe"] : ["runtime.js","启动中文版.exe","卸载补丁.exe"];
  assert.deepEqual(names.sort(),["manifest.json","创建桌面快捷方式.exe","使用说明.txt",...extra].sort());
  return dir;
}

for (const engine of ["mv","mz"]) {
  test(engine+" patch exports only the runtime and translations even from a locally installed project",async t=>{
    const {host,root,copy,out,pack} = fixture(t,engine);
    const clean = await pack();
    assert.equal(clean.ok,true);
    assert.equal(clean.entries,1);
    assert.equal(clean.bytes,fs.statSync(out).size);
    const expected = fs.readFileSync(out);
    assert.equal((await pack()).error.code,"E_EXISTS");
    assert.ok((await runGuiCommand("install",[host],{flags:{dual:true}})).ok);
    assert.ok((await pack({force:true})).ok);
    assert.deepEqual(fs.readFileSync(out),expected);
    const folder = unpack(out,copy);
    const source = fs.readFileSync(path.join(folder,"runtime.js"),"utf8");
    const context = {window:{},DataManager:{onXhrLoad(){}},process:{env:{YAKUSHA_GAME_LANGUAGE:"zh"}}};
    vm.runInNewContext(source,context);
    assert.equal(context.window.__YAKUSHA.translate("はい"),"是");
    const commands = [null,{list:[{code:401,parameters:["はい"]}]}];
    context.window.__YAKUSHA.translateDocument("CommonEvents.json",commands);
    assert.equal(commands[1].list[0].parameters[0],"好");
    fs.writeFileSync(path.join(root,"js/plugins.js.yakusha-backup"),"var $plugins = [{\"name\":\"drift\"}];");
    assert.equal((await pack({force:true})).ok,false);
    assert.deepEqual(fs.readFileSync(out),expected);
  });

  test(engine+" offline installer checks game and runtime, updates only managed files and restores the exact entry",
    {skip:process.platform !== "win32"},async t=>{
    const {copy,dest,out,pack,update} = fixture(t,engine);
    assert.ok((await pack()).ok);
    const dir = unpack(out,copy);
    const start = (action,expected=0)=>{
      const exe = action==="--uninstall"?"卸载补丁.exe":"启动中文版.exe";
      const run = spawnSync(path.join(dir,exe),[action],{windowsHide:true,timeout:12000});
      assert.equal(run.status,expected,run.error?.message || run.stderr?.toString());
    };
    const entry = path.join(dest,"js/plugins.js");
    const plugin = path.join(dest,"js/plugins/YAKUSHA_Portable.js");
    const original = fs.readFileSync(entry);
    const save = path.join(dest,"save/save1.rpgsave");
    const backups = path.join(dest,"yakusha/save-backups");
    start("--check");
    assert.equal(fs.existsSync(backups),false);
    for (const file of [entry,path.join(copy,"Game.exe"),path.join(dest,"data/System.json"),path.join(dir,"runtime.js")]) {
      const data = fs.readFileSync(file);
      fs.appendFileSync(file,"drift");
      start("--install",1);
      assert.equal(fs.existsSync(plugin),false);
      fs.writeFileSync(file,data);
    }
    start("--install");
    assert.equal(parsePluginsJs(fs.readFileSync(entry,"utf8")).plugins[0].name,"YAKUSHA_Portable");
    const first = fs.readFileSync(plugin);
    assert.equal(fs.readFileSync(path.join(backups,fs.readdirSync(backups)[0],"save1.rpgsave"),"utf8"),"private-save");
    fs.writeFileSync(save,"new-progress");
    update("好的");
    assert.ok((await pack({force:true})).ok);
    unpack(out,copy);
    start("--install");
    assert.notDeepEqual(fs.readFileSync(plugin),first);
    assert.equal(fs.readdirSync(backups).length,1);
    const managed = fs.readFileSync(plugin);
    const applied = fs.readFileSync(entry);
    fs.appendFileSync(entry,"// modified");
    start("--uninstall",1);
    assert.ok(fs.readFileSync(entry,"utf8").endsWith("// modified"));
    fs.writeFileSync(entry,applied);
    fs.appendFileSync(plugin,"third party");
    start("--install",1);
    start("--uninstall",1);
    assert.ok(fs.readFileSync(plugin,"utf8").endsWith("third party"));
    fs.writeFileSync(plugin,managed);
    start("--uninstall");
    start("--uninstall");
    assert.deepEqual(fs.readFileSync(entry),original);
    assert.equal(fs.existsSync(plugin),false);
    assert.equal(fs.readFileSync(save,"utf8"),"new-progress");
  });
}

for (const engine of ["mv","mz"]) {
  test(engine+" delta requires the exact full base ZIP and cannot overwrite it",async t=>{
    const {root,out,pack,update} = fixture(t,engine);
    const opts = {format:"delta",base:out,out:out+".delta.zip"};
    assert.ok((await pack()).ok);
    const full = fs.readFileSync(out);
    assert.equal((await pack({...opts,base:undefined})).ok,false);
    assert.equal((await pack(opts)).ok,false);
    update("对");
    assert.equal((await pack({...opts,out,force:true})).ok,false);
    assert.ok(fs.readFileSync(out).equals(full));
    fs.writeFileSync(out,full.subarray(0,full.length-4));
    assert.equal((await pack(opts)).ok,false);
    fs.writeFileSync(out,full);
    fs.appendFileSync(path.join(root,"data/System.json")," ");
    assert.equal((await pack(opts)).ok,false);
    assert.equal(fs.existsSync(opts.out),false);
  });

  test(engine+" offline delta is reversible, checks versions and keeps saves and desktop links",
    {skip:process.platform !== "win32"},async t=>{
    const {dest,copy,out,pack,update} = fixture(t,engine);
    assert.ok((await pack()).ok);
    const full = unpack(out,copy);
    const opts = {format:"delta",base:out,out:out+".update.zip"};
    update("好的");
    assert.ok((await pack(opts)).ok);
    const folder = unpack(opts.out,copy,true);
    const desktop = path.join(copy,"Desktop");
    fs.mkdirSync(desktop);
    const start = (dir,exe,args,expected=0)=>{
      const proc = spawnSync(path.join(dir,exe+".exe"),args,{windowsHide:true,timeout:12000});
      assert.equal(proc.status,expected,proc.error?.message || proc.stderr?.toString());
    };
    const apply = (expected=0)=>start(folder,"更新汉化",["--update"],expected);
    const link = dir=>start(dir,"创建桌面快捷方式",["--shortcut",desktop]);
    const install = action=>start(full,"启动中文版",[action]);
    apply(1);
    install("--install");
    link(full);
    link(folder);
    const links = fs.readdirSync(desktop);
    assert.equal(links.length,1);
    assert.match(links[0],/中文版\.lnk$/);
    const runtime = path.join(full,"runtime.js"), plugin = path.join(dest,"js/plugins/YAKUSHA_Portable.js");
    const receipt = path.join(dest,"yakusha/portable-runtime.sha256");
    const files = [runtime,plugin,receipt,path.join(full,"manifest.json")];
    const previous = files.map(f=>fs.readFileSync(f));
    const assertOld = ()=>files.forEach((f,i)=>assert.ok(previous[i].equals(fs.readFileSync(f))));
    const delta = path.join(folder,"runtime.delta");
    const original = fs.readFileSync(delta);
    for (const pos of [0,5,40,original.length-1]) {
      const bad = Buffer.from(original);
      bad[pos] ^= 128;
      fs.writeFileSync(delta,bad);
      apply(1);
      assertOld();
    }
    fs.writeFileSync(delta,original);
    const manifest = path.join(full,"manifest.json");
    fs.chmodSync(manifest,0o444);
    try {
      apply(1);
      assertOld();
    } finally { fs.chmodSync(manifest,0o666); }
    apply();
    apply();
    install("--check");
    assert.ok(fs.readFileSync(runtime).equals(fs.readFileSync(plugin)));
    assert.equal(fs.readFileSync(receipt,"utf8"),JSON.parse(fs.readFileSync(path.join(folder,"manifest.json"))).runtime);
    assert.ok(!previous[0].equals(fs.readFileSync(runtime)));
    const latest = fs.readFileSync(runtime);
    update("另一版");
    assert.ok((await pack({...opts,force:true})).ok);
    unpack(opts.out,copy,true);
    apply(1);
    assert.ok(fs.readFileSync(runtime).equals(latest));
    assert.equal(fs.readdirSync(path.join(dest,"yakusha/save-backups")).length,1);
    assert.equal(fs.readFileSync(path.join(dest,"save/save1.rpgsave"),"utf8"),"private-save");
    install("--uninstall");
    assert.equal(fs.existsSync(plugin),false);
  });
}

test("single-script MV patch preserves UTF-8 byte offsets and refuses a changed compressed database",
  {skip:process.platform !== "win32"},async t=>{
  const {host,root,copy,dest,out,pack} = fixture(t,"mv");
  const script = '<script src="js/game.js"></script>';
  const html = "\uFEFF<html><title>测试</title>\r\n"+script+"</html>";
  for (const assets of [root,dest]) {
    for (const name of ["plugins.js","rpg_core.js"]) fs.unlinkSync(path.join(assets,"js",name));
    fs.writeFileSync(path.join(assets,"index.html"),html);
    fs.writeFileSync(path.join(assets,"js/game.js"),
      "Utils.RPGMAKER_NAME='MV'; Utils.RPGMAKER_VERSION='1.6.1'; DataManager.loadDataFile=function(){}; DataManager.onLoad=function(){};");
    fs.writeFileSync(path.join(assets,"data/Extra.fishwife"),"private-database");
  }
  assert.ok((await runGuiCommand("install",[host],{flags:{dual:true}})).ok);
  assert.ok((await pack()).ok);
  const dir = unpack(out,copy);
  const entry = path.join(dest,"index.html");
  const data = path.join(dest,"data/Extra.fishwife");
  const start = action=>spawnSync(path.join(dir,"启动中文版.exe"),[action],{windowsHide:true,timeout:12000}).status;
  fs.appendFileSync(data,"drift");
  assert.equal(start("--install"),1);
  assert.equal(fs.readFileSync(entry,"utf8"),html);
  fs.writeFileSync(data,"private-database");
  assert.equal(start("--install"),0);
  assert.equal(fs.readFileSync(entry,"utf8"),html.replace(script,script+'<script src="js/plugins/YAKUSHA_Portable.js"></script>'));
  assert.equal((await runGuiCommand("install",[copy])).ok,false);
  assert.equal(start("--uninstall"),0);
  assert.equal(fs.readFileSync(entry,"utf8"),html);
});

test("patch export refuses unsafe targets, invalid translations and an empty dictionary",async t=>{
  const {out,update,pack} = fixture(t,"mv");
  assert.equal((await pack({out:out+".exe"})).error.code,"E_USAGE");
  assert.equal((await pack({exe:"../Game.exe"})).error.code,"E_EXE");
  update("\\C[1]是");
  assert.equal((await pack()).ok,false);
  update("");
  assert.equal((await pack()).ok,false);
  assert.equal(fs.existsSync(out),false);
});
