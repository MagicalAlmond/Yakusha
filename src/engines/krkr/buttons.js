// KAG horizontal three-state menu strips. Require matching glyph silhouettes,
// independent foreground colours and a simple background before modifying pixels.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { decodePngRgba, encodePngRgba, comparePngImages } from "./visual.js";

const labels = [
  [/^(newgame|new|start)$/, "开始游戏", ["ゲームスタート","ニューゲーム","はじめから","スタート"]],
  [/^(loadgame|load|continue)$/, "读取存档", ["ロード","ゲームロード","つづきから","コンティニュー"]],
  [/^(config|settings?|options?)$/, "游戏设置", ["コンフィグ","設定","環境設定","オプション"]],
  [/^(extra|extras|bonus)$/, "附加内容", ["おまけモード","おまけ","エクストラ"]],
  [/^(exit|quit|end)$/, "退出游戏", ["ゲーム終了","ゲームしゅうりょう","終了","おわる"]],
  [/^(savegame|save)$/, "保存游戏", ["セーブ","ゲームセーブ"]],
  [/^(return|back)$/, "返回", ["もどる","戻る"]],
  [/^(gallery|cg)$/, "鉴赏模式", ["ギャラリー","CG鑑賞","CGモード"]],
];
export function menuRole(source) {
  const match = /(?:^|[_-])(?:btn?|button|menu|title)[_-]([a-z]+(?:[_-]game)?)\.png$/i.exec(path.posix.basename(source));
  return match && labels.find(([test])=>test.test(match[1].toLowerCase().replace(/[_-]/g,"")));
}

function normal(text) {
  return text.normalize("NFKC").replace(/[\s・-]/g,"")
    .replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
    .replace(/[ぁぃぅぇぉゃゅょ]/g,c=>String.fromCharCode(c.charCodeAt(0)+1));
}

function distance(a,b) {
  let costs=Array.from({length:b.length+1},(_,i)=>i);
  for (const c of a) {
    const next=[costs[0]+1];
    for (let i=0;i<b.length;i++) next.push(Math.min(next[i]+1,costs[i+1]+1,costs[i]+Number(c!==b[i])));
    costs=next;
  }
  return costs[b.length];
}

// Filename alone is insufficient. A close reading must also distinguish this
// role from the other menu commands, including similar save/load buttons.
export function resolveLabel(source, text, glossary={}) {
  const role=menuRole(source);
  const value=normal(text);
  if (!role || !value || value.length>24) return null;
  const scores=labels.flatMap(entry=>entry[2].map(key=>{
    const word=normal(key);
    const errors=distance(word,value);
    return {entry,key,errors,score:errors/word.length};
  })).sort((a,b)=>a.score-b.score);
  const best=scores[0];
  if (best.entry!==role || best.score>0.4 || best.errors>2 ||
      scores.some(s=>s.entry!==role && s.score<=best.score+0.1)) return null;
  const translation=glossary?.[text] || glossary?.[best.key] || role[1];
  if (!/^[\p{Script=Han}A-Za-z0-9 ]{1,12}$/u.test(translation)) return null;
  return {source:best.key,translation,edits:best.errors};
}

const rgb = (rgba,p)=>rgba[p]*65536+rgba[p+1]*256+rgba[p+2];
const channels = color=>[color>>16,(color>>8)&255,color&255];
export function analyseStrip(data) {
  const image=decodePngRgba(data);
  const {width,height:h,rgba}=image, w=width/3;
  if (!Number.isInteger(w) || h<24 || h>240 || w<2*h || w>1600) return null;
  const colors=new Map(), count=w*h;
  const offset=i=>4*(Math.floor(i/w)*width+i%w);
  let clear=0;
  for (let i=0;i<count;i++) {
    const p=offset(i), alpha=rgba[p+3];
    if (alpha!==rgba[p+4*w+3] || alpha!==rgba[p+8*w+3]) return null;
    if (!alpha) clear++;
    if (alpha!==255) continue;
    const key=[0,1,2].map(s=>rgb(rgba,p+s*4*w)).join(",");
    const stat=colors.get(key) || {size:0,outside:0};
    stat.size++;
    if (i<count*0.25 || i>=count*0.75) stat.outside++;
    colors.set(key,stat);
  }
  if (clear<count*0.15) return null;
  const top=[...colors].sort((a,b)=>b[1].size-a[1].size).slice(0,2);
  if (top.length!==2 || top.some(([,s])=>s.size<count*0.035)) return null;
  top.sort((a,b)=>b[1].outside-a[1].outside);
  if (top[0][1].outside<count*0.012 || top[1][1].outside>top[0][1].outside*0.25) return null;
  const [fg,bg]=top.map(([key])=>key.split(",").map(Number));
  if (new Set(fg).size<2 || fg.some((v,i)=>v===bg[i])) return null;
  const inks=fg.map(channels);
  const peak=Math.max(...inks[0]),channel=inks[0].indexOf(peak);
  if (peak<120) return null;
  const glyph=new Uint8Array(count);
  let left=w,right=0,high=h,low=0;
  for (let i=0;i<count;i++) {
    const p=offset(i);
    if (rgba[p+3]!==255) continue;
    const coverage=rgba[p+channel]/peak;
    if (coverage<0.48 || !inks.every((ink,s)=>ink.every((v,c)=>Math.abs(v*coverage-rgba[p+s*w*4+c])<4))) continue;
    const x=i%w,y=Math.floor(i/w);
    left=Math.min(x,left);right=Math.max(x,right);high=Math.min(y,high);low=Math.max(y,low);
    glyph[i]=coverage===1?2:1;
  }
  if (left<4 || right>=w-4 || Math.abs(w-1-right-left)>w*0.12 || low-high<h*0.4) return null;
  return {image,glyph,w,h,fg,bg,box:{left,top:high,width:right-left+1,height:low-high+1}};
}

// Padded monochrome OCR input, derived from the colour shared by all three
// states. Neither the background stripe nor the outline goes to Tesseract.
export function glyphSample({glyph,w,h},threshold=1) {
  const width=w+36,height=h+36;
  const pixels=Buffer.alloc(width*height,255);
  for(let i=0;i<glyph.length;i++) if(glyph[i]>=threshold) {
    pixels[(18+Math.floor(i/w))*width+18+i%w]=0;
  }
  return Buffer.concat([Buffer.from("P5\n"+width+" "+height+"\n255\n"),pixels]);
}

// Restore only the lettering and its outline. Interpolate in premultiplied
// alpha so the transparent edge of a ribbon does not grow black seams.
export function restoreStrip({image,w,h,glyph,bg}) {
  const mask=new Uint8Array(w*h);
  const radius=Math.max(3,Math.ceil(h*0.055));
  for(let i=0;i<glyph.length;i++) if(glyph[i]) {
    const x=i%w,y=Math.floor(i/w);
    for(let j=Math.max(0,y-radius);j<=Math.min(h-1,y+radius);j++) {
      mask.fill(1,j*w+Math.max(0,x-radius),j*w+Math.min(w,x+radius+1));
    }
  }
  const rgba=image.rgba.slice();
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if (!mask[y*w+x]) continue;
    const left=x-1;
    while(x<w && mask[y*w+x]) x++;
    if(left<0 || x>=w) throw Error("uncertain button boundary");
    for(let state=0;state<3;state++){
      const base=(y*image.width+state*w)*4;
      const a=base+left*4,b=base+x*4;
      for(let j=left+1;j<x;j++){
        const t=(j-left)/(x-left);
        const u=rgba[a+3]*(1-t),v=rgba[b+3]*t,p=base+j*4;
        rgba[p+3]=Math.round(u+v);
        for(let c=0;c<3;c++) rgba[p+c]=u+v ? Math.round((rgba[a+c]*u+rgba[b+c]*v)/(u+v)) : 0;
      }
    }
  }
  // A leftover outline, picture or texture makes the inferred background
  // unsafe. Only a plain ribbon with antialiased edges is supported.
  const palette=bg.map(channels);
  let solid=0;
  for (let i=0;i<rgba.length;i+=4) {
    if (rgba[i+3]<180) continue;
    const state=Math.floor((i/4)%image.width/w);
    if (palette[state].some((v,c)=>Math.abs(v-rgba[i+c])>10)) throw Error("complex button background");
    solid++;
  }
  if (solid<w*h*0.1) throw Error("insufficient background");
  return encodePngRgba({...image,rgba});
}

// Fonts are tried in order and must both be installed and actually map every
// character of the label. Segoe UI is a Latin fallback; it is rejected for Han
// text by the glyph check instead of being assumed to cover Chinese.
export const MENU_FONTS = Object.freeze([
  "Microsoft YaHei",
  "Microsoft YaHei UI",
  "SimHei",
  "SimSun",
  "NSimSun",
  "DengXian",
  "FangSong",
  "KaiTi",
  "Microsoft JhengHei",
  "MingLiU",
  "PMingLiU",
  "MS Gothic",
  "MS UI Gothic",
  "MS PGothic",
  "Yu Gothic",
  "Yu Gothic UI",
  "Meiryo",
  "Meiryo UI",
  "Malgun Gothic",
  "Segoe UI",
]);

// Fixed script, no interpolation of project content. Send both the PNG and
// the label as JSON over stdin and keep translation credentials out of GDI+.
const fontProbe = `using System;
using System.Runtime.InteropServices;
public static class GlyphProbe {
    [DllImport("gdi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern IntPtr CreateCompatibleDC(IntPtr hdc);
    [DllImport("gdi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern IntPtr CreateFontW(int h, int w, int esc, int ori, int weight, uint italic, uint underline, uint strikeOut, uint charset, uint outPrecision, uint clipPrecision, uint quality, uint pitchAndFamily, string face);
    [DllImport("gdi32.dll", ExactSpelling=true, SetLastError=true)]
    static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);
    [DllImport("gdi32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern uint GetGlyphIndicesW(IntPtr hdc, [MarshalAs(UnmanagedType.LPWStr)] string s, int c, [Out] ushort[] glyphs, uint flags);
    [DllImport("gdi32.dll", ExactSpelling=true)]
    static extern bool DeleteObject(IntPtr h);
    [DllImport("gdi32.dll", ExactSpelling=true)]
    static extern bool DeleteDC(IntPtr hdc);
    public static bool Covers(string family, string text) {
        IntPtr dc=CreateCompatibleDC(IntPtr.Zero);
        if(dc==IntPtr.Zero)return false;
        IntPtr font=IntPtr.Zero,old=IntPtr.Zero;
        try {
            font=CreateFontW(-32,0,0,0,400,0,0,0,1,0,0,0,0,family);
            if(font==IntPtr.Zero)return false;
            old=SelectObject(dc,font);
            if(old==IntPtr.Zero || old==new IntPtr(-1))return false;
            ushort[] glyphs=new ushort[text.Length];
            uint count=GetGlyphIndicesW(dc,text,text.Length,glyphs,1);
            if(count==0xFFFFFFFF || count==0)return false;
            for(int i=0;i<glyphs.Length;i++)if(glyphs[i]==0xFFFF)return false;
            return true;
        } catch { return false; }
        finally {
            if(old!=IntPtr.Zero && old!=new IntPtr(-1))SelectObject(dc,old);
            if(font!=IntPtr.Zero)DeleteObject(font);
            DeleteDC(dc);
        }
    }
}`;

const script = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
${fontProbe}
'@
$inputData=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
$text=[string]$inputData.text
$family=$null
$selected=''
foreach ($name in @($inputData.fonts)) {
  $name=[string]$name
  if (-not $name) {continue}
  try { $candidate=[Drawing.FontFamily]::new($name) } catch { continue }
  $face=$candidate.GetName(1033)
  if ([string]::IsNullOrEmpty($face)) { $face=$candidate.Name }
  if ([GlyphProbe]::Covers($face,$text)) { $family=$candidate; $selected=$name; break }
}
$mode=[string]$inputData.mode
if ($null -eq $family) {
  if ($mode -eq 'probe') { exit 0 }
  [Console]::Error.WriteLine('no installed font covers the menu label')
  exit 3
}
if ($mode -eq 'probe') { [Console]::Out.Write($selected); exit 0 }
$stream=[IO.MemoryStream]::new([Convert]::FromBase64String($inputData.png))
$bitmap=[Drawing.Bitmap]::new($stream)
$graphics=[Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode='AntiAlias'
$outline=[Drawing.Pen]::new([Drawing.Color]::FromArgb(255,22,19,27),[single]$inputData.stroke)
$outline.LineJoin='Round'
$shape=[Drawing.Drawing2D.GraphicsPath]::new()
$shape.AddString($inputData.text,$family,1,100,[Drawing.PointF]::Empty,[Drawing.StringFormat]::GenericTypographic)
$bounds=$shape.GetBounds()
$scale=[Math]::Min([double]($inputData.width/$bounds.Width),[double]($inputData.height/$bounds.Height))
if ($scale*$bounds.Height -lt 14) {throw 'caption too small'}
for ($i=0;$i -lt 3;$i++) {
  $brush=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,[int]$inputData.fg[$i] -shr 16,([int]$inputData.fg[$i] -shr 8) -band 255,[int]$inputData.fg[$i] -band 255))
  $matrix=[Drawing.Drawing2D.Matrix]::new()
  $matrix.Translate(($i+0.5)*$bitmap.Width/3,$bitmap.Height/2)
  $matrix.Scale($scale,$scale)
  $matrix.Translate(-($bounds.Left+$bounds.Width/2),-($bounds.Top+$bounds.Height/2))
  $path=$shape.Clone()
  $path.Transform($matrix)
  $graphics.DrawPath($outline,$path)
  $graphics.FillPath($brush,$path)
  $path.Dispose()
  $matrix.Dispose()
  $brush.Dispose()
}
$graphics.Dispose()
$out=[IO.MemoryStream]::new()
$bitmap.Save($out,[Drawing.Imaging.ImageFormat]::Png)
[Console]::Write([Convert]::ToBase64String($out.ToArray()))
`;

function runMenuScript(request) {
  const {SystemRoot,TEMP,TMP}=process.env;
  const exe=path.join(SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe");
  return execFileSync(exe,["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(script,"utf16le").toString("base64")],{
    windowsHide:true,env:{SystemRoot,TEMP,TMP},timeout:15000,maxBuffer:8*1024*1024,
    input:Buffer.from(JSON.stringify(request)).toString("base64"),stdio:["pipe","pipe","pipe"],encoding:"utf8",
  });
}

// Return the first installed candidate that covers every character of text.
// Returns null on non-Windows or when no candidate can render the label.
export function resolveMenuFont(text, candidates = MENU_FONTS) {
  if (process.platform!=="win32") return null;
  const name=runMenuScript({mode:"probe",text:String(text),fonts:Array.from(candidates,String)}).trim();
  return name || null;
}

export function renderStrip(source,strip,text,options={}) {
  if (process.platform!=="win32" || !/^[\p{Script=Han}A-Za-z0-9 ]{1,12}$/u.test(text) || !text.trim()) {
    throw Error("unsupported menu label or platform");
  }
  const {w,h,fg,box}=strip;
  const fonts=Array.isArray(options.fonts) ? options.fonts : MENU_FONTS;
  const request={mode:"render",fonts:Array.from(fonts,String),png:restoreStrip(strip).toString("base64"),text,fg,
    width:Math.floor(w*0.88),height:Math.min(box.height,Math.floor(h*0.74)),stroke:Math.max(2,h/14)};
  let out;
  try {
    out=runMenuScript(request);
  } catch (error) {
    if (error && error.status===3) {
      throw Object.assign(Error("no installed font covers the menu label"),{code:"E_MENU_FONT"});
    }
    throw error;
  }
  const png=Buffer.from(out,"base64");
  comparePngImages(source,png);
  const rendered=decodePngRgba(png);
  for(let state=0;state<3;state++){
    let ink=0;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const p=4*(y*rendered.width+w*state+x);
      if(rendered.rgba[p+3]===255 && rgb(rendered.rgba,p)===fg[state]) ink++;
    }
    if (ink<w*h*0.005) throw Error("missing state lettering");
  }
  return png;
}
