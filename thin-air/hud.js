// THIN AIR - hud.js : DOM + CSS heads-up display and menu screens. High contrast, readable on bright snow, touch friendly.
//
// API (contract): createHud(root) -> { update(h, dt), show(screen, data), hide(screen), toast(text, kind), setLayout(mobile) }
//   h: { alt, o2 (true), o2Shown (gauge value, may lie when hypoxic), o2Flow, stamina, hypoxia, team[{id,name,color,alt,o2,status,dist,isLocal}],
//        ropeTension, section, nextCamp{name,alt,dist}, objective, pings[{sx,sy,kind,who}] (sx/sy are pixels, or 0..1 fractions),
//        prompts[{key,text}], warnings[] (strings or {text,kind}), timer (seconds left to turnaround, or {label,secs}) }
//   screens: 'title' 'setup' 'pause' 'camp' 'fell' 'summit' 'settings'.  Every screen reports through  data.onAction(name, payload)  and/or hud.onAction.
//     title   actions: start, settings                       data: { canContinue }
//     setup   actions: start {suit, team, difficulty, section}, back          data: { suit, team, difficulty, section, onAction }
//     pause   actions: resume, settings, quit
//     camp    actions: continue, rest                         data: { name, alt, lines:[[label,value]], actions:[{id,label}] }
//     fell    actions: retry                                  data: { camp, lost (metres), lines }       ("slid back to camp", no gore)
//     summit  actions: again, menu                            data: { stats:[[label,value]], rating }
//     settings actions: setting {key,value}, back             data: { settings:{ volume, music, fx, reduced, mobile, ... }, onAction }
// Extras: hud.root, hud.settings (live copy, persisted to localStorage when available), hud.onAction (global handler), hud.isMobile,
//   hud.visible(screen), hud.setVisible(bool) (hide HUD layer, e.g. for photo mode), hud.dispose().
import { SUIT_PRESETS } from './look.js?v=20261211164850';

const SECTIONS = ['Base Camp', 'The Shattered Icefall', 'The Ink Couloir', 'The Windback Shoulder', 'The Serac Gate', 'The Summit Ridge'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtAlt = (a) => Math.round(a).toLocaleString('en-US');
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60), r = s % 60; return `${m}:${String(r).padStart(2, '0')}`; };

const CSS = `
.tah{position:absolute;inset:0;overflow:hidden;font:600 15px/1.25 "Segoe UI",system-ui,-apple-system,sans-serif;color:#f4f8ff;pointer-events:none;user-select:none;-webkit-user-select:none;--ink:#07102b;--panel:rgba(7,16,43,.84);--edge:rgba(190,215,255,.34);--accent:#ff8a3d;--ice:#7be8ff;--warn:#ffd21f;--bad:#ff5d5d;--ok:#8dff9a}
.tah *{box-sizing:border-box}
.tah .p{background:var(--panel);border:1px solid var(--edge);border-radius:14px;box-shadow:0 2px 0 rgba(0,0,0,.35),0 8px 24px rgba(0,0,0,.28);backdrop-filter:blur(4px)}
.tah .num{font-variant-numeric:tabular-nums;font-feature-settings:"tnum"}
.tah .lbl{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#a9c2f0;font-weight:700}
.tah .alt{position:absolute;left:16px;top:16px;padding:10px 16px 10px 14px;min-width:178px}
.tah .alt b{display:block;font-size:34px;line-height:1;letter-spacing:-.01em;text-shadow:0 2px 0 rgba(0,0,0,.4)}
.tah .alt small{font-size:13px;color:var(--ice)}
.tah .alt .sec{margin-top:4px;font-size:12px;color:#d6e4ff}
.tah .goal{position:absolute;left:50%;top:16px;transform:translateX(-50%);padding:8px 16px;text-align:center;max-width:46vw}
.tah .goal .obj{font-size:15px}.tah .goal .nc{font-size:12px;color:var(--ice);margin-top:2px}
.tah .timer{position:absolute;right:16px;top:16px;padding:8px 14px;text-align:center}.tah .timer b{font-size:26px;display:block;line-height:1}
.tah .timer.low b{color:var(--bad);animation:tah-blink 1s steps(2) infinite}
.tah .o2{position:absolute;left:16px;bottom:16px;padding:10px 14px 12px;width:196px}
.tah .gauge{position:relative;width:132px;height:84px;margin:2px auto 14px}
.tah .gauge svg{width:132px;height:84px;display:block;overflow:visible}
.tah .gauge .v{position:absolute;left:0;right:0;bottom:-18px;text-align:center;font-size:24px;line-height:1;font-weight:800}
.tah .o2.lying .v,.tah .o2.lying .needle{animation:tah-glitch .9s steps(6) infinite}
.tah .o2.low .v{color:var(--bad)}
.tah .bar{height:9px;border-radius:5px;background:rgba(255,255,255,.16);overflow:hidden;margin-top:3px}.tah .bar i{display:block;height:100%;border-radius:5px;background:var(--ice)}
.tah .row{display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-top:8px;color:#d6e4ff}
.tah .team{position:absolute;right:16px;top:86px;padding:10px 12px;width:236px}
.tah .mate{position:relative;display:grid;grid-template-columns:14px 1fr auto;gap:2px 8px;align-items:center;padding:5px 0}
.tah .mate .dot{width:14px;height:14px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.5)}
.tah .mate.me .nm{color:#fff}.tah .mate .nm{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tah .mate .st{font-size:11px;color:#a9c2f0;grid-column:2/4}.tah .mate .st.bad{color:var(--bad)}.tah .mate .st.warn{color:var(--warn)}
.tah .mate .mb{grid-column:2/4;height:5px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden}.tah .mate .mb i{display:block;height:100%;background:var(--ok)}
.tah .rope{height:12px;margin:0 0 0 6px;width:2px;background:var(--rc,#ff8a3d);box-shadow:0 0 6px var(--rc,#ff8a3d)}
.tah .prompts{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);display:flex;gap:10px;flex-wrap:wrap;justify-content:center;max-width:56vw}
.tah .prompt{padding:7px 12px;border-radius:12px}.tah kbd{display:inline-block;min-width:26px;padding:2px 7px;margin-right:7px;text-align:center;border-radius:6px;background:#f4f8ff;color:#07102b;font:800 13px system-ui;box-shadow:0 2px 0 #7f93c4}
.tah .youtag{font-size:9px;font-weight:800;letter-spacing:.08em;background:var(--ice);color:#07102b;border-radius:4px;padding:1px 4px;vertical-align:2px}.tah .stack{position:absolute;left:50%;top:84px;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;max-width:60vw}.tah .warns,.tah .toasts{position:static;transform:none;display:flex;flex-direction:column;gap:6px;align-items:center}.tah .toasts>:first-child:not(:only-child){opacity:.55}
.tah .warn{padding:7px 16px;border-radius:10px;background:rgba(60,12,12,.9);border:1px solid #ff8a8a;color:#fff;font-weight:800;letter-spacing:.03em}.tah .warn.amber{background:rgba(66,48,0,.92);border-color:var(--warn)}
.tah .ping{position:absolute;width:0;height:0}.tah .ping i{position:absolute;left:-14px;top:-14px;width:28px;height:28px;border:3px solid var(--accent);border-radius:50%;background:rgba(7,16,43,.55);animation:tah-ping 1.6s ease-out infinite}
.tah .ping span{position:absolute;left:18px;top:-9px;white-space:nowrap;padding:2px 8px;border-radius:8px;background:var(--panel);font-size:12px;border:1px solid var(--edge)}
.tah .toasts{}
.tah .toast{padding:8px 16px;border-radius:12px;background:var(--panel);border:1px solid var(--edge);animation:tah-toast 3.2s ease forwards}.tah .toast.good{border-color:var(--ok)}.tah .toast.bad{border-color:var(--bad)}.tah .toast.warn{border-color:var(--warn)}
.tah .scr{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 30%,rgba(18,40,100,.66),rgba(3,6,20,.9));pointer-events:auto;overflow:auto;padding:20px}
.tah .card{width:min(720px,100%);padding:26px 28px;text-align:center}.tah .card h2{margin:0 0 6px;font-size:30px;letter-spacing:.01em}.tah .card p{margin:6px 0;color:#d6e4ff}
.tah .btn{pointer-events:auto;cursor:pointer;display:inline-block;min-height:48px;min-width:150px;margin:6px;padding:12px 22px;border-radius:12px;border:2px solid #fff;background:var(--accent);color:#1a0b00;font:800 16px system-ui;letter-spacing:.04em;text-transform:uppercase;box-shadow:0 4px 0 #8d3b00}
.tah .btn:active{transform:translateY(3px);box-shadow:0 1px 0 #8d3b00}.tah .btn.sec{background:#e9f1ff;color:#07102b;box-shadow:0 4px 0 #6f84b8}.tah .btn:focus-visible{outline:3px solid var(--ice)}
.tah .title svg{width:min(560px,86vw);height:auto;filter:drop-shadow(0 4px 0 rgba(0,0,0,.45))}.tah .tag{font-size:18px;letter-spacing:.3em;text-transform:uppercase;color:var(--ice);margin:4px 0 22px}
.tah .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:10px 0;text-align:left}
.tah .suit{pointer-events:auto;cursor:pointer;padding:8px;border-radius:12px;border:2px solid var(--edge);background:rgba(255,255,255,.06);min-height:70px}.tah .suit.on{border-color:var(--accent);background:rgba(255,138,61,.18)}
.tah .suit .sw{display:flex;height:18px;border-radius:6px;overflow:hidden;margin-bottom:5px;border:1px solid rgba(0,0,0,.5)}.tah .suit .sw i{flex:1}.tah .suit b{font-size:13px;display:block}.tah .suit small{display:block;font-size:11px;color:#b9cdf5;line-height:1.25;margin-top:2px}
.tah .seg{display:inline-flex;margin:4px}.tah .seg .btn{margin:0;min-width:52px;border-radius:0;box-shadow:none;background:#e9f1ff;color:#07102b;border-width:2px;padding:8px 14px}.tah .seg .btn:first-child{border-radius:10px 0 0 10px}.tah .seg .btn:last-child{border-radius:0 10px 10px 0}.tah .seg .btn.on{background:var(--accent);color:#1a0b00}
.tah .stats{display:grid;grid-template-columns:1fr 1fr;gap:6px 22px;margin:14px auto;max-width:420px;text-align:left}.tah .stats div{display:flex;justify-content:space-between;border-bottom:1px solid var(--edge);padding:4px 0}.tah .stats b{color:var(--ice)}
.tah .set{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:10px 0;border-bottom:1px solid var(--edge);text-align:left}.tah .set input[type=range]{width:200px;height:32px;pointer-events:auto;accent-color:#ff8a3d}
.tah .tg{pointer-events:auto;cursor:pointer;width:62px;height:34px;border-radius:17px;background:#4a5b8c;border:2px solid #fff;position:relative}.tah .tg::after{content:"";position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:left .15s}.tah .tg.on{background:var(--accent)}.tah .tg.on::after{left:31px}
.tah .rate{font-size:40px;letter-spacing:.2em;color:var(--warn)}
.tah.mobile{font-size:14px}.tah.mobile .alt{left:8px;top:8px;min-width:0;padding:6px 10px}.tah.mobile .alt b{font-size:24px}.tah.mobile .alt .sec{display:none}
.tah.mobile .goal{top:8px;left:auto;right:8px;transform:none;max-width:44vw;padding:6px 10px;text-align:right}.tah.mobile .goal .obj{font-size:12px}
.tah.mobile .timer{right:8px;top:76px;padding:4px 10px}.tah.mobile .timer b{font-size:18px}
.tah.mobile .team{right:auto;left:8px;top:88px;width:150px;padding:6px 8px;font-size:12px}.tah.mobile .team .st,.tah.mobile .team .mb{display:none}
.tah.mobile .o2{left:8px;bottom:8px;width:150px;padding:6px 8px}.tah.mobile .gauge{transform:scale(.78);transform-origin:top center;height:84px;margin-bottom:-12px}
.tah.mobile .prompts{left:auto;right:8px;transform:none;bottom:12px;max-width:52vw;justify-content:flex-end}.tah.mobile .stack{left:auto;right:8px;transform:none;top:132px;align-items:flex-end;max-width:56vw}.tah.mobile .warns,.tah.mobile .toasts{align-items:flex-end}
.tah.mobile .card{padding:16px 14px}.tah.mobile .card h2{font-size:24px}.tah.mobile .btn{min-height:54px;min-width:44%}.tah.mobile .seg .btn{min-width:0;min-height:44px;padding:8px 10px;flex:1}.tah.mobile .seg{display:flex;margin:4px 0}.tah.mobile .grid{grid-template-columns:repeat(2,1fr)}.tah.mobile .set{flex-wrap:wrap}.tah.mobile .set input[type=range]{width:100%}
@keyframes tah-ping{0%{transform:scale(.5);opacity:1}100%{transform:scale(1.7);opacity:0}}
@keyframes tah-toast{0%{opacity:0;transform:translateY(-8px)}10%,80%{opacity:1;transform:none}100%{opacity:0}}
@keyframes tah-blink{50%{opacity:.3}}
@keyframes tah-glitch{0%{transform:translate(0,0)}20%{transform:translate(2px,-1px);opacity:.7}40%{transform:translate(-2px,1px)}60%{opacity:1}80%{transform:translate(1px,2px);opacity:.8}100%{transform:none}}
@media (prefers-reduced-motion:reduce){.tah *{animation-duration:.01s!important}}
`;

const WORDMARK = (() => {
  const L = {
    T: 'M6 12H54M30 12V92', H: 'M8 12V92M52 12V92M8 52H52', I: 'M30 12V92', N: 'M8 92V12L52 92V12',
    A: 'M6 92L30 14L54 92', R: 'M8 92V12H36Q54 12 54 31Q54 50 36 52H8M34 52L54 92'
  };
  const word = 'THINAIR'; let x = 0, out = '';
  [...word].forEach((ch, i) => { if (i === 4) x += 22; out += `<path d="${L[ch]}" transform="translate(${x} 0)"/>`; x += 66; });
  return `<svg viewBox="0 -8 ${x + 6} 126" role="img" aria-label="THIN AIR"><defs><linearGradient id="taw" gradientUnits="userSpaceOnUse" x1="0" y1="6" x2="0" y2="98"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#7be8ff"/></linearGradient></defs>
    <g fill="none" stroke="url(#taw)" stroke-width="13" stroke-linecap="round" stroke-linejoin="round">${out}</g>
    <path d="M${3 + 66 * 4 + 22} 108H${x - 6}" stroke="#ff8a3d" stroke-width="7" stroke-linecap="round"/><path d="M6 108H${66 * 4 + 14}" stroke="#ff8a3d" stroke-width="7" stroke-linecap="round" opacity=".0"/>
    <path d="M${66 * 4 + 22 + 30} 4l7 12h-14z" fill="#ffd21f"/></svg>`;
})();

export function createHud(root) {
  if (!document.getElementById('ta-hud-style')) { const st = document.createElement('style'); st.id = 'ta-hud-style'; st.textContent = CSS; document.head.appendChild(st); }
  const el = document.createElement('div'); el.className = 'tah'; root.appendChild(el);
  el.innerHTML = `
  <div class="layer" data-l="hud">
   <div class="alt p"><span class="lbl">Altitude</span><b class="num" data-k="alt">5,100</b><small>metres</small><div class="sec" data-k="sec"></div></div>
   <div class="goal p"><div class="obj" data-k="obj"></div><div class="nc num" data-k="nc"></div></div>
   <div class="timer p" data-k="timerBox" hidden><span class="lbl" data-k="timerLbl">Turnaround</span><b class="num" data-k="timer">0:00</b></div>
   <div class="o2 p" data-k="o2box"><span class="lbl">Oxygen</span>
     <div class="gauge"><svg viewBox="0 0 132 84"><path d="M12 74A54 54 0 0 1 120 74" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="12" stroke-linecap="round"/><path data-k="arc" d="M12 74A54 54 0 0 1 120 74" fill="none" stroke="#7be8ff" stroke-width="12" stroke-linecap="round" stroke-dasharray="170" stroke-dashoffset="0"/><g class="needle" data-k="needle" transform="rotate(-90 66 74)"><path d="M66 74L66 28" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="66" cy="74" r="5" fill="#fff"/></g></svg><div class="v num" data-k="o2v">100%</div></div>
     <div class="row"><span>Flow</span><span class="num" data-k="flowv"></span></div><div class="bar"><i data-k="flow"></i></div>
     <div class="row"><span>Stamina</span><span class="num" data-k="stav"></span></div><div class="bar"><i data-k="sta" style="background:#8dff9a"></i></div></div>
   <div class="team p" data-k="team"></div>
   <div class="stack"><div class="warns" data-k="warns"></div><div class="toasts" data-k="toasts"></div></div><div class="prompts" data-k="prompts"></div><div data-k="pings"></div>
  </div>
  <div class="layer" data-l="screens"></div>`;
  const $ = (k) => el.querySelector(`[data-k="${k}"]`);
  const K = {}; ['alt', 'sec', 'obj', 'nc', 'timerBox', 'timer', 'timerLbl', 'o2box', 'arc', 'needle', 'o2v', 'flow', 'flowv', 'sta', 'stav', 'team', 'warns', 'prompts', 'toasts', 'pings'].forEach((k) => { K[k] = $(k); });
  const hudLayer = el.querySelector('[data-l="hud"]'), scrLayer = el.querySelector('[data-l="screens"]');
  const cache = {}; const set = (k, node, v, prop = 'textContent') => { if (cache[k] !== v) { cache[k] = v; node[prop] = v; } };
  const api = { root: el, onAction: null, isMobile: false, settings: { volume: 0.85, music: 0.6, fx: 1, reduced: false, mobile: false, shake: true, subtitles: true } };
  try { Object.assign(api.settings, JSON.parse(localStorage.getItem('thinair.settings') || '{}')); } catch (e) { /* storage unavailable */ }
  let needle = 0, shown = 1, tAcc = 0;

  api.setLayout = (m) => { api.isMobile = !!m; el.classList.toggle('mobile', !!m); };
  api.setVisible = (b) => { hudLayer.style.display = b ? '' : 'none'; };

  api.update = (h, dt = 0.016) => {
    if (!h) return; tAcc += dt;
    set('alt', K.alt, fmtAlt(h.alt != null ? h.alt : 5100)); set('sec', K.sec, h.section || '');
    set('obj', K.obj, h.objective || ''); const nc = h.nextCamp;
    set('nc', K.nc, nc ? `Next: ${nc.name} · ${fmtAlt(nc.alt)} m · ${fmtAlt(nc.dist)} m to go` : '');
    // timer
    const T = h.timer; if (T == null) set('tb', K.timerBox, true, 'hidden'); else { const secs = typeof T === 'object' ? T.secs : T; set('tb', K.timerBox, false, 'hidden'); set('tl', K.timerLbl, typeof T === 'object' && T.label ? T.label : 'Turnaround'); set('tv', K.timer, fmtTime(secs)); K.timerBox.classList.toggle('low', secs < 600); }
    // O2 gauge: render o2Shown (which may lie); flicker when it differs from the truth
    const target = clamp(h.o2Shown != null ? h.o2Shown : (h.o2 != null ? h.o2 : 1), 0, 1); shown += (target - shown) * Math.min(1, dt * 6);
    const lying = h.o2 != null && h.o2Shown != null && Math.abs(h.o2Shown - h.o2) > 0.06 && (h.hypoxia || 0) > 0.4;
    K.arc.setAttribute('stroke-dashoffset', String(170 * (1 - shown)));
    K.arc.setAttribute('stroke', shown < 0.2 ? '#ff5d5d' : shown < 0.4 ? '#ffd21f' : '#7be8ff');
    K.needle.setAttribute('transform', `rotate(${-90 + shown * 180} 66 74)`);
    set('o2v', K.o2v, Math.round(shown * 100) + '%'); K.o2box.classList.toggle('lying', lying); K.o2box.classList.toggle('low', shown < 0.2);
    const fl = clamp(h.o2Flow || 0, 0, 1), sta = clamp(h.stamina != null ? h.stamina : 1, 0, 1);
    K.flow.style.width = (fl * 100).toFixed(0) + '%'; set('fv', K.flowv, (fl * 4).toFixed(1) + ' L/min'); K.sta.style.width = (sta * 100).toFixed(0) + '%'; set('sv', K.stav, Math.round(sta * 100) + '%');
    K.sta.style.background = sta < 0.25 ? '#ff5d5d' : '#8dff9a';
    // team + rope tension
    const team = h.team || []; const key = JSON.stringify(team.map((t) => [t.id, t.name, t.color, Math.round(t.alt), Math.round((t.o2 || 0) * 20), t.status, Math.round(t.dist || 0), t.isLocal])) + (Math.round((h.ropeTension || 0) * 10));
    if (cache.team !== key) {
      cache.team = key; const rt = clamp(h.ropeTension || 0, 0, 1); const rc = rt > 0.75 ? '#ff5d5d' : rt > 0.4 ? '#ffd21f' : '#8dff9a';
      K.team.innerHTML = `<span class="lbl">Rope team</span>` + team.map((t, i) => `${i ? `<div class="rope" style="--rc:${rc}"></div>` : ''}<div class="mate ${t.isLocal ? 'me' : ''}"><span class="dot" style="background:${hex(t.color)}"></span><span class="nm">${t.isLocal && /^you$/i.test(t.name) ? 'You' : esc(t.name) + (t.isLocal ? ' <span class="youtag">YOU</span>' : '')}</span><span class="num">${fmtAlt(t.alt)}</span><span class="st ${/fall|slip|down|bad/i.test(t.status || '') ? 'bad' : /tire|low|rest/i.test(t.status || '') ? 'warn' : ''}">${esc(t.status || 'climbing')}${t.dist != null && !t.isLocal ? ` · ${Math.round(t.dist)} m` : ''}</span><span class="mb"><i style="width:${clamp(t.o2 || 0, 0, 1) * 100}%;background:${(t.o2 || 0) < 0.2 ? '#ff5d5d' : '#8dff9a'}"></i></span></div>`).join('') + `<div class="row"><span>Rope tension</span><span class="num">${Math.round(rt * 100)}%</span></div><div class="bar"><i style="width:${rt * 100}%;background:${rc}"></i></div>`;
    }
    // warnings / prompts / pings
    const w = (h.warnings || []).map((x) => (typeof x === 'string' ? { text: x } : x)); const wk = JSON.stringify(w);
    if (cache.w !== wk) { cache.w = wk; K.warns.innerHTML = w.slice(0, 2).map((x) => `<div class="warn ${x.kind === 'amber' ? 'amber' : ''}">${esc(x.text)}</div>`).join(''); }
    const pk = JSON.stringify(h.prompts || []); if (cache.pr !== pk) { cache.pr = pk; K.prompts.innerHTML = (h.prompts || []).map((p) => `<div class="prompt p"><kbd>${esc(p.key)}</kbd>${esc(p.text)}</div>`).join(''); }
    const pings = h.pings || []; const W = el.clientWidth || 1, H = el.clientHeight || 1;
    const pgk = pings.map((p) => `${Math.round(p.sx)},${Math.round(p.sy)},${p.kind},${p.who}`).join('|');
    if (cache.pg !== pgk) { cache.pg = pgk; K.pings.innerHTML = pings.map((p) => { const x = p.sx <= 1.5 ? p.sx * W : p.sx, y = p.sy <= 1.5 ? p.sy * H : p.sy; return `<div class="ping" style="left:${x}px;top:${y}px"><i></i><span>${esc(p.who || '')} ${esc(p.kind || '')}</span></div>`; }).join(''); }
  };

  api.toast = (text, kind = '') => {
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = text; K.toasts.appendChild(t);
    while (K.toasts.children.length > 2) K.toasts.firstChild.remove(); setTimeout(() => t.remove(), 3300);
  };

  // ------------------------------------------------------------------ screens
  const screens = {};
  const fire = (data, name, payload) => { try { data && data.onAction && data.onAction(name, payload); api.onAction && api.onAction(name, payload); } catch (e) { console.error(e); } };
  const btn = (label, name, cls = '') => `<span class="btn ${cls}" role="button" tabindex="0" data-act="${name}">${esc(label)}</span>`;
  const seg = (name, opts, cur) => `<span class="seg" data-seg="${name}">${opts.map(([v, l]) => `<span class="btn ${String(cur) === String(v) ? 'on' : ''}" role="button" tabindex="0" data-v="${v}">${esc(l)}</span>`).join('')}</span>`;
  const tog = (key, on) => `<span class="tg ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" tabindex="0" data-tg="${key}"></span>`;
  const pct = (v) => Math.round(v * 100);

  const RENDER = {
    title: (d) => `<div class="card title p" style="background:transparent;border:0;box-shadow:none;backdrop-filter:none">${WORDMARK}<div class="tag">a Dilly Gaming climb</div>${btn(d.canContinue ? 'Continue' : 'Start climb', 'start')}${d.canContinue ? btn('New climb', 'new', 'sec') : ''}${btn('Settings', 'settings', 'sec')}<p style="font-size:12px;margin-top:18px;color:#a9c2f0">The Brinehorn · 8,540 m · roped to your team</p></div>`,
    setup: (d) => { const s = api._setup; return `<div class="card p"><h2>Pack your rope team</h2><p>Pick your down suit. Your teammates wear the rest.</p><div class="grid">${SUIT_PRESETS.map((p, i) => `<div class="suit ${s.suit === i ? 'on' : ''}" role="button" tabindex="0" data-suit="${i}"><div class="sw"><i style="background:${hex(p.suit)}"></i><i style="background:${hex(p.accent)}"></i><i style="background:${hex(p.helmet)}"></i><i style="background:${hex(p.pack)}"></i></div><b>${esc(p.name)}</b><small>${esc(p.personality)}</small></div>`).join('')}</div>
      <div><span class="lbl">Team size</span><br>${seg('team', [[0, 'Solo'], [1, '1'], [2, '2'], [3, '3']], s.team)}</div>
      <div><span class="lbl">Difficulty</span><br>${seg('difficulty', [['gentle', 'Gentle'], ['standard', 'Standard'], ['brutal', 'Brutal']], s.difficulty)}</div>
      <div><span class="lbl">Start at</span><br>${seg('section', SECTIONS.map((n, i) => [i, i === 0 ? 'Base' : 'C' + i]), s.section)}<p>${esc(SECTIONS[s.section])}</p></div>${btn('Back', 'back', 'sec')}${btn('Climb', 'go')}</div>`; },
    pause: () => `<div class="card p"><h2>Paused</h2><p>The mountain waits. Your rope team catches its breath.</p>${btn('Resume', 'resume')}${btn('Settings', 'settings', 'sec')}${btn('Back to camp', 'quit', 'sec')}</div>`,
    camp: (d) => `<div class="card p"><span class="lbl">Camp reached</span><h2>${esc(d.name || 'Camp')}</h2><p class="num" style="font-size:20px;color:var(--ice)">${d.alt != null ? fmtAlt(d.alt) + ' m' : ''}</p><div class="stats">${(d.lines || []).map(([a, b]) => `<div>${esc(a)}<b>${esc(b)}</b></div>`).join('')}</div>${(d.actions || [{ id: 'rest', label: 'Rest here' }, { id: 'continue', label: 'Keep climbing' }]).map((a, i) => btn(a.label, a.id, i ? '' : 'sec')).join('')}</div>`,
    fell: (d) => `<div class="card p"><span class="lbl">The rope held</span><h2>You slid back to camp</h2><p>${esc(d.text || 'A tumble, a puff of snow, and a long slide down. Everyone is in one piece. The mountain is still there.')}</p><div class="stats">${(d.lines || [['Camp', d.camp || 'Camp'], ['Altitude lost', (d.lost != null ? fmtAlt(d.lost) : '0') + ' m']]).map(([a, b]) => `<div>${esc(a)}<b>${esc(b)}</b></div>`).join('')}</div>${btn('Climb again', 'retry')}</div>`,
    summit: (d) => `<div class="card p"><span class="lbl">Summit</span><h2>The Brinehorn · 8,540 m</h2><div class="rate">${esc(d.rating || '★★★')}</div><div class="stats">${(d.stats || []).map(([a, b]) => `<div>${esc(a)}<b>${esc(b)}</b></div>`).join('')}</div>${btn('Climb again', 'again')}${btn('Main menu', 'menu', 'sec')}</div>`,
    settings: () => { const s = api.settings; return `<div class="card p"><h2>Settings</h2>
      <div class="set"><span>Master volume</span><input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-range="volume" aria-label="Master volume"></div>
      <div class="set"><span>Music</span><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-range="music" aria-label="Music"></div>
      <div class="set"><span>Hypoxia effects strength</span><input type="range" min="0" max="1" step="0.05" value="${s.fx}" data-range="fx" aria-label="Hypoxia effects"></div>
      <div class="set"><span>Reduced motion (no wobble or flashes)</span>${tog('reduced', s.reduced)}</div>
      <div class="set"><span>Camera shake</span>${tog('shake', s.shake)}</div>
      <div class="set"><span>Touch layout</span>${tog('mobile', s.mobile)}</div>
      <div class="set"><span>Callout subtitles</span>${tog('subtitles', s.subtitles)}</div>${btn('Done', 'back')}</div>`; }
  };

  function save() { try { localStorage.setItem('thinair.settings', JSON.stringify(api.settings)); } catch (e) { /* ignore */ } }
  function wire(name, node, data) {
    const act = (a) => {
      if (name === 'setup' && a === 'go') return fire(data, 'start', Object.assign({}, api._setup));
      if (name === 'title' && a === 'new') return fire(data, 'new');
      fire(data, a);
    };
    node.addEventListener('click', (e) => {
      const t = e.target.closest('[data-act],[data-suit],[data-v],[data-tg]'); if (!t || !node.contains(t)) return;
      if (t.dataset.act) { if (name === 'title' && t.dataset.act === 'start') { act('start'); return; } act(t.dataset.act); }
      else if (t.dataset.suit != null) { api._setup.suit = +t.dataset.suit; redraw(name, data); fire(data, 'suit', api._setup.suit); }
      else if (t.dataset.v != null) { const sg = t.closest('[data-seg]').dataset.seg; api._setup[sg] = isNaN(+t.dataset.v) ? t.dataset.v : +t.dataset.v; redraw(name, data); }
      else if (t.dataset.tg) { const k = t.dataset.tg; api.settings[k] = !api.settings[k]; if (k === 'mobile') api.setLayout(api.settings.mobile); save(); redraw(name, data); fire(data, 'setting', { key: k, value: api.settings[k] }); }
    });
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { const t = e.target.closest('[role=button],[role=switch]'); if (t) { e.preventDefault(); t.click(); } } });
    node.addEventListener('input', (e) => { const r = e.target.dataset && e.target.dataset.range; if (!r) return; api.settings[r] = +e.target.value; save(); fire(data, 'setting', { key: r, value: api.settings[r] }); });
  }
  function redraw(name, data) { const n = screens[name]; if (!n) return; const y = n.scrollTop; n.innerHTML = RENDER[name](data || {}); n.scrollTop = y; }
  api._setup = { suit: 0, team: 2, difficulty: 'standard', section: 0 };

  api.show = (name, data = {}) => {
    if (!RENDER[name]) return; api.hide(name);
    if (name === 'setup') Object.assign(api._setup, { suit: data.suit, team: data.team, difficulty: data.difficulty, section: data.section }, Object.fromEntries(Object.entries({ suit: data.suit, team: data.team, difficulty: data.difficulty, section: data.section }).filter(([, v]) => v == null)));
    if (name === 'setup') for (const k of Object.keys(api._setup)) if (api._setup[k] == null) api._setup[k] = { suit: 0, team: 2, difficulty: 'standard', section: 0 }[k];
    const n = document.createElement('div'); n.className = 'scr ' + name; n.innerHTML = RENDER[name](data); scrLayer.appendChild(n); screens[name] = n; wire(name, n, data);
    const f = n.querySelector('.btn,.suit'); if (f && !api.isMobile) f.focus({ preventScroll: true });
  };
  api.hide = (name) => { const n = screens[name]; if (n) { n.remove(); delete screens[name]; } };
  api.visible = (name) => !!screens[name];
  api.dispose = () => { el.remove(); };
  api.setLayout(api.settings.mobile);
  return api;
}
