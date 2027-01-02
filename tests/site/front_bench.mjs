// node tests/site/front_bench.mjs [players] [seconds]
import { encode } from "../../fpv-front-line/wire.mjs";
import { host } from "../../fpv-front-line/host.mjs";
import { world, addPlayer } from "../../fpv-front-line/world.mjs";
const seats = Number(process.argv[2] || 4),
  seconds = Number(process.argv[3] || 60);
if (
  !Number.isInteger(seats) ||
  seats < 1 ||
  seats > 8 ||
  !Number.isFinite(seconds) ||
  seconds < 1 ||
  seconds > 240
)
  throw Error("Use 1–8 pilots and 1–240 simulation seconds");
const sim = host(world("campaign", 71)),
  ids = Array.from({ length: seats }, (_, i) => "p" + i);
ids.forEach((id) => addPlayer(sim.w, id));
const samples = [],
  frames = [];
let bytes = 0;
for (let i = 1; i <= 60 * seconds; i++) {
  const start = performance.now();
  if (i % 3 === 0)
    ids.forEach((id, k) =>
      sim.accept(id, { seq: i, turn: Math.sin(i * 0.00015 + k) * 0.32, move: 0.65, fast: k === 0 }),
    );
  sim.advance();
  const split = performance.now();
  samples.push(split - start);
  if (i % 3 === 0) {
    for (const id of ids) bytes += Buffer.byteLength(JSON.stringify(encode(sim.view(id), id)));
    frames.push(performance.now() - start);
  }
}
function stats(list) {
  list.sort((a, b) => a - b);
  return {
    p50_ms: +list[Math.floor(list.length * 0.5)].toFixed(3),
    p95_ms: +list[Math.floor(list.length * 0.95)].toFixed(3),
    p99_ms: +list[Math.floor(list.length * 0.99)].toFixed(3),
  };
}
console.log(
  JSON.stringify({
    seats,
    seconds,
    simulation: stats(samples),
    includingSnapshots: stats(frames),
    bytesPerClientSecond: Math.round(bytes / seats / seconds),
  }),
);
