// THIN AIR — Flagship HUD & menu screens.
// Frosted alpine navy glass aesthetic, SVG THIN AIR wordmark, arc O2 gauge with hypoxic lying-needle,
// vertical rope-team tether, kick-step rhythm meter with L/R indicator & combo badge, dual axe gauges,
// ladder balance meter, teammate radio callout feed, and zero-overlap mobile layout.

import { SUIT_PRESETS } from './look.js?v=20261215223905';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const hex = (c) => '#' + ((c >>> 0) & 0xffffff).toString(16).padStart(6, '0');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtAlt = (a) => Math.round(a || 0).toLocaleString('en-US');
const fmtTime = (s) => { s = Math.max(0, Math.round(s || 0)); const m = Math.floor(s / 60), r = s % 60; return `${m}:${String(r).padStart(2, '0')}`; };

const CSS = `
.tah{position:fixed;inset:0;z-index:5;overflow:hidden;font:600 14px/1.28 "Segoe UI",system-ui,-apple-system,sans-serif;color:#f4f8ff;pointer-events:none;user-select:none;-webkit-user-select:none;
  --ink:#07102b;--panel:rgba(7,16,43,.80);--panel2:rgba(12,26,64,.88);--edge:rgba(186,214,255,.32);--accent:#ff8a3d;--ice:#7be8ff;--warn:#ffd21f;--bad:#ff5d5d;--ok:#7ff298;--hyp:#b983ff}
.tah *{box-sizing:border-box}
.tah .p{background:var(--panel);border:1px solid var(--edge);border-radius:14px;box-shadow:0 2px 0 rgba(0,0,0,.35),0 10px 26px rgba(0,0,0,.30);backdrop-filter:blur(6px)}
.tah .num{font-variant-numeric:tabular-nums;font-feature-settings:"tnum"}
.tah .lbl{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#9ebae8;font-weight:800}

/* Top-left: Altitude, Section, Camp Progress & Clock */
.tah .alt{position:absolute;left:16px;top:14px;padding:10px 14px 10px;width:248px}
.tah .alt .sec{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ice);font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tah .alt-row{display:flex;align-items:baseline;gap:6px;margin-top:2px}
.tah .alt b{font-size:32px;line-height:1;letter-spacing:-.02em;text-shadow:0 2px 0 rgba(0,0,0,.45)}
.tah .alt small{font-size:12px;color:#b8d4ff;font-weight:700}
.tah .alt .nc{font-size:11px;color:#cfe2ff;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tah .alt .clk{font-size:11px;color:#9ebae8;margin-top:5px;display:flex;justify-content:space-between;gap:8px}
.tah .alt .clk.late{color:var(--bad);font-weight:800}

/* Top-center: Objective + Boost Chips */
.tah .goal{position:absolute;left:50%;top:14px;transform:translateX(-50%);padding:8px 16px;text-align:center;max-width:42vw}
.tah .goal .obj{font-size:14px;font-weight:700}
.tah .goal .chips{display:flex;gap:6px;justify-content:center;margin-top:4px;flex-wrap:wrap}
.tah .chip{font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:2px 7px;border-radius:999px;background:rgba(123,232,255,.18);border:1px solid rgba(123,232,255,.45);color:var(--ice)}
.tah .chip.o2b{background:rgba(127,242,152,.18);border-color:rgba(127,242,152,.55);color:var(--ok)}
.tah .chip.fast{background:rgba(255,138,61,.22);border-color:rgba(255,138,61,.65);color:#ffd0a6}

/* Top-right: Rope Team & Tension */
.tah .team{position:absolute;right:16px;top:14px;padding:10px 12px;width:236px}
.tah .mate{position:relative;display:grid;grid-template-columns:13px 1fr auto;gap:1px 8px;align-items:center;padding:3px 0}
.tah .mate .dot{width:13px;height:13px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.5)}
.tah .mate .nm{font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tah .mate.me .nm{color:#fff}
.tah .youtag{font-size:9px;font-weight:800;letter-spacing:.08em;background:var(--ice);color:#07102b;border-radius:4px;padding:1px 4px;margin-left:4px;vertical-align:1px}
.tah .mate .st{font-size:10px;color:#a9c2f0;grid-column:2/4;text-transform:uppercase;letter-spacing:.04em}
.tah .mate .st.bad{color:var(--bad);font-weight:800}.tah .mate .st.warn{color:var(--warn);font-weight:800}
.tah .mate .mb{grid-column:2/4;height:4px;border-radius:3px;background:rgba(255,255,255,.14);overflow:hidden;margin-top:1px}
.tah .mate .mb i{display:block;height:100%;background:var(--ok);transition:width .12s}
.tah .rope-link{height:9px;margin:0 0 0 5.5px;width:2px;background:var(--rc,#ff8a3d);box-shadow:0 0 6px var(--rc,#ff8a3d)}

/* Bottom-left: O2 Arc Gauge + Vitals */
.tah .o2{position:absolute;left:16px;bottom:16px;padding:10px 14px 12px;width:214px}
.tah .o2-hd{display:flex;justify-content:space-between;align-items:center}
.tah .o2-spares{font-size:11px;color:var(--ice);font-weight:800}
.tah .gauge{position:relative;width:124px;height:74px;margin:2px auto 20px}
.tah .gauge svg{width:124px;height:74px;display:block;overflow:visible}
.tah .gauge .v{position:absolute;left:0;right:0;bottom:-19px;text-align:center;font-size:20px;line-height:1;font-weight:900}
.tah .o2.lying .v,.tah .o2.lying .needle{animation:tah-glitch .85s steps(6) infinite}
.tah .o2.low .v{color:var(--bad)}
.tah .pips{display:flex;gap:4px;margin-top:4px}
.tah .pips b{flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.16);transition:background .15s}
.tah .pips b.on{background:var(--ice);box-shadow:0 0 6px rgba(123,232,255,.55)}
.tah .pips b.hi{background:var(--ok);box-shadow:0 0 6px rgba(127,242,152,.6)}
.tah .bar{height:7px;border-radius:4px;background:rgba(255,255,255,.16);overflow:hidden;margin-top:3px}
.tah .bar i{display:block;height:100%;border-radius:4px;background:var(--ice);transition:width .08s linear}
.tah .row{display:flex;justify-content:space-between;align-items:center;font-size:11px;margin-top:7px;color:#d6e4ff}

/* Crosshair & Pings */
.tah .cross{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:rgba(255,255,255,.78);box-shadow:0 0 0 2px rgba(7,16,43,.45)}
.tah .ping{position:absolute;width:0;height:0}
.tah .ping i{position:absolute;left:-13px;top:-13px;width:26px;height:26px;border:3px solid var(--warn);border-radius:50%;background:rgba(7,16,43,.5);animation:tah-ping 1.5s ease-out infinite}
.tah .ping.nothing i{border-color:var(--hyp)}
.tah .ping span{position:absolute;left:16px;top:-10px;white-space:nowrap;padding:3px 8px;border-radius:8px;background:var(--panel);font-size:11px;font-weight:800;border:1px solid var(--edge)}
.tah .ping.nothing span{border-color:var(--hyp);color:#e6ccff}

/* Warnings & Toasts */
.tah .stack{position:absolute;left:50%;top:74px;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;max-width:56vw}
.tah .warns,.tah .toasts{display:flex;flex-direction:column;gap:5px;align-items:center}
.tah .warns .warn{padding:6px 16px;border-radius:10px;background:rgba(165,20,24,.90);border:1.5px solid #ff9494;color:#fff;font-size:16px;font-weight:900;letter-spacing:.08em;box-shadow:0 4px 16px rgba(0,0,0,.45);animation:tah-blink .75s ease-in-out infinite alternate}
.tah .toast{padding:7px 14px;border-radius:10px;background:var(--panel);border:1px solid var(--edge);font-size:13px;font-weight:700;text-align:center;transition:opacity .35s;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.tah .toast.good{border-color:var(--ok);background:rgba(14,52,32,.88)}
.tah .toast.bad{border-color:var(--bad);background:rgba(72,14,18,.90)}
.tah .toast.warn{border-color:var(--warn);background:rgba(68,46,6,.90)}
.tah .toast.halluc{border-color:var(--hyp);background:rgba(48,20,86,.90)}

/* Radio Callout Feed */
.tah .calls{position:absolute;left:16px;top:42%;width:min(320px,36vw);display:flex;flex-direction:column;gap:4px}
.tah .call{padding:5px 10px;border-radius:10px;background:rgba(7,16,43,.74);border:1px solid rgba(186,214,255,.22);font-size:13px;line-height:1.25;transition:opacity .45s;backdrop-filter:blur(4px)}
.tah .call b{margin-right:6px;font-weight:800}

/* Center Action Meters (Brace / Rhythm / Balance / Dual Axes / Busy) */
.tah .meters{position:absolute;left:50%;top:62%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:7px}
.tah .meter{width:252px;padding:7px 11px;border-radius:12px;background:rgba(7,16,43,.78);border:1px solid var(--edge);backdrop-filter:blur(5px)}
.tah .m-hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
.tah .next-foot{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:18px;padding:0 6px;border-radius:5px;background:var(--accent);color:#1a0b00;font-weight:900;font-size:11px}
.tah .track{position:relative;height:12px;border-radius:6px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);overflow:visible}
.tah .track .zone{position:absolute;top:0;bottom:0;background:rgba(127,242,152,.70);border-radius:5px}
.tah .track .cur{position:absolute;top:-3px;bottom:-3px;width:4px;margin-left:-2px;background:#fff;border-radius:2px;box-shadow:0 0 6px #000}
.tah .track.bal .zone{left:34%;width:32%;background:rgba(123,232,255,.55)}
.tah .track.bal.sweet .zone{background:rgba(127,242,152,.85);box-shadow:0 0 10px rgba(127,242,152,.6)}
.tah .axes{display:flex;gap:14px;align-items:center;padding:8px 14px;border-radius:14px;background:rgba(7,16,43,.78);border:1px solid var(--edge)}
.tah .axe{width:46px;height:46px;border-radius:50%;border:3px solid rgba(255,255,255,.4);display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:900;font-size:15px;transition:transform .1s,border-color .1s,background .1s}
.tah .axe small{font-size:9px;font-weight:700;opacity:.8;letter-spacing:.05em}
.tah .axe.planted{border-color:var(--ok);background:rgba(127,242,152,.22);color:#eaffef}
.tah .axe.swing{border-color:var(--warn);background:rgba(255,210,31,.24);transform:scale(1.08);color:#fff7cf}
.tah .axes-combo{font-size:12px;font-weight:900;color:var(--warn);letter-spacing:.05em}

/* Action Prompts */
.tah .prompts{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:54vw}
.tah .prompt{padding:6px 12px;border-radius:10px;background:var(--panel);border:1px solid var(--edge);font-size:13px;font-weight:700;box-shadow:0 4px 14px rgba(0,0,0,.3)}
.tah .prompt.urgent{background:rgba(205,94,10,.94);border-color:#fff;color:#fff;font-size:15px;font-weight:900}
.tah kbd{display:inline-block;min-width:22px;padding:1px 6px;margin-right:7px;text-align:center;border-radius:5px;background:#f4f8ff;color:#07102b;font:900 12px system-ui;box-shadow:0 2px 0 #7f93c4}

/* Modal / Fullscreen Menus */
.tah .scr{position:absolute;inset:0;display:flex;align-items:safe center;justify-content:center;background:radial-gradient(ellipse at 50% 28%,rgba(16,42,108,.52),rgba(4,9,26,.88));pointer-events:auto;overflow:auto;padding:14px}
.tah .scr.title{background:linear-gradient(180deg,rgba(6,16,42,.22),rgba(4,9,26,.68))}
.tah .card{width:min(760px,100%);padding:20px 24px;text-align:center}
.tah .scr.setup .card{width:min(880px,100%);padding:16px 22px}
.tah .card h2{margin:0 0 4px;font-size:26px;font-weight:900;letter-spacing:.01em}
.tah .card h3{margin:10px 0 5px;font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#9ebae8;font-weight:800}
.tah .card p{margin:4px 0;color:#d6e4ff}
.tah .title-wrap{background:transparent;border:0;box-shadow:none;backdrop-filter:none;max-width:680px}
.tah .title-wrap svg{width:min(540px,86vw);height:auto;filter:drop-shadow(0 6px 18px rgba(0,0,0,.55))}
.tah .tag{font-size:15px;letter-spacing:.32em;text-transform:uppercase;color:var(--ice);margin:6px 0 22px;font-weight:800;text-shadow:0 2px 10px rgba(0,0,0,.6)}
.tah .actions{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:12px}
.tah .btn{pointer-events:auto;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;min-height:44px;min-width:142px;padding:10px 22px;border-radius:12px;border:2px solid #fff;background:var(--accent);color:#1a0b00;font:900 15px system-ui,sans-serif;letter-spacing:.05em;text-transform:uppercase;box-shadow:0 4px 0 #8d3b00;transition:transform .08s,filter .12s}
.tah .btn:hover{filter:brightness(1.08)}
.tah .btn:active{transform:translateY(3px);box-shadow:0 1px 0 #8d3b00}
.tah .btn.sec{background:#e9f1ff;color:#07102b;box-shadow:0 4px 0 #6f84b8}
.tah .btn.ghost{background:rgba(7,16,43,.65);color:#e6f0ff;border-color:rgba(190,215,255,.5);box-shadow:0 3px 0 rgba(0,0,0,.4)}
.tah .btn:focus-visible{outline:3px solid var(--ice);outline-offset:2px}
.tah .seg{display:inline-flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:2px 0}
.tah .opt{pointer-events:auto;cursor:pointer;padding:6px 12px;border-radius:9px;border:2px solid rgba(190,215,255,.35);background:rgba(255,255,255,.07);color:#f4f8ff;font:800 12px system-ui,sans-serif;transition:border-color .12s,background .12s}
.tah .opt:hover:not([disabled]){border-color:rgba(123,232,255,.75)}
.tah .opt.on{border-color:var(--accent);background:rgba(255,138,61,.26);color:#fff;box-shadow:0 0 0 1px rgba(255,138,61,.4)}
.tah .opt[disabled]{opacity:.35;cursor:default}
.tah .suit-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin:6px 0 4px;text-align:left}
.tah .suit{display:flex;flex-direction:column;gap:4px;padding:6px;min-width:0;overflow:hidden}
.tah .suit .sw{display:flex;height:13px;border-radius:4px;overflow:hidden;border:1px solid rgba(0,0,0,.45)}
.tah .suit .sw i{flex:1}
.tah .suit b{font-size:11px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tah .suit-bio{font-size:12px;color:#cfe2ff;margin:4px 0 6px;min-height:16px}
.tah .suit-bio b{color:var(--ice);margin-right:6px}
.tah .setup-row{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px;align-items:start;margin-top:4px}
.tah .stats{display:grid;grid-template-columns:1fr 1fr;gap:6px 20px;margin:14px auto;max-width:460px;text-align:left}
.tah .stats .srow{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid var(--edge);padding:5px 0;font-size:14px}
.tah .stats .srow b{color:var(--ice)}
.tah .set{display:flex;flex-direction:column;gap:2px;max-width:480px;margin:10px auto;text-align:left}
.tah .set-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px solid var(--edge);font-size:14px}
.tah .set-row input[type=range]{width:185px;height:28px;pointer-events:auto;accent-color:#ff8a3d}
.tah .set-row select{pointer-events:auto;padding:6px 10px;border-radius:8px;background:#102252;color:#fff;border:1.5px solid var(--edge);font:700 13px system-ui}
.tah .set-row input[type=checkbox]{pointer-events:auto;width:22px;height:22px;accent-color:#ff8a3d;cursor:pointer}
.tah .note{font-size:12px;color:#a9c2f0;margin-top:12px;line-height:1.4}
.tah .rate{font-size:34px;letter-spacing:.18em;color:var(--warn);margin:6px 0}

/* Mobile Layout — zero overlap with #ta-touch thumbstick & thumb buttons on 390x844 */
.tah.mobile{font-size:12px}
.tah.mobile .alt{left:8px;top:8px;width:166px;padding:7px 10px}
.tah.mobile .alt b{font-size:22px}
.tah.mobile .alt .sec{font-size:10px}
.tah.mobile .alt .nc{font-size:10px}
.tah.mobile .alt .clk{font-size:10px;margin-top:3px}
.tah.mobile .goal{display:none}
.tah.mobile .team{top:8px;right:56px;width:154px;padding:6px 8px}
.tah.mobile .team .lbl{font-size:9px}
.tah.mobile .mate{grid-template-columns:10px 1fr auto;gap:1px 5px;padding:2px 0}
.tah.mobile .mate .dot{width:10px;height:10px;border-width:1.5px}
.tah.mobile .mate .nm{font-size:11px}
.tah.mobile .mate .st,.tah.mobile .mate .mb,.tah.mobile .team .row,.tah.mobile .team .bar{display:none}
.tah.mobile .rope-link{height:5px;margin-left:4px}
.tah.mobile .o2{left:8px;top:114px;bottom:auto;width:136px;padding:7px 9px}
.tah.mobile .gauge{width:96px;height:58px;margin:0 auto 14px}
.tah.mobile .gauge svg{width:96px;height:58px}
.tah.mobile .gauge .v{font-size:15px;bottom:-14px}
.tah.mobile .o2 .row{font-size:10px;margin-top:5px}
.tah.mobile .o2 .bar{height:5px}
.tah.mobile .stack{left:auto;right:8px;top:118px;transform:none;align-items:flex-end;max-width:56vw}
.tah.mobile .warns,.tah.mobile .toasts{align-items:flex-end}
.tah.mobile .warns .warn{font-size:13px;padding:5px 10px}
.tah.mobile .toast{font-size:11px;padding:5px 9px}
.tah.mobile .meters{top:42%}
.tah.mobile .meter{width:196px;padding:5px 8px}
.tah.mobile .prompts{bottom:auto;top:52%;max-width:92vw}
.tah.mobile .prompt{font-size:11px;padding:4px 9px}
.tah.mobile .calls{left:8px;top:auto;bottom:140px;width:162px}
.tah.mobile .call{font-size:11px;padding:4px 7px}
.tah.mobile .card,.tah.mobile .scr.setup .card{padding:14px 12px}
.tah.mobile .card h2{font-size:21px}
.tah.mobile .suit-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
.tah.mobile .setup-row{grid-template-columns:1fr}
.tah.mobile .stats{grid-template-columns:1fr}
.tah.mobile .set-row{flex-wrap:wrap;gap:6px}
.tah.mobile .set-row input[type=range]{width:100%}
.tah.mobile .btn{min-height:44px;min-width:120px;padding:9px 14px;font-size:13px}

@keyframes tah-ping{0%{transform:scale(.5);opacity:1}100%{transform:scale(1.65);opacity:0}}
@keyframes tah-blink{from{opacity:1}to{opacity:.65}}
@keyframes tah-glitch{0%{transform:translate(0,0)}20%{transform:translate(2px,-1px);opacity:.72}40%{transform:translate(-2px,1px)}60%{opacity:1}80%{transform:translate(1px,2px);opacity:.8}100%{transform:none}}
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
    <path d="M${3 + 66 * 4 + 22} 108H${x - 6}" stroke="#ff8a3d" stroke-width="7" stroke-linecap="round"/>
    <path d="M${66 * 4 + 22 + 30} 4l7 12h-14z" fill="#ffd21f"/></svg>`;
})();

export function createHud(root = document.body) {
  if (!document.getElementById('ta-hud-style')) {
    const st = document.createElement('style');
    st.id = 'ta-hud-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'tah';
  el.id = 'ta-hud';
  root.appendChild(el);

  el.innerHTML = `
  <div class="layer" data-l="hud" style="display:none">
    <div class="alt p">
      <div class="sec" data-k="sec">The Shattered Icefall</div>
      <div class="alt-row"><b class="num" data-k="alt">5,100</b><small>m</small></div>
      <div class="nc num" data-k="nc"></div>
      <div class="bar"><i data-k="prog" style="width:0%;background:#7ff298"></i></div>
      <div class="clk num" data-k="clk"></div>
    </div>
    <div class="goal p">
      <div class="obj" data-k="obj"></div>
      <div class="chips" data-k="chips"></div>
    </div>
    <div class="team p" data-k="team"></div>
    <div class="o2 p" data-k="o2box">
      <div class="o2-hd"><span class="lbl">Oxygen</span><span class="o2-spares num" data-k="spares">SPARE ×1</span></div>
      <div class="gauge">
        <svg viewBox="0 0 132 84">
          <path d="M12 74A54 54 0 0 1 120 74" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="12" stroke-linecap="round"/>
          <path data-k="arc" d="M12 74A54 54 0 0 1 120 74" fill="none" stroke="#7be8ff" stroke-width="12" stroke-linecap="round" stroke-dasharray="170" stroke-dashoffset="0"/>
          <g class="needle" data-k="needle" transform="rotate(90 66 74)">
            <path d="M66 74L66 28" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
            <circle cx="66" cy="74" r="5" fill="#fff"/>
          </g>
        </svg>
        <div class="v num" data-k="o2v">100%</div>
      </div>
      <div class="row"><span>Flow (1-4)</span><span class="num" data-k="flowv">0 L/min</span></div>
      <div class="pips" data-k="pips"><b></b><b></b><b></b><b></b></div>
      <div class="row"><span>Stamina</span><span class="num" data-k="stav">100%</span></div>
      <div class="bar"><i data-k="sta" style="width:100%;background:#7ff298"></i></div>
      <div class="row"><span>Hypoxia</span><span class="num" data-k="hypv">0%</span></div>
      <div class="bar"><i data-k="hyp" style="width:0%;background:#b983ff"></i></div>
    </div>
    <div class="cross" data-k="cross"></div>
    <div class="calls" data-k="calls"></div>
    <div class="stack"><div class="warns" data-k="warns"></div><div class="toasts" data-k="toasts"></div></div>
    <div class="meters" data-k="meters">
      <div class="meter" data-k="mFall" style="display:none">
        <div class="m-hd"><span>BRACE WINDOW</span><span style="color:var(--warn)">HOLD SHIFT</span></div>
        <div class="track"><i class="zone" data-k="fallZone" style="left:0;width:100%;background:rgba(255,138,61,.7)"></i><i class="cur" data-k="fallCur"></i></div>
      </div>
      <div class="meter" data-k="mRhythm" style="display:none">
        <div class="m-hd"><span data-k="rLbl">KICK-STEP RHYTHM</span><span class="next-foot" data-k="rNext">R</span></div>
        <div class="track"><i class="zone" data-k="rZone"></i><i class="cur" data-k="rCur"></i></div>
      </div>
      <div class="meter" data-k="mSlip" style="display:none;padding:4px 10px">
        <div class="bar" style="height:5px;margin-top:0"><i data-k="slip" style="width:0%;background:#ffd21f"></i></div>
      </div>
      <div class="meter" data-k="mBal" style="display:none">
        <div class="m-hd"><span>LADDER BALANCE</span><span data-k="balTxt" style="color:var(--ice)">A / D</span></div>
        <div class="track bal" data-k="balTrack"><i class="zone"></i><i class="cur" data-k="bCur"></i></div>
      </div>
      <div class="axes" data-k="mAxes" style="display:none">
        <div class="axe" data-k="axL">L<small>LMB</small></div>
        <div class="axes-combo" data-k="axCombo"></div>
        <div class="axe" data-k="axR">R<small>RMB</small></div>
      </div>
      <div class="meter" data-k="mBusy" style="display:none">
        <div class="m-hd"><span data-k="busyLbl">CLIPPING</span></div>
        <div class="bar"><i data-k="busy" style="width:50%;background:#7be8ff"></i></div>
      </div>
    </div>
    <div class="prompts" data-k="prompts"></div>
    <div data-k="pings"></div>
  </div>
  <div class="layer" data-l="screens"></div>`;

  const K = {};
  el.querySelectorAll('[data-k]').forEach((n) => { K[n.dataset.k] = n; });
  const hudLayer = el.querySelector('[data-l="hud"]');
  const scrLayer = el.querySelector('[data-l="screens"]');

  const cache = {};
  const setText = (k, node, v) => { if (cache[k] !== v) { cache[k] = v; node.textContent = v; } };
  const setHTML = (k, node, v) => { if (cache[k] !== v) { cache[k] = v; node.innerHTML = v; } };
  const showEl = (node, on) => { const v = on ? '' : 'none'; if (node.style.display !== v) node.style.display = v; };

  let shownO2 = 1;
  const toasts = [];
  const calls = [];
  const screens = new Map();

  const api = {
    root: el,
    onAction: null,
    isMobile: false,
    setLayout(m) { api.isMobile = !!m; el.classList.toggle('mobile', !!m); },
    showPlay(on) { hudLayer.style.display = on ? '' : 'none'; },
    setVisible(b) { hudLayer.style.display = b ? '' : 'none'; },
    clearFeed() {
      while (calls.length) calls.shift().el.remove();
      while (toasts.length) toasts.shift().el.remove();
    },
    toast(text, kind = 'info') {
      const e = document.createElement('div');
      e.className = 'toast ' + kind;
      e.textContent = text;
      K.toasts.appendChild(e);
      toasts.push({ el: e, age: 0 });
      while (toasts.length > 3) toasts.shift().el.remove();
    },
    callout(c) {
      const e = document.createElement('div');
      e.className = 'call';
      e.innerHTML = `<b style="color:${hex(c.color != null ? c.color : 0xffffff)}">${esc(c.name)}</b>${esc(c.text)}`;
      K.calls.appendChild(e);
      calls.push({ el: e, age: 0 });
      while (calls.length > 4) calls.shift().el.remove();
    },
    update(h, dt = 0.016) {
      if (!h) return;
      if (hudLayer.style.display === 'none') hudLayer.style.display = '';
      // Altitude & section
      const secName = typeof h.section === 'object' ? (h.section.name || '') : (h.section || '');
      setText('sec', K.sec, secName);
      setText('alt', K.alt, fmtAlt(h.alt != null ? h.alt : 5100));
      const nc = h.nextCamp;
      setText('nc', K.nc, nc ? `${nc.name} · ${fmtAlt(nc.alt)} m · ${fmtAlt(nc.dist)} m left` : '');
      K.prog.style.width = `${Math.round(clamp(h.progress || 0) * 100)}%`;
      const T = h.timer || {};
      const clkTxt = T.clock ? `${T.clock}${h.night > 0.5 ? ' · Night' : ''}` : '';
      const turnTxt = T.late ? 'PAST TURNAROUND' : (T.turnaround ? `Turn ${T.turnaround}` : '');
      setHTML('clk', K.clk, `<span>${esc(clkTxt)}</span><span>${esc(turnTxt)}</span>`);
      K.clk.classList.toggle('late', !!T.late);

      // Goal & pace/boost chips
      setText('obj', K.obj, h.objective || '');
      const chips = [];
      if (h.o2Boost >= 4) chips.push('<span class="chip o2b">O2 OVERDRIVE +22%</span>');
      else if (h.o2Boost >= 3) chips.push('<span class="chip o2b">O2 BOOST +12%</span>');
      if (h.unclippedBoost) chips.push('<span class="chip fast">UNCLIPPED +14%</span>');
      if (h.clip) chips.push('<span class="chip">CLIPPED IN</span>');
      if ((h.momentum || 0) > 0.55) chips.push(`<span class="chip fast">FLOW ${Math.round(h.momentum * 100)}%</span>`);
      setHTML('chips', K.chips, chips.join(''));

      // O2 gauge (shows lying o2Shown under high hypoxia)
      const targetO2 = clamp(h.o2Shown != null ? h.o2Shown : (h.o2 != null ? h.o2 : 1));
      shownO2 += (targetO2 - shownO2) * Math.min(1, dt * 7);
      const lying = h.o2 != null && h.o2Shown != null && Math.abs(h.o2Shown - h.o2) > 0.06 && (h.hypoxia || 0) > 0.42;
      K.arc.setAttribute('stroke-dashoffset', String(170 * (1 - shownO2)));
      K.arc.setAttribute('stroke', shownO2 < 0.2 ? '#ff5d5d' : shownO2 < 0.4 ? '#ffd21f' : '#7be8ff');
      K.needle.setAttribute('transform', `rotate(${-90 + shownO2 * 180} 66 74)`);
      setText('o2v', K.o2v, Math.round(shownO2 * 100) + '%');
      K.o2box.classList.toggle('lying', lying);
      K.o2box.classList.toggle('low', shownO2 < 0.2);

      const fs = h.flowSet != null ? h.flowSet : Math.round((h.o2Flow || 0) * 4);
      setText('flowv', K.flowv, `${fs} L/min`);
      setText('spares', K.spares, `SPARE ×${h.bottles ?? 0}`);
      const pipKey = `${fs}:${h.o2Boost || 0}`;
      if (cache.pips !== pipKey) {
        cache.pips = pipKey;
        K.pips.innerHTML = [1, 2, 3, 4].map((i) => `<b class="${fs >= i ? (i >= 3 ? 'hi' : 'on') : ''}"></b>`).join('');
      }
      const sta = clamp(h.stamina != null ? h.stamina : 1);
      K.sta.style.width = `${Math.round(sta * 100)}%`;
      K.sta.style.background = sta < 0.22 ? '#ff5d5d' : '#7ff298';
      setText('stav', K.stav, `${Math.round(sta * 100)}%`);
      const hyp = clamp(h.hypoxia || 0);
      K.hyp.style.width = `${Math.round(hyp * 100)}%`;
      K.hyp.style.background = hyp > 0.65 ? '#ff5da2' : '#b983ff';
      setText('hypv', K.hypv, `${Math.round(hyp * 100)}%`);

      // Rope team & tension
      const team = h.team || [];
      const rt = clamp(h.ropeTension || 0);
      const tKey = team.map((t) => `${t.id}:${t.status}:${Math.round(t.alt)}:${Math.round((t.o2 || 0) * 20)}:${Math.round(t.dist || 0)}`).join('|') + '|' + Math.round(rt * 15);
      if (cache.team !== tKey) {
        cache.team = tKey;
        const rc = rt > 0.78 ? '#ff5d5d' : rt > 0.42 ? '#ffd21f' : '#7ff298';
        K.team.innerHTML = `<span class="lbl">${team.length > 1 ? 'Rope Team' : 'Solo Climb'}</span>` +
          team.map((t, i) => `${i ? `<div class="rope-link" style="--rc:${rc}"></div>` : ''}
            <div class="mate ${t.isLocal ? 'me' : ''}">
              <span class="dot" style="background:${hex(t.color)}"></span>
              <span class="nm">${t.isLocal && /^you$/i.test(t.name) ? 'You' : esc(t.name)}${t.isLocal && !/^you$/i.test(t.name) ? '<span class="youtag">YOU</span>' : ''}</span>
              <span class="num" style="font-size:11px;color:#b8d4ff">${fmtAlt(t.alt)}</span>
              <span class="st ${/fall|hang|O2|bad/i.test(t.status || '') ? 'bad' : /hold|brace|rest/i.test(t.status || '') ? 'warn' : ''}">${esc(t.status || 'climbing')}${!t.isLocal && t.dist != null ? ` · ${Math.round(t.dist)}m` : ''}</span>
              <span class="mb"><i style="width:${clamp(t.o2 || 0) * 100}%;background:${(t.o2 || 0) < 0.2 ? '#ff5d5d' : '#7be8ff'}"></i></span>
            </div>`).join('') +
          (team.length > 1 ? `<div class="row"><span>Rope tension</span><span class="num">${Math.round(rt * 100)}%</span></div><div class="bar"><i style="width:${rt * 100}%;background:${rc}"></i></div>` : '');
      }

      // Warnings & prompts
      const warns = (h.warnings || []).map((x) => (typeof x === 'string' ? x : x.text));
      setHTML('warns', K.warns, warns.slice(0, 2).map((w) => `<div class="warn">${esc(w)}</div>`).join(''));
      const prompts = (h.prompts || []).slice(0, api.isMobile ? 2 : 4);
      setHTML('prompts', K.prompts, prompts.map((p) => `<div class="prompt ${p.urgent ? 'urgent' : ''}"><kbd>${esc(p.key)}</kbd>${esc(p.text)}</div>`).join(''));

      // Action meters
      const F = h.falling;
      showEl(K.mFall, !!F && h.mode !== 'fall');
      if (F) {
        K.fallCur.style.left = `${Math.min(100, (F.t / Math.max(0.01, F.window)) * 100)}%`;
        K.fallZone.style.background = F.braced ? 'rgba(127,242,152,.8)' : 'rgba(255,138,61,.78)';
      }

      const r = h.rhythm;
      showEl(K.mRhythm, !!r && h.mode === 'climb');
      if (r) {
        const span = Math.max(0.2, r.target * 1.85);
        K.rZone.style.left = `${clamp((r.target - r.window) / span) * 100}%`;
        K.rZone.style.width = `${clamp((2 * r.window) / span) * 100}%`;
        K.rCur.style.left = `${clamp(r.since / span) * 100}%`;
        setText('rLbl', K.rLbl, r.last ? `${String(r.last).toUpperCase()}${r.combo > 1 ? ` ×${r.combo}` : ''}` : 'KICK-STEP RHYTHM');
        setText('rNext', K.rNext, r.nextSide === 'L' ? 'L · LMB/J' : 'R · RMB/K');
      }

      showEl(K.mSlip, (h.slipRisk || 0) > 0.05 && h.mode === 'climb');
      if ((h.slipRisk || 0) > 0.05) {
        K.slip.style.width = `${Math.round(clamp(h.slipRisk) * 100)}%`;
        K.slip.style.background = h.slipRisk > 0.65 ? '#ff5d5d' : '#ffd21f';
      }

      showEl(K.mBal, h.balance != null);
      if (h.balance != null) {
        K.bCur.style.left = `${50 + clamp(h.balance, -1, 1) * 50}%`;
        const sweet = Math.abs(h.balance) < 0.32;
        K.balTrack.classList.toggle('sweet', sweet);
        setText('balTxt', K.balTxt, sweet ? 'STEADY +22%' : 'BALANCE A / D');
      }

      showEl(K.mAxes, !!h.axes);
      if (h.axes) {
        for (const side of ['L', 'R']) {
          const v = h.axes[side];
          const node = K['ax' + side];
          node.className = 'axe' + (v === 2 ? ' planted' : v > 0 ? ' swing' : '');
        }
        setText('axCombo', K.axCombo, h.axes.combo >= 2 ? `×${h.axes.combo}` : 'AXES');
      }

      showEl(K.mBusy, !!h.busy);
      if (h.busy) {
        setText('busyLbl', K.busyLbl, h.busy.kind === 'reclip' ? 'RE-CLIPPING' : String(h.busy.kind || 'WORKING').toUpperCase());
        K.busy.style.width = `${clamp(1 - h.busy.left / 0.85) * 100}%`;
      }

      // Screen-space pings
      const pings = h.pings || [];
      const W = el.clientWidth || 1, H = el.clientHeight || 1;
      const pgKey = pings.map((p) => `${Math.round(p.sx)},${Math.round(p.sy)},${p.kind},${p.label || ''}`).join('|');
      if (cache.pg !== pgKey) {
        cache.pg = pgKey;
        K.pings.innerHTML = pings.map((p) => {
          const x = p.sx <= 1.5 ? p.sx * W : p.sx;
          const y = p.sy <= 1.5 ? p.sy * H : p.sy;
          return `<div class="ping ${p.kind === 'nothing' ? 'nothing' : ''}" style="left:${x}px;top:${y}px"><i></i><span>${esc(p.label || p.kind || '')}</span></div>`;
        }).join('');
      }

      // Fade callouts & toasts
      for (const c of calls) { c.age += dt; c.el.style.opacity = String(clamp((5.8 - c.age) / 0.9)); }
      while (calls.length && calls[0].age > 6.2) calls.shift().el.remove();
      for (const t of toasts) { t.age += dt; t.el.style.opacity = String(clamp((3.4 - t.age) / 0.55)); }
      while (toasts.length && toasts[0].age > 3.8) toasts.shift().el.remove();
    },
    show(name, data = {}) {
      const fn = SCREENS[name];
      if (!fn) return null;
      if (name !== 'pause' && name !== 'settings') api.showPlay(false);
      return fn(data);
    },
    hide(name) {
      if (name == null) {
        for (const n of screens.values()) n.remove();
        screens.clear();
        return;
      }
      const n = screens.get(name);
      if (n) { n.remove(); screens.delete(name); }
    },
    visible(name) { return screens.has(name); },
    get screens() { return [...screens.keys()]; },
    dispose() { el.remove(); },
  };

  // ------------------------------------------------------------------ Screens
  function fire(data, act, payload) {
    try {
      data && data.onAction && data.onAction(act, payload);
      api.onAction && api.onAction(act, payload);
    } catch (e) { console.error(e); }
  }
  const btn = (act, label, cls = '') => `<button class="btn ${cls}" type="button" data-act="${act}">${esc(label)}</button>`;
  const statGrid = (rows) => `<div class="stats">${rows.map(([k, v]) => `<div class="srow"><span>${esc(k)}</span><b class="num">${esc(v)}</b></div>`).join('')}</div>`;

  function mount(name, html, data, cls = '') {
    api.hide(name);
    const s = document.createElement('div');
    s.className = 'scr ' + name + (cls ? ' ' + cls : '');
    s.dataset.screen = name;
    s.innerHTML = html;
    s.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-act]');
      if (!b || b.disabled) return;
      ev.preventDefault();
      fire(data, b.dataset.act);
    });
    scrLayer.appendChild(s);
    screens.set(name, s);
    const f = s.querySelector('.btn');
    if (f && !api.isMobile) setTimeout(() => f.focus({ preventScroll: true }), 0);
    return s;
  }

  const SCREENS = {
    title(d) {
      const best = d.best ? `Best summit ${fmtTime(d.best.time)} (${d.best.difficulty})` : 'Unclimbed peak · 5 camps to summit';
      return mount('title', `<div class="card title-wrap">
        ${WORDMARK}
        <div class="tag">The Brinehorn · 8,540 m</div>
        <div class="actions">
          ${btn('play', 'Climb')}
          ${btn('settings', 'Settings', 'sec')}
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
        <div class="note">${esc(best)} · Summits: ${d.summits || 0}</div>
        <div class="note">Rope up. Find the rhythm. Don't trust everything the thin air shows you.</div>
      </div>`, d);
    },

    setup(d) {
      const cfg = { team: 2, position: 'lead', difficulty: 'normal', suit: 0, section: 0, ...(d.cfg || {}) };
      const suits = d.suits && d.suits.length ? d.suits : SUIT_PRESETS;
      const sections = d.sections || [
        { idx: 0, camp: 'Base Camp', name: 'The Shattered Icefall', locked: false },
        { idx: 1, camp: 'Camp I', name: 'The Ink Couloir', locked: true },
        { idx: 2, camp: 'Camp II', name: 'The Windback Shoulder', locked: true },
        { idx: 3, camp: 'Camp III', name: 'The Serac Gate', locked: true },
        { idx: 4, camp: 'Camp IV', name: 'The Summit Ridge', locked: true },
      ];
      const s = mount('setup', `<div class="card p"></div>`, {
        onAction: (a) => {
          if (a === 'start') fire(d, 'start', { ...cfg });
          else if (a === 'back') fire(d, 'back');
        },
      });
      const render = () => {
        const opt = (k, v, label, dis = false) => `<button type="button" class="opt ${cfg[k] === v ? 'on' : ''}" data-k="${k}" data-v="${esc(JSON.stringify(v))}" ${dis ? 'disabled' : ''}>${esc(label)}</button>`;
        const n = cfg.team + 1;
        const curSec = sections.find((x) => x.idx === cfg.section) || sections[0];
        s.querySelector('.card').innerHTML = `
          <h2>Pack Your Rope Team</h2>
          <p style="font-size:13px">Lead the ascent, dial your O2 for speed or safety, and catch every fall.</p>
          <h3>Down Suit</h3>
          <div class="suit-grid">${suits.map((su, i) => {
            const lk = su.look || su;
            return `<button type="button" class="opt suit ${cfg.suit === i ? 'on' : ''}" data-k="suit" data-v="${i}" title="${esc(su.personality || '')}">
              <span class="sw"><i style="background:${hex(lk.suit)}"></i><i style="background:${hex(lk.accent)}"></i><i style="background:${hex(lk.helmet)}"></i><i style="background:${hex(lk.pack)}"></i></span>
              <b>${esc(su.name)}</b>
            </button>`;
          }).join('')}</div>
          <div class="suit-bio"><b>${esc((suits[cfg.suit] || suits[0]).name)}</b>${esc((suits[cfg.suit] || suits[0]).personality || 'Alpine expedition down suit')}</div>
          <div class="setup-row">
            <div>
              <h3>Teammates</h3>
              <div class="seg">${[0, 1, 2, 3].map((t) => opt('team', t, t === 0 ? 'Solo' : `${t} ${t === 1 ? 'Mate' : 'Mates'}`)).join('')}</div>
            </div>
            <div>
              <h3>Place on the Rope</h3>
              <div class="seg">${opt('position', 'lead', 'Lead', false)}${opt('position', 'middle', 'Middle', n < 3)}${opt('position', 'last', 'Last', n < 2)}</div>
            </div>
          </div>
          <div class="setup-row">
            <div>
              <h3>Difficulty</h3>
              <div class="seg">${opt('difficulty', 'easy', 'Easy')}${opt('difficulty', 'normal', 'Normal')}${opt('difficulty', 'fever', 'Summit Fever')}</div>
            </div>
            <div>
              <h3>Start From</h3>
              <div class="seg">${sections.map((x) => opt('section', x.idx, x.camp, !!x.locked)).join('')}</div>
            </div>
          </div>
          <div class="note" style="margin-top:6px">${esc(curSec.name || '')}</div>
          <div class="actions">${btn('start', 'Start Climb')}${btn('back', 'Back', 'sec')}</div>`;
      };
      s.addEventListener('click', (ev) => {
        const o = ev.target.closest('.opt');
        if (!o || o.disabled) return;
        cfg[o.dataset.k] = JSON.parse(o.dataset.v);
        const n = cfg.team + 1;
        if (n < 3 && cfg.position === 'middle') cfg.position = 'lead';
        if (n < 2 && cfg.position === 'last') cfg.position = 'lead';
        d.onChange && d.onChange({ ...cfg });
        render();
      });
      render();
      return s;
    },

    pause(d) {
      return mount('pause', `<div class="card p">
        <h2>Paused</h2>
        <p>The mountain waits. Your rope team catches its breath.</p>
        <div class="actions">
          ${btn('resume', 'Resume')}
          ${btn('settings', 'Settings', 'sec')}
          ${btn('restart', 'Restart Camp', 'sec')}
          ${btn('quit', 'Title', 'ghost')}
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
        <div class="note">WASD move · Ctrl/C push-sprint · Shift brace/self-arrest · LMB/RMB or J/K kick-step &amp; axes · Space vault · E clip/ladder · Q ping · G give O2 · R haul · 1–4 / wheel O2 flow · V camera</div>
      </div>`, d);
    },

    settings(d) {
      const S = { sens: 1, invert: false, fov: 65, quality: 'auto', volume: 0.85, music: 0.65, hypoFx: 1, shake: true, firstPerson: false, ...(d.settings || {}) };
      const s = mount('settings', `<div class="card p">
        <h2>Settings</h2>
        <div class="set">
          <div class="set-row"><span>Look sensitivity</span><input type="range" data-k="sens" min="0.2" max="3" step="0.05" value="${S.sens}"></div>
          <div class="set-row"><span>Invert look Y</span><input type="checkbox" data-k="invert" ${S.invert ? 'checked' : ''}></div>
          <div class="set-row"><span>Field of view</span><input type="range" data-k="fov" min="52" max="90" step="1" value="${S.fov}"></div>
          <div class="set-row"><span>Graphics quality</span><select data-k="quality">${['auto', 'high', 'low'].map((q) => `<option value="${q}" ${S.quality === q ? 'selected' : ''}>${q}</option>`).join('')}</select></div>
          <div class="set-row"><span>Master volume</span><input type="range" data-k="volume" min="0" max="1" step="0.05" value="${S.volume}"></div>
          <div class="set-row"><span>Music level</span><input type="range" data-k="music" min="0" max="1" step="0.05" value="${S.music}"></div>
          <div class="set-row"><span>Hypoxia effects</span><input type="range" data-k="hypoFx" min="0" max="1" step="0.05" value="${S.hypoFx}"></div>
          <div class="set-row"><span>Camera shake &amp; speed FOV</span><input type="checkbox" data-k="shake" ${S.shake !== false ? 'checked' : ''}></div>
          <div class="set-row"><span>First-person camera</span><input type="checkbox" data-k="firstPerson" ${S.firstPerson ? 'checked' : ''}></div>
        </div>
        <div class="actions">${btn('back', 'Done')}</div>
        <div class="note">Progress and settings are saved locally in your browser.</div>
      </div>`, d);
      s.addEventListener('input', (ev) => {
        const t = ev.target;
        const k = t.dataset && t.dataset.k;
        if (!k) return;
        const v = t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' ? t.value : parseFloat(t.value);
        d.onChange && d.onChange(k, v);
      });
      return s;
    },

    camp(d) {
      const st = d.stats || {};
      const camp = d.camp || { name: d.name || 'Camp', alt: d.alt || 5900 };
      return mount('camp', `<div class="card p">
        <span class="lbl">Checkpoint Reached</span>
        <h2>${esc(camp.name)} · ${fmtAlt(camp.alt)} m</h2>
        <p>Tents pitched, stove simmering. O2 bottles refilled and legs rested. Progress saved.</p>
        ${statGrid([
          ['Section time', fmtTime(d.time || 0)],
          ['Total time', fmtTime(st.time || 0)],
          ['Falls / Catches', `${st.falls || 0} / ${st.catches || 0}`],
          ['Self-arrests', `${st.selfArrests || 0}`],
          ['Hallucinations spotted', `${st.halluSpotted || 0}`],
          ['O2 used', `${(st.o2Used || 0).toFixed(1)} bottles`],
        ])}
        ${d.next ? `<h3>Up Next: ${esc(d.next.name)}</h3><p style="font-size:13px">${esc(d.next.blurb || '')}</p>` : ''}
        <div class="actions">${btn('continue', 'Climb On')}${btn('quit', 'Title', 'sec')}</div>
      </div>`, d);
    },

    fell(d) {
      const camp = d.camp || { name: 'Camp', alt: 5100 };
      return mount('fell', `<div class="card p">
        <span class="lbl" style="color:var(--warn)">The Mountain Won That Round</span>
        <h2>You slid back to ${esc(camp.name)}</h2>
        <p>${esc(d.reason || 'The whole rope team came off in a big cloud of snow. Everyone is in one piece — dust off and climb again.')}</p>
        <div class="note">Tip: Hold Shift immediately when you slip (to self-arrest) or when a teammate shouts "Falling!". Dial O2 to 3–4 for extra speed on steep pitches.</div>
        <div class="actions">${btn('retry', 'Climb Again')}${btn('quit', 'Title', 'sec')}</div>
      </div>`, d);
    },

    summit(d) {
      const st = d.stats || {};
      const secs = Array.from(st.sectionTimes || [], (t, i) => [
        d.sectionNames && d.sectionNames[i] ? d.sectionNames[i] : `Section ${i + 1}`,
        t != null ? fmtTime(t) : '—',
      ]).filter((_, i) => (st.sectionTimes || [])[i] != null);
      const stars = (st.slides || 0) === 0 && (st.time || 9999) < 960 ? '★★★' : (st.slides || 0) <= 1 ? '★★☆' : '★☆☆';
      return mount('summit', `<div class="card p">
        <span class="lbl">Summit Reached</span>
        <h2>The Brinehorn · 8,540 m</h2>
        <div class="rate">${stars}</div>
        <p style="font-size:13px">${esc(d.cfg ? { easy: 'Easy', normal: 'Normal', fever: 'Summit Fever' }[d.cfg.difficulty] || '' : '')} expedition complete!</p>
        ${statGrid([
          ['Total time', fmtTime(st.time || 0)],
          ...secs,
          ['Falls / Catches', `${st.falls || 0} / ${st.catches || 0}`],
          ['Self-arrests', st.selfArrests || 0],
          ['Team slides', st.slides || 0],
          ['Hallucinations spotted', st.halluSpotted || 0],
          ['O2 used', `${(st.o2Used || 0).toFixed(1)} bottles`],
        ])}
        <div class="actions">
          ${btn('again', 'Climb Again')}
          ${btn('title', 'Main Menu', 'sec')}
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
      </div>`, d);
    },
  };

  return api;
}
