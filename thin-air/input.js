// THIN AIR — local input: keyboard + mouse (pointer lock), gamepad, touch. Produces one sample per
// sim step; edges (presses) are latched until consumed so nothing is lost between frames.
//
// // Bindings: WASD move · mouse look · LMB/RMB (or J/K, Z/X) kick-step / axes · Shift brace (hold) · Ctrl/C push-sprint · Space vault/jump
// E clip/interact/ladder · Q ping · G give O2 · R haul (hold) · 1-4 (0/`) O2 flow, wheel +/- · V view · Esc/P pause

const EDGE_KEYS = {
  KeyE: "clip", KeyQ: "ping", KeyG: "give", Space: "jump", KeyV: "view", Escape: "pause", KeyP: "pause", KeyF: "flowCycle",
  KeyJ: "stepL", KeyZ: "stepL", KeyK: "stepR", KeyX: "stepR",
};

export function createInput(target, opts = {}) {
  const keys = new Set();
  const edges = {};
  const I = {
    look: { dx: 0, dy: 0 },
    flowSet: null, flowDelta: 0,
    mouseL: false, mouseR: false,
    locked: false,
    touch: false,
    gamepad: false,
    sens: 1, invert: false,
    enabled: true,
    lastDevice: "kbm",
  };
  const edge = (k) => { edges[k] = true; };
  const take = (k) => { const v = !!edges[k]; edges[k] = false; return v; };

  // ---------------------------------------------------------------- keyboard / mouse
  const onKey = (e, down) => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const c = e.code;
    if (down) {
      if (!keys.has(c)) {
        if (EDGE_KEYS[c]) edge(EDGE_KEYS[c]);
        if (/^Digit[0-4]$/.test(c)) I.flowSet = +c.slice(5);
        if (c === "Backquote") I.flowSet = 0;
      }
      keys.add(c);
      if (/^(Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Tab)$/.test(c)) e.preventDefault();
    } else keys.delete(c);
    I.lastDevice = "kbm";
  };
  window.addEventListener("keydown", (e) => onKey(e, true));
  window.addEventListener("keyup", (e) => onKey(e, false));
  window.addEventListener("blur", () => { keys.clear(); I.mouseL = I.mouseR = false; });
  target.addEventListener("contextmenu", (e) => e.preventDefault());
  let lockTried = false;
  document.addEventListener("pointerlockerror", () => { lockTried = true; });
  target.addEventListener("mousedown", (e) => {
    if (!I.enabled) return;
    if (!I.locked && opts.pointerLock !== false && !I.touch) {
      let requested = false;
      try {
        if (target.requestPointerLock) {
          const res = target.requestPointerLock();
          requested = true;
          if (res && typeof res.catch === "function") res.catch(() => { lockTried = true; });
        }
      } catch (er) { lockTried = true; }
      // Swallow only the initial pointer-lock acquisition click so it doesn't accidentally fire an axe swing
      if (requested && !lockTried) { lockTried = true; I.lastDevice = "kbm"; return; }
    }
    if (e.button === 0) { I.mouseL = true; edge("stepL"); }
    if (e.button === 2) { I.mouseR = true; edge("stepR"); }
    I.lastDevice = "kbm";
  });
  window.addEventListener("mouseup", (e) => { if (e.button === 0) I.mouseL = false; if (e.button === 2) I.mouseR = false; });
  window.addEventListener("mousemove", (e) => {
    if (!I.locked && !(opts.dragLook && (I.mouseL || I.mouseR))) return;
    I.look.dx += e.movementX * 0.0024 * I.sens;
    I.look.dy += e.movementY * 0.0024 * I.sens * (I.invert ? -1 : 1);
  });
  target.addEventListener("wheel", (e) => { if (!I.enabled) return; I.flowDelta += e.deltaY > 0 ? -1 : 1; e.preventDefault(); }, { passive: false });
  document.addEventListener("pointerlockchange", () => {
    const was = I.locked;
    I.locked = document.pointerLockElement === target;
    if (was && !I.locked) { lockTried = false; if (opts.onUnlock) opts.onUnlock(); }
  });

  // ---------------------------------------------------------------- touch UI (zero-overlap layout for 390x844+)
  let touchUI = null;
  const stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
  const lookT = { id: null, x: 0, y: 0 };
  const held = {};
  function buildTouch() {
    if (touchUI) return;
    const css = document.createElement("style");
    css.textContent = `
      #ta-touch{position:fixed;inset:0;z-index:8;pointer-events:none;touch-action:none;-webkit-user-select:none;user-select:none}
      #ta-touch .tb{position:absolute;pointer-events:auto;border-radius:50%;background:rgba(7,16,43,.72);border:2px solid rgba(190,215,255,.55);color:#f4f8ff;font:800 11px/1.05 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;touch-action:none;box-shadow:0 3px 10px rgba(0,0,0,.38);backdrop-filter:blur(4px);letter-spacing:.03em}
      #ta-touch .tb.pri{background:rgba(255,138,61,.84);border-color:#fff;color:#1a0b00}
      #ta-touch .tb.sub{border-radius:14px;background:rgba(7,16,43,.68);border-width:1.5px;font-size:10px}
      #ta-touch .tb.on{background:rgba(123,232,255,.78);color:#07102b;border-color:#fff;transform:scale(.95)}
      #ta-touch .stk{position:absolute;left:14px;bottom:18px;width:112px;height:112px;border-radius:50%;border:2px solid rgba(190,215,255,.42);background:rgba(7,16,43,.32);pointer-events:none;backdrop-filter:blur(2px)}
      #ta-touch .nub{position:absolute;left:33px;top:33px;width:46px;height:46px;border-radius:50%;background:rgba(244,248,255,.72);box-shadow:0 2px 8px rgba(0,0,0,.4)}`;
    document.head.appendChild(css);
    touchUI = document.createElement("div");
    touchUI.id = "ta-touch";
    touchUI.innerHTML = `<div class="stk"><div class="nub"></div></div>`;
    const B = (id, label, style, hold = false, cls = "") => {
      const e = document.createElement("div");
      e.className = "tb" + (cls ? " " + cls : "");
      e.dataset.b = id; e.textContent = label;
      Object.assign(e.style, style);
      e.addEventListener("touchstart", (ev) => { ev.preventDefault(); ev.stopPropagation(); e.classList.add("on"); if (!hold) edge(id); held[id] = true; }, { passive: false });
      const up = (ev) => { ev.preventDefault(); e.classList.remove("on"); held[id] = false; };
      e.addEventListener("touchend", up, { passive: false });
      e.addEventListener("touchcancel", up, { passive: false });
      touchUI.appendChild(e);
    };
    // Right thumb arc — clear of left stick (ends at x=126) and HUD top panels
    B("brace", "BRACE", { right: "14px", bottom: "18px", width: "64px", height: "64px" }, true, "pri");
    B("stepR", "R AXE", { right: "86px", bottom: "20px", width: "58px", height: "58px" });
    B("stepL", "L AXE", { right: "152px", bottom: "20px", width: "58px", height: "58px" });
    B("jump", "JUMP", { right: "16px", bottom: "90px", width: "56px", height: "56px" });
    B("sprint", "PUSH", { right: "82px", bottom: "88px", width: "52px", height: "52px" }, true);
    // Compact action pills above thumb cluster (no overlap on 390px screens)
    B("clip", "CLIP", { right: "14px", bottom: "156px", width: "50px", height: "34px" }, false, "sub");
    B("ping", "PING", { right: "70px", bottom: "156px", width: "50px", height: "34px" }, false, "sub");
    B("flowCycle", "O2+", { right: "126px", bottom: "156px", width: "48px", height: "34px" }, false, "sub");
    B("haul", "HAUL", { right: "14px", bottom: "198px", width: "50px", height: "32px" }, true, "sub");
    B("give", "GIVE", { right: "70px", bottom: "198px", width: "50px", height: "32px" }, false, "sub");
    B("pause", "II", { top: "10px", right: "10px", width: "40px", height: "40px" });
    document.body.appendChild(touchUI);
  }
  const nub = () => touchUI && touchUI.querySelector(".nub");
  target.addEventListener("touchstart", (e) => {
    I.touch = true; I.lastDevice = "touch";
    for (const t of e.changedTouches) {
      if (t.clientX < window.innerWidth * 0.42 && stick.id == null) { stick.id = t.identifier; stick.x0 = t.clientX; stick.y0 = t.clientY; stick.x = 0; stick.y = 0; }
      else if (lookT.id == null) { lookT.id = t.identifier; lookT.x = t.clientX; lookT.y = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  target.addEventListener("touchmove", (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) {
        const dx = t.clientX - stick.x0, dy = t.clientY - stick.y0, l = Math.hypot(dx, dy), m = Math.min(1, l / 48);
        stick.x = l > 0 ? (dx / l) * m : 0; stick.y = l > 0 ? (dy / l) * m : 0;
        const n = nub(); if (n) n.style.transform = `translate(${stick.x * 32}px,${stick.y * 32}px)`;
      } else if (t.identifier === lookT.id) {
        I.look.dx += (t.clientX - lookT.x) * 0.006 * I.sens;
        I.look.dy += (t.clientY - lookT.y) * 0.006 * I.sens * (I.invert ? -1 : 1);
        lookT.x = t.clientX; lookT.y = t.clientY;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const tend = (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; const n = nub(); if (n) n.style.transform = ""; }
      if (t.identifier === lookT.id) lookT.id = null;
    }
  };
  target.addEventListener("touchend", tend);
  target.addEventListener("touchcancel", tend);

  // ---------------------------------------------------------------- gamepad
  const padPrev = {};
  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && [...pads].find((x) => x && x.connected);
    if (!p) return null;
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    const b = (i) => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5));
    const press = (i, name) => { const v = b(i); if (v && !padPrev[i]) edge(name); padPrev[i] = v; return v; };
    const out = { mx: dz(p.axes[0] || 0), my: dz(p.axes[1] || 0), lx: dz(p.axes[2] || 0), ly: dz(p.axes[3] || 0) };
    press(0, "jump"); press(1, "clip"); press(2, "ping"); press(3, "give");
    press(6, "stepL"); press(7, "stepR"); press(9, "pause"); press(8, "view");
    if (press(12, "flowUp")) I.flowDelta += 1;
    if (press(13, "flowDown")) I.flowDelta -= 1;
    out.brace = b(4); out.haul = b(5); out.sprint = b(10); out.L = b(6); out.R = b(7);
    if (Math.abs(out.mx) + Math.abs(out.my) + Math.abs(out.lx) + Math.abs(out.ly) > 0 || p.buttons.some((x) => x.pressed)) { I.gamepad = true; I.lastDevice = "pad"; }
    return out;
  }

  // ---------------------------------------------------------------- sample
  /** One input sample (call once per sim step). Returns raw axes + edges; main maps axes to world. */
  I.sample = () => {
    const pad = pollPad();
    let ax = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    let ay = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
    if (stick.id != null) { ax = stick.x; ay = -stick.y; }
    if (pad && (pad.mx || pad.my)) { ax = pad.mx; ay = -pad.my; }
    if (pad && (pad.lx || pad.ly)) { I.look.dx += pad.lx * 0.045 * I.sens; I.look.dy += pad.ly * 0.035 * I.sens * (I.invert ? -1 : 1); }
    const l = Math.hypot(ax, ay); if (l > 1) { ax /= l; ay /= l; }
    const s = {
      ax, ay,
      stepL: take("stepL"), stepR: take("stepR"),
      brace: keys.has("ShiftLeft") || keys.has("ShiftRight") || !!held.brace || !!(pad && pad.brace),
      sprint: keys.has("ControlLeft") || keys.has("ControlRight") || keys.has("KeyC") || !!held.sprint || !!(pad && pad.sprint),
      haul: keys.has("KeyR") || !!held.haul || !!(pad && pad.haul),
      jump: take("jump"), clip: take("clip"), give: take("give"), ping: take("ping"),
      view: take("view"), pause: take("pause"),
      flowSet: I.flowSet, flowDelta: I.flowDelta, flowCycle: take("flowCycle"),
      look: { dx: I.look.dx, dy: I.look.dy },
    };
    I.flowSet = null; I.flowDelta = 0; I.look.dx = 0; I.look.dy = 0;
    return s;
  };
  I.clearEdges = () => { for (const k in edges) edges[k] = false; I.flowSet = null; I.flowDelta = 0; I.look.dx = 0; I.look.dy = 0; };
  I.showTouch = (on) => { if (on) buildTouch(); if (touchUI) touchUI.style.display = on ? "" : "none"; };
  I.unlock = () => { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ } };
  I.keys = keys;
  return I;
}
