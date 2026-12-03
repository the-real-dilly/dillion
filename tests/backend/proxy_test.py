#!/usr/bin/env python3
"""Dilly Cloud backend tests behind a "rough" proxy.

In production every request goes through Cloudflare and an ingress, which often deliver
a request in several packets (headers first, body a moment later). Servers that answered
after a single read() broke there while passing every local test: the hub signed people
into the wrong account and the proxy showed "internal server error".

This harness starts the real server binaries and puts a proxy in front of each one that
splits everything into small pieces with random delays (plus one long pause between the
headers and the body). Then it runs the things players do:

  * health checks on every server
  * a WebSocket handshake on every game server (accept key checked)
  * hub sign-in: new callsign, same PIN again, wrong PIN, missing fields
  * hub token -> Dilly Strike ranked "hello" (the full sign-in chain)
  * Dilly ID register / sign-in / wrong password (when the dilly-auth jar is built)

Python standard library only. Usage (from the repo root):

  python3 tests/backend/proxy_test.py --build          # build release binaries first
  python3 tests/backend/proxy_test.py                  # use existing target/release builds
  python3 tests/backend/proxy_test.py --only dilly-hub,dilly-strike
  python3 tests/backend/proxy_test.py --no-proxy       # same checks, direct (for comparison)

Exit code 0 when every check passes.
"""

import argparse
import base64
import hashlib
import json
import os
import random
import socket
import subprocess
import sys
import tempfile
import threading
import time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SECRET = "proxy-test-session-secret-0123456789abcdef"

# name -> (crate dir, binary, health path, websocket path or None)
SERVERS = {
    "dillyverse": ("dillyverse/server", "dillyverse-server", "/healthz", "/"),
    "dilly-strike": ("dilly-strike/server", "dilly-strike-server", "/healthz", "/"),
    "dilly-gone-mad": ("dilly-gone-mad/server", "dilly-gone-mad-server", "/healthz", "/"),
    "dilly-hub": ("dilly-hub/server", "dilly-hub-server", "/healthz", None),
    "rome-royale": ("rome-royale/server", "rome-royale-server", "/health", "/"),
    "empire-tycoon": ("empire-tycoon/server", "empire-tycoon-server", "/health", "/"),
    "dilly-exchange": ("dilly-exchange/server", "dilly-exchange-server", "/health", "/"),
}
AUTH_JAR = os.path.join(ROOT, "dilly-auth", "target", "dilly-auth-server.jar")


# ---------------------------------------------------------------- rough proxy
class RoughProxy:
    """TCP proxy that forwards in 1..max_chunk byte pieces with random delays.

    The first time a request's header block ends inside a piece, it waits `head_pause`
    seconds before sending the rest: the "body arrives later" case from production.
    """

    def __init__(self, target_port, seed, max_chunk=7, max_delay=0.004, head_pause=0.25):
        self.target_port = target_port
        self.rng = random.Random(seed)
        self.lock = threading.Lock()
        self.max_chunk = max_chunk
        self.max_delay = max_delay
        self.head_pause = head_pause
        self.sock = socket.socket()
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.sock.bind(("127.0.0.1", 0))
        self.sock.listen(64)
        self.port = self.sock.getsockname()[1]
        threading.Thread(target=self._accept, daemon=True).start()

    def _rand(self, a, b):
        with self.lock:
            return self.rng.uniform(a, b)

    def _randint(self, a, b):
        with self.lock:
            return self.rng.randint(a, b)

    def _accept(self):
        while True:
            try:
                c, _ = self.sock.accept()
            except OSError:
                return
            try:
                u = socket.create_connection(("127.0.0.1", self.target_port))
            except OSError:
                c.close()
                continue
            for s in (c, u):
                s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            threading.Thread(target=self._pump, args=(c, u, True), daemon=True).start()
            threading.Thread(target=self._pump, args=(u, c, False), daemon=True).start()

    def _pump(self, src, dst, upstream):
        seen = b""
        paused = False
        try:
            while True:
                data = src.recv(65536)
                if not data:
                    break
                i = 0
                while i < len(data):
                    n = self._randint(1, self.max_chunk)
                    piece = data[i:i + n]
                    if upstream and not paused:
                        seen = (seen + piece)[-4096:]
                        k = seen.find(b"\r\n\r\n")
                        if k >= 0:
                            # cut exactly at the end of the headers, then hold the body back
                            cut = len(piece) - (len(seen) - (k + 4))
                            if cut > 0:
                                dst.sendall(piece[:cut])
                            time.sleep(self.head_pause)
                            piece = piece[cut:] if cut > 0 else piece
                            paused = True
                    if piece:
                        dst.sendall(piece)
                    i += n
                    time.sleep(self._rand(0, self.max_delay))
        except OSError:
            pass
        finally:
            for s in (src, dst):
                try:
                    s.shutdown(socket.SHUT_WR if s is dst else socket.SHUT_RD)
                except OSError:
                    pass


# ---------------------------------------------------------------- clients
def http(port, method, path, body=None, timeout=10):
    data = b"" if body is None else json.dumps(body).encode()
    req = (
        f"{method} {path} HTTP/1.1\r\nHost: test\r\nContent-Type: application/json\r\n"
        f"Content-Length: {len(data)}\r\nConnection: close\r\n\r\n"
    ).encode() + data
    with socket.create_connection(("127.0.0.1", port), timeout=timeout) as s:
        s.sendall(req)
        out = b""
        while True:
            try:
                d = s.recv(65536)
            except socket.timeout:
                break
            if not d:
                break
            out += d
            if b"\r\n\r\n" not in out:
                continue  # the proxy hands the response over in pieces too
            head, _, rest = out.partition(b"\r\n\r\n")
            cl = [l for l in head.decode("latin1").split("\r\n") if l.lower().startswith("content-length:")]
            if cl and len(rest) >= int(cl[0].split(":", 1)[1].strip() or 0):
                break
    head, _, rest = out.partition(b"\r\n\r\n")
    status = int(head.split(b" ")[1]) if head.startswith(b"HTTP/") else 0
    if b"transfer-encoding: chunked" in head.lower():
        rest = dechunk(rest)
    return status, rest.decode("utf-8", "replace")


def dechunk(b):
    out = b""
    while b:
        line, _, b = b.partition(b"\r\n")
        n = int(line.split(b";")[0].strip() or b"0", 16)
        if n == 0:
            break
        out, b = out + b[:n], b[n + 2:]
    return out


class WS:
    def __init__(self, port, path, timeout=10):
        self.s = socket.create_connection(("127.0.0.1", port), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(
            (
                f"GET {path} HTTP/1.1\r\nHost: test\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
            ).encode()
        )
        self.buf = b""
        while b"\r\n\r\n" not in self.buf:
            d = self.s.recv(4096)
            if not d:
                raise AssertionError("connection closed during handshake")
            self.buf += d
        head, _, self.buf = self.buf.partition(b"\r\n\r\n")
        head = head.decode("latin1")
        self.status = head.split("\r\n")[0]
        want = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
        accept = [l.split(":", 1)[1].strip() for l in head.split("\r\n") if l.lower().startswith("sec-websocket-accept:")]
        self.accept_ok = accept == [want]

    def send(self, text):
        p = text.encode()
        mask = os.urandom(4)
        hdr = bytes([0x81])
        if len(p) < 126:
            hdr += bytes([0x80 | len(p)])
        else:
            hdr += bytes([0x80 | 126]) + len(p).to_bytes(2, "big")
        self.s.sendall(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(p)))

    def recv(self, timeout=8):
        self.s.settimeout(timeout)
        while True:
            if len(self.buf) >= 2:
                n = self.buf[1] & 0x7F
                off = 2
                if n == 126:
                    n, off = int.from_bytes(self.buf[2:4], "big"), 4
                elif n == 127:
                    n, off = int.from_bytes(self.buf[2:10], "big"), 10
                if len(self.buf) >= off + n:
                    op, payload = self.buf[0] & 0x0F, self.buf[off:off + n]
                    self.buf = self.buf[off + n:]
                    if op in (0x9, 0xA):  # ping/pong
                        continue
                    return op, payload.decode("utf-8", "replace")
            d = self.s.recv(65536)
            if not d:
                raise AssertionError("connection closed")
            self.buf += d

    def recv_json(self, want_type, timeout=8):
        end = time.time() + timeout
        while time.time() < end:
            op, text = self.recv(max(0.1, end - time.time()))
            if op == 0x8:
                raise AssertionError(f"closed while waiting for {want_type}")
            try:
                j = json.loads(text)
            except ValueError:
                continue
            if j.get("type") == want_type or (want_type is None):
                return j
            if j.get("type") == "error":
                raise AssertionError(f"server error while waiting for {want_type}: {text[:200]}")
        raise AssertionError(f"no {want_type} message")

    def close(self):
        try:
            self.s.close()
        except OSError:
            pass


# ---------------------------------------------------------------- runner
class Run:
    def __init__(self):
        self.passed = 0
        self.failed = []

    def check(self, name, fn):
        t = time.time()
        try:
            fn()
        except Exception as e:  # noqa: BLE001 - report every failure, keep going
            self.failed.append((name, repr(e)))
            print(f"  FAIL {name}: {e}")
            return
        self.passed += 1
        print(f"  ok   {name} ({(time.time() - t) * 1000:.0f} ms)")


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_port(port, proc, secs=60):
    end = time.time() + secs
    while time.time() < end:
        if proc.poll() is not None:
            raise RuntimeError(f"exited with code {proc.returncode}")
        try:
            socket.create_connection(("127.0.0.1", port), timeout=0.5).close()
            return
        except OSError:
            time.sleep(0.1)
    raise RuntimeError("did not start listening")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--build", action="store_true", help="cargo build --release each server first")
    ap.add_argument("--only", help="comma-separated server names")
    ap.add_argument("--no-proxy", action="store_true", help="talk to servers directly")
    ap.add_argument("--seed", type=int, default=int(os.environ.get("PROXY_TEST_SEED", "1337")))
    ap.add_argument("--auth-jar", default=AUTH_JAR, help="dilly-auth jar (skipped if missing)")
    ap.add_argument("--require-auth", action="store_true", help="fail if the dilly-auth jar is missing")
    args = ap.parse_args()

    names = list(SERVERS)
    if args.only:
        names = [n.strip() for n in args.only.split(",") if n.strip()]
        unknown = [n for n in names if n not in SERVERS and n != "dilly-auth"]
        if unknown:
            sys.exit(f"unknown server(s): {', '.join(unknown)}")
    want_auth = (not args.only) or "dilly-auth" in names
    names = [n for n in names if n in SERVERS]

    logdir = tempfile.mkdtemp(prefix="dilly-proxy-test-")
    procs = []
    ports = {}
    run = Run()
    print(f"Dilly Cloud proxy tests (seed {args.seed}, {'direct' if args.no_proxy else 'rough proxy'}); logs in {logdir}")

    try:
        for i, name in enumerate(names):
            crate, binary, _, _ = SERVERS[name]
            cdir = os.path.join(ROOT, crate)
            if args.build:
                print(f"building {name} ...")
                subprocess.run(["cargo", "build", "--release", "-q"], cwd=cdir, check=True)
            exe = os.path.join(cdir, "target", "release", binary)
            if not os.path.exists(exe):
                sys.exit(f"{exe} not built (use --build)")
            port = free_port()
            env = dict(os.environ)
            for k in ("REDIS_URL", "DATABASE_URL", "DILLY_SESSION_SECRET_PREVIOUS"):
                env.pop(k, None)
            env.update(
                PORT=str(port),
                DILLY_ENV="dev",
                DILLY_SESSION_SECRET=SECRET,
                DX_STATE_STORE="none",
                HUB_LOGIN_IP_MAX="1000",
                RUST_BACKTRACE="1",
            )
            log = open(os.path.join(logdir, f"{name}.log"), "w")
            p = subprocess.Popen([exe], cwd=logdir, env=env, stdout=log, stderr=subprocess.STDOUT)
            procs.append(p)
            try:
                wait_port(port, p)
            except RuntimeError as e:
                run.failed.append((f"{name} start", str(e)))
                print(f"  FAIL {name} start: {e} (see {log.name})")
                continue
            ports[name] = port if args.no_proxy else RoughProxy(port, args.seed + i).port

        auth_port = None
        if want_auth:
            if os.path.exists(args.auth_jar):
                port = free_port()
                env = dict(os.environ)
                env.update(DILLY_ENV="dev")
                for k in ("DILLY_AUTH_JWT_SECRET", "DATABASE_URL", "REDIS_URL"):
                    env.pop(k, None)
                log = open(os.path.join(logdir, "dilly-auth.log"), "w")
                p = subprocess.Popen(
                    ["java", "-jar", args.auth_jar, f"--server.port={port}",
                     f"--spring.datasource.url=jdbc:h2:mem:proxytest{os.getpid()};MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"],
                    cwd=logdir, env=env, stdout=log, stderr=subprocess.STDOUT,
                )
                procs.append(p)
                try:
                    wait_port(port, p, secs=120)
                    auth_port = port if args.no_proxy else RoughProxy(port, args.seed + 99).port
                except RuntimeError as e:
                    run.failed.append(("dilly-auth start", str(e)))
                    print(f"  FAIL dilly-auth start: {e} (see {log.name})")
            elif args.require_auth:
                run.failed.append(("dilly-auth", f"jar not found: {args.auth_jar}"))
            else:
                print(f"  skip dilly-auth (no jar at {args.auth_jar}; build with mvn -q -DskipTests package)")

        # -------- every server: health + websocket handshake
        for name, port in ports.items():
            _, _, health, ws_path = SERVERS[name]

            def health_check(port=port, health=health):
                st, body = http(port, "GET", health)
                assert st == 200, f"HTTP {st}: {body[:120]}"
                json.loads(body)

            run.check(f"{name}: health {health}", health_check)
            if ws_path:
                def ws_check(port=port, ws_path=ws_path):
                    w = WS(port, ws_path)
                    try:
                        assert "101" in w.status, w.status
                        assert w.accept_ok, "wrong Sec-WebSocket-Accept"
                    finally:
                        w.close()

                run.check(f"{name}: websocket handshake", ws_check)

        # -------- hub sign-in
        token = {}
        callsign = f"Proxy{random.Random(args.seed).randint(1000, 9999)}"
        if "dilly-hub" in ports:
            hp = ports["dilly-hub"]

            def hub_new():
                st, body = http(hp, "POST", "/api/auth/login", {"callsign": callsign, "pin": "4821", "rp_job": "Medic"})
                assert st == 200, f"HTTP {st}: {body[:160]}"
                j = json.loads(body)
                assert j.get("callsign") == callsign, f"signed in as {j.get('callsign')!r}, not {callsign!r}"
                assert j.get("rp_job") == "Medic", j
                assert str(j.get("token", "")).startswith("v1."), "no session token"
                token["v"] = j["token"]

            def hub_again():
                st, body = http(hp, "POST", "/api/auth/login", {"callsign": callsign.lower(), "pin": "4821"})
                assert st == 200 and json.loads(body)["callsign"] == callsign, f"HTTP {st}: {body[:160]}"

            def hub_wrong():
                st, body = http(hp, "POST", "/api/auth/login", {"callsign": callsign, "pin": "0000"})
                assert st == 401, f"expected 401, got {st}: {body[:160]}"

            def hub_missing():
                for b in ({}, {"callsign": callsign}, {"pin": "4821"}):
                    st, body = http(hp, "POST", "/api/auth/login", b)
                    assert st == 400, f"{b}: expected 400, got {st}: {body[:160]}"

            run.check("dilly-hub: sign in with a new callsign", hub_new)
            run.check("dilly-hub: sign in again (any letter case)", hub_again)
            run.check("dilly-hub: wrong PIN is refused", hub_wrong)
            run.check("dilly-hub: missing callsign/PIN is a 400", hub_missing)

        # -------- hub token -> Dilly Strike ranked
        if "dilly-strike" in ports:
            sp = ports["dilly-strike"]

            def ranked_status():
                st, body = http(sp, "GET", "/strike/ranked/status")
                assert st == 200 and json.loads(body).get("enabled") is True, f"HTTP {st}: {body[:160]}"

            run.check("dilly-strike: ranked status", ranked_status)
            if token:
                def ranked_hello():
                    w = WS(sp, "/strike/ranked")
                    try:
                        assert "101" in w.status, w.status
                        w.send(json.dumps({"type": "hello", "token": token["v"]}))
                        j = w.recv_json("hello_ok")
                        assert j.get("name") == callsign or j.get("user", "").lower() == callsign.lower(), j
                    finally:
                        w.close()

                def ranked_bad_token():
                    w = WS(sp, "/strike/ranked")
                    try:
                        w.send(json.dumps({"type": "hello", "token": token["v"][:-3] + "AAA"}))
                        op, text = w.recv()
                        assert op == 0x8 or "auth_failed" in text, text[:200]
                    finally:
                        w.close()

                run.check("dilly-strike: hub token accepted by ranked", ranked_hello)
                run.check("dilly-strike: tampered token refused", ranked_bad_token)

        # -------- Dilly ID
        if auth_port:
            user = f"proxytest{random.Random(args.seed).randint(1000, 9999)}"

            def auth_flow():
                st, body = http(auth_port, "POST", "/api/auth/register", {"username": user, "password": "correct-horse-42"})
                assert st in (200, 201), f"register HTTP {st}: {body[:200]}"
                st, body = http(auth_port, "POST", "/api/auth/login", {"username": user, "password": "correct-horse-42"})
                assert st == 200 and json.loads(body).get("token"), f"login HTTP {st}: {body[:200]}"
                st, body = http(auth_port, "POST", "/api/auth/login", {"username": user, "password": "wrong-password-1"})
                assert st == 401, f"wrong password: expected 401, got {st}: {body[:200]}"

            run.check("dilly-auth: register, sign in, wrong password", auth_flow)
    finally:
        for p in procs:
            p.terminate()
        for p in procs:
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()

    print(f"\n{run.passed} passed, {len(run.failed)} failed")
    for n, e in run.failed:
        print(f"  - {n}: {e}")
    if run.failed:
        print(f"server logs: {logdir}")
    sys.exit(1 if run.failed else 0)


if __name__ == "__main__":
    main()
