"use strict";
(() => {
  const $ = (s) => document.querySelector(s);

  const INITIAL_DOCS = [
    {
      id: "doc-1",
      kind: "screenshot",
      title: "Ollama Vision Benchmarks 2026 (Windows 11 Screen Capture)",
      path: "~/Pictures/Screenshots/Tuesday_2026-12-22_14-18_vision_bench.png",
      lines: "OCR Region 1–4",
      date: "Tuesday · Dec 22, 2026",
      tags: ["screenshot", "ocr", "qwen3-vl", "benchmarks", "tuesday", "chart"],
      content:
        "[Vision OCR via qwen3-vl:8b — Captured Tuesday 2:18 PM in Microsoft Edge]\n" +
        "Chart Title: Top Local Ollama Vision Models for Desktop Agents (2026)\n" +
        "- qwen3-vl:8b  | 6.2 GB pull  | 8–12 GB VRAM | 94.2% GUI grounding | Best all-around default\n" +
        "- gemma4:e4b   | 6.6 GB pull  | 8 GB VRAM    | 90.8% GUI grounding | Fast low-latency multimodal\n" +
        "- qwen3.8:27b  | 18.0 GB pull | 24 GB+ VRAM  | 97.4% GUI grounding | Flagship OCR & complex forms",
    },
    {
      id: "doc-2",
      kind: "meeting",
      title: "STRATOS + VAULT + ECHO Launch Sync (from Dilly ECHO)",
      path: "~/Vault/Meetings/2026-12-22-stratos-launch-sync.md",
      lines: "Lines 1–38",
      date: "Dec 22, 2026",
      tags: ["echo", "meeting", "decisions", "action-items", "obsidian"],
      content:
        "Executive Summary: Team finalized the Dilly AI 2.0 desktop suite launch plan combining STRATOS, VAULT, and ECHO.\n" +
        "Key Decisions:\n" +
        "1. Keep 100% of search indices, audio recordings, and screen captures strictly on-device.\n" +
        "2. Connect ECHO directly to VAULT's watched Obsidian folder so voice notes become searchable in <2s.\n" +
        "Action Items:\n" +
        "- [ ] @dillon Ship VAULT v0.1.0 hybrid FTS5 + vector search engine\n" +
        "- [ ] @dillon Add Windows 11 PowerShell one-click installers for VAULT and ECHO",
    },
    {
      id: "doc-3",
      kind: "code",
      title: "PrivacyShield — Blocked Globs & Token Redactor",
      path: "~/Projects/dilly-vault/src/dilly_vault/privacy.py",
      lines: "Lines 18–74",
      date: "Dec 23, 2026",
      tags: ["code", "python", "privacy", "security", "secrets"],
      content:
        "BLOCKED_GLOBS = ['.env', '.env.*', '*.pem', '*.key', 'id_rsa', '*credentials*', '.git/*']\n" +
        "BLOCKED_APPS = ['1Password', 'Bitwarden', 'KeePassXC', 'Keychain Access', 'Private Browsing']\n\n" +
        "def redact_secrets(text: str) -> tuple[str, int]:\n" +
        "    # Scrubs OpenAI/Anthropic/GitHub/Bearer keys before SQLite indexing or LLM RAG prompts.\n" +
        "    return SECRET_PATTERN.sub('[REDACTED_SECRET]', text)",
    },
    {
      id: "doc-4",
      kind: "pdf",
      title: "Q4 Workstation & Local GPU VRAM Budget Report",
      path: "~/Documents/Reports/Q4_Hardware_Budget_2026.pdf",
      lines: "Page 4 · Section 2.3",
      date: "Dec 18, 2026",
      tags: ["pdf", "budget", "gpu", "rtx-4070", "vram"],
      content:
        "Workstation GPU Sizing for Local Ollama + Whisper Inference:\n" +
        "- RTX 4070 Ti Super (16 GB VRAM) runs qwen3-vl:8b + nomic-embed-text + faster-whisper base.en concurrently with 4.1 GB headroom.\n" +
        "- Approved Q4 hardware budget: $1,850 per developer workstation ($14,800 total across 8 seats).\n" +
        "- Cloud inference savings estimated at $940/month after migrating to local Ollama.",
    },
    {
      id: "doc-5",
      kind: "code",
      title: "VaultStore — Hybrid FTS5 BM25 + Vector RRF Engine",
      path: "~/Projects/dilly-vault/src/dilly_vault/store.py",
      lines: "Lines 142–210",
      date: "Dec 23, 2026",
      tags: ["code", "sqlite", "fts5", "embeddings", "rrf"],
      content:
        "def search(self, query: str, kind: str | None = None, limit: int = 10) -> list[SearchHit]:\n" +
        "    # Step 1: SQLite FTS5 BM25 lexical recall\n" +
        "    # Step 2: Cosine similarity over local Ollama or offline 256-dim vectors\n" +
        "    # Step 3: Reciprocal Rank Fusion: rrf = 1/(60 + rank_bm25) + 1/(60 + rank_vec)\n" +
        "    # Incremental SHA-256 hashing skips unchanged files during vault watch.",
    },
    {
      id: "doc-6",
      kind: "screenshot",
      title: "Dilly Atlas Production Latency Dashboard",
      path: "~/Pictures/Screenshots/Monday_2026-12-21_09-44_atlas_p99.png",
      lines: "OCR Region 1–3",
      date: "Monday · Dec 21, 2026",
      tags: ["screenshot", "atlas", "latency", "ops"],
      content:
        "[Vision OCR via qwen3-vl:8b — Captured Monday 9:44 AM]\n" +
        "Service: edge-gateway-us-east | p50: 14ms | p99: 412ms (spike resolved after connection pool bump from 32 to 96).\n" +
        "Handoff note: Keep replica pool at 96 through holiday traffic peak.",
    },
    {
      id: "doc-7",
      kind: "note",
      title: "Local Coding CLI Setup Notes (Ollama, Codex, Devin, Gemini, Claude)",
      path: "~/Notes/local_cli_setup.md",
      lines: "Lines 1–28",
      date: "Dec 20, 2026",
      tags: ["notes", "ollama", "codex", "devin", "gemini", "claude"],
      content:
        "# Dilly AI 2.0 Backends Quick Reference\n" +
        "- Ollama local: ollama pull qwen3-vl:8b && ollama pull nomic-embed-text\n" +
        "- OpenAI Codex CLI: codex login -> --provider openai\n" +
        "- Devin CLI: devin auth login -> --provider devin\n" +
        "- Google Gemini CLI: gemini -> --provider gemini\n" +
        "- Anthropic Claude Code: claude login -> --provider anthropic",
    },
    {
      id: "doc-8",
      kind: "pdf",
      title: "STRATOS Safety Architecture & Double-Esc Interrupt Spec",
      path: "~/Documents/Specs/STRATOS_Safety_Spec_v0.2.pdf",
      lines: "Page 2 · Safety Guards",
      date: "Dec 19, 2026",
      tags: ["pdf", "stratos", "safety", "privacy", "approval-gate"],
      content:
        "Every desktop action passes through Risk Classification before execution:\n" +
        "1. Risky Action Review Gate pauses external sends, deletes, payments, and destructive shell commands.\n" +
        "2. Human Takeover yields immediately when mouse or keyboard input is detected.\n" +
        "3. Double-Esc within 1.0s triggers an instant hard stop.",
    },
  ];

  const BLOCKED_NAME_RE = /(^|[\\/])(\.env(\..+)?|id_rsa|id_ed25519|.*\.(pem|key|p12|pfx)|.*credentials.*|1password.*|bitwarden.*|keepass.*)$/i;
  const SECRET_PATTERNS = [
    /\bsk-[A-Za-z0-9_-]{12,}\b/g,
    /\bghp_[A-Za-z0-9]{16,}\b/g,
    /\bAIza[0-9A-Za-z_-]{20,}\b/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /(?:api[_-]?key|token|password|secret)\s*[:=]\s*["']?[A-Za-z0-9._-]{8,}["']?/gi,
  ];

  const PROVIDER_LABELS = {
    ollama: "Ollama · qwen3:8b + nomic-embed-text",
    openai: "OpenAI Codex CLI · gpt-5.4",
    devin: "Devin CLI · opus (ACP)",
    gemini: "Gemini CLI · 2.5-pro",
    anthropic: "Claude Code · sonnet",
  };

  let docs = INITIAL_DOCS.map((d) => ({ ...d }));
  let activeKind = "all";
  let mode = "hybrid";
  let selectedId = null;
  let blockedCount = 0;
  let redactedCount = 0;

  // Deterministic 128-dim character & word n-gram semantic vector (mirrors dilly-vault's offline fallback!)
  function tokenize(text) {
    return (text.toLowerCase().match(/[a-z0-9][a-z0-9._-]{1,}/g) || []);
  }

  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function embedText(text) {
    const dim = 128;
    const vec = new Float32Array(dim);
    const toks = tokenize(text);
    for (const tok of toks) {
      vec[hashStr(tok) % dim] += 1.8;
      // Character trigrams give fuzzy/morphological semantic similarity ("chart" <-> "charts", "benchmark" <-> "benchmarks")
      if (tok.length >= 4) {
        for (let i = 0; i <= tok.length - 3; i++) {
          vec[hashStr("g:" + tok.slice(i, i + 3)) % dim] += 0.45;
        }
      }
    }
    let norm = 0;
    for (let i = 0; i < dim; i++) norm += vec[i] * vec[i];
    norm = Math.sqrt(norm) || 1;
    for (let i = 0; i < dim; i++) vec[i] /= norm;
    return vec;
  }

  function cosine(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return Math.max(0, Math.min(1, s));
  }

  function indexDoc(doc) {
    const full = `${doc.title}\n${doc.path}\n${(doc.tags || []).join(" ")}\n${doc.content}`;
    doc._tokens = tokenize(full);
    doc._vec = embedText(full);
    return doc;
  }

  docs.forEach(indexDoc);

  function hybridSearch(query, kindFilter) {
    const pool = kindFilter === "all" ? docs : docs.filter((d) => d.kind === kindFilter);
    const q = query.trim();
    if (!q) {
      return pool.map((d) => ({ doc: d, bm25: 0.5, vec: 0.5, rrf: 0.5 }));
    }

    const qToks = tokenize(q);
    const qVec = embedText(q);
    const avgLen = pool.reduce((a, d) => a + d._tokens.length, 0) / Math.max(1, pool.length);

    const scored = pool.map((doc) => {
      // BM25 lexical score
      let bm25Raw = 0;
      const freq = Object.create(null);
      for (const t of doc._tokens) freq[t] = (freq[t] || 0) + 1;
      for (const qt of qToks) {
        const tf = freq[qt] || 0;
        if (tf > 0) {
          const df = pool.filter((d) => d._tokens.includes(qt)).length;
          const idf = Math.log(1 + (pool.length - df + 0.5) / (df + 0.5));
          bm25Raw += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (doc._tokens.length / Math.max(1, avgLen)))));
        }
      }
      const vec = cosine(qVec, doc._vec);
      return { doc, bm25Raw, vec };
    });

    const maxBm25 = Math.max(0.001, ...scored.map((s) => s.bm25Raw));
    const byBm25 = [...scored].sort((a, b) => b.bm25Raw - a.bm25Raw);
    const byVec = [...scored].sort((a, b) => b.vec - a.vec);

    const rankB = new Map(byBm25.map((s, i) => [s.doc.id, i + 1]));
    const rankV = new Map(byVec.map((s, i) => [s.doc.id, i + 1]));

    return scored
      .map((s) => {
        const bm25 = Math.min(1, s.bm25Raw / maxBm25);
        const rrfRaw = 1 / (30 + rankB.get(s.doc.id)) + 1 / (30 + rankV.get(s.doc.id));
        const rrf = Math.min(1, rrfRaw * 16.5 * (0.45 + 0.55 * Math.max(bm25, s.vec)));
        return { doc: s.doc, bm25, vec: s.vec, rrf };
      })
      .filter((r) => r.bm25 > 0.04 || r.vec > 0.14)
      .sort((a, b) => b.rrf - a.rrf);
  }

  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function highlightSnippet(text, query) {
    const clean = text.replace(/\n+/g, " ").slice(0, 170) + (text.length > 170 ? "…" : "");
    let html = escapeHtml(clean);
    const toks = [...new Set(tokenize(query).filter((t) => t.length >= 3))];
    for (const t of toks.slice(0, 6)) {
      const re = new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
      html = html.replace(re, "<mark>$1</mark>");
    }
    return html;
  }

  function updateCounts() {
    const kinds = ["screenshot", "code", "pdf", "meeting", "note"];
    $("#cnt-all").textContent = String(docs.length);
    for (const k of kinds) {
      $("#cnt-" + k).textContent = String(docs.filter((d) => d.kind === k).length);
    }
  }

  function renderInspector(hit) {
    if (!hit) {
      $("#insp-title").textContent = "No matching memory";
      $("#insp-kind").textContent = "—";
      $("#insp-path").textContent = "Try a broader query or drop a new local file on the left.";
      $("#insp-scores").innerHTML = "";
      $("#insp-content").textContent = "";
      $("#insp-tags").innerHTML = "";
      return;
    }
    const { doc, bm25, vec, rrf } = hit;
    selectedId = doc.id;
    $("#insp-title").textContent = doc.title;
    $("#insp-kind").textContent = `${doc.kind.toUpperCase()} · ${doc.date}`;
    $("#insp-path").textContent = `${doc.path} (${doc.lines})`;
    $("#insp-scores").innerHTML = [
      ["RRF Hybrid", rrf],
      ["FTS5 BM25", bm25],
      ["Vector Cosine", vec],
    ]
      .map(
        ([lbl, val]) =>
          `<div class="score-pill"><small>${lbl}</small><b>${(val * 100).toFixed(1)}%</b><div class="score-bar-track"><div class="score-bar-fill" style="width:${Math.round(val * 100)}%"></div></div></div>`
      )
      .join("");
    $("#insp-content").textContent = doc.content;
    $("#insp-tags").innerHTML = (doc.tags || []).map((t) => `<span>#${escapeHtml(t)}</span>`).join("");

    document.querySelectorAll(".hit-card").forEach((el) => {
      el.classList.toggle("active", el.dataset.id === doc.id);
    });
  }

  function renderRag(query, hits) {
    const card = $("#rag-card");
    if (mode !== "ask") {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const prov = $("#vault-provider").value;
    $("#rag-meta").textContent = PROVIDER_LABELS[prov] || PROVIDER_LABELS.ollama;
    $("#rag-latency").textContent = `0.0${4 + Math.min(5, hits.length)}s · ${Math.min(3, hits.length)} grounded sources`;

    if (!hits.length) {
      $("#rag-body").textContent = `No local files matched "${query}". Index a folder or drop a note on the left to ground answers.`;
      $("#rag-citations").innerHTML = "";
      return;
    }

    const top = hits.slice(0, 3);
    const lines = top.map((h, i) => {
      const firstMeaningful = h.doc.content
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("[Vision OCR"))
        .slice(0, 2)
        .join(" ");
      return `<strong>[${i + 1}] ${escapeHtml(h.doc.title)}:</strong> ${escapeHtml(firstMeaningful)}`;
    });

    $("#rag-body").innerHTML =
      `<p style="margin:0 0 8px">Based on your local VAULT index for <em>“${escapeHtml(query)}”</em>:</p>` +
      lines.map((l) => `<p style="margin:0 0 6px">${l}</p>`).join("");

    $("#rag-citations").innerHTML = top
      .map(
        (h, i) =>
          `<button type="button" class="cite-pill" data-cite="${h.doc.id}">[${i + 1}] ${escapeHtml(h.doc.path.split("/").pop())} · ${escapeHtml(h.doc.lines)}</button>`
      )
      .join("");

    $("#rag-citations")
      .querySelectorAll(".cite-pill")
      .forEach((btn) => {
        btn.onclick = () => {
          const found = hits.find((h) => h.doc.id === btn.dataset.cite);
          if (found) renderInspector(found);
        };
      });
  }

  function runSearch() {
    const query = $("#vault-query").value;
    const hits = hybridSearch(query, activeKind);
    $("#results-count").textContent = `${hits.length} match${hits.length === 1 ? "" : "es"}`;

    const list = $("#results-list");
    list.innerHTML = hits
      .map(
        (h) => `
      <button type="button" class="hit-card ${h.doc.id === selectedId ? "active" : ""}" data-id="${h.doc.id}">
        <div class="hit-top">
          <span class="hit-kind ${h.doc.kind}">${h.doc.kind}</span>
          <span class="hit-score">RRF ${(h.rrf * 100).toFixed(0)}%</span>
        </div>
        <div class="hit-title">${escapeHtml(h.doc.title)}</div>
        <div class="hit-path">${escapeHtml(h.doc.path)} · ${escapeHtml(h.doc.lines)}</div>
        <div class="hit-snippet">${highlightSnippet(h.doc.content, query)}</div>
      </button>`
      )
      .join("");

    list.querySelectorAll(".hit-card").forEach((el) => {
      el.onclick = () => {
        const hit = hits.find((h) => h.doc.id === el.dataset.id);
        if (hit) renderInspector(hit);
      };
    });

    const active = hits.find((h) => h.doc.id === selectedId) || hits[0] || null;
    renderInspector(active);
    renderRag(query, hits);
  }

  function ingestLocalItem(filename, rawText) {
    const cleanName = (filename || "quick_note.md").trim();
    if (BLOCKED_NAME_RE.test(cleanName)) {
      blockedCount++;
      $("#shield-log").textContent = `🛡 BLOCKED "${cleanName}" — matched Privacy Shield ignore pattern (${blockedCount} blocked, ${redactedCount} redacted)`;
      return false;
    }

    let safeText = rawText;
    let foundSecrets = 0;
    for (const pat of SECRET_PATTERNS) {
      safeText = safeText.replace(pat, () => {
        foundSecrets++;
        return "[REDACTED_BY_VAULT_SHIELD]";
      });
    }
    if (foundSecrets > 0) {
      redactedCount += foundSecrets;
      $("#shield-log").textContent = `🛡 Indexed "${cleanName}" with ${foundSecrets} secret(s) auto-redacted (${blockedCount} blocked, ${redactedCount} redacted)`;
    } else {
      $("#shield-log").textContent = `✓ Indexed "${cleanName}" locally (${blockedCount} blocked, ${redactedCount} redacted)`;
    }

    const ext = cleanName.split(".").pop().toLowerCase();
    const kind = ["py", "js", "ts", "json", "html", "css", "yml", "yaml"].includes(ext) ? "code" : "note";
    const newDoc = indexDoc({
      id: "user-" + Date.now(),
      kind,
      title: cleanName,
      path: `~/LocalDrop/${cleanName}`,
      lines: `Lines 1–${safeText.split("\n").length}`,
      date: "Just now (Browser RAM)",
      tags: ["user-indexed", kind, "local"],
      content: safeText,
    });

    docs.unshift(newDoc);
    selectedId = newDoc.id;
    updateCounts();
    activeKind = "all";
    document.querySelectorAll(".kind-btn").forEach((b) => b.classList.toggle("active", b.dataset.kind === "all"));
    runSearch();
    return true;
  }

  // Event wiring
  $("#search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch();
  });

  $("#vault-query").addEventListener("input", () => {
    if (mode === "hybrid") runSearch();
  });

  document.querySelectorAll(".kind-btn").forEach((btn) => {
    btn.onclick = () => {
      activeKind = btn.dataset.kind;
      document.querySelectorAll(".kind-btn").forEach((b) => b.classList.toggle("active", b === btn));
      runSearch();
    };
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.onclick = () => {
      mode = btn.dataset.mode;
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b === btn));
      $("#search-submit").textContent = mode === "ask" ? "Ask Vault" : "Search";
      runSearch();
    };
  });

  $("#vault-provider").addEventListener("change", runSearch);

  document.querySelectorAll(".q-chip").forEach((chip) => {
    chip.onclick = () => {
      $("#vault-query").value = chip.dataset.q;
      mode = "ask";
      document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === "ask"));
      $("#search-submit").textContent = "Ask Vault";
      runSearch();
    };
  });

  // File drop & picker
  const dropZone = $("#drop-zone");
  const fileInput = $("#file-input");
  $("#btn-pick-file").onclick = () => fileInput.click();
  fileInput.onchange = () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    f.text().then((txt) => ingestLocalItem(f.name, txt));
    fileInput.value = "";
  };
  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    const f = e.dataTransfer?.files?.[0];
    if (f) f.text().then((txt) => ingestLocalItem(f.name, txt));
  });

  $("#quick-note-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("#note-title").value.trim() || "my_note.md";
    const body = $("#note-body").value.trim();
    if (!body && !BLOCKED_NAME_RE.test(title)) return;
    ingestLocalItem(title, body || "EMPTY");
    $("#note-title").value = "";
    $("#note-body").value = "";
  });

  $("#btn-test-shield").onclick = () => {
    ingestLocalItem(".env.production", "DATABASE_URL=postgres://secret");
    ingestLocalItem(
      "deploy_notes.md",
      "Deploy checklist: rotate key sk-proj-9a8b7c6d5e4f3g2h1i0j before release and verify Ollama health check."
    );
    $("#vault-query").value = "deploy checklist rotate key";
    runSearch();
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

  updateCounts();
  runSearch();
})();
