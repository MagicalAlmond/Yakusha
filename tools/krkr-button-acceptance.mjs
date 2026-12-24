/**
 * Offline visual regression against captured game windows. Inputs are local
 * fixtures, not repository assets. The output contains no paths or captions.
 * Usage: node tools/krkr-button-acceptance.mjs <case.json>
 */
import fs from "node:fs";
import path from "node:path";
import { decodePngRgba } from "../src/engines/krkr/visual.js";
import { readKrkrImage } from "../src/engines/krkr/ocr.js";
import { loadImageOverrides } from "../src/engines/krkr/assets.js";
import { openKrkrProject } from "../src/engines/krkr/project.js";

const file = path.resolve(process.argv[2]);
const {root,buttons} = JSON.parse(fs.readFileSync(file,"utf8"));
const local = value => path.resolve(path.dirname(file), value);
const project = openKrkrProject(local(root));
const mappings = loadImageOverrides(project);
if (mappings.problems.length || !buttons?.length) throw Error("invalid replacement inventory or empty case list");
const png = file => decodePngRgba(fs.readFileSync(file));
const states = ["normal","hover","pressed","away","rollback"];

// Compare opaque interior pixels only. Translucent pixels depend on the
// running game's background. Allow small window border and DPI offsets.
function score(screen, strip, frame, x, y) {
  const w = strip.width / 3;
  if (!Number.isInteger(w) || !Number.isInteger(x) || !Number.isInteger(y)) throw Error("invalid strip geometry");
  const points = [];
  for (let j=0; j<strip.height; j+=2) for (let i=0; i<w; i+=2) {
    const p = 4*(j*strip.width + frame*w + i);
    if (strip.rgba[p+3] === 255) points.push([4*(j*screen.width+i),p]);
  }
  if (points.length < 32) throw Error("insufficient opaque samples");
  let best = 0;
  for (let dy=-6; dy<=6; dy++) for (let dx=-6; dx<=6; dx++) {
    if (x+dx<0 || y+dy<0 || x+dx+w>screen.width || y+dy+strip.height>screen.height) continue;
    const offset = 4*((y+dy)*screen.width+x+dx);
    let hits = 0;
    for (const [pos,p] of points) {
      const q = offset+pos;
      if (Math.abs(strip.rgba[p]-screen.rgba[q])<5 && Math.abs(strip.rgba[p+1]-screen.rgba[q+1])<5 &&
          Math.abs(strip.rgba[p+2]-screen.rgba[q+2])<5) hits++;
    }
    best = Math.max(best,hits/points.length);
  }
  return best;
}

const results = buttons.map(({source,x,y,shots})=>{
  const mapping = mappings.entries.find(entry=>entry.source===source);
  if (!mapping) throw Error("missing button mapping");
  const strip = png(mapping.replacement);
  const original = decodePngRgba(readKrkrImage(project,source).data);
  if (original.width!==strip.width || original.height!==strip.height) throw Error("strip size changed");
  const scores = states.map(state=>{
    const screen = png(local(shots[state]));
    return [0,1,2].map(frame=>score(screen,strip,frame,x,y)).concat(score(screen,original,0,x,y));
  });
  // Discover frame order from actual clicks. Hover and pressed order varies.
  const winners = scores.map(row=>row.indexOf(Math.max(...row)));
  const matches = scores.map(row=>Math.max(...row));
  const ok = matches.every(m=>m>=0.98) && winners[0]===0 && winners[3]===0 && winners[4]===3 &&
    [winners[1],winners[2]].sort().join() === "1,2" &&
    scores.every((row,i)=>row.every((s,j)=>j===winners[i] || s<matches[i]-0.02));
  return {ok,frames:winners.slice(0,3),matches};
});
const ok = results.every(r=>r.ok);
console.log(JSON.stringify({ok, states, results},null,2));
if (!ok) process.exitCode = 1;
