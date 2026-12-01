#!/usr/bin/env bash
# ============================================================================
# Shared logging, safety, architecture & dry-run helpers for Dilly Gaming scripts
# ============================================================================

set -euo pipefail

DRY_RUN="${DRY_RUN:-0}"

if [[ -t 1 ]]; then
  C_RESET='\033[0m'
  C_BOLD='\033[1m'
  C_BLUE='\033[38;5;39m'
  C_GREEN='\033[38;5;42m'
  C_YELLOW='\033[38;5;220m'
  C_RED='\033[38;5;196m'
  C_CYAN='\033[38;5;51m'
else
  C_RESET='' C_BOLD='' C_BLUE='' C_GREEN='' C_YELLOW='' C_RED='' C_CYAN=''
fi

info()  { printf '%b[INFO]%b  %s\n' "$C_BLUE"   "$C_RESET" "$*"; }
ok()    { printf '%b[OK]%b    %s\n' "$C_GREEN"  "$C_RESET" "$*"; }
warn()  { printf '%b[WARN]%b  %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
err()   { printf '%b[ERR]%b   %s\n' "$C_RED"    "$C_RESET" "$*" >&2; }
step()  { printf '\n%b==> %s%b\n' "${C_BOLD}${C_CYAN}" "$*" "$C_RESET"; }
die()   { err "$*"; exit 1; }

need_cmd() {
  local cmd
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || die "Missing required command: '$cmd'"
  done
}

need_root() {
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    die "This script requires root privileges. Re-run with: sudo $0 $*"
  fi
}

run_cmd() {
  if [[ "${DRY_RUN}" == "1" ]]; then
    printf '%b[DRY-RUN]%b %s\n' "$C_YELLOW" "$C_RESET" "$(printf '%q ' "$@")"
    return 0
  fi
  "$@"
}

repo_root() {
  local script_dir
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  (cd "${script_dir}/../../.." && pwd)
}

detect_arch() {
  local m
  m="$(uname -m)"
  case "$m" in
    x86_64|amd64)   echo "amd64" ;;
    aarch64|arm64)  echo "arm64" ;;
    armv7l|armhf)   echo "armv7" ;;
    *)              echo "$m" ;;
  esac
}

is_raspberry_pi() {
  [[ -r /proc/device-tree/model ]] && grep -qi "raspberry pi" /proc/device-tree/model
}

gen_secret() {
  local bytes="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$bytes"
  else
    head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}
