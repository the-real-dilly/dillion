import { decoder } from "./wire.mjs?v=1";
import { zero, dt, version, focus, clamp, wrap } from "./world.mjs?v=1";
import { integrate } from "./physics.mjs?v=1";
const prefix = "front-line-v1:";
export function read(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function write(key, value) {
  try {
    localStorage.setItem(prefix + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function saved() {
  const w = read("campaign");
  return w?.version === version && w.players?.solo && !w.result ? w : null;
}
function blend(a, b, k) {
  if (!a || !b || a.kind !== b.kind || Math.hypot(a.x - b.x, a.z - b.z) > 12) return b;
  return {
    ...b,
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
    yaw: a.yaw + wrap(b.yaw - a.yaw) * k,
  };
}
// Acked snapshots are the only source of game outcomes. Replay unacked movement locally.
export function session({ mode, kit, save, key, notice, onState, fail }) {
  let worker,
    stopped = false,
    paused = false,
    seq = 0,
    arrived = 0,
    previous,
    current,
    pilot;
  let inFlight = false,
    ready = false,
    latest = zero,
    queued = {},
    lost = 0;
  const decode = decoder();
  const history = [],
    online = mode === "online";
  function receive({ state, id, save }) {
    if (stopped) return;
    if (save) {
      if (!write("campaign", save)) notice("Device storage unavailable");
      return;
    }
    if (!state) return;
    const now = performance.now();
    pilot = id;
    const me = state.players[id];
    seq = Math.max(seq, me.seq);
    while (history.length && history[0].seq <= me.seq) history.shift();
    if (!ready || state.frame !== current?.frame) {
      previous = current;
      current = state;
      arrived = now;
      ready = true;
      onState(state, id);
    }
  }
  async function request(route, body) {
    const response = await fetch("/fpv-api/" + route, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + (sessionStorage.getItem("fpv-session") || ""),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok)
      throw Object.assign(Error("Host returned " + response.status), { status: response.status });
    return response.json();
  }
  async function poll() {
    if (inFlight || stopped) return;
    inFlight = true;
    try {
      let data;
      if (!ready) {
        data = key ? await request("join", { key, kit }) : await request("input", {});
        if (data.token) sessionStorage.setItem("fpv-session", data.token);
      } else {
        const cmd = send();
        data = await request("input", { cmd });
      }
      if (lost) notice("Link restored");
      data.state = decode(data.state);
      lost = 0;
      receive(data);
    } catch (err) {
      if (stopped) return;
      if (!ready || [401, 403, 409].includes(err.status) || ++lost > 12) {
        if (err.status === 401) sessionStorage.removeItem("fpv-session");
        fail(
          err.status === 401
            ? "Session expired or key rejected."
            : err.status === 409
              ? "Host is full."
              : "Host unavailable. Check the server connection.",
        );
      } else notice("Reconnecting…");
    } finally {
      inFlight = false;
    }
  }
  function send() {
    const cmd = { ...(paused ? zero : latest), ...queued, seq: ++seq };
    queued = {};
    history.push({ seq, cmd, time: performance.now() });
    if (history.length > 20) history.shift();

    return cmd;
  }
  if (online) poll();
  else {
    worker = new Worker(new URL("./worker.js?v=1", import.meta.url), { type: "module" });
    worker.onerror = () => {
      if (!stopped) fail("Simulation stopped. Reload to reconnect.");
    };
    worker.onmessage = (e) => receive(e.data);
    worker.postMessage({
      start: mode,
      seed: save?.seed ?? Math.floor(Math.random() * 10000),
      xp: read("xp", 0),
      kit,
      save,
    });
  }
  const interval = setInterval(
    () => {
      if (stopped || !ready) return;
      if (online) poll();
      else if (!paused) worker.postMessage({ cmd: send() });
    },
    online ? 50 : 1000 / 60,
  );
  return {
    input(c) {
      latest = c;
    },
    action(a) {
      if (!paused) Object.assign(queued, a);
    },
    pause(value) {
      paused = value;
      latest = zero;
      queued = {};
      history.length = 0;
      worker?.postMessage({ pause: value });
    },
    end() {
      stopped = true;
      clearInterval(interval);
      worker?.terminate();
    },
    frame() {
      if (!current) return null;
      const a = current.players[pilot],
        actor = focus(current, a);
      const k = clamp((performance.now() - arrived) / (online ? 60 : 34), 0, 1);
      const sim = { ...current, players: { ...current.players }, units: current.units.slice() };
      if (previous) {
        for (const id in sim.players) {
          if (id === pilot) continue;
          const p = sim.players[id],
            last = previous.players[id];
          sim.players[id] = { ...blend(last, p, k), drone: blend(last?.drone, p.drone, k) };
        }
        sim.units = sim.units.map((u) =>
          u === actor
            ? u
            : blend(
                previous.units.find((o) => o.id === u.id),
                u,
                k,
              ),
        );
      }
      if (online && !paused && !a.wait && !current.result) {
        const pred = { ...actor };
        for (let i = 0; i < history.length; i++) {
          const row = history[i];
          const ms = (history[i + 1]?.time ?? performance.now()) - row.time;
          const frames = Math.min(6, Math.round(ms / 1000 / dt));
          for (let n = 0; n < frames; n++) integrate(current, pred, row.cmd);
        }
        if (a.drone) sim.players[pilot] = { ...a, drone: pred };
        else if (a.car) sim.units[sim.units.indexOf(actor)] = pred;
        else sim.players[pilot] = pred;
      }
      return sim;
    },
  };
}
