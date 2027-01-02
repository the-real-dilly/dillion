import { clock, input, version } from "./world.mjs?v=1";
import { step, snapshot } from "./campaign.mjs?v=1";
export function host(state) {
  const w = state;
  if (w.version !== version) throw Error("Save format not supported");
  const held = new Map();
  function accept(id, data) {
    const p = w.players[id];
    if (!p || !Number.isSafeInteger(data.seq) || data.seq < 1) throw Error("Invalid sequence");
    const last = held.get(id);
    if (data.seq <= (last?.seq ?? p.seq)) return;
    const c = input(data);
    held.set(id, {
      ...c,
      seq: data.seq,
      until: w.frame + 19,
      action: c.action ?? last?.action,
      order: c.order ?? last?.order,
    });
  }
  function advance() {
    const commands = {};
    for (const [id, c] of held) {
      if (!w.players[id] || c.until < w.frame) {
        held.delete(id);
        continue;
      }
      commands[id] = c;
      w.players[id].seq = c.seq;
    }
    step(w, commands);
    for (const c of held.values()) {
      delete c.action;
      delete c.order;
    }
  }
  return {
    w,
    accept,
    advance,
    tick: clock(advance),
    view: (id) => snapshot(w, id),
    release: (id) => held.delete(id),
  };
}
