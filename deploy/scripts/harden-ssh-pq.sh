#!/usr/bin/env bash
# ============================================================================
# Post-quantum SSH for the DMZ Pi (README section 13): only hybrid post-quantum key
# exchange, modern ciphers and MACs, Ed25519 keys only.
#
#   ./deploy/scripts/harden-ssh-pq.sh            # apply (from the lab network)
#   ./deploy/scripts/harden-ssh-pq.sh --check    # show what the Pi negotiates now
#   ./deploy/scripts/harden-ssh-pq.sh --undo     # remove the settings again
#
# Key exchange: mlkem768x25519-sha256 (ML-KEM-768, FIPS 203, + X25519; OpenSSH 9.9+) and
# sntrup761x25519-sha512 (Streamlined NTRU Prime + X25519; OpenSSH 8.5+). Both are hybrids:
# a recorded session stays safe unless BOTH the classical and the post-quantum halves break,
# which is what protects traffic against "record now, decrypt later" by a future quantum
# computer. Host and user keys stay Ed25519: OpenSSH has no post-quantum signatures yet, and
# signatures only matter at login time (they can't be broken after the fact).
#
# Safety: the new settings are tested with `sshd -t`, and a timer on the Pi puts the old
# settings back after 90 seconds unless a NEW connection with the new settings succeeds.
# ============================================================================
set -euo pipefail
HOST="${DMZ_HOST:-dmzpi}"
CONF=/etc/ssh/sshd_config.d/04-dilly-pq.conf
MODE="${1:-apply}"

check() {
  echo "==> negotiated with $HOST (client: $(ssh -V 2>&1 | cut -d, -f1))"
  ssh -o BatchMode=yes -v "$HOST" true 2>&1 | grep -E "kex: algorithm|kex: host key algorithm|cipher: .* MAC" | sed 's/^debug1: /  /' | sort -u
}

case "$MODE" in
  --check) check; exit 0 ;;
  --undo)
    ssh "$HOST" "sudo rm -f $CONF && sudo sshd -t && sudo systemctl reload ssh && echo '  ok removed $CONF'"
    exit 0 ;;
  apply|--apply) ;;
  *) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac

ssh -o ConnectTimeout=8 -o BatchMode=yes "$HOST" true || { echo "  error: cannot reach $HOST over SSH (on the lab network?)"; exit 1; }

echo "==> writing $CONF on $HOST (old settings come back in 90 s unless the test passes)"
ssh "$HOST" 'bash -s' <<'REMOTE'
set -euo pipefail
CONF=/etc/ssh/sshd_config.d/04-dilly-pq.conf
want_kex="mlkem768x25519-sha256 sntrup761x25519-sha512 sntrup761x25519-sha512@openssh.com"
have="$(ssh -Q kex)"
kex=""
for k in $want_kex; do grep -qx "$k" <<<"$have" && kex="${kex:+$kex,}$k"; done
[ -n "$kex" ] || { echo "  error: this OpenSSH ($(ssh -V 2>&1)) has no post-quantum key exchange"; exit 1; }
echo "  sshd: $(ssh -V 2>&1 | cut -d, -f1) · post-quantum key exchange: $kex"
sudo cp -a "$CONF" "$CONF.bak" 2>/dev/null || sudo rm -f "$CONF.bak"
sudo tee "$CONF" >/dev/null <<EOF
# Dilly DMZ: post-quantum hybrid key exchange only (deploy/scripts/harden-ssh-pq.sh)
KexAlgorithms $kex
Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com
MACs hmac-sha2-512-etm@openssh.com,hmac-sha2-256-etm@openssh.com
HostKeyAlgorithms ssh-ed25519
PubkeyAcceptedAlgorithms ssh-ed25519,sk-ssh-ed25519@openssh.com
HostKey /etc/ssh/ssh_host_ed25519_key
RekeyLimit 1G 1h
EOF
if ! sudo sshd -t; then
  echo "  error: sshd rejected the settings; putting the old ones back"
  if [ -f "$CONF.bak" ]; then sudo mv "$CONF.bak" "$CONF"; else sudo rm -f "$CONF"; fi
  exit 1
fi
sudo rm -f /run/dilly-pq-ok
# safety net: undo in 90 s unless a fresh login with the new settings confirms it works
sudo systemd-run --quiet --unit dilly-pq-revert --on-active=90 /bin/sh -c \
  "[ -f /run/dilly-pq-ok ] || { if [ -f $CONF.bak ]; then mv $CONF.bak $CONF; else rm -f $CONF; fi; systemctl reload ssh; logger 'dilly: post-quantum SSH settings reverted (no confirmation)'; }"
sudo systemctl reload ssh
echo "  ok sshd reloaded (existing sessions stay open)"
REMOTE

echo "==> testing a NEW connection with the new settings"
if ssh -o BatchMode=yes -o ConnectTimeout=8 "$HOST" 'sudo touch /run/dilly-pq-ok && sudo rm -f /etc/ssh/sshd_config.d/04-dilly-pq.conf.bak && sudo systemctl stop dilly-pq-revert.timer 2>/dev/null; echo "  ok new login works"'; then
  check
  win_ssh="${WINDIR:-/c/Windows}/System32/OpenSSH/ssh.exe"
  if [ -x "$win_ssh" ] || [ -f "$win_ssh" ]; then
    "$win_ssh" -o BatchMode=yes -o ConnectTimeout=8 "$HOST" true && echo "  ok Windows ssh (deploy app) works too" \
      || echo "  !! Windows built-in ssh has no post-quantum key exchange; the deploy app uses Git's ssh instead"
  fi
  echo "  ok post-quantum SSH is on"
else
  echo "  error: new login failed; the Pi puts the old settings back within 90 seconds"
  exit 1
fi
