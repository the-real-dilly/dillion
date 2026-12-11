// THIN AIR - dev-common.js : tiny stage helper shared by the dev-*.html pages (renderer, lights, orbit camera, loop).
import * as THREE from 'three';
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;

export function makeStage(opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;touch-action:none';
  document.body.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.aa !== false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(opts.pixelRatio || 1);
  renderer.info.autoReset = false; // whole-frame stats (scene + fx pass)
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = opts.exposure || 1.0;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(opts.bg != null ? opts.bg : 0x1a3b86);
  const camera = new THREE.PerspectiveCamera(opts.fov || 45, 1, 0.1, opts.far || 4000);
  let hemi = null, sun = null;
  if (opts.lights !== false) {
    hemi = new THREE.HemisphereLight(0x9cc0ff, 0x5a6aa8, 0.95); scene.add(hemi);
    sun = new THREE.DirectionalLight(0xffc88a, 2.2); sun.position.set(-6, 5, 5); scene.add(sun);
    const rim = new THREE.DirectionalLight(0x6fa0ff, 0.9); rim.position.set(6, 3, -6); scene.add(rim);
  }
  const orbit = { target: new THREE.Vector3(0, 1, 0), theta: 0.35, phi: 1.3, dist: 8, lock: false };
  function applyOrbit() {
    const sp = Math.sin(orbit.phi), cp = Math.cos(orbit.phi);
    camera.position.set(orbit.target.x + orbit.dist * sp * Math.sin(orbit.theta), orbit.target.y + orbit.dist * cp, orbit.target.z + orbit.dist * sp * Math.cos(orbit.theta));
    camera.lookAt(orbit.target);
  }
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || orbit.lock) return;
    orbit.theta -= (e.clientX - drag.x) * 0.006; orbit.phi = Math.min(2.9, Math.max(0.15, orbit.phi - (e.clientY - drag.y) * 0.006));
    drag = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.dist = Math.min(400, Math.max(0.8, orbit.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });
  function resize() {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    stage.onResize && stage.onResize(w, h);
  }
  addEventListener('resize', resize);
  const stage = { THREE, renderer, scene, camera, orbit, hemi, sun, canvas, frame: [], time: 0, frames: 0, render: null, paused: false, onResize: null };
  stage.run = (fn) => { stage.frame.push(fn); };
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!stage.paused) { stage.time += dt; for (const f of stage.frame) f(dt, stage.time); }
    if (!orbit.manualCam) applyOrbit();
    renderer.info.reset();
    stage.render ? stage.render(dt) : renderer.render(scene, camera);
    stage.frames++;
    requestAnimationFrame(loop);
  }
  resize(); applyOrbit();
  stage.start = () => requestAnimationFrame((t) => { last = t; loop(t); });
  stage.info = () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries });
  window.__stage = stage;
  return stage;
}

export function el(tag, css, html, parent) {
  const e = document.createElement(tag); if (css) e.style.cssText = css; if (html != null) e.innerHTML = html; (parent || document.body).appendChild(e); return e;
}
export const PANEL_CSS = 'position:fixed;left:12px;top:12px;z-index:5;background:rgba(8,16,40,.78);color:#e8f1ff;font:13px/1.4 system-ui,sans-serif;padding:10px 12px;border-radius:10px;max-width:calc(100vw - 24px);';
export function button(label, onclick, parent) {
  const b = document.createElement('button'); b.textContent = label; b.onclick = onclick;
  b.style.cssText = 'margin:2px;padding:5px 9px;border-radius:7px;border:1px solid #4a6ab8;background:#1a2f6a;color:#fff;cursor:pointer;font:12px system-ui';
  (parent || document.body).appendChild(b); return b;
}
