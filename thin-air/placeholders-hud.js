// THIN AIR — placeholder HUD + menu screens (DOM). Same API as the art helper's hud.js:
//   createHud(root) -> { update(h, dt), show(screen, data), hide(screen?), toast(text, kind), setLayout(mobile) }
// INTEGRATION: hud.createHud (swap the import in main.js)
//
// Screen data (core -> hud): every screen gets `data.onAction(action, payload)`; buttons carry data-act.
//   title    { best, summits, unlocked, onAction('play'|'settings') }
//   setup    { cfg, suits[{name,look}], sections[{idx,name,camp,alt,locked}], onAction('start', cfg)|('back') }
//   pause    { onAction('resume'|'settings'|'restart'|'quit') }
//   settings { settings, onChange(key, value), onAction('back') }
//   camp     { camp{name,alt}, next{name,blurb}, time, stats, team[{name,o2,color}], onAction('continue'|'quit') }
//   fell     { camp{name,alt}, reason, onAction('retry'|'quit') }
//   summit   { stats, cfg, best, onAction('again'|'title') }

const CSS = `
#ta-hud{position:fixed;inset:0;pointer-events:none;z-index:5;font:600 14px/1.25 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;-webkit-user-select:none;user-select:none}
#ta-hud .pn{background:rgba(8,16,40,.62);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:8px 10px;backdrop-filter:blur(4px)}
#ta-hud .ts{text-shadow:0 1px 2px #000,0 0 6px rgba(0,0,0,.6)}
#ta-hud .tl{position:absolute;left:14px;top:12px;min-width:220px}
#ta-hud .alt{font-size:30px;font-weight:800;letter-spacing:.5px}
#ta-hud .sec{font-size:13px;opacity:.9;text-transform:uppercase;letter-spacing:1.2px}
#ta-hud .bar{height:6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:4px}
#ta-hud .bar>i{display:block;height:100%;background:#6cc04a;width:0}
#ta-hud .small{font-size:12px;opacity:.85}
#ta-hud .tr{position:absolute;right:14px;top:12px;min-width:210px}
#ta-hud .mate{display:flex;align-items:center;gap:6px;margin:3px 0;font-size:13px}
#ta-hud .dot{width:10px;height:10px;border-radius:50%;border:2px solid #fff;flex:none}
#ta-hud .mate .st{margin-left:auto;font-size:11px;opacity:.85;text-transform:uppercase}
#ta-hud .mate .st.bad{color:#ff6a5a;opacity:1}
#ta-hud .bl{position:absolute;left:14px;bottom:14px;display:flex;gap:10px;align-items:flex-end}
#ta-hud .o2{width:84px;text-align:center}
#ta-hud .tank{position:relative;width:34px;height:96px;margin:4px auto;border:2px solid #fff;border-radius:8px;overflow:hidden;background:rgba(0,0,0,.35)}
#ta-hud .tank>i{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(#5fd0ff,#2a8fe0)}
#ta-hud .pips{display:flex;gap:3px;justify-content:center;margin-top:3px}
#ta-hud .pips b{width:9px;height:9px;border-radius:2px;background:rgba(255,255,255,.22)}
#ta-hud .pips b.on{background:#5fd0ff}
#ta-hud .vit{width:170px}
#ta-hud .lbl{font-size:11px;letter-spacing:1px;opacity:.85;text-transform:uppercase;margin-top:5px}
#ta-hud .warns{position:absolute;left:0;right:0;top:86px;text-align:center}
#ta-hud .warn{display:inline-block;margin:3px;padding:5px 14px;border-radius:8px;background:rgba(200,30,30,.82);font-size:20px;font-weight:900;letter-spacing:1.5px;animation:taBlink .6s infinite alternate}
@keyframes taBlink{from{opacity:1}to{opacity:.55}}
#ta-hud .toasts{position:absolute;left:0;right:0;top:14px;text-align:center}
#ta-hud .toast{display:inline-block;margin:3px auto;padding:6px 14px;border-radius:8px;background:rgba(8,16,40,.78);font-size:16px;transition:opacity .4s}
#ta-hud .toast.good{background:rgba(30,120,60,.85)} #ta-hud .toast.bad{background:rgba(170,30,30,.88)} #ta-hud .toast.warn{background:rgba(170,110,10,.88)} #ta-hud .toast.halluc{background:rgba(110,50,190,.9)}
#ta-hud .meters{position:absolute;left:50%;top:62%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px}
#ta-hud .meter{width:240px}
#ta-hud .track{position:relative;height:12px;border-radius:6px;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.35)}
#ta-hud .track .zone{position:absolute;top:0;bottom:0;background:rgba(108,192,74,.65);border-radius:4px}
#ta-hud .track .cur{position:absolute;top:-3px;bottom:-3px;width:4px;margin-left:-2px;background:#fff;border-radius:2px;box-shadow:0 0 4px #000}
#ta-hud .track.bal .zone{left:35%;width:30%}
#ta-hud .axes{display:flex;gap:16px}
#ta-hud .axe{width:42px;height:42px;border-radius:50%;border:3px solid rgba(255,255,255,.5);display:flex;align-items:center;justify-content:center;font-weight:900}
#ta-hud .axe.planted{border-color:#6cc04a;background:rgba(108,192,74,.35)} #ta-hud .axe.swing{border-color:#ffd23a}
#ta-hud .prompts{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:5px}
#ta-hud .prompt{padding:5px 12px;border-radius:8px;background:rgba(8,16,40,.7);font-size:15px}
#ta-hud .prompt.urgent{background:rgba(200,120,0,.9);font-size:18px;font-weight:900}
#ta-hud .key{display:inline-block;min-width:22px;padding:1px 6px;margin-right:7px;border-radius:5px;background:#fff;color:#0b1d4a;font-weight:900;text-align:center}
#ta-hud .calls{position:absolute;left:14px;top:42%;width:min(380px,46vw)}
#ta-hud .call{margin:3px 0;padding:4px 9px;border-radius:8px;background:rgba(8,16,40,.62);font-size:14px;transition:opacity .5s}
#ta-hud .call b{margin-right:6px}
#ta-hud .cross{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:rgba(255,255,255,.75);box-shadow:0 0 3px #000}
#ta-hud .pings{position:absolute;inset:0}
#ta-hud .ping{position:absolute;transform:translate(-50%,-100%);font-size:12px;font-weight:800;padding:2px 7px;border-radius:7px;background:rgba(255,210,58,.92);color:#0b1d4a;white-space:nowrap}
#ta-hud .ping.nothing{background:rgba(200,120,255,.92)}
#ta-hud .ping:after{content:"";position:absolute;left:50%;bottom:-7px;margin-left:-5px;border:5px solid transparent;border-top-color:inherit}
#ta-hud .screen{position:absolute;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 35%,rgba(20,40,96,.55),rgba(3,8,24,.86));overflow:auto;padding:16px;box-sizing:border-box}
#ta-hud .screen.clear{background:linear-gradient(rgba(3,8,24,.15),rgba(3,8,24,.55))}
#ta-hud .card{max-width:760px;width:100%;text-align:center}
#ta-hud .word{font:900 clamp(56px,12vw,124px)/.9 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.06em;color:#fff;text-shadow:0 4px 0 #2a5bd7,0 10px 30px rgba(0,0,0,.6);margin:0}
#ta-hud .word span{display:inline-block;transform:translateY(-.06em) scaleY(1.06);color:#e9f6ff}
#ta-hud .sub{font-size:16px;letter-spacing:4px;text-transform:uppercase;opacity:.9;margin:14px 0 26px}
#ta-hud h2{font-size:30px;margin:0 0 6px;font-weight:900;letter-spacing:1px}
#ta-hud h3{font-size:13px;margin:16px 0 6px;letter-spacing:2px;text-transform:uppercase;opacity:.8}
#ta-hud .btn{pointer-events:auto;display:inline-block;margin:6px;padding:12px 26px;border-radius:12px;border:2px solid #fff;background:#fff;color:#0b1d4a;font:900 17px system-ui,sans-serif;letter-spacing:1px;cursor:pointer;text-transform:uppercase}
#ta-hud .btn.alt{background:transparent;color:#fff}
#ta-hud .btn:hover,#ta-hud .btn:focus{background:#6cc04a;border-color:#6cc04a;color:#fff;outline:none}
#ta-hud .seg{display:inline-flex;flex-wrap:wrap;justify-content:center;gap:6px}
#ta-hud .opt{pointer-events:auto;padding:8px 14px;border-radius:10px;border:2px solid rgba(255,255,255,.4);background:rgba(8,16,40,.5);color:#fff;font:800 14px system-ui,sans-serif;cursor:pointer}
#ta-hud .opt.on{border-color:#6cc04a;background:rgba(108,192,74,.35)}
#ta-hud .opt[disabled]{opacity:.35;cursor:default}
#ta-hud .suit{display:inline-flex;flex-direction:column;align-items:center;gap:4px;width:84px}
#ta-hud .sw{width:34px;height:34px;border-radius:50%;border:3px solid #fff}
#ta-hud .stats{display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;text-align:left;max-width:440px;margin:12px auto;font-size:16px}
#ta-hud .stats div:nth-child(odd){opacity:.8} #ta-hud .stats div:nth-child(even){text-align:right;font-weight:900}
#ta-hud .set{display:grid;grid-template-columns:1fr 1.3fr;gap:10px 16px;align-items:center;max-width:460px;margin:10px auto;text-align:left}
#ta-hud .set input[type=range]{width:100%}
#ta-hud .note{font-size:13px;opacity:.75;margin-top:16px}
#ta-hud.mobile .tl{transform:scale(.8);transform-origin:0 0} #ta-hud.mobile .tr{transform:scale(.75);transform-origin:100% 0}
#ta-hud.mobile .bl{left:8px;bottom:auto;top:104px;transform:scale(.62);transform-origin:0 0} #ta-hud.mobile .toasts{top:236px;font-size:13px} #ta-hud.mobile .toast{font-size:13px;max-width:92vw} #ta-hud.mobile .warns{top:24%}
#ta-hud.mobile .prompts{bottom:auto;top:56%} #ta-hud.mobile .calls{top:auto;bottom:310px;left:auto;right:8px;width:56vw} #ta-hud.mobile .call{font-size:12px}
#ta-hud.mobile .meters{top:44%} #ta-hud.mobile .meter{width:180px}
#ta-hud.mobile .word{font-size:64px}
#ta-hud.mobile .btn{padding:10px 18px;font-size:15px}
`;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const hex = (n) => "#" + (n >>> 0).toString(16).padStart(6, "0");
const fmt = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, "0")}`; };
const num = (n) => Math.round(n).toLocaleString("en-US");
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

export function createHud(root = document.body) {
  if (!document.getElementById("ta-hud-css")) { const st = el("style"); st.id = "ta-hud-css"; st.textContent = CSS; document.head.appendChild(st); }
  const H = el("div"); H.id = "ta-hud"; root.appendChild(H);
  const play = el("div", "play"); H.appendChild(play);
  play.innerHTML = `
    <div class="tl pn ts"><div class="sec" data-id="sec"></div><div class="alt" data-id="alt"></div>
      <div class="small" data-id="camp"></div><div class="bar"><i data-id="prog"></i></div>
      <div class="small" style="margin-top:5px" data-id="clock"></div></div>
    <div class="tr pn ts" data-id="team"></div>
    <div class="bl ts"><div class="o2 pn"><div class="lbl">O2</div><div class="tank"><i data-id="tank"></i></div>
      <div data-id="o2pct" style="font-weight:900"></div><div class="pips" data-id="pips"></div><div class="small" data-id="bottles"></div></div>
      <div class="vit pn"><div class="lbl">Stamina</div><div class="bar"><i data-id="stam"></i></div>
      <div class="lbl">Hypoxia</div><div class="bar"><i data-id="hyp" style="background:#b07aff"></i></div>
      <div class="lbl">Rope</div><div class="bar"><i data-id="rope" style="background:#ff3d7f"></i></div>
      <div class="small" style="margin-top:6px" data-id="obj"></div></div></div>
    <div class="cross" data-id="cross"></div>
    <div class="pings" data-id="pings"></div>
    <div class="calls" data-id="calls"></div>
    <div class="warns" data-id="warns"></div>
    <div class="toasts" data-id="toasts"></div>
    <div class="meters ts" data-id="meters">
      <div class="meter" data-id="mFall"><div class="lbl" style="text-align:center">BRACE WINDOW</div><div class="track"><i class="zone" data-id="fallZone" style="left:0;width:100%;background:rgba(255,160,40,.65)"></i><i class="cur" data-id="fallCur"></i></div></div>
      <div class="meter" data-id="mRhythm"><div class="lbl" style="text-align:center" data-id="rLbl">STEP RHYTHM</div><div class="track"><i class="zone" data-id="rZone"></i><i class="cur" data-id="rCur"></i></div></div>
      <div class="meter" data-id="mSlip"><div class="bar" style="height:4px"><i data-id="slip" style="background:#ffb020"></i></div></div>
      <div class="meter" data-id="mBal"><div class="lbl" style="text-align:center">BALANCE</div><div class="track bal"><i class="zone"></i><i class="cur" data-id="bCur"></i></div></div>
      <div class="axes" data-id="mAxes"><div class="axe" data-id="axL">L</div><div class="axe" data-id="axR">R</div></div>
      <div class="meter" data-id="mBusy"><div class="lbl" style="text-align:center" data-id="busyLbl"></div><div class="bar"><i data-id="busy" style="background:#5fd0ff"></i></div></div>
    </div>
    <div class="prompts" data-id="prompts"></div>`;
  const R = {}; for (const e of play.querySelectorAll("[data-id]")) R[e.dataset.id] = e;
  const screens = el("div"); H.appendChild(screens);
  const shown = new Map();
  const toasts = [];
  const calls = [];
  let last = {};
  const setText = (e, t) => { if (e._t !== t) { e._t = t; e.textContent = t; } };
  const setHTML = (e, t) => { if (e._h !== t) { e._h = t; e.innerHTML = t; } };
  const show = (e, on) => { const v = on ? "" : "none"; if (e.style.display !== v) e.style.display = v; };

  function update(h, dt = 0.016) {
    if (!h) return;
    last = h;
    show(play, true);
    setText(R.sec, h.section ? h.section.name : "");
    setText(R.alt, `${num(h.alt)} m`);
    setText(R.camp, h.nextCamp ? `${h.nextCamp.name} · ${num(h.nextCamp.alt)} m · ${h.nextCamp.dist} m to go` : "");
    R.prog.style.width = `${Math.round((h.progress || 0) * 100)}%`;
    const T = h.timer || {};
    setHTML(R.clock, `${esc(T.clock || "")} ${h.night > 0.5 ? "· night" : ""} ${T.late ? '<span style="color:#ff6a5a">· PAST TURNAROUND</span>' : T.turnaround ? `· turn around ${esc(T.turnaround)}` : ""}`);
    // team
    setHTML(R.team, (h.team || []).map((m) => {
      const bad = /fall|hang|O2/.test(m.status);
      return `<div class="mate"><span class="dot" style="background:${hex(m.color)}"></span><span>${esc(m.isLocal && m.name !== "You" ? m.name + " (you)" : m.name)}</span><span class="st ${bad ? "bad" : ""}">${esc(m.status)}</span><span class="small">${m.isLocal ? "" : Math.round(m.dist) + "m"}</span></div>`;
    }).join("") || '<div class="small">Solo climb</div>');
    // O2: the gauge shows o2Shown (it can lie at high hypoxia)
    const shownO2 = h.o2Shown ?? h.o2;
    R.tank.style.height = `${Math.round(Math.max(0, Math.min(1, shownO2)) * 100)}%`;
    setText(R.o2pct, `${Math.round(shownO2 * 100)}%`);
    setHTML(R.pips, [1, 2, 3, 4].map((i) => `<b class="${(h.flowSet ?? 0) >= i ? "on" : ""}"></b>`).join(""));
    setText(R.bottles, `flow ${h.flowSet ?? 0} · spare ${h.bottles ?? 0}`);
    R.stam.style.width = `${Math.round((h.stamina ?? 1) * 100)}%`;
    R.stam.style.background = h.stamina < 0.2 ? "#ff6a5a" : "#6cc04a";
    R.hyp.style.width = `${Math.round((h.hypoxia ?? 0) * 100)}%`;
    R.rope.style.width = `${Math.round((h.ropeTension ?? 0) * 100)}%`;
    setText(R.obj, h.objective || "");
    // warnings
    setHTML(R.warns, (h.warnings || []).map((w) => `<span class="warn">${esc(w)}</span>`).join("<br>"));
    // prompts
    setHTML(R.prompts, (h.prompts || []).slice(0, 4).map((p) => `<div class="prompt ${p.urgent ? "urgent" : ""}"><span class="key">${esc(p.key)}</span>${esc(p.text)}</div>`).join(""));
    // meters
    const F = h.falling;
    show(R.mFall, !!F && h.mode !== "fall");
    if (F) { R.fallCur.style.left = `${Math.min(100, (F.t / F.window) * 100)}%`; R.fallZone.style.background = F.braced ? "rgba(108,192,74,.7)" : "rgba(255,160,40,.65)"; }
    const r = h.rhythm;
    show(R.mRhythm, !!r && h.mode === "climb");
    if (r) {
      const span = r.target * 1.8;
      R.rZone.style.left = `${((r.target - r.window) / span) * 100}%`;
      R.rZone.style.width = `${((2 * r.window) / span) * 100}%`;
      R.rCur.style.left = `${Math.min(100, (r.since / span) * 100)}%`;
      setText(R.rLbl, r.last ? `STEP: ${String(r.last).toUpperCase()}${r.combo > 1 ? " ×" + r.combo : ""}` : "STEP RHYTHM");
    }
    show(R.mSlip, (h.slipRisk ?? 0) > 0.05 && h.mode === "climb");
    R.slip.style.width = `${Math.round((h.slipRisk || 0) * 100)}%`;
    R.mSlip.style.opacity = String(0.35 + (h.slipRisk || 0) * 0.65);
    show(R.mBal, h.balance != null);
    if (h.balance != null) R.bCur.style.left = `${50 + Math.max(-1, Math.min(1, h.balance)) * 50}%`;
    show(R.mAxes, !!h.axes);
    if (h.axes) for (const k of ["L", "R"]) { const v = h.axes[k], e = R["ax" + k]; e.className = "axe" + (v === 2 ? " planted" : v > 0 ? " swing" : ""); }
    show(R.mBusy, !!h.busy);
    if (h.busy) { setText(R.busyLbl, h.busy.kind === "reclip" ? "RE-CLIPPING" : String(h.busy.kind || "").toUpperCase()); R.busy.style.width = `${Math.max(0, 100 - h.busy.left * 100)}%`; }
    // pings (screen-space, provided by core)
    setHTML(R.pings, (h.pings || []).map((p) => `<div class="ping ${p.kind === "nothing" ? "nothing" : ""}" style="left:${p.sx}px;top:${p.sy}px">${esc(p.label || p.kind)}</div>`).join(""));
    // callouts / toasts fade
    for (const c of calls) { c.age += dt; c.el.style.opacity = String(Math.max(0, Math.min(1, (6 - c.age) / 1))); }
    while (calls.length && calls[0].age > 6.5) calls.shift().el.remove();
    for (const t of toasts) { t.age += dt; t.el.style.opacity = String(Math.max(0, Math.min(1, (3.5 - t.age) / 0.6))); }
    while (toasts.length && toasts[0].age > 4) toasts.shift().el.remove();
  }

  function callout(c) {
    const e = el("div", "call ts", `<b style="color:${hex(c.color ?? 0xffffff)}">${esc(c.name)}</b>${esc(c.text)}`);
    R.calls.appendChild(e);
    calls.push({ el: e, age: 0 });
    while (calls.length > 5) calls.shift().el.remove();
  }
  function toast(text, kind = "info") {
    const e = el("div", `toast ${kind}`, esc(text));
    const wrap = el("div"); wrap.appendChild(e);
    R.toasts.appendChild(wrap);
    toasts.push({ el: wrap, age: 0 });
    while (toasts.length > 3) toasts.shift().el.remove();
  }

  // ------------------------------------------------------------------ screens
  function mount(name, html, data, clear = false) {
    hide(name);
    const s = el("div", "screen" + (clear ? " clear" : ""));
    s.dataset.screen = name;
    s.innerHTML = `<div class="card ts">${html}</div>`;
    s.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-act]");
      if (!b || b.disabled) return;
      ev.preventDefault();
      data.onAction && data.onAction(b.dataset.act, b.dataset.val);
    });
    screens.appendChild(s);
    shown.set(name, s);
    const first = s.querySelector(".btn");
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 0);
    return s;
  }
  const btn = (act, label, alt = false, val) => `<button class="btn ${alt ? "alt" : ""}" data-act="${act}" ${val != null ? `data-val="${esc(val)}"` : ""}>${esc(label)}</button>`;
  const statRows = (rows) => `<div class="stats">${rows.map(([k, v]) => `<div>${esc(k)}</div><div>${esc(v)}</div>`).join("")}</div>`;

  const SCREENS = {
    title(d) {
      const best = d.best ? `Best summit ${fmt(d.best.time)} (${d.best.difficulty})` : "No summit yet";
      return mount("title", `<h1 class="word">THIN <span>AIR</span></h1><div class="sub">The Brinehorn · 8,540 m</div>
        ${btn("play", "Climb")}${btn("settings", "Settings", true)}
        <div class="note">${esc(best)} · summits ${d.summits || 0}</div>
        <div class="note">Rope up. Breathe. Don't trust everything you see.<br>A Dilly Gaming original.</div>`, d);
    },
    setup(d) {
      const cfg = { ...d.cfg };
      const s = mount("setup", "", { onAction: (a) => { if (a === "start") d.onAction("start", cfg); else if (a === "back") d.onAction("back"); } });
      const render = () => {
        const opt = (k, v, label, dis = false) => `<button class="opt ${cfg[k] === v ? "on" : ""}" data-k="${k}" data-v="${esc(JSON.stringify(v))}" ${dis ? "disabled" : ""}>${esc(label)}</button>`;
        const n = cfg.team + 1;
        s.querySelector(".card").innerHTML = `<h2>Rope team</h2>
          <h3>Teammates</h3><div class="seg">${[0, 1, 2, 3].map((t) => opt("team", t, t === 0 ? "Solo" : `${t}`)).join("")}</div>
          <h3>Your place on the rope</h3><div class="seg">${opt("position", "lead", "Lead", false)}${opt("position", "middle", "Middle", n < 3)}${opt("position", "last", "Last", n < 2)}</div>
          <h3>Difficulty</h3><div class="seg">${opt("difficulty", "easy", "Easy")}${opt("difficulty", "normal", "Normal")}${opt("difficulty", "fever", "Summit Fever")}</div>
          <h3>Suit</h3><div class="seg">${(d.suits || []).map((su, i) => `<button class="opt suit ${cfg.suit === i ? "on" : ""}" data-k="suit" data-v="${i}"><span class="sw" style="background:${hex(su.look.suit)};border-color:${hex(su.look.accent)}"></span>${esc(su.name.split(" ")[0])}</button>`).join("")}</div>
          <h3>Start from</h3><div class="seg">${(d.sections || []).map((x) => opt("section", x.idx, `${x.camp}`, x.locked)).join("")}</div>
          <div style="margin-top:18px">${btn("start", "Start climb")}${btn("back", "Back", true)}</div>`;
      };
      s.addEventListener("click", (ev) => {
        const o = ev.target.closest(".opt");
        if (!o || o.disabled) return;
        cfg[o.dataset.k] = JSON.parse(o.dataset.v);
        const n = cfg.team + 1;
        if (n < 3 && cfg.position === "middle") cfg.position = "lead";
        if (n < 2 && cfg.position === "last") cfg.position = "lead";
        d.onChange && d.onChange(cfg);
        render();
      });
      render();
      return s;
    },
    pause(d) { return mount("pause", `<h2>Paused</h2>${btn("resume", "Resume")}<br>${btn("settings", "Settings", true)}${btn("restart", "Restart from camp", true)}${btn("quit", "Quit to title", true)}
      <div class="note">WASD move · Shift brace · LMB/RMB kick-step &amp; axes · E clip · Q ping · G give O2 · R haul · 1–4 / wheel O2 flow · Space step up · V view</div>`, d); },
    settings(d) {
      const S = { ...d.settings };
      const s = mount("settings", "", d);
      const row = (k, label, input) => `<label>${esc(label)}</label><div>${input}</div>`;
      const range = (k, a, b, st) => `<input type="range" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${S[k]}">`;
      const chk = (k) => `<input type="checkbox" data-k="${k}" ${S[k] ? "checked" : ""}>`;
      s.querySelector(".card").innerHTML = `<h2>Settings</h2><div class="set">
        ${row("sens", "Look sensitivity", range("sens", 0.2, 3, 0.05))}
        ${row("invert", "Invert look Y", chk("invert"))}
        ${row("fov", "Field of view", range("fov", 50, 90, 1))}
        ${row("quality", "Quality", `<select data-k="quality">${["auto", "high", "low"].map((q) => `<option ${S.quality === q ? "selected" : ""}>${q}</option>`).join("")}</select>`)}
        ${row("volume", "Volume", range("volume", 0, 1, 0.05))}
        ${row("hypoFx", "Hypoxia effects", range("hypoFx", 0, 1, 0.05))}
        ${row("firstPerson", "First-person view", chk("firstPerson"))}
        </div>${btn("back", "Back")}<div class="note">Progress and settings are saved in this browser.</div>`;
      s.addEventListener("input", (ev) => {
        const t = ev.target; const k = t.dataset.k; if (!k) return;
        const v = t.type === "checkbox" ? t.checked : t.tagName === "SELECT" ? t.value : parseFloat(t.value);
        d.onChange && d.onChange(k, v);
      });
      return s;
    },
    camp(d) {
      const st = d.stats || {};
      return mount("camp", `<div class="sub" style="margin:0 0 6px">Checkpoint reached</div><h2>${esc(d.camp.name)} · ${num(d.camp.alt)} m</h2>
        <div class="note" style="margin-top:4px">Tents up, stove on. Bottles refilled, legs rested. Progress saved.</div>
        ${statRows([["Section time", fmt(d.time)], ["Total time", fmt(st.time || 0)], ["Falls / catches", `${st.falls || 0} / ${st.catches || 0}`], ["Hallucinations spotted", `${st.halluSpotted || 0}`], ["O2 used", `${(st.o2Used || 0).toFixed(1)} bottles`]])}
        <h3>Next: ${esc(d.next ? d.next.name : "")}</h3><div class="note" style="margin-top:0">${esc(d.next ? d.next.blurb : "")}</div>
        <div style="margin-top:14px">${btn("continue", "Climb on")}${btn("quit", "Quit to title", true)}</div>`, d);
    },
    fell(d) {
      return mount("fell", `<h2>You slid back to ${esc(d.camp.name)}</h2>
        <div class="note" style="font-size:16px;opacity:.95">${esc(d.reason || "The whole rope team came off. A long tumble, a big puff of snow — everyone's fine, just humbled.")}</div>
        <div class="note">Tip: when someone shouts "Falling!", hold Shift right away. Two braced climbers can hold two fallers.</div>
        <div style="margin-top:16px">${btn("retry", "Climb again")}${btn("quit", "Quit to title", true)}</div>`, d);
    },
    summit(d) {
      const st = d.stats || {};
      const secs = Array.from(st.sectionTimes || [], (t, i) => [d.sectionNames && d.sectionNames[i] ? d.sectionNames[i] : `Section ${i + 1}`, t != null ? fmt(t) : "—"]).filter((r, i) => (st.sectionTimes || [])[i] != null);
      return mount("summit", `<div class="sub" style="margin:0">Summit</div><h1 class="word" style="font-size:clamp(44px,9vw,84px)">BRINEHORN</h1><div class="sub" style="margin:8px 0 6px">8,540 m · ${esc(d.cfg ? { easy: "Easy", normal: "Normal", fever: "Summit Fever" }[d.cfg.difficulty] : "")}</div>
        ${statRows([["Total time", fmt(st.time || 0)], ...secs, ["Falls", st.falls || 0], ["Catches", st.catches || 0], ["Team slides", st.slides || 0], ["Hallucinations spotted", st.halluSpotted || 0], ["Fooled by", st.halluFooled || 0], ["O2 used", `${(st.o2Used || 0).toFixed(1)} bottles`]])}
        <div>${btn("again", "Climb again")}${btn("title", "Title", true)}</div>`, d);
    },
  };

  function showScreen(name, data = {}) {
    const f = SCREENS[name];
    if (!f) return null;
    if (name !== "pause" && name !== "settings") show(play, false);
    return f(data);
  }
  function hide(name) {
    if (name == null) { for (const s of shown.values()) s.remove(); shown.clear(); return; }
    const s = shown.get(name);
    if (s) { s.remove(); shown.delete(name); }
  }

  return {
    root: H,
    update,
    show: showScreen,
    hide,
    toast,
    callout,
    showPlay(on) { show(play, on); },
    setLayout(mobile) { H.classList.toggle("mobile", !!mobile); },
    clearFeed() { while (calls.length) calls.shift().el.remove(); while (toasts.length) toasts.shift().el.remove(); },
    get screens() { return [...shown.keys()]; },
  };
}
