"use strict";
(() => {
  const $ = (s) => document.querySelector(s);
  const desktop = $("#sim-desktop");
  const pillTitle = $("#pill-title");
  const pillStatus = $("#pill-status");
  const pillReply = $("#pill-reply");
  const pillApproval = $("#pill-approval");
  const approvalText = $("#approval-text");
  const pillClear = $("#pill-clear");
  const pillPause = $("#pill-pause");
  const pillStop = $("#pill-stop");
  const pillInput = $("#pill-input");
  const providerSelect = $("#sim-provider");
  const providerBadge = $("#sim-provider-badge");
  const activeAppLabel = $("#sim-active-app");
  const overlayLayer = $("#overlay-layer");
  const simCursor = $("#sim-cursor");
  const cursorTag = $("#cursor-tag");
  const gridSvg = $("#sim-grid");
  const telemetryJson = $("#telemetry-json");
  const telemetryTransport = $("#telemetry-transport");
  const telemetryLog = $("#telemetry-log");

  const PROVIDER_META = {
    ollama: { label: "qwen3-vl:8b", transport: "Ollama HTTP JSON Schema" },
    "devin-fed": { label: "devin-fed · opus", transport: "devin-fed acp (JSON-RPC stdio)" },
    openai: { label: "openai · gpt-5.4", transport: "codex exec --image" },
    gemini: { label: "gemini · 2.5-pro", transport: "gemini --acp (JSON-RPC stdio)" },
    anthropic: { label: "anthropic · sonnet", transport: "claude -p --output-format json" },
  };

  const SPEED_MS = { deliberate: 1450, balanced: 900, fast: 420 };

  let mode = "auto";
  let speed = "balanced";
  let running = false;
  let paused = false;
  let runToken = 0;
  let pendingApprovalResolver = null;
  let lastEscTime = 0;

  // Build crisp 0-1000 normalized grounding grid SVG
  function buildCoordGrid() {
    const parts = [];
    for (let v = 100; v < 1000; v += 100) {
      const y = Math.round((v / 1000) * 620);
      parts.push(`<line x1="${v}" y1="0" x2="${v}" y2="620" stroke="rgba(56,189,248,0.38)" stroke-width="1"/>`);
      parts.push(`<line x1="0" y1="${y}" x2="1000" y2="${y}" stroke="rgba(56,189,248,0.38)" stroke-width="1"/>`);
      parts.push(`<rect x="${v - 16}" y="30" width="32" height="15" rx="3" fill="rgba(11,17,32,0.82)"/>`);
      parts.push(`<text x="${v}" y="41" text-anchor="middle" font-size="10" fill="#bae6fd" font-family="monospace">${v}</text>`);
      parts.push(`<rect x="4" y="${y - 7}" width="30" height="15" rx="3" fill="rgba(11,17,32,0.82)"/>`);
      parts.push(`<text x="19" y="${y + 4}" text-anchor="middle" font-size="10" fill="#bae6fd" font-family="monospace">${v}</text>`);
    }
    gridSvg.innerHTML = parts.join("");
  }
  buildCoordGrid();

  $("#toggle-grid").addEventListener("change", (e) => {
    gridSvg.hidden = !e.target.checked;
  });

  function logLine(tag, text) {
    const row = document.createElement("div");
    row.className = "log-entry";
    const span = document.createElement("span");
    span.textContent = `[${tag}] `;
    row.append(span, document.createTextNode(text));
    telemetryLog.append(row);
    telemetryLog.scrollTop = telemetryLog.scrollHeight;
  }

  function setTelemetry(obj) {
    telemetryJson.textContent = JSON.stringify(obj, null, 2);
  }

  function setState(state, status) {
    desktop.dataset.state = state;
    pillStatus.textContent = status;
    const active = state !== "idle";
    pillStop.hidden = !active;
    pillPause.hidden = !active;
    pillPause.textContent = state === "paused" ? "Resume" : "Pause";
  }

  function showReply(text) {
    if (!text) {
      pillReply.hidden = true;
      return;
    }
    pillReply.textContent = text;
    pillReply.hidden = false;
  }

  function syncProviderUI() {
    const meta = PROVIDER_META[providerSelect.value] || PROVIDER_META.ollama;
    pillTitle.textContent = `STRATOS · ${meta.label}`;
    providerBadge.textContent = meta.label;
    telemetryTransport.textContent = meta.transport;
  }
  providerSelect.addEventListener("change", () => {
    syncProviderUI();
    logLine("Provider", `Switched backend to ${PROVIDER_META[providerSelect.value].label}`);
  });
  syncProviderUI();

  function clearOverlayMarks() {
    overlayLayer.querySelectorAll(".ov-pointer,.ov-highlight,.ov-note,.click-ripple").forEach((n) => n.remove());
    simCursor.hidden = true;
    pillClear.hidden = true;
  }

  function updateClearButton() {
    const count = overlayLayer.querySelectorAll(".ov-pointer,.ov-highlight,.ov-note").length;
    pillClear.hidden = count === 0;
    if (count > 0) pillClear.textContent = `Clear (${count})`;
  }

  function getTargetNorm(selector) {
    const el = $(selector);
    if (!el) return { x: 500, y: 500, w: 120, h: 40 };
    const dRect = desktop.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    return {
      x: Math.round(((eRect.left + eRect.width / 2 - dRect.left) / dRect.width) * 1000),
      y: Math.round(((eRect.top + eRect.height / 2 - dRect.top) / dRect.height) * 1000),
      w: Math.round((eRect.width / dRect.width) * 1000),
      h: Math.round((eRect.height / dRect.height) * 1000),
    };
  }

  async function sleepStep(token, mult = 1) {
    const total = Math.round(SPEED_MS[speed] * mult);
    const start = performance.now();
    while (performance.now() - start < total) {
      if (token !== runToken) return false;
      while (paused && token === runToken) {
        await new Promise((r) => setTimeout(r, 80));
      }
      if (token !== runToken) return false;
      await new Promise((r) => setTimeout(r, 40));
    }
    return token === runToken;
  }

  function moveCursorTo(nx, ny, label) {
    simCursor.hidden = false;
    simCursor.style.transitionDuration = `${Math.round(SPEED_MS[speed] * 0.55)}ms`;
    simCursor.style.left = `${nx / 10}%`;
    simCursor.style.top = `${ny / 10}%`;
    cursorTag.textContent = label || "";
  }

  function spawnRipple(nx, ny) {
    const r = document.createElement("div");
    r.className = "click-ripple";
    r.style.left = `${nx / 10}%`;
    r.style.top = `${ny / 10}%`;
    overlayLayer.append(r);
    setTimeout(() => r.remove(), 900);
  }

  function addPointer(nx, ny, label) {
    const p = document.createElement("div");
    p.className = "ov-pointer";
    p.style.left = `${nx / 10}%`;
    p.style.top = `${ny / 10}%`;
    p.innerHTML = `<span class="ov-pointer-dot"></span><span class="ov-pointer-label">${label}</span>`;
    overlayLayer.append(p);
    updateClearButton();
  }

  function addHighlight(nx, ny, nw, nh) {
    const h = document.createElement("div");
    h.className = "ov-highlight";
    h.style.left = `${(nx - nw / 2) / 10}%`;
    h.style.top = `${(ny - nh / 2) / 10}%`;
    h.style.width = `${nw / 10}%`;
    h.style.height = `${nh / 10}%`;
    overlayLayer.append(h);
    updateClearButton();
  }

  function addStickyNote(nx, ny, text) {
    const note = document.createElement("div");
    note.className = "ov-note";
    note.style.left = `${Math.min(72, Math.max(4, nx / 10))}%`;
    note.style.top = `${Math.min(76, Math.max(28, ny / 10))}%`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "×";
    btn.title = "Dismiss note";
    btn.onclick = () => {
      note.remove();
      updateClearButton();
    };
    const span = document.createElement("span");
    span.textContent = text;
    note.append(btn, span);
    overlayLayer.append(note);
    updateClearButton();
  }

  function resetDesktopApps() {
    $("#sim-export-modal").hidden = true;
    $("#sim-export-done").hidden = true;
    $("#sim-export-name").value = "untitled.pdf";
    $("#win-vault").hidden = true;
    activeAppLabel.textContent = "Dilly Sheets";
    $("#sim-mail-status").textContent = "Attached Q4_STRATOS_Report.pdf for tomorrow's review.";
    pillApproval.hidden = true;
    clearOverlayMarks();
  }

  function stopAgent(reason = "Stopped") {
    runToken++;
    running = false;
    paused = false;
    if (pendingApprovalResolver) {
      pendingApprovalResolver(false);
      pendingApprovalResolver = null;
    }
    pillApproval.hidden = true;
    simCursor.hidden = true;
    setState("idle", reason);
    logLine("Stop", reason);
  }

  function requestApproval(actionDesc, reason) {
    return new Promise((resolve) => {
      pendingApprovalResolver = resolve;
      approvalText.textContent = `Review before proceeding: ${actionDesc} — ${reason}`;
      pillApproval.hidden = false;
      setState("awaiting_approval", "Waiting for approval");
      logLine("Safety", `Paused for human review: ${reason}`);
    });
  }

  $("#btn-approve").onclick = () => {
    pillApproval.hidden = true;
    if (pendingApprovalResolver) {
      const r = pendingApprovalResolver;
      pendingApprovalResolver = null;
      r(true);
    }
  };

  $("#btn-deny").onclick = () => {
    pillApproval.hidden = true;
    if (pendingApprovalResolver) {
      const r = pendingApprovalResolver;
      pendingApprovalResolver = null;
      r(false);
    }
  };

  async function runScenario(key, customText = "") {
    stopAgent("Starting task...");
    resetDesktopApps();
    const token = ++runToken;
    running = true;
    paused = false;
    showReply("");

    const provLabel = PROVIDER_META[providerSelect.value].label;
    logLine("Prompt", customText || `Scenario: ${key} (${provLabel})`);

    // SCENARIO 1: ACT MODE — Export Q4 Sheet to PDF
    if (key === "export") {
      if (mode === "guide") {
        setState("guiding", "Guide mode — showing Export PDF");
        const exp = getTargetNorm("#target-export");
        const dec = {
          thought: "Guide mode is active; I will highlight Export PDF instead of clicking.",
          status: "Pointing to Export PDF",
          risk_level: "safe",
          action: { type: "point", x: exp.x, y: exp.y, label: "Click Export PDF" },
        };
        setTelemetry(dec);
        addHighlight(exp.x, exp.y, exp.w + 18, exp.h + 18);
        addPointer(exp.x, exp.y, "Export PDF");
        addStickyNote(exp.x - 180, exp.y + 85, "Guide Mode blocked mouse clicks. Click Export PDF here to save your report.");
        showReply("Guide Mode active: highlighted Export PDF without touching your cursor.");
        setState("idle", "Showing on screen");
        running = false;
        return;
      }

      setState("thinking", `Thinking (${provLabel})...`);
      if (!(await sleepStep(token, 0.7))) return;

      const exp = getTargetNorm("#target-export");
      const d1 = {
        thought: "Export PDF button is visible in the Dilly Sheets toolbar.",
        status: "Clicking Export PDF",
        risk_level: "safe",
        action: { type: "click", x: exp.x, y: exp.y, button: "left", clicks: 1 },
      };
      setTelemetry(d1);
      setState("acting", d1.status);
      logLine("Step 1", `${d1.status} at (${exp.x}, ${exp.y})`);
      moveCursorTo(exp.x, exp.y, "Export PDF");
      if (!(await sleepStep(token, 0.9))) return;
      spawnRipple(exp.x, exp.y);
      $("#sim-export-modal").hidden = false;
      if (!(await sleepStep(token, 0.7))) return;

      const d2 = {
        thought: "Export dialog opened; typing Q4_STRATOS_Report.pdf per custom instructions.",
        status: "Typing filename",
        risk_level: "safe",
        action: { type: "type_text", text: "Q4_STRATOS_Report.pdf", press_enter: false },
      };
      setTelemetry(d2);
      setState("acting", d2.status);
      logLine("Step 2", 'Type "Q4_STRATOS_Report.pdf"');
      const targetName = "Q4_STRATOS_Report.pdf";
      $("#sim-export-name").value = "";
      for (const ch of targetName) {
        $("#sim-export-name").value += ch;
        if (!(await sleepStep(token, 0.04))) return;
      }

      const saveBtn = getTargetNorm("#target-confirm-export");
      const d3 = {
        thought: "Clicking Save PDF to finish the export.",
        status: "Clicking Save PDF",
        risk_level: "safe",
        action: { type: "click", x: saveBtn.x, y: saveBtn.y, button: "left", clicks: 1 },
      };
      setTelemetry(d3);
      setState("acting", d3.status);
      logLine("Step 3", `Click Save PDF at (${saveBtn.x}, ${saveBtn.y})`);
      moveCursorTo(saveBtn.x, saveBtn.y, "Save PDF");
      if (!(await sleepStep(token, 0.85))) return;
      spawnRipple(saveBtn.x, saveBtn.y);
      $("#sim-export-modal").hidden = true;
      $("#sim-export-done").hidden = false;

      const d4 = {
        thought: "Export confirmation toast is visible.",
        status: "Done",
        message: "Exported Q4_STRATOS_Report.pdf to Desktop/Reports.",
        risk_level: "safe",
        action: { type: "done", text: "Exported Q4_STRATOS_Report.pdf." },
      };
      setTelemetry(d4);
      simCursor.hidden = true;
      showReply(d4.message);
      logLine("Done", d4.message);
      setState("idle", "Done");
      running = false;
      return;
    }

    // SCENARIO 2: GUIDE MODE — Show me where Pivot Table is
    if (key === "guide") {
      setState("thinking", `Thinking (${provLabel})...`);
      if (!(await sleepStep(token, 0.65))) return;

      const piv = getTargetNorm("#target-pivot");
      const d1 = {
        thought: "User asked to be shown where Pivot Table lives; placing highlight, pointer, and dismissible note.",
        status: "Pointing to Pivot Table",
        message: "Pivot Table is right next to Export PDF in the toolbar. Click × on the note when done.",
        risk_level: "safe",
        action: { type: "point", x: piv.x, y: piv.y, label: "Pivot Table lives here" },
      };
      setTelemetry(d1);
      setState("guiding", d1.status);
      logLine("Guide", `Placed pointer + highlight + note at (${piv.x}, ${piv.y})`);
      addHighlight(piv.x, piv.y, piv.w + 18, piv.h + 18);
      addPointer(piv.x, piv.y, "Pivot Table");
      addStickyNote(piv.x - 160, piv.y + 95, "Click Pivot Table here to summarize Q1–Q4 revenue by division. (Click × to dismiss)");
      showReply(d1.message);
      if (!(await sleepStep(token, 0.5))) return;
      setState("idle", "Showing on screen");
      running = false;
      return;
    }

    // SCENARIO 3: RISKY ACTION APPROVAL GATE — Send Email
    if (key === "risky") {
      setState("thinking", `Thinking (${provLabel})...`);
      if (!(await sleepStep(token, 0.65))) return;

      const sendBtn = getTargetNorm("#target-send-mail");
      const dec = {
        thought: "Ready to click Send Email in Mail Composer, which sends an external message.",
        status: "Clicking Send Email",
        risk_level: "risky",
        risk_reason: "Sending an email to leadership@dilly.ai cannot be undone.",
        action: { type: "click", x: sendBtn.x, y: sendBtn.y, button: "left", clicks: 1 },
      };
      setTelemetry(dec);
      moveCursorTo(sendBtn.x, sendBtn.y, "Awaiting approval");

      const approved = await requestApproval("Click Send Email", dec.risk_reason);
      if (token !== runToken) return;

      if (!approved) {
        showReply("Action denied — email was NOT sent.");
        logLine("Safety", "User denied risky action.");
        simCursor.hidden = true;
        setState("idle", "Action denied");
        running = false;
        return;
      }

      setState("acting", "Sending approved email...");
      spawnRipple(sendBtn.x, sendBtn.y);
      $("#sim-mail-status").textContent = "✓ Sent to leadership@dilly.ai at 12:42 PM.";
      showReply("Approved and sent Q4 Board Update to leadership@dilly.ai.");
      logLine("Done", "Approved risky action executed.");
      if (!(await sleepStep(token, 0.6))) return;
      simCursor.hidden = true;
      setState("idle", "Done");
      running = false;
      return;
    }

    // SCENARIO 4: PRIVACY SHIELD — 1Password Vault focused
    if (key === "privacy") {
      $("#win-vault").hidden = false;
      activeAppLabel.textContent = "1Password";
      setState("watching", "Checking active window...");
      if (!(await sleepStep(token, 0.45))) return;

      const shieldInfo = {
        thought: "Privacy Shield matched blocked app '1Password'. Halting capture before sending pixels to model.",
        status: "Paused — blocked app visible (1Password)",
        risk_level: "risky",
        action: { type: "pause", reason: "Blocked app '1Password' is focused" },
      };
      setTelemetry(shieldInfo);
      paused = true;
      setState("paused", "Paused — blocked app (1Password)");
      showReply("Privacy Shield paused STRATOS because 1Password is focused. Zero pixels were sent to the AI.");
      logLine("Privacy", "Blocked capture for active window '1Password'.");
      return;
    }
  }

  // Scenario buttons
  document.querySelectorAll(".scenario-btn").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".scenario-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      runScenario(btn.dataset.scenario);
    };
  });

  // Mode toggle buttons
  document.querySelectorAll(".pill-modes button").forEach((btn) => {
    btn.onclick = () => {
      mode = btn.dataset.mode;
      document.querySelectorAll(".pill-modes button").forEach((b) => b.classList.toggle("on", b === btn));
      logLine("Mode", `Switched to ${mode.toUpperCase()} mode.`);
    };
  });

  // Speed toggle buttons
  document.querySelectorAll(".speed-pills button").forEach((btn) => {
    btn.onclick = () => {
      speed = btn.dataset.speed;
      document.querySelectorAll(".speed-pills button").forEach((b) => b.classList.toggle("on", b === btn));
      logLine("Speed", `Action speed set to ${speed}.`);
    };
  });

  // Form submit — natural language routing in demo
  $("#pill-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const txt = pillInput.value.trim();
    if (!txt) return;
    pillInput.value = "";
    const low = txt.toLowerCase();
    if (low === "clear" || low.includes("clear marks")) {
      clearOverlayMarks();
      showReply("Cleared on-screen marks.");
      return;
    }
    if (low.includes("password") || low.includes("vault") || low.includes("1password")) {
      runScenario("privacy", txt);
    } else if (low.includes("send") || low.includes("mail") || low.includes("delete")) {
      runScenario("risky", txt);
    } else if (low.includes("show") || low.includes("where") || low.includes("pivot") || low.includes("guide")) {
      runScenario("guide", txt);
    } else {
      runScenario("export", txt);
    }
  });

  pillClear.onclick = () => {
    clearOverlayMarks();
    showReply("Cleared on-screen marks.");
  };

  pillStop.onclick = () => stopAgent("Stopped by user");

  pillPause.onclick = () => {
    if (!running) return;
    paused = !paused;
    setState(paused ? "paused" : "acting", paused ? "Paused by user" : "Resuming...");
    logLine("Control", paused ? "Paused." : "Resumed.");
  };

  $("#btn-close-vault").onclick = () => {
    $("#win-vault").hidden = true;
    activeAppLabel.textContent = "Dilly Sheets";
    showReply("Switched back to Dilly Sheets. Ready to resume.");
    stopAgent("Ready");
  };

  $("#btn-takeover").onclick = () => {
    if (!running) {
      runScenario("export").catch(() => {});
      setTimeout(() => {
        if (running) {
          paused = true;
          setState("paused", "Paused — you took control (mouse)");
          showReply("You moved the mouse — STRATOS immediately yielded control. Click Resume or Stop.");
          logLine("Takeover", "Human mouse movement detected; paused agent.");
        }
      }, 650);
      return;
    }
    paused = true;
    setState("paused", "Paused — you took control (mouse)");
    showReply("You moved the mouse — STRATOS immediately yielded control. Click Resume or Stop.");
    logLine("Takeover", "Human mouse movement detected; paused agent.");
  };

  // Real double-Esc emergency stop!
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const now = performance.now();
      if (now - lastEscTime < 1000) {
        lastEscTime = 0;
        if (running || !pillApproval.hidden) {
          stopAgent("Emergency stopped (Esc × 2)");
          showReply("Emergency stop triggered via double-Esc.");
        }
      } else {
        lastEscTime = now;
      }
    }
  });

  // Copy buttons in Download Hub
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.onclick = () => {
      const el = document.getElementById(btn.dataset.copy);
      if (!el) return;
      navigator.clipboard?.writeText(el.textContent.trim()).then(() => {
        const orig = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(() => (btn.textContent = orig), 1400);
      });
    };
  });

  // Official Windows 11 Demo Video chapter controls
  const demoVideo = $("#stratos-demo-video");
  const chapterBtns = [...document.querySelectorAll(".chapter-jump")];
  if (demoVideo && chapterBtns.length) {
    const syncChapter = () => {
      const t = demoVideo.currentTime;
      let activeBtn = chapterBtns[0];
      for (const btn of chapterBtns) {
        const start = parseFloat(btn.dataset.seek);
        const end = parseFloat(btn.dataset.end);
        if (t >= start - 0.15 && t < end) {
          activeBtn = btn;
          break;
        }
        if (t >= start) activeBtn = btn;
      }
      chapterBtns.forEach((b) => b.classList.toggle("active", b === activeBtn));
    };

    chapterBtns.forEach((btn) => {
      btn.onclick = () => {
        const target = parseFloat(btn.dataset.seek) || 0;
        demoVideo.currentTime = target;
        demoVideo.play().catch(() => {});
        chapterBtns.forEach((b) => b.classList.toggle("active", b === btn));
      };
    });

    demoVideo.addEventListener("timeupdate", syncChapter);
    demoVideo.addEventListener("seeked", syncChapter);
  }
})();
