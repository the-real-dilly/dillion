// THE HUNT FOR JOHN PORK — Interactive Smartphone System (PorkPhone X)
// Incoming calls ("JOHN PORK IS CALLING..."), PorkChat messages, Voicemail, Live GPS Map,
// Evidence Photos, Mission 12 Signal Decoder puzzle, Mission 13 Evidence Corkboard puzzle,
// Real-vs-Fictional Lore Archive, Wardrobe/Flopper/Achievement tracker & Co-op Lobby.

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const CALLER_AVATARS = {
  john_pork: `<svg viewBox="0 0 96 96" class="jp-av"><defs><radialGradient id="avP" cx="50%" cy="40%" r="58%"><stop offset="0" stop-color="#ffd2d8"/><stop offset="1" stop-color="#e38698"/></radialGradient></defs><rect width="96" height="96" rx="48" fill="#1b102d"/><ellipse cx="22" cy="30" rx="13" ry="16" transform="rotate(-24 22 30)" fill="#e38698"/><ellipse cx="74" cy="30" rx="13" ry="16" transform="rotate(24 74 30)" fill="#e38698"/><circle cx="48" cy="50" r="30" fill="url(#avP)"/><path d="M26 30 Q48 12 70 30 Q64 20 48 18 Q32 20 26 30Z" fill="#3b261d"/><circle cx="37" cy="43" r="4.2" fill="#171422"/><circle cx="59" cy="43" r="4.2" fill="#171422"/><circle cx="38.2" cy="41.8" r="1.4" fill="#fff"/><circle cx="60.2" cy="41.8" r="1.4" fill="#fff"/><ellipse cx="48" cy="57" rx="14" ry="10" fill="#f79eb0" stroke="#c8677b" stroke-width="2"/><ellipse cx="43" cy="57" rx="3.2" ry="4.5" fill="#4f1e2b"/><ellipse cx="53" cy="57" rx="3.2" ry="4.5" fill="#4f1e2b"/><path d="M39 70 Q48 76 57 70" fill="none" stroke="#803244" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  tim_cheese: `<svg viewBox="0 0 96 96" class="jp-av"><rect width="96" height="96" rx="48" fill="#1f190b"/><circle cx="24" cy="28" r="16" fill="#8b8378"/><circle cx="24" cy="28" r="9" fill="#e89cb0"/><circle cx="72" cy="28" r="16" fill="#8b8378"/><circle cx="72" cy="28" r="9" fill="#e89cb0"/><ellipse cx="48" cy="53" rx="25" ry="27" fill="#9a9186"/><path d="M22 34 L74 34 L66 19 L30 19 Z" fill="#2c2436"/><rect x="18" y="32" width="60" height="5" rx="2" fill="#ffd21f"/><ellipse cx="38" cy="48" rx="4" ry="2.6" fill="#141414"/><ellipse cx="58" cy="48" rx="4" ry="2.6" fill="#141414"/><polygon points="48,66 41,56 55,56" fill="#f0a0b4"/><circle cx="48" cy="66" r="3" fill="#141414"/><path d="M18 59 L35 61 M18 65 L35 64 M78 59 L61 61 M78 65 L61 64" stroke="#d5cec2" stroke-width="1.8"/></svg>`,
  sir_flopper: `<svg viewBox="0 0 96 96" class="jp-av"><rect width="96" height="96" rx="48" fill="#06283d"/><polygon points="72,48 92,30 88,66" fill="#ff9f1c"/><ellipse cx="46" cy="50" rx="30" ry="22" fill="#ff7b1c"/><ellipse cx="46" cy="58" rx="24" ry="11" fill="#ffd15c"/><circle cx="33" cy="43" r="8" fill="#fff"/><circle cx="52" cy="43" r="8" fill="#fff"/><rect x="24" y="38" width="17" height="10" rx="2" fill="#101420"/><rect x="44" y="38" width="17" height="10" rx="2" fill="#101420"/><line x1="41" y1="42" x2="44" y2="42" stroke="#101420" stroke-width="3"/><line x1="27" y1="41" x2="32" y2="41" stroke="#7be8ff" stroke-width="2"/><line x1="47" y1="41" x2="52" y2="41" stroke="#7be8ff" stroke-width="2"/><circle cx="24" cy="56" r="5" fill="#7a1c1c" stroke="#ffbe4f" stroke-width="2"/></svg>`,
  detective_pig: `<svg viewBox="0 0 96 96" class="jp-av"><rect width="96" height="96" rx="48" fill="#0f1d38"/><circle cx="48" cy="53" r="27" fill="#f0a0ae"/><rect x="22" y="18" width="52" height="15" rx="5" fill="#1a3466"/><rect x="16" y="30" width="64" height="6" rx="3" fill="#0f2144"/><circle cx="48" cy="25" r="4.5" fill="#ffd21f"/><circle cx="38" cy="47" r="3.6" fill="#121626"/><circle cx="58" cy="47" r="3.6" fill="#121626"/><ellipse cx="48" cy="58" rx="12" ry="8" fill="#e88296"/><path d="M32 66 Q48 60 64 66 Q56 73 48 69 Q40 73 32 66Z" fill="#3a2820"/></svg>`,
  unknown: `<svg viewBox="0 0 96 96" class="jp-av"><rect width="96" height="96" rx="48" fill="#140914"/><circle cx="48" cy="48" r="34" fill="none" stroke="#ff3864" stroke-width="2.5" stroke-dasharray="6 4"/><text x="48" y="61" text-anchor="middle" fill="#ff3864" font-size="40" font-weight="900" font-family="system-ui">?</text></svg>`,
};

const PHONE_CSS = `
.jp-phone-wrap{position:fixed;inset:0;z-index:45;pointer-events:none;font:600 13px/1.3 "Inter","Segoe UI",system-ui,sans-serif;color:#f5f7ff}
.jp-phone-wrap *{box-sizing:border-box}

/* Incoming Call Modal — iconic John Pork Is Calling screen */
.jp-call-ov{position:fixed;inset:0;z-index:58;display:flex;align-items:center;justify-content:center;background:rgba(6,4,14,.55);backdrop-filter:blur(6px);pointer-events:auto;padding:16px}
.jp-call-ov.hidden{display:none}
.jp-call-card{width:min(330px,92vw);border-radius:36px;padding:24px 22px 26px;text-align:center;
  background:linear-gradient(175deg,#1f1338 0%,#100b1e 55%,#090712 100%);
  border:3px solid rgba(255,155,215,.36);box-shadow:0 24px 70px rgba(0,0,0,.78),0 0 40px rgba(255,70,160,.25);position:relative;overflow:hidden}
.jp-call-notch{width:92px;height:20px;border-radius:12px;background:#050408;margin:0 auto 14px}
.jp-call-sub{font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:#ff8ec6;font-weight:800;margin-bottom:4px}
.jp-call-title{font-size:23px;font-weight:900;letter-spacing:.02em;color:#fff;margin-bottom:4px}
.jp-call-num{font-size:12px;color:#9eb5e6;margin-bottom:14px}
.jp-call-ring{position:relative;width:116px;height:116px;margin:0 auto 14px;display:flex;align-items:center;justify-content:center}
.jp-call-ring::before,.jp-call-ring::after{content:"";position:absolute;inset:-8px;border-radius:50%;border:2px solid rgba(255,95,175,.55);animation:jp-pulse 1.5s ease-out infinite}
.jp-call-ring::after{animation-delay:.75s}
.jp-av{width:104px;height:104px;border-radius:50%;box-shadow:0 8px 26px rgba(0,0,0,.55);position:relative;z-index:2}
.jp-call-live{min-height:58px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:10px 12px;margin:8px 0 16px;font-size:13px;color:#e9eefc;line-height:1.35}
.jp-call-wave{display:flex;gap:4px;justify-content:center;align-items:center;height:18px;margin-bottom:6px}
.jp-call-wave i{display:block;width:4px;height:8px;border-radius:3px;background:#35e89a;animation:jp-bar .65s ease-in-out infinite alternate}
.jp-call-wave i:nth-child(2){animation-delay:.12s}.jp-call-wave i:nth-child(3){animation-delay:.25s}.jp-call-wave i:nth-child(4){animation-delay:.38s}.jp-call-wave i:nth-child(5){animation-delay:.5s}
.jp-call-btns{display:flex;justify-content:space-around;gap:14px;margin-top:8px}
.jp-cbtn{pointer-events:auto;cursor:pointer;flex:1;padding:13px 12px;border-radius:999px;border:0;font:900 14px system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff;display:flex;align-items:center;justify-content:center;gap:6px;transition:transform .08s,filter .12s}
.jp-cbtn:hover{filter:brightness(1.1)}.jp-cbtn:active{transform:scale(.96)}
.jp-cbtn.acc{background:linear-gradient(135deg,#1dd67a,#0ca859);box-shadow:0 6px 20px rgba(24,210,115,.42)}
.jp-cbtn.dec{background:linear-gradient(135deg,#ff4b5c,#c91d36);box-shadow:0 6px 20px rgba(255,60,90,.4)}
.jp-cbtn.end{background:linear-gradient(135deg,#ff7b1c,#d9480f)}

/* Main Smartphone Drawer */
.jp-phone{position:fixed;right:18px;bottom:18px;width:min(365px,calc(100vw - 24px));height:min(620px,calc(100vh - 36px));
  border-radius:32px;background:linear-gradient(180deg,#151228,#0b0a18);border:3px solid rgba(190,210,255,.32);
  box-shadow:0 24px 64px rgba(0,0,0,.78);display:flex;flex-direction:column;overflow:hidden;pointer-events:auto;
  transform:translateY(115%);opacity:0;transition:transform .24s cubic-bezier(.2,.9,.2,1),opacity .2s}
.jp-phone.open{transform:translateY(0);opacity:1}
.jp-p-top{display:flex;align-items:center;justify-content:space-between;padding:10px 16px 8px;background:rgba(255,255,255,.04);border-bottom:1px solid rgba(255,255,255,.09);font-size:11px;font-weight:800;color:#b8cbf5}
.jp-p-island{width:76px;height:14px;border-radius:10px;background:#04040a}
.jp-p-close{pointer-events:auto;cursor:pointer;background:rgba(255,255,255,.12);border:0;color:#fff;width:24px;height:24px;border-radius:50%;font-weight:900;font-size:14px;line-height:1}
.jp-p-tabs{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;padding:7px 10px;background:rgba(255,255,255,.03);border-bottom:1px solid rgba(255,255,255,.08)}
.jp-p-tab{pointer-events:auto;cursor:pointer;border:1px solid transparent;background:rgba(255,255,255,.05);color:#b7c6ec;border-radius:10px;padding:6px 2px;font-size:10px;font-weight:800;display:flex;flex-direction:column;align-items:center;gap:2px;position:relative}
.jp-p-tab.on{background:rgba(255,95,175,.22);border-color:rgba(255,120,190,.65);color:#fff}
.jp-p-tab .bdg{position:absolute;top:2px;right:4px;min-width:14px;height:14px;padding:0 3px;border-radius:9px;background:#ff3b6b;color:#fff;font-size:9px;display:flex;align-items:center;justify-content:center}
.jp-p-body{flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.jp-p-sec{font-size:10px;letter-spacing:.15em;text-transform:uppercase;color:#8ba7df;font-weight:800;margin-top:4px}
.jp-card{background:rgba(255,255,255,.055);border:1px solid rgba(190,210,255,.16);border-radius:14px;padding:10px 12px}
.jp-card.unread{border-color:rgba(255,105,180,.6);background:rgba(255,80,160,.11)}
.jp-msg-hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;font-weight:800;font-size:12px;color:#ffd0e8}
.jp-msg-hd small{font-size:10px;color:#8ca3d2;font-weight:600}
.jp-msg-txt{font-size:12.5px;color:#e7eeff;line-height:1.35}
.jp-mini-btn{pointer-events:auto;cursor:pointer;padding:6px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.22);background:rgba(123,232,255,.16);color:#e9f8ff;font:800 11px system-ui;letter-spacing:.04em}
.jp-mini-btn:hover{background:rgba(123,232,255,.28)}
.jp-mini-btn.pink{background:rgba(255,92,168,.26);border-color:rgba(255,130,195,.6);color:#fff}
.jp-mini-btn.ok{background:rgba(40,215,120,.26);border-color:rgba(70,240,145,.6);color:#e8fff2}
.jp-mini-btn[disabled]{opacity:.4;cursor:default}

/* GPS Map canvas */
.jp-gps-canvas{width:100%;aspect-ratio:1/1;border-radius:14px;border:1px solid rgba(123,232,255,.35);background:#0c1324;cursor:crosshair;display:block}

/* Decoder & Corkboard Puzzles */
.jp-osc{width:100%;height:110px;border-radius:12px;background:#050b16;border:1px solid rgba(60,240,170,.4);display:block}
.jp-sl-row{display:flex;align-items:center;gap:8px;font-size:11px;margin-top:6px}
.jp-sl-row span{width:68px;color:#9fc0f5;font-weight:800}
.jp-sl-row input[type=range]{flex:1;accent-color:#ff5ca8;pointer-events:auto}
.jp-board-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.jp-pin{pointer-events:auto;cursor:pointer;padding:9px 8px;border-radius:11px;border:2px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#f3f7ff;font:700 11px/1.25 system-ui;text-align:left;transition:border-color .12s,background .12s}
.jp-pin.sel{border-color:#ffd21f;background:rgba(255,210,31,.2)}
.jp-pin.linked{border-color:#35e89a;background:rgba(40,215,120,.18);opacity:.85}
.jp-pin small{display:block;font-size:9.5px;color:#9eb5e6;margin-top:3px;font-weight:600}

@keyframes jp-pulse{0%{transform:scale(.95);opacity:.85}100%{transform:scale(1.38);opacity:0}}
@keyframes jp-bar{from{height:4px}to{height:16px}}
`;

export function createPhoneUI(root, opts = {}) {
  if (!document.getElementById('jp-phone-style')) {
    const st = document.createElement('style');
    st.id = 'jp-phone-style';
    st.textContent = PHONE_CSS;
    document.head.appendChild(st);
  }
  const wrap = document.createElement('div');
  wrap.className = 'jp-phone-wrap';
  wrap.innerHTML = `
    <div class="jp-call-ov hidden" id="jp-call-ov">
      <div class="jp-call-card">
        <div class="jp-call-notch"></div>
        <div class="jp-call-sub" id="jp-call-sub">INCOMING CALL</div>
        <div class="jp-call-title" id="jp-call-title">JOHN PORK</div>
        <div class="jp-call-num" id="jp-call-num">Porksville Mobile · Verified</div>
        <div class="jp-call-ring" id="jp-call-av"></div>
        <div class="jp-call-live" id="jp-call-live">He is calling… Will you answer?</div>
        <div class="jp-call-btns" id="jp-call-btns"></div>
      </div>
    </div>
    <div class="jp-phone" id="jp-phone">
      <div class="jp-p-top">
        <span id="jp-p-time">12:00</span>
        <div class="jp-p-island"></div>
        <span style="display:flex;align-items:center;gap:8px">5G PORK <button class="jp-p-close" id="jp-p-close" aria-label="Close phone">×</button></span>
      </div>
      <div class="jp-p-tabs" id="jp-p-tabs">
        <button class="jp-p-tab on" data-tab="msgs">💬<span>Chat</span></button>
        <button class="jp-p-tab" data-tab="calls">📞<span>Calls</span></button>
        <button class="jp-p-tab" data-tab="gps">🗺️<span>GPS</span></button>
        <button class="jp-p-tab" data-tab="ev">🔎<span>Case</span></button>
        <button class="jp-p-tab" data-tab="gear">🐟<span>Gear</span></button>
        <button class="jp-p-tab" data-tab="mp">🌐<span>Co-op</span></button>
      </div>
      <div class="jp-p-body" id="jp-p-body"></div>
    </div>
  `;
  root.appendChild(wrap);

  const callOv = wrap.querySelector('#jp-call-ov');
  const callSub = wrap.querySelector('#jp-call-sub');
  const callTitle = wrap.querySelector('#jp-call-title');
  const callNum = wrap.querySelector('#jp-call-num');
  const callAv = wrap.querySelector('#jp-call-av');
  const callLive = wrap.querySelector('#jp-call-live');
  const callBtns = wrap.querySelector('#jp-call-btns');
  const phoneEl = wrap.querySelector('#jp-phone');
  const timeEl = wrap.querySelector('#jp-p-time');
  const tabsEl = wrap.querySelector('#jp-p-tabs');
  const bodyEl = wrap.querySelector('#jp-p-body');

  let open = false;
  let activeTab = 'msgs';
  let activeCall = null;
  let stateGetter = opts.getState || (() => ({}));
  let callbacks = opts.callbacks || {};

  // Decoder state (Mission 12)
  const dec = { f: 2.2, a: 0.45, p: 1.0, solved: false };
  // Corkboard selection state (Mission 13)
  let boardSel = null;
  const boardLinked = new Set();

  function setOpen(v, tab) {
    open = !!v;
    if (tab) activeTab = tab;
    phoneEl.classList.toggle('open', open);
    if (open) renderTab();
    callbacks.onPhoneToggle && callbacks.onPhoneToggle(open);
  }

  wrap.querySelector('#jp-p-close').onclick = () => setOpen(false);
  tabsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    activeTab = b.dataset.tab;
    tabsEl.querySelectorAll('.jp-p-tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === activeTab));
    callbacks.onSfx && callbacks.onSfx('click');
    renderTab();
  });

  function showIncomingCall(call) {
    activeCall = call;
    callSub.textContent = call.sub || 'INCOMING CALL';
    callTitle.textContent = call.callerName || 'JOHN PORK';
    callNum.textContent = call.callerTag || 'Porksville Mobile';
    callAv.innerHTML = CALLER_AVATARS[call.avatar || 'john_pork'] || CALLER_AVATARS.john_pork;
    callLive.innerHTML = esc(call.ringText || 'He is calling… Will you answer?');
    callBtns.innerHTML = `
      <button class="jp-cbtn dec" id="jp-c-dec">✕ Decline</button>
      <button class="jp-cbtn acc" id="jp-c-acc">📞 Accept</button>
    `;
    callOv.classList.remove('hidden');
    callbacks.onRing && callbacks.onRing(true);

    const resolveChoice = (accepted) => {
      callbacks.onRing && callbacks.onRing(false);
      callbacks.onSfx && callbacks.onSfx(accepted ? 'call_accept' : 'call_decline');
      if (accepted) {
        callSub.textContent = 'CONNECTED · 00:04';
        callLive.innerHTML = `<div class="jp-call-wave"><i></i><i></i><i></i><i></i><i></i></div><div>${esc(call.acceptLine || '“Answer me… Tim Cheese is here… protect the Flopper!” *STATIC*')}</div>`;
        callBtns.innerHTML = `<button class="jp-cbtn end" id="jp-c-end">Hang Up</button>`;
        wrap.querySelector('#jp-c-end').onclick = () => {
          callOv.classList.add('hidden');
          const done = activeCall;
          activeCall = null;
          callbacks.onCallResolved && callbacks.onCallResolved(done, true);
        };
      } else {
        callSub.textContent = 'CALL DECLINED';
        callLive.innerHTML = `<div>${esc(call.declineLine || 'You declined the call. Seconds later, your phone buzzes…')}</div>`;
        callBtns.innerHTML = `<button class="jp-cbtn end" id="jp-c-end">Continue</button>`;
        wrap.querySelector('#jp-c-end').onclick = () => {
          callOv.classList.add('hidden');
          const done = activeCall;
          activeCall = null;
          callbacks.onCallResolved && callbacks.onCallResolved(done, false);
        };
      }
    };
    wrap.querySelector('#jp-c-acc').onclick = () => resolveChoice(true);
    wrap.querySelector('#jp-c-dec').onclick = () => resolveChoice(false);
  }

  function renderGPS(st) {
    const cv = bodyEl.querySelector('#jp-gps-cv');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.fillStyle = '#0c1324';
    ctx.fillRect(0, 0, W, H);
    const toX = (x) => ((x + 200) / 400) * W;
    const toY = (z) => ((z + 200) / 400) * H;
    // Roads
    ctx.strokeStyle = '#253352';
    ctx.lineWidth = 7;
    for (const r of [-150, -68, 0, 68, 150]) {
      ctx.beginPath(); ctx.moveTo(toX(r), 0); ctx.lineTo(toX(r), H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, toY(r)); ctx.lineTo(W, toY(r)); ctx.stroke();
    }
    // Zones
    for (const z of (st.zones || [])) {
      if (z.underground && !st.inUnderground) continue;
      ctx.fillStyle = z.color || 'rgba(255,100,180,.28)';
      ctx.globalAlpha = 0.25;
      ctx.beginPath(); ctx.arc(toX(z.x), toY(z.z), Math.max(10, (z.r || 18) * W / 400), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#dbe7ff';
      ctx.font = 'bold 9px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(z.short || z.name.slice(0, 14), toX(z.x), toY(z.z) - 6);
    }
    // Vehicles
    for (const v of (st.vehicles || [])) {
      ctx.fillStyle = '#6be6ff';
      ctx.fillRect(toX(v.x) - 3, toY(v.z) - 3, 6, 6);
    }
    // Active mission objective
    if (st.missionTarget) {
      ctx.strokeStyle = '#ffd21f';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(toX(st.missionTarget.x), toY(st.missionTarget.z), 8, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffd21f';
      ctx.beginPath(); ctx.arc(toX(st.missionTarget.x), toY(st.missionTarget.z), 3.5, 0, Math.PI * 2); ctx.fill();
    }
    // Custom waypoint
    if (st.customWaypoint) {
      ctx.strokeStyle = '#ff5ca8';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(toX(st.customWaypoint.x), toY(st.customWaypoint.z), 6, 0, Math.PI * 2); ctx.stroke();
    }
    // Player arrow
    if (st.player) {
      const px = toX(st.player.x), py = toY(st.player.z);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-(st.player.yaw || 0));
      ctx.fillStyle = '#35e89a';
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  function renderOscilloscope(targets) {
    const cv = bodyEl.querySelector('#jp-osc-cv');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.fillStyle = '#050b16'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(80,140,220,.18)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
    const t = targets || { f: 4.5, a: 0.75, p: 2.4 };
    const drawWave = (f, a, p, col, lw) => {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
      for (let x = 0; x <= W; x += 2) {
        const u = (x / W) * Math.PI * 2;
        const y = H / 2 - Math.sin(u * f + p) * (H * 0.38 * a);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    drawWave(t.f, t.a, t.p, 'rgba(255,95,175,0.65)', 3);
    drawWave(dec.f, dec.a, dec.p, '#35e89a', 2.2);
    const errF = Math.abs(dec.f - t.f) / 6;
    const errA = Math.abs(dec.a - t.a);
    const errP = Math.abs(((dec.p - t.p + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / Math.PI;
    const match = Math.max(0, Math.round((1 - (errF * 0.45 + errA * 0.35 + errP * 0.25)) * 100));
    const lbl = bodyEl.querySelector('#jp-dec-pct');
    if (lbl) lbl.textContent = `${match}% SIGNAL LOCK`;
    if (match >= 91 && !dec.solved) {
      dec.solved = true;
      callbacks.onDecoderSolved && callbacks.onDecoderSolved();
      renderTab();
    }
  }

  function renderTab() {
    const st = stateGetter();
    tabsEl.querySelectorAll('.jp-p-tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === activeTab));
    // Unread badge
    const unread = (st.messages || []).filter((m) => m.unread).length;
    const msgTab = tabsEl.querySelector('[data-tab="msgs"]');
    const oldB = msgTab.querySelector('.bdg');
    if (oldB) oldB.remove();
    if (unread > 0 && activeTab !== 'msgs') {
      const b = document.createElement('i'); b.className = 'bdg'; b.textContent = String(unread);
      msgTab.appendChild(b);
    }

    if (activeTab === 'msgs') {
      (st.messages || []).forEach((m) => { m.unread = false; });
      const msgs = [...(st.messages || [])].reverse();
      bodyEl.innerHTML = `<div class="jp-p-sec">PorkChat Messages (${msgs.length})</div>` +
        (msgs.length ? msgs.map((m) => `
          <div class="jp-card ${m.hot ? 'unread' : ''}">
            <div class="jp-msg-hd"><span>${esc(m.from)}</span><small>${esc(m.time || 'Just now')}</small></div>
            <div class="jp-msg-txt">${esc(m.text)}</div>
          </div>`).join('') : `<div class="jp-card">No messages yet. Answer the call!</div>`);
    } else if (activeTab === 'calls') {
      const contacts = [
        { id: 'john_pork', name: 'John Pork', sub: 'Last seen: Penthouse Tower', avatar: 'john_pork' },
        { id: 'detective_pig', name: 'Detective Pig', sub: 'Porksville P.D.', avatar: 'detective_pig' },
        { id: 'tim_cheese', name: 'Tim Cheese', sub: 'Cheddar Corp (Suspicious)', avatar: 'tim_cheese' },
        { id: 'sir_flopper', name: 'Sir Flopper', sub: 'The Pork Underground 🐟', avatar: 'sir_flopper' },
        { id: 'unknown', name: 'Unknown Number', sub: 'Blocked Caller ID', avatar: 'unknown' },
      ];
      bodyEl.innerHTML = `
        <div class="jp-p-sec">Contacts · Tap to Call</div>
        ${contacts.map((c) => `
          <div class="jp-card" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div><b style="color:#fff">${esc(c.name)}</b><div style="font-size:11px;color:#9eb5e6">${esc(c.sub)}</div></div>
            <button class="jp-mini-btn ok" data-dial="${c.id}">📞 Call</button>
          </div>`).join('')}
        <div class="jp-p-sec">Voicemails & Call Log</div>
        ${(st.voicemails || []).map((v) => `
          <div class="jp-card">
            <div class="jp-msg-hd"><span>🎙️ ${esc(v.from)}</span><small>${esc(v.tag || 'Voicemail')}</small></div>
            <div class="jp-msg-txt">“${esc(v.text)}”</div>
          </div>`).join('') || `<div class="jp-card">No voicemails recorded yet.</div>`}
      `;
      bodyEl.querySelectorAll('[data-dial]').forEach((b) => {
        b.onclick = () => callbacks.onDialContact && callbacks.onDialContact(b.dataset.dial);
      });
    } else if (activeTab === 'gps') {
      bodyEl.innerHTML = `
        <div class="jp-p-sec">Porksville Live GPS · Tap Map to Pin Waypoint</div>
        <canvas id="jp-gps-cv" class="jp-gps-canvas" width="320" height="320"></canvas>
        <div class="jp-card" style="font-size:11.5px;display:flex;justify-content:space-between;align-items:center;gap:6px">
          <span>🟡 Objective · 🟢 You · 🔵 Cars</span>
          <button class="jp-mini-btn" id="jp-gps-clr">Clear Pin</button>
        </div>
        <div class="jp-p-sec">Fast-Mark Landmarks</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          ${(st.zones || []).filter((z) => !z.underground).map((z) => `<button class="jp-mini-btn" data-wp="${z.x},${z.z}">${esc(z.short || z.name)}</button>`).join('')}
        </div>
      `;
      renderGPS(st);
      const cv = bodyEl.querySelector('#jp-gps-cv');
      cv.onclick = (ev) => {
        const r = cv.getBoundingClientRect();
        const wx = ((ev.clientX - r.left) / r.width) * 400 - 200;
        const wz = ((ev.clientY - r.top) / r.height) * 400 - 200;
        callbacks.onSetWaypoint && callbacks.onSetWaypoint({ x: Math.round(wx), z: Math.round(wz) });
        renderGPS(stateGetter());
      };
      bodyEl.querySelector('#jp-gps-clr').onclick = () => { callbacks.onSetWaypoint && callbacks.onSetWaypoint(null); renderGPS(stateGetter()); };
      bodyEl.querySelectorAll('[data-wp]').forEach((b) => {
        b.onclick = () => {
          const [x, z] = b.dataset.wp.split(',').map(Number);
          callbacks.onSetWaypoint && callbacks.onSetWaypoint({ x, z });
          renderGPS(stateGetter());
        };
      });
    } else if (activeTab === 'ev') {
      const mId = st.missionId || 1;
      const showDec = mId === 12 && !st.decoderSolved;
      const showBoard = mId === 13 && !st.corkboardSolved;
      const pairs = st.corkboardPairs || [];
      let html = '';
      if (showDec) {
        html += `
          <div class="jp-p-sec">📡 MISSION 12 · SIGNAL DECODER</div>
          <div class="jp-card unread">
            <div style="display:flex;justify-content:space-between;margin-bottom:6px"><b style="color:#35e89a">Align Green Wave to Pink Signal</b><b id="jp-dec-pct">0%</b></div>
            <canvas id="jp-osc-cv" class="jp-osc" width="310" height="110"></canvas>
            <div class="jp-sl-row"><span>Frequency</span><input type="range" id="jp-dec-f" min="1" max="7" step="0.1" value="${dec.f}"></div>
            <div class="jp-sl-row"><span>Amplitude</span><input type="range" id="jp-dec-a" min="0.2" max="1" step="0.02" value="${dec.a}"></div>
            <div class="jp-sl-row"><span>Phase</span><input type="range" id="jp-dec-p" min="0" max="6.28" step="0.08" value="${dec.p}"></div>
          </div>`;
      }
      if (showBoard) {
        const cards = [];
        pairs.forEach((p, idx) => {
          cards.push({ key: `L${idx}`, pair: idx, side: 'L', title: p.a, sub: p.aSub });
          cards.push({ key: `R${idx}`, pair: idx, side: 'R', title: p.b, sub: p.bSub });
        });
        // deterministic shuffle
        const order = [0, 5, 2, 7, 4, 1, 6, 3].filter((i) => i < cards.length);
        html += `
          <div class="jp-p-sec">🧵 MISSION 13 · CONSPIRACY CORKBOARD (${boardLinked.size}/${pairs.length} Linked)</div>
          <div class="jp-card unread">
            <div style="font-size:11.5px;color:#ffd0e8;margin-bottom:8px">Tap two matching clues to pin red yarn and expose the mastermind!</div>
            <div class="jp-board-grid">
              ${order.map((i) => {
                const c = cards[i];
                const isL = boardLinked.has(c.pair);
                const isS = boardSel && boardSel.key === c.key;
                return `<button class="jp-pin ${isL ? 'linked' : ''} ${isS ? 'sel' : ''}" data-pin="${c.key}" data-pair="${c.pair}" ${isL ? 'disabled' : ''}>${esc(c.title)}<small>${esc(c.sub)}</small></button>`;
              }).join('')}
            </div>
          </div>`;
      }
      html += `<div class="jp-p-sec">Evidence Collected (${(st.collectedClues || []).length})</div>` +
        ((st.collectedClues || []).map((c) => `
          <div class="jp-card">
            <div class="jp-msg-hd"><span>📸 ${esc(c.title)}</span><small>${esc(c.zone || 'Porksville')}</small></div>
            <div class="jp-msg-txt">${esc(c.desc)}</div>
          </div>`).join('') || `<div class="jp-card">Search crime scenes to photograph evidence.</div>`);
      html += `<div class="jp-p-sec">Lore Archive · Meme History vs Fictional Story</div>` +
        (st.lore || []).map((l) => `
          <div class="jp-card">
            <div class="jp-msg-hd"><span>${esc(l.title)}</span><small>${esc(l.tag)}</small></div>
            <div class="jp-msg-txt">${esc(l.text)}</div>
          </div>`).join('');
      bodyEl.innerHTML = html;

      if (showDec) {
        const targets = st.decoderTargets || { f: 4.5, a: 0.75, p: 2.4 };
        renderOscilloscope(targets);
        bodyEl.querySelector('#jp-dec-f').oninput = (e) => { dec.f = +e.target.value; renderOscilloscope(targets); };
        bodyEl.querySelector('#jp-dec-a').oninput = (e) => { dec.a = +e.target.value; renderOscilloscope(targets); };
        bodyEl.querySelector('#jp-dec-p').oninput = (e) => { dec.p = +e.target.value; renderOscilloscope(targets); };
      }
      if (showBoard) {
        bodyEl.querySelectorAll('[data-pin]').forEach((btn) => {
          btn.onclick = () => {
            const key = btn.dataset.pin, pair = +btn.dataset.pair;
            if (!boardSel) { boardSel = { key, pair }; callbacks.onSfx && callbacks.onSfx('click'); renderTab(); return; }
            if (boardSel.key === key) { boardSel = null; renderTab(); return; }
            if (boardSel.pair === pair) {
              boardLinked.add(pair);
              boardSel = null;
              callbacks.onSfx && callbacks.onSfx('clue');
              if (boardLinked.size >= pairs.length) callbacks.onCorkboardSolved && callbacks.onCorkboardSolved();
            } else {
              boardSel = null;
              callbacks.onSfx && callbacks.onSfx('call_decline');
            }
            renderTab();
          };
        });
      }
    } else if (activeTab === 'gear') {
      const flCount = (st.goldenFloppers || []).length;
      bodyEl.innerHTML = `
        <div class="jp-p-sec">Detective Rank & Progression</div>
        <div class="jp-card">
          <div style="display:flex;justify-content:space-between"><b>Level ${st.level || 1} · ${esc(st.rank || 'Rookie Snooper')}</b><b style="color:#ffd21f">${st.xp || 0} XP</b></div>
          <div style="font-size:11.5px;color:#9fc0f5;margin-top:4px">🐟 Live Floppers in Pocket: <b>${st.flopperAmmo || 0}</b> · 🌟 Golden Floppers: <b>${flCount}/8</b></div>
        </div>
        <div class="jp-p-sec">Unlockable Outfits</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          ${(st.outfits || []).map((o) => {
            const unlocked = st.unlockedOutfits && st.unlockedOutfits.includes(o.id);
            const eq = st.currentOutfit === o.id;
            return `<div class="jp-card" style="padding:8px">
              <b style="font-size:12px">${esc(o.name)}</b>
              <div style="font-size:10px;color:#9eb5e6;margin:2px 0 6px">${esc(o.req)}</div>
              <button class="jp-mini-btn ${eq ? 'ok' : 'pink'}" data-outfit="${o.id}" ${!unlocked ? 'disabled' : ''}>${eq ? 'Equipped ✓' : unlocked ? 'Equip' : 'Locked'}</button>
            </div>`;
          }).join('')}
        </div>
        <div class="jp-p-sec">Garage · Summon Vehicle Nearby</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          <button class="jp-mini-btn" data-summon="cruiser">🚓 PPD Cruiser</button>
          <button class="jp-mini-btn pink" data-summon="hamborghini">🏎️ Ham-Borghini</button>
          <button class="jp-mini-btn" data-summon="cheddar_van">🧀 Cheddar Van</button>
          <button class="jp-mini-btn ok" data-summon="floppermobile" ${(st.level >= 2 || flCount >= 2) ? '' : 'disabled'}>🐟 Floppermobile ${(st.level >= 2 || flCount >= 2) ? '' : '(Lv2 or 2🐟)'}</button>
        </div>
        <div class="jp-p-sec">Achievements (${(st.unlockedAch || []).length}/${(st.achievements || []).length})</div>
        ${(st.achievements || []).map((a) => {
          const got = (st.unlockedAch || []).includes(a.id);
          return `<div class="jp-card" style="opacity:${got ? 1 : 0.48};padding:7px 10px">
            <b>${got ? '🏆' : '🔒'} ${esc(a.name)}</b>
            <div style="font-size:11px;color:#a9bee8">${esc(a.desc)}</div>
          </div>`;
        }).join('')}
      `;
      bodyEl.querySelectorAll('[data-outfit]').forEach((b) => {
        b.onclick = () => { callbacks.onEquipOutfit && callbacks.onEquipOutfit(b.dataset.outfit); renderTab(); };
      });
      bodyEl.querySelectorAll('[data-summon]').forEach((b) => {
        b.onclick = () => { callbacks.onSummonVehicle && callbacks.onSummonVehicle(b.dataset.summon); setOpen(false); };
      });
    } else if (activeTab === 'mp') {
      const mp = st.multiplayer || { mode: 'coop', room: 'PORK-7742', partnerOn: false };
      bodyEl.innerHTML = `
        <div class="jp-p-sec">PorkNet Multiplayer & Co-op Architecture</div>
        <div class="jp-card">
          <div style="font-size:12px;color:#dbe7ff;margin-bottom:8px">Room Code: <b style="color:#7be8ff;letter-spacing:.12em">${esc(mp.room)}</b> · Status: <b style="color:#35e89a">Ready (Local + WebSocket Hook)</b></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">
            ${[
              ['coop', '🕵️ Co-op Investigation'],
              ['hunt', '🔎 Competitive Clue Hunt'],
              ['hide', '🧀 Tim Cheese Hide & Seek'],
              ['roam', '🚗 Free-Roam Lobby'],
            ].map(([id, lbl]) => `<button class="jp-mini-btn ${mp.mode === id ? 'pink' : ''}" data-mpmode="${id}">${lbl}</button>`).join('')}
          </div>
          <button class="jp-mini-btn ${mp.partnerOn ? 'ok' : 'pink'}" id="jp-mp-partner" style="width:100%;padding:9px">
            ${mp.partnerOn ? '✓ AI Co-op Partner “Agent Hammy” Active (Tap to Dismiss)' : '+ Spawn AI Co-op Partner “Agent Hammy” Now'}
          </button>
          <div style="font-size:11px;color:#9eb5e6;margin-top:8px">Agent Hammy follows your investigation, rides shotgun, throws Floppers at suspects, and calls out nearby Golden Floppers!</div>
        </div>
      `;
      bodyEl.querySelectorAll('[data-mpmode]').forEach((b) => {
        b.onclick = () => { callbacks.onMultiplayerMode && callbacks.onMultiplayerMode(b.dataset.mpmode); renderTab(); };
      });
      bodyEl.querySelector('#jp-mp-partner').onclick = () => {
        callbacks.onTogglePartner && callbacks.onTogglePartner();
        renderTab();
      };
    }
  }

  return {
    setOpen,
    isOpen: () => open,
    isCallActive: () => !!activeCall,
    dismissCall: () => {
      activeCall = null;
      callOv.classList.add('hidden');
      callbacks.onRing && callbacks.onRing(false);
    },
    toggle: (tab) => setOpen(!open, tab),
    openPuzzle: (tab = 'ev') => setOpen(true, tab),
    showIncomingCall,
    refresh: () => { if (open) renderTab(); },
    updateClock(hour) {
      const hh = Math.floor(((hour % 24) + 24) % 24);
      const mm = Math.floor((hour - Math.floor(hour)) * 60);
      timeEl.textContent = `${String(hh).padStart(2, '0')}:${String(Math.abs(mm)).padStart(2, '0')}`;
      if (open && activeTab === 'gps') renderGPS(stateGetter());
    },
    resetPuzzles() { dec.solved = false; boardSel = null; boardLinked.clear(); },
  };
}
