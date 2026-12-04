//! Zero-Dependency Redis Telemetry & Inter-Backend Messaging Bus (`dilly:bus:*`)
//!
//! Shared protocol across all 9 Dilly Gaming backends (7 Rust + 2 Spring Boot):
//! - Heartbeats (every 3s, 15s TTL):
//!     `SETEX dilly:metrics:pod:<service>:<pod_id> 15 <json>`
//!     `HSET  dilly:metrics:registry <service>:<pod_id> <ts_ms>`
//!     `PUBLISH dilly:bus:telemetry <json>`
//! - Live Event Stream (ring buffer + Pub/Sub):
//!     `LPUSH dilly:bus:event_log <json>`
//!     `LTRIM dilly:bus:event_log 0 199`
//!     `PUBLISH dilly:bus:events <json>`
//! - Cross-Backend Command & Event Subscriptions:
//!     `SUBSCRIBE dilly:bus:commands dilly:bus:events`
//!
//! All outbound Redis writes are dispatched over a bounded non-blocking channel to a
//! single background writer thread, so WebSocket & game-tick locks NEVER stall even
//! if Redis is offline or unreachable.

#![allow(dead_code)]

use std::env;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, SyncSender};
use std::sync::{Arc, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const CH_TELEMETRY: &str = "dilly:bus:telemetry";
pub const CH_EVENTS: &str = "dilly:bus:events";
pub const CH_COMMANDS: &str = "dilly:bus:commands";
pub const KEY_REGISTRY: &str = "dilly:metrics:registry";
pub const KEY_EVENT_LOG: &str = "dilly:bus:event_log";

static GLOBAL_BUS: OnceLock<RedisBus> = OnceLock::new();
static EVENTS_TOTAL: AtomicU64 = AtomicU64::new(0);

/// Snapshot returned by each backend's heartbeat sampler.
pub struct Sample {
    pub status: &'static str,
    pub online_players: usize,
    pub active_rooms: usize,
    pub postgres_connected: bool,
    pub detail_json: String,
}

/// Initialise the process-wide bus (idempotent) and return it.
pub fn init_global(service: &str, display_name: &str, port: u16, flagship: bool) -> &'static RedisBus {
    GLOBAL_BUS.get_or_init(|| RedisBus::from_env(service, display_name, port, flagship))
}

pub fn global() -> Option<&'static RedisBus> {
    GLOBAL_BUS.get()
}

pub fn events_total() -> u64 {
    EVENTS_TOTAL.load(Ordering::Relaxed)
}

/// Fire-and-forget live event (no-op when the bus is not initialised / Redis absent).
pub fn emit(kind: &str, severity: &str, summary: &str, payload_json: &str) {
    EVENTS_TOTAL.fetch_add(1, Ordering::Relaxed);
    if let Some(b) = GLOBAL_BUS.get() {
        b.emit_event(kind, severity, summary, payload_json);
    }
}

/// Player activity event for the admin console's "who is doing what" view
/// (stored by dilly-admin-auth in dilly_activity). `kind` is e.g. PLAYER_JOINED, PLAYER_LEFT,
/// SIGN_IN, SIGN_IN_FAILED, CHAT. `ip` and `detail` are optional; `detail` is a short free-text note.
pub fn player_event(kind: &str, severity: &str, player: &str, ip: Option<&str>, detail: &str) {
    let player = player.trim();
    let shown = if player.is_empty() { "unknown player" } else { player };
    let summary = if detail.is_empty() { shown.to_string() } else { format!("{shown}: {detail}") };
    emit(kind, severity, &summary, &player_payload(player, ip, detail));
}

fn player_payload(player: &str, ip: Option<&str>, detail: &str) -> String {
    let mut p = format!("{{\"player\":\"{}\"", json_escape(player));
    if let Some(ip) = ip.filter(|s| !s.is_empty()) {
        p.push_str(&format!(",\"ip\":\"{}\"", json_escape(ip)));
    }
    if !detail.is_empty() {
        p.push_str(&format!(",\"detail\":\"{}\"", json_escape(detail)));
    }
    p.push('}');
    p
}

#[cfg(test)]
mod player_event_tests {
    #[test]
    fn payload_is_escaped_json() {
        assert_eq!(super::player_payload("Ace", None, ""), r#"{"player":"Ace"}"#);
        assert_eq!(
            super::player_payload("a\"b", Some("1.2.3.4"), "room X"),
            r#"{"player":"a\"b","ip":"1.2.3.4","detail":"room X"}"#
        );
    }
}

/// Spawn a 3-second heartbeat thread that samples live game state.
pub fn spawn_heartbeat<F>(sampler: F)
where
    F: Fn() -> Sample + Send + 'static,
{
    let Some(bus) = GLOBAL_BUS.get() else { return };
    if !bus.is_configured() {
        return;
    }
    thread::spawn(move || loop {
        let s = sampler();
        bus.publish_heartbeat(
            s.status,
            s.online_players,
            s.active_rooms,
            events_total(),
            s.postgres_connected,
            &s.detail_json,
        );
        thread::sleep(Duration::from_secs(3));
    });
}

/// Asynchronously persist a key/value in Redis via the background bus writer thread (non-blocking).
pub fn set_kv(key: &str, val: String) {
    if let Some(bus) = GLOBAL_BUS.get() {
        if let Some(ref tx) = bus.inner.tx {
            let _ = tx.try_send(BusOp::SetKv {
                key: key.to_string(),
                val,
            });
        }
    }
}

/// Synchronously read a persisted key from Redis at startup (returns None if Redis unavailable or key absent).
pub fn get_kv_sync(key: &str) -> Option<String> {
    let bus = GLOBAL_BUS.get()?;
    let url = bus.inner.redis_url.as_ref()?;
    let mut stream = redis_connect(url).ok()?;
    let cmd = resp_cmd(&["GET", key]);
    stream.write_all(&cmd).ok()?;
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    if reader.read_line(&mut line).ok()? == 0 {
        return None;
    }
    if !line.starts_with('$') {
        return None;
    }
    let len = line[1..].trim().parse::<isize>().ok()?;
    if len < 0 {
        return None;
    }
    let mut buf = vec![0u8; (len as usize) + 2];
    reader.read_exact(&mut buf).ok()?;
    buf.truncate(len as usize);
    String::from_utf8(buf).ok()
}

enum BusOp {
    Heartbeat {
        pod_key: String,
        reg_field: String,
        ts_ms: String,
        json: String,
    },
    Event {
        json: String,
    },
    SetKv {
        key: String,
        val: String,
    },
}

struct BusInner {
    service: String,
    display_name: String,
    pod_id: String,
    port: u16,
    flagship: bool,
    redis_url: Option<String>,
    redis_ok: AtomicBool,
    started_at: Instant,
    event_seq: AtomicU64,
    tx: Option<SyncSender<BusOp>>,
}

#[derive(Clone)]
pub struct RedisBus {
    inner: Arc<BusInner>,
}

impl RedisBus {
    pub fn from_env(service: &str, display_name: &str, port: u16, flagship: bool) -> Self {
        let pod_id = env::var("HOSTNAME")
            .or_else(|_| env::var("POD_NAME"))
            .unwrap_or_else(|_| format!("{}-local", service));

        let raw_url = env::var("REDIS_URL")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let redis_url = raw_url.map(|u| {
            if u.contains('@') {
                u
            } else if let Ok(pw) = env::var("REDIS_PASSWORD") {
                let pw = pw.trim();
                if !pw.is_empty() {
                    let host_part = u.strip_prefix("redis://").unwrap_or(&u);
                    format!("redis://:{}@{}", pw, host_part)
                } else {
                    u
                }
            } else {
                u
            }
        });

        let (tx_opt, rx_opt) = if redis_url.is_some() {
            let (tx, rx) = mpsc::sync_channel::<BusOp>(512);
            (Some(tx), Some(rx))
        } else {
            (None, None)
        };

        let inner = Arc::new(BusInner {
            service: service.to_string(),
            display_name: display_name.to_string(),
            pod_id,
            port,
            flagship,
            redis_url: redis_url.clone(),
            redis_ok: AtomicBool::new(false),
            started_at: Instant::now(),
            event_seq: AtomicU64::new(1),
            tx: tx_opt,
        });

        if let (Some(url), Some(rx)) = (redis_url, rx_opt) {
            let w_inner = Arc::clone(&inner);
            thread::spawn(move || writer_loop(url, rx, w_inner));
            println!(
                "[RedisBus:{}] Enabled (pod={}, port={})",
                service, inner.pod_id, port
            );
        } else {
            println!(
                "[RedisBus:{}] Standalone mode (set REDIS_URL to join live telemetry & messaging bus)",
                service
            );
        }

        Self { inner }
    }

    pub fn is_configured(&self) -> bool {
        self.inner.redis_url.is_some()
    }

    pub fn is_connected(&self) -> bool {
        self.inner.redis_ok.load(Ordering::Relaxed)
    }

    pub fn service(&self) -> &str {
        &self.inner.service
    }

    pub fn pod_id(&self) -> &str {
        &self.inner.pod_id
    }

    pub fn uptime_sec(&self) -> u64 {
        self.inner.started_at.elapsed().as_secs()
    }

    /// Non-blocking heartbeat push to Redis (`SETEX` + `HSET` + `PUBLISH`).
    pub fn publish_heartbeat(
        &self,
        status: &str,
        online_players: usize,
        active_rooms: usize,
        events_total: u64,
        postgres_connected: bool,
        detail_json: &str,
    ) {
        let Some(ref tx) = self.inner.tx else { return };
        let ts = now_ms();
        let uptime = self.uptime_sec();
        let detail = if detail_json.trim().starts_with('{') {
            detail_json.trim()
        } else {
            "{}"
        };
        let json = format!(
            "{{\"service\":\"{}\",\"displayName\":\"{}\",\"flagship\":{},\"podId\":\"{}\",\"port\":{},\"status\":\"{}\",\"uptimeSec\":{},\"ts\":{},\"onlinePlayers\":{},\"activeRooms\":{},\"eventsTotal\":{},\"redisConnected\":true,\"postgresConnected\":{},\"detail\":{}}}",
            json_escape(&self.inner.service),
            json_escape(&self.inner.display_name),
            self.inner.flagship,
            json_escape(&self.inner.pod_id),
            self.inner.port,
            json_escape(status),
            uptime,
            ts,
            online_players,
            active_rooms,
            events_total,
            postgres_connected,
            detail
        );
        let reg_field = format!("{}:{}", self.inner.service, self.inner.pod_id);
        let pod_key = format!("dilly:metrics:pod:{}", reg_field);
        let _ = tx.try_send(BusOp::Heartbeat {
            pod_key,
            reg_field,
            ts_ms: ts.to_string(),
            json,
        });
    }

    /// Non-blocking live event push to Redis (`LPUSH` + `LTRIM` + `PUBLISH`).
    pub fn emit_event(&self, kind: &str, severity: &str, summary: &str, payload_json: &str) {
        let Some(ref tx) = self.inner.tx else { return };
        let ts = now_ms();
        let seq = self.inner.event_seq.fetch_add(1, Ordering::Relaxed);
        let payload = if payload_json.trim().starts_with('{') {
            payload_json.trim()
        } else {
            "{}"
        };
        let json = format!(
            "{{\"id\":\"{}-{}-{}\",\"ts\":{},\"service\":\"{}\",\"displayName\":\"{}\",\"podId\":\"{}\",\"kind\":\"{}\",\"severity\":\"{}\",\"summary\":\"{}\",\"payload\":{}}}",
            json_escape(&self.inner.service),
            ts,
            seq,
            ts,
            json_escape(&self.inner.service),
            json_escape(&self.inner.display_name),
            json_escape(&self.inner.pod_id),
            json_escape(kind),
            json_escape(severity),
            json_escape(summary),
            payload
        );
        let _ = tx.try_send(BusOp::Event { json });
    }

    /// Spawn a resilient background subscriber on `dilly:bus:commands` and `dilly:bus:events`.
    pub fn spawn_listeners<C, E>(&self, on_command: C, on_peer_event: E)
    where
        C: Fn(&str, &str, &str) + Send + Sync + 'static,
        E: Fn(&str, &str, &str, &str) + Send + Sync + 'static,
    {
        let Some(url) = self.inner.redis_url.clone() else { return };
        let bus = self.clone();
        thread::spawn(move || loop {
            match redis_connect(&url) {
                Ok(mut stream) => {
                    let _ = stream.set_read_timeout(None);
                    let sub = resp_cmd(&["SUBSCRIBE", CH_COMMANDS, CH_EVENTS]);
                    if stream.write_all(&sub).is_err() {
                        bus.inner.redis_ok.store(false, Ordering::Relaxed);
                        thread::sleep(Duration::from_secs(2));
                        continue;
                    }
                    bus.inner.redis_ok.store(true, Ordering::Relaxed);
                    let mut reader = BufReader::new(stream);
                    while let Some(items) = read_resp_array(&mut reader) {
                        if items.len() >= 3 && items[0].eq_ignore_ascii_case("message") {
                            let channel = items[1].as_str();
                            let msg = items[2].as_str();
                            if channel == CH_COMMANDS {
                                let target = extract_json_str(msg, "target")
                                    .unwrap_or_else(|| "all".to_string());
                                if target == "all" || target == bus.inner.service {
                                    let action = extract_json_str(msg, "action")
                                        .unwrap_or_default();
                                    let body = extract_json_str(msg, "message")
                                        .unwrap_or_default();
                                    let from = extract_json_str(msg, "from")
                                        .unwrap_or_else(|| "admin".to_string());
                                    if action == "PING" {
                                        bus.emit_event(
                                            "BUS_PONG",
                                            "INFO",
                                            &format!(
                                                "{} ({}) PONG via Redis Bus (uptime {}s)",
                                                bus.inner.display_name,
                                                bus.inner.pod_id,
                                                bus.uptime_sec()
                                            ),
                                            &format!("{{\"uptimeSec\":{}}}", bus.uptime_sec()),
                                        );
                                    }
                                    on_command(&action, &body, &from);
                                }
                            } else if channel == CH_EVENTS {
                                let src = extract_json_str(msg, "service").unwrap_or_default();
                                if !src.is_empty() && src != bus.inner.service {
                                    let kind = extract_json_str(msg, "kind").unwrap_or_default();
                                    let summary =
                                        extract_json_str(msg, "summary").unwrap_or_default();
                                    on_peer_event(&src, &kind, &summary, msg);
                                }
                            }
                        }
                    }
                    bus.inner.redis_ok.store(false, Ordering::Relaxed);
                }
                Err(_) => {
                    bus.inner.redis_ok.store(false, Ordering::Relaxed);
                }
            }
            thread::sleep(Duration::from_secs(2));
        });
    }
}

fn writer_loop(url: String, rx: mpsc::Receiver<BusOp>, inner: Arc<BusInner>) {
    let mut conn: Option<BufReader<TcpStream>> = None;
    let mut last_attempt = Instant::now() - Duration::from_secs(10);

    for op in rx {
        if conn.is_none() {
            if last_attempt.elapsed() < Duration::from_secs(2) {
                continue;
            }
            last_attempt = Instant::now();
            match redis_connect(&url) {
                Ok(s) => {
                    inner.redis_ok.store(true, Ordering::Relaxed);
                    conn = Some(BufReader::new(s));
                }
                Err(_) => {
                    inner.redis_ok.store(false, Ordering::Relaxed);
                    continue;
                }
            }
        }

        let ok = if let Some(ref mut reader) = conn {
            match op {
                BusOp::Heartbeat {
                    pod_key,
                    reg_field,
                    ts_ms,
                    json,
                } => {
                    exec_cmd(reader, &["SETEX", &pod_key, "15", &json])
                        && exec_cmd(reader, &["HSET", KEY_REGISTRY, &reg_field, &ts_ms])
                        && exec_cmd(reader, &["PUBLISH", CH_TELEMETRY, &json])
                }
                BusOp::Event { json } => {
                    exec_cmd(reader, &["LPUSH", KEY_EVENT_LOG, &json])
                        && exec_cmd(reader, &["LTRIM", KEY_EVENT_LOG, "0", "199"])
                        && exec_cmd(reader, &["PUBLISH", CH_EVENTS, &json])
                }
                BusOp::SetKv { key, val } => exec_cmd(reader, &["SET", &key, &val]),
            }
        } else {
            false
        };

        if !ok {
            conn = None;
            inner.redis_ok.store(false, Ordering::Relaxed);
        } else {
            inner.redis_ok.store(true, Ordering::Relaxed);
        }
    }
}

fn exec_cmd(reader: &mut BufReader<TcpStream>, parts: &[&str]) -> bool {
    let cmd = resp_cmd(parts);
    if reader.get_mut().write_all(&cmd).is_err() {
        return false;
    }
    skip_resp_value(reader)
}

fn skip_resp_value(r: &mut BufReader<TcpStream>) -> bool {
    let mut line = String::new();
    match r.read_line(&mut line) {
        Ok(0) | Err(_) => return false,
        Ok(_) => {}
    }
    if line.starts_with('+') || line.starts_with('-') || line.starts_with(':') {
        return true;
    }
    if line.starts_with('$') {
        let Ok(len) = line[1..].trim().parse::<isize>() else {
            return false;
        };
        if len < 0 {
            return true;
        }
        let mut buf = vec![0u8; len as usize + 2];
        return r.read_exact(&mut buf).is_ok();
    }
    if line.starts_with('*') {
        let Ok(count) = line[1..].trim().parse::<isize>() else {
            return false;
        };
        if count < 0 {
            return true;
        }
        for _ in 0..count {
            if !skip_resp_value(r) {
                return false;
            }
        }
        return true;
    }
    false
}

pub fn parse_redis_url(url: &str) -> (String, Option<String>) {
    let trimmed = url.strip_prefix("redis://").unwrap_or(url);
    let (auth, host_part) = match trimmed.rsplit_once('@') {
        Some((a, h)) => {
            let pass = a.split_once(':').map(|(_, p)| p).unwrap_or(a);
            (
                if pass.is_empty() {
                    None
                } else {
                    Some(pass.to_string())
                },
                h,
            )
        }
        None => (None, trimmed),
    };
    let host_port = host_part.split('/').next().unwrap_or("127.0.0.1:6379");
    let addr = if host_port.contains(':') {
        host_port.to_string()
    } else {
        format!("{}:6379", host_port)
    };
    (addr, auth)
}

pub fn resp_cmd(parts: &[&str]) -> Vec<u8> {
    let mut out = format!("*{}\r\n", parts.len()).into_bytes();
    for p in parts {
        out.extend_from_slice(format!("${}\r\n{}\r\n", p.len(), p).as_bytes());
    }
    out
}

fn redis_connect(url: &str) -> Result<TcpStream, String> {
    let (addr, pass) = parse_redis_url(url);
    let mut s = TcpStream::connect(&addr).map_err(|e| e.to_string())?;
    let _ = s.set_nodelay(true);
    let _ = s.set_read_timeout(Some(Duration::from_secs(3)));
    let _ = s.set_write_timeout(Some(Duration::from_secs(3)));
    if let Some(pw) = pass {
        let auth = resp_cmd(&["AUTH", &pw]);
        s.write_all(&auth).map_err(|e| e.to_string())?;
        let mut buf = [0u8; 64];
        let n = s.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 || !buf[..n].starts_with(b"+OK") {
            return Err("Redis AUTH failed".into());
        }
    }
    Ok(s)
}

fn read_resp_array(r: &mut BufReader<TcpStream>) -> Option<Vec<String>> {
    let mut line = String::new();
    if r.read_line(&mut line).ok()? == 0 {
        return None;
    }
    if !line.starts_with('*') {
        return Some(Vec::new());
    }
    let count: usize = line[1..].trim().parse().ok()?;
    let mut out = Vec::with_capacity(count);
    for _ in 0..count {
        line.clear();
        if r.read_line(&mut line).ok()? == 0 {
            return None;
        }
        if line.starts_with('$') {
            let len: isize = line[1..].trim().parse().ok()?;
            if len < 0 {
                out.push(String::new());
            } else {
                let mut buf = vec![0u8; len as usize + 2];
                r.read_exact(&mut buf).ok()?;
                out.push(String::from_utf8_lossy(&buf[..len as usize]).to_string());
            }
        } else if line.starts_with(':') || line.starts_with('+') {
            out.push(line[1..].trim().to_string());
        }
    }
    Some(out)
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {}
            c => out.push(c),
        }
    }
    out
}

pub fn extract_json_str(json: &str, key: &str) -> Option<String> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    if !after.starts_with('"') {
        return None;
    }
    let bytes = after[1..].as_bytes();
    let mut out = String::new();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            match bytes[i + 1] {
                b'"' => out.push('"'),
                b'\\' => out.push('\\'),
                b'n' => out.push('\n'),
                b'r' => out.push('\r'),
                b't' => out.push('\t'),
                other => out.push(other as char),
            }
            i += 2;
        } else if bytes[i] == b'"' {
            return Some(out);
        } else {
            let ch = after[1 + i..].chars().next()?;
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_redis_urls_with_and_without_auth() {
        assert_eq!(
            parse_redis_url("redis://127.0.0.1:6379"),
            ("127.0.0.1:6379".to_string(), None)
        );
        assert_eq!(
            parse_redis_url("redis://:s3cr3t@redis-ha:6379/0"),
            ("redis-ha:6379".to_string(), Some("s3cr3t".to_string()))
        );
        assert_eq!(
            parse_redis_url("redis://redis-ha"),
            ("redis-ha:6379".to_string(), None)
        );
    }

    #[test]
    fn encodes_resp_commands_and_extracts_json() {
        let cmd = resp_cmd(&["PING", "dilly"]);
        assert_eq!(cmd, b"*2\r\n$4\r\nPING\r\n$5\r\ndilly\r\n");

        let sample = r#"{"target":"all","action":"ANNOUNCE","message":"Hello \"World\"!"}"#;
        assert_eq!(extract_json_str(sample, "target").as_deref(), Some("all"));
        assert_eq!(extract_json_str(sample, "action").as_deref(), Some("ANNOUNCE"));
        assert_eq!(
            extract_json_str(sample, "message").as_deref(),
            Some("Hello \"World\"!")
        );
    }
}
