#!/usr/bin/env bash
set -euo pipefail

# Dilly AI 2.0 — VAULT one-click installer for macOS & Linux
APP_DIR="${VAULT_HOME:-$HOME/.dilly-ai/vault}"
REPO_URL="https://github.com/the-real-dilly/dilly-vault.git"
WHEEL_URL="https://dillion.dillonmay.com/dilly-ai/downloads/dilly_vault-0.1.0-py3-none-any.whl"
WITH_PDF="${VAULT_PDF:-1}"

echo "=================================================="
echo "  DILLY AI 2.0 — VAULT (v0.1.0) Installer"
echo "  Local-First Hybrid RAG Knowledge Vault"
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

echo "[2/3] Installing Dilly AI 2.0 — VAULT ..."
LOCAL_WHEEL="$(find "$SCRIPT_DIR" -maxdepth 2 -name 'dilly_vault-*.whl' 2>/dev/null | head -n 1 || true)"
if [[ -n "$LOCAL_WHEEL" ]]; then
  if [[ "$WITH_PDF" == "1" ]]; then
    "$PIP" install "${LOCAL_WHEEL}[pdf]" || "$PIP" install "$LOCAL_WHEEL"
  else
    "$PIP" install "$LOCAL_WHEEL"
  fi
elif [[ -f "$SCRIPT_DIR/pyproject.toml" ]]; then
  if [[ "$WITH_PDF" == "1" ]]; then
    "$PIP" install "$SCRIPT_DIR[pdf]" || "$PIP" install "$SCRIPT_DIR"
  else
    "$PIP" install "$SCRIPT_DIR"
  fi
elif [[ -f "$SCRIPT_DIR/../pyproject.toml" ]]; then
  if [[ "$WITH_PDF" == "1" ]]; then
    "$PIP" install "$SCRIPT_DIR/..[pdf]" || "$PIP" install "$SCRIPT_DIR/.."
  else
    "$PIP" install "$SCRIPT_DIR/.."
  fi
else
  if [[ "$WITH_PDF" == "1" ]]; then
    "$PIP" install "${WHEEL_URL}" pypdf || "$PIP" install "${WHEEL_URL}"
  else
    "$PIP" install "${WHEEL_URL}"
  fi
fi

mkdir -p "$HOME/.local/bin"
ln -sf "$APP_DIR/.venv/bin/dilly-vault" "$HOME/.local/bin/dilly-vault"
ln -sf "$APP_DIR/.venv/bin/vault" "$HOME/.local/bin/vault"

echo "[3/3] Verifying installation ..."
"$APP_DIR/.venv/bin/dilly-vault" --version

echo ""
echo "Installed Dilly AI 2.0 — VAULT!"
echo ""
echo "Quickstart (Ollama default):"
echo "  ollama pull nomic-embed-text && ollama pull qwen3:8b"
echo "  $APP_DIR/.venv/bin/vault index ~/Documents"
echo "  $APP_DIR/.venv/bin/vault ask \"Summarize our architecture decisions\""
echo "  $APP_DIR/.venv/bin/vault ui"
echo ""
echo "Use with coding CLIs (OpenAI Codex, Devin, Gemini, Claude Code, or Custom CLI):"
echo "  $APP_DIR/.venv/bin/vault ask \"How does auth work?\" --provider codex"
echo "  $APP_DIR/.venv/bin/vault ask \"How does auth work?\" --provider devin"
echo "  $APP_DIR/.venv/bin/vault ask \"How does auth work?\" --provider gemini"
echo "  $APP_DIR/.venv/bin/vault ask \"How does auth work?\" --provider claude"
echo ""
echo "Source repository: $REPO_URL"
echo "Tip: add \$HOME/.local/bin to your PATH to run 'dilly-vault' or 'vault' from anywhere."
