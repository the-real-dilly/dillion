/* ==========================================================================
   Hub login protection
   - PIN hashing: PBKDF2-HMAC-SHA256 with a random per-account salt
       stored as  "v2$<iterations>$<salt hex>$<hash hex>"
     Old unsalted FNV hashes still verify once and are upgraded on that login.
   - Rate limits (shared across replicas through Redis when REDIS_URL is set,
     otherwise kept in this process):
       * per client IP:   HUB_LOGIN_IP_MAX attempts per 10 minutes (default 20)
       * per callsign:    HUB_LOGIN_FAIL_MAX wrong PINs per 10 minutes (default 8)
   ========================================================================== */

use crate::redis_bus::{parse_redis_url, resp_cmd};
use crate::session::hmac_sha256;
use std::collections::HashMap;
use std::env;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const WINDOW_SECS: u64 = 600;
pub const PIN_ITERATIONS: u32 = 60_000;

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

fn unhex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 {
        return None;
    }
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).ok()).collect()
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// PBKDF2-HMAC-SHA256, one 32-byte block.
pub fn pbkdf2_sha256(password: &[u8], salt: &[u8], iterations: u32) -> [u8; 32] {
    let mut msg = salt.to_vec();
    msg.extend_from_slice(&1u32.to_be_bytes());
    let mut u = hmac_sha256(password, &msg);
    let mut out = u;
    for _ in 1..iterations.max(1) {
        u = hmac_sha256(password, &u);
        for (o, x) in out.iter_mut().zip(u.iter()) {
            *o ^= x;
        }
    }
    out
}

fn random_salt() -> [u8; 16] {
    let mut salt = [0u8; 16];
    if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
        if f.read_exact(&mut salt).is_ok() {
            return salt;
        }
    }
    // Fallback (non-Unix): mix clock, pid and a stack address through SHA-256.
    let seed = format!("{:?}{}{:p}", SystemTime::now(), std::process::id(), &salt);
    salt.copy_from_slice(&crate::session::sha256(seed.as_bytes())[..16]);
    salt
}

/// Hash material is "<lowercase callsign>:<pin>" so equal PINs on two accounts never match.
pub fn hash_pin(account_key: &str, pin: &str) -> String {
    let salt = random_salt();
    let h = pbkdf2_sha256(format!("{}:{}", account_key, pin).as_bytes(), &salt, PIN_ITERATIONS);
    format!("v2${}${}${}", PIN_ITERATIONS, hex(&salt), hex(&h))
}

/// Legacy (pre-v2) unsalted FNV-1a hash, only used to verify and upgrade old rows.
pub fn legacy_hash(account_key: &str, pin: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in format!("{}:{}", account_key, pin).bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", h)
}

pub enum PinCheck {
    Ok,
    /// Correct PIN against a legacy hash: caller should store the returned v2 hash.
    OkUpgrade(String),
    Wrong,
}

pub fn verify_pin(stored: &str, account_key: &str, pin: &str) -> PinCheck {
    if let Some(rest) = stored.strip_prefix("v2$") {
        let mut it = rest.splitn(3, '$');
        let (Some(iters), Some(salt), Some(want)) = (it.next(), it.next(), it.next()) else { return PinCheck::Wrong };
        let (Ok(iters), Some(salt), Some(want)) = (iters.parse::<u32>(), unhex(salt), unhex(want)) else { return PinCheck::Wrong };
        let got = pbkdf2_sha256(format!("{}:{}", account_key, pin).as_bytes(), &salt, iters);
        if ct_eq(&got, &want) {
            if iters < PIN_ITERATIONS {
                return PinCheck::OkUpgrade(hash_pin(account_key, pin));
            }
            return PinCheck::Ok;
        }
        return PinCheck::Wrong;
    }
    if ct_eq(stored.as_bytes(), legacy_hash(account_key, pin).as_bytes()) {
        return PinCheck::OkUpgrade(hash_pin(account_key, pin));
    }
    PinCheck::Wrong
}

/// Client IP. Behind the reverse proxy (HUB_TRUST_PROXY=1) the proxy appends the real
/// client address as the LAST X-Forwarded-For entry; earlier entries are client-controlled.
pub fn client_ip(peer: Option<SocketAddr>, headers: &str) -> String {
    let trust = matches!(env::var("HUB_TRUST_PROXY").unwrap_or_default().as_str(), "1" | "true" | "yes");
    if trust {
        for line in headers.lines() {
            if let Some((k, v)) = line.split_once(':') {
                if k.trim().eq_ignore_ascii_case("x-forwarded-for") {
                    if let Some(last) = v.split(',').map(str::trim).filter(|s| !s.is_empty()).last() {
                        return last.chars().filter(|c| c.is_ascii_hexdigit() || matches!(c, '.' | ':')).take(45).collect();
                    }
                }
            }
        }
    }
    peer.map(|p| p.ip().to_string()).unwrap_or_else(|| "unknown".into())
}

fn env_num(k: &str, d: u64) -> u64 {
    env::var(k).ok().and_then(|v| v.parse().ok()).filter(|v| *v > 0).unwrap_or(d)
}

pub struct LoginGuard {
    redis: Option<(String, Option<String>)>,
    local: Mutex<HashMap<String, Vec<u64>>>,
    pub ip_max: u64,
    pub fail_max: u64,
}

impl LoginGuard {
    pub fn from_env() -> Self {
        let redis = env::var("REDIS_URL").ok().filter(|s| !s.trim().is_empty()).map(|u| parse_redis_url(&u));
        LoginGuard {
            redis,
            local: Mutex::new(HashMap::new()),
            ip_max: env_num("HUB_LOGIN_IP_MAX", 20),
            fail_max: env_num("HUB_LOGIN_FAIL_MAX", 8),
        }
    }

    /// Without Redis (tests, single box).
    #[cfg(test)]
    pub fn local_only(ip_max: u64, fail_max: u64) -> Self {
        LoginGuard { redis: None, local: Mutex::new(HashMap::new()), ip_max, fail_max }
    }

    /// INCR (or GET when `incr` is false) a windowed counter in Redis. None = Redis unavailable.
    fn redis_counter(&self, key: &str, incr: bool) -> Option<u64> {
        let (addr, pass) = self.redis.as_ref()?;
        let sock: SocketAddr = addr.to_socket_addrs().ok()?.next()?;
        let mut s = TcpStream::connect_timeout(&sock, Duration::from_millis(300)).ok()?;
        s.set_read_timeout(Some(Duration::from_millis(500))).ok()?;
        s.set_write_timeout(Some(Duration::from_millis(500))).ok()?;
        let mut r = BufReader::new(s.try_clone().ok()?);
        let mut line = String::new();
        if let Some(p) = pass {
            s.write_all(&resp_cmd(&["AUTH", p])).ok()?;
            r.read_line(&mut line).ok()?;
            if !line.starts_with('+') {
                return None;
            }
        }
        if !incr {
            s.write_all(&resp_cmd(&["GET", key])).ok()?;
            line.clear();
            r.read_line(&mut line).ok()?;
            if line.starts_with("$-1") {
                return Some(0);
            }
            line.clear();
            r.read_line(&mut line).ok()?;
            return line.trim().parse().ok();
        }
        // INCR then set the window TTL only when the key is new (EXPIRE ... NX needs Redis 7).
        s.write_all(&resp_cmd(&["INCR", key])).ok()?;
        line.clear();
        r.read_line(&mut line).ok()?;
        let n: u64 = line.trim().trim_start_matches(':').parse().ok()?;
        let ttl = WINDOW_SECS.to_string();
        s.write_all(&resp_cmd(&["EXPIRE", key, &ttl, "NX"])).ok()?;
        line.clear();
        let _ = r.read_line(&mut line);
        Some(n)
    }

    fn local_counter(&self, key: &str, incr: bool) -> u64 {
        let now = now_secs();
        let mut m = self.local.lock().unwrap();
        if m.len() > 50_000 {
            m.retain(|_, v| v.iter().any(|t| now.saturating_sub(*t) < WINDOW_SECS));
        }
        let v = m.entry(key.to_string()).or_default();
        v.retain(|t| now.saturating_sub(*t) < WINDOW_SECS);
        if incr {
            v.push(now);
        }
        v.len() as u64
    }

    fn counter(&self, key: &str, incr: bool) -> u64 {
        self.redis_counter(key, incr).unwrap_or_else(|| self.local_counter(key, incr))
    }

    /// Counts this attempt against the IP; true when the IP is over its limit.
    pub fn ip_blocked(&self, ip: &str) -> bool {
        self.counter(&format!("dilly:rl:hub:login:ip:{}", ip), true) > self.ip_max
    }

    /// True when the account already has too many wrong PINs in the window.
    pub fn account_locked(&self, account_key: &str) -> bool {
        self.counter(&format!("dilly:rl:hub:login:fail:{}", account_key), false) >= self.fail_max
    }

    pub fn record_failure(&self, account_key: &str) {
        self.counter(&format!("dilly:rl:hub:login:fail:{}", account_key), true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pbkdf2_matches_rfc7914_vector() {
        // RFC 7914 section 11: PBKDF2-HMAC-SHA256("passwd", "salt", 1)
        let got = pbkdf2_sha256(b"passwd", b"salt", 1);
        assert_eq!(hex(&got), "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc");
    }

    #[test]
    fn v2_hash_roundtrip_and_salted() {
        let a = hash_pin("dillyboss", "4821");
        let b = hash_pin("dillyboss", "4821");
        assert_ne!(a, b, "salt makes every hash different");
        assert!(matches!(verify_pin(&a, "dillyboss", "4821"), PinCheck::Ok));
        assert!(matches!(verify_pin(&a, "dillyboss", "4822"), PinCheck::Wrong));
        assert!(matches!(verify_pin(&a, "otheruser", "4821"), PinCheck::Wrong));
    }

    #[test]
    fn legacy_hash_verifies_once_and_upgrades() {
        let old = legacy_hash("dillyboss", "1234");
        match verify_pin(&old, "dillyboss", "1234") {
            PinCheck::OkUpgrade(new) => {
                assert!(new.starts_with("v2$"));
                assert!(matches!(verify_pin(&new, "dillyboss", "1234"), PinCheck::Ok));
            }
            _ => panic!("legacy hash should verify and request an upgrade"),
        }
        assert!(matches!(verify_pin(&old, "dillyboss", "9999"), PinCheck::Wrong));
    }

    #[test]
    fn local_limits() {
        let g = LoginGuard::local_only(3, 2);
        assert!(!g.ip_blocked("1.2.3.4"));
        assert!(!g.ip_blocked("1.2.3.4"));
        assert!(!g.ip_blocked("1.2.3.4"));
        assert!(g.ip_blocked("1.2.3.4"));
        assert!(!g.ip_blocked("5.6.7.8"));
        assert!(!g.account_locked("dilly"));
        g.record_failure("dilly");
        g.record_failure("dilly");
        assert!(g.account_locked("dilly"));
        assert!(!g.account_locked("someoneelse"));
    }

    #[test]
    fn client_ip_ignores_spoofed_forwarded_for_without_trust() {
        std::env::remove_var("HUB_TRUST_PROXY");
        let peer: SocketAddr = "10.0.0.9:5555".parse().unwrap();
        let h = "POST / HTTP/1.1\r\nX-Forwarded-For: 6.6.6.6\r\n";
        assert_eq!(client_ip(Some(peer), h), "10.0.0.9");
    }
}
