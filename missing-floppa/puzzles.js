// THE CASE OF THE MISSING FLOPPA — Challenging Tactile Detective Puzzles & Mini-Games
// Includes: Lockout Keypad, No-Spoiler Terminal, 5-Strip Unnumbered Shredder,
// Live Jammed Signal Decoder (hold-to-lock), Forensic Photo Loupe Magnifier,
// Timed 3-Ring Laser Security Bypass, and Ace-Attorney-Style Cross-Examination!

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const PUZZLE_CSS = `
.mfp-ov{position:fixed;inset:0;z-index:68;display:flex;align-items:center;justify-content:center;padding:14px;
  background:rgba(7,5,14,.82);backdrop-filter:blur(8px);font:600 13.5px/1.35 "Inter","Segoe UI",system-ui,sans-serif;color:#f7f1e3}
.mfp-ov.hidden{display:none}
.mfp-card{width:min(580px,96vw);max-height:92vh;overflow:auto;border-radius:20px;padding:20px 22px;
  background:linear-gradient(175deg,#1f152e,#0f0a19);border:2px solid rgba(245,195,108,.5);
  box-shadow:0 24px 70px rgba(0,0,0,.85)}
.mfp-card.shake{animation:mfpShake .34s ease}
@keyframes mfpShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-9px)}40%{transform:translateX(9px)}60%{transform:translateX(-6px)}80%{transform:translateX(6px)}}
.mfp-hd{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px}
.mfp-hd h3{margin:0;font-family:Georgia,serif;font-size:20px;color:#f7cf78}
.mfp-x{cursor:pointer;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);color:#fff;width:30px;height:30px;border-radius:50%;font-weight:900;font-size:16px;flex-shrink:0}
.mfp-sub{font-size:13px;color:#cfc2e4;margin-bottom:12px}
.mfp-hint-wrap{margin-bottom:12px}
.mfp-hint-btn{cursor:pointer;padding:6px 12px;border-radius:9px;border:1px solid rgba(123,232,255,.38);background:rgba(123,232,255,.09);color:#8be9ff;font:800 11.5px system-ui}
.mfp-hint-btn:hover{background:rgba(123,232,255,.18)}
.mfp-hint{font-size:12px;color:#8be9ff;background:rgba(123,232,255,.09);border:1px solid rgba(123,232,255,.28);border-radius:10px;padding:8px 11px;margin-top:6px}
.mfp-btn{cursor:pointer;padding:10px 18px;border-radius:11px;border:2px solid #fff3d2;background:linear-gradient(135deg,#f5b952,#d9772c);
  color:#1a0d05;font:900 13px system-ui;letter-spacing:.04em;text-transform:uppercase}
.mfp-btn:hover{filter:brightness(1.08)}
.mfp-btn.sec{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.3);color:#f7f1e3}
.mfp-btn.danger{background:linear-gradient(135deg,#ff4b6b,#c41838);border-color:#ffb3c1;color:#fff}
.mfp-msg{margin-top:10px;min-height:20px;font-size:13px;font-weight:800;color:#ff859d;text-align:center}
.mfp-msg.ok{color:#5ef2a4}
.mfp-leds{display:flex;justify-content:center;gap:8px;margin-bottom:10px;font-size:11px;color:#a9bee8;align-items:center}
.mfp-led{width:11px;height:11px;border-radius:50%;background:#5ef2a4;box-shadow:0 0 8px #5ef2a4}
.mfp-led.bad{background:#ff4b6b;box-shadow:0 0 8px #ff4b6b}

/* Keypad */
.mfp-disp{font:900 28px/1 "Courier New",monospace;letter-spacing:.28em;text-align:center;padding:12px;border-radius:12px;
  background:#060c14;border:2px solid rgba(94,242,164,.45);color:#5ef2a4;margin-bottom:12px}
.mfp-disp.lock{border-color:#ff4b6b;color:#ff6b81}
.mfp-keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:260px;margin:0 auto}
.mfp-key{cursor:pointer;padding:13px 0;border-radius:11px;border:1.5px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);
  color:#fff;font:900 18px system-ui;transition:background .1s}
.mfp-key:hover:not([disabled]){background:rgba(245,185,82,.26);border-color:#f5b952}
.mfp-key[disabled]{opacity:.35;cursor:not-allowed}

/* Terminal */
.mfp-term{background:#050b10;border:2px solid rgba(94,242,164,.42);border-radius:12px;padding:12px;font-family:"Courier New",monospace;color:#7dffb8;font-size:13px;margin-bottom:12px;line-height:1.45}
.mfp-inp{width:100%;box-sizing:border-box;padding:11px 13px;border-radius:10px;border:2px solid rgba(245,185,82,.5);background:#0c0916;color:#fff;font:800 16px "Courier New",monospace;letter-spacing:.12em;text-transform:uppercase;margin-bottom:10px}

/* Shredded Strips */
.mfp-strips{display:flex;flex-direction:column;gap:7px;margin-bottom:12px}
.mfp-strip{cursor:pointer;padding:10px 13px;border-radius:10px;border:2px solid rgba(245,195,108,.35);background:#261d14;color:#f8ebd2;
  font-family:Georgia,serif;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:10px;transition:border-color .12s,transform .1s}
.mfp-strip.sel{border-color:#7be8ff;background:#1a2736;transform:scale(1.01)}
.mfp-strip.good{border-color:#5ef2a4;background:rgba(94,242,164,.14)}
.mfp-strip b{color:#f5b952;font-family:system-ui;font-size:11px;white-space:nowrap}

/* Signal Decoder */
.mfp-osc{width:100%;height:132px;border-radius:12px;background:#040a12;border:1.5px solid rgba(94,242,164,.45);display:block;margin-bottom:8px}
.mfp-lockbar{height:10px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;margin-bottom:10px;border:1px solid rgba(94,242,164,.35)}
.mfp-lockfill{height:100%;width:0%;background:linear-gradient(90deg,#f5b952,#5ef2a4);transition:width .08s linear}
.mfp-sl{display:flex;align-items:center;gap:10px;margin:7px 0;font-size:12px}
.mfp-sl span{width:76px;color:#9fc0f5;font-weight:800}
.mfp-sl input{flex:1;accent-color:#f5b952}

/* Photo Magnifier */
.mfp-photo-box{position:relative;width:100%;aspect-ratio:16/10;border-radius:14px;overflow:hidden;border:2px solid rgba(245,195,108,.5);background:#1b1224;margin-bottom:10px}
.mfp-photo-box canvas{width:100%;height:100%;display:block;cursor:none}

/* Laser Security Bypass */
.mfp-laser-cv{width:100%;max-width:440px;aspect-ratio:4/3;display:block;margin:0 auto 10px;border-radius:14px;background:#070d16;border:2px solid rgba(255,90,120,.5)}

/* Cross-Examination (Ace Attorney style) */
.mfp-ce-top{display:flex;gap:14px;align-items:center;margin-bottom:12px;background:rgba(255,255,255,.05);padding:12px;border-radius:14px;border:1px solid rgba(245,195,108,.3)}
.mfp-ce-port{width:82px;height:82px;border-radius:14px;overflow:hidden;border:2px solid #f5c36c;flex-shrink:0;background:#160f24}
.mfp-ce-port svg{width:100%;height:100%;display:block}
.mfp-ce-stmt{background:#0e0918;border:2px solid rgba(123,232,255,.45);border-radius:14px;padding:14px 16px;font-family:Georgia,serif;font-size:15px;line-height:1.5;color:#fff;margin-bottom:12px;min-height:74px}
.mfp-ce-ev{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:7px;margin-top:8px;max-height:185px;overflow:auto}
.mfp-ce-card{cursor:pointer;padding:8px 10px;border-radius:10px;border:1.5px solid rgba(245,195,108,.35);background:rgba(255,255,255,.06);color:#f7f1e3;text-align:left;font-size:11.5px}
.mfp-ce-card:hover{border-color:#ff6ab0;background:rgba(255,106,176,.18)}
.mfp-ce-card b{display:block;color:#f5c36c;font-size:12px;margin-bottom:2px}
.mfp-obj-banner{text-align:center;font:900 26px/1.1 Impact,"Arial Black",sans-serif;letter-spacing:.08em;color:#ffd21f;text-shadow:0 0 18px rgba(255,80,120,.9);padding:10px;border-radius:12px;background:linear-gradient(135deg,rgba(255,60,100,.28),rgba(245,185,82,.22));border:2px solid #ffd21f;margin-bottom:10px}
`;

export function createPuzzleModal(root, onSfx = () => {}, hooks = {}) {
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

  let activeCleanup = null;
  function close() {
    if (activeCleanup) { try { activeCleanup(); } catch {} activeCleanup = null; }
    ov.classList.add('hidden');
  }
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });

  function shakeCard() {
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  }

  function renderHintBlock(hint) {
    if (!hint) return '';
    return `<div class="mfp-hint-wrap"><button class="mfp-hint-btn" id="mfp-hbtn">💡 Need a Detective Lead? (Optional)</button><div class="mfp-hint" id="mfp-htxt" style="display:none">${esc(hint)}</div></div>`;
  }
  function bindHintBlock() {
    const hb = card.querySelector('#mfp-hbtn');
    const ht = card.querySelector('#mfp-htxt');
    if (hb && ht) {
      hb.onclick = () => {
        hb.style.display = 'none';
        ht.style.display = 'block';
        onSfx('click');
        hooks.onHint && hooks.onHint();
      };
    }
  }

  // ------------------------------------------------------------------ 1. Security Keypad (3 strikes -> Lockout!)
  function openKeypad({ title, subtitle, hint, code, maxAttempts = 3, onSolve, onFail }) {
    close();
    let val = '';
    let strikes = 0;
    let lockedUntil = 0;
    let lockTimer = null;

    const render = (err = '', ok = false) => {
      const locked = Date.now() < lockedUntil;
      const rem = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      card.innerHTML = `
        <div class="mfp-hd"><h3>🔐 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
        <div class="mfp-sub">${esc(subtitle)}</div>
        ${renderHintBlock(hint)}
        <div class="mfp-leds">
          <span>ATTEMPTS:</span>
          ${Array.from({ length: maxAttempts }, (_, i) => `<span class="mfp-led ${i < strikes ? 'bad' : ''}"></span>`).join('')}
        </div>
        <div class="mfp-disp ${locked ? 'lock' : ''}">${locked ? `LOCK ${rem}s` : esc(val.padEnd(code.length, '_'))}</div>
        <div class="mfp-keys">
          ${['1','2','3','4','5','6','7','8','9','C','0','OK'].map((k) => `<button class="mfp-key" data-k="${k}" ${locked ? 'disabled' : ''}>${k}</button>`).join('')}
        </div>
        <div class="mfp-msg ${ok ? 'ok' : ''}">${esc(err)}</div>
      `;
      card.querySelector('#mfp-x').onclick = close;
      bindHintBlock();
      if (locked) return;
      card.querySelectorAll('[data-k]').forEach((b) => {
        b.onclick = () => {
          const k = b.dataset.k;
          if (k === 'C') { val = ''; onSfx('click'); render(); return; }
          if (k === 'OK') {
            if (val === code) {
              onSfx('unlock');
              render('ACCESS GRANTED — UNLOCKED!', true);
              setTimeout(() => { close(); onSolve && onSolve(); }, 460);
            } else {
              strikes++;
              onSfx('error');
              shakeCard();
              val = '';
              if (strikes >= maxAttempts) {
                strikes = 0;
                lockedUntil = Date.now() + 4000;
                onFail && onFail('Tripped keypad security alarm!');
                render('🚨 ALARM TRIPPED! Security lockout (4s) — -1 Credibility!');
                lockTimer = setInterval(() => {
                  if (Date.now() >= lockedUntil) {
                    clearInterval(lockTimer); lockTimer = null;
                    render('Lockout cleared. Check your clues carefully!');
                  } else render('🚨 ALARM TRIPPED! Security lockout…');
                }, 400);
              } else {
                render(`Wrong code! (${maxAttempts - strikes} attempt${maxAttempts - strikes === 1 ? '' : 's'} before alarm)`);
              }
            }
            return;
          }
          if (val.length < code.length) {
            val += k;
            onSfx('click');
            render();
          }
        };
      });
    };
    activeCleanup = () => { if (lockTimer) clearInterval(lockTimer); };
    render();
    ov.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 2. Password Terminal (3 attempts -> Firewall Lockout)
  function openTerminal({ title, subtitle, promptText, hint, answers, maxAttempts = 3, onSolve, onFail }) {
    close();
    const valid = (Array.isArray(answers) ? answers : [answers]).map((a) => String(a).trim().toUpperCase());
    let strikes = 0;
    card.innerHTML = `
      <div class="mfp-hd"><h3>💻 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
      <div class="mfp-sub">${esc(subtitle)}</div>
      <div class="mfp-term">${esc(promptText)}</div>
      ${renderHintBlock(hint)}
      <div class="mfp-leds" id="mfp-tleds"></div>
      <input class="mfp-inp" id="mfp-inp" placeholder="ENTER PASSWORD..." autocomplete="off" />
      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button class="mfp-btn sec" id="mfp-cancel">Cancel</button>
        <button class="mfp-btn" id="mfp-go">Decrypt</button>
      </div>
      <div class="mfp-msg" id="mfp-msg"></div>
    `;
    const inp = card.querySelector('#mfp-inp');
    const msg = card.querySelector('#mfp-msg');
    const leds = card.querySelector('#mfp-tleds');
    const drawLeds = () => {
      leds.innerHTML = `<span>FIREWALL:</span>${Array.from({ length: maxAttempts }, (_, i) => `<span class="mfp-led ${i < strikes ? 'bad' : ''}"></span>`).join('')}`;
    };
    drawLeds();
    bindHintBlock();
    card.querySelector('#mfp-x').onclick = close;
    card.querySelector('#mfp-cancel').onclick = close;
    const submit = () => {
      const v = inp.value.trim().toUpperCase();
      if (!v) return;
      if (valid.includes(v)) {
        onSfx('unlock');
        msg.className = 'mfp-msg ok';
        msg.textContent = 'ACCESS GRANTED!';
        setTimeout(() => { close(); onSolve && onSolve(); }, 420);
      } else {
        strikes++;
        onSfx('error');
        shakeCard();
        drawLeds();
        if (strikes >= maxAttempts) {
          strikes = 0;
          drawLeds();
          onFail && onFail('Triggered CheddarOS intrusion alert!');
          msg.className = 'mfp-msg';
          msg.textContent = '🚨 INTRUSION ALERT! -1 Credibility — Investigate notes & NPCs first!';
        } else {
          msg.className = 'mfp-msg';
          msg.textContent = `ACCESS DENIED (${maxAttempts - strikes} tries left before alert).`;
        }
        inp.value = '';
        inp.focus();
      }
    };
    card.querySelector('#mfp-go').onclick = submit;
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    ov.classList.remove('hidden');
    setTimeout(() => inp.focus(), 30);
  }

  // ------------------------------------------------------------------ 3. Unnumbered 5-Strip Shredder (Verify Button + Slot Feedback)
  function openShredder({ title, subtitle, strips, onSolve, onFail }) {
    close();
    // Deterministic non-trivial scramble with zero numbers!
    let order = strips.map((_, i) => i);
    if (strips.length === 5) order = [3, 1, 4, 0, 2];
    else if (strips.length === 4) order = [2, 0, 3, 1];
    else order.reverse();
    let sel = -1;
    let verified = false;
    let wrongChecks = 0;

    const render = (msg = '', ok = false) => {
      card.innerHTML = `
        <div class="mfp-hd"><h3>📄 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
        <div class="mfp-sub">${esc(subtitle)} Read carefully — tap two strips to swap them, then click Verify!</div>
        <div class="mfp-strips">
          ${order.map((origIdx, pos) => `
            <div class="mfp-strip ${sel === pos ? 'sel' : ''} ${verified && origIdx === pos ? 'good' : ''}" data-pos="${pos}">
              <span>“${esc(strips[origIdx])}”</span>
              <b>LINE ${pos + 1}</b>
            </div>`).join('')}
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end">
          <button class="mfp-btn sec" id="mfp-scancel">Close</button>
          <button class="mfp-btn" id="mfp-sver">✓ Verify Order</button>
        </div>
        <div class="mfp-msg ${ok ? 'ok' : ''}">${esc(msg)}</div>
      `;
      card.querySelector('#mfp-x').onclick = close;
      card.querySelector('#mfp-scancel').onclick = close;
      card.querySelectorAll('[data-pos]').forEach((el) => {
        el.onclick = () => {
          const p = +el.dataset.pos;
          onSfx('paper');
          verified = false;
          if (sel < 0) { sel = p; render(); return; }
          if (sel === p) { sel = -1; render(); return; }
          const tmp = order[sel]; order[sel] = order[p]; order[p] = tmp;
          sel = -1;
          render();
        };
      });
      card.querySelector('#mfp-sver').onclick = () => {
        const right = order.filter((v, idx) => v === idx).length;
        verified = true;
        if (right === strips.length) {
          onSfx('unlock');
          render('DOCUMENT RECONSTRUCTED PERFECTLY!', true);
          setTimeout(() => { close(); onSolve && onSolve(); }, 600);
        } else {
          wrongChecks++;
          onSfx('error');
          shakeCard();
          if (wrongChecks >= 3) {
            wrongChecks = 0;
            onFail && onFail('Misfiled shredded evidence!');
            render(`${right}/${strips.length} lines aligned (green). -1 Credibility for careless filing!`);
          } else {
            render(`${right}/${strips.length} lines in the right spot (highlighted green). Keep reading!`);
          }
        }
      };
    };
    render();
    ov.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 4. Live Jammed Signal Decoder (Drifting Wave + Hold-to-Lock!)
  function openDecoder({ title, subtitle, target, decodedText, difficulty = 1, onSolve }) {
    close();
    const baseTgt = target || { f: 4.2, a: 0.78, p: 2.6 };
    const st = { f: 1.6, a: 0.36, p: 0.5, lock: 0, done: false };
    const driftAmp = difficulty >= 3 ? 0.38 : difficulty === 2 ? 0.22 : 0.1;
    const lockRate = difficulty >= 3 ? 0.62 : difficulty === 2 ? 0.78 : 0.95;
    const thresh = difficulty >= 3 ? 91 : 89;

    card.innerHTML = `
      <div class="mfp-hd"><h3>📡 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
      <div class="mfp-sub">${esc(subtitle)} Match the drifting pink carrier wave ≥${thresh}% and <b>HOLD LOCK</b> until the bar fills!</div>
      <canvas class="mfp-osc" id="mfp-osc" width="480" height="132"></canvas>
      <div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:900;margin-bottom:4px">
        <span style="color:#ff80c0">JAMMING LVL ${difficulty}</span>
        <span style="color:#5ef2a4" id="mfp-pct">0% MATCH</span>
      </div>
      <div class="mfp-lockbar"><div class="mfp-lockfill" id="mfp-lfill"></div></div>
      <div class="mfp-sl"><span>Frequency</span><input type="range" id="mfp-f" min="1" max="6.5" step="0.05" value="${st.f}"></div>
      <div class="mfp-sl"><span>Amplitude</span><input type="range" id="mfp-a" min="0.2" max="1" step="0.01" value="${st.a}"></div>
      <div class="mfp-sl"><span>Phase</span><input type="range" id="mfp-p" min="0" max="6.28" step="0.04" value="${st.p}"></div>
      <div class="mfp-msg" id="mfp-dmsg">Tune all 3 bands to override Syndicate jamming…</div>
    `;
    card.querySelector('#mfp-x').onclick = close;
    const cv = card.querySelector('#mfp-osc');
    const ctx = cv.getContext('2d');
    const pctEl = card.querySelector('#mfp-pct');
    const lfill = card.querySelector('#mfp-lfill');
    const msgEl = card.querySelector('#mfp-dmsg');

    card.querySelector('#mfp-f').oninput = (e) => { st.f = +e.target.value; };
    card.querySelector('#mfp-a').oninput = (e) => { st.a = +e.target.value; };
    card.querySelector('#mfp-p').oninput = (e) => { st.p = +e.target.value; };

    let rafId = 0, lastT = performance.now(), t = 0;
    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      t += dt;
      const curTgt = {
        f: baseTgt.f + Math.sin(t * 0.75) * driftAmp * 0.7,
        a: Math.max(0.25, Math.min(0.95, baseTgt.a + Math.cos(t * 0.6) * driftAmp * 0.16)),
        p: (baseTgt.p + Math.sin(t * 0.5) * driftAmp * 0.9 + Math.PI * 2) % (Math.PI * 2),
      };
      const W = cv.width, H = cv.height;
      ctx.fillStyle = '#040a12'; ctx.fillRect(0, 0, W, H);
      // Grid lines
      ctx.strokeStyle = 'rgba(120,170,220,.13)'; ctx.lineWidth = 1;
      for (let gx = 48; gx < W; gx += 48) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();

      const wave = (f, a, p, col, lw, jitter = 0) => {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
        for (let x = 0; x <= W; x += 2) {
          const u = (x / W) * Math.PI * 2;
          const noise = jitter ? (Math.sin(x * 0.7 + t * 28) * jitter) : 0;
          const y = H / 2 - Math.sin(u * f + p) * (H * 0.39 * a) + noise;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };
      wave(curTgt.f, curTgt.a, curTgt.p, 'rgba(255,105,180,.72)', 3.2, difficulty * 1.4);
      wave(st.f, st.a, st.p, '#5ef2a4', 2.4, 0);

      const ef = Math.abs(st.f - curTgt.f) / 5.5;
      const ea = Math.abs(st.a - curTgt.a);
      const ep = Math.abs(((st.p - curTgt.p + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / Math.PI;
      const pct = Math.max(0, Math.round((1 - (ef * 0.45 + ea * 0.32 + ep * 0.25)) * 100));
      pctEl.textContent = `${pct}% MATCH`;

      if (!st.done) {
        if (pct >= thresh) {
          st.lock = Math.min(1, st.lock + dt * lockRate);
          msgEl.className = 'mfp-msg ok';
          msgEl.textContent = `LOCKING SIGNAL… ${Math.round(st.lock * 100)}% — HOLD IT!`;
        } else {
          st.lock = Math.max(0, st.lock - dt * 0.45);
          msgEl.className = 'mfp-msg';
          msgEl.textContent = pct >= 75 ? 'Close! Fine-tune Phase & Frequency!' : 'Align green wave to the pink signal!';
        }
        lfill.style.width = `${Math.round(st.lock * 100)}%`;
        if (st.lock >= 1) {
          st.done = true;
          onSfx('unlock');
          msgEl.className = 'mfp-msg ok';
          msgEl.textContent = `DECODED: ${decodedText}`;
          setTimeout(() => { close(); onSolve && onSolve(); }, 1100);
        }
      }
    };
    activeCleanup = () => cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
    ov.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 5. Forensic Photo Magnifier (Live Loupe + 6-Scan Limit!)
  function openPhotoInspector({ title, subtitle, onSolve, onFail }) {
    close();
    const spots = [
      { id: 'timestamp', x: 0.78, y: 0.85, r: 0.095, found: false, label: 'Doctored Timestamp ("FEB 30")!' },
      { id: 'cheese_shadow', x: 0.22, y: 0.62, r: 0.095, found: false, label: 'Hidden Mouse-Ear Shadow with Fedora!' },
      { id: 'ear_prop', x: 0.52, y: 0.32, r: 0.105, found: false, label: 'Fake Cardboard Caracal Ears on Stand-In!' },
    ];
    let scansLeft = 6;
    let mx = -1, my = -1;

    card.innerHTML = `
      <div class="mfp-hd"><h3>🔍 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
      <div class="mfp-sub">${esc(subtitle)} Sweep your forensic loupe and click all 3 tampering anomalies before your 6 scans run out!</div>
      <div class="mfp-photo-box"><canvas id="mfp-ph" width="480" height="300"></canvas></div>
      <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;margin-bottom:4px">
        <span style="color:#7be8ff" id="mfp-scans">FORENSIC SCANS LEFT: 6</span>
        <span style="color:#f5c36c" id="mfp-fcnt">ANOMALIES: 0 / 3</span>
      </div>
      <div class="mfp-msg" id="mfp-pmsg">Sweep the magnifying glass over the photo and click suspicious details.</div>
    `;
    card.querySelector('#mfp-x').onclick = close;
    const cv = card.querySelector('#mfp-ph');
    const ctx = cv.getContext('2d');
    const msgEl = card.querySelector('#mfp-pmsg');
    const scansEl = card.querySelector('#mfp-scans');
    const cntEl = card.querySelector('#mfp-fcnt');

    const paintPhoto = (c, W, H) => {
      const g = c.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#1e1630'); g.addColorStop(1, '#0c0916');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.fillStyle = '#2d2342'; c.fillRect(0, H * 0.68, W, H * 0.32);
      // Alley doorway
      c.fillStyle = '#3b2d52'; c.fillRect(W * 0.38, H * 0.16, W * 0.28, H * 0.54);
      c.fillStyle = '#f5c36c'; c.font = 'bold 14px monospace'; c.fillText('#404', W * 0.49, H * 0.25);
      // Suspicious mouse-ear shadow on left wall
      c.fillStyle = 'rgba(0,0,0,0.68)';
      c.beginPath(); c.arc(W * 0.22, H * 0.62, 22, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(W * 0.17, H * 0.54, 10, 0, Math.PI * 2); c.arc(W * 0.27, H * 0.54, 10, 0, Math.PI * 2); c.fill();
      c.fillRect(W * 0.16, H * 0.52, 54, 5);
      // Stand-in silhouette with fake cardboard taped caracal ears!
      c.fillStyle = '#221a30'; c.fillRect(W * 0.46, H * 0.42, 60, 88);
      c.fillStyle = '#d7a97c'; c.beginPath(); c.arc(W * 0.52, H * 0.37, 20, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#c89b55';
      c.beginPath(); c.moveTo(W * 0.48, H * 0.34); c.lineTo(W * 0.45, H * 0.21); c.lineTo(W * 0.51, H * 0.31); c.fill();
      c.beginPath(); c.moveTo(W * 0.56, H * 0.34); c.lineTo(W * 0.59, H * 0.21); c.lineTo(W * 0.53, H * 0.31); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(W * 0.47, H * 0.32); c.lineTo(W * 0.57, H * 0.32); c.stroke();
      // Fake timestamp
      c.fillStyle = '#ff6b6b'; c.font = 'bold 15px "Courier New",monospace';
      c.fillText('CAM-04  FEB 30  02:14', W * 0.56, H * 0.89);
      // Found markers
      spots.forEach((s) => {
        if (!s.found) return;
        c.strokeStyle = '#5ef2a4'; c.lineWidth = 3;
        c.beginPath(); c.arc(W * s.x, H * s.y, 26, 0, Math.PI * 2); c.stroke();
      });
    };

    const draw = () => {
      const W = cv.width, H = cv.height;
      paintPhoto(ctx, W, H);
      // Magnifying glass loupe at pointer
      if (mx >= 0 && my >= 0) {
        const lr = 44;
        ctx.save();
        ctx.beginPath(); ctx.arc(mx, my, lr, 0, Math.PI * 2); ctx.clip();
        ctx.translate(mx, my);
        ctx.scale(1.85, 1.85);
        ctx.translate(-mx, -my);
        paintPhoto(ctx, W, H);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = '#f5c36c'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(mx, my, lr, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(123,232,255,.7)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(mx - 10, my); ctx.lineTo(mx + 10, my); ctx.moveTo(mx, my - 10); ctx.lineTo(mx, my + 10); ctx.stroke();
        ctx.restore();
      }
    };

    cv.onmousemove = (e) => {
      const r = cv.getBoundingClientRect();
      mx = ((e.clientX - r.left) / r.width) * cv.width;
      my = ((e.clientY - r.top) / r.height) * cv.height;
      draw();
    };
    cv.onmouseleave = () => { mx = -1; my = -1; draw(); };
    cv.onclick = (e) => {
      const r = cv.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width;
      const ny = (e.clientY - r.top) / r.height;
      let hit = null;
      for (const s of spots) {
        if (!s.found && Math.hypot(nx - s.x, ny - s.y) <= s.r) { s.found = true; hit = s; break; }
      }
      if (hit) {
        onSfx('clue');
        const cnt = spots.filter((s) => s.found).length;
        cntEl.textContent = `ANOMALIES: ${cnt} / 3`;
        msgEl.className = 'mfp-msg ok';
        msgEl.textContent = `✓ ${hit.label}`;
        draw();
        if (cnt === spots.length) {
          onSfx('unlock');
          setTimeout(() => { close(); onSolve && onSolve(); }, 850);
        }
      } else {
        scansLeft--;
        scansEl.textContent = `FORENSIC SCANS LEFT: ${scansLeft}`;
        onSfx('error');
        shakeCard();
        if (scansLeft <= 0) {
          scansLeft = 6;
          scansEl.textContent = `FORENSIC SCANS LEFT: 6`;
          onFail && onFail('Burned through forensic photo scans!');
          msgEl.className = 'mfp-msg';
          msgEl.textContent = 'Film overexposed! -1 Credibility — look closely at the timestamp, wall shadow & ears!';
        } else {
          msgEl.className = 'mfp-msg';
          msgEl.textContent = `Nothing suspicious there! (${scansLeft} scans remaining)`;
        }
      }
    };
    draw();
    ov.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 6. NEW: Timed 3-Ring Laser Security Bypass
  function openLaserBypass({ title, subtitle, timeLimit = 22, onSolve, onFail }) {
    close();
    const rings = [
      { r: 44, angle: 0.4, speed: 2.3, target: 1.5, tol: 0.42, locked: false },
      { r: 74, angle: 2.8, speed: -3.1, target: 4.2, tol: 0.35, locked: false },
      { r: 104, angle: 5.1, speed: 3.9, target: 0.7, tol: 0.30, locked: false },
    ];
    let curRing = 0;
    let timeLeft = timeLimit;
    let done = false;

    card.innerHTML = `
      <div class="mfp-hd"><h3>🔴 ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
      <div class="mfp-sub">${esc(subtitle)} Tap <b>LOCK RING</b> (or press SPACE) when the cyan beam crosses the glowing gold breach zone!</div>
      <canvas class="mfp-laser-cv" id="mfp-lcv" width="440" height="280"></canvas>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px">
        <span style="font-size:13px;font-weight:900;color:#ff80c0" id="mfp-ltm">ALARM IN: ${timeLimit.toFixed(1)}s</span>
        <button class="mfp-btn" id="mfp-llock">⚡ LOCK RING 1/3</button>
      </div>
      <div class="mfp-msg" id="mfp-lmsg">Lock all 3 laser rings before the alarm triggers!</div>
    `;
    card.querySelector('#mfp-x').onclick = close;
    const cv = card.querySelector('#mfp-lcv');
    const ctx = cv.getContext('2d');
    const tmEl = card.querySelector('#mfp-ltm');
    const lockBtn = card.querySelector('#mfp-llock');
    const msgEl = card.querySelector('#mfp-lmsg');

    const tryLock = () => {
      if (done) return;
      const rg = rings[curRing];
      const diff = Math.abs(((rg.angle - rg.target + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (diff <= rg.tol) {
        rg.locked = true;
        onSfx('unlock');
        curRing++;
        if (curRing >= rings.length) {
          done = true;
          msgEl.className = 'mfp-msg ok';
          msgEl.textContent = 'LASER GRID NEUTRALIZED! VAULT ACCESSIBLE!';
          lockBtn.disabled = true;
          setTimeout(() => { close(); onSolve && onSolve(); }, 750);
        } else {
          lockBtn.textContent = `⚡ LOCK RING ${curRing + 1}/3`;
          msgEl.className = 'mfp-msg ok';
          msgEl.textContent = `Ring ${curRing} bypassed! Next ring is faster…`;
        }
      } else {
        onSfx('error');
        shakeCard();
        timeLeft = Math.max(1, timeLeft - 2.2);
        msgEl.className = 'mfp-msg';
        msgEl.textContent = 'MISSED! Laser surge — -2.2s!';
      }
    };
    lockBtn.onclick = tryLock;
    const onKey = (e) => { if (e.code === 'Space') { e.preventDefault(); tryLock(); } };
    window.addEventListener('keydown', onKey);

    let rafId = 0, lastT = performance.now();
    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      if (!done) {
        timeLeft -= dt;
        if (timeLeft <= 0) {
          done = true;
          onSfx('error');
          shakeCard();
          onFail && onFail('Laser grid alarm went off!');
          msgEl.className = 'mfp-msg';
          msgEl.textContent = '🚨 ALARM TRIGGERED! -1 Credibility — Try again!';
          setTimeout(() => close(), 1100);
          return;
        }
        tmEl.textContent = `ALARM IN: ${timeLeft.toFixed(1)}s`;
        rings.forEach((rg, idx) => {
          if (!rg.locked) rg.angle = (rg.angle + rg.speed * dt + Math.PI * 2) % (Math.PI * 2);
          if (idx === curRing) rg.target = (rg.target + 0.15 * dt) % (Math.PI * 2);
        });
      }
      const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2;
      ctx.fillStyle = '#070d16'; ctx.fillRect(0, 0, W, H);
      rings.forEach((rg, idx) => {
        const active = idx === curRing;
        ctx.strokeStyle = rg.locked ? 'rgba(94,242,164,.55)' : active ? 'rgba(255,90,120,.65)' : 'rgba(255,255,255,.16)';
        ctx.lineWidth = active ? 5 : 3;
        ctx.beginPath(); ctx.arc(cx, cy, rg.r, 0, Math.PI * 2); ctx.stroke();
        // Sweet spot arc
        ctx.strokeStyle = rg.locked ? '#5ef2a4' : '#ffd21f';
        ctx.lineWidth = active ? 9 : 5;
        ctx.beginPath(); ctx.arc(cx, cy, rg.r, rg.target - rg.tol, rg.target + rg.tol); ctx.stroke();
        // Rotating pointer
        if (!rg.locked) {
          const px = cx + Math.cos(rg.angle) * rg.r;
          const py = cy + Math.sin(rg.angle) * rg.r;
          ctx.fillStyle = active ? '#7be8ff' : '#9aa7c0';
          ctx.beginPath(); ctx.arc(px, py, active ? 8 : 5, 0, Math.PI * 2); ctx.fill();
        }
      });
      ctx.fillStyle = done ? '#5ef2a4' : '#ff4b6b';
      ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center';
      ctx.fillText(done ? 'SAFE' : 'ARMED', cx, cy + 5);
    };
    activeCleanup = () => { cancelAnimationFrame(rafId); window.removeEventListener('keydown', onKey); };
    rafId = requestAnimationFrame(tick);
    ov.classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 7. NEW: Ace-Attorney-Style Cross-Examination!
  function openCrossExam({ title, charId, charName, role, getPortraitSVG, statements, clues, onSolve, onFail }) {
    close();
    let idx = 0;
    let pickingEvidence = false;
    let solved = false;

    const render = (banner = '', msg = '', ok = false, mood = 'smug') => {
      const st = statements[idx];
      card.innerHTML = `
        <div class="mfp-hd"><h3>⚖️ ${esc(title)}</h3><button class="mfp-x" id="mfp-x">×</button></div>
        ${banner ? `<div class="mfp-obj-banner">${esc(banner)}</div>` : ''}
        <div class="mfp-ce-top">
          <div class="mfp-ce-port">${getPortraitSVG ? getPortraitSVG(charId, mood) : ''}</div>
          <div>
            <div style="font-family:Georgia,serif;font-size:18px;color:#f7cf78;font-weight:900">${esc(charName)}</div>
            <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#7be8ff;margin-bottom:4px">${esc(role)}</div>
            <div style="font-size:12px;color:#cfc2e4">Statement <b>${idx + 1} / ${statements.length}</b> — Spot the lie &amp; present contradicting evidence!</div>
          </div>
        </div>
        <div class="mfp-ce-stmt">“${esc(st.text)}”</div>
        ${!solved ? `
          <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center">
            <div style="display:flex;gap:8px">
              <button class="mfp-btn sec" id="mfp-prev">◀ Prev</button>
              <button class="mfp-btn sec" id="mfp-next">Next ▶</button>
            </div>
            <button class="mfp-btn danger" id="mfp-pres">⚡ OBJECTION! Present Evidence</button>
          </div>
          ${pickingEvidence ? `
            <div style="margin-top:10px;font-size:12px;color:#f5c36c;font-weight:800">Select the Evidence Clue that disproves Statement #${idx + 1}:</div>
            <div class="mfp-ce-ev">
              ${clues.map((c) => `<button class="mfp-ce-card" data-ec="${esc(c.id)}"><b>📌 ${esc(c.title)}</b><span>${esc((c.summary || '').slice(0, 72))}</span></button>`).join('')}
            </div>` : ''}
        ` : ''}
        <div class="mfp-msg ${ok ? 'ok' : ''}">${esc(msg)}</div>
      `;
      card.querySelector('#mfp-x').onclick = close;
      if (solved) return;
      card.querySelector('#mfp-prev').onclick = () => { onSfx('click'); idx = (idx - 1 + statements.length) % statements.length; pickingEvidence = false; render(); };
      card.querySelector('#mfp-next').onclick = () => { onSfx('click'); idx = (idx + 1) % statements.length; pickingEvidence = false; render(); };
      card.querySelector('#mfp-pres').onclick = () => { onSfx('click'); pickingEvidence = !pickingEvidence; render(); };
      card.querySelectorAll('[data-ec]').forEach((b) => {
        b.onclick = () => {
          const cid = b.dataset.ec;
          const matches = st.weakness && (Array.isArray(st.weakness) ? st.weakness.includes(cid) : st.weakness === cid);
          if (matches) {
            solved = true;
            onSfx('unlock');
            render('⚡ OBJECTION! CONTRADICTION EXPOSED!', st.breakText || 'The witness cracks under pressure!', true, 'shocked');
            setTimeout(() => { close(); onSolve && onSolve(); }, 1800);
          } else {
            onSfx('error');
            shakeCard();
            pickingEvidence = false;
            onFail && onFail(`False objection against ${charName}!`);
            render('', `“Nice try, detective! That doesn’t contradict what I just said.” (-1 Credibility)`, false, 'smug');
          }
        };
      });
    };
    render();
    ov.classList.remove('hidden');
  }

  return {
    openKeypad,
    openTerminal,
    openShredder,
    openDecoder,
    openPhotoInspector,
    openLaserBypass,
    openCrossExam,
    close,
    isOpen: () => !ov.classList.contains('hidden'),
  };
}
