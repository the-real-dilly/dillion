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
  const [, name = "", arg] = location.hash.slice(1).split("/");
  closeMenu(); document.querySelectorAll(".drawer nav a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#/" + name || (!name && a.getAttribute("href") === "#/")));
  cleanup(); (views[name || "home"] || views.nf)(arg); window.scrollTo(0, 0);
  if (!["dive", "unl"].includes(name)) setDepth(name === "home" || !name ? (store.get("run:" + today())?.res ? depthOf(store.get("run:" + today())) : 0) : 0);
}
let cleanup = () => {}; const onLeave = f => { cleanup = f; };

views.home = () => {
  setDepth(0);
  app.innerHTML = `
  <section class="dg-hero">
    <div class="dg-hero-glow" aria-hidden="true"></div>
    <img class="dg-hero-logo" src="img/dilly-gaming-logo.png" alt="Dilly Gaming">
    <div class="dg-pill">★ NEW FLAGSHIP: THIN AIR · PLUS DILLY EXCHANGE &amp; DILLY GONE MAD</div>
    <h1>Next-Gen Browser Games.<br><em>Zero Downloads.</em></h1>
    <p class="dg-lede">Home of our flagship climb <strong>THIN AIR</strong> — rope up and summit the Brinehorn while the thin air plays tricks on you — alongside <strong>Dilly Exchange (DX)</strong>, our live global stock market &amp; DillyCast arena, and <strong>Dilly Gone Mad</strong>, our 3D open-world action epic across Los Pepinos &amp; Tomato Island — plus 9 more instant-play worlds.</p>
    <div class="dg-hero-actions">
      <a class="btn big" style="background:linear-gradient(135deg,#38bdf8,#6366f1);color:#fff;border-color:#a5b4fc" href="thin-air.html">🏔️ Play THIN AIR</a>
      <a class="btn big" href="dilly-exchange/index.html">📈 Play Dilly Exchange (Stock Market)</a>
      <a class="btn big" style="background:linear-gradient(135deg,#f59e0b,#ef4444);color:#090c12;border-color:#fca5a5" href="dilly-gone-mad.html#play">🎬 Play Dilly Gone Mad</a>
      <a class="btn big" href="saltbound/">🏴‍☠️ Play Saltbound</a>
      <a class="btn big" href="high-peaks/">🏂 Play High Peaks</a>
      <a class="btn ghost" href="#dg-catalog">▼ More Games</a>
    </div>
    <div class="dg-stats">
      <div><strong>3</strong><span>Flagship Titles</span></div>
      <div><strong>12</strong><span>Total Studio Worlds</span></div>
      <div><strong>Dilly ID</strong><span>Dilly Cloud</span></div>
      <div><strong>0 MB</strong><span>Instant Play</span></div>
    </div>
    <div style="margin-top:16px;padding:10px 14px;border-radius:12px;background:rgba(16,185,129,0.10);border:1px solid rgba(52,211,153,0.32);font-size:13px;line-height:1.45;max-width:760px;margin-inline:auto;color:#d1fae5">
      <strong>☁️ Dilly ID Multi-Device Accounts (Dilly Cloud):</strong> Sign in once to sync your <strong>Empire Tycoon</strong> empire &amp; <strong>Dilly Exchange (DX)</strong> portfolio across phones, tablets &amp; desktop — powered by Dilly Cloud. <span style="color:#fcd34d;font-weight:700">Other Dilly Gaming titles — Coming Soon!</span>
    </div>
  </section>

  <a class="dg-ai" href="dilly-ai/">
    <div><span>Coming soon in 2027</span><strong>DILLY AI <b>2.0</b></strong></div>
    <div class="dg-ai-action">Watch the reveal &amp; try the demos <svg aria-hidden="true" width="20" height="20" fill="none" stroke="#ff745b" stroke-width="2" viewBox="0 0 24 24"><path d="M5 19 19 5M6 5h13v13"/></svg></div>
  </a>

  <section id="dg-flagships" class="dg-section">
    <div class="dg-sec-head">
      <div>
        <p class="dg-kicker">★ STUDIO SPOTLIGHT</p>
        <h2>Our Flagship Titles</h2>
      </div>
      <a class="btn small ghost" href="#dg-catalog">Explore All 12 Worlds ↓</a>
    </div>

    <div class="dg-flagship-grid">
      <article class="dg-game featured">
        <a class="dg-shot" href="thin-air.html">
          <img src="img/cards/thin-air.jpg?v=2" width="1280" height="714" alt="THIN AIR — a climber looks up at the Brinehorn at sunrise">
          <span class="dg-badge gold">★ FLAGSHIP #1 · NEW · 3D MOUNTAINEERING · ROPE TEAM</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">FLAGSHIP CLIMB · The Brinehorn, 8,540 m · 5 Sections &amp; 4 High Camps · AI Rope-Mates · Oxygen &amp; Hallucinations</div>
          <h3>THIN AIR</h3>
          <p>Our new flagship: rope up with your AI teammates and climb the Brinehorn from Base Camp to the summit. Kick-step up icy couloirs, balance on ladders over crevasses, clip into fixed ropes and brace in time when someone slips — or the whole team slides. The higher you go, the thinner the air: your oxygen gauge starts to lie and you see things nobody else can. Ping it to ask the team… if they say "there's nothing there", don't step on that ladder.</p>
          <div class="dg-actions">
            <a class="btn big" href="thin-air.html">🏔️ Start the Climb</a>
          </div>
        </div>
      </article>

      <article class="dg-game featured">
        <a class="dg-shot" href="dilly-exchange/index.html">
          <img src="img/cards/dilly-exchange.jpg" width="1280" height="714" alt="Dilly Exchange live stock market, DillyCast prediction arena, and DX-TV press conferences">
          <span class="dg-badge gold">★ FLAGSHIP #2 · STOCK MARKET · DILLYCAST · DILLY CLOUD</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">FLAGSHIP STOCK MARKET · #1 Dilly AI ($DLAI) · #2 Dilly Gaming ($DLYG) · #3 Dilly Deli ($DELI) · DillyCast</div>
          <h3>DILLY EXCHANGE (DX)</h3>
          <p>Our flagship real-time stock exchange &amp; prediction market on Dilly Cloud. Trade live 1Hz candlestick charts, Level-2 order books, and 5× leveraged shorts on the world's top corporations—led by #1 Dilly AI, #2 Dilly Gaming, and #3 Dilly Deli. Watch chaotic DX-TV Fake Press Conferences shock the tape, bet DillyCast YES/NO contracts, buy into live Empire Tycoon IPOs, and sync your portfolio across mobile &amp; desktop with Dilly ID.</p>
          <div class="dg-actions">
            <a class="btn big" href="dilly-exchange/index.html">📈 Launch Stock Market</a>
            <a class="btn ghost small" href="empire-tycoon/index.html">🏛️ Open Empire Tycoon</a>
          </div>
        </div>
      </article>

      <article class="dg-game featured">
        <a class="dg-shot" href="dilly-gone-mad.html#play">
          <img src="img/cards/dilly-gone-mad.jpg" width="1280" height="714" alt="Dilly Gone Mad flagship 3D open-world action across Los Pepinos and Tomato Island">
          <span class="dg-badge gold">★ FLAGSHIP #3 · 3D OPEN-WORLD ACTION · STORY + MULTIPLAYER</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">FLAGSHIP 3D OPEN WORLD · Los Pepinos &amp; Tomato Island · Jets, Carrier, War Train &amp; Online MP</div>
          <h3>DILLY GONE MAD</h3>
          <p>Our flagship cinematic 3D open-world sandbox across sunset-lit Los Pepinos and fortified Tomato Island. Steal supercars, launch F-14s &amp; F-22s off the aircraft carrier, commandeer the armored war train and stealth submarine, survive the Tomato Island nuclear story campaign, and play live with friends on Dilly Cloud.</p>
          <div class="dg-actions">
            <a class="btn big" href="dilly-gone-mad.html#play">▶ Play Dilly Gone Mad</a>
            <a class="btn ghost small" href="dilly-gone-mad.html#trailer">🎬 Watch Trailer</a>
          </div>
        </div>
      </article>
    </div>
  </section>

  <section id="dg-catalog" class="dg-section">
    <div class="dg-sec-head">
      <div>
        <p class="dg-kicker">STUDIO CATALOG</p>
        <h2>More Dilly Gaming Worlds</h2>
      </div>
      <a class="btn small ghost" href="#/games">View Full Arcade →</a>
    </div>

    <div class="dg-grid">
      <article class="dg-game">
        <a class="dg-shot" href="saltbound/">
          <img src="img/cards/saltbound.jpg?v=2" width="1280" height="720" loading="lazy" alt="Saltbound’s red-sailed ship approaching the palms of Gull Cay at sunset">
          <span class="dg-badge">NEW · 3D PIRATE ADVENTURE</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">Single player · 4 islands · Treasure hunt</div>
          <h3>SALTBOUND — THE HOLLOW CROWN</h3>
          <p>Captain the Red Finch through the Cinder Keys. Ring the spirit bell to drive off ghost ships, then head ashore to find the three seals that unlock the crown vault.</p>
          <div class="dg-actions">
            <a class="btn" href="saltbound/">Play Saltbound →</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="missing-floppa.html">
          <img src="img/cards/missing-floppa.jpg" width="1280" height="714" loading="lazy" alt="The Case of the Missing Floppa noir point-and-click detective adventure featuring Big Floppa, John Pork, Bingus and Tim Cheese">
          <span class="dg-badge">NEW · POINT-AND-CLICK MYSTERY · 6 CHAPTERS</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">Illustrated Noir Scenes · 20 Puzzles · Evidence Board · John Pork's Phone · 3 Endings</div>
          <h3>THE CASE OF THE MISSING FLOPPA</h3>
          <p>“Find Floppa. Trust nobody.” A LucasArts-style detective adventure: search Floppa's apartment, interrogate Bingus, crack Tim Cheese's lab, connect red-string clues on your Evidence Board, and descend into the Floppa Underground to uncover The Great Floppenning.</p>
          <div class="dg-actions">
            <a class="btn" href="missing-floppa.html">🐈 Open the Case</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="john-pork.html">
          <img src="img/cards/john-pork.jpg" width="1280" height="714" loading="lazy" alt="The Hunt for John Pork 3D open-world detective adventure across Porksville featuring John Pork, Tim Cheese, and The Flopper">
          <span class="dg-badge">NEW · 3D OPEN-WORLD MYSTERY · 15 MISSIONS</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">Porksville Open World · Interactive Smartphone · Tim Cheese &amp; The Flopper · 5 Vehicles · 3 Endings</div>
          <h3>THE HUNT FOR JOHN PORK</h3>
          <p>“He called. You declined. Now he’s missing.” Explore Porksville, Tim Cheese’s Hideout, the Free John Pork Protest Zone &amp; The Pork Underground. Drive the Ham-Borghini and Floppermobile, toss live Floppers, decode secret transmissions, and unravel a 15-mission internet conspiracy.</p>
          <div class="dg-actions">
            <a class="btn" href="john-pork.html">🐷 Start the Hunt</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="dilly-motorsport.html">
          <img src="img/cards/dilly-motorsport.jpg" width="1280" height="714" loading="lazy" alt="Dilly Motorsport Formula Brine open-wheel and Pickle Cup V8 stock car 3D racing sim">
          <span class="dg-badge">NEW · 3D RACING SIM · F1 &amp; STOCK</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">Formula Brine Open-Wheel · Pickle Cup V8 Stock Series · 4 Circuits · Pit Stops &amp; Drafting</div>
          <h3>DILLY MOTORSPORT</h3>
          <p>Wheel-to-wheel 3D motorsport sim featuring high-downforce Formula Brine open-wheelers and 30-car Pickle Cup V8 stock packs. Race Dill Valley GP, Harbor Lights at night, Brinewater Superspeedway's 30° banking, and the Gherkin Bowl bullring with slipstream drafting, live pit strategy, cockpit view, and telemetry HUD.</p>
          <div class="dg-actions">
            <a class="btn" href="dilly-motorsport.html">🏎️ Race Now</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="empire-tycoon/index.html">
          <img src="img/cards/empire-tycoon.jpg" width="1280" height="714" loading="lazy" alt="Empire Tycoon 3D idle business simulator">
          <span class="dg-badge">3D IDLE BUSINESS SIM · DILLY CLOUD</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">3D Evolving City · Online Multiplayer · Dilly Exchange IPOs · Multi-Device Sync</div>
          <h3>EMPIRE TYCOON</h3>
          <p>Start with $10 and a Lemonade Stand. Scale 27 businesses with arbitrary-precision finance, watch a 3D metropolis rise across 8 districts, gild franchises ×7.77 in the Empire Points Vault, auto-IPO live onto Dilly Exchange, and seamlessly continue your empire across mobile &amp; desktop on Dilly Cloud.</p>
          <div class="dg-actions">
            <a class="btn" href="empire-tycoon/index.html">▶ Play Now</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="rome-royale/index.html">
          <img src="img/cards/rome-royale.jpg" width="1280" height="714" loading="lazy" alt="Imperium Royale Roman Clash card arena game">
          <span class="dg-badge">CLASH OF ROME · ONLINE PvP</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">16 Illustrated Roman Face Cards · Single-Player AI &amp; Live 1v1 Multiplayer</div>
          <h3>IMPERIUM ROYALE</h3>
          <p>Build your 8-card Roman battle deck with Julius Caesar, War Elephants, Equites Chariots, Aquila Eagles, and Greek Fire. Fight across the twin Tiber River bridges against tactical Roman Legates solo or duel live players on Dilly Cloud.</p>
          <div class="dg-actions">
            <a class="btn" href="rome-royale/index.html">▶ Play Now</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="dilly-strike/index.html">
          <img src="img/cards/dilly-strike.jpg" width="1280" height="714" loading="lazy" alt="Dilly Strike 3D tactical FPS">
          <span class="dg-badge">3D TACTICAL FPS</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">CS:GO + Valorant Style · Live Online Multiplayer</div>
          <h3>DILLY STRIKE</h3>
          <p>Competitive 3D tactical shooter on Dustline Citadel. Buy Vandals, Phantoms &amp; scoped Operators, deploy Flashbangs, Smokes &amp; Dashes, and battle Tactical Bots or live players on Dilly Cloud.</p>
          <div class="dg-actions">
            <a class="btn" href="dilly-strike/index.html">▶ Play Now</a>
            <a class="btn ghost small" href="dilly-strike/index.html#trailer">🎬 Trailer</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="dillyverse/index.html">
          <img src="img/cards/dillyverse.jpg" width="1280" height="714" loading="lazy" alt="DillyVerse 3D voxel sandbox survival world">
          <span class="dg-badge">3D SANDBOX</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">Voxel Survival · Creative · Online Multiplayer</div>
          <h3>DILLYVERSE</h3>
          <p>Build. Explore. Survive. Infinite chunk-based 3D worlds with 5 biomes, 3D caves, ores, 3×3 crafting, furnaces, creatures, persistent worlds, and live multiplayer powered by Dilly Cloud.</p>
          <div class="dg-actions">
            <a class="btn" href="dillyverse/index.html">▶ Play Now</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="dilly-fortress/index.html">
          <img src="img/cards/dilly-fortress.jpg" width="1280" height="714" loading="lazy" alt="Dilly Fortress tactical tower defense">
          <span class="dg-badge">TOWER DEFENSE</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">Tactical Strategy · 3 Maps · Boss Waves</div>
          <h3>Dilly Fortress</h3>
          <p>Command 6 upgradeable turrets including Tesla Arcs, Railguns, and the Dilly Brine Cannon. Call in Airstrikes, Freeze Novas, and Overdrive against 20 waves + Endless Mode.</p>
          <div class="dg-actions">
            <a class="btn" href="dilly-fortress/index.html">▶ Play Now</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="dilly-nite.html">
          <img src="img/dilly-nite.png" width="1280" height="720" loading="lazy" alt="Dilly Nite build-and-fight battle royale">
          <span class="dg-badge">BUILD &amp; FIGHT</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">3D Battle Royale · Build &amp; Fight · 50 Players</div>
          <h3>Dilly Nite</h3>
          <p>Jump from the Brine Blimp, glide onto the island, harvest wood, brick and metal, and build forts mid-fight. Crack Golden Jars, outrun the Brine Storm and be the Last Dill Standing.</p>
          <div class="dg-actions">
            <a class="btn" href="dilly-nite.html">▶ Play Now</a>
            <a class="btn ghost small" href="dilly-nite-trailer.html">🎬 Trailer</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="last-zone.html">
          <img src="img/cards/last-zone.jpg" width="1280" height="714" loading="lazy" alt="DILLION: LAST ZONE Battle Royale">
          <span class="dg-badge">3D BATTLE ROYALE</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">3D Battle Royale · Solo &amp; Trios Squads</div>
          <h3>Dillion: Last Zone</h3>
          <p>Drop over Zone Nine off Los Pepinos with 12 weapons, drivable vehicles, Buy Stations, Contracts, UAVs, Precision Airstrikes, and The Pit 1v1 second-chance arena.</p>
          <div class="dg-actions">
            <a class="btn" href="last-zone.html">▶ Play Now</a>
            <a class="btn ghost small" href="last-zone-preview.html">Showcase</a>
          </div>
        </div>
      </article>

      <article class="dg-game">
        <a class="dg-shot" href="dilly-goes-wild.html#play">
          <img src="img/cards/dilly-goes-wild.jpg" width="1280" height="714" loading="lazy" alt="Dilly Goes Wild top-down neon city action">
          <span class="dg-badge">ARCADE CLASSIC</span>
        </a>
        <div class="dg-body">
          <div class="dg-meta">Top-Down Action · Neon City Chaos</div>
          <h3>Dilly Goes Wild</h3>
          <p>Tear through a rain-soaked city after dark, snag fast rides, rack up cash combos, and outmaneuver the police in pure arcade style.</p>
          <div class="dg-actions">
            <a class="btn" href="dilly-goes-wild.html#play">▶ Play Now</a>
            <a class="btn ghost small" href="dilly-goes-wild.html#trailer">Trailer</a>
          </div>
        </div>
      </article>
    </div>
  </section>

  <section class="dg-arcade-strip">
    <div>
      <p class="dg-kicker">MINI-GAMES &amp; DAILY CHALLENGES</p>
      <h3>Quick-Play Arcade</h3>
      <p class="dg-sub">Jump into Daily Trivia, Mini Crossword, Orbit Scramble, Rover Rescue, Memory Match, and Rocket Relay.</p>
    </div>
    <div class="dg-actions">
      <a class="btn" href="#/games">🕹 Open Arcade</a>
      <a class="btn ghost" href="#/dive">🎯 Daily Challenge</a>
    </div>
  </section>

  <footer class="dg-footer">
    <img src="img/dilly-gaming-logo.png" alt="Dilly Gaming">
    <div>
      <strong>DILLY GAMING</strong>
      <p>Independent Browser Game Studio · Built for Instant Play.</p>
    </div>
  </footer>`;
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
const H = { app, esc, store, toast, onLeave, pixel, setDepth, today, dayNo, fx };
Object.entries(window.GAME_VIEWS || {}).forEach(([k, f]) => { views[k] = a => f(H, a); });

/* ---------- chrome ---------- */
const drawer = $("#drawer"), scrim = $("#scrim");
function openMenu() { drawer.classList.add("open"); scrim.classList.add("show"); $("#menuBtn").setAttribute("aria-expanded", "true"); drawer.setAttribute("aria-hidden", "false"); }
function closeMenu() { drawer.classList.remove("open"); scrim.classList.remove("show"); $("#menuBtn").setAttribute("aria-expanded", "false"); drawer.setAttribute("aria-hidden", "true"); }
$("#menuBtn").onclick = openMenu; $("#closeBtn").onclick = closeMenu; scrim.onclick = closeMenu;
addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });
const peek = $("#peek"); if (peek) { $("#peekSvg").innerHTML = pixel(window.ELON, 6); const say = $("#peekSay");
  peek.onclick = () => { say.textContent = QUIPS[Math.floor(Math.random() * QUIPS.length)]; peek.classList.add("talk"); setTimeout(() => peek.classList.remove("talk"), 2200); }; }
addEventListener("hashchange", route); dust(); route();
})();
