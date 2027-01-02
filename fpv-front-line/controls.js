import { zero, clamp } from "./world.mjs?v=1";
const dead = (x) => (Math.abs(x || 0) < 0.14 ? 0 : Math.sign(x) * Math.min(1, (Math.abs(x) - 0.14) / 0.86));
export function controls({ command, status, active }) {
  const pressed = new Set(),
    sticks = { left: [0, 0], right: [0, 0] };
  let last = [],
    padID = null,
    using = false,
    drag = null,
    dx = 0,
    dy = 0;
  const actions = {
    Tab: "switch",
    KeyE: "use",
    KeyH: "heal",
    KeyR: "reload",
    KeyF: "repair",
    KeyV: "view",
    KeyM: "map",
    Escape: "pause",
    KeyP: "pause",
  };
  const reset = () => {
    pressed.clear();
    dx = dy = 0;
    drag = null;
    for (const side of ["left", "right"]) {
      sticks[side] = [0, 0];
      document.getElementById(side).firstElementChild.style.transform = "";
    }
  };
  addEventListener("keydown", (e) => {
    if (e.target.matches("input")) return;
    if (!active()) return;
    if (actions[e.code] || e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
    if (!e.repeat && actions[e.code]) command(actions[e.code]);
    pressed.add(e.code);
  });
  addEventListener("keyup", (e) => pressed.delete(e.code));
  for (const side of ["left", "right"]) {
    const el = document.getElementById(side);
    const move = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const b = el.getBoundingClientRect(),
        x = e.clientX - b.left - b.width / 2,
        y = e.clientY - b.top - b.height / 2,
        r = b.width * 0.33;
      const h = Math.max(r, Math.hypot(x, y));
      sticks[side] = [x / h, y / h];
      el.firstElementChild.style.transform = "translate(" + (x / h) * r + "px," + (y / h) * r + "px)";
    };
    el.onpointerdown = (e) => {
      el.setPointerCapture(e.pointerId);
      move(e);
    };
    el.onpointermove = move;
    el.onlostpointercapture = () => {
      el.firstElementChild.style.transform = "";
      sticks[side] = [0, 0];
    };
  }
  document.querySelectorAll("[data-hold]").forEach((el) => {
    el.onpointerdown = (e) => {
      el.setPointerCapture(e.pointerId);
      pressed.add(el.dataset.hold);
    };
    el.onlostpointercapture = () => pressed.delete(el.dataset.hold);
  });
  const surface = document.getElementById("lens");
  surface.onpointerdown = (e) => {
    surface.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
    if (e.pointerType === "mouse") pressed.add("Mouse");
  };
  surface.onpointermove = (e) => {
    if (!drag) return;
    dx += e.clientX - drag[0];
    dy += e.clientY - drag[1];
    drag = [e.clientX, e.clientY];
  };
  surface.onlostpointercapture = () => {
    pressed.delete("Mouse");
    drag = null;
  };
  function poll() {
    let all = [];
    try {
      all = Array.from(navigator.getGamepads?.() || []).filter(
        (p) => p?.connected && p.mapping === "standard",
      );
    } catch {}
    const pad = all.find((p) => p.index === padID) || all[0];
    if (!pad && padID !== null) {
      padID = null;
      last = [];
      reset();
      status(false);
      if (using && active()) command("disconnect");
      using = false;
    }
    if (!pad) return null;
    if (pad.index !== padID) {
      last = [];
      padID = pad.index;
      status(true);
    }
    const map = [
      "confirm",
      "back",
      "use",
      "switch",
      "map",
      "view",
      null,
      null,
      "help",
      "pause",
      "heal",
      "repair",
      "prev",
      "next",
      "prev",
      "next",
    ];
    const now = pad.buttons.map((a) => a.pressed || a.value > 0.5);
    if (now.some(Boolean) || pad.axes.some((v) => dead(v))) using = true;
    const index = now.findIndex((v, i) => v && !last[i] && map[i]);
    last = now;
    if (index !== -1) command(map[index]);
    return pad;
  }
  function sample(pad, kind) {
    const axis = (i) => dead(pad?.axes[i]),
      key = (pos, neg) => Number(pressed.has(pos)) - Number(pressed.has(neg));
    const left = sticks.left,
      right = sticks.right;
    const steer = key("KeyD", "KeyA") + key("ArrowRight", "ArrowLeft") + axis(2) + right[0] + dx * 0.022;
    const lift =
      key("Space", "ControlLeft") -
      Number(kind === "drone" && pressed.has("KeyQ")) +
      key("ArrowUp", "ArrowDown") -
      axis(3) -
      right[1] -
      dy * 0.021;
    dx = dy = 0;
    const c = {
      ...zero,
      turn: steer,
      move: key("KeyW", "KeyS") - axis(1) - left[1],
      slide: key("KeyX", "KeyZ") + axis(0) + left[0],
      lift,
      look: lift,
      fast: pressed.has("ShiftLeft") || !!pad?.buttons[6]?.pressed,
      fire:
        pressed.has("Mouse") ||
        pressed.has("Fire") ||
        !!pad?.buttons[7]?.pressed ||
        (kind === "infantry" && pressed.has("KeyQ")),
    };
    for (const k in c) if (typeof c[k] === "number") c[k] = clamp(c[k], -1, 1);
    return c;
  }
  return { poll, sample, reset };
}
