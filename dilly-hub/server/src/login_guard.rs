/* ==========================================================================
   Hub login protection
   - PIN hashing: Argon2id (m=19 MiB, t=2, p=1, 16-byte random salt), stored as the
     standard PHC string "$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>".
     Older hashes still verify once and are upgraded to Argon2id on that login:
       * "v2$<iterations>$<salt hex>$<hash hex>"  salted PBKDF2-HMAC-SHA256
       * 16 hex chars                            unsalted FNV-1a (oldest)
   - Rate limits (shared across replicas through Redis when REDIS_URL is set,
     otherwise kept in this process):
       * per client IP:   HUB_LOGIN_IP_MAX attempts per 10 minutes (default 20)
       * per callsign:    HUB_LOGIN_FAIL_MAX wrong PINs per 10 minutes (default 8)
   ========================================================================== */

use crate::redis_bus::{parse_redis_url, resp_cmd};
use crate::session::hmac_sha256;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::{Algorithm, Argon2, Params, Version};
use std::collections::HashMap;
use std::env;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const WINDOW_SECS: u64 = 600;
/// Iterations of the legacy v2 PBKDF2 format (verification only; new hashes are Argon2id).
pub const PIN_ITERATIONS: u32 = 60_000;
/// Argon2id cost (OWASP minimum profile), sized for a Raspberry Pi shared by many containers.
pub const ARGON2_M_KIB: u32 = 19 * 1024;
pub const ARGON2_T: u32 = 2;
pub const ARGON2_P: u32 = 1;
/// At most this many Argon2 runs (19 MiB each) at once, so a burst of sign-ins cannot exhaust memory.
const ARGON2_MAX_CONCURRENT: usize = 2;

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

fn argon2id() -> Argon2<'static> {
    let params = Params::new(ARGON2_M_KIB, ARGON2_T, ARGON2_P, Some(32)).expect("valid Argon2 parameters");
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
}

static ARGON2_SLOTS: (Mutex<usize>, Condvar) = (Mutex::new(0), Condvar::new());

/// Runs `f` while holding one of the ARGON2_MAX_CONCURRENT slots.
fn with_argon2_slot<T>(f: impl FnOnce() -> T) -> T {
    let (lock, cv) = &ARGON2_SLOTS;
    {
        let mut busy = lock.lock().unwrap_or_else(|e| e.into_inner());
        while *busy >= ARGON2_MAX_CONCURRENT {
            busy = cv.wait(busy).unwrap_or_else(|e| e.into_inner());
        }
        *busy += 1;
    }
    let out = f();
    let mut busy = lock.lock().unwrap_or_else(|e| e.into_inner());
    *busy -= 1;
    cv.notify_one();
    out
}

/// PBKDF2-HMAC-SHA256, one 32-byte block. Legacy: only verifies old "v2$" hashes.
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

/// Argon2id PHC string. Hash material is "<lowercase callsign>:<pin>", so a stored hash only
/// verifies for its own account even if it were copied to another row.
pub fn hash_pin(account_key: &str, pin: &str) -> String {
    let salt = SaltString::encode_b64(&random_salt()).expect("16-byte salt encodes");
    let material = format!("{}:{}", account_key, pin);
    with_argon2_slot(|| {
        argon2id()
            .hash_password(material.as_bytes(), &salt)
            .expect("Argon2id hashing")
            .to_string()
    })
}

/// Legacy v2 (PBKDF2) hash, kept only so tests can build one; production never writes it.
pub fn hash_pin_v2(account_key: &str, pin: &str) -> String {
    let salt = random_salt();
    let h = pbkdf2_sha256(format!("{}:{}", account_key, pin).as_bytes(), &salt, PIN_ITERATIONS);
    format!("v2${}${}${}", PIN_ITERATIONS, hex(&salt), hex(&h))
}

/// True when an Argon2 hash used weaker settings than today's (or is not Argon2id).
fn argon2_needs_upgrade(h: &PasswordHash) -> bool {
    if h.algorithm.as_str() != "argon2id" {
        return true;
    }
    match Params::try_from(h) {
        Ok(p) => p.m_cost() < ARGON2_M_KIB || p.t_cost() < ARGON2_T,
        Err(_) => true,
    }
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
    /// Correct PIN against an older hash: caller should store the returned Argon2id hash.
    OkUpgrade(String),
    Wrong,
}

pub fn verify_pin(stored: &str, account_key: &str, pin: &str) -> PinCheck {
    if stored.starts_with("$argon2") {
        let Ok(parsed) = PasswordHash::new(stored) else { return PinCheck::Wrong };
        // Refuse absurd memory costs in a stored hash instead of allocating them.
        if Params::try_from(&parsed).map(|p| p.m_cost() > 256 * 1024).unwrap_or(true) {
            return PinCheck::Wrong;
        }
        let material = format!("{}:{}", account_key, pin);
        let ok = with_argon2_slot(|| Argon2::default().verify_password(material.as_bytes(), &parsed).is_ok());
        if !ok {
            return PinCheck::Wrong;
        }
        if argon2_needs_upgrade(&parsed) {
            return PinCheck::OkUpgrade(hash_pin(account_key, pin));
        }
        return PinCheck::Ok;
    }
    if let Some(rest) = stored.strip_prefix("v2$") {
        let mut it = rest.splitn(3, '$');
        let (Some(iters), Some(salt), Some(want)) = (it.next(), it.next(), it.next()) else { return PinCheck::Wrong };
        let (Ok(iters), Some(salt), Some(want)) = (iters.parse::<u32>(), unhex(salt), unhex(want)) else { return PinCheck::Wrong };
        let got = pbkdf2_sha256(format!("{}:{}", account_key, pin).as_bytes(), &salt, iters);
        if ct_eq(&got, &want) {
            // PBKDF2 is not memory-hard: always move these accounts to Argon2id.
            return PinCheck::OkUpgrade(hash_pin(account_key, pin));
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
    fn argon2id_hash_roundtrip_and_salted() {
        let a = hash_pin("dillyboss", "4821");
        let b = hash_pin("dillyboss", "4821");
        assert!(a.starts_with("$argon2id$v=19$m=19456,t=2,p=1$"), "{}", a);
        assert_ne!(a, b, "salt makes every hash different");
        assert!(matches!(verify_pin(&a, "dillyboss", "4821"), PinCheck::Ok));
        assert!(matches!(verify_pin(&a, "dillyboss", "4822"), PinCheck::Wrong));
        assert!(matches!(verify_pin(&a, "otheruser", "4821"), PinCheck::Wrong));
    }

    #[test]
    fn argon2_reference_implementation_vector() {
        // Output of the Argon2 reference implementation (phc-winner-argon2 README):
        // echo -n password | argon2 somesalt -id -t 2 -m 16 -p 1 -e
        let h = "$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc";
        let parsed = PasswordHash::new(h).unwrap();
        assert!(Argon2::default().verify_password(b"password", &parsed).is_ok());
        assert!(Argon2::default().verify_password(b"passwore", &parsed).is_err());
    }

    #[test]
    fn v2_pbkdf2_hash_verifies_and_upgrades_to_argon2id() {
        let old = hash_pin_v2("dillyboss", "4821");
        match verify_pin(&old, "dillyboss", "4821") {
            PinCheck::OkUpgrade(new) => {
                assert!(new.starts_with("$argon2id$"));
                assert!(matches!(verify_pin(&new, "dillyboss", "4821"), PinCheck::Ok));
            }
            _ => panic!("v2 hash should verify and request an upgrade"),
        }
        assert!(matches!(verify_pin(&old, "dillyboss", "4822"), PinCheck::Wrong));
    }

    #[test]
    fn weaker_argon2_is_upgraded() {
        let weak = Argon2::new(Algorithm::Argon2id, Version::V0x13, Params::new(4096, 1, 1, Some(32)).unwrap())
            .hash_password(b"dillyboss:1234", &SaltString::encode_b64(&[7u8; 16]).unwrap())
            .unwrap()
            .to_string();
        assert!(matches!(verify_pin(&weak, "dillyboss", "1234"), PinCheck::OkUpgrade(_)));
        assert!(matches!(verify_pin(&weak, "dillyboss", "1235"), PinCheck::Wrong));
        assert!(matches!(verify_pin("$argon2id$garbage", "dillyboss", "1234"), PinCheck::Wrong));
    }

    #[test]
    fn legacy_hash_verifies_once_and_upgrades() {
        let old = legacy_hash("dillyboss", "1234");
        match verify_pin(&old, "dillyboss", "1234") {
            PinCheck::OkUpgrade(new) => {
                assert!(new.starts_with("$argon2id$"));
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
