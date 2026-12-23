#!/usr/bin/env bash
set -euo pipefail

# Dilly AI 2.0 — Spend Plan (Dillarium) one-click installer for macOS & Linux
APP_DIR="${SPEND_PLAN_HOME:-$HOME/.dilly-ai/spend-plan}"
REPO_URL="https://github.com/the-real-dilly/spend-plan.git"
BUNDLE_URL="https://dillion.dillonmay.com/dilly-ai/downloads/dilly-ai-2.0-spend-plan-v0.1.0.zip"
WITH_AGENT="${SPEND_PLAN_AGENT:-0}"

echo "========================================================="
echo "  DILLY AI 2.0 — SPEND PLAN (Dillarium v0.1.0) Installer"
echo "  100% Local Rust Spending Dashboard & AI Analytics"
echo "========================================================="

mkdir -p "$APP_DIR/bin"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"

if [[ -f "$SCRIPT_DIR/dillarium-standalone.html" ]]; then
  cp "$SCRIPT_DIR/dillarium-standalone.html" "$APP_DIR/dillarium-standalone.html"
fi

if ! command -v git >/dev/null 2>&1 || ! command -v cargo >/dev/null 2>&1; then
  echo "Error: git and Rust (cargo) are required to compile the native binary."
  echo "Install Rust from https://rustup.rs and re-run."
  if [[ -f "$APP_DIR/dillarium-standalone.html" ]]; then
    echo "Standalone offline HTML dashboard is ready at: $APP_DIR/dillarium-standalone.html"
  else
    echo "You can also download the standalone bundle directly: $BUNDLE_URL"
  fi
  exit 1
fi

SRC_DIR="$APP_DIR/src"
echo "[1/4] Fetching Spend Plan (Dillarium) source..."
if [[ -d "$SRC_DIR/.git" ]]; then
  git -C "$SRC_DIR" pull --ff-only
else
  git clone --depth 1 "$REPO_URL" "$SRC_DIR"
fi

echo "[2/4] Preparing embedded React dashboard..."
mkdir -p "$SRC_DIR/frontend/dist"
if [[ -f "$APP_DIR/dillarium-standalone.html" ]]; then
  cp "$APP_DIR/dillarium-standalone.html" "$SRC_DIR/frontend/dist/index.html"
elif command -v npm >/dev/null 2>&1; then
  (cd "$SRC_DIR/frontend" && npm ci --no-audit --no-fund && npm run build)
  cp "$SRC_DIR/frontend/dist/index.html" "$APP_DIR/dillarium-standalone.html"
else
  echo "Error: Node.js (npm) is required when dillarium-standalone.html is not bundled."
  exit 1
fi

echo "[3/4] Building native Rust release binary..."
(cd "$SRC_DIR" && cargo build --release)

cp "$SRC_DIR/target/release/dillarium" "$APP_DIR/bin/dillarium"
cp "$SRC_DIR/dillarium.properties" "$APP_DIR/bin/dillarium.properties"
cp "$SRC_DIR/categories.json" "$APP_DIR/bin/categories.json"
cp -R "$SRC_DIR/samples" "$APP_DIR/samples"

if [[ "$WITH_AGENT" == "1" ]] && command -v python3 >/dev/null 2>&1; then
  echo "[+] Setting up optional AI Dashboard Builder sidecar..."
  python3 -m venv "$SRC_DIR/agent/.venv"
  "$SRC_DIR/agent/.venv/bin/pip" install -r "$SRC_DIR/agent/requirements.txt"
fi

echo "[4/4] Linking binaries to ~/.local/bin..."
mkdir -p "$HOME/.local/bin"
ln -sf "$APP_DIR/bin/dillarium" "$HOME/.local/bin/dillarium"
ln -sf "$APP_DIR/bin/dillarium" "$HOME/.local/bin/dilly-spend-plan"

echo ""
echo "Installed Dilly AI 2.0 — Spend Plan (Dillarium)!"
echo ""
echo "Quickstart:"
echo "  cd $APP_DIR/bin && ./dillarium $APP_DIR/samples/amex_6mo_demo.csv"
echo "  # Opens interactive local dashboard at http://127.0.0.1:4317/"
echo ""
echo "Standalone offline HTML dashboard:"
echo "  $APP_DIR/dillarium-standalone.html"
echo ""
echo "Source repository: $REPO_URL"
