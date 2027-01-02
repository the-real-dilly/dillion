import { host } from "./host.mjs?v=1";
import { world, addPlayer } from "./world.mjs?v=1";
let server,
  paused = true,
  last = 0,
  sent = -1,
  saved = 0;
function save() {
  if (server?.w.mode === "campaign") postMessage({ save: server.w });
}
onmessage = ({ data }) => {
  if (data.start) {
    const w = data.save || world(data.start, data.seed);
    if (!data.save) addPlayer(w, "solo", data.kit, data.xp);
    server = host(w);
    paused = false;
    last = performance.now();
    sent = -1;
    saved = w.frame;
    postMessage({ state: server.view("solo"), id: "solo" });
  } else if (data.cmd) server.accept("solo", data.cmd);
  else if (data.pause !== undefined) {
    paused = data.pause;
    last = performance.now();
    server.release("solo");
    if (paused) save();
  }
};
setInterval(() => {
  if (!server || paused) return;
  const now = performance.now();
  server.tick((now - last) / 1000);
  last = now;
  const frame = server.w.frame;
  if (frame - sent >= 2 || server.w.result) {
    sent = frame;
    postMessage({ state: server.view("solo"), id: "solo" });
  }
  if (frame - saved >= 120 || server.w.result) {
    save();
    saved = frame;
  }
  if (server.w.result) paused = true;
}, 1000 / 60);
