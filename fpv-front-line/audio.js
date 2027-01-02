import { focus } from "./world.mjs?v=1";
export function audio() {
  let ctx,
    mix,
    motor,
    gain,
    verb,
    last = 0;
  function start() {
    if (!window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      mix = ctx.createGain();
      mix.gain.value = 0;
      mix.connect(ctx.destination);
      motor = ctx.createOscillator();
      motor.type = "triangle";
      gain = ctx.createGain();
      gain.gain.value = 0;
      motor.connect(gain).connect(mix);
      motor.start();
      verb = ctx.createConvolver();
      const response = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const s = response.getChannelData(ch);
        for (let i = 0; i < s.length; i++) s[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / s.length, 4);
      }
      verb.buffer = response;
      const wet = ctx.createGain();
      wet.gain.value = 0.24;
      verb.connect(wet).connect(mix);
    }
    ctx.resume().catch(() => {});
    last = 0;
  }
  function mute(silent) {
    if (ctx) mix.gain.setTargetAtTime(silent ? 0 : 0.7, ctx.currentTime, 0.022);
  }
  function update(w, id) {
    if (!ctx) return;
    const a = focus(w, w.players[id]),
      time = ctx.currentTime;
    const listener = ctx.listener;
    if (listener.positionX) {
      listener.positionX.value = a.x;
      listener.positionY.value = a.y;
      listener.positionZ.value = a.z;
      listener.forwardX.value = Math.sin(a.yaw);
      listener.forwardZ.value = -Math.cos(a.yaw);
    }
    motor.frequency.setTargetAtTime((a.kind === "drone" ? 97 : 29) + Math.abs(a.speed) * 3.9, time, 0.075);
    gain.gain.setTargetAtTime(!a.hp || a.kind === "infantry" ? 0 : 0.047, time, 0.09);
    for (const e of w.events) {
      if (e.id <= last) continue;
      last = e.id;
      if (w.t - e.t > 0.4 || !["pulse", "lost", "hit", "wreck", "spark"].includes(e.type)) continue;
      const source = ctx.createOscillator(),
        g = ctx.createGain(),
        pan = ctx.createPanner();
      pan.refDistance = 6;
      pan.maxDistance = 95;
      pan.positionX.value = e.x;
      pan.positionY.value = e.y;
      pan.positionZ.value = e.z;
      const spark = e.type === "pulse" || e.type === "spark";
      source.type = spark ? "sine" : "triangle";
      source.frequency.value = spark ? 622 : 173;
      source.frequency.exponentialRampToValueAtTime(spark ? 78 : 24, time + (spark ? 0.12 : 0.46));
      g.gain.value = spark ? 0.23 : 0.81;
      g.gain.exponentialRampToValueAtTime(0.001, time + (spark ? 0.25 : 0.85));
      source.connect(g).connect(pan);
      pan.connect(mix);
      pan.connect(verb);
      source.start();
      source.stop(time + 1);
    }
  }
  return { start, mute, update };
}
