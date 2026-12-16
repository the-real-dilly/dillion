// THE CASE OF THE MISSING FLOPPA — LucasArts-style Noir Point-and-Click UI
// Context-sensitive hotspot verb bar, Inventory Dock (+ Combine), Interactive Evidence Board,
// John Pork's Smartphone ("JOHN PORK IS CALLING..."), Branching Dialogue with SVG portraits,
// World Map, Chapter Banners, Achievements, Settings, and 3 Ending Screens.

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const UI_CSS = `
.mfu{position:fixed;inset:0;z-index:25;pointer-events:none;font:600 13px/1.35 "Inter","Segoe UI",system-ui,sans-serif;color:#f7f1e3;
  --panel:rgba(16,11,26,.88);--edge:rgba(245,195,108,.34);--gold:#f5c36c;--pink:#ff6ab0;--cyan:#7be8ff;--ok:#5ef2a4;--bad:#ff5e7e}
.mfu *{box-sizing:border-box}
.mfu .p{background:var(--panel);border:1px solid var(--edge);border-radius:14px;box-shadow:0 8px 28px rgba(0,0,0,.5);backdrop-filter:blur(7px)}

/* Top Noir Bar */
.mfu .top{position:fixed;top:10px;left:12px;right:12px;display:flex;justify-content:space-between;align-items:center;gap:10px;pointer-events:none;z-index:30}
.mfu .loc{padding:8px 14px;display:flex;flex-direction:column;gap:1px;max-width:44vw}
.mfu .loc .ch{font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:var(--gold);font-weight:900}
.mfu .loc .nm{font-family:Georgia,serif;font-size:17px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mfu .nav{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;pointer-events:auto}
.mfu .nbtn{cursor:pointer;padding:8px 12px;border-radius:11px;border:1px solid var(--edge);background:var(--panel);color:#f7f1e3;
  font:800 12px system-ui;display:inline-flex;align-items:center;gap:5px;position:relative;transition:border-color .12s,background .12s}
.mfu .nbtn:hover{border-color:var(--gold);background:rgba(44,29,60,.92)}
.mfu .nbtn .dot{position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:var(--pink);border:2px solid #fff;display:none}
.mfu .nbtn .dot.on{display:block}

/* Narrator Subtitle Bar */
.mfu .narr{position:fixed;left:50%;bottom:92px;transform:translateX(-50%);width:min(760px,92vw);padding:10px 18px;text-align:center;
  font-size:14.5px;line-height:1.4;color:#fff7e8;border:1.5px solid rgba(245,195,108,.55);background:rgba(12,8,20,.92);border-radius:14px;
  box-shadow:0 10px 30px rgba(0,0,0,.6);z-index:32;opacity:0;transition:opacity .22s;pointer-events:none}
.mfu .narr.show{opacity:1}

/* Hover Tooltip & Context Verb Menu */
.mfu .htip{position:fixed;z-index:34;pointer-events:none;padding:5px 11px;border-radius:9px;background:rgba(12,8,20,.92);
  border:1.5px solid var(--gold);color:#fff6df;font-weight:800;font-size:12px;letter-spacing:.04em;white-space:nowrap;transform:translate(-50%,-130%);display:none}
.mfu .vmenu{position:fixed;z-index:42;pointer-events:auto;min-width:164px;padding:7px;border-radius:14px;
  background:rgba(16,11,28,.96);border:2px solid var(--gold);box-shadow:0 14px 36px rgba(0,0,0,.72);display:none;flex-direction:column;gap:4px}
.mfu .vmenu.open{display:flex}
.mfu .vmenu-hd{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);font-weight:900;padding:2px 6px 4px;border-bottom:1px solid rgba(255,255,255,.12)}
.mfu .vbtn{cursor:pointer;text-align:left;padding:7px 10px;border-radius:8px;border:0;background:rgba(255,255,255,.06);color:#fff;font:800 12.5px system-ui;display:flex;align-items:center;gap:7px}
.mfu .vbtn:hover{background:rgba(245,195,108,.26);color:#fff7df}

/* Bottom Inventory Dock */
.mfu .dock{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);width:min(960px,calc(100vw - 20px));padding:8px 12px;
  display:flex;align-items:center;gap:8px;pointer-events:auto;z-index:35;overflow-x:auto}
.mfu .dock-lbl{font-size:10px;letter-spacing:.15em;text-transform:uppercase;color:var(--gold);font-weight:900;writing-mode:horizontal-tb;white-space:nowrap;padding-right:4px}
.mfu .inv-slot{cursor:pointer;flex:0 0 auto;min-width:86px;max-width:128px;padding:6px 9px;border-radius:11px;border:1.5px solid rgba(255,255,255,.18);
  background:rgba(255,255,255,.06);color:#f7f1e3;display:flex;align-items:center;gap:6px;transition:border-color .12s,background .12s}
.mfu .inv-slot:hover{border-color:var(--cyan);background:rgba(123,232,255,.14)}
.mfu .inv-slot.sel{border-color:var(--gold);background:rgba(245,195,108,.25);box-shadow:0 0 12px rgba(245,195,108,.4)}
.mfu .inv-slot .ic{font-size:18px;line-height:1}
.mfu .inv-slot .inm{font-size:11px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mfu .inv-empty{font-size:12px;color:#9b8eb5;font-style:italic;padding:4px 8px}

/* Branching Dialogue Box with SVG Portrait */
.mfu .dlg{position:fixed;left:50%;bottom:92px;transform:translateX(-50%);width:min(760px,94vw);padding:16px 18px;z-index:52;pointer-events:auto;
  display:flex;gap:16px;align-items:flex-start;background:linear-gradient(180deg,rgba(24,16,38,.97),rgba(12,8,20,.98));
  border:2px solid var(--gold);border-radius:18px;box-shadow:0 20px 60px rgba(0,0,0,.8)}
.mfu .dlg.hidden{display:none}
.mfu .dlg-port{width:96px;height:96px;flex:0 0 96px;border-radius:16px;overflow:hidden;border:2px solid rgba(245,195,108,.6);background:#0c0814}
.mfu .dlg-port svg{width:100%;height:100%;display:block}
.mfu .dlg-main{flex:1;min-width:0}
.mfu .dlg-who{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:5px}
.mfu .dlg-who b{font-family:Georgia,serif;font-size:17px;color:var(--gold)}
.mfu .dlg-who small{font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--cyan)}
.mfu .dlg-txt{font-size:14.5px;line-height:1.45;color:#fff;margin-bottom:12px}
.mfu .dlg-opts{display:flex;flex-wrap:wrap;gap:7px}
.mfu .dlg-opt{cursor:pointer;padding:8px 13px;border-radius:10px;border:1.5px solid rgba(123,232,255,.45);background:rgba(123,232,255,.12);
  color:#fff;font:800 12.5px system-ui;text-align:left;transition:background .12s,border-color .12s}
.mfu .dlg-opt:hover{background:rgba(245,195,108,.26);border-color:var(--gold)}
.mfu .dlg-opt.ev{border-color:var(--pink);background:rgba(255,106,176,.18)}
.mfu .dlg-opt.pri{background:linear-gradient(135deg,#f5b952,#d9772c);border-color:#fff3d2;color:#1b0c04}

/* Modals (Board / Phone / Map / Achievements / Pause / Settings / Title / Ending) */
.mfu .ov{position:fixed;inset:0;z-index:60;display:flex;align-items:safe center;justify-content:center;padding:16px;overflow:auto;pointer-events:auto;
  background:radial-gradient(ellipse at 50% 30%,rgba(44,24,58,.65),rgba(6,4,12,.9))}
.mfu .ov.title{background:linear-gradient(180deg,rgba(12,8,20,.26),rgba(8,5,14,.84))}
.mfu .ov.hidden{display:none}
.mfu .mcard{width:min(760px,96vw);max-height:90vh;overflow:auto;padding:22px 24px;border-radius:20px;
  background:linear-gradient(175deg,#1d142a,#100b19);border:2px solid var(--edge);box-shadow:0 24px 70px rgba(0,0,0,.85)}
.mfu .mhd{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px}
.mfu .mhd h2{margin:0;font-family:Georgia,serif;font-size:24px;color:var(--gold)}
.mfu .mx{cursor:pointer;width:32px;height:32px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font-size:17px;font-weight:900}
.mfu .btn{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;min-height:44px;min-width:140px;padding:10px 20px;
  border-radius:12px;border:2px solid #fff3d2;background:linear-gradient(135deg,#f5b952,#d9772c);color:#1a0d05;font:900 14px system-ui;letter-spacing:.05em;text-transform:uppercase;
  box-shadow:0 4px 0 #7a3e10;transition:transform .08s,filter .12s}
.mfu .btn:hover{filter:brightness(1.08)}.mfu .btn:active{transform:translateY(2px)}
.mfu .btn.sec{background:#efe7d6;color:#181022;box-shadow:0 4px 0 #8a7f6d}
.mfu .btn.ghost{background:rgba(18,12,30,.75);color:#f7f1e3;border-color:rgba(245,195,108,.45);box-shadow:0 3px 0 rgba(0,0,0,.5)}

/* Evidence Corkboard */
.mfu .cork{background:radial-gradient(circle at 50% 40%,#5d3d22,#3a2412);border:4px solid #241509;border-radius:14px;padding:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:10px}
.mfu .clue-pin{cursor:pointer;padding:10px;border-radius:8px;background:#f7ecd2;color:#1d140c;border:2px solid transparent;text-align:left;position:relative;
  box-shadow:0 4px 12px rgba(0,0,0,.4);transition:transform .1s,border-color .12s}
.mfu .clue-pin::before{content:"";position:absolute;top:5px;left:50%;width:10px;height:10px;margin-left:-5px;border-radius:50%;background:#d62839;box-shadow:0 2px 3px rgba(0,0,0,.4)}
.mfu .clue-pin.sel{border-color:#00d4ff;transform:scale(1.03);box-shadow:0 0 16px rgba(0,212,255,.65)}
.mfu .clue-pin.linked{background:#e2f7ea;border-color:#17a862}
.mfu .clue-pin b{display:block;font-size:12px;margin-top:8px;color:#160d06}
.mfu .clue-pin small{display:block;font-size:11px;color:#4a3928;margin-top:3px;line-height:1.25}

/* Incoming Call ("JOHN PORK IS CALLING...") */
.mfu .call-card{width:min(340px,92vw);border-radius:34px;padding:24px 22px;text-align:center;
  background:linear-gradient(175deg,#24153c,#0e0918);border:3px solid rgba(255,106,176,.55);box-shadow:0 24px 70px rgba(0,0,0,.85)}
.mfu .call-port{width:112px;height:112px;margin:12px auto;border-radius:50%;overflow:hidden;border:3px solid var(--pink);box-shadow:0 0 28px rgba(255,106,176,.45)}
.mfu .call-port svg, .mfu .end-port svg{width:100%;height:100%;display:block}
.mfu .cbtn{cursor:pointer;flex:1;padding:12px;border-radius:999px;border:0;color:#fff;font:900 13.5px system-ui;letter-spacing:.06em;text-transform:uppercase}
.mfu .cbtn.acc{background:linear-gradient(135deg,#1dd67a,#0ca859)}.mfu .cbtn.dec{background:linear-gradient(135deg,#ff4b6b,#c41838)}

/* Chapter Banner & Toasts */
.mfu .ch-ban{position:fixed;inset:0;z-index:75;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;
  background:rgba(7,4,12,.72);opacity:0;transition:opacity .4s}
.mfu .ch-ban.show{opacity:1}
.mfu .ch-ban small{font-size:12px;letter-spacing:.35em;text-transform:uppercase;color:var(--gold);font-weight:900}
.mfu .ch-ban h2{font-family:Georgia,serif;font-size:clamp(28px,5vw,52px);margin:8px 0 0;color:#fff;text-shadow:0 4px 20px rgba(0,0,0,.8)}
.mfu .toasts{position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:70;display:flex;flex-direction:column;gap:6px;align-items:center;pointer-events:none;width:min(460px,90vw)}
.mfu .toast{padding:8px 15px;border-radius:11px;background:rgba(16,11,28,.94);border:1.5px solid var(--gold);color:#fff7df;font-weight:800;font-size:12.5px;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.55);transition:opacity .3s}
.mfu .toast.ach{border-color:#ffd21f;background:rgba(48,34,10,.96)}

/* Map grid */
.mfu .map-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.mfu .map-btn{cursor:pointer;padding:12px;border-radius:12px;border:1.5px solid rgba(245,195,108,.35);background:rgba(255,255,255,.06);color:#fff;text-align:left}
.mfu .map-btn:hover:not([disabled]){border-color:var(--gold);background:rgba(245,195,108,.18)}
.mfu .map-btn.cur{border-color:var(--ok);background:rgba(94,242,164,.14)}
.mfu .map-btn[disabled]{opacity:.38;cursor:default}
.mfu .map-btn b{display:block;font-size:13.5px;color:var(--gold)}
.mfu .map-btn small{display:block;font-size:11px;color:#c2b6d8;margin-top:3px}

.mfu .cred{display:inline-flex;align-items:center;gap:2px;padding:6px 10px;border-radius:11px;border:1.5px solid rgba(245,195,108,.45);
  background:rgba(16,11,26,.9);font-size:12.5px;color:#ffd21f;letter-spacing:1px;pointer-events:auto;transition:border-color .2s,background .2s}
.mfu .cred.hit{border-color:#ff4b6b;background:rgba(140,20,45,.85);color:#ffb3c1}
.mfu .cred .dim{opacity:.25;color:#aaa}
.mfu .cork-wrap{position:relative}
.mfu .cork-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2}

/* Mobile Responsive */
@media (max-width:740px){
  .mfu .top{top:6px;left:6px;right:6px;gap:4px}
  .mfu .loc{padding:5px 8px;max-width:44vw}
  .mfu .loc .nm{font-size:13px}
  .mfu .nbtn{padding:6px 8px;font-size:11px}
  .mfu .cred{padding:5px 7px;font-size:10.5px}
  .mfu .dlg{bottom:78px;padding:12px;gap:10px}
  .mfu .dlg-port{width:64px;height:64px;flex-basis:64px}
  .mfu .dlg-txt{font-size:13px}
  .mfu .narr{bottom:78px;font-size:12.5px;padding:8px 12px}
  .mfu .dock{bottom:6px;padding:6px 8px}
  .mfu .inv-slot{min-width:74px;padding:5px 7px}
}
`;

export function createUI(root, { getPortraitSVG, callbacks = {} }) {
  if (!document.getElementById('mf-ui-style')) {
    const st = document.createElement('style');
    st.id = 'mf-ui-style';
    st.textContent = UI_CSS;
    document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'mfu';
  el.id = 'mf-ui';
  el.innerHTML = `
    <div id="mf-play-ui" style="display:none">
      <div class="top">
        <div class="loc p">
          <span class="ch" id="mf-ch">CHAPTER 1 · THE DISAPPEARANCE</span>
          <span class="nm" id="mf-loc">Detective Office</span>
        </div>
        <div class="nav">
          <div class="cred" id="mf-cred" title="Detective Credibility">★★★★★</div>
          <button class="nbtn" id="mf-btn-map">🗺️ Map</button>
          <button class="nbtn" id="mf-btn-board">📌 Board <i class="dot" id="mf-bdot"></i></button>
          <button class="nbtn" id="mf-btn-phone">📱 Phone <i class="dot" id="mf-pdot"></i></button>
          <button class="nbtn" id="mf-btn-ach">🏆 <span id="mf-pct">0%</span></button>
          <button class="nbtn" id="mf-btn-pause" title="Pause">❚❚</button>
        </div>
      </div>
      <div class="toasts" id="mf-toasts"></div>
      <div class="htip" id="mf-htip"></div>
      <div class="vmenu" id="mf-vmenu"></div>
      <div class="narr" id="mf-narr"></div>
      <div class="dock p" id="mf-dock"></div>
    </div>

    <div class="dlg hidden" id="mf-dlg">
      <div class="dlg-port" id="mf-dlg-port"></div>
      <div class="dlg-main">
        <div class="dlg-who"><b id="mf-dlg-name"></b><small id="mf-dlg-role"></small></div>
        <div class="dlg-txt" id="mf-dlg-txt"></div>
        <div class="dlg-opts" id="mf-dlg-opts"></div>
      </div>
    </div>

    <div class="ov hidden" id="mf-modal"></div>
    <div class="ov hidden" id="mf-call-ov"></div>

    <div class="ov title" id="mf-title">
      <div style="text-align:center;max-width:740px;padding:18px">
        <div style="font-size:12px;letter-spacing:.34em;text-transform:uppercase;color:#f5c36c;font-weight:900;margin-bottom:8px">DILLY GAMING · ILLUSTRATED POINT-AND-CLICK DETECTIVE MYSTERY</div>
        <h1 style="font-family:Georgia,serif;font-size:clamp(36px,6.8vw,74px);line-height:1.0;margin:0;background:linear-gradient(180deg,#fff7e2,#f5c36c 55%,#d9772c);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 6px 22px rgba(245,195,108,.4))">THE CASE OF THE<br>MISSING FLOPPA</h1>
        <p style="font-size:16px;color:#dfd2f2;font-style:italic;margin:10px 0 22px">A John Pork &amp; Big Floppa Mystery Adventure · 6 Chapters · 20 Puzzles · 3 Endings</p>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px">
          <button class="btn" id="mf-new">🔎 New Case</button>
          <button class="btn sec" id="mf-cont" style="display:none">▶ Continue Case</button>
          <button class="btn ghost" id="mf-tset">⚙ Settings</button>
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
        <p style="margin-top:16px;font-size:12.5px;color:#bfb1d8;max-width:560px;margin-inline:auto;line-height:1.5">
          Click to examine, collect &amp; combine items, interrogate Bingus &amp; Tim Cheese, pin clues on your Detective Board, answer John Pork’s calls, and uncover <b>The Great Floppenning</b>.
        </p>
      </div>
    </div>

    <div class="ch-ban" id="mf-chban"><small id="mf-chban-k"></small><h2 id="mf-chban-t"></h2></div>
  `;
  root.appendChild(el);

  const playUI = el.querySelector('#mf-play-ui');
  const chEl = el.querySelector('#mf-ch');
  const locEl = el.querySelector('#mf-loc');
  const htip = el.querySelector('#mf-htip');
  const vmenu = el.querySelector('#mf-vmenu');
  const narrEl = el.querySelector('#mf-narr');
  const dockEl = el.querySelector('#mf-dock');
  const toastsEl = el.querySelector('#mf-toasts');
  const dlgEl = el.querySelector('#mf-dlg');
  const modalEl = el.querySelector('#mf-modal');
  const callOv = el.querySelector('#mf-call-ov');
  const titleEl = el.querySelector('#mf-title');
  const chBan = el.querySelector('#mf-chban');

  let narrTimer = null;

  el.querySelector('#mf-new').onclick = () => callbacks.onNewGame && callbacks.onNewGame();
  el.querySelector('#mf-cont').onclick = () => callbacks.onContinue && callbacks.onContinue();
  el.querySelector('#mf-tset').onclick = () => callbacks.onOpenSettings && callbacks.onOpenSettings();
  el.querySelector('#mf-btn-map').onclick = () => callbacks.onOpenMap && callbacks.onOpenMap();
  el.querySelector('#mf-btn-board').onclick = () => callbacks.onOpenBoard && callbacks.onOpenBoard();
  el.querySelector('#mf-btn-phone').onclick = () => callbacks.onOpenPhone && callbacks.onOpenPhone();
  el.querySelector('#mf-btn-ach').onclick = () => callbacks.onOpenAchievements && callbacks.onOpenAchievements();
  el.querySelector('#mf-btn-pause').onclick = () => callbacks.onOpenPause && callbacks.onOpenPause();

  function say(text, dur = 4800) {
    narrEl.textContent = text;
    narrEl.classList.add('show');
    clearTimeout(narrTimer);
    narrTimer = setTimeout(() => narrEl.classList.remove('show'), dur);
  }

  function toast(text, kind = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + kind;
    t.textContent = text;
    toastsEl.appendChild(t);
    while (toastsEl.children.length > 3) toastsEl.firstChild.remove();
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 350); }, 3600);
  }

  function showChapterBanner(num, title) {
    el.querySelector('#mf-chban-k').textContent = `CHAPTER ${num}`;
    el.querySelector('#mf-chban-t').textContent = title;
    chBan.classList.add('show');
    setTimeout(() => chBan.classList.remove('show'), 2200);
  }

  function setHover(hs, sx, sy, selectedItem) {
    if (!hs) { htip.style.display = 'none'; return; }
    htip.textContent = selectedItem ? `Use ${selectedItem.name} on ${hs.name}` : hs.name;
    htip.style.left = `${Math.max(80, Math.min(window.innerWidth - 80, sx))}px`;
    htip.style.top = `${Math.max(58, sy)}px`;
    htip.style.display = 'block';
  }

  function openVerbMenu(hs, sx, sy, selectedItem, onPick) {
    if (!hs) { vmenu.classList.remove('open'); return; }
    const verbs = hs.verbs || ['Examine', 'Interact'];
    const items = [...verbs];
    if (selectedItem) items.unshift(`Use ${selectedItem.name}`);
    vmenu.innerHTML = `<div class="vmenu-hd">${esc(hs.name)}</div>` +
      items.map((v) => {
        const ic = v.startsWith('Use ') ? '🔧' : v === 'Examine' ? '🔎' : v === 'Talk' ? '💬' : v === 'Take' ? '🖐️' : v === 'Open' ? '🚪' : '✨';
        return `<button class="vbtn" data-v="${esc(v)}"><span>${ic}</span><span>${esc(v)}</span></button>`;
      }).join('');
    const left = Math.max(12, Math.min(window.innerWidth - 190, sx - 80));
    const top = Math.max(56, Math.min(window.innerHeight - 190, sy - 20));
    vmenu.style.left = `${left}px`;
    vmenu.style.top = `${top}px`;
    vmenu.classList.add('open');
    vmenu.querySelectorAll('[data-v]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        vmenu.classList.remove('open');
        onPick(b.dataset.v);
      };
    });
  }

  function closeVerbMenu() { vmenu.classList.remove('open'); }

  function renderInventory(items, selectedId, onSelect, onCombine) {
    if (!items.length) {
      dockEl.innerHTML = `<span class="dock-lbl">INVENTORY</span><span class="inv-empty">Click objects in the scene to examine &amp; collect clues…</span>`;
      return;
    }
    dockEl.innerHTML = `<span class="dock-lbl">INVENTORY${selectedId ? ' (CLICK ITEM TO COMBINE OR SCENE TO USE)' : ''}</span>` +
      items.map((it) => `
        <button class="inv-slot ${selectedId === it.id ? 'sel' : ''}" data-item="${esc(it.id)}" title="${esc(it.desc || it.name)}">
          <span class="ic">${esc(it.icon || '📦')}</span>
          <span class="inm">${esc(it.name)}</span>
        </button>`).join('');
    dockEl.querySelectorAll('[data-item]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.item;
        if (selectedId && selectedId !== id) onCombine(selectedId, id);
        else onSelect(selectedId === id ? null : id);
      };
    });
  }

  function showDialogue(d) {
    if (!d) { dlgEl.classList.add('hidden'); return; }
    el.querySelector('#mf-dlg-port').innerHTML = getPortraitSVG(d.charId || 'player', d.mood || 'neutral');
    el.querySelector('#mf-dlg-name').textContent = d.name || '';
    el.querySelector('#mf-dlg-role').textContent = d.role || '';
    el.querySelector('#mf-dlg-txt').textContent = d.text || '';
    const optsEl = el.querySelector('#mf-dlg-opts');
    const choices = d.choices || [{ label: 'Continue', primary: true }];
    optsEl.innerHTML = choices.map((c, i) =>
      `<button class="dlg-opt ${c.primary ? 'pri' : ''} ${c.evidence ? 'ev' : ''}" data-di="${i}">${esc(c.label)}</button>`
    ).join('');
    optsEl.querySelectorAll('[data-di]').forEach((b) => {
      b.onclick = () => {
        const ch = choices[+b.dataset.di];
        if (ch && ch.onPick) ch.onPick();
        else dlgEl.classList.add('hidden');
      };
    });
    dlgEl.classList.remove('hidden');
  }

  function showIncomingCall({ callerName, callerSub, charId, ringText, acceptText, declineText, onDone }) {
    chBan.classList.remove('show');
    callOv.innerHTML = `
      <div class="call-card">
        <div style="font-size:11px;letter-spacing:.25em;text-transform:uppercase;color:#ff80c0;font-weight:900">INCOMING CALL</div>
        <div style="font-size:23px;font-weight:900;margin-top:4px;color:#fff">${esc(callerName)}</div>
        <div style="font-size:12px;color:#a9bee8">${esc(callerSub || 'Unknown Carrier')}</div>
        <div class="call-port">${getPortraitSVG(charId || 'john_pork')}</div>
        <div id="mf-call-msg" style="min-height:54px;background:rgba(255,255,255,.06);border-radius:12px;padding:10px 12px;margin:10px 0 16px;font-size:13.5px;color:#fff">${esc(ringText)}</div>
        <div id="mf-call-btns" style="display:flex;gap:12px">
          <button class="cbtn dec" id="mf-c-dec">✕ Decline</button>
          <button class="cbtn acc" id="mf-c-acc">📞 Answer</button>
        </div>
      </div>`;
    callOv.classList.remove('hidden');
    const finish = (accepted) => {
      callbacks.onRingStop && callbacks.onRingStop(accepted);
      callOv.querySelector('#mf-call-msg').textContent = accepted ? acceptText : declineText;
      callOv.querySelector('#mf-call-btns').innerHTML = `<button class="cbtn acc" id="mf-c-ok" style="background:linear-gradient(135deg,#f5b952,#d9772c);color:#1a0d05">Continue</button>`;
      callOv.querySelector('#mf-c-ok').onclick = () => {
        callOv.classList.add('hidden');
        onDone && onDone(accepted);
      };
    };
    callOv.querySelector('#mf-c-acc').onclick = () => finish(true);
    callOv.querySelector('#mf-c-dec').onclick = () => finish(false);
  }

  function openModal(html, bind) {
    modalEl.innerHTML = `<div class="mcard">${html}</div>`;
    modalEl.classList.remove('hidden');
    const x = modalEl.querySelector('.mx');
    if (x) x.onclick = () => closeModal();
    bind && bind(modalEl);
  }
  function closeModal() { modalEl.classList.add('hidden'); }
  modalEl.addEventListener('click', (e) => { if (e.target === modalEl) closeModal(); });

  return {
    root: el,
    say,
    toast,
    showChapterBanner,
    setHover,
    openVerbMenu,
    closeVerbMenu,
    renderInventory,
    showDialogue,
    isDialogueOpen: () => !dlgEl.classList.contains('hidden'),
    showIncomingCall,
    isCallOpen: () => !callOv.classList.contains('hidden'),
    openModal,
    closeModal,
    isModalOpen: () => !modalEl.classList.contains('hidden'),
    setHasSave: (b) => { el.querySelector('#mf-cont').style.display = b ? '' : 'none'; },
    showTitle: (on) => {
      titleEl.classList.toggle('hidden', !on);
      playUI.style.display = on ? 'none' : '';
    },
    flashCredibility() {
      const c = el.querySelector('#mf-cred');
      if (!c) return;
      c.classList.add('hit');
      setTimeout(() => c.classList.remove('hit'), 550);
    },
    updateHeader({ chapter, sceneName, pct, hasBoardHint, hasPhoneUnread, credibility = 5, maxCredibility = 5 }) {
      chEl.textContent = `CHAPTER ${chapter.num} · ${chapter.title.toUpperCase()}`;
      locEl.textContent = sceneName;
      el.querySelector('#mf-pct').textContent = `${pct}%`;
      el.querySelector('#mf-bdot').classList.toggle('on', !!hasBoardHint);
      el.querySelector('#mf-pdot').classList.toggle('on', !!hasPhoneUnread);
      const c = el.querySelector('#mf-cred');
      if (c) {
        c.innerHTML = Array.from({ length: maxCredibility }, (_, i) => i < credibility ? '★' : '<span class="dim">★</span>').join('');
        c.title = `Detective Credibility: ${credibility}/${maxCredibility}`;
      }
    },
  };
}
