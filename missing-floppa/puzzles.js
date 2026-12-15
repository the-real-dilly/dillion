// THE CASE OF THE MISSING FLOPPA — Interactive Tactile Puzzle Modals
// Supports: Combination/Keypad Locks, Computer Password Terminals, Audio Signal Decoder,
// Shredded Document Reconstructor, and Bingus Photo Magnifier Contradiction Spotter.

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const PUZZLE_CSS = `
.mfp-ov{position:fixed;inset:0;z-index:68;display:flex;align-items:center;justify-content:center;padding:16px;
  background:rgba(7,5,14,.78);backdrop-filter:blur(7px);font:600 13.5px/1.35 "Inter","Segoe UI",system-ui,sans-serif;color:#f7f1e3}
.mfp-ov.hidden{display:none}
.mfp-card{width:min(540px,95vw);max-height:90vh;overflow:auto;border-radius:20px;padding:22px 24px;
  background:linear-gradient(175deg,#1d142a,#100b19);border:2px solid rgba(245,195,108,.48);
  box-shadow:0 24px 70px rgba(0,0,0,.8)}
.mfp-hd{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px}
.mfp-hd h3{margin:0;font-family:Georgia,serif;font-size:21px;color:#f7cf78}
.mfp-x{cursor:pointer;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;width:30px;height:30px;border-radius:50%;font-weight:900;font-size:16px}
.mfp-sub{font-size:13px;color:#cfc2e4;margin-bottom:14px}
.mfp-hint{font-size:12px;color:#8be9ff;background:rgba(123,232,255,.09);border:1px solid rgba(123,232,255,.28);border-radius:10px;padding:8px 11px;margin-bottom:12px}
.mfp-btn{cursor:pointer;padding:10px 18px;border-radius:11px;border:2px solid #fff3d2;background:linear-gradient(135deg,#f5b952,#d9772c);
  color:#1a0d05;font:900 13.5px system-ui;letter-spacing:.04em;text-transform:uppercase}
.mfp-btn.sec{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.3);color:#f7f1e3}
.mfp-msg{margin-top:10px;min-height:20px;font-size:13px;font-weight:800;color:#ff859d;text-align:center}
.mfp-msg.ok{color:#5ef2a4}

/* Keypad */
.mfp-disp{font:900 28px/1 "Courier New",monospace;letter-spacing:.28em;text-align:center;padding:12px;border-radius:12px;
  background:#060c14;border:2px solid rgba(94,242,164,.45);color:#5ef2a4;margin-bottom:12px}
.mfp-keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:260px;margin:0 auto}
.mfp-key{cursor:pointer;padding:13px 0;border-radius:11px;border:1.5px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);
  color:#fff;font:900 18px system-ui;transition:background .1s}
.mfp-key:hover{background:rgba(245,185,82,.26);border-color:#f5b952}

/* Terminal */
.mfp-term{background:#050b10;border:2px solid rgba(94,242,164,.42);border-radius:12px;padding:12px;font-family:"Courier New",monospace;color:#7dffb8;font-size:13px;margin-bottom:12px}
.mfp-inp{width:100%;padding:11px 13px;border-radius:10px;border:2px solid rgba(245,185,82,.5);background:#0c0916;color:#fff;font:800 16px "Courier New",monospace;letter-spacing:.12em;text-transform:uppercase;margin-bottom:10px}

/* Shredded Strips */
.mfp-strips{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.mfp-strip{cursor:pointer;padding:10px 13px;border-radius:10px;border:2px solid rgba(245,195,108,.35);background:#261d14;color:#f8ebd2;
  font-family:Georgia,serif;font-size:13.5px;display:flex;justify-content:space-between;align-items:center;gap:10px;transition:border-color .12s,transform .1s}
.mfp-strip.sel{border-color:#7be8ff;background:#1a2736;transform:scale(1.01)}
.mfp-strip b{color:#f5b952;font-family:system-ui;font-size:11px}

/* Signal Decoder */
.mfp-osc{width:100%;height:124px;border-radius:12px;background:#040a12;border:1.5px solid rgba(94,242,164,.45);display:block;margin-bottom:10px}
.mfp-sl{display:flex;align-items:center;gap:10px;margin:7px 0;font-size:12px}
.mfp-sl span{width:76px;color:#9fc0f5;font-weight:800}
.mfp-sl input{flex:1;accent-color:#f5b952}

/* Photo Magnifier */
.mfp-photo-box{position:relative;width:100%;aspect-ratio:16/10;border-radius:14px;overflow:hidden;border:2px solid rgba(245,195,108,.5);background:#1b1224;margin-bottom:10px}
.mfp-photo-box canvas{width:100%;height:100%;display:block;cursor:zoom-in}
`;

export function createPuzzleModal(root, onSfx = () => {}) {
  if (!document.getElementById('mf-puzzle-style')) {
    const st = document.createElement('style');
    st.id = 'mf-puzzle-style';
    st.textContent = PUZZLE_CSS;
    document.head.appendChild(st);
  }
  const ov = document.createElement('div');
  ov.className = 'mfp-ov hidden';
  ov.innerHTML = `<div class="mfp-card" id="mfp-card"></div>`;
  root.appendChild(ov);
  const card = ov.querySelector('#mfp-card');

  function close() { ov.classList.add('hidden'); }
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });

  function openKeypad({ title, subtitle, hint, code, onSolve }) {
    let val = '';
    const render = (err = '') => {
      card.innerHTML = `
        <div class="mfp-hd"><h3>🔐 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
        <div class="mfp-sub">${esc(subtitle)}</div>
        ${hint ? `<div class="mfp-hint">💡 Clue: ${esc(hint)}</div>` : ''}
        <div class="mfp-disp">${esc(val.padEnd(code.length, '_'))}</div>
        <div class="mfp-keys">
          ${['1','2','3','4','5','6','7','8','9','C','0','OK'].map((k) => `<button class="mfp-key" data-k="${k}">${k}</button>`).join('')}
        </div>
        <div class="mfp-msg ${err === 'UNLOCKED!' ? 'ok' : ''}">${esc(err)}</div>
      `;
      card.querySelector('#mfp-x').onclick = close;
      card.querySelectorAll('[data-k]').forEach((b) => {
        b.onclick = () => {
          const k = b.dataset.k;
          if (k === 'C') { val = ''; onSfx('click'); render(); return; }
          if (k === 'OK') {
            if (val === code) {
              onSfx('unlock');
              render('UNLOCKED!');
              setTimeout(() => { close(); onSolve && onSolve(); }, 450);
            } else {
              onSfx('error');
              val = '';
              render('Incorrect code — check your clues!');
            }
            return;
          }
          if (val.length < code.length) {
            val += k;
            onSfx('click');
            if (val.length === code.length && val === code) {
              onSfx('unlock');
              render('UNLOCKED!');
              setTimeout(() => { close(); onSolve && onSolve(); }, 420);
            } else render();
          }
        };
      });
    };
    render();
    ov.classList.remove('hidden');
  }

  function openTerminal({ title, subtitle, promptText, hint, answers, onSolve }) {
    const valid = (Array.isArray(answers) ? answers : [answers]).map((a) => String(a).trim().toUpperCase());
    card.innerHTML = `
      <div class="mfp-hd"><h3>💻 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
      <div class="mfp-sub">${esc(subtitle)}</div>
      <div class="mfp-term">${esc(promptText)}</div>
      ${hint ? `<div class="mfp-hint">💡 Clue: ${esc(hint)}</div>` : ''}
      <input class="mfp-inp" id="mfp-inp" placeholder="TYPE PASSWORD..." autocomplete="off" />
      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button class="mfp-btn sec" id="mfp-cancel">Cancel</button>
        <button class="mfp-btn" id="mfp-go">Submit</button>
      </div>
      <div class="mfp-msg" id="mfp-msg"></div>
    `;
    const inp = card.querySelector('#mfp-inp');
    const msg = card.querySelector('#mfp-msg');
    card.querySelector('#mfp-x').onclick = close;
    card.querySelector('#mfp-cancel').onclick = close;
    const submit = () => {
      const v = inp.value.trim().toUpperCase();
      if (valid.includes(v)) {
        onSfx('unlock');
        msg.className = 'mfp-msg ok';
        msg.textContent = 'ACCESS GRANTED!';
        setTimeout(() => { close(); onSolve && onSolve(); }, 420);
      } else {
        onSfx('error');
        msg.className = 'mfp-msg';
        msg.textContent = 'ACCESS DENIED — check notes & witness hints.';
      }
    };
    card.querySelector('#mfp-go').onclick = submit;
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    ov.classList.remove('hidden');
    setTimeout(() => inp.focus(), 30);
  }

  function openShredder({ title, subtitle, strips, onSolve }) {
    // strips: array of strings in CORRECT order; we scramble deterministically
    let order = [2, 0, 3, 1].filter((i) => i < strips.length);
    let sel = -1;
    const render = (msg = '', ok = false) => {
      card.innerHTML = `
        <div class="mfp-hd"><h3>📄 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
        <div class="mfp-sub">${esc(subtitle)} Tap two paper strips to swap their order!</div>
        <div class="mfp-strips">
          ${order.map((origIdx, pos) => `
            <div class="mfp-strip ${sel === pos ? 'sel' : ''}" data-pos="${pos}">
              <span>“${esc(strips[origIdx])}”</span>
              <b>STRIP #${pos + 1}</b>
            </div>`).join('')}
        </div>
        <div class="mfp-msg ${ok ? 'ok' : ''}">${esc(msg)}</div>
      `;
      card.querySelector('#mfp-x').onclick = close;
      card.querySelectorAll('[data-pos]').forEach((el) => {
        el.onclick = () => {
          const p = +el.dataset.pos;
          onSfx('paper');
          if (sel < 0) { sel = p; render(); return; }
          if (sel === p) { sel = -1; render(); return; }
          const tmp = order[sel]; order[sel] = order[p]; order[p] = tmp;
          sel = -1;
          const solved = order.every((v, idx) => v === idx);
          if (solved) {
            onSfx('unlock');
            render('DOCUMENT RECONSTRUCTED!', true);
            setTimeout(() => { close(); onSolve && onSolve(); }, 600);
          } else render();
        };
      });
    };
    render();
    ov.classList.remove('hidden');
  }

  function openDecoder({ title, subtitle, target, decodedText, onSolve }) {
    const st = { f: 1.8, a: 0.4, p: 0.7, done: false };
    const tgt = target || { f: 4.2, a: 0.78, p: 2.6 };
    card.innerHTML = `
      <div class="mfp-hd"><h3>📡 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
      <div class="mfp-sub">${esc(subtitle)}</div>
      <canvas class="mfp-osc" id="mfp-osc" width="480" height="124"></canvas>
      <div style="text-align:right;font-size:12px;font-weight:900;color:#5ef2a4;margin-bottom:6px" id="mfp-pct">0% LOCK</div>
      <div class="mfp-sl"><span>Frequency</span><input type="range" id="mfp-f" min="1" max="6.5" step="0.1" value="${st.f}"></div>
      <div class="mfp-sl"><span>Amplitude</span><input type="range" id="mfp-a" min="0.2" max="1" step="0.02" value="${st.a}"></div>
      <div class="mfp-sl"><span>Phase</span><input type="range" id="mfp-p" min="0" max="6.28" step="0.08" value="${st.p}"></div>
      <div class="mfp-msg" id="mfp-dmsg"></div>
    `;
    card.querySelector('#mfp-x').onclick = close;
    const cv = card.querySelector('#mfp-osc');
    const ctx = cv.getContext('2d');
    const pctEl = card.querySelector('#mfp-pct');
    const msgEl = card.querySelector('#mfp-dmsg');

    const draw = () => {
      const W = cv.width, H = cv.height;
      ctx.fillStyle = '#040a12'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(120,170,220,.16)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
      const wave = (f, a, p, col, lw) => {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
        for (let x = 0; x <= W; x += 2) {
          const u = (x / W) * Math.PI * 2;
          const y = H / 2 - Math.sin(u * f + p) * (H * 0.39 * a);
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      wave(tgt.f, tgt.a, tgt.p, 'rgba(255,105,180,.68)', 3.2);
      wave(st.f, st.a, st.p, '#5ef2a4', 2.4);
      const ef = Math.abs(st.f - tgt.f) / 5.5;
      const ea = Math.abs(st.a - tgt.a);
      const ep = Math.abs(((st.p - tgt.p + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / Math.PI;
      const pct = Math.max(0, Math.round((1 - (ef * 0.45 + ea * 0.35 + ep * 0.25)) * 100));
      pctEl.textContent = `${pct}% SIGNAL LOCK`;
      if (pct >= 90 && !st.done) {
        st.done = true;
        onSfx('unlock');
        msgEl.className = 'mfp-msg ok';
        msgEl.textContent = `DECODED: ${decodedText}`;
        setTimeout(() => { close(); onSolve && onSolve(); }, 1200);
      }
    };
    card.querySelector('#mfp-f').oninput = (e) => { st.f = +e.target.value; draw(); };
    card.querySelector('#mfp-a').oninput = (e) => { st.a = +e.target.value; draw(); };
    card.querySelector('#mfp-p').oninput = (e) => { st.p = +e.target.value; draw(); };
    draw();
    ov.classList.remove('hidden');
  }

  function openPhotoInspector({ title, subtitle, onSolve }) {
    const spots = [
      { id: 'timestamp', x: 0.78, y: 0.85, r: 0.11, found: false, label: 'Doctored Timestamp ("FEB 30")!' },
      { id: 'cheese_shadow', x: 0.22, y: 0.62, r: 0.11, found: false, label: 'Hidden Mouse-Ear Shadow with Fedora!' },
      { id: 'ear_prop', x: 0.52, y: 0.32, r: 0.12, found: false, label: 'Fake Cardboard Caracal Ears on a Stand-In!' },
    ];
    card.innerHTML = `
      <div class="mfp-hd"><h3>🔍 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
      <div class="mfp-sub">${esc(subtitle)} Click all 3 suspicious anomalies in Bingus’s “evidence” photo!</div>
      <div class="mfp-photo-box"><canvas id="mfp-ph" width="480" height="300"></canvas></div>
      <div class="mfp-msg" id="mfp-pmsg">Found 0 / 3 suspicious details</div>
    `;
    card.querySelector('#mfp-x').onclick = close;
    const cv = card.querySelector('#mfp-ph');
    const ctx = cv.getContext('2d');
    const msg = card.querySelector('#mfp-pmsg');

    const drawPhoto = () => {
      const W = cv.width, H = cv.height;
      // Sepia-noir paparazzi photo background
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#2a1f36'); g.addColorStop(1, '#120d19');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // Alley bricks
      ctx.strokeStyle = 'rgba(255,255,255,.06)';
      for (let y = 0; y < H; y += 22) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      // Suspicious mouse-ear shadow on left wall
      ctx.fillStyle = 'rgba(8,5,14,0.85)';
      ctx.beginPath(); ctx.ellipse(105, 195, 26, 48, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(82, 148, 16, 0, Math.PI * 2); ctx.arc(128, 148, 16, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(72, 138, 66, 8); // fedora brim
      // Center figure wearing cardboard caracal ears
      ctx.fillStyle = '#55445f'; ctx.fillRect(210, 140, 80, 130);
      ctx.fillStyle = '#d49b6a'; ctx.beginPath(); ctx.arc(250, 118, 34, 0, Math.PI * 2); ctx.fill();
      // Clearly taped-on cardboard ears!
      ctx.fillStyle = '#c49052'; ctx.strokeStyle = '#ffdf9e'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(222, 95); ctx.lineTo(212, 52); ctx.lineTo(240, 86); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(278, 95); ctx.lineTo(288, 52); ctx.lineTo(260, 86); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e5e7eb'; ctx.fillRect(222, 82, 14, 5); ctx.fillRect(264, 82, 14, 5); // duct tape!
      // Fake camera timestamp in bottom right
      ctx.fillStyle = '#ff6b35'; ctx.font = 'bold 18px "Courier New", monospace';
      ctx.fillText('FEB 30  02:14 AM', 300, 266);
      // Found circles
      for (const s of spots) {
        if (!s.found) continue;
        ctx.strokeStyle = '#5ef2a4'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(s.x * W, s.y * H, 28, 0, Math.PI * 2); ctx.stroke();
      }
    };
    drawPhoto();
    cv.onclick = (e) => {
      const r = cv.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width;
      const ny = (e.clientY - r.top) / r.height;
      let hit = null;
      for (const s of spots) {
        if (!s.found && Math.hypot(nx - s.x, ny - s.y) < s.r) { s.found = true; hit = s; break; }
      }
      if (hit) {
        onSfx('clue');
        drawPhoto();
        const cnt = spots.filter((s) => s.found).length;
        msg.className = 'mfp-msg ok';
        msg.textContent = `Spotted (${cnt}/3): ${hit.label}`;
        if (cnt === spots.length) {
          onSfx('unlock');
          setTimeout(() => { close(); onSolve && onSolve(); }, 800);
        }
      } else {
        onSfx('click');
      }
    };
    ov.classList.remove('hidden');
  }

  return {
    openKeypad,
    openTerminal,
    openShredder,
    openDecoder,
    openPhotoInspector,
    close,
    isOpen: () => !ov.classList.contains('hidden'),
  };
}
