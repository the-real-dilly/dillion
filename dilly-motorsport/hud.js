// Dilly Motorsport - broadcast-style HUD. DOM + injected CSS, everything scoped under .dms-hud / dms- prefixes.
// createHud(rootEl) -> { update(raceState, playerCar, dt), show(name, data), hide(name), setLayout(mobile), toast(text, kind), onContinue }

const CSS = `
.dms-hud{--dms-a:#2eea8f;--dms-a2:#ffe14a;--dms-bg:rgba(7,18,24,.78);--dms-bg2:rgba(14,32,40,.86);--dms-line:rgba(120,255,200,.18);--dms-red:#ff3b4a;--dms-pur:#c77dff;
position:absolute;inset:0;overflow:hidden;pointer-events:none;color:#f3fbf7;font-family:"Segoe UI","Inter","Helvetica Neue",Arial,sans-serif;font-variant-numeric:tabular-nums;user-select:none;-webkit-user-select:none;text-shadow:0 1px 2px rgba(0,0,0,.45)}
.dms-hud *{box-sizing:border-box}
.dms-hud .dms-hide{display:none!important}
.dms-panel{background:linear-gradient(180deg,var(--dms-bg2),var(--dms-bg));border:1px solid var(--dms-line);border-radius:6px;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);box-shadow:0 6px 18px rgba(0,0,0,.35)}
.dms-lbl{font-size:10px;letter-spacing:.14em;text-transform:uppercase;opacity:.65;font-weight:600}
/* timing tower */
.dms-tower{position:absolute;left:12px;top:12px;width:238px}
.dms-tower-h{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:linear-gradient(90deg,var(--dms-a),#17b878);color:#032014;font-weight:800;font-size:11px;letter-spacing:.14em;text-transform:uppercase;border-radius:6px 6px 0 0;text-shadow:none;clip-path:polygon(0 0,100% 0,100% 100%,10px 100%,0 calc(100% - 0px))}
.dms-tower-rows{border-radius:0 0 6px 6px;overflow:hidden}
.dms-row{display:grid;grid-template-columns:26px 30px 1fr auto;align-items:center;height:25px;gap:6px;padding:0 8px 0 0;font-size:13px;font-weight:600;border-bottom:1px solid rgba(255,255,255,.05);transition:background .25s}
.dms-row.dms-me{background:linear-gradient(90deg,rgba(46,234,143,.38),rgba(46,234,143,.12));font-weight:800}
.dms-row.dms-sep{height:10px;grid-template-columns:1fr;text-align:center;font-size:9px;opacity:.5;line-height:10px;letter-spacing:.3em}
.dms-row .dms-p{text-align:center;background:rgba(255,255,255,.1);height:100%;line-height:25px;font-weight:800}
.dms-row.dms-p1 .dms-p{background:var(--dms-a2);color:#241c00;text-shadow:none}
.dms-row .dms-n{height:17px;line-height:17px;text-align:center;border-radius:3px;font-size:11px;font-weight:800;color:#06130d;text-shadow:none}
.dms-row .dms-nm{letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dms-row .dms-g{font-size:12px;opacity:.9;text-align:right;min-width:52px}
.dms-row.dms-out{opacity:.45}.dms-row .dms-tag{font-size:9px;background:#ffb020;color:#2a1700;padding:1px 4px;border-radius:2px;font-weight:800;text-shadow:none;margin-left:4px}
.dms-row.dms-fl .dms-g{color:var(--dms-pur)}
/* top right: position + laps + times */
.dms-info{position:absolute;right:12px;top:12px;width:228px}
.dms-posline{display:flex;align-items:stretch}
.dms-pos{flex:1;padding:6px 10px;display:flex;align-items:baseline;gap:6px}
.dms-pos b{font-size:34px;line-height:1;font-weight:900;color:var(--dms-a);text-shadow:0 0 14px rgba(46,234,143,.4)}
.dms-pos span{white-space:nowrap;font-size:15px;opacity:.7;font-weight:700}
.dms-lap{padding:6px 10px;border-left:1px solid var(--dms-line);text-align:right}
.dms-lap b{display:block;font-size:20px;font-weight:800}
.dms-times{padding:6px 10px 8px;display:grid;grid-template-columns:1fr 1fr;gap:3px 10px;border-top:1px solid var(--dms-line)}
.dms-times .dms-v{font-size:17px;font-weight:800}
.dms-delta{grid-column:1/3;display:flex;align-items:center;gap:8px;margin-top:2px}
.dms-delta .dms-dv{font-size:22px;font-weight:900;min-width:84px}
.dms-delta .dms-gauge{flex:1;height:8px;background:rgba(255,255,255,.12);position:relative;border-radius:4px;overflow:hidden}
.dms-gauge i{position:absolute;top:0;bottom:0;left:50%;width:0;background:var(--dms-a)}
.dms-gauge:after{content:"";position:absolute;left:50%;top:-1px;bottom:-1px;width:2px;background:#fff;opacity:.7}
.dms-gap{display:flex;justify-content:space-between;padding:5px 10px;font-size:11px;border-top:1px solid var(--dms-line);opacity:.9}
.dms-gap em{font-style:normal;font-weight:800}
.dms-up{color:var(--dms-red)}.dms-dn{color:var(--dms-a)}
/* speed block */
.dms-speed{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);width:min(430px,92vw);padding:8px 14px 10px;pointer-events:auto;cursor:pointer}
.dms-shift{display:flex;gap:4px;justify-content:center;margin-bottom:6px}
.dms-led{width:100%;max-width:22px;height:10px;border-radius:3px;background:rgba(255,255,255,.09);transition:background .06s,box-shadow .06s}
.dms-led.dms-on.dms-g{background:#2eea8f;box-shadow:0 0 8px #2eea8f}.dms-led.dms-on.dms-r{background:#ff3b4a;box-shadow:0 0 8px #ff3b4a}.dms-led.dms-on.dms-b{background:#46a8ff;box-shadow:0 0 10px #46a8ff}
.dms-flash .dms-led.dms-on{animation:dms-bl .1s steps(2) infinite}@keyframes dms-bl{50%{opacity:.15}}
.dms-spmain{display:flex;align-items:flex-end;justify-content:center;gap:18px}
.dms-gear{font-size:64px;line-height:.9;font-weight:900;width:62px;text-align:center;color:var(--dms-a2);text-shadow:0 0 16px rgba(255,225,74,.35)}
.dms-sp{font-size:68px;line-height:.9;font-weight:900;min-width:140px;text-align:right;letter-spacing:-.02em}
.dms-unit{font-size:14px;font-weight:700;opacity:.7;padding-bottom:6px;letter-spacing:.1em}
.dms-rev{display:flex;gap:2px;margin-top:8px;height:8px}.dms-rev i{flex:1;background:rgba(255,255,255,.09);border-radius:1px}.dms-rev i.dms-on{background:linear-gradient(180deg,#9dffd0,#2eea8f)}.dms-rev i.dms-on.dms-hi{background:linear-gradient(180deg,#ffd0d5,#ff3b4a)}.dms-rev i.dms-on.dms-mid{background:linear-gradient(180deg,#fff2a8,#ffd23b)}
.dms-rpmtxt{display:flex;justify-content:space-between;margin-top:3px}
/* minimap */
.dms-map{position:absolute;left:12px;bottom:14px;width:170px;height:170px;padding:4px}
.dms-map canvas{width:100%;height:100%;display:block}
/* status widgets */
.dms-stat{position:absolute;right:12px;bottom:14px;width:210px;padding:8px 10px;display:grid;grid-template-columns:78px 1fr;gap:8px 10px}
.dms-carsvg{width:78px;height:112px}
.dms-fuelwrap{display:flex;flex-direction:column;gap:6px;justify-content:center}
.dms-bar{height:10px;border-radius:5px;background:rgba(255,255,255,.12);overflow:hidden}.dms-bar i{display:block;height:100%;width:50%;background:linear-gradient(90deg,#2eea8f,#9dffd0);transition:width .3s}
.dms-pills{grid-column:1/3;display:flex;flex-wrap:wrap;gap:5px}
.dms-pill{font-size:10px;font-weight:800;letter-spacing:.1em;padding:3px 8px;border-radius:10px;background:rgba(255,255,255,.08);color:rgba(255,255,255,.4);text-shadow:none;border:1px solid rgba(255,255,255,.1)}
.dms-pill.dms-lit{color:#05140d;background:var(--dms-a);border-color:transparent;box-shadow:0 0 12px rgba(46,234,143,.55)}
.dms-pill.dms-boost.dms-lit{background:linear-gradient(90deg,#46a8ff,#9ddcff);box-shadow:0 0 14px rgba(70,168,255,.7)}
.dms-pill.dms-boost.dms-act{animation:dms-pulse .35s ease-in-out infinite alternate}
.dms-pill.dms-pit.dms-lit{background:#ffb020;box-shadow:0 0 12px rgba(255,176,32,.6)}
.dms-pill.dms-dmg.dms-lit{background:var(--dms-red);color:#fff;box-shadow:0 0 12px rgba(255,59,74,.6)}
@keyframes dms-pulse{to{filter:brightness(1.5)}}
/* banners */
.dms-banner{position:absolute;left:50%;top:14px;transform:translateX(-50%);min-width:260px;max-width:90vw;text-align:center;padding:8px 26px;font-weight:900;font-size:20px;letter-spacing:.16em;text-shadow:none;clip-path:polygon(14px 0,100% 0,calc(100% - 14px) 100%,0 100%);transition:opacity .3s,transform .3s}
.dms-banner.dms-green{background:linear-gradient(90deg,#17b878,#2eea8f);color:#032014}
.dms-banner.dms-yellow{background:linear-gradient(90deg,#ffc400,#ffe14a);color:#1d1500;text-shadow:none;animation:dms-bl 1s steps(2) infinite}
.dms-banner.dms-chequered{background:conic-gradient(#111 25%,#f5f5f5 0 50%,#111 0 75%,#f5f5f5 0) 0 0/22px 22px;color:#fff;text-shadow:0 0 6px #000,0 0 3px #000,0 0 3px #000}
.dms-banner.dms-off{opacity:0;transform:translate(-50%,-14px)}
/* start lights */
.dms-lights{position:absolute;left:50%;top:15%;transform:translateX(-50%);padding:14px 18px;display:flex;gap:14px;background:#0a0d10;border:2px solid #2a3238;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.6)}
.dms-lt{width:clamp(30px,6vw,58px);height:clamp(30px,6vw,58px);border-radius:50%;background:#2a0b0f;border:3px solid #15191c;box-shadow:inset 0 3px 8px rgba(0,0,0,.7)}
.dms-lt.dms-on{background:radial-gradient(circle at 35% 30%,#ff9a9a,#ff2030 55%,#b0000f);box-shadow:0 0 28px 6px rgba(255,32,48,.65),inset 0 0 8px rgba(255,255,255,.4)}
.dms-big{position:absolute;left:50%;top:22%;transform:translateX(-50%);font-weight:900;text-align:center;white-space:nowrap;text-shadow:0 4px 20px rgba(0,0,0,.6)}
.dms-big.dms-gg{font-size:clamp(28px,7vw,76px);letter-spacing:.06em;color:#3dff95;animation:dms-pop .35s ease-out}
.dms-big.dms-num{font-size:clamp(70px,16vw,170px);color:#fff}
.dms-big.dms-go{font-size:clamp(34px,8vw,90px);color:#3dff95}
@keyframes dms-pop{from{transform:translateX(-50%) scale(1.5);opacity:0}}
/* toast */
.dms-toasts{position:absolute;left:50%;top:84px;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center}
.dms-toast{padding:6px 16px;background:rgba(10,24,30,.9);border-left:4px solid var(--dms-a);font-weight:800;letter-spacing:.08em;font-size:14px;animation:dms-in .25s ease-out;border-radius:3px}
.dms-toast.dms-warn{border-color:#ffb020}.dms-toast.dms-bad{border-color:var(--dms-red)}.dms-toast.dms-pur{border-color:var(--dms-pur)}
@keyframes dms-in{from{opacity:0;transform:translateY(-8px)}}
/* results */
.dms-results{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(2,8,10,.72);pointer-events:auto;padding:12px}
.dms-rbox{width:min(640px,100%);max-height:94%;display:flex;flex-direction:column;overflow:hidden}
.dms-rbox h2{margin:0;padding:12px 16px;font-size:22px;letter-spacing:.14em;background:linear-gradient(90deg,var(--dms-a),#17b878);color:#032014;text-shadow:none;display:flex;justify-content:space-between;align-items:center}
.dms-rtab{overflow:auto;flex:1}
.dms-rtab table{width:100%;border-collapse:collapse;font-size:14px}
.dms-rtab th{position:sticky;top:0;background:#0b1b22;font-size:10px;letter-spacing:.14em;text-align:left;padding:7px 8px;opacity:.8}
.dms-rtab td{padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.07);font-weight:600}
.dms-rtab tr.dms-me td{background:rgba(46,234,143,.22);font-weight:800}
.dms-rtab tr:nth-child(-n+3) td:first-child{color:var(--dms-a2);font-weight:900}
.dms-rtab .dms-fl{color:var(--dms-pur);font-weight:800}
.dms-rfoot{padding:10px 14px;display:flex;justify-content:flex-end;gap:8px;border-top:1px solid var(--dms-line)}
.dms-btn{pointer-events:auto;background:var(--dms-a);color:#032014;border:0;border-radius:5px;padding:9px 20px;font-weight:900;letter-spacing:.1em;cursor:pointer;font-size:13px;text-shadow:none}
/* mobile */
.dms-mobile .dms-tower{width:154px;left:6px;top:6px}.dms-mobile .dms-row{height:19px;font-size:11px;grid-template-columns:20px 24px 1fr auto;gap:4px}.dms-mobile .dms-row .dms-p{line-height:19px}.dms-mobile .dms-row .dms-n{height:14px;line-height:14px;font-size:9px}.dms-mobile .dms-row .dms-g{font-size:10px;min-width:40px}.dms-mobile .dms-tower-h{padding:3px 8px;font-size:9px}
.dms-mobile .dms-info{right:6px;top:6px;width:146px}.dms-mobile .dms-pos b{font-size:22px}.dms-mobile .dms-lap b{font-size:14px}.dms-mobile .dms-times{padding:4px 7px}.dms-mobile .dms-times .dms-v{font-size:12px}.dms-mobile .dms-delta .dms-dv{font-size:14px;min-width:56px}.dms-mobile .dms-gap{display:none}
.dms-mobile .dms-speed{width:min(240px,46vw);padding:4px 8px 6px;bottom:10px}.dms-mobile .dms-gear{font-size:34px;width:32px}.dms-mobile .dms-sp{font-size:38px;min-width:74px}.dms-mobile .dms-led{height:6px}.dms-mobile .dms-rpmtxt{display:none}
.dms-mobile .dms-map{width:84px;height:84px;left:6px;top:134px;bottom:auto}
.dms-mobile .dms-stat{width:112px;right:6px;top:112px;bottom:auto;padding:5px 6px;grid-template-columns:40px 1fr;gap:4px}.dms-mobile .dms-carsvg{width:40px;height:58px}.dms-mobile .dms-pill{font-size:8px;padding:2px 5px}
.dms-mobile .dms-banner{font-size:13px;padding:5px 14px;min-width:170px;top:62px}.dms-mobile .dms-toasts{top:96px}.dms-mobile .dms-toast{font-size:11px}.dms-mobile .dms-lights{top:14%;padding:8px 10px;gap:8px}

.dms-port .dms-tower{width:146px}.dms-port .dms-info{width:138px}
.dms-port .dms-map{width:76px;height:76px;left:6px;top:126px;bottom:auto}
.dms-port .dms-stat{width:106px;right:6px;top:118px;bottom:auto}
.dms-port .dms-speed{width:166px;min-width:146px;bottom:146px;padding:4px 8px 6px}.dms-port .dms-gear{font-size:30px;width:26px}.dms-port .dms-sp{font-size:36px;min-width:66px}.dms-port .dms-unit{font-size:10px;padding-bottom:3px}.dms-port .dms-spmain{gap:7px}.dms-port .dms-shift{gap:2px;margin-bottom:3px}.dms-port .dms-led{height:5px}
.dms-port .dms-banner{top:284px;font-size:12px;padding:4px 12px}.dms-port .dms-toasts{top:316px}.dms-port .dms-lights{top:26%}
`;

const f2 = (n, d = 3) => n.toFixed(d);
function fmtTime(t) { if (t == null || !isFinite(t) || t <= 0) return '--:--.---'; const m = Math.floor(t / 60); const s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`; }
function fmtGap(g, idx) { if (idx === 0) return 'LEADER'; if (g == null || !isFinite(g)) return '--'; if (g >= 60) { const m = Math.floor(g / 60); const s = g - m * 60; return `+${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; } return `+${g.toFixed(g < 10 ? 3 : 1)}`; }
function hue(id) { let h = 0; const s = String(id); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
function code(name) { const parts = String(name || '???').trim().split(/\s+/); const sur = parts[parts.length - 1] || '???'; return sur.slice(0, 3).toUpperCase(); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

export function createHud(rootEl) {
  if (!document.getElementById('dms-hud-css')) { const st = el('style'); st.id = 'dms-hud-css'; st.textContent = CSS; document.head.appendChild(st); }
  const cs = getComputedStyle(rootEl); if (cs.position === 'static') rootEl.style.position = 'relative';
  const root = el('div', 'dms-hud'); rootEl.appendChild(root);
  const cache = new WeakMap(); const setT = (e, t) => { if (cache.get(e) !== t) { cache.set(e, t); e.textContent = t; } }; const setH = (e, h) => { if (cache.get(e) !== h) { cache.set(e, h); e.innerHTML = h; } };
  const setC = (e, cls, on) => { if (e.classList.contains(cls) !== !!on) e.classList.toggle(cls, !!on); };
  const hud = { onContinue: null }; let mobile = false, port = false, autoLayout = true, unit = 'kmh', rs = null, pc = null;
  try { unit = localStorage.getItem('dms-unit') || 'kmh'; } catch (e) { /* ignore */ }
  const hidden = new Set();

  // ---- tower
  const tower = el('div', 'dms-tower'); const towerH = el('div', 'dms-tower-h'); const towerS = el('span', '', 'RACE'); const towerL = el('span', '', 'LAP 1'); towerH.append(towerS, towerL);
  const rowsEl = el('div', 'dms-tower-rows dms-panel'); const rows = []; for (let i = 0; i < 13; i++) { const r = el('div', 'dms-row', '<div class="dms-p"></div><div class="dms-n"></div><div class="dms-nm"></div><div class="dms-g"></div>'); rows.push({ r, p: r.children[0], n: r.children[1], nm: r.children[2], g: r.children[3] }); rowsEl.appendChild(r); }
  tower.append(towerH, rowsEl); root.appendChild(tower);
  // ---- info (position, laps, times)
  const info = el('div', 'dms-info dms-panel');
  info.innerHTML = `<div class="dms-posline"><div class="dms-pos"><b>1</b><span>/ 1</span></div><div class="dms-lap"><span class="dms-lbl">Lap</span><b>1/1</b></div></div>
  <div class="dms-times"><div><div class="dms-lbl">Current</div><div class="dms-v dms-cur">--:--.---</div></div><div><div class="dms-lbl">Best</div><div class="dms-v dms-best">--:--.---</div></div>
  <div class="dms-delta"><span class="dms-lbl">Delta</span><span class="dms-dv">+0.000</span><span class="dms-gauge"><i></i></span></div></div>
  <div class="dms-gap"><span>AHEAD <em class="dms-ga">--</em></span><span>BEHIND <em class="dms-gb">--</em></span></div>`;
  root.appendChild(info);
  const q = (s) => info.querySelector(s); const iPos = q('.dms-pos b'), iTot = q('.dms-pos span'), iLap = q('.dms-lap b'), iCur = q('.dms-cur'), iBest = q('.dms-best'), iDv = q('.dms-dv'), iGauge = q('.dms-gauge i'), iGa = q('.dms-ga'), iGb = q('.dms-gb');
  // ---- speed block
  const speed = el('div', 'dms-speed dms-panel'); const shift = el('div', 'dms-shift'); const leds = [];
  for (let i = 0; i < 15; i++) { const l = el('div', 'dms-led ' + (i < 5 ? 'dms-g' : i < 10 ? 'dms-r' : 'dms-b')); leds.push(l); shift.appendChild(l); }
  const spmain = el('div', 'dms-spmain', '<div class="dms-gear">N</div><div class="dms-sp">0</div><div class="dms-unit">KM/H</div>');
  const rev = el('div', 'dms-rev'); const revs = []; for (let i = 0; i < 40; i++) { const s = el('i', i > 30 ? 'dms-hi' : i > 22 ? 'dms-mid' : ''); revs.push(s); rev.appendChild(s); }
  const rpmtxt = el('div', 'dms-rpmtxt', '<span class="dms-lbl">RPM</span><span class="dms-lbl dms-rpmv">0</span>');
  speed.append(shift, spmain, rev, rpmtxt); root.appendChild(speed);
  const gearEl = spmain.children[0], spEl = spmain.children[1], unitEl = spmain.children[2], rpmv = rpmtxt.children[1];
  speed.addEventListener('click', () => { unit = unit === 'kmh' ? 'mph' : 'kmh'; try { localStorage.setItem('dms-unit', unit); } catch (e) { /* ignore */ } });
  // ---- minimap
  const map = el('div', 'dms-map dms-panel'); const cv = el('canvas'); cv.width = 340; cv.height = 340; map.appendChild(cv); root.appendChild(map); const mctx = cv.getContext('2d'); let mapBox = null, mapKey = '', mapAcc = 0;
  // ---- status
  const stat = el('div', 'dms-stat dms-panel');
  stat.innerHTML = `<svg class="dms-carsvg" viewBox="0 0 78 112"><g class="dms-body"></g></svg><div class="dms-fuelwrap"><div><div class="dms-lbl">Fuel <span class="dms-fv"></span></div><div class="dms-bar dms-fuel"><i></i></div></div><div><div class="dms-lbl">Draft</div><div class="dms-bar dms-draft"><i style="background:linear-gradient(90deg,#46a8ff,#9ddcff)"></i></div></div><div><div class="dms-lbl">Tyres <span class="dms-tv"></span></div></div></div>
  <div class="dms-pills"><span class="dms-pill dms-boost">BOOST</span><span class="dms-pill dms-pit">PIT LIMITER</span><span class="dms-pill dms-dmg">DAMAGE</span></div>`;
  root.appendChild(stat); const svg = stat.querySelector('.dms-body'); const fuelI = stat.querySelector('.dms-fuel i'), fv = stat.querySelector('.dms-fv'), draftI = stat.querySelector('.dms-draft i'), tv = stat.querySelector('.dms-tv');
  const pBoost = stat.querySelector('.dms-boost'), pPit = stat.querySelector('.dms-pit'), pDmg = stat.querySelector('.dms-dmg'); let svgSeries = '';
  function buildSvg(series) {
    svgSeries = series; const ns = 'http://www.w3.org/2000/svg'; svg.innerHTML = '';
    const mk = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); svg.appendChild(e); return e; };
    const wh = (x, y, w, h, id) => mk('rect', { x, y, width: w, height: h, rx: 4, class: 'dms-w' + id, fill: '#2eea8f', stroke: '#06141a', 'stroke-width': 1.5 });
    if (series === 'stock') { mk('rect', { x: 16, y: 6, width: 46, height: 100, rx: 14, class: 'dms-bd', fill: '#2a4048', stroke: '#8ff', 'stroke-opacity': .35 }); mk('rect', { x: 22, y: 36, width: 34, height: 30, rx: 6, fill: '#0c1a20' }); wh(8, 18, 11, 22, 0); wh(59, 18, 11, 22, 1); wh(8, 72, 11, 24, 2); wh(59, 72, 11, 24, 3); }
    else { mk('rect', { x: 8, y: 2, width: 62, height: 8, rx: 2, fill: '#35505a' }); mk('rect', { x: 14, y: 100, width: 50, height: 9, rx: 2, fill: '#35505a' }); mk('path', { d: 'M39 6 L47 34 L52 70 L46 100 L32 100 L26 70 L31 34 Z', class: 'dms-bd', fill: '#2a4048', stroke: '#8ff', 'stroke-opacity': .35 }); wh(10, 20, 11, 20, 0); wh(57, 20, 11, 20, 1); wh(8, 72, 13, 24, 2); wh(57, 72, 13, 24, 3); mk('ellipse', { cx: 39, cy: 56, rx: 5, ry: 7, fill: '#0c1a20' }); }
  }
  // ---- banners
  const banner = el('div', 'dms-banner dms-off'); root.appendChild(banner);
  const lights = el('div', 'dms-lights dms-hide'); const lts = []; for (let i = 0; i < 5; i++) { const l = el('div', 'dms-lt'); lts.push(l); lights.appendChild(l); } root.appendChild(lights);
  const big = el('div', 'dms-big dms-hide'); root.appendChild(big);
  const toasts = el('div', 'dms-toasts'); root.appendChild(toasts);
  let results = null;

  // ---- state helpers
  let prevCd = 0, goT = 0, flagShow = 0, prevFlag = 'none', bannerT = 0, prevTrack = '';
  function pickRows(st, pid, n) {
    if (!st || !st.length) return [];
    if (st.length <= n) return st.map((s, i) => ({ s, i }));
    const top = Math.min(n, Math.max(3, n - 4)); const out = []; const pi = st.findIndex((s) => s.id === pid);
    if (pi < 0 || pi < top) return st.slice(0, n).map((s, i) => ({ s, i }));
    for (let i = 0; i < top - 2; i++) out.push({ s: st[i], i }); out.push({ sep: true });
    const a = Math.max(top - 2, pi - 1); for (let i = a; i <= Math.min(st.length - 1, pi + 1) && out.length < n; i++) out.push({ s: st[i], i }); return out;
  }
  function drawMap(rsm) {
    const t = rsm && rsm.trackMap; if (!t || !t.points || t.points.length < 2) return; const pts = t.points; const key = (rsm.track || '') + ':' + pts.length + ':' + pts[0] + ':' + pts[pts.length >> 1];
    if (key !== mapKey) { mapKey = key; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; pts.forEach(([x, z]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }); const sc = Math.min(300 / Math.max(1e-3, x1 - x0), 300 / Math.max(1e-3, z1 - z0)); mapBox = { x0, z0, sc, ox: (340 - (x1 - x0) * sc) / 2, oz: (340 - (z1 - z0) * sc) / 2 }; }
    const B = mapBox; const X = (x) => B.ox + (x - B.x0) * B.sc, Y = (z) => 340 - (B.oz + (z - B.z0) * B.sc);
    mctx.clearRect(0, 0, 340, 340); mctx.lineJoin = 'round'; mctx.lineCap = 'round';
    mctx.beginPath(); pts.forEach(([x, z], i) => (i ? mctx.lineTo(X(x), Y(z)) : mctx.moveTo(X(x), Y(z)))); mctx.closePath();
    mctx.strokeStyle = 'rgba(0,0,0,.6)'; mctx.lineWidth = 16; mctx.stroke(); mctx.strokeStyle = 'rgba(190,230,215,.85)'; mctx.lineWidth = 9; mctx.stroke();
    const p0 = pts[0], p1 = pts[1]; const ang = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]); mctx.save(); mctx.translate(X(p0[0]), Y(p0[1])); mctx.rotate(ang + Math.PI / 2); mctx.fillStyle = '#fff'; mctx.fillRect(-9, -2, 18, 4); mctx.restore();
    (t.cars || []).forEach((c) => { if (c.isPlayer) return; mctx.beginPath(); mctx.arc(X(c.x), Y(c.z), 6, 0, 7); mctx.fillStyle = `hsl(${hue(c.id)},75%,55%)`; mctx.fill(); mctx.strokeStyle = '#06141a'; mctx.lineWidth = 2; mctx.stroke(); });
    const pl = (t.cars || []).find((c) => c.isPlayer); if (pl) { const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180); mctx.beginPath(); mctx.arc(X(pl.x), Y(pl.z), 11 + pulse * 3, 0, 7); mctx.strokeStyle = `rgba(46,234,143,${0.8 - pulse * 0.4})`; mctx.lineWidth = 3; mctx.stroke(); mctx.beginPath(); mctx.arc(X(pl.x), Y(pl.z), 8, 0, 7); mctx.fillStyle = '#fff'; mctx.fill(); mctx.strokeStyle = '#2eea8f'; mctx.lineWidth = 3; mctx.stroke(); }
  }
  const wearCol = (w) => { const h = Math.max(0, 1 - w) * 130; return `hsl(${h},85%,50%)`; };

  hud.update = function (raceState, player, dt) {
    rs = raceState || rs || {}; pc = player || pc || {}; dt = dt || 0.016; const pid = pc.id;
    if (autoLayout) { const w = rootEl.clientWidth || innerWidth; const m = w < 720; if (m !== mobile) applyLayout(m); }
    { const pt = mobile && (rootEl.clientWidth || innerWidth) < 520; if (pt !== port) { port = pt; root.classList.toggle('dms-port', pt); } }
    // tower
    const mx = port ? 5 : mobile ? 6 : 12; const sel = pickRows(rs.standings, pid, mx);
    setT(towerS, (rs.session || 'race').toUpperCase()); setT(towerL, rs.totalLaps ? `LAP ${rs.lap || 1}/${rs.totalLaps}` : `LAP ${rs.lap || 1}`);
    rows.forEach((R, k) => {
      const it = sel[k]; if (!it) { setC(R.r, 'dms-hide', true); return; } setC(R.r, 'dms-hide', false);
      if (it.sep) { setC(R.r, 'dms-sep', true); setT(R.p, ''); setT(R.n, ''); setT(R.nm, ''); setT(R.g, ''); R.r.classList.remove('dms-me', 'dms-p1'); R.r.style.gridTemplateColumns = '1fr'; R.r.children[0].style.display = 'none'; R.r.children[1].style.display = 'none'; R.r.children[3].style.display = 'none'; setT(R.nm, '- - -'); return; }
      setC(R.r, 'dms-sep', false); R.r.style.gridTemplateColumns = ''; for (let c = 0; c < 4; c++) R.r.children[c].style.display = ''; const s = it.s;
      setT(R.p, String(it.i + 1)); setT(R.n, String(s.number != null ? s.number : '')); R.n.style.background = `hsl(${hue(s.id)},70%,62%)`;
      setH(R.nm, code(s.driverName) + (s.inPit ? '<span class="dms-tag">PIT</span>' : ''));
      setT(R.g, s.retired ? 'OUT' : fmtGap(s.gapS, it.i)); setC(R.r, 'dms-me', s.id === pid); setC(R.r, 'dms-p1', it.i === 0); setC(R.r, 'dms-out', !!s.retired);
    });
    // info
    const total = (rs.standings && rs.standings.length) || 0;
    setT(iPos, String(rs.position || 1)); setT(iTot, `/ ${total || '-'}`); setT(iLap, rs.totalLaps ? `${rs.lap || 1}/${rs.totalLaps}` : String(rs.lap || 1));
    setT(iCur, fmtTime(rs.lapTimeS)); setT(iBest, fmtTime(rs.bestLapS));
    const d = rs.deltaS || 0; setT(iDv, (d >= 0 ? '+' : '-') + Math.abs(d).toFixed(3)); iDv.style.color = d <= 0 ? '#2eea8f' : '#ff3b4a';
    const gw = Math.min(50, Math.abs(d) * 50); iGauge.style.width = gw + '%'; iGauge.style.left = d <= 0 ? (50 - gw) + '%' : '50%'; iGauge.style.background = d <= 0 ? '#2eea8f' : '#ff3b4a';
    const st = rs.standings || []; const pi = st.findIndex((s) => s.id === pid);
    if (pi > 0) setT(iGa, '-' + Math.max(0, st[pi].gapS - st[pi - 1].gapS).toFixed(3)); else setT(iGa, '--'); if (pi >= 0 && pi < st.length - 1) setT(iGb, '+' + Math.max(0, st[pi + 1].gapS - st[pi].gapS).toFixed(3)); else setT(iGb, '--');
    // speed
    const ms = pc.speed || 0; const v = unit === 'kmh' ? ms * 3.6 : ms * 2.23694; setT(spEl, String(Math.round(v))); setT(unitEl, unit === 'kmh' ? 'KM/H' : 'MPH');
    const g = pc.gear; setT(gearEl, g === -1 ? 'R' : g === 0 || g == null ? 'N' : String(g));
    const rn = Math.max(0, Math.min(1.05, (pc.rpm || 0) / (pc.maxRpm || 10000))); const lit = Math.max(0, Math.min(15, Math.floor((rn - 0.72) / 0.26 * 15 + 1))); const fl = rn > 0.975;
    leds.forEach((l, i) => setC(l, 'dms-on', i < lit && rn > 0.72)); setC(shift, 'dms-flash', fl);
    const rl = Math.round(rn * revs.length); revs.forEach((r, i) => setC(r, 'dms-on', i < rl)); setT(rpmv, String(Math.round(pc.rpm || 0)));
    // status
    const series = pc.series || 'formula'; if (svgSeries !== series) buildSvg(series);
    const tw = rs.tyreWear || [0, 0, 0, 0]; for (let i = 0; i < 4; i++) { const w = svg.querySelector('.dms-w' + i); if (w) { const c = wearCol(tw[i] || 0); if (w.getAttribute('fill') !== c) w.setAttribute('fill', c); } }
    const dm = pc.damage || 0; const bd = svg.querySelector('.dms-bd'); if (bd) { const c = dm > 0.02 ? `hsl(${Math.max(0, 8 - dm * 8)},${40 + dm * 50}%,${32 + dm * 8}%)` : '#2a4048'; if (bd.getAttribute('fill') !== c) bd.setAttribute('fill', c); }
    const fu = Math.max(0, Math.min(1, rs.fuel == null ? 1 : rs.fuel)); fuelI.style.width = (fu * 100) + '%'; fuelI.style.background = fu < 0.15 ? '#ff3b4a' : fu < 0.3 ? '#ffb020' : ''; setT(fv, Math.round(fu * 100) + '%');
    draftI.style.width = Math.round((pc.drafting || 0) * 100) + '%'; const avgW = (tw[0] + tw[1] + tw[2] + tw[3]) / 4; setT(tv, Math.round((1 - avgW) * 100) + '%');
    const bz = rs.boostZones || {}; setC(pBoost, 'dms-lit', !!(bz.available || pc.boost || bz.inZone)); setC(pBoost, 'dms-act', !!pc.boost); setC(pPit, 'dms-lit', !!pc.inPit); setC(pDmg, 'dms-lit', dm > 0.25); setT(pDmg, dm > 0.02 ? `DAMAGE ${Math.round(dm * 100)}%` : 'DAMAGE');
    // map (throttled, immediate on track switch)
    mapAcc += dt;
    if ((rs.track || '') !== prevTrack || mapAcc > 0.05) { prevTrack = rs.track || ''; mapAcc = 0; drawMap(rs); }
    // flag banner
    const flag = rs.flag || 'none'; if (flag !== prevFlag) { prevFlag = flag; bannerT = flag === 'green' ? 3.2 : 1e9; }
    bannerT -= dt; const show = flag !== 'none' && bannerT > 0; banner.className = 'dms-banner ' + (show ? 'dms-' + flag : 'dms-off dms-' + (flag === 'none' ? 'green' : flag));
    setT(banner, flag === 'green' ? 'GREEN FLAG' : flag === 'yellow' ? 'YELLOW FLAG  -  CAUTION' : flag === 'chequered' ? 'CHEQUERED FLAG' : '');
    // countdown (standing start gantry lights synced 1:1 with raceState.lights)
    const cd = rs.countdown || 0; const isStanding = rs.phase === 'grid' || (series === 'formula' && cd > 0);
    if (prevCd > 0 && cd <= 0) goT = isStanding ? 1.4 : 2.2; prevCd = cd; goT -= dt;
    if (cd > 0) {
      if (isStanding) { setC(lights, 'dms-hide', false); const n = rs.lights != null ? Math.max(0, Math.min(5, rs.lights)) : (cd > 5 ? 0 : Math.max(0, Math.min(5, Math.floor(5 - cd) + 1))); lts.forEach((l, i) => setC(l, 'dms-on', i < n)); setC(big, 'dms-hide', true); }
      else { setC(lights, 'dms-hide', true); if (cd <= 3) { setC(big, 'dms-hide', false); big.className = 'dms-big dms-num'; setT(big, String(Math.ceil(cd))); } else setC(big, 'dms-hide', true); }
    } else if (goT > 0) {
      if (isStanding) { setC(lights, 'dms-hide', false); lts.forEach((l) => setC(l, 'dms-on', false)); setC(big, 'dms-hide', false); big.className = 'dms-big dms-go'; setT(big, 'GO GO GO'); big.style.top = '38%'; }
      else { setC(lights, 'dms-hide', true); setC(big, 'dms-hide', false); big.className = 'dms-big dms-gg'; setT(big, 'GREEN GREEN GREEN'); big.style.top = '22%'; }
    } else { setC(lights, 'dms-hide', true); setC(big, 'dms-hide', true); big.style.top = ''; }
  };

  function applyLayout(m) { mobile = !!m; root.classList.toggle('dms-mobile', mobile); }
  hud.setLayout = (m) => { autoLayout = false; applyLayout(m); const pt = m && (rootEl.clientWidth || innerWidth) < 520; port = pt; root.classList.toggle('dms-port', pt); };
  const MAP = { tower, info, speed, map, minimap: map, status: stat, widgets: stat, banner, lights, toasts };
  hud.hide = function (name) { hidden.add(name); if (name === 'results') { if (results) { results.remove(); results = null; } return; } if (name === 'all') Object.values(MAP).forEach((e) => e.classList.add('dms-hide')); else if (MAP[name]) MAP[name].classList.add('dms-hide'); };
  hud.show = function (name, data) {
    hidden.delete(name);
    if (name === 'results') { buildResults(data || (rs && rs.standings) || []); return; }
    if (name === 'all') Object.values(MAP).forEach((e) => e.classList.remove('dms-hide')); else if (MAP[name]) MAP[name].classList.remove('dms-hide');
  };
  function buildResults(st) {
    if (results) results.remove(); results = el('div', 'dms-results'); const box = el('div', 'dms-rbox dms-panel'); const sess = ((rs && rs.session) || 'race').toUpperCase();
    box.appendChild(el('h2', '', `<span>${sess} RESULTS</span><span style="font-size:12px;letter-spacing:.2em">${rs && rs.totalLaps ? rs.totalLaps + ' LAPS' : ''}</span>`));
    const fl = st.reduce((b, s) => (s.bestLapS > 0 && (!b || s.bestLapS < b.bestLapS) ? s : b), null);
    let h = '<table><thead><tr><th>POS</th><th>#</th><th>DRIVER</th><th>GAP</th><th>BEST LAP</th></tr></thead><tbody>';
    st.forEach((s, i) => { h += `<tr class="${s.id === (pc && pc.id) ? 'dms-me' : ''}"><td>${s.retired ? 'DNF' : i + 1}</td><td><span style="display:inline-block;min-width:26px;text-align:center;border-radius:3px;color:#06130d;background:hsl(${hue(s.id)},70%,62%);font-size:12px;font-weight:800;text-shadow:none">${s.number != null ? s.number : ''}</span></td><td>${String(s.driverName || '').replace(/</g, '&lt;')}</td><td>${s.retired ? '-' : fmtGap(s.gapS, i)}</td><td class="${fl && fl.id === s.id ? 'dms-fl' : ''}">${fmtTime(s.bestLapS)}</td></tr>`; });
    h += '</tbody></table>'; const tab = el('div', 'dms-rtab', h); box.appendChild(tab); const foot = el('div', 'dms-rfoot'); const b = el('button', 'dms-btn', 'CONTINUE'); b.onclick = () => { hud.hide('results'); if (hud.onContinue) hud.onContinue(); }; foot.appendChild(b); box.appendChild(foot); results.appendChild(box); root.appendChild(results);
  }
  hud.toast = function (text, kind) { const t = el('div', 'dms-toast' + (kind ? ' dms-' + kind : ''), ''); t.textContent = text; toasts.appendChild(t); setTimeout(() => t.remove(), 3200); while (toasts.children.length > 3) toasts.firstChild.remove(); };
  hud.setUnit = (u) => { unit = u === 'mph' ? 'mph' : 'kmh'; };
  hud.destroy = () => { root.remove(); };
  hud.root = root;
  return hud;
}
