"use strict";
// The game, the mixer and the download all play the same eight-bar performance.
const DillyScore = (() => {
  const rate = 24000,
    tau = Math.PI * 2;
  const voices = ["Drums", "Bass", "Chords", "Lead"];
  const styles = ["Synthwave", "Ambient", "Industrial"];
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  function generate({ music, bpm, style }) {
    const beat = (rate * 60) / bpm,
      size = Math.round(32 * beat);
    const parts = voices.map(() => new Float32Array(size));
    const [drums, bass, pad, lead] = parts;
    const root = [36, 38, 40, 41, 43][music % 5];
    const changes = [
      [0, -4, 3, -2],
      [0, 3, -2, -4],
      [0, -2, -4, -5],
      [-4, 0, -2, 3],
    ][(music >>> 3) % 4];
    const pattern = [
      [0, 1, 2, 3, 4, 3, 2, 1],
      [0, 2, 1, 3, 2, 4, 3, 1],
      [2, 0, 1, 4, 3, 1, 2, 3],
    ][(music >>> 6) % 3];
    const soft = style === 1,
      hard = style === 2;
    let state = music || 1;
    function note(track, start, beats, midi, level) {
      const from = Math.round(beat * start);
      const length = Math.round(beat * beats),
        step = (hz(midi) * tau) / rate;
      const attack = track === pad ? 0.23 : 0.006;
      for (let i = 0; i < length; i++) {
        const t = i / rate,
          p = i * step,
          u = i / length;
        const fade = Math.min(1, t / attack, (1 - u) * 6);
        let wave;
        if (track === pad) wave = (Math.sin(p) + Math.sin(p * 1.004) + 0.4 * Math.sin(2 * p)) * 0.42;
        else if (track === bass)
          wave = (Math.sin(p) + 0.4 * Math.sin(2 * p) + 0.22 * Math.sin(3 * p)) * Math.exp(-u * 1.7);
        else
          wave =
            (Math.sin(p + Math.sin(p * 2) * (hard ? 2 : 0.6) * Math.exp(-8 * t)) + 0.23 * Math.sin(3 * p)) *
            Math.exp(-4 * u);
        track[(from + i) % size] += wave * level * fade;
      }
    }
    function drum(start, kind) {
      const offset = Math.round(beat * start);
      const length = [0.35, 0.2, 0.075][kind] * rate;
      let last = 0;
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const noise = state / 2147483648 - 1;
        const hit =
          kind === 0
            ? 0.58 * Math.sin(tau * (47 * t + 2.3 * (1 - Math.exp(-40 * t)))) * Math.exp(-12 * t)
            : kind === 1
              ? (0.28 * noise + 0.16 * Math.sin(tau * 177 * t)) * Math.exp(-22 * t)
              : 0.1 * (noise - last) * Math.exp(-57 * t);
        drums[(offset + i) % size] += hit * (soft ? 0.42 : 1);
        last = noise;
      }
    }
    for (let bar = 0; bar < 8; bar++) {
      const pitch = changes[bar % 4],
        low = root + pitch;
      const third = [0, -5].includes(pitch) ? 3 : 4;
      const chord = [0, third, 7, 12, third + 12];
      for (const key of chord.slice(0, 4)) note(pad, bar * 4, 4.3, low + 12 + key, 0.081);
      for (let n = 0; n < 8; n++) {
        const time = bar * 4 + n / 2;
        if (n % 2 === 0 && (!soft || n % 4 === 0)) drum(time, 0);
        if (n % 4 === 2 && !soft) drum(time, 1);
        if (n % 2 === 1) drum(time, 2);
        if (hard) drum(time + 0.25, 2);
        if (n % 2 === 0 || !soft) note(bass, time, soft ? 1.12 : 0.48, low + (n === 7 ? 12 : 0), 0.24);
        const key = pattern[(n + (bar > 3 ? 2 : 0)) % 8];
        if (!soft || n % 2 === 0) note(lead, time, soft ? 1.85 : 0.86, low + 24 + chord[key], 0.146);
        if (hard && n % 2 === 1) note(lead, time + 0.25, 0.36, low + 36 + chord[key % 3], 0.074);
      }
    }
    const dry = lead.slice();
    for (const [delay, gain] of [
      [0.75, 0.34],
      [1.5, 0.14],
      [2.25, 0.07],
    ]) {
      const offset = size - Math.round(delay * beat);
      for (let i = 0; i < size; i++) lead[i] += gain * dry[(i + offset) % size];
    }
    return parts;
  }
  function mix(parts, mask) {
    const out = new Float32Array(parts[0].length);
    parts.forEach((part, k) => {
      if (mask & (1 << k)) for (let i = 0; i < out.length; i++) out[i] += part[i];
    });
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(1.15 * out[i]) * 0.94;
    return out;
  }
  function wav(audio) {
    const bytes = new ArrayBuffer(44 + audio.length * 2),
      view = new DataView(bytes);
    const text = (pos, str) => [...str].forEach((ch, i) => view.setUint8(pos + i, ch.charCodeAt(0)));
    const word = (pos, x) => view.setUint16(pos, x, true);
    const dword = (pos, x) => view.setUint32(pos, x, true);
    text(0, "RIFF");
    dword(4, bytes.byteLength - 8);
    text(8, "WAVEfmt ");
    dword(16, 16);
    word(20, 1);
    word(22, 1);
    dword(24, rate);
    dword(28, rate * 2);
    word(32, 2);
    word(34, 16);
    text(36, "data");
    dword(40, bytes.byteLength - 44);
    audio.forEach((v, i) => view.setInt16(44 + i * 2, Math.round(v * 32767), true));
    return new Blob([bytes], { type: "audio/wav" });
  }

  // Create audio resources only inside an explicit playback or export gesture.
  function player() {
    let context, source, volume, parts, pcm, signature, mixMask;
    function samples(settings) {
      const key = [settings.music, settings.style, settings.bpm].join("-");
      if (key !== signature) {
        parts = generate(settings);
        signature = key;
        pcm = null;
      }
      if (!pcm || mixMask !== settings.mask) {
        mixMask = settings.mask;
        pcm = mix(parts, mixMask);
      }
      return pcm;
    }
    function stop() {
      if (source) {
        source.stop();
        source.disconnect();
        source = null;
      }
    }
    function start(settings, offset = 0, speed = 1) {
      stop();
      context ??= new AudioContext();
      context.resume().catch(() => {});
      const pcm = samples(settings);
      const buffer = context.createBuffer(1, pcm.length, rate);
      buffer.copyToChannel(pcm, 0);
      source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = speed;
      source.loop = true;
      volume ??= context.createGain();
      volume.gain.value = 0.7;
      source.connect(volume);
      volume.connect(context.destination);
      source.start(0, offset % buffer.duration);
    }
    return {
      samples,
      start,
      stop,
      close() {
        stop();
        context?.close();
      },
    };
  }
  return { rate, styles, voices, wav, player };
})();
