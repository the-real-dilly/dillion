// DILLION: LAST ZONE - all sound is synthesised with WebAudio (no samples).
export const AU = { ctx: null, muted: false, vol: { master: 0.8, sfx: 0.9, music: 0.5 }, voices: 0, loops: {}, music: null, radio: null };
const VCAP = 48;

export function initAudio() {
  if (AU.ctx) { if (AU.ctx.state === "suspended") AU.ctx.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  const ctx = AU.ctx = new C();
  AU.master = ctx.createGain(); AU.master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(AU.master);
  AU.sfx = ctx.createGain(); AU.sfx.connect(comp);
  AU.mus = ctx.createGain(); AU.mus.connect(comp);
  // reverb
  const len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < 400 ? i / 400 : 1); }
  AU.rev = ctx.createConvolver(); AU.rev.buffer = ir; AU.revIn = ctx.createGain(); AU.revIn.gain.value = 0.6; AU.revIn.connect(AU.rev); AU.rev.connect(AU.sfx);
  const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; AU.noise = nb;
  // brown noise for wind / rumble
  const bb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), bd = bb.getChannelData(0); let last = 0; for (let i = 0; i < bd.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; } AU.brown = bb;
  applyVolumes();
  startLoops();
}
export function applyVolumes() {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  AU.master.gain.setTargetAtTime(AU.muted ? 0 : AU.vol.master, t, 0.05);
  AU.sfx.gain.setTargetAtTime(AU.vol.sfx, t, 0.05); AU.mus.gain.setTargetAtTime(AU.vol.music * 0.6, t, 0.05);
}
export function setMute(m) { AU.muted = m; applyVolumes(); }

function vOk() { return AU.ctx && AU.voices < VCAP; }
function track(src, end) { AU.voices++; src.onended = () => { AU.voices--; }; src.stop(end); }
function noiseSrc(t, dur) { const s = AU.ctx.createBufferSource(); s.buffer = AU.noise; s.start(t, Math.random() * 1.5); track(s, t + dur + 0.05); return s; }
function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function nhit(t, dur, v, type, f, dest, q = 0.7, attack = 0.002) {
  if (!vOk()) return; const c = AU.ctx, s = noiseSrc(t, dur), fl = c.createBiquadFilter(), g = c.createGain();
  fl.type = type; fl.frequency.value = f; fl.Q.value = q; env(g, t, attack, v, dur); s.connect(fl); fl.connect(g); g.connect(dest);
}
function tone(t, f, dur, type, v, dest, f2, attack = 0.003) {
  if (!vOk()) return; const c = AU.ctx, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  env(g, t, attack, v, dur); o.connect(g); g.connect(dest); o.start(t); track(o, t + dur + 0.05);
}
// spatial chain: distance lowpass + gain + pan + reverb send, delayed by the speed of sound
function chain(dist, pan, dryV = 1) {
  const c = AU.ctx, inp = c.createGain(), lp = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null, send = c.createGain();
  lp.type = "lowpass"; lp.frequency.value = Math.max(600, 16000 * Math.exp(-dist / 160));
  g.gain.value = dryV / (1 + dist / 22);
  send.gain.value = Math.min(0.9, 0.12 + dist / 260) / (1 + dist / 120);
  inp.connect(lp); lp.connect(g);
  if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(AU.sfx); } else g.connect(AU.sfx);
  lp.connect(send); send.connect(AU.revIn);
  setTimeout(() => { try { inp.disconnect(); } catch (e) { /* */ } }, 4000);
  return inp;
}
const GUN = {
  pistol: { crack: 2400, cd: 0.09, cv: 0.6, th: 170, td: 0.09, tv: 0.55 },
  suppressed: { crack: 3600, cd: 0.045, cv: 0.22, th: 240, td: 0.045, tv: 0.2 },
  revolver: { crack: 1800, cd: 0.14, cv: 0.8, th: 105, td: 0.2, tv: 0.9 },
  smg: { crack: 2600, cd: 0.06, cv: 0.5, th: 190, td: 0.07, tv: 0.45 },
  rifle: { crack: 2100, cd: 0.1, cv: 0.65, th: 120, td: 0.12, tv: 0.7 },
  rifle2: { crack: 1900, cd: 0.11, cv: 0.7, th: 105, td: 0.13, tv: 0.75 },
  lmg: { crack: 1650, cd: 0.125, cv: 0.78, th: 92, td: 0.15, tv: 0.85 },
  dmr: { crack: 2750, cd: 0.13, cv: 0.82, th: 88, td: 0.19, tv: 0.88 },
  shotgun: { crack: 900, cd: 0.25, cv: 0.85, th: 75, td: 0.28, tv: 1.0 },
  sniper: { crack: 3200, cd: 0.16, cv: 0.95, th: 62, td: 0.4, tv: 1.0 }
};
export function sfxGun(snd, dist, pan, own) {
  if (!AU.ctx || dist > 900) return; const c = AU.ctx, P = GUN[snd] || GUN.rifle;
  const t = c.currentTime + Math.min(1.5, own ? 0 : dist / 343);
  const out = chain(dist, pan, own ? 0.9 : 1.2);
  nhit(t, P.cd, P.cv, "highpass", P.crack, out, 0.6);
  nhit(t, P.cd * 1.6, P.cv * 0.6, "bandpass", P.crack * 0.45, out, 1.1);
  tone(t, P.th * 1.6, P.td, "sine", P.tv, out, P.th * 0.5);
  if (dist < 60) nhit(t + 0.004, 0.02, 0.35, "highpass", 6000, out);
  if (dist > 120) nhit(t + 0.05, 0.4, 0.15 * Math.min(1, dist / 400), "lowpass", 500, out, 0.5, 0.03); // distant rumble
  // outdoor slap-back off the hills: one or two late, dark repeats give shots weight and tell you how far a fight is
  if (snd !== "suppressed") {
    const ed = 0.26 + Math.min(0.7, dist / 520) + Math.random() * 0.08;
    nhit(t + ed, 0.32, P.cv * (own ? 0.1 : 0.16), "lowpass", 1100 - Math.min(500, dist), out, 0.5, 0.012);
    if (P.tv >= 0.7) nhit(t + ed * 1.75, 0.45, P.cv * 0.06, "lowpass", 650, out, 0.5, 0.02);
  }
}
export function sfxCrack(dist) { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.03, 0.25, "highpass", 5000, AU.sfx); } // bullet passing close
export function sfxExplosion(dist, pan) {
  if (!AU.ctx) return; const c = AU.ctx, t = c.currentTime + Math.min(1.5, dist / 343), out = chain(dist, pan, 1.6);
  nhit(t, 0.9, 1.0, "lowpass", 700, out, 0.5); tone(t, 90, 0.7, "sine", 1.0, out, 30); nhit(t, 0.15, 0.6, "highpass", 2000, out);
}
export function sfxImpact(s, dist, pan = 0) {
  if (!AU.ctx || dist > 60) return; const c = AU.ctx, t = c.currentTime, out = chain(dist, pan, 0.6);
  if (s === 9) tone(t, 2400 + Math.random() * 800, 0.08, "triangle", 0.15, out, 1800); // ricochet ping
  else if (s === 0) nhit(t, 0.15, 0.3, "bandpass", 900, out, 1.2);
  else nhit(t, 0.05, 0.25, "bandpass", s === 8 ? 700 : 1500, out, 1.5);
}
export function sfxHit(head, kill, armor) {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  if (head) { tone(t, 1900, 0.09, "square", 0.08, AU.sfx); tone(t + 0.02, 2800, 0.12, "triangle", 0.1, AU.sfx); }
  if (armor) tone(t, 1100, 0.05, "square", 0.06, AU.sfx, 900);
  if (!head && !armor) tone(t, 1400, 0.04, "square", 0.07, AU.sfx);
  if (kill) { tone(t + 0.05, 600, 0.25, "sawtooth", 0.07, AU.sfx, 300); nhit(t + 0.05, 0.25, 0.15, "bandpass", 1200, AU.sfx); }
}
export function sfxHurt(armor) { if (!AU.ctx) return; const t = AU.ctx.currentTime; if (armor) { nhit(t, 0.08, 0.4, "bandpass", 2400, AU.sfx, 3); tone(t, 700, 0.07, "triangle", 0.1, AU.sfx); } else { nhit(t, 0.12, 0.5, "lowpass", 600, AU.sfx); tone(t, 120, 0.15, "sine", 0.4, AU.sfx, 60); } }
export function sfxPlateBreak() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.25, 0.5, "highpass", 3000, AU.sfx); tone(t, 1500, 0.2, "triangle", 0.12, AU.sfx, 400); }
export function sfxStep(surf, v = 0.25, dist = 0, pan = 0) {
  if (!AU.ctx || dist > 40) return; const c = AU.ctx, t = c.currentTime, out = dist > 0.5 ? chain(dist, pan, 0.6) : AU.sfx;
  const S = { 0: ["bandpass", 600, 0.18], 1: ["lowpass", 900, 0.09], 2: ["lowpass", 1400, 0.06], 3: ["bandpass", 2000, 0.05], 4: ["lowpass", 900, 0.08], 5: ["bandpass", 2600, 0.045], 6: ["bandpass", 3000, 0.04], 7: ["lowpass", 1100, 0.07], 8: ["bandpass", 500, 0.07], 9: ["bandpass", 1800, 0.08] }[surf] || ["lowpass", 1400, 0.06];
  nhit(t, S[2], v, S[0], S[1] * (0.85 + Math.random() * 0.3), out, 1.2);
  if (surf === 8) tone(t, 140, 0.06, "sine", v * 0.6, out, 90);
  if (surf === 9) tone(t, 420, 0.05, "triangle", v * 0.2, out, 300);
}
export function sfxReload(stage) { if (!AU.ctx) return; const t = AU.ctx.currentTime; if (stage === 0) { nhit(t, 0.05, 0.25, "bandpass", 1800, AU.sfx, 3); tone(t, 600, 0.04, "square", 0.04, AU.sfx); } else if (stage === 1) { nhit(t, 0.06, 0.3, "bandpass", 1200, AU.sfx, 3); tone(t + 0.03, 300, 0.05, "square", 0.05, AU.sfx); } else { nhit(t, 0.04, 0.35, "highpass", 2500, AU.sfx); tone(t, 900, 0.03, "square", 0.05, AU.sfx); nhit(t + 0.08, 0.05, 0.3, "bandpass", 2000, AU.sfx, 2); } }
export function sfxDry() { if (!AU.ctx) return; tone(AU.ctx.currentTime, 2200, 0.03, "square", 0.05, AU.sfx); }
export function sfxPickup(kind) { if (!AU.ctx) return; const t = AU.ctx.currentTime; if (kind === "weapon") { nhit(t, 0.08, 0.3, "bandpass", 1400, AU.sfx, 2); nhit(t + 0.1, 0.05, 0.3, "highpass", 2500, AU.sfx); } else if (kind === "cash") { tone(t, 920, 0.08, "triangle", 0.08, AU.sfx); tone(t + 0.06, 1380, 0.12, "triangle", 0.08, AU.sfx); } else if (kind === "pickle") { [0, 4, 7, 12].forEach((n, i) => tone(t + i * 0.07, 523 * Math.pow(2, n / 12), 0.3, "triangle", 0.08, AU.sfx)); } else { nhit(t, 0.06, 0.2, "bandpass", 900 + Math.random() * 400, AU.sfx, 2); } }
export function sfxPlate() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.1, 0.3, "bandpass", 700, AU.sfx, 2); tone(t + 0.05, 220, 0.12, "triangle", 0.12, AU.sfx); nhit(t + 0.12, 0.06, 0.3, "highpass", 2000, AU.sfx); }
export function sfxHeal() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.3, 0.2, "bandpass", 3000, AU.sfx, 1); tone(t + 0.1, 660, 0.2, "sine", 0.06, AU.sfx); }
export function sfxSwap() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.07, 0.25, "bandpass", 1100, AU.sfx, 2); nhit(t + 0.12, 0.04, 0.25, "highpass", 2200, AU.sfx); }
export function sfxMelee(hit) { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.12, 0.3, "bandpass", 1600, AU.sfx, 0.8, 0.03); if (hit) { nhit(t + 0.08, 0.1, 0.6, "lowpass", 500, AU.sfx); tone(t + 0.08, 110, 0.12, "sine", 0.5, AU.sfx, 60); } }
export function sfxThrow() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.03, 0.3, "highpass", 3000, AU.sfx); nhit(t + 0.1, 0.25, 0.2, "bandpass", 900, AU.sfx, 0.8, 0.08); }
export function sfxSmokePop(dist, pan = 0) { if (!AU.ctx) return; const t = AU.ctx.currentTime, out = chain(dist, pan, 1); nhit(t, 1.6, 0.4, "highpass", 1800, out, 0.5, 0.05); }
export function sfxChute(open) { if (!AU.ctx) return; const t = AU.ctx.currentTime; if (open) { nhit(t, 0.5, 0.8, "lowpass", 800, AU.sfx, 0.6, 0.02); nhit(t + 0.15, 0.3, 0.6, "bandpass", 300, AU.sfx); } else nhit(t, 0.2, 0.4, "bandpass", 1200, AU.sfx); }
export function sfxLand(hard) { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.15, hard ? 0.8 : 0.4, "lowpass", 500, AU.sfx); tone(t, 90, 0.15, "sine", hard ? 0.6 : 0.3, AU.sfx, 50); }
export function sfxUI(kind) { if (!AU.ctx) return; const t = AU.ctx.currentTime; if (kind === "alert") { tone(t, 880, 0.12, "square", 0.05, AU.sfx); tone(t + 0.15, 660, 0.18, "square", 0.05, AU.sfx); } else if (kind === "kill") { tone(t, 330, 0.15, "triangle", 0.08, AU.sfx); tone(t + 0.08, 494, 0.25, "triangle", 0.08, AU.sfx); } else if (kind === "ping") { tone(t, 1320, 0.1, "sine", 0.08, AU.sfx); tone(t + 0.08, 1760, 0.15, "sine", 0.06, AU.sfx); } else tone(t, 1200, 0.04, "square", 0.03, AU.sfx); }
export function sfxRadioBlip() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.12, 0.08, "bandpass", 2500, AU.sfx, 4); tone(t, 1700, 0.05, "square", 0.025, AU.sfx); }
export function sfxBuy() { if (!AU.ctx) return; const t = AU.ctx.currentTime; tone(t, 740, 0.09, "triangle", 0.09, AU.sfx); tone(t + 0.07, 1110, 0.16, "triangle", 0.09, AU.sfx); }
export function sfxSlide() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 0.42, 0.35, "bandpass", 950, AU.sfx, 0.7, 0.02); }
export function sfxHorn() { if (!AU.ctx) return; const t = AU.ctx.currentTime; tone(t, 410, 0.28, "sawtooth", 0.09, AU.sfx); tone(t, 515, 0.28, "sawtooth", 0.07, AU.sfx); }
// boat hull slamming into the shore / a hard wave
export function sfxBoatBeach(v = 1) { if (!AU.ctx) return; const t = AU.ctx.currentTime, k = Math.min(1, v); nhit(t, 0.35, 0.35 * k + 0.1, "lowpass", 420, AU.sfx, 0.8); tone(t, 95, 0.25, "sine", 0.25 * k + 0.05, AU.sfx, 55); nhit(t + 0.03, 0.5, 0.18 * k, "bandpass", 1800, AU.sfx, 0.6, 0.02); }
export function sfxUav() { if (!AU.ctx) return; const t = AU.ctx.currentTime; tone(t, 1040, 0.12, "sine", 0.08, AU.sfx, 1560); tone(t + 0.14, 1560, 0.2, "sine", 0.07, AU.sfx); }
export function sfxJetPass() { if (!AU.ctx) return; const t = AU.ctx.currentTime; nhit(t, 1.9, 0.75, "bandpass", 1400, AU.sfx, 0.6, 0.3); tone(t, 280, 1.8, "sawtooth", 0.14, AU.sfx, 90); }
export function sfxDown() {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  nhit(t, 0.14, 0.4, "lowpass", 520, AU.sfx, 0.8);
  tone(t, 145, 0.15, "sine", 0.35, AU.sfx, 65);
  tone(t + 0.04, 520, 0.08, "triangle", 0.09, AU.sfx, 680);
  tone(t + 0.11, 780, 0.11, "triangle", 0.09, AU.sfx, 980);
}
export function sfxCrateOpen() {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  nhit(t, 0.04, 0.35, "highpass", 2400, AU.sfx, 1.4);
  tone(t, 480, 0.05, "triangle", 0.14, AU.sfx, 280);
  nhit(t + 0.04, 0.24, 0.22, "bandpass", 3200, AU.sfx, 0.8, 0.02);
  tone(t + 0.08, 659, 0.14, "sine", 0.08, AU.sfx);
  tone(t + 0.15, 988, 0.22, "triangle", 0.08, AU.sfx);
}
export function sfxZipline() {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  nhit(t, 0.035, 0.38, "highpass", 2800, AU.sfx, 1.8);
  tone(t, 820, 0.04, "square", 0.07, AU.sfx, 1450);
  nhit(t + 0.04, 0.65, 0.24, "bandpass", 1700, AU.sfx, 1.6, 0.04);
  tone(t + 0.05, 190, 0.6, "sawtooth", 0.07, AU.sfx, 460);
}
export function sfxStim() {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  nhit(t, 0.03, 0.3, "highpass", 3400, AU.sfx);
  nhit(t + 0.02, 0.28, 0.26, "bandpass", 4200, AU.sfx, 0.9, 0.01);
  tone(t + 0.03, 75, 0.24, "sine", 0.42, AU.sfx, 48);
  tone(t + 0.08, 440, 0.18, "triangle", 0.07, AU.sfx, 880);
}
export function sfxHighAlert() {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  tone(t, 1280, 0.09, "sine", 0.09, AU.sfx, 1520);
  tone(t + 0.11, 1520, 0.13, "triangle", 0.09, AU.sfx, 1280);
  nhit(t, 0.08, 0.12, "bandpass", 2600, AU.sfx, 2.5);
}
export function sfxGrenadeBounce(dist = 0, pan = 0) {
  if (!AU.ctx || dist > 55) return; const t = AU.ctx.currentTime, out = chain(dist, pan, 0.55);
  tone(t, 2100 + Math.random() * 450, 0.055, "triangle", 0.16, out, 1400);
  nhit(t, 0.025, 0.18, "highpass", 3000, out, 1.5);
}
export function sfxVaultOpen() {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime;
  tone(t, 880, 0.09, "square", 0.07, AU.sfx);
  tone(t + 0.1, 1320, 0.14, "triangle", 0.09, AU.sfx);
  nhit(t + 0.22, 0.55, 0.34, "bandpass", 2200, AU.sfx, 0.7, 0.03);
  nhit(t + 0.28, 0.18, 0.55, "lowpass", 420, AU.sfx, 0.9);
  tone(t + 0.28, 95, 0.24, "sine", 0.45, AU.sfx, 42);
  tone(t + 0.3, 210, 0.12, "triangle", 0.16, AU.sfx, 110);
}
export function sfxEventHorn() {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime;
  tone(t, 110, 0.95, "sawtooth", 0.16, AU.sfx, 108, 0.08);
  tone(t, 165, 0.9, "sawtooth", 0.11, AU.sfx, 162, 0.1);
  tone(t + 0.04, 55, 1.0, "sine", 0.32, AU.sfx, 52, 0.06);
  tone(t + 0.32, 220, 0.65, "triangle", 0.09, AU.sfx, 216, 0.06);
  nhit(t, 0.5, 0.14, "lowpass", 520, AU.sfx, 0.7, 0.08);
}
export function sfxChopperDown(dist = 0, pan = 0) {
  if (!AU.ctx) return;
  const t = AU.ctx.currentTime + (dist > 0 ? Math.min(1.5, dist / 343) : 0);
  const out = dist > 5 ? chain(dist, pan, 1.3) : AU.sfx;
  tone(t, 640, 0.85, "sawtooth", 0.14, out, 140, 0.02);
  tone(t, 320, 0.9, "triangle", 0.14, out, 75, 0.02);
  nhit(t + 0.35, 0.65, 0.75, "lowpass", 760, out, 0.5);
  tone(t + 0.35, 98, 0.6, "sine", 0.75, out, 32);
  nhit(t + 0.62, 0.9, 0.95, "lowpass", 540, out, 0.5);
  tone(t + 0.62, 76, 0.8, "sine", 0.9, out, 26);
  nhit(t + 0.65, 0.2, 0.45, "highpass", 1800, out);
}

// ---------------------------------------------------------------------------------------------
// continuous loops: plane drone, freefall wind, chute flap, gas hiss, vehicle engine/skid, ambient wind, birds
function loopNoise(buf, type, f, q) { const c = AU.ctx, s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 0.7; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(AU.sfx); s.start(); return { s, f: fl, g }; }
function startLoops() {
  const c = AU.ctx, L = AU.loops;
  L.wind = loopNoise(AU.noise, "bandpass", 700, 0.5);
  L.amb = loopNoise(AU.brown, "lowpass", 500, 0.5);
  L.gas = loopNoise(AU.noise, "highpass", 4000, 0.5);
  // chute flap: flapSrc -> flapBP -> flapMod (9Hz LFO) -> flapOut -> AU.sfx so flapOut.gain = 0 silences LFO completely
  const flapSrc = c.createBufferSource(); flapSrc.buffer = AU.brown; flapSrc.loop = true;
  const flapBP = c.createBiquadFilter(); flapBP.type = "bandpass"; flapBP.frequency.value = 220; flapBP.Q.value = 1.5;
  const flapMod = c.createGain(); flapMod.gain.value = 0.5;
  const flapOut = c.createGain(); flapOut.gain.value = 0;
  flapSrc.connect(flapBP); flapBP.connect(flapMod); flapMod.connect(flapOut); flapOut.connect(AU.sfx);
  flapSrc.start();
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 9; lg.gain.value = 0.5; lfo.connect(lg); lg.connect(flapMod.gain); lfo.start();
  L.flap = { s: flapSrc, f: flapBP, mod: flapMod, g: flapOut }; L.flapLfo = lfo;
  // plane drone: detuned saws + prop buzz
  const g = c.createGain(); g.gain.value = 0; const fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 500; fl.connect(g); g.connect(AU.sfx);
  const os = []; for (const [f, ty] of [[62, "sawtooth"], [63.5, "sawtooth"], [124, "square"], [31, "sine"]]) { const o = c.createOscillator(); o.type = ty; o.frequency.value = f; const og = c.createGain(); og.gain.value = ty === "square" ? 0.08 : 0.25; o.connect(og); og.connect(fl); o.start(); os.push(o); }
  L.plane = { g, f: fl, os };
  // vehicle engine + tire skid loops
  const engG = c.createGain(); engG.gain.value = 0;
  const engF = c.createBiquadFilter(); engF.type = "lowpass"; engF.frequency.value = 240; engF.Q.value = 1.2; engF.connect(engG); engG.connect(AU.sfx);
  const o1 = c.createOscillator(); o1.type = "sawtooth"; o1.frequency.value = 46;
  const o1g = c.createGain(); o1g.gain.value = 0.16; o1.connect(o1g); o1g.connect(engF); o1.start();
  const o2 = c.createOscillator(); o2.type = "triangle"; o2.frequency.value = 92;
  const o2g = c.createGain(); o2g.gain.value = 0.14; o2.connect(o2g); o2g.connect(engF); o2.start();
  L.eng = { g: engG, f: engF, o1, o2 };
  L.skid = loopNoise(AU.noise, "bandpass", 1350, 2.2);
  // outboard motor: buzzy square + detuned saw through a band-pass, with a tremolo "putt"; plus hull water wash
  const bG = c.createGain(); bG.gain.value = 0;
  const bF = c.createBiquadFilter(); bF.type = "bandpass"; bF.frequency.value = 420; bF.Q.value = 0.9; bF.connect(bG); bG.connect(AU.sfx);
  const trem = c.createGain(); trem.gain.value = 0.7; trem.connect(bF);
  const b1 = c.createOscillator(); b1.type = "square"; b1.frequency.value = 70; const b1g = c.createGain(); b1g.gain.value = 0.12; b1.connect(b1g); b1g.connect(trem); b1.start();
  const b2 = c.createOscillator(); b2.type = "sawtooth"; b2.frequency.value = 141; const b2g = c.createGain(); b2g.gain.value = 0.1; b2.connect(b2g); b2g.connect(trem); b2.start();
  const bl = c.createOscillator(), blg = c.createGain(); bl.frequency.value = 18; blg.gain.value = 0.3; bl.connect(blg); blg.connect(trem.gain); bl.start();
  L.boat = { g: bG, f: bF, b1, b2, lfo: bl };
  L.wash = loopNoise(AU.brown, "lowpass", 700, 0.6);
  AU.birdT = 3;
}
export function updateLoops(dt, st) {
  if (!AU.ctx) return; const t = AU.ctx.currentTime, L = AU.loops; if (!L.wind) return;
  const set = (node, v, k = 0.15) => node.gain.setTargetAtTime(v, t, k);
  const paused = !!st.paused || AU.muted;
  set(L.wind.g, paused ? 0 : (st.fall ? 0.35 + st.speed * 0.006 : st.chute ? 0.12 : st.alt > 60 ? 0.08 : 0.0));
  L.wind.f.frequency.setTargetAtTime(st.fall ? 500 + st.speed * 12 : 600, t, 0.2);
  set(L.flap.g, !paused && st.chute ? 0.22 : 0);
  set(L.gas.g, paused ? 0 : (st.gas || 0) * 0.22, 0.3);
  set(L.amb.g, paused ? 0 : st.menu ? 0.05 : 0.09);
  set(L.plane.g, paused ? 0 : (st.plane || 0) * 0.55, 0.3); L.plane.f.frequency.setTargetAtTime(300 + (st.plane || 0) * 500, t, 0.3);
  // heartbeat when badly hurt or downed: faster and louder the closer to death
  AU.hbT = (AU.hbT || 0) - dt;
  if (!paused && st.low > 0 && AU.hbT <= 0) { const k = Math.min(1, st.low); AU.hbT = 0.95 - k * 0.35; tone(t, 62, 0.13, "sine", 0.32 * k + 0.1, AU.sfx, 44, 0.01); tone(t + 0.19, 58, 0.11, "sine", 0.22 * k + 0.06, AU.sfx, 42, 0.01); }
  // vehicle engine & tire skid loops
  const vehSpd = !paused && !st.menu && st.vehSpeed > 0 ? st.vehSpeed : 0;
  if (L.eng) {
    const engGain = vehSpd > 0 ? Math.min(0.28, 0.08 + vehSpd * 0.0065 + (st.vehBoost ? 0.06 : 0)) : 0;
    const engFreq = vehSpd > 0 ? 44 + Math.min(1.8, vehSpd / 20) * 48 + (st.vehBoost ? 22 : 0) : 44;
    const engCut = vehSpd > 0 ? 220 + Math.min(1.5, vehSpd / 22) * 380 + (st.vehBoost ? 220 : 0) : 220;
    set(L.eng.g, engGain, 0.08);
    L.eng.o1.frequency.setTargetAtTime(engFreq, t, 0.08);
    L.eng.o2.frequency.setTargetAtTime(engFreq * 2, t, 0.08);
    L.eng.f.frequency.setTargetAtTime(engCut, t, 0.1);
  }
  // boat engine: own boat (st.boatSpeed) or the nearest running one (st.boatNear 0..1 proximity)
  if (L.boat) {
    const bs = paused || st.menu ? 0 : (st.boatSpeed || 0), near = paused || st.menu ? 0 : (st.boatNear || 0);
    const on = near > 0.01;
    set(L.boat.g, on ? Math.min(0.24, (0.07 + bs * 0.006) * near) : 0, 0.1);
    const bf = 62 + Math.min(1.6, bs / 16) * 60;
    L.boat.b1.frequency.setTargetAtTime(bf, t, 0.1); L.boat.b2.frequency.setTargetAtTime(bf * 2.02, t, 0.1);
    L.boat.lfo.frequency.setTargetAtTime(14 + bs * 0.9, t, 0.1);
    L.boat.f.frequency.setTargetAtTime(320 + bs * 28, t, 0.15);
    set(L.wash.g, on ? Math.min(0.2, 0.03 + bs * 0.007) * near : 0, 0.2);
    L.wash.f.frequency.setTargetAtTime(500 + bs * 40, t, 0.2);
  }
  if (L.skid) {
    const skidAmt = vehSpd > 0 && st.vehSkid ? (typeof st.vehSkid === "number" ? Math.max(0, Math.min(1, st.vehSkid)) : 1) : 0;
    set(L.skid.g, skidAmt * 0.2, 0.06);
    L.skid.f.frequency.setTargetAtTime(1100 + skidAmt * 550, t, 0.08);
  }
  // birds when calm and on the ground
  AU.birdT -= dt;
  if (!paused && AU.birdT <= 0 && st.calm) { AU.birdT = 4 + Math.random() * 8; const b = t, f = 2200 + Math.random() * 1600; for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) tone(b + i * 0.11, f * (1 + (i % 2) * 0.12), 0.07, "sine", 0.025, AU.sfx, f * 0.8); }
}

// ---------------------------------------------------------------------------------------------
// music: a tense procedural bed that ramps with the gas stage; Brine FM lobby radio
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export function musicStart() {
  if (!AU.ctx || AU.music) return; const c = AU.ctx;
  const g = c.createGain(); g.gain.value = 0; g.connect(AU.mus);
  const fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 600; fl.connect(g);
  const drones = [];
  for (const [m, det] of [[38, -5], [38, 5], [45, 0], [50, -3]]) { const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = mtof(m); o.detune.value = det; const og = c.createGain(); og.gain.value = 0.09; o.connect(og); og.connect(fl); o.start(); drones.push(o); }
  AU.music = { g, fl, drones, next: c.currentTime + 0.2, step: 0, intensity: 0 };
  g.gain.setTargetAtTime(0.5, c.currentTime, 2);
}
export function musicStop() { if (!AU.music) return; const m = AU.music; AU.music = null; m.g.gain.setTargetAtTime(0, AU.ctx.currentTime, 0.8); setTimeout(() => { for (const o of m.drones) try { o.stop(); } catch (e) { /* */ } }, 4000); }
export function musicUpdate(intensity) {
  const m = AU.music; if (!m || !AU.ctx) return; const c = AU.ctx;
  m.intensity += (intensity - m.intensity) * 0.02;
  m.fl.frequency.setTargetAtTime(400 + m.intensity * 1600, c.currentTime, 0.5);
  const bpm = 84 + m.intensity * 44, spb = 60 / bpm / 2;
  while (m.next < c.currentTime + 0.25) {
    const t = m.next, s = m.step++ % 16;
    if (s % 4 === 0) tone(t, 55, 0.35, "sine", 0.35 + m.intensity * 0.3, AU.mus, 38);
    if (m.intensity > 0.35 && s % 2 === 1) nhit(t, 0.04, 0.05 + m.intensity * 0.06, "highpass", 7000, AU.mus);
    if (s === 0 || s === 6 || s === 10) tone(t, mtof(62 + (m.intensity > 0.6 ? 1 : 0)), spb * 1.8, "triangle", 0.03 + m.intensity * 0.03, AU.mus);
    if (m.intensity > 0.6 && s % 4 === 2) tone(t, mtof(74), spb, "square", 0.015, AU.mus);
    m.next += spb;
  }
}
export function radioStart() {
  if (!AU.ctx || AU.radio) return; const c = AU.ctx;
  const g = c.createGain(); g.gain.value = 0; const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1400; bp.Q.value = 0.5; bp.connect(g); g.connect(AU.mus);
  g.gain.setTargetAtTime(0.9, c.currentTime, 0.5);
  AU.radio = { g, bp, next: c.currentTime + 0.1, step: 0 };
}
export function radioStop() { if (!AU.radio) return; const r = AU.radio; AU.radio = null; r.g.gain.setTargetAtTime(0, AU.ctx.currentTime, 0.3); }
export function radioUpdate() {
  const r = AU.radio; if (!r || !AU.ctx) return; const c = AU.ctx, spb = 60 / 96 / 2;
  const prog = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]];
  while (r.next < c.currentTime + 0.25) {
    const t = r.next, s = r.step++, bar = Math.floor(s / 8) % 4, k = s % 8;
    if (k === 0 || k === 4) tone(t, 60, 0.25, "sine", 0.5, r.bp, 40);
    if (k === 2 || k === 6) nhit(t, 0.12, 0.25, "bandpass", 1800, r.bp);
    if (k % 2 === 1) nhit(t, 0.03, 0.08, "highpass", 6000, r.bp);
    if (k === 0) for (const n of prog[bar]) tone(t, mtof(n), spb * 7, "triangle", 0.06, r.bp, null, 0.02);
    if (k === 3 || k === 7) tone(t, mtof(prog[bar][(s >> 1) % 3] + 12), spb * 0.9, "square", 0.025, r.bp);
    if (k === 0) tone(t, mtof(prog[bar][0] - 24), spb * 3, "sawtooth", 0.09, r.bp);
    r.next += spb;
  }
}
