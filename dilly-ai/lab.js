"use strict";
(() => {
  const panel = $("#panel");
  const films = [
    [
      "trailer",
      "Dilly: The AI Master",
      "1:11",
      "assets/still.webp",
      "assets/trailer.mp4",
    ],
    [
      "winter",
      "The Brothers · Winter 46ers",
      "0:44",
      "../films/winter-46ers-thumb.jpg",
      "../films/winter-46ers.mp4",
    ],
    [
      "summit",
      "Summit Fever",
      "0:28",
      "../media/summit-fever-thumb.jpg",
      "../media/summit-fever.mp4",
    ],
    [
      "basket",
      "Dilly Mystery Basket Champion",
      "0:32",
      "../media/mystery-basket-thumb.jpg",
      "../dilly-mystery-basket-champion%202.mp4",
    ],
    [
      "lodge",
      "The Brothers and the Haunted Lodge",
      "0:34",
      "../media/lodge-thumb.jpg",
      "../media/the-brothers-and-the-haunted-lodge.mp4",
    ],
    [
      "bigfoot",
      "The Brothers Hunt for Bigfoot",
      "0:40",
      "../media/bigfoot-thumb.jpg",
      "../media/the-brothers-hunt-for-bigfoot.mp4",
    ],
    [
      "stratos-demo",
      "Dilly AI 2.0 — STRATOS · Windows 11 Demo",
      "0:44",
      "stratos/stratos-poster.webp?v=3",
      "stratos/stratos-demo.mp4?v=3",
      "New",
    ],
    [
      "spend-plan-demo",
      "Dilly AI 2.0 — Spend Plan · Windows 11 Demo",
      "0:44",
      "spend-plan/spend-plan-poster.webp",
      "spend-plan/spend-plan-demo.mp4?v=1",
      "New",
    ],
    [
      "reacts",
      "Super Dilly Intelligence · The World Reacts",
      "1:09",
      "assets/reacts.webp",
      "assets/reacts.mp4",
      "Parody",
    ],
    [
      "frontier",
      "Dilly AI · The Next Frontier (Draft)",
      "0:48",
      "assets/frontier.webp",
      "assets/frontier.mp4",
      "Draft",
    ],
  ].map(([key, title, time, image, src, badge]) => ({
    key,
    title,
    time,
    image,
    src,
    badge,
  }));
  const clips = films.filter(
    (f) => f.key !== "trailer" && !f.key.endsWith("-demo"),
  );
  const getFilm = (key) => films.find((f) => f.key === key);
  const play = (f) =>
    playFilm(f.title, f.src, f.image, f.key === "stratos-demo" ? "stratos/stratos-en.vtt" : undefined);
  const demos = [
    [
      "command",
      "Dilly Command Line",
      "Ask Dilly a question or try a slash command.",
      "assets/gate.webp",
    ],
    [
      "movies",
      "Dilly Movies",
      "Watch the new Dilly AI films, shorts and trailer.",
      getFilm("frontier").image,
    ],
    ["forge", "Dilly Game Forge", "Build a hover race from a phrase.", "assets/forge.webp"],
    ["compose", "Dilly Composer", "Mix and download your race soundtrack.", "assets/compose.webp"],
    ["replay", "Dilly Replay", "Replay a run or share a ghost challenge.", "assets/replay.webp"],
    [
      "director",
      "Director mode",
      "Cut three scenes into a 15-second trailer.",
      getFilm("lodge").image,
    ],
    [
      "worlds",
      "World builder",
      "Turn a name into a downloadable world.",
      "assets/eclipse.webp",
    ],
    [
      "beats",
      "Sound lab",
      "Sequence a synth beat from scratch.",
      "assets/singularity.webp",
    ],
    [
      "arcade",
      "Orbit run",
      "Pilot a ship through the storm.",
      "assets/gate.webp",
    ],
    [
      "poster",
      "Poster studio",
      "Design your own movie artwork.",
      getFilm("winter").image,
    ],
    [
      "light",
      "Light painter",
      "Draw with a rotating field of neon light.",
      "assets/singularity.webp",
    ],
  ];
  const concepts = [
    [
      "Dilly Code",
      "Turn a spoken idea into a working app, with tests and a preview you can edit.",
    ],
    [
      "Dilly Actors",
      "Direct a cast of original digital characters who remember their roles across scenes.",
    ],
    [
      "Dilly Live Dub",
      "Translate a film into multiple languages while keeping the timing of every scene.",
    ],
    [
      "Dilly Vision",
      "Point your camera at a project and get step-by-step guidance drawn over the parts.",
    ],
    [
      "Dilly Twin",
      "Rehearse a presentation with a virtual audience that asks follow-up questions.",
    ],
    [
      "Dilly Navigator",
      "Plan a road trip around weather, hidden trails and the light you want for filming.",
    ],
    [
      "Dilly Archive",
      "Search your own videos by what happened in a scene, even if nobody said a word.",
    ],
    [
      "Dilly Multiverse",
      "Carry a custom character, gear and story choices between Dilly games.",
    ],
    [
      "Dilly 3D",
      "Sketch a vehicle and turn it into a rigged, playable 3D model.",
    ],
    [
      "Dilly Coach",
      "Get a personalized training level built from the part of a game you keep losing.",
    ],
    [
      "Dilly Blueprint",
      "Walk through a room design at full scale before moving a single piece of furniture.",
    ],
    [
      "Dilly Classroom",
      "Step inside a lesson and watch a volcano form or pilot a probe to another planet.",
    ],
  ];
  const renderers = {
    lab: () => gallery(false),
    concepts: () => gallery(true),
    command: terminal,
    forge: (code,name) => DillyForge.open("forge",panel,title,code,name),
    compose: (code,name) => DillyForge.open("compose",panel,title,code,name),
    replay: (code,name) => DillyForge.open("replay",panel,title,code,name),
    movies: cinema,
    director,
    worlds: landscape,
    beats: sequencer,
    arcade,
    poster,
    light: paint,
  };
  let dispose = () => {};
  let showCommands = false;
  // Pass user artwork titles in memory without putting private prompts in the URL.
  let artworkName;
  const openRoute = (route, name) => {
    artworkName = name;
    location.hash = route;
  };
  function exit() {
    if (location.hash)
      history.replaceState(null, "", location.pathname + location.search);

    dispose();
    dispose = () => {};
    lab.close();
    panel.replaceChildren();
    syncAudio();
  }
  $("#exit").onclick = exit;
  lab.oncancel = (e) => {
    e.preventDefault();
    exit();
  };
  lab.onclick = (e) => {
    if (e.target === lab) exit();
  };
  function route() {
    if (trailer.open) trailer.close();
    const [page, param] = location.hash.slice(1).split("=");
    if (!Object.hasOwn(renderers, page)) {
      if (lab.open) exit();
      return;
    }
    if (playing) finish();
    dispose();
    panel.replaceChildren();
    if (!lab.open) lab.showModal();
    syncAudio();

    lab
      .querySelectorAll("a")
      .forEach((a) => a.classList.toggle("active", a.hash === "#" + page));
    dispose = renderers[page](param, artworkName) || (() => {});
    artworkName = undefined;
    panel.scrollTop = 0;
    if (page !== "command") $("#demo-heading").focus({ preventScroll: true });
    if (page === "movies" && getFilm(param)) {
      const selected = getFilm(param);
      panel
        .querySelector('[data-film="' + selected.key + '"]')
        .focus({ preventScroll: true });
      play(selected);
    }
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("keydown", (e) => {
    if (
      e.key === "/" &&
      !playing &&
      !trailer.open &&
      !lab.open &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      showCommands = true;
      e.preventDefault();
      openRoute("command");
    }
  });
  function title(label, name, caption = "") {
    return `<div class="overline">${label}</div><h2 id="demo-heading" tabindex="-1">${name}</h2>${caption ? `<p class="caption">${caption}</p>` : ""}`;
  }
  function gallery(future) {
    panel.innerHTML =
      `<div class="lab-intro">${title("Dilly AI 2.0", "AI Lab")}
  <div class="tabs"><a href="#lab" class="${!future ? "chosen" : ""}">Try now</a><a class="${future ? "chosen" : ""}" href="#concepts">2027 concepts</a></div></div>` +
      (future
        ? `<p class="caption">Ideas for the next generation of Dilly AI. These concepts are still on the drawing board.</p><div class="ideas">${concepts.map(([name, text], i) => `<article><span>${String(i + 1).padStart(2, "0")}</span><h3>${name}</h3><p>${text}</p></article>`).join("")}</div>`
        : `<section class="enterprise-feature" style="border-color:rgba(56,189,248,.48);background:linear-gradient(135deg,rgba(56,189,248,.14),rgba(11,17,32,.85))"><small style="color:#7dd3fc">Desktop Agent · Free Download v0.2.0</small>
        <h3>Dilly AI 2.0 — STRATOS</h3><p>Real-time desktop computer-use &amp; teaching overlay powered by Ollama, OpenAI Codex, Devin, Gemini, or Anthropic Claude Code CLI.</p>
        <div><a href="stratos/#video-demo">Watch Windows 11 Demo (0:44) <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M3 1v14l12-7z"/></svg></a><a href="stratos/#demo">Try Interactive Sandbox <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M5 19 19 5M6 5h13v13"/></svg></a><a href="downloads/dilly-ai-2.0-stratos-v0.2.0.zip" download>Download v0.2.0 (.zip) <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M12 4v12m0 0-4-4m4 4 4-4M4 19h16"/></svg></a></div></section>
        <section class="enterprise-feature" style="border-color:rgba(245,158,11,.5);background:linear-gradient(135deg,rgba(245,158,11,.15),rgba(20,16,9,.88))"><small style="color:#fcd34d">Local Spending Intelligence · Dillarium v0.1.0</small>
        <h3>Dilly AI 2.0 — Spend Plan</h3><p>100% local Rust spending dashboard for Amex, Chase &amp; Excel statements with duplicate guard, editable regex rules, and aggregates-only AI dashboard builder.</p>
        <div><a href="spend-plan/#video-demo" style="background:#fbbf24;color:#160d02">Watch Windows 11 Demo (0:44) <svg aria-hidden="true" width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M3 1v14l12-7z"/></svg></a><a href="spend-plan/#demo">Try Live Dashboard <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M5 19 19 5M6 5h13v13"/></svg></a><a href="downloads/dilly-ai-2.0-spend-plan-v0.1.0.zip" download>Download v0.1.0 (.zip) <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M12 4v12m0 0-4-4m4 4 4-4M4 19h16"/></svg></a></div></section>
        <div class="suite-pair">
        <section class="enterprise-feature suite-card" style="border-color:rgba(16,185,129,.48);background:linear-gradient(135deg,rgba(16,185,129,.14),rgba(7,15,18,.88))"><small style="color:#34d399">Local Semantic Memory · v0.1.0</small>
        <h3>Dilly AI 2.0 — VAULT</h3><p>100% on-device hybrid FTS5 + vector search over PDFs, codebases, screenshots, and ECHO transcripts with Privacy Shield.</p>
        <div><a href="vault/#demo" style="background:#34d399;color:#031a12">Try Live Vault <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M5 19 19 5M6 5h13v13"/></svg></a><a href="downloads/dilly-ai-2.0-vault-v0.1.0.zip" download>Download (.zip) <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M12 4v12m0 0-4-4m4 4 4-4M4 19h16"/></svg></a></div></section>
        <section class="enterprise-feature suite-card" style="border-color:rgba(168,85,247,.5);background:linear-gradient(135deg,rgba(168,85,247,.16),rgba(13,10,24,.88))"><small style="color:#d8b4fe">Offline Voice &amp; Meetings · v0.1.0</small>
        <h3>Dilly AI 2.0 — ECHO</h3><p>100% offline faster-whisper recorder turning calls &amp; voice memos into action items, decisions, and Obsidian Markdown.</p>
        <div><a href="echo/#demo" style="background:#c084fc;color:#140522">Try Live Studio <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M5 19 19 5M6 5h13v13"/></svg></a><a href="downloads/dilly-ai-2.0-echo-v0.1.0.zip" download>Download (.zip) <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M12 4v12m0 0-4-4m4 4 4-4M4 19h16"/></svg></a></div></section>
        </div>
        <section class="enterprise-feature"><small>Enterprise preview</small>
        <h3>Dilly Atlas</h3><p>Trace a service outage, test a recovery plan and brief the next shift.</p>
        <div><a href="enterprise/#atlas">Explore Atlas <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M5 19 19 5M6 5h13v13"/></svg></a><a href="enterprise/#handoff">Dilly Handoff <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2.5"><path d="M5 19 19 5M6 5h13v13"/></svg></a></div></section>
        <div class="labcards">${demos.map(([key, name, info, src]) => `<a href="#${key}" class="card card-${key}"><img src="${src}" alt=""><b>${name} <i><svg aria-hidden="true" class="arrow-up" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M5 19 19 5M6 5h13v13"/></svg></i></b><span>${info}</span></a>`).join("")}</div>`);
  }
  function terminal() {
    const browse = showCommands;
    showCommands = false;
    return commandLine({
      panel,
      films,
      clips,
      demos,
      concepts,
      validCut,
      exit,
      play,
      openRoute,
      browse,
    });
  }
  function filmCard(f) {
    return `<button class="film" data-film="${f.key}">
      <span class="cover">
        <img src="${f.image}" alt="">
        ${f.badge ? `<small>${f.badge}</small>` : ""}
        <time>${f.time}</time>
        <span><svg aria-hidden="true" viewBox="0 0 16 16"><path fill="white" stroke="none" d="M3 1v14l12-7z"/></svg></span>
      </span>
      <b>${f.title}</b>
    </button>`;
  }
  function cinema() {
    panel.innerHTML =
      title("The screening room", "Dilly Movies") +
      `<div class="films premieres" aria-label="New Dilly AI films">
        ${films
          .filter((f) => f.badge)
          .map(filmCard)
          .join("")}
      </div>
      <h3 class="library-heading">More from Dilly Studios</h3>
      <div class="films">${films
        .filter((f) => !f.badge)
        .map(filmCard)
        .join("")}</div>
   <div class="row"><a class="bright" href="#director">Create your own cut <svg aria-hidden="true" class="arrow-up" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M5 19 19 5M6 5h13v13"/></svg></a><a href="../dilly-studios.html">Visit Dilly Studios <svg aria-hidden="true" class="arrow-up" width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M5 19 19 5M6 5h13v13"/></svg></a></div>`;
    panel
      .querySelectorAll("[data-film]")
      .forEach((b) => (b.onclick = () => play(getFilm(b.dataset.film))));
  }
  function validCut(ids) {
    return (
      ids.length === 3 &&
      new Set(ids).size === 3 &&
      ids.every((id) => clips.some((f) => f.key === id))
    );
  }
  function director(param = "") {
    const ids = param.split(",");
    const queue = validCut(ids) ? ids : ["winter", "summit", "bigfoot"];
    panel.innerHTML =
      title(
        "Dilly Movies",
        "Director mode",
        "Pick a shot, then choose its replacement below. Three shots make one 15-second trailer.",
      ) +
      `
   <div class="timeline"></div><div class="sources">${clips.map((f) => `<button data-src="${f.key}" aria-label="Use ${f.title}"><img src="${f.image}" alt="">${f.key}</button>`).join("")}</div>
   <div class="row"><button id="screen-cut" class="bright">Play cut</button><button id="shuffle">Shuffle</button><button id="copy-link">Copy cut link</button></div>
   <div id="cut-link" role="status"></div>
   <dialog id="showcut" aria-label="Custom trailer"><div class="film-head"><strong>Director’s cut</strong><button aria-label="Close trailer" id="stop-cut">×</button></div><div class="reel"></div>
    <div class="row"><button id="cut-toggle">Pause</button><progress value="0" max="15"></progress><button id="music">Mute</button></div>
   </dialog>`;
    let selected = 0,
      runId = 0;
    const show = $("#showcut"),
      reel = $(".reel"),
      music = new Audio("assets/reveal.mp3"),
      toggle = $("#cut-toggle");
    let videos = [],
      at = 0,
      stopped = false;
    function draw() {
      $(".timeline").innerHTML = queue
        .map(
          (key, n) =>
            `<button aria-pressed="${n === selected}"><img src="${getFilm(key).image}" alt=""><span>0:${String(n * 5).padStart(2, "0")} · ${key}</span></button>`,
        )
        .join("");
      panel.querySelectorAll(".timeline button").forEach(
        (b, n) =>
          (b.onclick = () => {
            selected = n;
            draw();
          }),
      );
      $("#cut-link").replaceChildren();
    }
    draw();
    panel.querySelectorAll("[data-src]").forEach(
      (b) =>
        (b.onclick = () => {
          const i = queue.indexOf(b.dataset.src);
          if (i >= 0) queue[i] = queue[selected];
          queue[selected] = b.dataset.src;
          selected = (selected + 1) % 3;
          draw();
        }),
    );
    $("#shuffle").onclick = () => {
      const pool = clips.map((f) => f.key);
      for (let i = 0; i < 3; i++)
        queue[i] = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      selected = 0;
      draw();
    };
    $("#copy-link").onclick = async () => {
      const url = new URL(location.href);
      url.hash = "director=" + queue.join(",");
      const status = $("#cut-link");
      try {
        await navigator.clipboard.writeText(url.href);
        status.textContent = "Cut link copied.";
      } catch {
        status.textContent = url.href;
      }
    };
    function stop() {
      runId++;
      music.pause();
      videos.forEach((v) => {
        v.pause();
        v.removeAttribute("src");
        v.load();
      });
      videos = [];
      reel.replaceChildren();
    }
    function pauseReel() {
      stopped = true;
      videos[at]?.pause();
      music.pause();
      toggle.textContent = "Resume";
    }
    function screen() {
      const v = videos[at],
        id = runId;
      if (!v) return;
      stopped = false;
      toggle.textContent = "Pause";
      videos.forEach((video, i) => (video.hidden = at !== i));
      music.currentTime = at * 5 + v.currentTime;
      music.play().catch(() => {});
      v.play().catch(() => {
        if (id === runId && v === videos[at] && !stopped) pauseReel();
      });
    }
    function startReel() {
      stop();
      at = 0;
      if (!show.open) show.showModal();
      const id = runId;
      videos = queue.map((key, n) => {
        const v = document.createElement("video");
        v.muted = true;
        v.playsInline = true;
        v.hidden = n !== 0;
        v.preload = "auto";
        v.poster = getFilm(key).image;
        v.src = "assets/cut-" + key + ".mp4";
        v.onwaiting = () => {
          if (id === runId && at === n) music.pause();
        };
        v.onplaying = () => {
          if (id === runId && at === n && !stopped) {
            music.currentTime = n * 5 + v.currentTime;
            music.play().catch(() => {});
          }
        };
        v.ontimeupdate = () => {
          if (id === runId && at === n)
            $("#showcut progress").value = n * 5 + v.currentTime;
        };
        v.onended = () => {
          if (id !== runId) return;
          if (++at < 3) screen();
          else {
            music.pause();
            toggle.textContent = "Replay";
          }
        };
        v.onerror = () => {
          if (id === runId) {
            pauseReel();
            toggle.textContent = "Retry";
            at = 3;
          }
        };
        reel.append(v);
        return v;
      });
      screen();
    }
    $("#music").onclick = (e) => {
      music.muted = !music.muted;
      e.currentTarget.textContent = music.muted ? "Unmute" : "Mute";
    };
    toggle.onclick = () =>
      at === 3 ? startReel() : stopped ? screen() : pauseReel();
    $("#screen-cut").onclick = startReel;
    $("#stop-cut").onclick = () => show.close();
    show.onclose = stop;
    const hide = () => {
      if (document.hidden && show.open && at < 3) pauseReel();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      if (show.open) show.close();
      stop();
    };
  }

  function exportCanvas(c, name) {
    const a = document.createElement("a");
    a.download = name + ".png";
    a.href = c.toDataURL("image/png");
    a.click();
  }
  function drawing() {
    const c = $("#artboard");
    return [c, c.getContext("2d")];
  }
  function landscape(_, name) {
    panel.innerHTML =
      title(
        "Generative demo",
        "World builder",
        "Name a world. Each name seeds a different skyline, mountain range and star field.",
      ) +
      `
   <canvas id="artboard" width="1920" height="1080" aria-label="Planetary skyline"></canvas>
   <div class="row"><input id="world-name" value="New Rome" aria-label="World name" maxlength="50"><button id="random">New seed</button><button class="bright" id="save">Save wallpaper</button></div>`;
    const [c, g] = drawing(),
      input = $("#world-name");
    if (name) input.value = name.slice(0, input.maxLength);
    function generate() {
      let h = 709;
      for (const char of input.value)
        h = Math.imul(h ^ char.codePointAt(0), 16777619);
      function rand() {
        h = (Math.imul(h, 1664525) + 1013904223) | 0;
        return (h >>> 0) / 4294967296;
      }
      const hue = Math.floor(rand() * 360),
        sat = 78,
        sky = g.createLinearGradient(0, 0, 0, 760);
      function col(l, offset = 0) {
        return "hsl(" + (hue + offset) + " " + sat + "% " + l + "%)";
      }
      sky.addColorStop(0, col(4));
      sky.addColorStop(0.57, col(21, 26));
      sky.addColorStop(1, col(76, 65));
      g.fillStyle = sky;
      g.fillRect(0, 0, 1920, 1080);
      for (let i = 0; i < 1350; i++) {
        let size = rand() ** 5 * 2 + 0.7;
        g.fillStyle = "rgba(255,255,255," + rand() + ")";
        g.fillRect(rand() * 1920, rand() * 705, size, size);
      }
      const x = 390 + rand() * 1150,
        y = 320 + rand() * 245,
        r = 140 + rand() * 175;
      g.save();
      g.translate(x, y);
      g.rotate(-0.2 - rand() * 0.4);
      const planet = g.createLinearGradient(0, -r, 0, r);
      planet.addColorStop(0, "#fff");
      planet.addColorStop(0.25, col(73, 68));
      planet.addColorStop(1, col(31, -30));
      g.shadowColor = col(60, 30);
      g.shadowBlur = 110;
      g.fillStyle = planet;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
      g.shadowBlur = 0;
      for (let k = 1; k < 28; k++) {
        g.beginPath();
        g.ellipse(
          0,
          0,
          r * 1.76 + k * 3,
          r * 0.19 + k,
          0,
          Math.PI * 0.83,
          Math.PI * 2.17,
        );
        g.strokeStyle = "rgba(255,255,255," + rand() * 0.6 + ")";
        g.stroke();
      }
      g.restore();
      for (let j = 0; j < 5; j++) {
        const a = rand() * 6,
          b = rand() * 6;
        g.beginPath();
        g.moveTo(0, 1080);
        for (let i = 0; i <= 1922; i += 2)
          g.lineTo(
            i,
            560 +
              j * 75 +
              sin(i * 0.008 + a) * 50 +
              cos(i * 0.016 + b) * 30 +
              rand() * 22 -
              (120 * Math.abs(i - 960)) / 960,
          );
        g.lineTo(1922, 1080);
        g.fillStyle = col(33 - j * 6, 15);
        g.fill();
      }
      const base = 913;
      for (let i = 0; i < 130; i++) {
        const left = rand() * 1920,
          w = rand() * 35 + 12,
          high = rand() ** 3 * 330 + 80;
        g.fillStyle = col(3);
        g.fillRect(left, base - high, w, high + 5);
        g.fillRect(left + w * 0.5, base - high - 38, 2, 42);
        g.fillStyle = col(86, 50);
        g.fillRect(left + w * 0.5, base - high - 39, 3, 3);
        for (let xx = 5; xx < w - 2; xx += 7)
          for (let yy = 12; yy < high; yy += 10)
            if (rand() > 0.72) g.fillRect(left + xx, base - high + yy, 2, 4);
      }
      for (let i = 0; i < 1080 - base; i++)
        g.drawImage(
          c,
          0,
          base - i - 1,
          1920,
          1,
          Math.round((rand() - 0.5) * i * 0.22),
          i + base,
          1920,
          1,
        );
      const sea = g.createLinearGradient(0, base, 0, 1080);
      sea.addColorStop(0, "#0a051835");
      sea.addColorStop(1, "#03030bee");
      g.fillStyle = sea;
      g.fillRect(0, base, 1920, 170);
    }
    input.oninput = generate;
    $("#random").onclick = () => {
      input.value = "Sector " + Math.ceil(Math.random() * 99999);
      generate();
    };
    $("#save").onclick = () => exportCanvas(c, "dilly-world");
    generate();
  }
  function poster(_, name) {
    panel.innerHTML =
      title(
        "Artwork demo",
        "Poster studio",
        "Pick a backdrop, then make its title yours.",
      ) +
      `
  <canvas id="artboard" width="1600" height="900" aria-label="Poster preview"></canvas>
  <div class="row"><input aria-label="Poster title" id="poster-title" value="Dilly AI 2.0" maxlength="38"><button id="swap">Next scene</button><button class="bright" id="save">Save poster</button></div>`;
    const [c, g] = drawing(),
      input = $("#poster-title");
    if (name) input.value = name.slice(0, input.maxLength);
    let n = scene;
    async function draw() {
      const img = worlds[n].querySelector("img");
      await img.decode();
      g.drawImage(img, 0, 0, c.width, c.height);
      const shade = g.createLinearGradient(0, 240, 0, 610);
      shade.addColorStop(0, "transparent");
      shade.addColorStop(0.58, "#0009");
      shade.addColorStop(1, "transparent");
      g.fillStyle = shade;
      g.fillRect(0, 240, 1600, 370);
      g.textAlign = "center";
      g.font = "700 156px Space, sans-serif";
      g.fillStyle = "white";
      g.fillText(input.value.toUpperCase(), 800, 485, 1400);
      g.font = "600 27px Space, sans-serif";
      g.fillText("D I L L Y    S T U D I O S     /     2 0 2 7", 800, 557);
    }
    $("#swap").onclick = () => {
      n = (n + 1) % 3;
      draw();
    };
    input.oninput = draw;
    $("#save").onclick = () => exportCanvas(c, "dilly-poster");
    draw();
  }
  function paint() {
    panel.innerHTML =
      title(
        "Generative demo",
        "Light painter",
        "Drag across the canvas to draw eight mirrored trails.",
      ) +
      `
   <canvas id="artboard" width="1500" height="840" aria-label="Symmetrical neon drawing surface"></canvas>
   <div class="row"><button id="reset">Clear</button><button id="bloom">Bloom</button><button class="bright" id="save">Save artwork</button></div>`;
    const [c, g] = drawing();
    function clear() {
      g.fillStyle = "#040512";
      g.fillRect(0, 0, c.width, c.height);
    }
    function stroke(a, b, h) {
      g.save();
      g.translate(750, 420);
      g.globalCompositeOperation = "lighter";
      g.strokeStyle = "hsl(" + h + " 85% 55%)";
      g.lineWidth = 2;
      g.shadowBlur = 12;
      g.shadowColor = g.strokeStyle;
      for (let i = 0; i < 8; i++) {
        const m = i % 2 ? -1 : 1;
        g.beginPath();
        g.moveTo(a.x, a.y * m);
        g.lineTo(b.x, b.y * m);
        g.stroke();
        g.rotate(TAU / 8);
      }
      g.restore();
    }
    function bloom() {
      clear();
      const loops = Math.floor(3 + Math.random() * 6);
      let a = { x: 0, y: 0 };
      for (let i = 0; i < 215; i++) {
        const t = i * 0.022,
          r = 130 + sin(t * loops) * 80 + i * 0.65;
        const b = { x: cos(t) * r, y: sin(t) * r };
        stroke(a, b, 184 + i * 0.65);
        a = b;
      }
    }
    let prev;
    c.style.touchAction = "none";
    function point(e) {
      const box = c.getBoundingClientRect();
      return {
        x: ((e.clientX - box.left) * 1500) / box.width - 750,
        y: ((e.clientY - box.top) * 840) / box.height - 420,
      };
    }
    c.onpointerdown = (e) => {
      c.setPointerCapture(e.pointerId);
      prev = point(e);
    };
    c.onpointermove = (e) => {
      if (c.hasPointerCapture(e.pointerId) && prev) {
        const b = point(e);
        stroke(prev, b, (performance.now() / 12) % 360);
        prev = b;
      }
    };
    $("#reset").onclick = clear;
    $("#bloom").onclick = bloom;
    $("#save").onclick = () => exportCanvas(c, "light");
    bloom();
  }
  function sequencer() {
    const notes = [
      ["E5", 659],
      ["B4", 494],
      ["A4", 440],
      ["G4", 392],
      ["E4", 330],
      ["Bass", 82],
      ["Kick", 55],
    ];
    panel.innerHTML =
      title(
        "Music demo",
        "Sound lab",
        "Tap the pads to program your loop. Start playback to hear the changes.",
      ) +
      `
   <div class="pads">${notes.map(([name], r) => `<div><span>${name}</span>${Array.from({ length: 8 }, (_, i) => `<button aria-label="${name} step ${i + 1}" aria-pressed="false" data-pad="${r}-${i}"></button>`).join("")}</div>`).join("")}</div>
   <div class="row"><button class="bright" id="loop">Play beat</button><button id="mix">Remix</button><button id="clear">Clear</button>
   <label>Tempo <input type="range" id="tempo" min="65" max="165" value="110"><output>110 BPM</output></label></div>`;
    const pads = [...panel.querySelectorAll("[data-pad]")];
    const preset = [
      "3-0",
      "2-1",
      "4-2",
      "1-4",
      "0-6",
      "5-0",
      "5-3",
      "5-4",
      "5-6",
      "6-0",
      "6-4",
    ];
    let audio,
      timer,
      step = 0;
    const setPad = (pad, v) => pad.setAttribute("aria-pressed", v);
    pads.forEach((p) => {
      setPad(p, preset.includes(p.dataset.pad));
      p.onclick = () => setPad(p, p.getAttribute("aria-pressed") !== "true");
    });
    $("#clear").onclick = () => pads.forEach((p) => setPad(p, false));
    $("#mix").onclick = () =>
      pads.forEach((p) => setPad(p, Math.random() < 0.28));
    $("#tempo").oninput = (e) =>
      ($("output").textContent = e.target.value + " BPM");
    function beat() {
      const now = audio.currentTime;
      pads.forEach((p, i) => {
        const lit = i % 8 === step;
        p.classList.toggle("lit", lit);
        if (!lit || p.getAttribute("aria-pressed") !== "true") return;
        const osc = audio.createOscillator(),
          gain = audio.createGain(),
          r = Math.floor(i / 8);
        osc.type = r === 5 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(r === 6 ? 145 : notes[r][1], now);
        if (r === 6) osc.frequency.exponentialRampToValueAtTime(38, now + 0.12);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(r > 4 ? 0.18 : 0.075, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
        osc.connect(gain).connect(audio.destination);
        osc.start(now);
        osc.stop(now + 0.45);
      });
      step = (step + 1) % 8;
      timer = setTimeout(beat, 30000 / Number($("#tempo").value));
    }
    function stop() {
      clearTimeout(timer);
      timer = null;
      pads.forEach((p) => p.classList.remove("lit"));
      $("#loop").textContent = "Play beat";
    }
    $("#loop").onclick = () => {
      if (timer) {
        stop();
        return;
      }
      audio ??= new AudioContext();
      audio.resume();
      step = 0;
      beat();
      $("#loop").textContent = "Stop";
    };
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      audio?.close();
      document.removeEventListener("visibilitychange", hide);
    };
  }

  function arcade() {
    panel.innerHTML =
      title(
        "Arcade demo",
        "Orbit run",
        "Steer with your finger, mouse or arrow keys. Collect blue rings and dodge the red shards for 30 seconds.",
      ) +
      `
   <canvas id="artboard" width="900" height="450" aria-label="Orbit run. Use left and right to steer."></canvas>
   <div class="row"><button id="launch" class="bright">Start flight</button><strong id="result" aria-live="polite"></strong></div>`;
    const [c, g] = drawing(),
      launch = $("#launch");
    const keys = new Set(),
      bg = worlds[2].querySelector("img"),
      stars = Array.from({ length: 80 }, () => [
        Math.random() * 900,
        Math.random() * 450,
      ]);
    let x = 450,
      target = 450,
      objects = [],
      frameId,
      t = 0,
      count = 0,
      score = 0,
      health = 3,
      running = false,
      lastTime;
    c.style.touchAction = "none";
    c.onpointermove = c.onpointerdown = (e) => {
      const box = c.getBoundingClientRect();
      target = ((e.clientX - box.left) * 900) / box.width;
    };
    function key(e) {
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      if (e.type === "keyup") keys.delete(e.key);
      else keys.add(e.key);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("keyup", key);
    function frame(now) {
      const dt = Math.min(0.05, (now - lastTime) / 1000) || 0;
      lastTime = now;
      if (running) {
        t += dt;
        if (keys.has("ArrowLeft")) target -= dt * 640;
        if (keys.has("ArrowRight")) target += dt * 640;
        target = Math.max(20, Math.min(880, target));
        x += (target - x) * Math.min(1, dt * 19);
        if (count <= t) {
          objects.push({
            x: Math.random() * 812 + 44,
            y: -25,
            ring: Math.random() < 0.53,
          });
          count = t + 0.5 - 0.009 * t;
        }
      }
      g.fillStyle = "#070510";
      g.fillRect(0, 0, 900, 450);
      if (bg.naturalWidth) {
        g.globalAlpha = 0.45;
        g.drawImage(bg, 0, 0, 900, 450);
        g.globalAlpha = 1;
      }
      g.fillStyle = "white";
      for (const star of stars)
        g.fillRect(star[0], (star[1] + t * 130) % 450, 1.2, 5);
      for (const o of objects) {
        o.y += dt * (238 + t * 6);
        g.save();
        g.translate(o.x, o.y);
        g.rotate(t * 2);
        g.lineWidth = 5;
        g.shadowBlur = 14;
        g.shadowColor = g.strokeStyle = o.ring ? "#31faff" : "#ff3324";
        g.beginPath();
        if (o.ring) g.arc(0, 0, 17, 0, TAU);
        else {
          g.moveTo(0, -23);
          g.lineTo(-14, 12);
          g.lineTo(16, 16);
          g.closePath();
          g.fillStyle = "#a51a0a";
          g.fill();
        }
        g.stroke();
        g.restore();
        if (Math.hypot(o.x - x, o.y - 385) < 33) {
          o.y = 500;
          if (o.ring) score += 100;
          else health--;
        }
      }
      objects = objects.filter((o) => o.y < 480);
      g.save();
      g.translate(x, 385);
      g.shadowColor = "#12faff";
      g.shadowBlur = 19;
      g.beginPath();
      g.moveTo(0, -25);
      g.lineTo(21, 19);
      g.lineTo(0, 10);
      g.lineTo(-21, 19);
      g.closePath();
      g.fill();
      g.restore();
      g.fillStyle = "#0009";
      g.fillRect(0, 0, 900, 50);
      g.fillStyle = "white";
      g.font = "600 22px Space";
      g.fillText("SCORE  " + score, 18, 33);
      g.fillText(Math.ceil(30 - t) + " s", 420, 33);
      g.fillText("SHIELDS  " + health, 745, 33);
      if (t >= 30 || health <= 0) {
        running = false;
        launch.textContent = "Fly again";
        $("#result").textContent =
          (health > 0 ? "Flight complete" : "Flight ended") +
          " · " +
          score +
          " points";
      }
      if (running) frameId = requestAnimationFrame(frame);
    }
    launch.onclick = () => {
      if (running) {
        running = false;
        cancelAnimationFrame(frameId);
        launch.textContent = "Resume";
        return;
      }
      if (t >= 30 || health <= 0) {
        t = count = score = 0;
        health = 3;
        x = target = 450;
        objects = [];
      }
      running = true;
      lastTime = performance.now();
      launch.textContent = "Pause";
      $("#result").textContent = "";
      frame(lastTime);
    };
    frame(0);
    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener("keydown", key);
      document.removeEventListener("keyup", key);
    };
  }
  route();
})();
