// Drag to inspect the vessel or horizon. After release, ease back to the current course.
const lens = { yaw: 0, tilt: 0, release: 0, drag: null, bank: 0 };
const departure = {
  position: new T.Vector3(),
  rotation: new T.Quaternion(),
  remaining: 0,
};
function castOff() {
  if (reduceMotion.matches) return;
  departure.position.copy(camera.position);
  departure.rotation.copy(camera.quaternion);
  departure.remaining = 1.85;
}
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const film = renderer.domElement;
film.addEventListener("pointerdown", (e) => {
  if (mode !== "play" || lens.drag !== null) return;
  departure.remaining = 0;
  lens.drag = e.pointerId;
  film.setPointerCapture(e.pointerId);
});
film.addEventListener("pointermove", (e) => {
  if (e.pointerId !== lens.drag) return;
  lens.yaw += (e.movementX * 4) / innerWidth;
  lens.tilt = clamp(lens.tilt + (e.movementY * 2) / innerHeight, -0.24, 0.44);
});
film.addEventListener("lostpointercapture", () => {
  lens.drag = null;
  lens.release = 1.4;
  lens.yaw = atan2(sin(lens.yaw), cos(lens.yaw));
});
function resetView() {
  departure.remaining = 0;
  lens.yaw = lens.tilt = lens.bank = lens.release = 0;
  lens.drag = null;
}
function sailView(dt) {
  const mobile = camera.aspect < 1,
    still = reduceMotion.matches;
  const auto = mode === "title" || mode === "won" || mode === "pause";
  const p = ship.position;
  const azimuth = auto && !mobile ? -0.61 : -0.51;
  lightDir.value.set(azimuth, 0.17, -1).normalize();
  let fov = 50;
  if (auto) {
    const a = (mobile ? 0.5 : 0.71) + (still ? 0 : 0.096 * sin(t * 0.14));
    const d = mobile ? max(37, 15 / camera.aspect) : 25.5;
    camera.position.set(
      p.x + d * sin(a),
      mobile ? 6.4 : 5.35 + 0.5 * cos(t * 0.25),
      p.z + d * cos(a),
    );
    camera.lookAt(p.x, mobile ? -0.59 : 6.23, p.z);
    if (!mobile) camera.rotateY(atan2(0.225 * min(camera.aspect, 2.35), 1));
  } else if (mode === "play") {
    if (lens.drag === null) {
      lens.release -= dt;
      if (lens.release < 0) {
        lens.yaw *= Math.exp(-dt * 3.55);
        lens.tilt *= Math.exp(-dt * 3.55);
      }
    }
    const a = heading + lens.yaw;
    if (shore) {
      const h = captain.position.y;
      const d = 5.12;
      camera.position.set(
        x + d * sin(a),
        h + 2.24 + d * (0.22 + lens.tilt),
        z + d * cos(a),
      );
      camera.lookAt(x - 3 * sin(a), h + 1.11, z - 3 * cos(a));
      fov = 57;
    } else {
      const speedRatio = max(0, speed) / 15.4;
      const turn = Number(keys.has("d")) - Number(keys.has("a"));
      lens.bank +=
        ((still ? 0 : turn * speedRatio * 0.035) - lens.bank) *
        (1 - Math.exp(-dt * 4));
      const offset = mobile ? 0 : 6.15;
      const d = (mobile ? 32 : 24.5) + speedRatio;
      const h = (mobile ? 15 : 10.5) + d * lens.tilt;
      const sway = still ? 0 : p.y * 0.24;
      camera.position.set(
        x + d * sin(a) + offset * cos(a),
        h + sway,
        z + d * cos(a) - offset * sin(a),
      );
      camera.lookAt(
        x - 6 * sin(a) + offset * 0.41 * cos(a),
        5.94 + sway,
        z - 6 * cos(a) - offset * 0.41 * sin(a),
      );
      camera.rotateZ(lens.bank);
      fov = 51 + (still ? 0 : speedRatio * 4.25);
    }
  }
  if (mode === "play" && departure.remaining > 0) {
    departure.remaining = max(0, departure.remaining - dt);
    const weight = 0.5 - 0.5 * cos((PI * departure.remaining) / 1.85);
    camera.position.lerp(departure.position, weight);
    camera.quaternion.slerp(departure.rotation, weight);
    fov += (50 - fov) * weight;
  }
  if (mode !== "map" && camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}
let revealTimer;
function showExit() {
  if (!document.body.classList.contains("cinema")) return;
  document.body.classList.add("reveal");
  clearTimeout(revealTimer);
  revealTimer = setTimeout(
    () => document.body.classList.remove("reveal"),
    1900,
  );
}
function cinema(on) {
  const active = on && mode === "play";
  document.body.classList.toggle("cinema", active);
  $("exitLens").hidden = !active;
  if (active) showExit();
}
$("lens").onclick = () => cinema(true);
$("exitLens").onclick = () => cinema(false);
addEventListener("pointermove", showExit);
