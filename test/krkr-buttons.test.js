import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { analyseStrip, resolveLabel, restoreStrip, glyphSample, resolveMenuFont, renderStrip, MENU_FONTS, CJK_MENU_FONTS } from "../src/engines/krkr/buttons.js";
import { remoteLabel, processMenuButton } from "../src/engines/krkr/menu-ocr.js";
import { decodePngRgba, encodePngRgba } from "../src/engines/krkr/visual.js";
import { buildXp3 } from "../src/engines/krkr/xp3writer.js";
import { loadImageOverrides, saveImageOverride } from "../src/engines/krkr/assets.js";
import { installPatch } from "../src/engines/krkr/patch.js";
import { runCommand } from "../src/cli/runner.js";
import { validateConfigValue } from "../src/cli/config.js";
import { menuStripFixture as strip } from "./krkr-fixture.js";

const name = "graphic/title_bt_newgame.png";
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"yakusha-strip-"));
  const archive=path.join(root,"data.xp3");
  const old=process.env.YAKUSHA_CONFIG_DIR;
  process.env.YAKUSHA_CONFIG_DIR=path.join(root,"config");
  t.after(()=>{
    if (old===undefined) delete process.env.YAKUSHA_CONFIG_DIR;
    else process.env.YAKUSHA_CONFIG_DIR=old;
    fs.rmSync(root,{recursive:true,force:true});
  });
  fs.writeFileSync(archive,buildXp3([{name,data:encodePngRgba(strip())},
    {name:"scenario/main.ks",data:Buffer.from("こんにちは\n")}]));
  return {root,dataDir:root,archives:[archive]};
}
test("menu matching needs both a compatible role and a distinct OCR reading",()=>{
  assert.equal(resolveLabel(name,"げーむすたーと").translation,"开始游戏");
  assert.equal(resolveLabel("btn_new_game.png","ニューゲーム",{"ニューゲーム":"新的游戏"}).translation,"新的游戏");
  assert.equal(resolveLabel("menu_config.png","コンフイグ").edits,0);
  assert.equal(resolveLabel("btn_exit.png","もどる"),null);
  assert.equal(resolveLabel(name,"???"),null);
  assert.equal(resolveLabel("unrelated.png","ニューゲーム"),null);
  assert.equal(resolveLabel(name,"ニューゲーム",{"ニューゲーム":"\n"}),null);
  const record={source:name,segments:Array.from({length:3},()=>({text:"ニューゲーム"}))};
  assert.equal(remoteLabel(record).translation,"开始游戏");
  record.segments[2].text="終了";
  assert.equal(remoteLabel(record),null);
});
test("PNG strips keep alpha and state palettes while removing old lettering",()=>{
  const raw=strip();
  const layout=analyseStrip(encodePngRgba(raw));
  assert.equal(layout.w,160);
  assert.match(glyphSample(layout).toString("ascii",0,16),/^P5/);
  const result=decodePngRgba(restoreStrip(layout));
  for (let i=0;i<3;i++) {
    const at=(x,y)=>4*(y*480+i*160+x);
    assert.equal(result.rgba[at(43,6)+3],0);
    assert.deepEqual([...result.rgba.slice(at(43,20),at(43,20)+4)],[80,110+i*20,110,255]);
  }
  assert.deepEqual(layout.image,raw);
  raw.rgba[3]=255;
  assert.equal(analyseStrip(encodePngRgba(raw)),null);
  layout.image.rgba[4*480*17]=3;
  assert.throws(()=>restoreStrip(layout),/complex/);
});
test("menu font selection uses installed families, keeps Latin-only fonts out of Han labels, and degrades without writing files",t=>{
  if(process.platform!=="win32") return;
  assert.equal(resolveMenuFont("开始游戏",["No Such Menu Font","Segoe UI"]),null);
  assert.equal(resolveMenuFont("开始游戏",["Segoe UI"]),null);
  assert.equal(resolveMenuFont("开始游戏",[]),null);
  assert.ok(resolveMenuFont("Start",["Segoe UI"]));
  const chosen=resolveMenuFont("开始游戏",MENU_FONTS);
  if(chosen) assert.ok(CJK_MENU_FONTS.includes(chosen));
  const game=fixture(t), png=encodePngRgba(strip()), layout=analyseStrip(png);
  assert.throws(()=>renderStrip(png,layout,"开始游戏",{fonts:["Segoe UI"]}),error=>error.code==="E_MENU_FONT");
  assert.throws(()=>renderStrip(png,layout,"开始游戏",{fonts:["No Such Menu Font"]}),error=>error.code==="E_MENU_FONT");
  assert.throws(()=>renderStrip(png,layout,"开始游戏",{fonts:[]}),error=>error.code==="E_MENU_FONT");
  const remote={source:name,confidence:97,review:"required",translated:false,segments:[{text:"ニューゲーム"}]};
  const record=processMenuButton(game,name,{fonts:["Segoe UI"]},{},remote);
  assert.equal(record.review,"required");
  assert.equal(record.button.renderFailed,true);
  assert.equal(record.button.fontUnavailable,true);
  assert.equal(record.translated,true);
  assert.equal(record.segments[0].translation,"开始游戏");
  assert.equal(loadImageOverrides(game).entries.length,0);
  assert.equal(fs.existsSync(path.join(game.root,"yakusha","ocr-replacements")),false);
  assert.equal(fs.existsSync(path.join(game.root,"YakushaPatch")),false);
});
test("automatic image mappings are pinned to both images and give way to manual edits",t=>{
  const game=fixture(t);
  const file=path.join(game.root,"image.png"), png=encodePngRgba(strip());
  fs.writeFileSync(file,png);
  saveImageOverride(game,name,file,{automatic:true});
  fs.appendFileSync(file,"changed");
  assert.throws(()=>installPatch(game,{entries:{}}),{code:"E_IMAGE_CONFIG"});
  fs.writeFileSync(file,png);
  fs.writeFileSync(game.archives[0],buildXp3([{name,data:Buffer.concat([png,Buffer.from("changed")])}]));
  assert.throws(()=>installPatch(game,{entries:{}}),{code:"E_IMAGE_CONFIG"});
  assert.ok(!fs.existsSync(path.join(game.root,"patch.xp3")));
  saveImageOverride(game,name,file);
  assert.throws(()=>saveImageOverride(game,name,file,{automatic:true}),{code:"E_IMAGE_MANUAL"});
  assert.equal(loadImageOverrides(game).entries[0].automatic,undefined);
});
test("OCR scope validation rejects unknown modes",()=>{
  for(const scope of ["all","menu","review"]) assert.equal(validateConfigValue("ocrScope",scope).value,scope);
  assert.equal(validateConfigValue("ocrScope","unsafe").ok,false);
});
test("remote OCR menu automation, opt-out, and rerun preserve approved records",async t=>{
  const game=fixture(t), sink={out(){},warn(){}};
  let requests=0;
  const server=http.createServer((req,res)=>{
    requests++;
    req.resume();
    res.setHeader("Content-Type","application/json");
    res.end(JSON.stringify({text:"ニューゲーム",confidence:97}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>server.close());
  const run=async (scope)=> (await runCommand("translate",[game.root],{sink,flags:{
    provider:"mock","translation-mode":"ocr","ocr-provider":"remote","ocr-url":"http://127.0.0.1:"+server.address().port,
    "ocr-scope":scope,"source-lang":"ja",
  }})).payload.ocr;
  await runCommand("extract",[game.root],{sink});
  const review=await run("review");
  assert.equal(review.generated,0);
  assert.equal(review.needsReview,1);
  assert.equal(review.records[0].translated,true);
  assert.equal(loadImageOverrides(game).entries.length,0);
  const menu=await run("menu");
  assert.equal(requests,2);
  assert.equal(menu.menuTranslated,1);
  assert.equal(menu.records[0].segments[0].translation,"开始游戏");
  if(process.platform==="win32"){
    if(resolveMenuFont("开始游戏")){
      assert.equal(menu.generated,1);
      assert.equal(menu.generatedStates,3);
      assert.equal(menu.records[0].review,"automatic");
      assert.equal(loadImageOverrides(game).entries[0].automatic,true);
      assert.equal(installPatch(game,{entries:{}}).imageEntries,2);
    } else {
      assert.equal(menu.generated,0);
      assert.equal(menu.needsReview,1);
      assert.equal(menu.records[0].review,"required");
      assert.equal(menu.records[0].translated,true);
      assert.equal(menu.records[0].button.renderFailed,true);
      assert.equal(menu.records[0].button.fontUnavailable,true);
      assert.equal(loadImageOverrides(game).entries.length,0);
      assert.equal(fs.existsSync(path.join(game.root,"yakusha","ocr-replacements")),false);
      assert.equal(fs.existsSync(path.join(game.root,"YakushaPatch")),false);
    }
  } else assert.equal(menu.needsReview,1);
  const rows=[{...menu.records[0],review:"approved"},{source:"old.png",segments:[{text:"過去"}]}];
  fs.writeFileSync(menu.file,JSON.stringify(rows));
  const next=await run("all");
  assert.equal(next.preserved,1);
  assert.equal(next.translated,0);
  assert.equal(requests,2);
  assert.deepEqual(JSON.parse(fs.readFileSync(menu.file)),rows);
});
