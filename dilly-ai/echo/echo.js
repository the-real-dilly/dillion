"use strict";
(() => {
  const $ = (s) => document.querySelector(s);

  const PRESETS = {
    launch: {
      title: "STRATOS + VAULT + ECHO Launch Sync",
      slug: "2026-12-23-stratos-vault-echo-launch-sync",
      topics: ["dilly-ai-2.0", "vault", "echo", "obsidian", "local-first"],
      segments: [
        { start: 0, end: 7, speaker: "Dillon", text: "Let's finalize the Dilly AI 2.0 desktop suite launch for VAULT and ECHO alongside STRATOS.", starred: false },
        { start: 7, end: 15, speaker: "Maya", text: "We decided both apps must run 100% locally with zero audio or document uploads leaving the user's machine.", starred: true },
        { start: 15, end: 24, speaker: "Dillon", text: "Action item for me: ship VAULT v0.1.0 with hybrid SQLite FTS5 plus vector embeddings and Privacy Shield before tonight.", starred: false },
        { start: 24, end: 33, speaker: "Alex", text: "I will verify the Windows 11 PowerShell and macOS shell installers for both VAULT and ECHO by Friday.", starred: false },
        { start: 33, end: 42, speaker: "Maya", text: "Let's also connect ECHO's Obsidian export folder directly into VAULT's watcher so spoken decisions become searchable in two seconds.", starred: true },
        { start: 42, end: 49, speaker: "Alex", text: "Should we default ECHO to Whisper base.en so thin laptops get real-time transcription with under 1 GB RAM?", starred: false },
      ],
      summary: {
        exec: "Team aligned on shipping Dilly AI 2.0 — VAULT and ECHO as 100% on-device companions to STRATOS, with native Obsidian export feeding directly into VAULT's watched local index.",
        decisions: [
          "Keep 100% of audio recordings, Whisper transcripts, and VAULT indices strictly local.",
          "Connect ECHO's Obsidian Markdown folder directly to VAULT's background file watcher.",
        ],
        actions: [
          { task: "Ship VAULT v0.1.0 with SQLite FTS5 + vector RRF search and Privacy Shield", owner: "@dillon", due: "Today", priority: "high", done: false },
          { task: "Verify Windows 11 PowerShell and macOS/Linux installers for VAULT and ECHO", owner: "@alex", due: "Friday", priority: "high", done: false },
          { task: "Add one-click Obsidian & SRT export to ECHO Studio", owner: "@maya", due: "This week", priority: "medium", done: true },
        ],
        questions: [
          "Should ECHO default to Whisper base.en for low-RAM laptops and auto-upgrade to large-v3-turbo when a GPU is detected?",
        ],
      },
    },
    arch: {
      title: "Local GPU & Ollama Architecture Review",
      slug: "2026-12-23-local-gpu-ollama-architecture",
      topics: ["ollama", "vram", "qwen3-vl", "whisper", "coding-clis"],
      segments: [
        { start: 0, end: 8, speaker: "Alex", text: "Looking at our RTX 4070 Ti Super benchmarks, qwen3-vl:8b uses 6.2 GB and nomic-embed-text takes less than 500 MB.", starred: false },
        { start: 8, end: 17, speaker: "Dillon", text: "That means STRATOS vision, VAULT embeddings, and ECHO faster-whisper base.en can all stay loaded concurrently on a 16 GB GPU.", starred: true },
        { start: 17, end: 26, speaker: "Maya", text: "Decision: keep an offline deterministic vector fallback in VAULT and heuristic summarizer in ECHO so both tools work even on airplanes.", starred: false },
        { start: 26, end: 35, speaker: "Alex", text: "I'll add provider switches for OpenAI Codex, Devin CLI, Gemini CLI, and Anthropic Claude Code so devs can bring any CLI they already use.", starred: false },
        { start: 35, end: 43, speaker: "Dillon", text: "Do we need a separate daemon for VAULT watch, or should `vault ui` run the file watcher inside the same local process?", starred: false },
      ],
      summary: {
        exec: "Confirmed that qwen3-vl:8b, nomic-embed-text, and faster-whisper base.en fit comfortably inside 16 GB VRAM concurrently, while offline fallbacks and universal coding CLI providers eliminate vendor lock-in.",
        decisions: [
          "Ship zero-dependency offline fallbacks for both VAULT embeddings and ECHO meeting summarization.",
          "Support Ollama plus OpenAI Codex, Devin, Gemini, and Anthropic Claude Code CLIs across the suite.",
        ],
        actions: [
          { task: "Wire universal coding CLI adapters (OpenAI, Devin, Gemini, Claude Code)", owner: "@alex", due: "Tomorrow", priority: "high", done: false },
          { task: "Benchmark concurrent qwen3-vl:8b + faster-whisper VRAM usage on Windows 11", owner: "@dillon", due: "Thursday", priority: "medium", done: false },
        ],
        questions: [
          "Should `vault ui` automatically start `VaultWatcher` in a background thread for configured directories?",
        ],
      },
    },
    memo: {
      title: "Solo Voice Brainstorm — Dilly AI 2.0",
      slug: "2026-12-23-solo-voice-brainstorm",
      topics: ["voice-memo", "ideas", "obsidian", "workflow"],
      segments: [
        { start: 0, end: 9, speaker: "Dillon", text: "Quick morning voice memo: I love being able to talk through an architecture idea while walking without opening a doc.", starred: false },
        { start: 9, end: 19, speaker: "Dillon", text: "Bookmark this — ECHO should turn rambling voice notes into crisp Obsidian tasks with frontmatter tags automatically.", starred: true },
        { start: 19, end: 28, speaker: "Dillon", text: "Todo: record a demo showing VAULT instantly finding a quote from an ECHO voice note recorded five minutes earlier.", starred: false },
        { start: 28, end: 36, speaker: "Dillon", text: "Open question: should we add a global hotkey like Ctrl+Shift+R to start a silent background voice memo anytime?", starred: false },
      ],
      summary: {
        exec: "Solo brainstorming memo capturing the hands-free voice-to-Obsidian workflow and cross-app search loop between ECHO and VAULT.",
        decisions: [
          "Format solo voice memos with the same Obsidian YAML frontmatter and task checklist layout as team meetings.",
        ],
        actions: [
          { task: "Create end-to-end demo showing VAULT retrieving a quote from a fresh ECHO voice memo", owner: "@dillon", due: "Next sprint", priority: "medium", done: false },
        ],
        questions: [
          "Should we add a global hotkey (Ctrl+Shift+R) for instant background voice memo capture?",
        ],
      },
    },
  };

  let currentPresetKey = "launch";
  let session = null;
  let visibleCount = 0;
  let playing = false;
  let paused = false;
  let simTimer = null;
  let elapsedSec = 0;
  let activeTab = "summary";
  let micStream = null;
  let audioCtx = null;
  let analyser = null;
  let recognition = null;
  let wavePhase = 0;

  function clonePreset(key) {
    const p = PRESETS[key] || PRESETS.launch;
    return {
      title: p.title,
      slug: p.slug,
      topics: [...p.topics],
      segments: p.segments.map((s) => ({ ...s })),
      summary: {
        exec: p.summary.exec,
        decisions: [...p.summary.decisions],
        actions: p.summary.actions.map((a) => ({ ...a })),
        questions: [...p.summary.questions],
      },
    };
  }

  function fmtTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function fmtSrtTime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},000`;
  }

  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // Deterministic offline summarizer for custom pasted or live-mic transcripts (mirrors dilly-echo's offline fallback!)
  function summarizeTranscript(title, segs) {
    const texts = segs.map((s) => s.text.trim()).filter(Boolean);
    const decisions = [];
    const actions = [];
    const questions = [];
    const wordFreq = Object.create(null);
    const stop = new Set(["this", "that", "with", "from", "have", "will", "should", "about", "into", "they", "them", "been", "just", "also", "then", "than", "what", "when", "where", "your"]);

    for (const seg of segs) {
      const t = seg.text.trim();
      const low = t.toLowerCase();
      if (t.endsWith("?") || /\b(should we|do we|could we|open question)\b/i.test(low)) {
        questions.push(t);
      }
      if (/\b(decided|decision|agreed|aligned|must run|we will keep)\b/i.test(low)) {
        decisions.push(t);
      }
      if (/\b(action item|todo|to-do|i will|i'll|let's ship|need to|verify|by friday|before)\b/i.test(low)) {
        actions.push({
          task: t.replace(/^(action item[^:]*:|todo:)/i, "").trim(),
          owner: "@" + (seg.speaker || "owner").toLowerCase().replace(/\s+/g, ""),
          due: /\bfriday\b/i.test(low) ? "Friday" : /\btoday|tonight\b/i.test(low) ? "Today" : "Upcoming",
          priority: /\btoday|tonight|ship|verify\b/i.test(low) ? "high" : "medium",
          done: false,
        });
      }
      for (const w of low.match(/[a-z0-9]{4,}/g) || []) {
        if (!stop.has(w)) wordFreq[w] = (wordFreq[w] || 0) + 1;
      }
    }

    const topics = Object.entries(wordFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([w]) => w);

    return {
      exec: texts.slice(0, 2).join(" ") || "Waiting for transcript audio...",
      decisions: decisions.length ? decisions : ["Captured local transcript — review starred highlights to finalize decisions."],
      actions: actions.length
        ? actions
        : [{ task: "Review transcript and assign follow-ups", owner: "@owner", due: "This week", priority: "medium", done: false }],
      questions: questions.length ? questions : ["No open questions detected in transcript."],
      topics: topics.length ? topics : ["meeting", "dilly-echo"],
    };
  }

  function buildObsidianMarkdown() {
    const prov = $("#echo-provider").selectedOptions[0]?.textContent || "Ollama";
    const totalDur = session.segments.length ? session.segments[session.segments.length - 1].end : elapsedSec;
    const tagYaml = session.topics.map((t) => `  - ${t}`).join("\n");
    const decisionsMd = session.summary.decisions.map((d) => `- ${d}`).join("\n");
    const actionsMd = session.summary.actions
      .map((a) => `- [${a.done ? "x" : " "}] ${a.task} (${a.owner} · due: ${a.due} · priority: ${a.priority})`)
      .join("\n");
    const questionsMd = session.summary.questions.map((q) => `- ${q}`).join("\n");
    const shown = session.segments.slice(0, visibleCount);
    const transMd = shown
      .map((s) => `> **[${fmtTime(s.start)}] ${s.speaker}${s.starred ? " ⭐" : ""}:** ${s.text}`)
      .join("\n>\n");

    return `---
type: meeting
tool: dilly-echo
provider: "${prov}"
date: 2026-12-23
duration: "${fmtTime(totalDur)}"
tags:
${tagYaml}
---

# ${session.title}

## Executive Summary
${session.summary.exec}

## Key Decisions
${decisionsMd}

## Action Items
${actionsMd}

## Open Questions
${questionsMd}

> [!note]- Timestamped Whisper Transcript (${shown.length} segments)
${transMd || "> *(No segments recorded yet)*"}
`;
  }

  function buildSrt() {
    const shown = session.segments.slice(0, visibleCount);
    return shown
      .map((s, idx) => `${idx + 1}\n${fmtSrtTime(s.start)} --> ${fmtSrtTime(s.end)}\n${s.speaker}: ${s.text}\n`)
      .join("\n");
  }

  function renderTranscript() {
    const q = ($("#transcript-filter").value || "").trim().toLowerCase();
    const shown = session.segments.slice(0, visibleCount).filter((s) => !q || s.text.toLowerCase().includes(q) || s.speaker.toLowerCase().includes(q));
    const list = $("#transcript-list");
    list.innerHTML = shown
      .map((s) => {
        const origIdx = session.segments.indexOf(s);
        return `<div class="seg-row ${s.starred ? "starred" : ""}">
          <span class="seg-time">${fmtTime(s.start)}</span>
          <div>
            <div class="seg-speaker">${escapeHtml(s.speaker)}</div>
            <div class="seg-text">${escapeHtml(s.text)}</div>
          </div>
          <button type="button" class="seg-star" data-star="${origIdx}" title="Bookmark moment">${s.starred ? "★" : "☆"}</button>
        </div>`;
      })
      .join("");

    list.querySelectorAll(".seg-star").forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.star);
        if (session.segments[idx]) {
          session.segments[idx].starred = !session.segments[idx].starred;
          renderTranscript();
          renderMarkdown();
        }
      };
    });
    list.scrollTop = list.scrollHeight;
  }

  function renderSummary() {
    $("#session-title").textContent = session.title;
    $("#sum-exec").textContent = session.summary.exec;
    $("#sum-topics").innerHTML = session.topics.map((t) => `<span>#${escapeHtml(t)}</span>`).join("");

    const actionsEl = $("#sum-actions");
    actionsEl.innerHTML = session.summary.actions
      .map(
        (a, i) => `
      <label class="action-item ${a.done ? "done" : ""}">
        <input type="checkbox" data-act="${i}" ${a.done ? "checked" : ""} />
        <div class="ai-body">
          <div class="ai-task">${escapeHtml(a.task)}</div>
          <div class="ai-meta">
            <span class="ai-owner">${escapeHtml(a.owner)}</span>
            <span class="ai-due">Due: ${escapeHtml(a.due)}</span>
            <span class="ai-prio ${a.priority}">${escapeHtml(a.priority)}</span>
          </div>
        </div>
      </label>`
      )
      .join("");

    actionsEl.querySelectorAll("input[data-act]").forEach((cb) => {
      cb.onchange = () => {
        const idx = Number(cb.dataset.act);
        session.summary.actions[idx].done = cb.checked;
        renderSummary();
        renderMarkdown();
      };
    });

    $("#sum-decisions").innerHTML = session.summary.decisions.map((d) => `<li>${escapeHtml(d)}</li>`).join("");
    $("#sum-questions").innerHTML = session.summary.questions.map((q) => `<li>${escapeHtml(q)}</li>`).join("");
  }

  function renderMarkdown() {
    $("#obs-filename").textContent = `${session.slug}.md`;
    $("#md-preview").textContent = buildObsidianMarkdown();
  }

  function renderAll() {
    renderTranscript();
    renderSummary();
    renderMarkdown();
  }

  function stopMic() {
    if (recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
    }
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
      analyser = null;
    }
    $("#btn-live-mic").classList.remove("recording");
    $("#btn-live-mic").textContent = "🎙 Use Browser Mic";
  }

  function stopPlayback() {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
    stopMic();
    playing = false;
    paused = false;
    $("#btn-play-rec").disabled = false;
    $("#btn-pause-rec").disabled = true;
    $("#btn-bookmark").disabled = true;
    $("#btn-finish").disabled = true;
  }

  function loadPreset(key) {
    stopPlayback();
    currentPresetKey = key;
    session = clonePreset(key);
    visibleCount = session.segments.length;
    elapsedSec = session.segments[session.segments.length - 1]?.end || 0;
    $("#rec-timer").textContent = fmtTime(elapsedSec);
    $("#rec-dot").className = "rec-dot done";
    $("#rec-state").textContent = "Transcribed & summarized (press Start to replay live)";
    renderAll();
  }

  function startReplay() {
    stopPlayback();
    session = clonePreset(currentPresetKey);
    visibleCount = 0;
    elapsedSec = 0;
    playing = true;
    paused = false;
    $("#rec-dot").className = "rec-dot live";
    $("#rec-state").textContent = "Recording & transcribing locally via Whisper...";
    $("#btn-play-rec").disabled = true;
    $("#btn-pause-rec").disabled = false;
    $("#btn-pause-rec").textContent = "Pause";
    $("#btn-bookmark").disabled = false;
    $("#btn-finish").disabled = false;
    renderAll();

    let nextIdx = 0;
    simTimer = setInterval(() => {
      if (paused) return;
      elapsedSec += 0.25;
      $("#rec-timer").textContent = fmtTime(elapsedSec);
      // Stream each segment smoothly every ~1.8 seconds so users don't wait 45 seconds
      const targetIdx = Math.min(session.segments.length, Math.floor(elapsedSec / 1.8) + 1);
      if (targetIdx > nextIdx) {
        nextIdx = targetIdx;
        visibleCount = nextIdx;
        renderTranscript();
        renderMarkdown();
      }
      if (nextIdx >= session.segments.length) {
        finishSession();
      }
    }, 250);
  }

  function finishSession() {
    const prov = $("#echo-provider").selectedOptions[0]?.textContent || "Ollama";
    visibleCount = session.segments.length;
    stopPlayback();
    $("#rec-dot").className = "rec-dot done";
    $("#rec-state").textContent = `Done · Summarized via ${prov}`;
    renderAll();
  }

  // Real browser microphone capture (Web Audio waveform + optional Web Speech API transcription)
  async function toggleBrowserMic() {
    if (micStream) {
      finishSession();
      return;
    }
    stopPlayback();
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      $("#rec-state").textContent = "Mic permission denied or unavailable — use Live Replay or Paste Transcript.";
      return;
    }
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(micStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);

    session = {
      title: "Live Browser Microphone Session",
      slug: "2026-12-23-live-voice-note",
      topics: ["live-mic", "voice-memo"],
      segments: [],
      summary: {
        exec: "Listening live through your browser microphone...",
        decisions: ["Speak naturally — ECHO extracts decisions, tasks, and open questions when you stop."],
        actions: [],
        questions: [],
      },
    };
    visibleCount = 0;
    elapsedSec = 0;
    playing = true;
    paused = false;
    $("#btn-live-mic").classList.add("recording");
    $("#btn-live-mic").textContent = "⏹ Stop Mic";
    $("#rec-dot").className = "rec-dot live";
    $("#rec-state").textContent = "Mic live (100% in-browser) — speak now...";
    $("#btn-play-rec").disabled = true;
    $("#btn-bookmark").disabled = false;
    $("#btn-finish").disabled = false;
    renderAll();

    simTimer = setInterval(() => {
      elapsedSec += 0.25;
      $("#rec-timer").textContent = fmtTime(elapsedSec);
    }, 250);

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = "en-US";
      recognition.onresult = (evt) => {
        const res = evt.results[evt.results.length - 1];
        if (!res || !res[0]) return;
        const text = res[0].transcript.trim();
        if (!text) return;
        const start = Math.max(0, Math.floor(elapsedSec) - 3);
        session.segments.push({ start, end: Math.floor(elapsedSec) + 1, speaker: "You", text, starred: false });
        visibleCount = session.segments.length;
        const ext = summarizeTranscript(session.title, session.segments);
        session.topics = ext.topics;
        session.summary = ext;
        renderAll();
      };
      try { recognition.start(); } catch {}
    } else {
      session.segments.push({
        start: 0,
        end: 3,
        speaker: "ECHO",
        text: "Live audio waveform active! This browser does not expose Web Speech API — download the Dilly ECHO desktop app for 100% offline faster-whisper transcription.",
        starred: false,
      });
      visibleCount = 1;
      renderAll();
    }
  }

  // Animated Waveform Canvas
  const canvas = $("#waveform");
  const ctx = canvas.getContext("2d");
  const freqData = new Uint8Array(64);
  function drawWave() {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const bars = 64;
    const gap = 3;
    const barW = (w - gap * (bars - 1)) / bars;

    if (analyser && playing && !paused) {
      analyser.getByteFrequencyData(freqData);
    }

    for (let i = 0; i < bars; i++) {
      let amp = 0.08;
      if (analyser && playing && !paused) {
        amp = Math.max(0.08, freqData[i % freqData.length] / 255);
      } else if (playing && !paused) {
        const env = Math.sin((i / bars) * Math.PI);
        amp = 0.14 + env * (0.38 + 0.38 * Math.abs(Math.sin(wavePhase * 1.4 + i * 0.34) * Math.cos(wavePhase * 0.7 - i * 0.17)));
      } else {
        amp = 0.07 + 0.04 * Math.sin(wavePhase * 0.5 + i * 0.28);
      }
      const bh = Math.max(5, amp * (h - 14));
      const x = i * (barW + gap);
      const y = (h - bh) / 2;
      const grad = ctx.createLinearGradient(0, y, 0, y + bh);
      grad.addColorStop(0, playing && !paused ? "#d8b4fe" : "#6b21a8");
      grad.addColorStop(0.5, playing && !paused ? "#a855f7" : "#4c1d95");
      grad.addColorStop(1, playing && !paused ? "#ff483a" : "#312e81");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, bh, 3);
      ctx.fill();
    }
    wavePhase += 0.09;
    requestAnimationFrame(drawWave);
  }
  drawWave();

  // Event Wiring
  document.querySelectorAll(".preset-btn[data-preset]").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".preset-btn[data-preset]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      loadPreset(btn.dataset.preset);
    };
  });

  $("#btn-play-rec").onclick = startReplay;
  $("#btn-pause-rec").onclick = () => {
    paused = !paused;
    $("#btn-pause-rec").textContent = paused ? "Resume" : "Pause";
    $("#rec-state").textContent = paused ? "Paused" : "Recording & transcribing locally via Whisper...";
  };
  $("#btn-bookmark").onclick = () => {
    const idx = Math.max(0, visibleCount - 1);
    if (session.segments[idx]) {
      session.segments[idx].starred = true;
      renderTranscript();
      renderMarkdown();
    }
  };
  $("#btn-finish").onclick = finishSession;
  $("#btn-live-mic").onclick = toggleBrowserMic;

  $("#btn-custom-toggle").onclick = () => {
    $("#custom-drawer").hidden = !$("#custom-drawer").hidden;
  };
  $("#btn-custom-close").onclick = () => {
    $("#custom-drawer").hidden = true;
  };
  $("#custom-drawer").addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = $("#custom-text").value.trim();
    if (!raw) return;
    stopPlayback();
    const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
    const segs = lines.map((line, i) => {
      const m = line.match(/^([^:]{1,24}):\s*(.+)$/);
      return {
        start: i * 6,
        end: (i + 1) * 6,
        speaker: m ? m[1].trim() : "Speaker",
        text: m ? m[2].trim() : line,
        starred: false,
      };
    });
    const ext = summarizeTranscript("Custom Transcript Session", segs);
    session = {
      title: "Custom Transcript Session",
      slug: "2026-12-23-custom-transcript",
      topics: ext.topics,
      segments: segs,
      summary: ext,
    };
    visibleCount = segs.length;
    elapsedSec = segs.length * 6;
    $("#rec-timer").textContent = fmtTime(elapsedSec);
    $("#rec-dot").className = "rec-dot done";
    $("#rec-state").textContent = `Extracted ${ext.actions.length} action item(s) & Obsidian note`;
    $("#custom-drawer").hidden = true;
    renderAll();
  });

  $("#transcript-filter").addEventListener("input", renderTranscript);
  $("#echo-provider").addEventListener("change", () => {
    renderMarkdown();
  });

  document.querySelectorAll(".itab").forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll(".itab").forEach((b) => b.classList.toggle("active", b === btn));
      $("#pane-summary").hidden = activeTab !== "summary";
      $("#pane-obsidian").hidden = activeTab !== "obsidian";
      $("#pane-vault").hidden = activeTab !== "vault";
    };
  });

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  $("#btn-copy-md").onclick = () => {
    navigator.clipboard?.writeText(buildObsidianMarkdown()).then(() => {
      const btn = $("#btn-copy-md");
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Copy Markdown"), 1400);
    });
  };
  $("#btn-dl-md").onclick = () => downloadFile(`${session.slug}.md`, buildObsidianMarkdown(), "text/markdown;charset=utf-8");
  $("#btn-dl-srt").onclick = () => downloadFile(`${session.slug}.srt`, buildSrt(), "text/plain;charset=utf-8");

  $("#btn-sim-sync").onclick = () => {
    const chunks = Math.max(2, Math.ceil(session.segments.length / 2));
    $("#bridge-status").textContent =
      `✓ Exported ~/Vault/Meetings/${session.slug}.md → Dilly VAULT indexed ${chunks} chunks (FTS5 + local vector embeddings) in 0.06s`;
  };

  // Copy installer commands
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

  loadPreset("launch");
})();
