(() => {
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app"), sky = $("#sky"), chip = $("#depthChip");
const P = window.PROMPTS, T = Object.fromEntries(window.TIERS.map(t => [t.id, t]));
const MAXDEPTH = 1600; // km from Earth
const QUIPS = ["To Mars!","Hello from the crater!","Rare answers only.","Next stop: Olympus Mons.","Pop quiz time.","Is this thing on?","Humanity, but on two planets."];

/* ---------- utils ---------- */
const norm = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/^the\s+/, "").replace(/[^a-z0-9]/g, "");
const lev = (a, b) => { const m = [...Array(a.length + 1)].map((_, i) => [i]); for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i-1][j] + 1, m[i][j-1] + 1, m[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1)); return m[a.length][b.length]; };
const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = seed => () => (seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x6d2b79f5 >>> 0) / 4294967296;
const today = () => new Date().toISOString().slice(0, 10);
const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("dillion:" + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("dillion:" + k, JSON.stringify(v)); } catch {} } };
const toast = msg => { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 1800); };
const rankOf = d => [...window.RANKS].reverse().find(r => d >= r.min).name;
const TW = { none: { name: "Clear skies", desc: "No twist today. Pure thrust." }, gravity: { name: "Gravity Well", desc: "A miss costs you 30 km." }, flare: { name: "Solar Flare", desc: "Dust answers score nothing." }, jackpot: { name: "Jackpot Burn", desc: "The final prompt counts double." } };
const TWK = ["gravity", "flare", "jackpot"];
const twistFor = seed => TWK[hash("twist" + seed) % 3];
const twistBanner = run => { const t = TW[run.twist || "none"]; return `<div class="twist"><b>Twist · ${t.name}</b> ${t.desc} <span>Boulder-or-better streaks add ×0.25 each.</span></div>`; };
const dayNo = d => Math.floor((Date.parse(d) - Date.parse("2026-01-01")) / 864e5) + 1;

function pixel(art, px = 8) {
  const w = art.rows[0].length, h = art.rows.length; let r = "";
  art.rows.forEach((row, y) => [...row].forEach((c, x) => { if (art.pal[c]) r += `<rect x="${x}" y="${y}" width="1" height="1" fill="${art.pal[c]}"/>`; }));
  return `<svg class="mascot" viewBox="0 0 ${w} ${h}" width="${w * px}" height="${h * px}" shape-rendering="crispEdges" role="img" aria-label="Dill, the Dillion mascot">${r}</svg>`;
}

/* ---------- game engine ---------- */
function setFor(seedStr, n = 7) { const r = rng(hash(seedStr)); const idx = P.map((_, i) => i); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } return idx.slice(0, n); }
function judge(p, guess) {
  const g = norm(guess); if (!g) return null; const L = p.a.length; let hit = -1, best = 9;
  p.a.forEach((e, i) => [].concat(e).forEach(n => { const k = norm(n); const d = k === g ? 0 : (g.length > 4 && lev(k, g) <= (g.length > 8 ? 2 : 1) ? 1 : 9); if (d < best) { best = d; hit = i; } }));
  if (hit < 0 || best > 1) return { tier: "miss", pts: 0, idx: -1 };
  const f = hit / (L - 1); const tier = hit === L - 1 ? "dillion" : f < .25 ? "plankton" : f < .5 ? "schooler" : f < .75 ? "rare" : "deepcut";
  return { tier, pts: T[tier].pts, idx: hit, name: [].concat(p.a[hit])[0], rank: hit + 1 };
}
const gem = p => [].concat(p.a[p.a.length - 1])[0];
const depthOf = run => Math.max(0, run.res.reduce((s, r) => s + r.pts, 0));
function setDepth(m) { const f = Math.min(1, m / MAXDEPTH); document.documentElement.style.setProperty("--depth", f); if (chip) chip.textContent = m + " km"; }

function dust() { const b = $(".dust"); if (!b) return; b.innerHTML = ""; for (let i = 0; i < 26; i++) { const e = document.createElement("i"); e.style.cssText = `top:${Math.random() * 90}%;--dy:${(Math.random() * 60 - 30) | 0}px;animation-duration:${10 + Math.random() * 18}s;animation-delay:-${Math.random() * 28}s;opacity:${.25 + Math.random() * .5};width:${2 + (Math.random() * 4 | 0)}px;height:${2 + (Math.random() * 3 | 0)}px`; b.append(e); } }

/* ---------- views ---------- */
const views = {};
function route() {
  const hash = location.hash;
  const [, name = "", arg] = hash.slice(1).split("/");
  document.querySelectorAll(".top-nav a").forEach(a => {
    if (a.getAttribute("href") === (name ? "#/" + name : "#/")) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  closeMenu(); document.querySelectorAll(".drawer nav a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#/" + name || (!name && a.getAttribute("href") === "#/")));
  // Jumping to the current catalog should preserve the search field and its focus.
  if (hash === "#dg-catalog" && $(".dg-hero") && $("#dg-catalog")) {
    $("#dg-catalog").scrollIntoView();
    return;
  }
  cleanup();
  (views[name || "home"] || views.nf)(arg);
  if ($("#child-process")) setupTeaser();
  if (["#dilly-online-hub", "#dg-catalog", "#child-process"].includes(hash)) $(hash).scrollIntoView();
  else window.scrollTo(0, 0);
  if (!["dive", "unl"].includes(name)) setDepth(name === "home" || !name ? (store.get("run:" + today())?.res ? depthOf(store.get("run:" + today())) : 0) : 0);
}
let cleanup = () => {}; const onLeave = f => { cleanup = f; };

// Title, genre, play URL, cover, description and optional second link.
const library = [
  ["Dilly: Blackout", "Survival thriller", "blackout/", "blackout/cover.webp", "Rome, NY. Winter 2027. Restore three power relays and descend beneath Griffiss to confront Dilly AI 2.0. Play solo or bring up to three friends. Use an EMP to escape hunters and choose how the blackout ends."],
  ["Thin Air", "Mountain survival", "thin-air.html", "img/cards/thin-air.jpg?v=2", "Our new flagship: rope up with your AI teammates and climb the Brinehorn from Base Camp to the summit. Kick-step up icy couloirs, balance on ladders over crevasses, clip into fixed ropes and brace in time when someone slips — or the whole team slides. The higher you go, the thinner the air: your oxygen gauge starts to lie and you see things nobody else can. Ping it to ask the team… if they say \"there's nothing there\", don't step on that ladder."],
  ["Saltbound", "Pirate adventure", "saltbound/", "img/cards/saltbound.jpg?v=2", "Captain the Red Finch through the Cinder Keys. Ring the spirit bell to drive off ghost ships, then head ashore to find the three seals that unlock the crown vault."],
  ["Dilly Gone Mad", "Open world", "dilly-gone-mad.html#play", "img/cards/dilly-gone-mad.jpg", "Our flagship cinematic 3D open-world sandbox across sunset-lit Los Pepinos and fortified Tomato Island. Steal supercars, launch F-14s & F-22s off the aircraft carrier, commandeer the armored war train and stealth submarine, survive the Tomato Island nuclear story campaign, and play live with friends on Dilly Cloud.", "dilly-gone-mad.html#trailer", "Trailer"],
  ["Dilly Deli: After Hours", "Fruit slicing arcade", "after-hours/", "after-hours/cover.webp", "Slice fruit and sandwich fixings to fill tickets in a midnight diner. Chain cuts, dodge hot pans and race the closing bell in a 60-second shift."],
  ["Dilly Deli Tycoon", "Restaurant tycoon", "deli-tycoon/", "deli-tycoon/cover.webp", "Take over a tiny sandwich shop in Rome, NY. Serve the lunch rush, set prices, hire your crew and open six locations from New York to Los Angeles."],
  ["Dilly Exchange", "Stock market", "dilly-exchange/index.html", "img/cards/dilly-exchange.jpg", "Our flagship real-time stock exchange & prediction market on Dilly Cloud. Trade live 1Hz candlestick charts, Level-2 order books, and 5× leveraged shorts on the world's top corporations—led by #1 Dilly AI, #2 Dilly Gaming, and #3 Dilly Deli. Watch chaotic DX-TV Fake Press Conferences shock the tape, bet DillyCast YES/NO contracts, buy into live Empire Tycoon IPOs, and sync your portfolio across mobile & desktop with Dilly ID.", "empire-tycoon/index.html", "Empire Tycoon"],
  ["High Peaks", "Snowboarding", "high-peaks/", "img/cards/high-peaks.jpg", "Carve three downhill courses in the Adirondacks. Time your jumps and land spins on the way down."],
  ["Dilly Motorsport", "Racing", "dilly-motorsport.html", "img/cards/dilly-motorsport.jpg", "Wheel-to-wheel 3D motorsport sim featuring high-downforce Formula Brine open-wheelers and 30-car Pickle Cup V8 stock packs. Race Dill Valley GP, Harbor Lights at night, Brinewater Superspeedway's 30° banking, and the Gherkin Bowl bullring with slipstream drafting, live pit strategy, cockpit view, and telemetry HUD."],
  ["The Case of the Missing Floppa", "Detective mystery", "missing-floppa.html", "img/cards/missing-floppa.jpg", "“Find Floppa. Trust nobody.” A LucasArts-style detective adventure: search Floppa's apartment, interrogate Bingus, crack Tim Cheese's lab, connect red-string clues on your Evidence Board, and descend into the Floppa Underground to uncover The Great Floppenning."],
  ["The Hunt for John Pork", "Detective adventure", "john-pork.html", "img/cards/john-pork.jpg", "“He called. You declined. Now he’s missing.” Explore Porksville, Tim Cheese’s Hideout, the Free John Pork Protest Zone & The Pork Underground. Drive the Ham-Borghini and Floppermobile, toss live Floppers, decode secret transmissions, and unravel a 15-mission internet conspiracy."],
  ["Empire Tycoon", "Business sim", "empire-tycoon/index.html", "img/cards/empire-tycoon.jpg", "Start with $10 and a Lemonade Stand. Scale 27 businesses with arbitrary-precision finance, watch a 3D metropolis rise across 8 districts, gild franchises ×7.77 in the Empire Points Vault, auto-IPO live onto Dilly Exchange, and seamlessly continue your empire across mobile & desktop on Dilly Cloud."],
  ["Imperium Royale", "Card strategy", "rome-royale/index.html", "img/cards/rome-royale.jpg", "Build your 8-card Roman battle deck with Julius Caesar, War Elephants, Equites Chariots, Aquila Eagles, and Greek Fire. Fight across the twin Tiber River bridges against tactical Roman Legates solo or duel live players on Dilly Cloud."],
  ["Dilly Strike", "Tactical shooter", "dilly-strike/index.html", "img/cards/dilly-strike.jpg", "Competitive 3D tactical shooter on Dustline Citadel. Buy Vandals, Phantoms & scoped Operators, deploy Flashbangs, Smokes & Dashes, and battle Tactical Bots or live players on Dilly Cloud.", "dilly-strike/index.html#trailer", "Trailer"],
  ["DillyVerse", "Sandbox", "dillyverse/index.html", "img/cards/dillyverse.jpg", "Build. Explore. Survive. Infinite chunk-based 3D worlds with 5 biomes, 3D caves, ores, 3×3 crafting, furnaces, creatures, persistent worlds, and live multiplayer powered by Dilly Cloud."],
  ["Dilly Fortress", "Tower defense", "dilly-fortress/index.html", "img/cards/dilly-fortress.jpg", "Command 6 upgradeable turrets including Tesla Arcs, Railguns, and the Dilly Brine Cannon. Call in Airstrikes, Freeze Novas, and Overdrive against 20 waves + Endless Mode."],
  ["Dilly Nite", "Build & fight", "dilly-nite.html", "img/dilly-nite.png", "Jump from the Brine Blimp, glide onto the island, harvest wood, brick and metal, and build forts mid-fight. Crack Golden Jars, outrun the Brine Storm and be the Last Dill Standing.", "dilly-nite-trailer.html", "Trailer"],
  ["Dillion: Last Zone", "Battle royale", "last-zone.html", "img/cards/last-zone.jpg", "Drop over Zone Nine off Los Pepinos with 12 weapons, drivable vehicles, Buy Stations, Contracts, UAVs, Precision Airstrikes, and The Pit 1v1 second-chance arena.", "last-zone-preview.html", "Showcase"],
  ["Dilly Goes Wild", "Arcade action", "dilly-goes-wild.html#play", "img/cards/dilly-goes-wild.jpg", "Tear through a rain-soaked city after dark, snag fast rides, rack up cash combos, and outmaneuver the police in pure arcade style.", "dilly-goes-wild.html#trailer", "Trailer"]
];
const spotlights = [
  [library[0][3],"Dilly AI has cut the power in Rome, NY. Outrun its hunters and take back the grid, solo or with up to three friends."],
  ["img/cards/brinehorn.webp","Rope up on the Brinehorn. Race the weather and ration your oxygen on the climb to 8,540 meters."],
  [library[2][3],"Captain the Red Finch through the Cinder Keys. Outrun ghost ships and unlock the Hollow Crown."],
  [library[3][3],"Take the wheel in Los Pepinos. Steal a jet, board the war train or take the fight to Tomato Island."],
  [library[4][3],"Swipe through flying fruit and deli fixings. Fill the midnight rush orders before the kitchen closes."],
  [library[5][3],"Turn a corner sandwich shop in Rome, NY into a coast-to-coast franchise. Set prices, hire your crew and handle the lunch rush."]
];
const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12"/></svg>';
const playIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" stroke="none" d="M4 3q0-2 2-.8l11 6.6q1.8 1.2 0 2.4L6 17.8q-2 1.2-2-.8z"/></svg>';
const credit = '<a class="dg-credit" href="dilly-ai/">Redesigned by <b>Dilly AI 2.0</b></a>';
const promos = `
  <section class="dg-promos" aria-label="Dilly previews">
    <a class="dg-ai" href="dilly-ai/">
      <span class="dg-promo-label">Coming 2027</span>
      <strong>Dilly AI <b>2.0</b></strong>
      <span class="dg-link">Try the demo ${arrow}</span>
    </a>
    <a class="dg-studio" href="dilly-studios.html">
      <span class="dg-promo-label">Films &amp; trailers</span>
      <strong>Dilly Studios</strong>
      <span class="dg-link">Watch now ${arrow}</span>
    </a>
    <a class="dg-deli" href="dilly-deli/">
      <span class="dg-promo-label">Recipes &amp; videos</span>
      <strong>Dilly Deli</strong>
      <span class="dg-link">Start cooking ${arrow}</span>
    </a>
  </section>
  <section class="dg-stratos" id="stratos-promo" aria-labelledby="stratos-promo-name">
    <div class="dg-stratos-copy">
      <span class="dg-promo-label">Dilly AI 2.0 &nbsp; / &nbsp; Desktop Agent &nbsp;·&nbsp; Free Download v0.2.0</span>
      <h2 id="stratos-promo-name">STRATOS</h2>
      <p>Control your desktop at the speed of thought — powered by Ollama, OpenAI Codex, Devin / Devin-Fed, Gemini, or Anthropic Claude Code CLI, plus offline Whisper voice.</p>
      <div class="dg-stratos-chips" aria-label="Supported backends">
        <span>Ollama</span><span>OpenAI Codex</span><span>Devin-Fed CLI</span><span>Gemini CLI</span><span>Claude Code</span><span>Guide Overlay</span>
      </div>
      <div class="dg-actions">
        <a class="dg-stratos-btn" href="dilly-ai/stratos/#demo">${playIcon} Launch Interactive Demo</a>
        <a class="dg-link" href="dilly-ai/downloads/dilly-ai-2.0-stratos-v0.2.0.zip" download>Download v0.2.0 (.zip) ${arrow}</a>
        <a class="dg-link" href="dilly-ai/stratos/#download">Installers &amp; CLI Guide ${arrow}</a>
      </div>
    </div>
    <a class="dg-stratos-preview" href="dilly-ai/stratos/#demo" aria-label="Open STRATOS interactive desktop demo">
      <div class="dg-sp-pill"><i class="dg-sp-orb"></i><b>STRATOS · qwen3-vl:8b</b><span>Clicking Export PDF…</span></div>
      <div class="dg-sp-card">
        <div class="dg-sp-bar"><i></i><i></i><i></i><span>Q4_Revenue_Forecast.sheet</span><em class="dg-sp-btn">Export PDF</em></div>
        <div class="dg-sp-rows"><span></span><span></span><span class="hi"></span></div>
        <div class="dg-sp-pointer"><span>Pivot Table lives here</span></div>
      </div>
    </a>
  </section>
  <section class="dg-teaser" id="child-process" aria-labelledby="teaser-name">
    <span class="dg-promo-label">Dilly Studios &nbsp; / &nbsp; A Dilly AI short</span>
    <h2 id="teaser-name">Child Process</h2>
    <p>Four agents. Five voices.</p>
    <div class="dg-actions">
      <button type="button" aria-haspopup="dialog">${playIcon} Play teaser &nbsp;·&nbsp; 0:14</button>
      <a class="dg-link" href="dilly-studios.html#child-process">Watch in Studios ${arrow}</a>
    </div>
    <dialog aria-label="Child Process teaser">
      <div><strong>Child Process · Teaser</strong><button type="button" aria-label="Close teaser">×</button></div>
      <video aria-label="Child Process teaser" playsinline controls preload="none"></video>
      <div><small>Glitch effects and distorted audio</small>
        <a class="dg-link" href="dilly-studios.html#child-process">Full film ${arrow}</a>
      </div>
    </dialog>
  </section>`;
function setupTeaser() {
  const dialog = $("#child-process dialog");
  const video = dialog.querySelector("video");
  const release = () => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  };
  $("#child-process .dg-actions button").onclick = () => {
    dialog.showModal();
    video.src = "films/child-process-teaser.mp4";
    video.play().catch(() => { /* Native controls allow manual playback. */ });
  };
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclose = release;
  onLeave(() => {
    dialog.onclose = null;
    if (dialog.open) dialog.close();
    if (video.hasAttribute("src")) release();
  });
}
function gameShelf(all = false) {
  return `<section id="dg-catalog" class="dg-section">
    <div class="dg-sec-head">
      ${all ? "<h1>All games</h1>" : "<h2>Game library</h2>"}
      <label class="dg-query">
        <svg viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <input id="filter-games" aria-label="Search games" placeholder="Search games" type="search" autocomplete="off">
      </label>
    </div>
    <div class="dg-grid">
      ${library.map(([name,genre,href,image,desc,extra,label])=>`
        <article class="dg-game">
          <a class="dg-shot" href="${href}" aria-label="Play ${esc(name)}">
            <img loading="lazy" src="${image}" alt="" width="1280" height="720">
            <span>${playIcon}</span>
          </a>
          <div class="dg-body">
            <span>${esc(genre)}</span>
            <h3><a href="${href}">${esc(name)}</a></h3>
            <details><summary>Game details</summary>
              <p>${esc(desc)}</p>
              ${extra?`<a href="${extra}">${label} ${arrow}</a>`:""}
            </details>
          </div>
        </article>`).join("")}
    </div>
    <p id="game-status" role="status" hidden>No games match your search. Try a title or genre.</p>
  </section>`;
}
function filterGames() {
  const cards = [...app.querySelectorAll(".dg-game")];
  $("#filter-games").oninput = e => {
    const term=e.target.value.toLowerCase().trim();
    cards.forEach((card,i)=>card.hidden=!library[i].slice(0,2).join(" ").toLowerCase().includes(term));
    $("#game-status").hidden = cards.some(card=>!card.hidden);
  };
}

views.home = () => {
  setDepth(0);
  app.innerHTML = `
  <section class="dg-hero" aria-label="Featured games" aria-roledescription="carousel">
    <img id="hero-art" alt="" fetchpriority="high">
    <div class="dg-feature">
      <div class="dg-kicker"><i></i>Game spotlight</div>
      <div aria-live="polite" aria-atomic="true">
        <h1></h1>
        <p class="dg-lede"></p>
      </div>
      <div class="dg-hero-actions">
        <a class="btn big" id="hero-play">${playIcon} Play now</a>
        <a class="btn big ghost" href="#dg-catalog">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z"/></svg>Browse games
        </a>
      </div>
    </div>
    <div class="dg-controls">
      <button id="dg-prev" aria-label="Previous featured game"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg></button>
      ${spotlights.map((_, i)=>`<button class="dg-pick" aria-label="Show ${library[i][0]}"></button>`).join("")}
      <button id="dg-next" aria-label="Next featured game"><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>
    </div>
  </section>
  <div class="dg-byline">${credit}</div>
  ${promos}
  ${gameShelf()}
  <section class="dg-arcade-strip">
    <div>
      <h3>Quick-play arcade</h3>
      <p class="dg-sub">Try the daily challenge, a crossword or a round of Rocket Relay.</p>
    </div>
    <div class="dg-actions">
      <a class="btn" href="#/games">All games ${arrow}</a>
      <a class="btn ghost" href="#/dive">Daily challenge</a>
    </div>
  </section>
  <footer class="dg-footer">
    <img src="img/dilly-gaming-logo.png" alt="Dilly Gaming">
    <p>Dilly ID syncs your Empire Tycoon and Dilly Exchange progress across devices.</p>
    ${credit}
  </footer>`;
  const buttons = [...app.querySelectorAll(".dg-pick")];
  let slide = 0;
  function feature(i) {
    slide = (i + spotlights.length) % spotlights.length;
    const [name,,url] = library[slide];
    const [src,line] = spotlights[slide];
    $(".dg-hero").dataset.slide = slide;
    $("#hero-art").src = src;
    $(".dg-feature h1").textContent = name;
    $(".dg-lede").textContent = line;
    $("#hero-play").href = url;
    $("#hero-play").setAttribute("aria-label","Play "+name);
    buttons.forEach((b,j) => b.setAttribute("aria-pressed",j===slide));
  }
  buttons.forEach((b,i) => b.onclick = () => feature(i));
  $("#dg-prev").onclick = () => feature(slide-1);
  $("#dg-next").onclick = () => feature(slide+1);
  feature(0);
  filterGames();
};

function diveView(run, save, opts) {
  const set = run.set; let i = run.res.length;
  const render = () => {
    setDepth(depthOf(run));
    if (i >= set.length) return summary();
    const p = P[set[i]];
    app.innerHTML = `${gauge(run)}${twistBanner(run)}<div class="prog">${set.map((_, k) => `<span class="${k < i ? "d t-" + run.res[k].tier : k === i ? "cur" : ""}"></span>`).join("")}</div>
      <div class="prompt"><small>Prompt ${i + 1} of ${set.length}</small>${esc(p.q)}</div>
      <form class="guess" autocomplete="off"><input id="g" placeholder="type your answer…" autofocus enterkeyhint="go"><button class="btn">Launch</button></form>
      <div id="out"></div><div class="row"><button class="btn ghost small" id="skip">Skip (0 km)</button></div>`;
    const f = $("form"), inp = $("#g"); inp.focus();
    f.onsubmit = e => { e.preventDefault(); const r = judge(p, inp.value); if (!r) return; reveal(p, r, inp.value); };
    $("#skip").onclick = () => reveal(p, { tier: "miss", pts: 0, idx: -1 }, "—");
  };
  const reveal = (p, r, guess) => {
    const HOT = ["rare", "deepcut", "dillion"], hot = HOT.includes(r.tier), notes = []; let streak = 0, pts = r.pts;
    for (let k = run.res.length - 1; k >= 0 && HOT.includes(run.res[k].tier); k--) streak++;
    if (hot && streak) { const m = 1 + .25 * Math.min(streak, 4); pts = Math.round(pts * m); notes.push(`Thrust streak ×${m}`); }
    const tw = run.twist || "none";
    if (tw === "gravity" && r.tier === "miss") { pts = -30; notes.push("Gravity well −30 km"); }
    if (tw === "flare" && r.tier === "plankton") { pts = 0; notes.push("Solar flare wiped it out"); }
    if (tw === "jackpot" && i === run.set.length - 1) { pts *= 2; notes.push("Jackpot burn ×2"); }
    r = { ...r, pts }; run.res.push({ ...r, guess }); save(run); const t = T[r.tier], total = depthOf(run);
    const msg = { plankton: "Everyone's here. Just dust on the wind.", schooler: "Solid. You're in the pebble field.", rare: "Now we're getting somewhere.", deepcut: "Crater-sized answer. Impressive.", dillion: "ONE IN A DILLION. You found the gem!", miss: "Nothing out here but red dust." }[r.tier];
    $("form").remove(); $("#skip").remove();
    $("#out").innerHTML = `<div class="result t-${r.tier}"><div class="tier">${t.glyph} ${t.name}${r.name ? " · " + esc(r.name) : ""}</div><div class="meters">${r.pts < 0 ? "−" : "+"}<span id="cnt">0</span> km</div><div>${msg}</div>${notes.length ? `<div class="notes">${notes.join(" · ")}</div>` : ""}
      ${r.tier !== "dillion" ? `<div class="gem">The gem here was <b>${esc(gem(p))}</b>.</div>` : ""}</div>
      <div class="row center"><button class="btn big" id="next">${i + 1 >= run.set.length ? "Touch down" : "Next ▲"}</button></div>`;
    countUp($("#cnt"), Math.abs(r.pts)); setDepth(total); fx(hot ? "boost" : ""); const g = $(".gauge .mark"); if (g) g.style.top = Math.min(100, total / MAXDEPTH * 100) + "%";
    $("#next").focus(); $("#next").onclick = () => { i++; render(); };
  };
  const summary = () => {
    const total = depthOf(run), counts = {}; run.res.forEach(r => counts[r.tier] = (counts[r.tier] || 0) + 1);
    const grid = run.res.map(r => T[r.tier].sq).join("");
    const share = `Dillion ${opts.label}\n${grid}\n${total} km · ${rankOf(total)}\n${location.origin}${location.pathname}`;
    app.innerHTML = `<section class="summary card"><p class="eyebrow">${opts.label}</p><div class="mascot-wrap sm">${pixel(window.MASCOT, 6)}</div>
      <div class="big"><span id="cnt">0</span><small> km</small></div><h2>${rankOf(total)}</h2><div class="grid">${grid}</div>
      <div class="bars">${window.TIERS.map(t => `<div class="bar t-${t.id}"><span>${t.name}</span><i style="width:${(counts[t.id] || 0) / run.set.length * 100}%"></i><b>${counts[t.id] || 0}</b></div>`).join("")}</div>
      <ol class="review">${run.res.map((r, k) => `<li class="t-${r.tier}"><span>${esc(P[run.set[k]].q)}</span><b>${esc(r.guess)} · ${r.pts} km</b></li>`).join("")}</ol>
      <div class="row center"><button class="btn" id="share">Copy result</button>${opts.again ? `<button class="btn pink" id="again">Launch again</button>` : `<a class="btn ghost" href="#/unlimited">∞ Keep launching</a>`}</div></section>`;
    countUp($("#cnt"), total, 1200); setDepth(total);
    $("#share").onclick = async () => { try { await navigator.clipboard.writeText(share); toast("Copied! Share your distance."); } catch { toast("Copy failed"); } };
    if (opts.again) $("#again").onclick = opts.again;
    if (opts.record) opts.record(total);
  };
  render();
}
const gauge = run => `<div class="gauge" aria-hidden="true"><i class="mark" style="top:${Math.min(100, depthOf(run) / MAXDEPTH * 100)}%"></i><span>0</span><span>${MAXDEPTH}</span></div>`;
function countUp(el, to, ms = 600) { const t0 = performance.now(); (function f(t) { const k = Math.min(1, (t - t0) / ms); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); })(t0); }

function recordStats(key, depth) { const s = store.get("stats", { dives: 0, best: 0, total: 0, days: [] }); if (!s.days.includes(key)) { s.days.push(key); s.dives++; s.total += depth; s.best = Math.max(s.best, depth); store.set("stats", s); } }

views.dive = date => {
  const d = date || today(), key = "run:" + d; let run = store.get(key) || { set: setFor("dillion-" + d), res: [], twist: twistFor(d) };
  diveView(run, r => store.set(key, r), { label: `Mission #${dayNo(d)}`, record: depth => recordStats(d, depth) });
};
views.unlimited = () => {
  const seed = Date.now().toString(36); let run = { set: setFor(seed), res: [], twist: TWK[Math.floor(Math.random() * 3)] };
  const start = () => { run = { set: setFor(Math.random().toString(36)), res: [], twist: TWK[Math.floor(Math.random() * 3)] }; diveView(run, () => {}, { label: "Unlimited", again: start }); };
  diveView(run, () => {}, { label: "Unlimited", again: start });
};
views.archive = () => {
  const days = [...Array(14)].map((_, k) => new Date(Date.now() - k * 864e5).toISOString().slice(0, 10));
  app.innerHTML = `<h1>The logbook</h1><p class="sub">Every past mission, ready to re-fly.</p>${days.map(d => { const r = store.get("run:" + d); const done = r && r.res.length >= 7;
    return `<a class="card pack link" href="#/dive/${d}"><div><h3>Mission #${dayNo(d)}${d === today() ? '<span class="tag">TODAY</span>' : ""}</h3><p>${d}</p></div><b class="${done ? "t-dillion" : ""}">${done ? depthOf(r) + " km" : r ? "in progress" : "unplayed"}</b></a>`; }).join("")}`;
};
views.packs = () => {
  const packs = [["Words & Language", "30 chapters · fill the notebook, word by word", 1], ["Now Showing", "30 pictures · a night drive down the boulevard", 1], ["Game On", "30 games · run the gauntlet, court to podium", 1], ["Passport Ready", "30 expeditions · around the world in seven answers", 1], ["Music", "from the charts to the deep cuts", 0]];
  app.innerHTML = `<h1>Themed packs</h1><p class="sub">beyond the daily landing <span class="tag">BETA</span></p>${packs.map(([n, d, on]) => `<div class="card pack ${on ? "" : "soon"}"><div><h3>${n}</h3><p>${d}</p></div>${on ? '<a class="btn small" href="#/unlimited">Open →</a>' : '<span class="tag">SOON</span>'}</div>`).join("")}`;
};
views.me = () => {
  const s = store.get("stats", { dives: 0, best: 0, total: 0, days: [] });
  app.innerHTML = `<h1>My Dillion</h1><p class="sub">your flight record</p><div class="card stats"><div><b>${s.dives}</b><span>missions</span></div><div><b>${s.best}</b><span>best distance (km)</span></div><div><b>${s.dives ? Math.round(s.total / s.dives) : 0}</b><span>avg distance (km)</span></div></div>
  <div class="card"><h3>Current rank</h3><p class="t-dillion" style="font-size:34px;margin:6px 0">${rankOf(s.best)}</p><p class="sub">Next: ${(window.RANKS.find(r => r.min > s.best) || {}).name || "you're on the summit"}</p></div>
  <button class="btn ghost" id="reset">Reset progress</button>`;
  $("#reset").onclick = () => { if (confirm("Erase all Dillion progress on this device?")) { Object.keys(localStorage).filter(k => k.startsWith("dillion:")).forEach(k => localStorage.removeItem(k)); route(); } };
};
views.friends = () => {
  app.innerHTML = `<h1>Friends</h1><p class="sub">fly together</p><div class="card"><p>Leaderboards are in orbit soon. Until then, challenge a friend: send them your result and see who flies farther.</p><button class="btn" id="link">Copy invite link</button></div>`;
  $("#link").onclick = async () => { try { await navigator.clipboard.writeText(location.href.split("#")[0]); toast("Link copied"); } catch { toast("Copy failed"); } };
};
views.faq = () => {
  const qa = [["how does scoring work?", "Every answer sits somewhere on a popularity ladder. Common answers land in Dust and add few kilometers; rarer ones carry you farther. The single rarest answer in a set is the Dillion."], ["why is autocorrect so generous?", "A one or two letter slip shouldn't cost you a prompt, so near-matches are accepted. Some answers also have aliases (Da Vinci / Leonardo)."], ["why was my answer not listed?", "The answer sets are curated by hand and can miss a fair answer. If yours did, that's on us."], ["is it the same for everyone?", "Yes. The daily landing is seeded by the date, so every diver gets the same seven prompts."], ["where is my progress saved?", "In this browser only. Clearing site data resets it."]];
  app.innerHTML = `<div class="faq"><h1>FAQ</h1>${qa.map(([q, a]) => `<h3>${q}</h3><p>${a}</p>`).join("")}</div>`;
};
views.nf = () => { app.innerHTML = `<h1>Lost in space</h1><p class="sub">That page doesn't exist.</p><a class="btn" href="#/">Back to Earth</a>`; };

/* ---------- Rocket Relay (solo) ---------- */
views.party = () => {
  const mk = () => {
    const p = P[Math.floor(Math.random() * P.length)], used = new Set(); let score = 0, ms = 7000, last = performance.now(), dead = false, size = 1;
    app.innerHTML = `<h1>Rocket Relay</h1><p class="sub">pass the rocket · don't let it blow up on you</p><div class="card"><div class="prompt"><small>Name as many as you can</small>${esc(p.q)}</div>
      <div class="puffer" id="pf">🚀</div><div class="timer"><div id="tm"></div></div><form class="guess" autocomplete="off"><input id="g" placeholder="quick!" autofocus><button class="btn pink">Pass</button></form><p class="sub">Score: <b id="sc">0</b> · each answer must be new</p><div class="chips" id="ch"></div></div>`;
    const inp = $("#g"), tm = $("#tm"), pf = $("#pf"); inp.focus();
    const tick = () => { if (dead) return; const now = performance.now(); ms -= now - last; last = now; tm.style.width = Math.max(0, ms / 70) + "%"; pf.style.transform = `scale(${size + (1 - ms / 7000) * .5})`;
      if (ms <= 0) { dead = true; pf.textContent = "💥"; $("form").insertAdjacentHTML("afterend", `<div class="row center"><button class="btn pink" id="again">Again</button></div>`); $("form").remove(); $("#again").onclick = mk; return; } raf = requestAnimationFrame(tick); };
    let raf = requestAnimationFrame(tick); onLeave(() => { dead = true; cancelAnimationFrame(raf); });
    $("form").onsubmit = e => { e.preventDefault(); const r = judge(p, inp.value); inp.value = ""; if (!r || r.idx < 0 || used.has(r.idx)) { pf.animate([{ transform: "translateX(-8px)" }, { transform: "translateX(8px)" }, { transform: "none" }], 180); return; }
      used.add(r.idx); score++; ms = Math.max(2500, 7000 - score * 250); size = Math.min(1.6, size + .02); $("#sc").textContent = score; $("#ch").insertAdjacentHTML("beforeend", `<span class="t-${r.tier}">${esc(r.name)}</span>`); };
  }; mk();
};

/* ---------- starship + game wiring ---------- */
const ship = $("#ship");
function fx(kind) { if (!ship || !kind) return; ship.classList.remove("launch", "boost"); void ship.offsetWidth; ship.classList.add(kind === "boost" ? "boost" : "launch"); }
if (ship) { $("#shipSvg").innerHTML = pixel(window.STARSHIP, 6); ship.addEventListener("animationend", e => { if (e.target === ship) ship.classList.remove("launch", "boost"); }); ship.onclick = () => fx("launch");
  setInterval(() => { if (!document.hidden) fx("launch"); }, 45000); setTimeout(() => fx("launch"), 2500); }
const H = { app, gameShelf, filterGames, promos, credit, esc, store, toast, onLeave, pixel, setDepth, today, dayNo, fx };
Object.entries(window.GAME_VIEWS || {}).forEach(([k, f]) => { views[k] = a => f(H, a); });

/* ---------- chrome ---------- */
const drawer = $("#drawer"), scrim = $("#scrim");
function openMenu() { drawer.inert = false; drawer.classList.add("open"); $("#closeBtn").focus(); scrim.classList.add("show"); $("#menuBtn").setAttribute("aria-expanded", "true"); drawer.setAttribute("aria-hidden", "false"); }
function closeMenu() { if (drawer.contains(document.activeElement)) $("#menuBtn").focus(); drawer.inert = true; drawer.classList.remove("open"); scrim.classList.remove("show"); $("#menuBtn").setAttribute("aria-expanded", "false"); drawer.setAttribute("aria-hidden", "true"); }
drawer.addEventListener("click", e => { if(e.target.closest("a")) closeMenu(); });
$("#menuBtn").onclick = openMenu; $("#closeBtn").onclick = closeMenu; scrim.onclick = closeMenu;
addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });
const peek = $("#peek"); if (peek) { $("#peekSvg").innerHTML = pixel(window.ELON, 6); const say = $("#peekSay");
  peek.onclick = () => { say.textContent = QUIPS[Math.floor(Math.random() * QUIPS.length)]; peek.classList.add("talk"); setTimeout(() => peek.classList.remove("talk"), 2200); }; }
addEventListener("hashchange", route); dust(); route();
})();
