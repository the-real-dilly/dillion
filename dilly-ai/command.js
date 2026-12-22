"use strict";

// All answers are local. Links and commands come from the catalog, never from a prompt.
function commandLine({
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
}) {
  panel.append($("#command-view").content.cloneNode(true));
  const input = $("#prompt"),
    log = $("#log"),
    picker = $("#picker"),
    options = $("#options");
  const field = neuralField();
  const history = [];
  let pos = 0,
    index = 0,
    matches = [],
    draft = "",
    busy = false;

  const enterprise = [
    ["handoff", "Dilly Handoff", "Prepare or receive an on-call shift brief", /\b(hand[ -]?off|shift|on[ -]?call)\b/],
    ["twin", "Digital Twin", "Simulate a change in traffic or an outage", /\b(digital twin|simulate|simulation)\b/],
    ["mission", "Mission Control", "Review and approve a simulated recovery", /\b(mission control|recovery plan|approvals?)\b/],
    ["incident", "Incident Commander", "Track a capacity incident and draft an update", /\b(incident|outage)\b/],
    ["deals", "Deal Room", "Check contract clauses against sample rules", /\b(contracts?|deal room|clauses?)\b/],
    ["atlas", "Dilly Atlas", "Map services, owners and launch risks", /\b(atlas|enterprise|service map|launch risk|who owns)\b/],
  ];
  const examples = [
    ["ask", "Ask about Dilly AI or the lab", "What can you do?"],
    ["story", "Pitch a sci-fi movie from a title"],
    ...enterprise.map(([cmd, name, hint]) => [cmd, hint]),
    ["forge", "Build a race from a phrase", "fast frozen peaks"],
    ["compose", "Mix a soundtrack and save a WAV", "ambient starlight"],
    ["replay", "Watch a race or share a ghost challenge"],
    ["warp", "Switch worlds and change the glow"],
    ["remix", "Shuffle three films into a trailer"],
    ["worlds", "Build a world from its name"],
    ["poster", "Design a poster from a title"],
    ["beats", "Program a synth loop"],
    ["arcade", "Pilot a ship in Orbit Run"],
    ["light", "Paint with mirrored light"],
    ["demo", "Watch the Dilly AI 2.0 reel"],
    ["movies", "Open the screening room"],
    ["play", "Play a short film", "reacts"],
    ["films", "List film names and runtimes"],
    ["director", "Edit a 15-second trailer"],
    ["cut", "Choose three different clips", "winter lodge bigfoot"],
    ["scene", "Go to a launch scene", "gateway"],
    ["intro", "Replay the cinematic intro"],
    ["sound", "Toggle the demo soundtrack"],
    ["surprise", "Launch a random tool"],
    ["lab", "Explore all demos"],
    ["concepts", "Browse the 2027 concepts"],
    ["help", "Show command syntax"],
    ["clear", "Clear this conversation"],
    ["exit", "Return to the landing page"],
  ];
  const commands = new Set(examples.map(([name]) => name));
  function hideMenu() {
    picker.hidden = true;
    input.removeAttribute("aria-activedescendant");
    for (const el of [input, $("#slash")])
      el.setAttribute("aria-expanded", "false");
  }
  function highlight(next, scroll = true) {
    if (!matches.length) return;
    options.children[index]?.setAttribute("aria-selected", "false");
    index = (next + matches.length) % matches.length;
    const item = options.children[index];
    item.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", item.id);
    if (scroll) item.scrollIntoView({ block: "nearest" });
  }
  function menu() {
    hideMenu();
    const text = input.value;
    if (!/^\/[^\s]*$/.test(text)) return;
    const term = text.slice(1).toLowerCase();
    matches = examples.filter(([name]) => name.startsWith(term));
    if (!matches.length)
      matches = examples.filter(([name, hint]) =>
        (name + " " + hint).toLowerCase().includes(term),
      );
    options.replaceChildren();
    matches.forEach(([name, hint, sample], i) => {
      const el = document.createElement("div");
      el.setAttribute("role", "option");
      el.id = "cmd-" + name;
      const code = document.createElement("code");
      code.textContent = "/" + name;
      el.append(
        code,
        document.createTextNode(hint + (sample ? " · " + sample : "")),
      );
      el.onpointermove = (e) => {
        if (e.pointerType === "mouse") highlight(i, false);
      };
      el.onmousedown = (e) => e.preventDefault();
      el.onclick = () => accept(i);
      options.append(el);
    });
    $("#no-match").hidden = !!matches.length;
    picker.hidden = false;
    for (const el of [input, $("#slash")])
      el.setAttribute("aria-expanded", "true");
    options.scrollTop = 0;
    highlight(0, false);
  }
  function fill(text) {
    input.value = text;
    input.focus({ preventScroll: true });
    input.setSelectionRange(text.length, text.length);
    menu();
  }
  function accept(i) {
    const [name, , sample] = matches[i];
    if (sample) {
      fill("/" + name + " " + sample);
      input.setSelectionRange(name.length + 2, input.value.length);
    } else run("/" + name);
  }
  function reset() {
    log.replaceChildren();
    log.hidden = true;
    $("#greeting").hidden = false;
    field.shrink(false);
  }
  function reply(prompt, [answer, route, label]) {
    const turn = document.createElement("article");
    const entered = document.createElement("div");
    entered.className = "entered";
    entered.dir = "auto";
    entered.textContent = prompt;
    turn.append(entered, document.createTextNode(answer));
    if (route) {
      const a = document.createElement("a");
      a.href = route;
      a.textContent = label;
      turn.append(document.createElement("br"), a);
    }
    $("#greeting").hidden = true;
    log.hidden = false;
    log.append(turn);
    if (log.childElementCount > 40) log.firstElementChild.remove();
    log.scrollTop = turn.offsetTop - log.offsetTop;
    field.shrink(true);
  }
  function fly(question, result, mode) {
    const finish = () => {
      busy = false;
      $("#flight").hidden = true;
      $("#controls").hidden = false;
      if (result) reply(question, result);
      else {
        $("#greeting").hidden = !!log.childElementCount;
        log.hidden = !log.childElementCount;
        field.shrink(!log.hidden);
      }
      if (matchMedia("(pointer:fine)").matches)
        input.focus({ preventScroll: true });
    };
    if (motion.matches) return finish();
    busy = true;
    $("#greeting").hidden = log.hidden = $("#controls").hidden = true;
    $("#question").textContent = question;
    $("#flight").hidden = false;
    $("#instant").textContent =
      mode === "warp" ? "Skip warp" : "Skip to answer";
    $("#instant").focus({ preventScroll: true });
    field.start(question, mode, finish);
  }
  function pitch(subject) {
    const scripts = [
      [
        "Afterlight",
        "Every night at 2:07, a projectionist sees tomorrow’s news in an empty theater. Tonight the camera turns toward the last row. Someone is sitting there.",
      ],
      [
        "The Last Ascent",
        "Two climbers in the Adirondacks uncover a radio frozen in the ice. The distress call is coming from their own camp, twenty years from now.",
      ],
      [
        "Signal Lost",
        "A pirate captain follows a pulse beneath a moonless sea. When the ocean recedes, a city lights up below the ship.",
      ],
      [
        "Second Sunrise",
        "A snowboarder races a shadow down the last open trail. At the bottom, a child holding an old photograph recognizes her as his missing grandmother.",
      ],
    ];
    const n = subject
      ? Array.from(subject).reduce(
          (v, c) => (v * 31 + c.codePointAt(0)) >>> 0,
          0,
        )
      : Math.floor(Math.random() * scripts.length);
    const [name, line] = scripts[n % scripts.length];
    return [(subject || name) + " — " + line, "#director", "Cut a trailer"];
  }
  function answer(raw) {
    const q = raw.toLowerCase();
    const tool = enterprise.find(([, , , pattern]) => pattern.test(q));
    if (tool) return [tool[2] + " in the local enterprise demo.", "enterprise/#" + tool[0], "Open " + tool[1]];
    if (/game forge|hover race/.test(q)) return ["Build a circuit from a phrase and race your friends’ ghosts.", "#forge", "Try Game Forge"];
    if (/composer|soundtrack/.test(q)) return ["Mix a four-part score and download it as a WAV file.", "#compose", "Open Composer"];
    if (/dilly replay|race replay/.test(q)) return ["Scrub your last run and share a challenge link.", "#replay", "Open Replay"];
    const concept = concepts.find(([name]) => q.includes(name.toLowerCase()));
    if (concept)
      return [
        concept[0] + " is a 2027 concept. " + concept[1],
        "#concepts",
        "See all concepts",
      ];
    if (/\b(studios?)\b/.test(q) && !/sound|poster/.test(q))
      return [
        "Dilly Studios is the film library. Watch The Brothers, Summit Fever and more, or make a 15-second cut with /remix.",
        "../dilly-studios.html",
        "Visit Dilly Studios",
      ];
    if (/\b(black hole|eclipse|gateway|singularity|warp)\b/.test(q))
      return [
        "Try /warp to change the colors of this demo. You can also choose /warp eclipse, /warp gateway or /warp singularity.",
      ];
    if (/\b(code|coding|programming|app)\b/.test(q))
      return [
        concepts[0][0] + " is a 2027 concept. " + concepts[0][1],
        "#concepts",
        "See upcoming ideas",
      ];
    if (
      /deep learning|neural net|machine learning|how (does|do) (ai|models) learn/.test(
        q,
      )
    )
      return [
        "Deep learning uses layers of connected units to learn patterns from examples. In a photo, early layers might spot edges. Later layers can combine them into a mountain or a face.",
        "#worlds",
        "Explore world builder",
      ];
    if (
      /\b(privacy|private|stored|save my|my data|remember|training|train|thinking|think|real ai)\b|how do you work/.test(
        q,
      )
    )
      return [
        "This preview matches your words to built-in replies and tools. The light show reacts to your text. Your questions stay in this tab and aren’t used for training.",
      ];
    if (/\b(when|release|launch date|coming|available|2027)\b/.test(q))
      return [
        "Dilly AI 2.0 is planned for 2027. You can already try the local creative tools in AI Lab.",
        "#concepts",
        "Explore 2027 concepts",
      ];
    if (/\b(pitch|story|plot|screenplay|movie idea|film idea)\b/.test(q))
      return pitch(raw.split(/\b(?:about|called|titled)\s+/i)[1]);
    if (/\b(director|cut|trailer|edit|remix)\b/.test(q))
      return [
        "Pick three clips in Director mode. Each gets five seconds. Try a quiet opening, a fast climb and a surprise ending. Then play your cut or share the link.",
        "#director",
        "Open Director mode",
      ];
    if (
      /\b(movie|movies|film|films|studios?|watch|summit|bigfoot|lodge|reacts|frontier)\b/.test(
        q,
      )
    )
      return [
        "The World Reacts is a fictional news parody. The Next Frontier is a draft about the making of Dilly AI. Try /play reacts or /play frontier.",
        "#movies",
        "Browse movies",
      ];
    if (/\b(music|score|sound|song|beat|beats|synth)\b/.test(q))
      return [
        "In Sound lab, add a kick on the first and fifth steps, then tap a few higher notes. Press Play and adjust the tempo while it loops.",
        "#beats",
        "Make a beat",
      ];
    if (
      /\b(worlds?|planet|universe|wallpaper|landscape|skyline|mountains?)\b/.test(
        q,
      )
    )
      return [
        "Give World builder a name like Nova Ridge. Each name creates a different planet, skyline and mountain range you can save as a wallpaper.",
        "#worlds",
        "Build a world",
      ];
    if (/\b(draw|paint|light|neon)\b/.test(q))
      return [
        "Drag across the canvas to draw eight mirrored streaks of light. Try Bloom for a spiral of color.",
        "#light",
        "Try Light painter",
      ];
    if (/\b(poster|artwork|image)\b/.test(q))
      return [
        "Use /poster followed by your title. Pick the Eclipse, Gateway or Singularity backdrop and save your artwork as a PNG.",
        "#poster",
        "Design a poster",
      ];
    if (/\b(games?|gaming|play|arcade)\b/.test(q))
      return [
        "Try Orbit Run right here, or explore Dilly Gaming for high-altitude climbs, pirate voyages and more.",
        "../#/games",
        "Visit Dilly Gaming",
      ];
    if (
      /\b(hello|hey|hi|help|commands?|dilly|capabilities)\b|who are you|what can you|what do you|what is ai/.test(
        q,
      )
    )
      return [
        "I’m the local Dilly AI 2.0 preview. Try /atlas to explore a service map, /handoff to brief the next shift, or /remix to cut a trailer. Type / to see every command.",
        "#lab",
        "Explore AI Lab",
      ];
    return [
      "I don’t have a built-in answer for that yet. Try asking how deep learning works, how to cut a trailer, or what’s coming in 2027.",
      "#lab",
      "Explore the demos",
    ];
  }
  function run(value) {
    const raw = value.trim();
    if (!raw || busy) return;
    if (raw === "/") return fill("/");
    hideMenu();
    if (history.length === 100) history.shift();
    history.push(raw);
    pos = history.length;
    draft = input.value = "";
    const slash = raw.startsWith("/");
    const [cmd, ...args] = raw
      .slice(slash ? 1 : 0)
      .toLowerCase()
      .split(/\s+/);
    const arg = raw.slice(cmd.length + (slash ? 1 : 0)).trim();
    const write = (line) => reply(raw, [line]);
    if (
      !slash &&
      (!commands.has(cmd) ||
        (arg && !["scene", "play", "cut", "sound", "ask"].includes(cmd)) ||
        (raw.endsWith("?") && cmd !== "ask"))
    )
      return fly(raw, answer(raw), "ask");
    if (!commands.has(cmd))
      return write("Unknown slash command. Type / to see the list.");
    if (enterprise.some(([name]) => name === cmd)) return location.assign("enterprise/#" + cmd);
    if (cmd === "ask")
      return arg ? fly(arg, answer(arg), "ask") : fill("/ask ");
    if (cmd === "story") return fly(arg || "Pitch a film", pitch(arg), "story");
    if (cmd === "help")
      return write(
        "Ask a question or type / to browse. Use ↑ ↓ to select, Enter to run, Tab to complete.\n\n/story [title]    /worlds [name]    /poster [title]\n/warp [eclipse | gateway | singularity]\n/films    /play summit    /cut winter lodge bigfoot\n\n" +
          examples.map(([name]) => "/" + name).join("  "),
      );
    if (cmd === "clear") {
      history.length = pos = 0;
      return reset();
    }
    if (cmd === "exit") return exit();
    if (cmd === "films")
      return write(
        films.map((f) => f.key + "  ·  " + f.title + "  " + f.time).join("\n"),
      );
    if (cmd === "play") {
      const film = films.find((f) => f.key === args[0]);
      return film
        ? play(film)
        : write("Type /films for titles, then try /play summit.");
    }
    if (cmd === "cut")
      return validCut(args)
        ? openRoute("director=" + args.join(","))
        : write(
            "Pick three different clips from " +
              clips.map((f) => f.key).join(", ") +
              ".",
          );
    if (cmd === "remix") {
      const pool = [...clips];
      const picks = Array.from(
        { length: 3 },
        () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0].key,
      );
      return openRoute("director=" + picks.join(","));
    }
    if (cmd === "warp" || cmd === "scene") {
      const dest =
        cmd === "warp" && !arg
          ? (scene + 1) % thumbs.length
          : thumbs.findIndex((t) => t.title.toLowerCase() === args[0]);
      if (dest < 0) return write("Choose eclipse, gateway or singularity.");
      choose(dest, true);
      if (cmd === "scene") return exit();
      return fly(thumbs[dest].title, null, "warp");
    }
    if (cmd === "sound") {
      if (arg && !["on", "off"].includes(args[0]))
        return write("Try /sound on or /sound off.");
      field.sound(arg ? args[0] === "on" : !audible);
      if (!slash) exit();
      return;
    }
    if (cmd === "demo") return playDemo();
    if (cmd === "intro") {
      exit();
      return start();
    }
    if (cmd === "surprise")
      return openRoute(
        demos[1 + Math.floor(Math.random() * (demos.length - 1))][0],
      );
    openRoute(cmd, arg);
  }
  input.oninput = () => {
    field.pulse();
    menu();
  };
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (!picker.hidden) {
      if (e.key === "Escape") {
        e.preventDefault();
        hideMenu();
        return;
      }
      if (
        matches.length &&
        ["ArrowUp", "ArrowDown", "Tab", "Enter"].includes(e.key)
      ) {
        e.preventDefault();
        if (e.key === "Tab") fill("/" + matches[index][0] + " ");
        else if (e.key === "Enter") accept(index);
        else highlight(index + (e.key === "ArrowDown" ? 1 : -1));
        return;
      }
    }
    if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    if (pos === history.length) draft = input.value;
    pos = Math.max(
      0,
      Math.min(history.length, pos + (e.key === "ArrowUp" ? -1 : 1)),
    );
    input.value = history[pos] ?? draft;
  };
  $("#terminal").onsubmit = (e) => {
    e.preventDefault();
    if (!picker.hidden && matches.length) accept(index);
    else run(input.value);
  };
  $("#slash").onclick = () => {
    if (picker.hidden) return fill("/");
    hideMenu();
    if (input.value === "/") input.value = "";
    input.focus();
  };
  $("#desk").onpointerdown = (e) => {
    if (!e.target.closest("#controls")) hideMenu();
  };
  $("#desk").onkeydown = (e) => {
    if (e.defaultPrevented || e.key !== "Escape") return;
    if (busy) {
      e.preventDefault();
      field.skip();
    } else if (!picker.hidden) {
      e.preventDefault();
      hideMenu();
    }
  };
  $("#instant").onclick = field.skip;
  $("#fx").onclick = () => field.sound(!audible);
  panel
    .querySelectorAll("[data-try]")
    .forEach((el) => (el.onclick = () => run(el.dataset.try)));
  if (browse) fill("/");
  else if (matchMedia("(pointer:fine)").matches)
    input.focus({ preventScroll: true });
  return field.dispose;
}
