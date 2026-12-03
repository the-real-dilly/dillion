#!/usr/bin/env python3
"""Dilly Cloud sign-in monitor.

Health checks said "ok" while nobody could sign in, so this signs in for real, the way a
player does, through the public URL (Cloudflare + ingress included):

  1. every game server answers its health URL
  2. Dilly Online Hub: sign in with the monitor callsign + PIN, get a session token
  3. Dilly Strike ranked: open the ranked WebSocket and present that token ("hello")
  4. Dilly ID: sign in with the monitor username + password, get a token

It prints one line per check and exits 1 if any failed. With MONITOR_ALERT_WEBHOOK set it
also posts an alert when something breaks and a "back to normal" message when it recovers
(only on changes, not every run). Works with Discord and Slack incoming webhooks, and
ntfy.sh topic URLs. Python standard library only.

Settings (environment variables):
  MONITOR_BASE_URL          default https://apibuild.dillonmay.com
  MONITOR_HUB_CALLSIGN      default DillyMonitor (kept off the hub leaderboard)
  MONITOR_HUB_PIN           required for the hub + ranked checks
  MONITOR_DILLYID_USER      default dillymonitor
  MONITOR_DILLYID_PASSWORD  required for the Dilly ID check
  MONITOR_ALERT_WEBHOOK     optional alert URL (Discord / Slack / ntfy)
  MONITOR_STATE_FILE        default ~/.cache/dilly-signin-monitor.json (remembers last result)
  MONITOR_SKIP              comma list of checks to skip: health,hub,ranked,dillyid

Usage:
  signin_monitor.py                    run all checks once
  signin_monitor.py --register         one time: create the Dilly ID monitor account
  sudo signin_monitor.py --install-timer [--env-file /etc/dilly-gaming/monitor.env]
                                       Raspberry Pi / Linux: run every 5 minutes via systemd
"""

import argparse
import base64
import hashlib
import json
import os
import shutil
import socket
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get("MONITOR_BASE_URL", "https://apibuild.dillonmay.com").rstrip("/")
HUB_CALLSIGN = os.environ.get("MONITOR_HUB_CALLSIGN", "DillyMonitor")
HUB_PIN = os.environ.get("MONITOR_HUB_PIN", "")
ID_USER = os.environ.get("MONITOR_DILLYID_USER", "dillymonitor")
ID_PASSWORD = os.environ.get("MONITOR_DILLYID_PASSWORD", "")
WEBHOOK = os.environ.get("MONITOR_ALERT_WEBHOOK", "")
STATE_FILE = os.path.expanduser(os.environ.get("MONITOR_STATE_FILE", "~/.cache/dilly-signin-monitor.json"))
SKIP = {s.strip() for s in os.environ.get("MONITOR_SKIP", "").split(",") if s.strip()}
TIMEOUT = float(os.environ.get("MONITOR_TIMEOUT", "15"))
UA = "dilly-signin-monitor/1"

# Public health URLs, as routed by the ingress.
HEALTH = [
    ("DillyVerse", "/healthz"),
    ("Dilly Strike", "/strike/healthz"),
    ("Dilly Gone Mad", "/mad/healthz"),
    ("Dilly Online Hub", "/api/leaderboard"),
    ("Imperium Royale", "/rome/health"),
    ("Empire Tycoon", "/tycoon/health"),
    ("Dilly Exchange", "/dx/health"),
    ("Dilly ID", "/auth/healthz"),
]


def request(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={"User-Agent": UA})
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def short(text, n=140):
    text = " ".join(text.split())
    return text if len(text) <= n else text[:n] + "..."


# ---------------------------------------------------------------- websocket (wss) client
def ws_hello(path, token):
    u = urllib.parse.urlparse(BASE)
    secure = u.scheme == "https"
    host, port = u.hostname, u.port or (443 if secure else 80)
    raw = socket.create_connection((host, port), timeout=TIMEOUT)
    s = ssl.create_default_context().wrap_socket(raw, server_hostname=host) if secure else raw
    try:
        key = base64.b64encode(os.urandom(16)).decode()
        s.sendall(
            (
                f"GET {path} HTTP/1.1\r\nHost: {host}\r\nUser-Agent: {UA}\r\nUpgrade: websocket\r\n"
                f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
            ).encode()
        )
        buf = b""
        while b"\r\n\r\n" not in buf:
            d = s.recv(4096)
            if not d:
                raise RuntimeError("closed during WebSocket handshake")
            buf += d
        head, _, buf = buf.partition(b"\r\n\r\n")
        status = head.split(b"\r\n")[0].decode("latin1")
        if " 101 " not in status + " ":
            raise RuntimeError(f"handshake answered {status!r}")
        want = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest())
        if want not in head:
            raise RuntimeError("wrong Sec-WebSocket-Accept")
        payload = json.dumps({"type": "hello", "token": token}).encode()
        mask = os.urandom(4)
        frame = bytes([0x81, 0x80 | len(payload)]) if len(payload) < 126 else bytes([0x81, 0xFE]) + len(payload).to_bytes(2, "big")
        s.sendall(frame + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload)))
        end = time.time() + TIMEOUT
        while time.time() < end:
            while len(buf) >= 2:
                n, off = buf[1] & 0x7F, 2
                if n == 126:
                    n, off = int.from_bytes(buf[2:4], "big"), 4
                elif n == 127:
                    n, off = int.from_bytes(buf[2:10], "big"), 10
                if len(buf) < off + n:
                    break
                op, msg = buf[0] & 0x0F, buf[off:off + n].decode("utf-8", "replace")
                buf = buf[off + n:]
                if op == 0x8:
                    raise RuntimeError("server closed the connection")
                if op == 0x1:
                    try:
                        j = json.loads(msg)
                    except ValueError:
                        continue
                    if j.get("type") == "hello_ok":
                        return j
                    if j.get("type") == "error":
                        raise RuntimeError(f"{j.get('code', 'error')}: {short(j.get('message', msg))}")
            d = s.recv(65536)
            if not d:
                raise RuntimeError("connection closed before hello_ok")
            buf += d
        raise RuntimeError("no hello_ok within timeout")
    finally:
        try:
            s.sendall(bytes([0x88, 0x80]) + os.urandom(4))
        except OSError:
            pass
        s.close()


# ---------------------------------------------------------------- checks
def run_checks():
    results = []  # (name, ok, detail)

    def record(name, fn):
        t = time.time()
        try:
            detail = fn() or ""
            ms = f"{(time.time() - t) * 1000:.0f} ms"
            results.append((name, True, f"{detail} ({ms})" if detail else ms))
        except Exception as e:  # noqa: BLE001 - every failure is reported
            results.append((name, False, short(str(e) or repr(e))))

    if "health" not in SKIP:
        for label, path in HEALTH:
            def health(path=path):
                st, body = request("GET", path)
                if st != 200:
                    raise RuntimeError(f"HTTP {st} on {path}: {short(body)}")
            record(f"health: {label}", health)

    token = {}
    if "hub" not in SKIP:
        def hub():
            if not HUB_PIN:
                raise RuntimeError("MONITOR_HUB_PIN is not set")
            st, body = request("POST", "/api/auth/login", {"callsign": HUB_CALLSIGN, "pin": HUB_PIN, "rp_job": "Civilian"})
            if st != 200:
                raise RuntimeError(f"HTTP {st}: {short(body)}")
            j = json.loads(body)
            if str(j.get("callsign", "")).lower() != HUB_CALLSIGN.lower():
                raise RuntimeError(f"signed in as {j.get('callsign')!r} instead of {HUB_CALLSIGN!r} (request body lost?)")
            if not j.get("token"):
                raise RuntimeError("no session token in the reply (DILLY_SESSION_SECRET missing on the hub?)")
            token["v"] = j["token"]
            return f"signed in as {j['callsign']}"
        record("sign-in: Dilly Online Hub", hub)

    if "ranked" not in SKIP and "hub" not in SKIP:
        def ranked():
            if "v" not in token:
                raise RuntimeError("skipped: no hub token")
            j = ws_hello("/strike/ranked", token["v"])
            return f"ranked accepted the hub token for {j.get('name') or j.get('user')}"
        record("sign-in: Dilly Strike ranked", ranked)

    if "dillyid" not in SKIP:
        def dillyid():
            if not ID_PASSWORD:
                raise RuntimeError("MONITOR_DILLYID_PASSWORD is not set")
            st, body = request("POST", "/auth/api/auth/login", {"username": ID_USER, "password": ID_PASSWORD, "deviceName": "sign-in monitor"})
            if st != 200:
                hint = " (run signin_monitor.py --register once)" if st == 401 else ""
                raise RuntimeError(f"HTTP {st}: {short(body)}{hint}")
            if not json.loads(body).get("token"):
                raise RuntimeError("no token in the reply")
            return f"signed in as {ID_USER}"
        record("sign-in: Dilly ID", dillyid)

    return results


# ---------------------------------------------------------------- alerts
def notify(text):
    if not WEBHOOK:
        return
    host = urllib.parse.urlparse(WEBHOOK).hostname or ""
    if "ntfy" in host:
        data, ctype = text.encode(), "text/plain"
    elif "discord" in host:
        data, ctype = json.dumps({"content": text[:1900]}).encode(), "application/json"
    else:  # Slack and most chat webhooks
        data, ctype = json.dumps({"text": text}).encode(), "application/json"
    req = urllib.request.Request(WEBHOOK, data=data, method="POST", headers={"Content-Type": ctype, "User-Agent": UA})
    try:
        urllib.request.urlopen(req, timeout=TIMEOUT).read()
    except Exception as e:  # noqa: BLE001 - an alert failure must not hide the check result
        print(f"warning: could not send alert: {e}", file=sys.stderr)


def load_state():
    try:
        with open(STATE_FILE) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_state(state):
    try:
        os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
        with open(STATE_FILE, "w") as f:
            json.dump(state, f)
    except OSError as e:
        print(f"warning: could not save state: {e}", file=sys.stderr)


def check_once():
    results = run_checks()
    failed = [r for r in results if not r[1]]
    for name, ok, detail in results:
        print(f"{'ok  ' if ok else 'FAIL'} {name}: {detail}")
    stamp = time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime())

    prev = load_state()
    prev_failed = set(prev.get("failed", []))
    now_failed = {n for n, _, _ in failed}
    if now_failed and now_failed != prev_failed:
        lines = "\n".join(f"- {n}: {d}" for n, _, d in failed)
        notify(f"Dilly Cloud problem ({stamp}) on {BASE}\n{lines}")
    elif not now_failed and prev_failed:
        notify(f"Dilly Cloud back to normal ({stamp}): all {len(results)} checks pass on {BASE}")
    save_state({"failed": sorted(now_failed), "at": stamp})

    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed ({stamp})")
    return 1 if failed else 0


def register():
    if not ID_PASSWORD:
        sys.exit("Set MONITOR_DILLYID_PASSWORD first (and MONITOR_DILLYID_USER if not 'dillymonitor').")
    st, body = request("POST", "/auth/api/auth/register",
                       {"username": ID_USER, "password": ID_PASSWORD, "displayName": "Sign-in Monitor", "deviceName": "sign-in monitor"})
    if st in (200, 201):
        print(f"Created Dilly ID account {ID_USER}.")
    elif st == 409:
        print(f"Dilly ID account {ID_USER} already exists; checking the password...")
        st, body = request("POST", "/auth/api/auth/login", {"username": ID_USER, "password": ID_PASSWORD})
        print("Password OK." if st == 200 else f"Sign-in failed: HTTP {st} {short(body)}")
    else:
        sys.exit(f"Register failed: HTTP {st} {short(body)}")


def install_timer(env_file, every):
    if os.geteuid() != 0:
        sys.exit("Run with sudo to install the systemd timer.")
    dest = "/opt/dilly-gaming/bin/signin_monitor.py"
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copy(os.path.abspath(__file__), dest)
    os.chmod(dest, 0o755)
    if not os.path.exists(env_file):
        os.makedirs(os.path.dirname(env_file), exist_ok=True)
        with open(env_file, "w") as f:
            f.write(
                "# Dilly Cloud sign-in monitor settings (see deploy/scripts/signin_monitor.py)\n"
                f"MONITOR_BASE_URL={BASE}\nMONITOR_HUB_CALLSIGN={HUB_CALLSIGN}\nMONITOR_HUB_PIN=\n"
                f"MONITOR_DILLYID_USER={ID_USER}\nMONITOR_DILLYID_PASSWORD=\nMONITOR_ALERT_WEBHOOK=\n"
                "MONITOR_STATE_FILE=/var/lib/dilly-signin-monitor/state.json\n"
            )
        os.chmod(env_file, 0o600)
        print(f"Wrote {env_file}: fill in the PIN, password and alert webhook.")
    with open("/etc/systemd/system/dilly-signin-monitor.service", "w") as f:
        f.write(
            "[Unit]\nDescription=Dilly Cloud sign-in monitor\nAfter=network-online.target\n\n"
            "[Service]\nType=oneshot\nDynamicUser=yes\nStateDirectory=dilly-signin-monitor\n"
            f"EnvironmentFile={env_file}\nExecStart=/usr/bin/python3 {dest}\n"
            "NoNewPrivileges=yes\nProtectSystem=strict\nProtectHome=yes\nPrivateTmp=yes\n"
        )
    with open("/etc/systemd/system/dilly-signin-monitor.timer", "w") as f:
        f.write(
            "[Unit]\nDescription=Run the Dilly Cloud sign-in monitor\n\n"
            f"[Timer]\nOnBootSec=2min\nOnUnitActiveSec={every}\nRandomizedDelaySec=30\n\n"
            "[Install]\nWantedBy=timers.target\n"
        )
    os.system("systemctl daemon-reload && systemctl enable --now dilly-signin-monitor.timer")
    print(f"Installed dilly-signin-monitor.timer (every {every}).")
    print("Run one now:  sudo systemctl start dilly-signin-monitor && journalctl -u dilly-signin-monitor -n 30")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--register", action="store_true", help="create the Dilly ID monitor account once")
    ap.add_argument("--install-timer", action="store_true", help="install a systemd timer (Linux, needs sudo)")
    ap.add_argument("--env-file", default="/etc/dilly-gaming/monitor.env")
    ap.add_argument("--every", default="5min", help="timer interval (systemd time span)")
    ap.add_argument("--test-alert", action="store_true", help="send a test message to MONITOR_ALERT_WEBHOOK")
    a = ap.parse_args()
    if a.register:
        register()
    elif a.install_timer:
        install_timer(a.env_file, a.every)
    elif a.test_alert:
        if not WEBHOOK:
            sys.exit("MONITOR_ALERT_WEBHOOK is not set")
        notify("Dilly Cloud sign-in monitor: test alert. If you can read this, alerts work.")
        print("Sent.")
    else:
        sys.exit(check_once())


if __name__ == "__main__":
    main()
