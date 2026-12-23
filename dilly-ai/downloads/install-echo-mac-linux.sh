#!/usr/bin/env bash
set -euo pipefail

# Dilly AI 2.0 — ECHO (v0.1.0) one-click installer for macOS & Linux
APP_DIR="${ECHO_HOME:-$HOME/.dilly-ai/echo}"
REPO_URL="https://github.com/the-real-dilly/dilly-echo.git"
WHEEL_URL="https://dillion.dillonmay.com/dilly-ai/downloads/dilly_echo-0.1.0-py3-none-any.whl"
WITH_VOICE="${ECHO_VOICE:-1}"

echo "=================================================="
echo "  DILLY AI 2.0 — ECHO (v0.1.0) Installer"
echo "  Offline Voice Recorder, Transcriber & Studio"
echo "=================================================="

PYTHON_BIN="$(command -v python3 || true)"
if [[ -z "$PYTHON_BIN" ]]; then
  echo "Error: Python 3.10+ is required. Install Python 3 from https://python.org and re-run."
  exit 1
fi

mkdir -p "$APP_DIR"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "[1/3] Creating virtual environment in $APP_DIR/.venv ..."
"$PYTHON_BIN" -m venv "$APP_DIR/.venv"
PIP="$APP_DIR/.venv/bin/pip"
"$PIP" install --upgrade pip >/dev/null

echo "[2/3] Installing Dilly AI 2.0 — ECHO ..."
LOCAL_WHEEL="$(find "$SCRIPT_DIR" -maxdepth 2 -name 'dilly_echo-*.whl' 2>/dev/null | head -n 1 || true)"
if [[ -n "$LOCAL_WHEEL" ]]; then
  if [[ "$WITH_VOICE" == "1" ]]; then
    "$PIP" install "${LOCAL_WHEEL}[voice]" || "$PIP" install "$LOCAL_WHEEL"
  else
    "$PIP" install "$LOCAL_WHEEL"
  fi
elif [[ -f "$SCRIPT_DIR/pyproject.toml" ]]; then
  if [[ "$WITH_VOICE" == "1" ]]; then
    "$PIP" install "$SCRIPT_DIR[voice]" || "$PIP" install "$SCRIPT_DIR"
  else
    "$PIP" install "$SCRIPT_DIR"
  fi
else
  if [[ "$WITH_VOICE" == "1" ]]; then
    "$PIP" install "${WHEEL_URL}" faster-whisper sounddevice numpy || "$PIP" install "${WHEEL_URL}"
  else
    "$PIP" install "${WHEEL_URL}"
  fi
fi

mkdir -p "$HOME/.local/bin"
ln -sf "$APP_DIR/.venv/bin/dilly-echo" "$HOME/.local/bin/dilly-echo"
ln -sf "$APP_DIR/.venv/bin/echo-ai" "$HOME/.local/bin/echo-ai"

echo "[3/3] Verifying installation ..."
"$APP_DIR/.venv/bin/dilly-echo" --version

echo ""
echo "Installed Dilly AI 2.0 — ECHO!"
echo ""
echo "Launch Local Studio Web UI (http://127.0.0.1:8766):"
echo "  $APP_DIR/.venv/bin/dilly-echo ui --open"
echo ""
echo "Import & summarize with Ollama (default):"
echo "  ollama pull qwen3:8b"
echo "  $APP_DIR/.venv/bin/dilly-echo import meeting.txt --summarize"
echo ""
echo "Use a coding CLI (OpenAI Codex, Devin, Gemini, Claude Code, or Custom CLI):"
echo "  $APP_DIR/.venv/bin/dilly-echo import meeting.txt --summarize --provider codex"
echo "  $APP_DIR/.venv/bin/dilly-echo import meeting.txt --summarize --provider devin"
echo "  $APP_DIR/.venv/bin/dilly-echo import meeting.txt --summarize --provider gemini"
echo "  $APP_DIR/.venv/bin/dilly-echo import meeting.txt --summarize --provider claude"
echo ""
echo "Tip: add \$HOME/.local/bin to your PATH to run 'dilly-echo' or 'echo-ai' from anywhere."
echo "Repo: $REPO_URL"
