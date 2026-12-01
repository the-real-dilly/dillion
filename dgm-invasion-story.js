// =====================================================================
// DILLY GONE MAD — INVASION OF PEPINO BEACH: story layer
//  Builds on the existing saga (Operation Last Light, the Red Octomato,
//  Tomatograd, Admiral Ketchupov) with a letterboxed briefing cutscene,
//  named original characters, radio beats tied to battle events and a
//  victory / defeat epilogue. Comedic, pickle-vs-tomato, no gore.
//  Listens to "dgm-invasion" events fired by dgm-battle.js.
// =====================================================================
const CAST = {
  brine: { name: "ADMIRAL HAL BRINE", role: "Dilly's Navy · Brine Actual", icon: "⚓", col: "#38bdf8", side: "ally" },
  snap: { name: "LT. CORNIE \"SNAPBACK\" CORNICHON", role: "PK-14 Dillcat pilot", icon: "✈️", col: "#4ade80", side: "ally" },
  gunny: { name: "GUNNY GERTIE GHERKIN", role: "Pepino Beach defenses", icon: "🪖", col: "#facc15", side: "ally" },
  ketch: { name: "GRAND ADMIRAL MARINARO KETCHUPOV", role: "Tomatograd Invasion Fleet", icon: "🍅", col: "#f87171", side: "enemy" },
  passata: { name: "LT. PASSATA", role: "the Admiral's long-suffering aide", icon: "📋", col: "#fca5a5", side: "enemy" }
};

function initStory() {
  const C = window.DGM_CORE;
  if (!C || window.DGM_INVASION_STORY) return;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => t * t * (3 - 2 * t);

  // ------------------------------------------------------------ UI: letterbox, caption, epilogue card
  const st = document.createElement("style");
  st.textContent = `
    .dgm-lb { position:fixed; left:0; right:0; height:0; background:#000; z-index:60; transition:height .6s ease; pointer-events:none; }
    #dgm-lb-top { top:0; } #dgm-lb-bot { bottom:0; }
    body.dgm-cine .dgm-lb { height:11vh; }
    #dgm-cap { position:fixed; left:50%; bottom:13vh; transform:translateX(-50%); z-index:61; display:none; max-width:min(860px,92vw);
      padding:10px 16px; border-radius:12px; background:rgba(6,10,16,.78); border:1px solid rgba(255,255,255,.14); color:#f8fafc;
      font:600 17px/1.3 'Barlow Condensed',system-ui,sans-serif; letter-spacing:.3px; text-align:left; pointer-events:none; }
    #dgm-cap .who { font:800 13px 'Barlow Condensed',sans-serif; letter-spacing:1.1px; }
    #dgm-cap .role { opacity:.6; font-weight:600; margin-left:6px; }
    #dgm-cine-title { position:fixed; left:50%; top:16vh; transform:translateX(-50%); z-index:61; display:none; text-align:center; color:#fef3c7; pointer-events:none;
      font:900 clamp(30px,5vw,64px)/1 'Barlow Condensed',Impact,sans-serif; letter-spacing:.08em; text-shadow:0 4px 18px rgba(0,0,0,.8); }
    #dgm-cine-title small { display:block; font-size:.32em; letter-spacing:.3em; color:#fca5a5; margin-top:6px; }
    #dgm-cine-skip { position:fixed; right:18px; bottom:calc(11vh + 12px); z-index:62; display:none; cursor:pointer; padding:5px 11px; border-radius:8px;
      background:rgba(15,23,42,.85); color:#e2e8f0; border:1px solid #475569; font:700 12px 'Barlow Condensed',sans-serif; letter-spacing:.8px; }
    #dgm-epi { position:fixed; inset:0; z-index:63; display:none; align-items:center; justify-content:center; background:rgba(0,0,0,.35); }
    #dgm-epi .card { max-width:min(640px,92vw); padding:22px 26px; border-radius:16px; background:rgba(8,12,20,.94); border:2px solid #facc15; color:#f8fafc;
      font:600 16px/1.35 'Barlow Condensed',system-ui,sans-serif; box-shadow:0 16px 50px rgba(0,0,0,.6); }
    #dgm-epi h2 { margin:0 0 8px; font:900 38px/1 'Barlow Condensed',Impact,sans-serif; letter-spacing:.06em; }
    #dgm-epi .btns { display:flex; gap:8px; margin-top:14px; }
    #dgm-epi button { cursor:pointer; padding:7px 14px; border-radius:9px; border:1px solid #64748b; background:#1e293b; color:#fff; font:800 14px 'Barlow Condensed',sans-serif; }
  `;
  document.head.appendChild(st);
  const mk = (tag, id, cls) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; document.body.appendChild(e); return e; };
  mk("div", "dgm-lb-top", "dgm-lb"); mk("div", "dgm-lb-bot", "dgm-lb");
  const cap = mk("div", "dgm-cap"), title = mk("div", "dgm-cine-title"), skip = mk("div", "dgm-cine-skip"), epi = mk("div", "dgm-epi");
  skip.textContent = "SPACE / CLICK — SKIP BRIEFING";

  function caption(who, text) {
    const c = CAST[who];
    cap.innerHTML = `<div class="who" style="color:${c.col}">${c.icon} ${c.name}<span class="role">${c.role}</span></div><div>${text}</div>`;
    cap.style.display = "block";
  }
  function radio(who, text, dur = 5) {
    const c = CAST[who];
    if (window.DGM_COMMS && window.DGM_COMMS.say) window.DGM_COMMS.say(c.name, text, c.side === "enemy" ? "enemy" : who === "brine" ? "gold" : "ally", dur);
    else if (C.subtitle) C.subtitle(`<b>${c.icon} ${c.name}:</b> ${text}`, dur);
  }
  // queue radio lines so beats don't trample each other
  const Q = { list: [], t: 0 };
  function say(lines) { for (const l of lines) Q.list.push(l); }

  // ------------------------------------------------------------ briefing cutscene
  const S = { active: false, t: 0, lineIdx: -1, epi: null };
  const BRIEF_LINES = [
    [0.4, "brine", "All stations, this is Admiral Brine. Radar's lit up on the southern horizon… and I mean <b>lit up</b>."],
    [5.4, "ketch", "Attention, pickle people! This is <b>Grand Admiral Marinaro Ketchupov</b>. After the Red Octomato <i>incident</i> and that Operation Last Light business, I have come for revenge — and your boardwalk."],
    [10.4, "passata", "Admiral, the hat is blocking the bridge window again."],
    [12.6, "ketch", "Silence, Passata! First my <b>Blackjar bombers</b> soften them up for three minutes. Then the hovercraft land. Mwah-ha-<i>ketchup</i>!"],
    [17.6, "gunny", "Flak guns and Brine Shield launchers are dug in on Pepino Beach, Admiral. We just need Dilly down here."],
    [21.4, "brine", "Dilly — get to the beach defenses before that fleet lands. Snapback's flying top cover."],
    [24.2, "snap", "Snapback, wheels up! Try not to get carpet-bombed, Dilly."]
  ];
  const BRIEF_LEN = 27.5;
  function shotCam(t) {
    const B = window.DGM_BATTLE; if (!B) return null;
    const navy = B.enemyNavy || [];
    const cv = navy.find((s) => s.kind === "carrier") || { x: 245, z: 1100 };
    const dock = navy.find((s) => s.dock) || cv;
    const me = C.EXP && C.EXP.veh ? C.EXP.veh : C.D;
    if (t < 5.2) { const u = ease(t / 5.2); return [lerp(-60, -20, u), lerp(34, 26, u), lerp(318, 330, u), lerp(40, 120, u), 18, 1050, 46]; } // horizon: the fleet appears
    if (t < 12.4) { const u = ease((t - 5.2) / 7.2); return [cv.x + lerp(-170, -120, u), lerp(14, 22, u), cv.z - lerp(210, 150, u), cv.x, 22, cv.z, 40]; } // the flagship
    if (t < 17.4) { const u = ease((t - 12.4) / 5); return [dock.x + lerp(80, 40, u), lerp(10, 16, u), dock.z - lerp(150, 120, u), dock.x, 12, dock.z, 44]; } // dock ships & hovercraft
    if (t < 21.2) { const u = ease((t - 17.4) / 3.8); return [lerp(-90, -10, u), lerp(9, 12, u), lerp(318, 324, u), -40, 5, 352, 52]; } // beach defenses
    const u = ease(Math.min(1, (t - 21.2) / 6.3)); return [me.x + lerp(4, 2, u), (me.y || 0) + lerp(38, 16, u), me.z + lerp(-14, -7, u), me.x, (me.y || 0) + 1.2, me.z, 50]; // Dilly, from above (clears nearby buildings)
  }
  function startBriefing() {
    S.active = true; S.t = 0; S.lineIdx = -1;
    document.body.classList.add("dgm-cine");
    title.innerHTML = `INVASION OF PEPINO BEACH<small>TOMATOGRAD STRIKES BACK</small>`; title.style.display = "block";
    skip.style.display = "block";
  }
  function endBriefing() {
    if (!S.active) return;
    S.active = false;
    document.body.classList.remove("dgm-cine");
    cap.style.display = "none"; title.style.display = "none"; skip.style.display = "none";
    C.camOverride = null;
    if (window.DGM_BATTLE && window.DGM_BATTLE.beginRaid) window.DGM_BATTLE.beginRaid();
  }
  skip.onclick = (e) => { e.stopPropagation(); endBriefing(); };
  window.addEventListener("keydown", (e) => { if (S.active && /^(Space|Escape|Enter)$/.test(e.code)) { e.preventDefault(); endBriefing(); } }, true);

  // ------------------------------------------------------------ epilogue
  function epilogue(won, kills) {
    S.epi = { won, t: 0 };
    document.body.classList.add("dgm-cine");
    const body = won
      ? `<h2 style="color:#4ade80">PEPINO BEACH HOLDS!</h2>
         <p>The last hovercraft limps home trailing smoke and marinara-scented regret. The flagship <b>Admiral Ketchupov</b> settles into the shallows, and the Grand Admiral himself is spotted paddling south in an inflatable dinghy shaped like a ketchup bottle, still wearing the hat.</p>
         <p><b style="color:#38bdf8">Admiral Brine:</b> "Outstanding work, Dilly. Lunch on the boardwalk is on the Navy."<br>
         <b style="color:#4ade80">Snapback:</b> "Somebody tell Tomatograd their sauce is weak."<br>
         <b style="color:#f87171">Ketchupov</b> <i>(faintly, over the radio)</i>: "This isn't over, pickle! Next time I bring MORE sauce… after a nap."</p>
         <p style="opacity:.75">Kills: <b>${kills}</b> · Reward: <b>$10,000</b></p>`
      : `<h2 style="color:#f87171">PEPINO BEACH HAS FALLEN… FOR NOW</h2>
         <p>Tomato tanks are doing donuts in the boardwalk parking lot and Ketchupov is posing for photos with a giant foam finger.</p>
         <p><b style="color:#38bdf8">Admiral Brine:</b> "Fall back, regroup, and we'll take it back — they can't hold a beach they keep slipping on."</p>`;
    epi.innerHTML = `<div class="card">${body}<div class="btns"><button id="dgm-epi-again">↻ Fight again</button><button id="dgm-epi-close">Continue free-roam</button></div></div>`;
    epi.style.display = "flex";
    epi.querySelector("#dgm-epi-again").onclick = (e) => { e.stopPropagation(); closeEpi(); if (window.DGM_BATTLE) { window.DGM_BATTLE.stop(); window.DGM_BATTLE.start("beach"); } };
    epi.querySelector("#dgm-epi-close").onclick = (e) => { e.stopPropagation(); closeEpi(); };
  }
  function closeEpi() { epi.style.display = "none"; document.body.classList.remove("dgm-cine"); S.epi = null; C.camOverride = null; }

  // ------------------------------------------------------------ beats
  const BEATS = {
    raidStart: [["brine", "AIR RAID! AIR RAID! Sirens are live — Dilly, get to the beach defenses, now!"], ["gunny", "Flak line, weapons free! Aim for the big white ones!"]],
    raidWave0: [["snap", "Tally ho — Flankenstein fighters and Salsagator gunships, coming in low!"]],
    raidWave1: [["ketch", "My beautiful Blackjars! Drop the special sauce, boys — on the <i>parking lots</i>, I'm not a monster."]],
    raidWave2: [["snap", "Second bomber stream! I'm on their six — Gunny, mind my paint job!"]],
    raidWave3: [["passata", "Admiral, our stealth jets are invisible to radar but very visible to flak."], ["ketch", "Then tell them to be <i>more</i> invisible!"]],
    raidWave4: [["brine", "Last heavy wave! The fleet's warming up the hovercraft — be ready on that beach!"]],
    raidMinute2: [["brine", "Two minutes until the fleet lands."]],
    raidMinute1: [["gunny", "One minute! Everybody find something sturdy to hide behind!"]],
    reachedBeach: [["gunny", "Look who made it! Pull up a sandbag, Dilly — and signal me when you're ready for 'em."]],
    signalReady: [["gunny", "Defenses report READY! Come and get it, tomato heads!"], ["ketch", "They are… ready? Nobody is ever ready! LAUNCH EVERYTHING!"]],
    landing: [["ketch", "Hovercraft, GO GO GO! Bring me that boardwalk — and a corn dog!"], ["brine", "Here they come — hit those hovercraft before they beach!"]],
    firstWave: [["gunny", "They're ashore! First wave on the sand — hold the line!"]],
    turningPoint: [["brine", "Dill Burke and the frigates are in range — this is the turning point, people! Push!"], ["passata", "Admiral, the pickles have a navy."], ["ketch", "Since WHEN?!"]],
    finalPush: [["brine", "Ketchupov's flagship is closing to cover the retreat. Sink that carrier and it's over!"], ["ketch", "Nobody sinks my flagship! …Passata, quietly inflate the emergency dinghy."]],
    victory: [["brine", "Flagship's going down and the landing force is waving white napkins. Pepino Beach is ours!"]],
    defeat: [["ketch", "VICTORY FOR SAUCE! Somebody fetch my foam finger!"]]
  };
  window.addEventListener("dgm-invasion", (ev) => {
    const d = ev.detail || {};
    if (d.name === "briefing") { startBriefing(); return; }
    if (d.name === "raidStart" && S.active) endBriefing();
    if (d.name === "aborted") { if (S.active) { S.active = false; document.body.classList.remove("dgm-cine"); cap.style.display = "none"; title.style.display = "none"; skip.style.display = "none"; } Q.list.length = 0; return; }
    if (BEATS[d.name]) say(BEATS[d.name]);
    if (d.name === "victory" || d.name === "defeat") S.endCam = { won: d.name === "victory", t: 0, kills: d.kills || 0 };
  });

  // ------------------------------------------------------------ per-frame
  const prev = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prev) prev(dt);
    if (S.active) {
      S.t += dt;
      const cam = shotCam(S.t); if (cam) C.camOverride = cam;
      if (S.t > 4.8) title.style.display = "none";
      while (S.lineIdx + 1 < BRIEF_LINES.length && S.t >= BRIEF_LINES[S.lineIdx + 1][0]) { S.lineIdx++; const [, who, txt] = BRIEF_LINES[S.lineIdx]; caption(who, txt); }
      if (S.t >= BRIEF_LEN) endBriefing();
    }
    if (S.endCam) { // slow push-in on the sinking flagship / the overrun beach
      S.endCam.t += dt;
      const B = window.DGM_BATTLE, cv = B && (B.enemyNavy || []).find((s) => s.kind === "carrier");
      if (S.endCam.t < 9 && B && B.state.active) {
        const u = S.endCam.t / 9;
        if (S.endCam.won && cv) C.camOverride = [cv.x - 190 + u * 40, 26 - u * 6, cv.z - 220 + u * 50, cv.x, 8, cv.z, 42];
        else C.camOverride = [-40 + u * 20, 22, 300, -40, 2, 370, 50];
      } else { const e = S.endCam; S.endCam = null; if (!S.active) C.camOverride = null; epilogue(e.won, e.kills); }
    }
    Q.t -= dt;
    if (Q.t <= 0 && Q.list.length && !S.active) { const [who, txt] = Q.list.shift(); radio(who, txt, 4.8); Q.t = 5.0; }
  };

  window.DGM_INVASION_STORY = {
    cast: CAST,
    skip: () => endBriefing(),
    get state() { return { briefing: S.active, t: +S.t.toFixed(1), line: S.lineIdx, queued: Q.list.length, epilogue: !!S.epi, epilogueWon: S.epi ? S.epi.won : null }; }
  };
  console.info("[dgm-invasion-story] Pepino Beach invasion story ready");
}
if (window.DGM_CORE) initStory();
else window.addEventListener("dgm-core-ready", initStory, { once: true });
