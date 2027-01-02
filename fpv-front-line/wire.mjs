import { world } from "./world.mjs?v=1";
// Only replicated visual fields go over the wire. The local pilot stays full precision
// for reconciliation. Cover geometry is derived once from the campaign seed.
const fields = [
  "id",
  "kind",
  "side",
  "x",
  "y",
  "z",
  "yaw",
  "hp",
  "roll",
  "pitch",
  "speed",
  "stride",
  "role",
  "squad",
  "leader",
  "state",
  "reload",
  "kit",
  "kick",
  "car",
  "driver",
  "fuel",
  "axle",
  "drive",
  "vy",
];
function pack(a) {
  if (!a) return null;
  const out = fields.map((key) => {
    const v = a[key];
    return typeof v === "number" ? Math.round(v * 1000) / 1000 : v;
  });
  while (out.at(-1) == null) out.pop();
  return out;
}
function restore(row) {
  if (!row) return null;
  const a = {};
  for (let i = 0; i < row.length; i++) a[fields[i]] = row[i];
  return a;
}
export function encode(w, id) {
  const allies = [];
  for (const p of Object.values(w.players)) if (p.id !== id) allies.push([pack(p), pack(p.drone)]);
  const { players, cover, units, shots, ...rest } = w;
  return {
    ...rest,
    pilot: players[id],
    allies,
    coverHP: cover.map((c) => c.hp),
    units: units.map(pack),
    shots: shots.map((s) => [s.x, s.y, s.z, s.side]),
  };
}
export function decoder() {
  let layout;
  return function decode({ pilot, allies, units, coverHP, shots, ...rest }) {
    if (!layout || layout.seed !== rest.seed) layout = world("campaign", rest.seed);
    const players = { [pilot.id]: pilot };
    for (const [row, d] of allies) {
      const p = restore(row);
      p.drone = restore(d);
      players[p.id] = p;
    }
    return {
      ...rest,
      players,
      cover: layout.cover.map((o, i) => ({ ...o, hp: coverHP[i] })),
      units: units.map(restore),
      shots: shots.map(([x, y, z, side]) => ({ x, y, z, side })),
    };
  };
}
