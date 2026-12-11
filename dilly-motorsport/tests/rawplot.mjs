// plot raw turtle path of a def with autos = given lengths, in compass view (screen up = +Z, screen right = -X)
const WT = "/home/user/dillion/.claude/worktrees/dms-core/dilly-motorsport/";
const { TRACK_DEFS } = await import(WT + "tracks.js");
import fs from "fs";
const id = process.argv[2]; const def = TRACK_DEFS.find((d) => d.id === id);
const D = Math.PI / 180; let x = 0, z = 0, yaw = 0; const pts = [[0, 0]]; const marks = [];
for (const g of def.segs) {
  if (g.arc != null) { const a = g.arc * D, L = Math.abs(a) * g.r, n = Math.ceil(L / 2); for (let k = 0; k < n; k++) { const ym = yaw + a / n / 2; x += Math.sin(ym) * L / n; z += Math.cos(ym) * L / n; yaw += a / n; pts.push([x, z]); } }
  else { const L = g.len === "auto" ? 100 : g.len; const n = Math.ceil(L / 2); for (let k = 0; k < n; k++) { x += Math.sin(yaw) * L / n; z += Math.cos(yaw) * L / n; pts.push([x, z]); } }
  marks.push([x, z, g.len === "auto" ? "A" : ""]);
}
fs.writeFileSync("raw.json", JSON.stringify({ pts, marks }));
console.log("end", x.toFixed(1), z.toFixed(1), (yaw / D).toFixed(1));
