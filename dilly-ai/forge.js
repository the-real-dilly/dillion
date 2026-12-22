"use strict";
const DillyForge = (() => {
  const track = DillyCircuit,
    audio = DillyScore;
  const pages = { forge: "Game Forge", compose: "Composer", replay: "Replay" };
  const seedFrom = (text) => {
    let seed = 2166136261;
    for (const ch of text.toLowerCase()) seed = Math.imul(seed ^ ch.codePointAt(0), 16777619);
    return seed >>> 0;
  };
  function build(text) {
    const seed = seedFrom(text);
    const theme = /ice|snow|arctic|frozen|polar|mountain|winter/i.test(text)
      ? 1
      : /sand|fire|desert|canyon|lava|sunset/i.test(text)
        ? 2
        : 0;
    const pace = Number(/fast|boost|hard|turbo|intense/i.test(text));
    return { seed, theme, pace, ...scoreSettings(text, pace) };
  }
  function scoreSettings(text, pace) {
    const style = /ambient|soft|calm|dream|chill/i.test(text)
      ? 1
      : /metal|heavy|industrial|aggressive/i.test(text)
        ? 2
        : 0;
    return {
      music: seedFrom(text),
      style,
      bpm: style === 1 ? 88 : pace || style === 2 ? 148 : 120,
      mask: 15,
    };
  }
  let raceName = "Neon city at midnight",
    scoreName = "Midnight drive";
  let settings = build(raceName),
    ghost = "",
    last = null;
  function link(run) {
    const { seed, theme, pace, music, style, bpm, mask } = run.settings;
    const code = [seed, theme, pace, music, style, bpm, mask, run.path].join(".");
    return location.href.split("#")[0] + "#forge=" + code;
  }
  function readLink(code) {
    if (
      code.length > 450 ||
      !/^\d{1,10}\.[012]\.[01]\.\d{1,10}\.[012]\.\d{2,3}\.\d{1,2}\.[a-zA-Z0-9_-]{401}$/.test(code)
    )
      return false;
    const fields = code.split(".");
    const [seed, theme, pace, music, style, bpm, mask] = fields.map(Number);
    if (seed > 4294967295 || music > 4294967295 || bpm < 80 || bpm > 165 || mask < 1 || mask > 15)
      return false;
    settings = { seed, theme, pace, music, style, bpm, mask };
    raceName = "";
    scoreName = "";
    ghost = fields[7];
    return true;
  }
  function open(page, panel, title, code, text) {
    const $ = (selector) => panel.querySelector(selector);
    panel.innerHTML = `<div class="lab-intro">${title("Dilly AI · Creative lab", "Dilly " + pages[page])}<div class="tabs tools-tabs">${Object.entries(
      pages,
    )
      .map(([key, name]) => `<a class="${key === page ? "chosen" : ""}" href="#${key}">${name}</a>`)
      .join("")}</div></div><div id="creative-tool"></div>`;
    const root = $("#creative-tool"),
      player = audio.player(),
      events = new AbortController();
    const listen = (el, key, fn) => el.addEventListener(key, fn, { signal: events.signal });
    let frame = 0;
    const form = (label, action) =>
      `<form class="row" id="generate"><input id="idea" maxlength="90" aria-label="${label}" placeholder="${label}" required><button type="submit">${action}</button></form>`;
    if (page === "compose") {
      if (text) {
        scoreName = text.slice(0, 90);
        Object.assign(settings, scoreSettings(scoreName, settings.pace));
      }
      root.innerHTML = `<div class="track-screen"><canvas width="960" height="244" aria-label="Waveform of the current mix"></canvas>
       <div class="hud"><b id="score-theme"></b><b>08 bars</b></div></div>
       <div class="row"><button class="bright" id="listen">Play mix</button><button id="wav">Save WAV</button>
       <select id="style" aria-label="Musical style">${audio.styles.map((name, i) => `<option value="${i}">${name}</option>`).join("")}</select>
       <label><input id="speed" type="range" min="80" max="165" value="${settings.bpm}"><span id="tempo-value"></span></label></div>
       <div class="row" id="stems">${audio.voices.map((name, i) => `<button data-part="${i}">${name}</button>`).join("")}</div>
       ${form("Describe a score", "Compose")}
       <p class="caption">Try ambient, industrial or synthwave. Words set the melody and mood locally. Your mix plays in the next race.</p>`;
      const canvas = $("canvas"),
        c = canvas.getContext("2d");
      $("#idea").value = scoreName;
      let started = 0,
        running = false;
      const backdrop = document.createElement("canvas");
      backdrop.width = 960;
      backdrop.height = 244;
      function animate() {
        c.drawImage(backdrop, 0, 0);
        if (!running) return;
        const x = ((((performance.now() - started) * settings.bpm) / 1920000) % 1) * 960;
        c.fillStyle = "#c8baff25";
        c.fillRect(0, 0, x, 244);
        c.fillStyle = "#fff";
        c.fillRect(x, 0, 2, 244);
        frame = requestAnimationFrame(animate);
      }
      function play(on) {
        cancelAnimationFrame(frame);
        running = on;
        if (on) player.start(settings);
        else player.stop();
        started = performance.now();
        $("#listen").textContent = on ? "Pause mix" : "Play mix";
        animate();
      }
      function render() {
        $("#style").value = settings.style;
        $("#speed").value = settings.bpm;
        $("#tempo-value").textContent = settings.bpm + " BPM";
        $("#score-theme").textContent = audio.styles[settings.style];
        root.querySelectorAll("[data-part]").forEach((el, i) => {
          const bit = 1 << i;
          el.setAttribute("aria-pressed", !!(settings.mask & bit));
          el.disabled = settings.mask === bit;
          el.onclick = () => {
            settings.mask ^= bit;
            render();
          };
        });
        const pcm = player.samples(settings);
        const b = backdrop.getContext("2d"),
          g = b.createLinearGradient(0, 0, 960, 0);
        g.addColorStop(0, "#5ce6ff");
        g.addColorStop(0.5, "#a283ff");
        g.addColorStop(1, "#ff6b8a");
        b.fillStyle = "#0d0c1d";
        b.fillRect(0, 0, 960, 244);
        for (let i = 0; i < 32; i++) {
          b.fillStyle = i % 4 ? "#ffffff0b" : "#ffffff26";
          b.fillRect(i * 30, 0, 1, 244);
        }
        b.fillStyle = g;
        b.shadowColor = "#835fff";
        b.shadowBlur = 8;
        for (let i = 0; i < 240; i++) {
          let peak = 0;
          for (let j = Math.floor((i * pcm.length) / 240); j < ((i + 1) * pcm.length) / 240; j += 4)
            peak = Math.max(peak, Math.abs(pcm[j]));
          const h = Math.max(2, peak * 101);
          b.fillRect(i * 4, 136 - h, 2, 2 * h);
        }
        play(running);
      }
      $("#listen").onclick = () => play(!running);
      $("#style").onchange = (e) => {
        settings.style = +e.target.value;
        render();
      };
      $("#speed").oninput = (e) => ($("#tempo-value").textContent = e.target.value + " BPM");
      $("#speed").onchange = (e) => {
        settings.bpm = +e.target.value;
        render();
      };
      $("#generate").onsubmit = (e) => {
        e.preventDefault();
        scoreName = $("#idea").value.trim();
        Object.assign(settings, scoreSettings(scoreName, settings.pace));
        render();
      };
      $("#wav").onclick = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(audio.wav(player.samples(settings)));
        a.download = "dilly-score.wav";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      };
      listen(document, "visibilitychange", () => {
        if (document.hidden) play(false);
      });
      render();
    } else {
      const replay = page === "replay";
      const invalid = code && !replay && !readLink(code);
      function make(text) {
        raceName = text.slice(0, 90);
        scoreName = raceName;
        settings = build(raceName);
        ghost = "";
        if (location.hash.includes("=")) history.replaceState(null, "", "#forge");
      }
      if (text && !replay) make(text);
      root.innerHTML = `<div class="track-screen"><canvas width="960" height="480" aria-label="Hover race. Use the left and right arrow keys or drag across the track."></canvas>
       <div class="hud"><b id="course-name"></b><b id="points"></b><b id="clock"></b></div></div>
       ${replay ? '<input type="range" id="seek-run" aria-label="Replay position" min="0" max="400" value="0">' : ""}
       <div class="row"><button class="bright" id="start-run"></button>
       <button id="restart">Restart</button>
       ${replay ? '<button id="slow" aria-pressed="false">½ speed</button>' : '<a id="watch" href="#replay" hidden>Watch replay</a>'}
       <button id="share-race" hidden>Copy challenge</button></div>
       <input id="challenge-link" readonly aria-label="Challenge link" hidden>
       <p class="caption" id="race-note" aria-live="polite"></p>
       ${replay ? "" : form("Describe a circuit", "Build track") + '<p class="caption">Try “fast frozen peaks” or “sunset canyon”. Keywords pick the scenery, pace and music. The full phrase seeds the track locally.</p>'}`;
      const canvas = $("canvas");
      let race,
        course,
        draw,
        path,
        run,
        time,
        running = false,
        speed = 1,
        then,
        steer = 0,
        target = null;
      function display() {
        draw(time, path, replay ? null : ghost);
        $("#points").textContent = track.score(course, path, time) + " pts";
        $("#clock").textContent = ((track.total - time) / track.hz).toFixed(1) + "s";
        if (replay) $("#seek-run").value = time;
      }
      function halt() {
        cancelAnimationFrame(frame);
        running = false;
        player.stop();
        target = null;
        steer = 0;
        $("#start-run").textContent =
          time >= track.total ? "Play again" : time ? "Resume" : replay ? "Play replay" : "Start race";
      }
      function setup() {
        time = 0;
        halt();
        race = replay && last ? last.settings : settings;
        course = track.course(race);
        path = replay ? last?.path || track.demo(course) : track.encode(0);
        run = replay ? { settings: race, path } : null;
        draw = track.renderer(canvas, race, course);
        $("#course-name").textContent = track.themes[race.theme][0] + (race.pace ? " · Turbo" : "");
        $("#share-race").hidden = !replay;
        $("#challenge-link").hidden = true;
        if (!replay) $("#watch").hidden = true;
        $("#race-note").textContent = replay
          ? (last ? "Your last race." : "Example replay. Finish a race to see your own.") +
            " Challenge links include the track, soundtrack settings and steering only."
          : (ghost ? "Race the ghost. Beat " + track.score(course, ghost, track.total) + " points. " : "") +
            "Drag or use arrow keys. Gold rings +100. Red gates −50.";
        display();
      }
      function advance(now) {
        time = Math.min(track.total, time + ((now - then) * speed * track.hz) / 1000);
        then = now;
        if (!replay)
          while (path.length <= Math.floor(time)) {
            const x = track.position(path, path.length - 1);
            const move = target === null ? steer * 0.117 : Math.max(-0.16, Math.min(0.16, target - x));
            path += track.encode(x + move);
          }
        display();
        if (time >= track.total) {
          halt();
          if (!replay) {
            run = last = { path, settings: { ...race } };
            $("#watch").hidden = false;
            $("#share-race").hidden = false;
            $("#race-note").textContent =
              "Finish · " +
              track.score(course, path, time) +
              " points. Share the track, mix settings and your ghost. Your prompt stays private.";
          }
        } else frame = requestAnimationFrame(advance);
      }
      function start() {
        if (time === track.total) setup();
        player.start(race, time / track.hz, speed);
        running = true;
        $("#start-run").textContent = "Pause";
        then = performance.now();
        frame = requestAnimationFrame(advance);
      }
      $("#start-run").onclick = () => (running ? halt() : start());
      $("#restart").onclick = () => {
        setup();
        start();
      };
      $("#share-race").onclick = async () => {
        const url = link(run);
        try {
          await navigator.clipboard.writeText(url);
          root.querySelector("#race-note").textContent =
            "Challenge link copied. Open it to race the ghost.";
        } catch {
          const field = root.querySelector("#challenge-link");
          field.hidden = false;
          field.value = url;
          field.select();
        }
      };
      if (replay) {
        $("#seek-run").oninput = (e) => {
          time = +e.target.value;
          halt();
          display();
        };
        $("#slow").onclick = (e) => {
          speed = speed === 1 ? 0.5 : 1;
          e.currentTarget.setAttribute("aria-pressed", speed === 0.5);
          if (running) player.start(race, time / track.hz, speed);
        };
      } else {
        $("#idea").value = raceName;
        $("#generate").onsubmit = (e) => {
          e.preventDefault();
          make($("#idea").value.trim());
          setup();
        };
        listen(window, "keydown", (e) => {
          if (!running || e.target.matches("input") || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
          e.preventDefault();
          target = null;
          steer = e.key === "ArrowLeft" ? -1 : 1;
        });
        listen(window, "keyup", (e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") steer = 0;
        });
        function drag(e) {
          const bounds = canvas.getBoundingClientRect();
          target = (((e.clientX - bounds.left) / bounds.width - 0.5) * 960) / 273;
        }
        canvas.onpointerdown = (e) => {
          if (running) {
            canvas.setPointerCapture(e.pointerId);
            drag(e);
          }
        };
        canvas.onpointermove = (e) => {
          if (canvas.hasPointerCapture(e.pointerId)) drag(e);
        };
        canvas.onlostpointercapture = () => {
          target = null;
        };
      }
      listen(document, "visibilitychange", () => {
        if (document.hidden) halt();
      });
      listen(window, "blur", () => {
        if (running) halt();
      });
      setup();
      if (invalid)
        $("#race-note").textContent = "Invalid challenge link. You can still play the current track.";
    }
    return () => {
      events.abort();
      cancelAnimationFrame(frame);
      player.close();
    };
  }
  return { open };
})();
