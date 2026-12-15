// THIN AIR — game flow + persistence. DOM-free: storage is injected ({get(k), set(k,v)}).
// Screens: title -> setup -> climb (<-> pause/settings) -> camp -> climb ... -> summit; climb -> fell -> climb.

export const SAVE_KEY = "thinair.save.v1";
export const SETTINGS_KEY = "thinair.settings.v1";

export const DEFAULT_SETTINGS = {
  sens: 1, // mouse/stick sensitivity multiplier
  invert: false, // invert Y
  fov: 65,
  quality: "auto", // auto | high | low
  volume: 0.85,
  music: 0.65,
  hypoFx: 1, // hypoxia visual-effects intensity (accessibility) 0..1
  shake: true,
  firstPerson: false,
};

export const DEFAULT_CFG = { team: 2, position: "lead", difficulty: "normal", suit: 0, section: 0 };

export function memoryStorage() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v) };
}

export function createFlow(storage = memoryStorage()) {
  const read = (k, def) => {
    try {
      const s = storage.get(k);
      return s ? { ...def, ...JSON.parse(s) } : { ...def };
    } catch (e) {
      return { ...def };
    }
  };
  const write = (k, v) => {
    try { storage.set(k, JSON.stringify(v)); } catch (e) { /* private mode etc. */ }
  };
  const F = {
    screen: "title",
    prev: null,
    save: read(SAVE_KEY, { unlocked: 0, summits: 0, best: null, lastCfg: { ...DEFAULT_CFG }, history: [] }),
    settings: read(SETTINGS_KEY, DEFAULT_SETTINGS),
  };
  F.go = (screen) => { F.prev = F.screen; F.screen = screen; return screen; };
  F.persist = () => { write(SAVE_KEY, F.save); write(SETTINGS_KEY, F.settings); };
  /** A camp was reached: the section starting there is now unlocked (0..4). */
  F.unlock = (sectionIdx) => {
    if (sectionIdx > F.save.unlocked) { F.save.unlocked = Math.min(4, sectionIdx); F.persist(); }
  };
  F.setCfg = (cfg) => { F.save.lastCfg = { ...F.save.lastCfg, ...cfg }; F.persist(); };
  F.setSetting = (k, v) => { F.settings[k] = v; F.persist(); };
  F.recordSummit = (stats, cfg) => {
    F.save.summits++;
    const entry = { time: stats.time, falls: stats.falls, catches: stats.catches, difficulty: cfg.difficulty, date: Date.now() };
    F.save.history = [entry, ...(F.save.history || [])].slice(0, 10);
    if (!F.save.best || stats.time < F.save.best.time) F.save.best = entry;
    F.persist();
  };
  F.reset = () => { F.save = { unlocked: 0, summits: 0, best: null, lastCfg: { ...DEFAULT_CFG }, history: [] }; F.persist(); };
  return F;
}
