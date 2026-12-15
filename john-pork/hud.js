// THE HUNT FOR JOHN PORK — HUD, Menus, Branching Dialogue, Minimap, Settings & Mobile Controls.

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const HUD_CSS = `
.jph{position:fixed;inset:0;z-index:20;pointer-events:none;user-select:none;-webkit-user-select:none;
  font:600 13.5px/1.3 "Inter","Segoe UI",system-ui,sans-serif;color:#f5f7ff;
  --panel:rgba(14,10,28,.82);--edge:rgba(255,155,215,.30);--pink:#ff5ca8;--cyan:#6be6ff;--gold:#ffd21f;--ok:#35e89a;--bad:#ff4b6b}
.jph *{box-sizing:border-box}
.jph .p{background:var(--panel);border:1px solid var(--edge);border-radius:14px;box-shadow:0 8px 28px rgba(0,0,0,.42);backdrop-filter:blur(7px)}

/* Top-left: Minimap + Zone */
.jph .tl{position:absolute;left:14px;top:14px;display:flex;flex-direction:column;gap:6px;width:154px}
.jph .map-box{padding:6px;position:relative}
.jph .map-box canvas{width:140px;height:140px;border-radius:10px;display:block;background:#090e1c}
.jph .zone-pill{padding:6px 10px;font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--cyan);display:flex;justify-content:space-between;align-items:center;gap:4px}
.jph .zone-pill small{color:#ffd2e8;font-weight:700;font-size:10px}

/* Top-center: Mission Tracker */
.jph .mc{position:absolute;left:50%;top:14px;transform:translateX(-50%);width:min(400px,46vw);padding:10px 16px;text-align:center}
.jph .mc .m-k{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:var(--pink);font-weight:900}
.jph .mc .m-t{font-size:16px;font-weight:900;color:#fff;margin:2px 0}
.jph .mc .m-d{font-size:12px;color:#d6e4ff}
.jph .mc .m-dist{display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;background:rgba(255,210,31,.18);border:1px solid rgba(255,210,31,.5);color:var(--gold);font-size:11px;font-weight:800}

/* Top-right: XP, Flopper & Quick Actions */
.jph .tr{position:absolute;right:14px;top:14px;display:flex;flex-direction:column;align-items:flex-end;gap:7px}
.jph .stat-box{padding:8px 12px;min-width:228px}
.jph .stat-top{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:11.5px;font-weight:800}
.jph .xp-bar{height:5px;border-radius:4px;background:rgba(255,255,255,.15);overflow:hidden;margin:5px 0 6px}
.jph .xp-bar i{display:block;height:100%;background:linear-gradient(90deg,#ff5ca8,#ffd21f);transition:width .25s}
.jph .fl-row{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:11px;color:#ffe2a8}
.jph .qbtns{display:flex;gap:6px;pointer-events:auto}
.jph .qbtn{cursor:pointer;padding:7px 11px;border-radius:11px;border:1px solid var(--edge);background:var(--panel);color:#fff;font:800 12px system-ui;display:inline-flex;align-items:center;gap:5px;position:relative;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.jph .qbtn:hover{border-color:var(--pink)}
.jph .qbtn .dot{position:absolute;top:-4px;right:-4px;width:11px;height:11px;border-radius:50%;background:#ff2e63;border:2px solid #fff;display:none}
.jph .qbtn .dot.on{display:block}

/* Breaking News / Toasts */
.jph .toasts{position:absolute;left:50%;top:122px;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;align-items:center;width:min(480px,84vw);z-index:30}
.jph .toast{padding:8px 16px;border-radius:11px;background:rgba(14,10,30,.92);border:1.5px solid var(--cyan);color:#fff;font-weight:800;font-size:13px;text-align:center;box-shadow:0 6px 22px rgba(0,0,0,.5);transition:opacity .35s}
.jph .toast.news{border-color:#ff3b6b;background:linear-gradient(90deg,rgba(150,14,48,.95),rgba(32,10,34,.95))}
.jph .toast.ach{border-color:var(--gold);background:rgba(48,34,8,.94);color:#fff5cc}
.jph .toast.ok{border-color:var(--ok);background:rgba(10,48,30,.92)}

/* Crosshair & Interaction Prompt */
.jph .cross{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:rgba(255,255,255,.78);box-shadow:0 0 0 2px rgba(0,0,0,.5)}
.jph .prompt{position:absolute;left:50%;bottom:54px;transform:translateX(-50%);display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center}
.jph .pr-pill{padding:8px 15px;border-radius:12px;background:rgba(14,10,30,.88);border:1.5px solid var(--pink);font-weight:800;font-size:13.5px;box-shadow:0 6px 20px rgba(0,0,0,.45)}
.jph .pr-pill kbd{display:inline-block;padding:1px 7px;margin-right:7px;border-radius:6px;background:#fff;color:#120822;font:900 12px system-ui;box-shadow:0 2px 0 #b898d8}
.jph .speedo{position:absolute;right:18px;bottom:22px;padding:10px 16px;text-align:right;min-width:162px}
.jph .speedo b{font-size:28px;line-height:1;color:var(--cyan)}
.jph .speedo small{display:block;font-size:10px;color:#c2d4f8;letter-spacing:.1em;text-transform:uppercase;margin-top:2px}
.jph .ctrl-hint{position:absolute;left:14px;bottom:14px;padding:6px 11px;font-size:11px;color:#b8c8ec;opacity:.88}

/* Branching Dialogue Box */
.jph .dlg{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);width:min(660px,94vw);padding:16px 20px;z-index:48;pointer-events:auto;
  background:linear-gradient(180deg,rgba(22,14,44,.95),rgba(10,7,22,.96));border:2px solid rgba(255,105,180,.6);border-radius:18px;box-shadow:0 18px 54px rgba(0,0,0,.72)}
.jph .dlg.hidden{display:none}
.jph .dlg-who{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--pink);font-weight:900;margin-bottom:5px;display:flex;justify-content:space-between}
.jph .dlg-who small{color:var(--cyan);letter-spacing:.08em}
.jph .dlg-txt{font-size:15px;line-height:1.45;color:#fff;margin-bottom:12px}
.jph .dlg-choices{display:flex;flex-wrap:wrap;gap:8px}
.jph .dlg-btn{cursor:pointer;padding:9px 14px;border-radius:11px;border:1.5px solid rgba(123,232,255,.45);background:rgba(123,232,255,.14);color:#fff;font:800 13px system-ui;transition:background .12s,transform .08s}
.jph .dlg-btn:hover{background:rgba(255,92,168,.3);border-color:var(--pink)}
.jph .dlg-btn.primary{background:linear-gradient(135deg,#ff5ca8,#ff8a3d);border-color:#fff;color:#16081d}

/* Fullscreen Menus (Title / Pause / Settings / Ending) */
.jph .scr{position:fixed;inset:0;z-index:60;display:flex;align-items:safe center;justify-content:center;padding:18px;overflow:auto;pointer-events:auto;
  background:radial-gradient(ellipse at 50% 30%,rgba(68,18,86,.52),rgba(6,4,14,.86))}
.jph .scr.title{background:linear-gradient(180deg,rgba(14,6,28,.22),rgba(7,4,16,.78))}
.jph .scr.hidden{display:none}
.jph .card{width:min(680px,100%);padding:26px 28px;text-align:center}
.jph .title-card{background:transparent;border:0;box-shadow:none;backdrop-filter:none;max-width:740px}
.jph .logo-kicker{font-size:12px;letter-spacing:.34em;text-transform:uppercase;color:var(--cyan);font-weight:900;margin-bottom:6px;text-shadow:0 2px 10px rgba(0,0,0,.7)}
.jph .logo-main{font-size:clamp(38px,7vw,78px);font-weight:900;line-height:.95;letter-spacing:.02em;margin:0;
  background:linear-gradient(180deg,#ffffff 0%,#ffc2e2 50%,#ff4f9e 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 6px 22px rgba(255,60,150,.55))}
.jph .logo-tag{font-size:16px;color:#e7dafc;font-style:italic;margin:10px 0 22px;text-shadow:0 2px 10px rgba(0,0,0,.7)}
.jph .acts{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:14px}
.jph .btn{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;min-height:46px;min-width:146px;padding:10px 22px;border-radius:13px;border:2px solid #fff;
  background:linear-gradient(135deg,#ff5ca8,#ff8a3d);color:#18071f;font:900 14.5px system-ui;letter-spacing:.05em;text-transform:uppercase;box-shadow:0 4px 0 #8a2356;transition:transform .08s,filter .12s}
.jph .btn:hover{filter:brightness(1.09)}.jph .btn:active{transform:translateY(2px)}
.jph .btn.sec{background:#eef4ff;color:#110a24;box-shadow:0 4px 0 #7b8db8}
.jph .btn.ghost{background:rgba(16,10,32,.72);color:#eef4ff;border-color:rgba(200,215,255,.45);box-shadow:0 3px 0 rgba(0,0,0,.45)}
.jph .set-list{display:flex;flex-direction:column;gap:4px;max-width:480px;margin:12px auto;text-align:left}
.jph .set-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.12);font-size:13.5px}
.jph .set-row input[type=range]{width:180px;accent-color:#ff5ca8}
.jph .set-row select{padding:5px 10px;border-radius:8px;background:#191233;color:#fff;border:1px solid var(--edge);font:700 12.5px system-ui}
.jph .end-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 22px;max-width:520px;margin:14px auto;text-align:left}
.jph .end-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;border-bottom:1px solid rgba(255,255,255,.12);padding:6px 0;font-size:13px}
.jph .end-row b{color:var(--cyan);text-align:right}

/* Mobile Touch Controls & Zero-Overlap Compact HUD */
.jph .touch{position:fixed;inset:0;pointer-events:none;z-index:25;display:none}
.jph.mobile .touch.on{display:block}
.jph .t-stick{position:fixed;left:16px;bottom:20px;width:116px;height:116px;border-radius:50%;background:rgba(16,12,34,.45);border:2px solid rgba(255,255,255,.32);pointer-events:auto;touch-action:none}
.jph .t-knob{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px;border-radius:50%;background:rgba(255,105,180,.78);border:2px solid #fff}
.jph .t-pad{position:fixed;right:12px;bottom:16px;display:grid;grid-template-columns:repeat(2,62px);gap:8px;pointer-events:auto}
.jph .t-btn{width:62px;height:52px;border-radius:14px;border:1.5px solid rgba(255,255,255,.4);background:rgba(14,10,30,.75);color:#fff;font:900 11px system-ui;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;touch-action:none}
.jph .t-btn.act{background:rgba(255,92,168,.84);border-color:#fff}
.jph .t-btn.fl{background:rgba(255,140,30,.82);border-color:#ffe082}

.jph.mobile .tl{left:8px;top:8px;width:104px}
.jph.mobile .map-box{padding:4px}
.jph.mobile .map-box canvas{width:94px;height:94px}
.jph.mobile .zone-pill{font-size:9px;padding:4px 6px}
.jph.mobile .mc{top:48px;left:auto;right:8px;transform:none;width:176px;padding:6px 10px;text-align:right}
.jph.mobile .mc .m-k{font-size:8.5px}
.jph.mobile .mc .m-t{font-size:12px}
.jph.mobile .mc .m-d{display:none}
.jph.mobile .tr{right:8px;top:8px}
.jph.mobile .stat-box{display:none}
.jph.mobile #jp-btn-flopper{display:none}
.jph.mobile .qbtn{padding:6px 10px;font-size:11px}
.jph.mobile .toasts{top:148px;width:90vw}
.jph.mobile .ctrl-hint{display:none}
.jph.mobile .prompt{bottom:152px}
.jph.mobile .speedo{right:8px;bottom:152px;padding:6px 10px;min-width:104px}
.jph.mobile .speedo b{font-size:20px}
.jph.mobile .dlg{bottom:146px;padding:12px 14px}
.jph.mobile .dlg-txt{font-size:13px}
`;

export function createHud(root, callbacks = {}) {
  if (!document.getElementById('jp-hud-style')) {
    const st = document.createElement('style');
    st.id = 'jp-hud-style';
    st.textContent = HUD_CSS;
    document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'jph';
  el.id = 'jp-hud';
  el.innerHTML = `
    <div id="jp-play-layer" style="display:none">
      <div class="tl">
        <div class="map-box p"><canvas id="jp-mini" width="140" height="140"></canvas></div>
        <div class="zone-pill p"><span id="jp-zone">Downtown</span><small id="jp-clock">18:30</small></div>
      </div>
      <div class="mc p">
        <div class="m-k" id="jp-mk">MISSION 1 / 15</div>
        <div class="m-t" id="jp-mt">The Call</div>
        <div class="m-d" id="jp-md">Answer or decline John Pork's incoming call.</div>
        <span class="m-dist" id="jp-mdist">0 m</span>
      </div>
      <div class="tr">
        <div class="stat-box p">
          <div class="stat-top"><span id="jp-lvl">Lv 1 · Rookie</span><span id="jp-xp" style="color:var(--gold)">0 XP</span></div>
          <div class="xp-bar"><i id="jp-xpf" style="width:0%"></i></div>
          <div class="fl-row"><span>🐟 Floppers: <b id="jp-fl">2</b></span><span>🌟 Golden: <b id="jp-gfl">0/8</b></span></div>
        </div>
        <div class="qbtns">
          <button class="qbtn" id="jp-btn-flopper" title="Throw Flopper (F)">🐟 Throw</button>
          <button class="qbtn" id="jp-btn-phone" title="Open PorkPhone (P / Tab)">📱 Phone <i class="dot" id="jp-pdot"></i></button>
          <button class="qbtn" id="jp-btn-pause" title="Pause (Esc)">⏸</button>
        </div>
      </div>
      <div class="toasts" id="jp-toasts"></div>
      <div class="cross" id="jp-cross"></div>
      <div class="prompt" id="jp-prompt"></div>
      <div class="speedo p" id="jp-speedo" style="display:none"><b id="jp-spd">0</b> <span style="font-size:12px">MPH</span><small id="jp-car-name">PPD CRUISER · E EXIT · H HORN</small></div>
      <div class="ctrl-hint p" id="jp-hint">WASD Move · Shift Sprint · Space Jump · C Crouch · E Interact/Drive · F Throw Flopper · Q Flopper Heal · P Phone</div>
      <div class="touch" id="jp-touch">
        <div class="t-stick" id="jp-tstick"><div class="t-knob" id="jp-tknob"></div></div>
        <div class="t-pad">
          <button class="t-btn act" data-t="interact">E<small>ACT</small></button>
          <button class="t-btn fl" data-t="flopper">🐟<small>THROW</small></button>
          <button class="t-btn" data-t="jump">⬆<small>JUMP</small></button>
          <button class="t-btn" data-t="crouch">⬇<small>SNEAK</small></button>
        </div>
      </div>
    </div>

    <div class="dlg hidden" id="jp-dlg">
      <div class="dlg-who"><span id="jp-dlg-name">DETECTIVE PIG</span><small id="jp-dlg-role">PPD</small></div>
      <div class="dlg-txt" id="jp-dlg-txt"></div>
      <div class="dlg-choices" id="jp-dlg-choices"></div>
    </div>

    <div class="scr title" id="jp-scr-title">
      <div class="card title-card">
        <div class="logo-kicker">DILLY GAMING · 3D OPEN-WORLD MYSTERY ADVENTURE</div>
        <h1 class="logo-main">THE HUNT FOR<br>JOHN PORK</h1>
        <div class="logo-tag">“He called. You declined. Now he’s missing.”</div>
        <div class="acts">
          <button class="btn" id="jp-new-btn">🐷 New Investigation</button>
          <button class="btn sec" id="jp-cont-btn" style="display:none">▶ Continue Save</button>
          <button class="btn ghost" id="jp-set-btn">⚙ Settings</button>
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
        <div style="margin-top:16px;font-size:12.5px;color:#cbb9ec;max-width:560px;margin-inline:auto;line-height:1.45">
          Explore Porksville, Tim Cheese’s Hideout, the Free John Pork Protest Zone &amp; The Pork Underground. Drive 5 vehicles, wield <b>The Flopper</b>, decode phone signals, and uncover all 15 missions &amp; 3 endings.
        </div>
      </div>
    </div>

    <div class="scr hidden" id="jp-scr-pause">
      <div class="card p">
        <h2 style="margin:0 0 6px;font-size:28px">Investigation Paused</h2>
        <p style="color:#c4d6f8;margin:0 0 12px">Porksville never sleeps, but your detective case can.</p>
        <div class="acts">
          <button class="btn" id="jp-res-btn">▶ Resume</button>
          <button class="btn sec" id="jp-pset-btn">⚙ Settings</button>
          <button class="btn sec" id="jp-save-btn">💾 Save Game</button>
          <button class="btn ghost" id="jp-quit-btn">Main Menu</button>
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
        <div style="margin-top:14px;font-size:12px;color:#9eb5e6;line-height:1.5">
          <b>Controls:</b> WASD Move/Drive · Mouse Drag or Pointer-Lock Look · Shift Sprint/Turbo · Space Jump/Drift · C Crouch · E Interact/Enter Car · F Throw Flopper · Q Eat Flopper · P/Tab Smartphone · H Horn/Siren · Gamepad supported!
        </div>
      </div>
    </div>

    <div class="scr hidden" id="jp-scr-settings">
      <div class="card p">
        <h2 style="margin:0 0 8px;font-size:26px">Settings & World Controls</h2>
        <div class="set-list" id="jp-set-list"></div>
        <div class="acts"><button class="btn" id="jp-set-back">Done</button></div>
      </div>
    </div>

    <div class="scr hidden" id="jp-scr-ending">
      <div class="card p" id="jp-end-card"></div>
    </div>
  `;
  root.appendChild(el);

  const playLayer = el.querySelector('#jp-play-layer');
  const miniCv = el.querySelector('#jp-mini');
  const miniCtx = miniCv.getContext('2d');
  const zoneEl = el.querySelector('#jp-zone');
  const clockEl = el.querySelector('#jp-clock');
  const mkEl = el.querySelector('#jp-mk');
  const mtEl = el.querySelector('#jp-mt');
  const mdEl = el.querySelector('#jp-md');
  const mdistEl = el.querySelector('#jp-mdist');
  const lvlEl = el.querySelector('#jp-lvl');
  const xpEl = el.querySelector('#jp-xp');
  const xpfEl = el.querySelector('#jp-xpf');
  const flEl = el.querySelector('#jp-fl');
  const gflEl = el.querySelector('#jp-gfl');
  const pdotEl = el.querySelector('#jp-pdot');
  const toastsEl = el.querySelector('#jp-toasts');
  const promptEl = el.querySelector('#jp-prompt');
  const speedoEl = el.querySelector('#jp-speedo');
  const spdEl = el.querySelector('#jp-spd');
  const carNameEl = el.querySelector('#jp-car-name');
  const dlgEl = el.querySelector('#jp-dlg');
  const dlgName = el.querySelector('#jp-dlg-name');
  const dlgRole = el.querySelector('#jp-dlg-role');
  const dlgTxt = el.querySelector('#jp-dlg-txt');
  const dlgChoices = el.querySelector('#jp-dlg-choices');
  const scrTitle = el.querySelector('#jp-scr-title');
  const scrPause = el.querySelector('#jp-scr-pause');
  const scrSettings = el.querySelector('#jp-scr-settings');
  const scrEnding = el.querySelector('#jp-scr-ending');
  const touchEl = el.querySelector('#jp-touch');

  // Wire buttons
  el.querySelector('#jp-new-btn').onclick = () => callbacks.onNewGame && callbacks.onNewGame();
  el.querySelector('#jp-cont-btn').onclick = () => callbacks.onContinue && callbacks.onContinue();
  el.querySelector('#jp-set-btn').onclick = () => showSettings('title');
  el.querySelector('#jp-res-btn').onclick = () => callbacks.onResume && callbacks.onResume();
  el.querySelector('#jp-pset-btn').onclick = () => showSettings('pause');
  el.querySelector('#jp-save-btn').onclick = () => callbacks.onSave && callbacks.onSave();
  el.querySelector('#jp-quit-btn').onclick = () => callbacks.onQuit && callbacks.onQuit();
  el.querySelector('#jp-btn-phone').onclick = () => callbacks.onPhone && callbacks.onPhone();
  el.querySelector('#jp-btn-flopper').onclick = () => callbacks.onThrowFlopper && callbacks.onThrowFlopper();
  el.querySelector('#jp-btn-pause').onclick = () => callbacks.onPause && callbacks.onPause();

  let settingsFrom = 'title';
  el.querySelector('#jp-set-back').onclick = () => {
    scrSettings.classList.add('hidden');
    if (settingsFrom === 'title') scrTitle.classList.remove('hidden');
    else scrPause.classList.remove('hidden');
  };

  function showSettings(from) {
    settingsFrom = from;
    scrTitle.classList.add('hidden');
    scrPause.classList.add('hidden');
    const S = callbacks.getSettings ? callbacks.getSettings() : { quality: 'high', weather: 'clear', timeCycle: true, hour: 17.5, volume: 0.8, music: 0.55, sens: 1, fov: 66 };
    const list = el.querySelector('#jp-set-list');
    list.innerHTML = `
      <div class="set-row"><span>Graphics Quality</span><select data-sk="quality"><option value="high" ${S.quality === 'high' ? 'selected' : ''}>High (Shadows + PBR)</option><option value="low" ${S.quality === 'low' ? 'selected' : ''}>Performance</option></select></div>
      <div class="set-row"><span>Weather</span><select data-sk="weather"><option value="clear" ${S.weather === 'clear' ? 'selected' : ''}>Clear Porksville Skies</option><option value="rain" ${S.weather === 'rain' ? 'selected' : ''}>Neon Rainstorm</option><option value="noir" ${S.weather === 'noir' ? 'selected' : ''}>Spooky Foggy Noir</option></select></div>
      <div class="set-row"><span>Time of Day (${Math.floor(S.hour)}:00)</span><input type="range" data-sk="hour" min="0" max="23.5" step="0.5" value="${S.hour}"></div>
      <div class="set-row"><span>Dynamic Day/Night Cycle</span><input type="checkbox" data-sk="timeCycle" ${S.timeCycle ? 'checked' : ''} style="width:20px;height:20px;accent-color:#ff5ca8"></div>
      <div class="set-row"><span>Master Volume</span><input type="range" data-sk="volume" min="0" max="1" step="0.05" value="${S.volume}"></div>
      <div class="set-row"><span>Music Volume</span><input type="range" data-sk="music" min="0" max="1" step="0.05" value="${S.music}"></div>
      <div class="set-row"><span>Camera Sensitivity</span><input type="range" data-sk="sens" min="0.3" max="2.5" step="0.1" value="${S.sens}"></div>
      <div class="set-row"><span>Field of View (${S.fov}°)</span><input type="range" data-sk="fov" min="55" max="85" step="1" value="${S.fov}"></div>
    `;
    list.querySelectorAll('[data-sk]').forEach((inp) => {
      inp.oninput = inp.onchange = () => {
        const k = inp.dataset.sk;
        const val = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
        callbacks.onSetting && callbacks.onSetting(k, val);
      };
    });
    scrSettings.classList.remove('hidden');
  }

  // Mobile Touch Stick & Buttons
  const touchState = { ax: 0, ay: 0, interact: false, jump: false, crouch: false, flopper: false };
  const stick = el.querySelector('#jp-tstick');
  const knob = el.querySelector('#jp-tknob');
  let stickId = null;
  stick.addEventListener('pointerdown', (e) => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); updateStick(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) updateStick(e); });
  const endStick = (e) => { if (e.pointerId !== stickId) return; stickId = null; touchState.ax = 0; touchState.ay = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);
  function updateStick(e) {
    const r = stick.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.42);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height * 0.42);
    const l = Math.hypot(dx, dy);
    const cx = l > 1 ? dx / l : dx, cy = l > 1 ? dy / l : dy;
    touchState.ax = cx; touchState.ay = -cy;
    knob.style.transform = `translate(${cx * 34}px, ${cy * 34}px)`;
  }
  el.querySelectorAll('[data-t]').forEach((b) => {
    const k = b.dataset.t;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (k === 'interact') callbacks.onInteract && callbacks.onInteract();
      else if (k === 'flopper') callbacks.onThrowFlopper && callbacks.onThrowFlopper();
      else touchState[k] = true;
    });
    b.addEventListener('pointerup', () => { touchState[k] = false; });
    b.addEventListener('pointercancel', () => { touchState[k] = false; });
  });

  function drawMinimap(st) {
    const W = miniCv.width, H = miniCv.height, cx = W / 2, cy = H / 2;
    const scale = 0.72; // px per meter
    miniCtx.fillStyle = st.inUnderground ? '#061a1d' : '#090e1c';
    miniCtx.fillRect(0, 0, W, H);
    const px = st.player.x, pz = st.player.z;
    // Roads
    if (!st.inUnderground) {
      miniCtx.strokeStyle = '#243454'; miniCtx.lineWidth = 6;
      for (const r of [-150, -68, 0, 68, 150]) {
        const sx = cx + (r - px) * scale;
        const sy = cy + (r - pz) * scale;
        miniCtx.beginPath(); miniCtx.moveTo(sx, 0); miniCtx.lineTo(sx, H); miniCtx.stroke();
        miniCtx.beginPath(); miniCtx.moveTo(0, sy); miniCtx.lineTo(W, sy); miniCtx.stroke();
      }
    }
    // NPCs
    for (const n of (st.npcs || [])) {
      if (!!n.underground !== !!st.inUnderground) continue;
      const sx = cx + (n.x - px) * scale, sy = cy + (n.z - pz) * scale;
      if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
      miniCtx.fillStyle = n.important ? '#ff5ca8' : '#7a8eb8';
      miniCtx.beginPath(); miniCtx.arc(sx, sy, n.important ? 3.5 : 2, 0, Math.PI * 2); miniCtx.fill();
    }
    // Vehicles
    if (!st.inUnderground) {
      for (const v of (st.vehicles || [])) {
        const sx = cx + (v.x - px) * scale, sy = cy + (v.z - pz) * scale;
        if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
        miniCtx.fillStyle = v.isChaseTarget ? '#ff3864' : '#6be6ff';
        miniCtx.fillRect(sx - 2.5, sy - 2.5, 5, 5);
      }
    }
    // Waypoint / Mission target
    const tgt = st.customWaypoint || st.missionTarget;
    if (tgt) {
      const dx = (tgt.x - px) * scale, dy = (tgt.z - pz) * scale;
      const d = Math.hypot(dx, dy);
      const r = Math.min(d, W * 0.44);
      const ang = Math.atan2(dy, dx);
      const tx = cx + Math.cos(ang) * r, ty = cy + Math.sin(ang) * r;
      miniCtx.fillStyle = st.customWaypoint ? '#ff5ca8' : '#ffd21f';
      miniCtx.beginPath(); miniCtx.arc(tx, ty, 5, 0, Math.PI * 2); miniCtx.fill();
    }
    // Player directional triangle
    miniCtx.save();
    miniCtx.translate(cx, cy);
    miniCtx.rotate(-(st.player.yaw || 0));
    miniCtx.fillStyle = '#35e89a';
    miniCtx.beginPath(); miniCtx.moveTo(0, -6.5); miniCtx.lineTo(4.5, 5.5); miniCtx.lineTo(0, 3); miniCtx.lineTo(-4.5, 5.5); miniCtx.closePath(); miniCtx.fill();
    miniCtx.restore();
  }

  return {
    root: el,
    touchState,
    setMobile(m) { el.classList.toggle('mobile', !!m); touchEl.classList.toggle('on', !!m); },
    setHasSave(has) { el.querySelector('#jp-cont-btn').style.display = has ? '' : 'none'; },
    showScreen(name) {
      scrTitle.classList.toggle('hidden', name !== 'title');
      scrPause.classList.toggle('hidden', name !== 'pause');
      scrSettings.classList.toggle('hidden', name !== 'settings');
      scrEnding.classList.toggle('hidden', name !== 'ending');
      playLayer.style.display = name === 'play' ? '' : 'none';
    },
    showDialogue(d) {
      if (!d) { dlgEl.classList.add('hidden'); return; }
      dlgName.textContent = d.name || 'NPC';
      dlgRole.textContent = d.role || '';
      dlgTxt.textContent = d.text || '';
      dlgChoices.innerHTML = (d.choices || [{ label: 'Continue', primary: true }]).map((c, i) =>
        `<button class="dlg-btn ${c.primary ? 'primary' : ''}" data-dc="${i}">${esc(c.label)}</button>`
      ).join('');
      dlgChoices.querySelectorAll('[data-dc]').forEach((b) => {
        b.onclick = () => {
          const ch = (d.choices || [])[+b.dataset.dc];
          if (ch && ch.onPick) ch.onPick();
          else dlgEl.classList.add('hidden');
        };
      });
      dlgEl.classList.remove('hidden');
    },
    isDialogueOpen: () => !dlgEl.classList.contains('hidden'),
    toast(text, kind = 'info') {
      const t = document.createElement('div');
      t.className = 'toast ' + kind;
      t.textContent = text;
      toastsEl.appendChild(t);
      while (toastsEl.children.length > 3) toastsEl.firstChild.remove();
      setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 380); }, 3600);
    },
    showEnding(info) {
      const card = el.querySelector('#jp-end-card');
      card.innerHTML = `
        <div class="logo-kicker">${esc(info.tag || 'CASE CLOSED')}</div>
        <h2 style="margin:4px 0 8px;font-size:32px;color:#ffd21f">${esc(info.title)}</h2>
        <p style="color:#e7efff;font-size:14.5px;line-height:1.5;max-width:540px;margin:0 auto 14px">${esc(info.summary)}</p>
        <div class="end-grid">
          <div class="end-row"><span>Ending Unlocked</span><b>${esc(info.code)}</b></div>
          <div class="end-row"><span>Detective Rank</span><b>Lv ${info.level} · ${esc(info.rank)}</b></div>
          <div class="end-row"><span>Missions Cleared</span><b>${info.missionsDone} / 15</b></div>
          <div class="end-row"><span>Golden Floppers</span><b>${info.goldenFloppers} / 8 🐟</b></div>
          <div class="end-row"><span>First Call Choice</span><b>${info.acceptedIntro ? 'Answered 📞' : 'Declined ❌'}</b></div>
          <div class="end-row"><span>Achievements</span><b>${info.achCount} / ${info.achTotal}</b></div>
        </div>
        <div class="acts">
          <button class="btn" id="jp-end-roam">🚗 Continue Free-Roam</button>
          <button class="btn sec" id="jp-end-new">🔄 Play Again (Try Another Ending)</button>
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
      `;
      card.querySelector('#jp-end-roam').onclick = () => callbacks.onResume && callbacks.onResume();
      card.querySelector('#jp-end-new').onclick = () => callbacks.onNewGame && callbacks.onNewGame();
      this.showScreen('ending');
    },
    update(st) {
      if (playLayer.style.display === 'none') return;
      drawMinimap(st);
      zoneEl.textContent = st.zoneName || 'Porksville';
      const hh = Math.floor(((st.hour % 24) + 24) % 24);
      const mm = Math.floor((st.hour - Math.floor(st.hour)) * 60);
      clockEl.textContent = `${String(hh).padStart(2, '0')}:${String(Math.abs(mm)).padStart(2, '0')}`;
      mkEl.textContent = st.mission ? `MISSION ${st.mission.id} / 15` : 'FREE ROAM · CASE SOLVED';
      mtEl.textContent = st.mission ? st.mission.title : 'Explore Porksville';
      mdEl.textContent = st.objectiveText || (st.mission ? st.mission.shortDesc : 'Hunt Golden Floppers, drive cars & replay endings.');
      if (st.targetDist != null) {
        mdistEl.style.display = '';
        mdistEl.textContent = `${Math.round(st.targetDist)} m`;
      } else {
        mdistEl.style.display = 'none';
      }
      lvlEl.textContent = `Lv ${st.level} · ${st.rank}`;
      xpEl.textContent = `${st.xp} XP`;
      xpfEl.style.width = `${Math.min(100, Math.round(st.xpPct * 100))}%`;
      flEl.textContent = String(st.flopperAmmo);
      gflEl.textContent = `${st.goldenFloppers}/8`;
      pdotEl.classList.toggle('on', !!st.hasUnread);

      // Prompt
      if (st.prompt) {
        promptEl.innerHTML = `<div class="pr-pill"><kbd>${esc(st.prompt.key || 'E')}</kbd>${esc(st.prompt.text)}</div>`;
      } else {
        promptEl.innerHTML = '';
      }
      // Vehicle speedo
      if (st.vehicle) {
        speedoEl.style.display = '';
        spdEl.textContent = String(Math.round(Math.abs(st.vehicle.speed) * 2.4));
        carNameEl.textContent = `${st.vehicle.name} · E EXIT · SHIFT BOOST · H HORN`;
      } else {
        speedoEl.style.display = 'none';
      }
    },
  };
}
