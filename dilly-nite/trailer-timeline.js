// DILLY NITE trailer - shared timing: tempo grid, section starts and the SFX cue list.
// trailer.js (visuals) and trailer-music.js (procedural score + SFX) both import this, so cuts, hits and drops stay in sync.
export const BPM = 128;
export const BEAT = 60 / BPM;          // 0.46875 s
export const BAR = BEAT * 4;           // 1.875 s
export const BARS = 38;
export const DURATION = BARS * BAR;    // 71.25 s
export const bar = (n) => n * BAR;
export const beat = (n) => n * BEAT;

// score sections, in bars
export const SECTIONS = [
  { id: "intro", a: 0, b: 4 },
  { id: "drop", a: 4, b: 10 },     // DROP IN
  { id: "loot", a: 10, b: 14 },    // LOOT UP
  { id: "build", a: 14, b: 18 },   // BUILD FAST
  { id: "fight", a: 18, b: 24 },   // OUTPLAY
  { id: "storm", a: 24, b: 28 },   // OUTLAST THE BRINE STORM (breakdown + riser)
  { id: "final", a: 28, b: 34 },   // LAST DILL STANDING
  { id: "end", a: 34, b: 38 }      // end card
];

// SFX cue list, filled by trailer.js while it declares its events (same absolute times as the picture).
// kinds: boom, whoosh, riser, hit, pop, chime, thunk, shot, rocket, blast, elim, sparkle, swing, land, win
export const SFX = [];
export const cue = (t, kind, vol = 1, o) => { SFX.push({ t, kind, vol, o }); };
