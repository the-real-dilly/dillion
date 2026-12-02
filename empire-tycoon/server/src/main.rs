//! Empire Tycoon — Zero-Dependency Authoritative Rust Multiplayer Server
//!
//! Powers Global Wall Street Floor, Private 5-Char Syndicate Rooms, Shared Live Stock
//! Exchange with real-time player price impact, Co-op Mega-Projects, Timed Capitalist
//! Sprints, Player Cash Gifts, Room-Wide EP Bull Market Boosts, and Live Leaderboards.

mod redis_bus;
mod ws;

use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use ws::{compute_ws_accept, encode_frame, json_esc, json_f64, json_str, send_ws_text, try_decode_frame};

const GLOBAL_ROOM: &str = "WALLST";

const PROJECT_CATALOG: &[(&str, &str, u32)] = &[
    ("Global Fiber Backbone", "Unlocks 3× Room Revenue Boom (180s) + 3 EP for all partners!", 3),
    ("Orbital Space Elevator", "Unlocks 3× Room Revenue Boom (240s) + 6 EP for all partners!", 6),
    ("Lunar Helium-3 Refinery", "Unlocks 4× Room Revenue Boom (240s) + 12 EP for all partners!", 12),
    ("Dyson Swarm Credit Reserve", "Unlocks 5× Room Revenue Boom (300s) + 25 EP for all partners!", 25),
];

#[derive(Clone)]
struct StockQuote {
    ticker: &'static str,
    name: &'static str,
    sector: &'static str,
    price: f64,
    prev_price: f64,
    base_price: f64,
    volatility: f64,
    history: Vec<f64>,
}

impl StockQuote {
    fn new(ticker: &'static str, name: &'static str, sector: &'static str, base: f64, vol: f64) -> Self {
        Self {
            ticker,
            name,
            sector,
            price: base,
            prev_price: base,
            base_price: base,
            volatility: vol,
            history: vec![base; 16],
        }
    }

    fn apply_trade_impulse(&mut self, is_buy: bool, shares: f64) {
        let clamped = shares.clamp(1.0, 100.0);
        let pct = (0.008 + clamped.ln_1p() * 0.012).min(0.08);
        self.prev_price = self.price;
        if is_buy {
            self.price *= 1.0 + pct;
        } else {
            self.price *= (1.0 - pct).max(0.25);
        }
        self.price = self.price.clamp(self.base_price * 0.25, self.base_price * 6.0);
        self.history.push((self.price * 100.0).round() / 100.0);
        if self.history.len() > 24 {
            self.history.remove(0);
        }
    }

    fn step(&mut self, rng: &mut u64) {
        *rng = rng.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let u = ((*rng >> 33) as f64) / ((1u64 << 31) as f64) * 2.0 - 1.0; // -1..1
        // Gentle mean reversion + random walk
        let revert = (self.base_price - self.price) / self.base_price * 0.045;
        let delta = revert + u * self.volatility;
        self.prev_price = self.price;
        self.price = (self.price * (1.0 + delta)).clamp(self.base_price * 0.28, self.base_price * 5.5);
        self.history.push((self.price * 100.0).round() / 100.0);
        if self.history.len() > 24 {
            self.history.remove(0);
        }
    }

    fn to_json(&self) -> String {
        let pct = if self.prev_price > 0.0 {
            (self.price - self.prev_price) / self.prev_price * 100.0
        } else {
            0.0
        };
        let hist: Vec<String> = self.history.iter().map(|v| format!("{:.2}", v)).collect();
        format!(
            "{{\"ticker\":\"{}\",\"name\":\"{}\",\"sector\":\"{}\",\"price\":{:.2},\"changePct\":{:.2},\"history\":[{}]}}",
            self.ticker,
            json_esc(self.name),
            json_esc(self.sector),
            self.price,
            pct,
            hist.join(",")
        )
    }
}

struct PlayerClient {
    id: u64,
    name: String,
    suit: String,
    room: String,
    valuation_log: f64,
    valuation_display: String,
    rps_display: String,
    ep_total: f64,
    prestige_count: u32,
    sprint_delta_log: f64,
    sprint_delta_display: String,
    stream: TcpStream,
}

struct SyndicateRoom {
    host_id: u64,
    project_tier: usize,
    project_progress: f64, // 0..100
    project_contributors: HashMap<String, f64>,
    sprint_active: bool,
    sprint_remaining_sec: u32,
    sprint_id: u32,
}

impl SyndicateRoom {
    fn new(host_id: u64) -> Self {
        Self {
            host_id,
            project_tier: 0,
            project_progress: 0.0,
            project_contributors: HashMap::new(),
            sprint_active: false,
            sprint_remaining_sec: 0,
            sprint_id: 0,
        }
    }

    fn current_project(&self) -> (&'static str, &'static str, u32) {
        PROJECT_CATALOG[self.project_tier % PROJECT_CATALOG.len()]
    }

    fn add_contribution(&mut self, name: &str, pct: f64) -> Option<(&'static str, u32, f64, u32)> {
        let add = pct.clamp(1.0, 50.0);
        self.project_progress += add;
        *self.project_contributors.entry(name.to_string()).or_insert(0.0) += add;
        if self.project_progress >= 100.0 {
            let (proj_name, _, ep_reward) = self.current_project();
            let mult = if self.project_tier >= 3 {
                5.0
            } else if self.project_tier >= 2 {
                4.0
            } else {
                3.0
            };
            let dur = if self.project_tier >= 1 { 240 } else { 180 };
            self.project_progress = 0.0;
            self.project_tier += 1;
            self.project_contributors.clear();
            return Some((proj_name, ep_reward, mult, dur));
        }
        None
    }
}

#[derive(Clone)]
struct LeaderEntry {
    name: String,
    suit: String,
    valuation_log: f64,
    valuation_display: String,
    rps_display: String,
    ep_total: f64,
    prestige_count: u32,
}

struct Hub {
    next_id: u64,
    rng: u64,
    clients: HashMap<u64, PlayerClient>,
    rooms: HashMap<String, SyndicateRoom>,
    stocks: Vec<StockQuote>,
    leaderboard: HashMap<String, LeaderEntry>,
}

impl Hub {
    fn new() -> Self {
        let seed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0xCAFE_BABE_1234);

        let mut rooms = HashMap::new();
        rooms.insert(GLOBAL_ROOM.to_string(), SyndicateRoom::new(0));

        let stocks = vec![
            StockQuote::new("LMON", "Lemonade Global Corp", "Consumer", 42.50, 0.045),
            StockQuote::new("DILL", "Dilly Venture Holdings", "Conglomerate", 128.00, 0.038),
            StockQuote::new("ORBT", "Orbital Transit Co.", "Aerospace", 310.00, 0.055),
            StockQuote::new("QNTX", "Quantex AI Labs", "Technology", 540.00, 0.062),
            StockQuote::new("AERO", "Helium-3 Galactic", "Space Mining", 890.00, 0.072),
        ];

        let mut leaderboard = HashMap::new();
        for (name, suit, vlog, vdisp, rdisp, ep, prest) in [
            ("Apex Sovereign", "suit_quantum_crown", 16.4, "$25.1Qa", "$140T/s", 2400.0, 9),
            ("Vanderbilt Cloud", "suit_superyacht", 13.8, "$63.0T", "$350B/s", 680.0, 5),
            ("Helios Orbital", "suit_space_admiral", 11.2, "$158B", "$880M/s", 190.0, 3),
            ("MainSt Mogul", "suit_gold_tux", 8.9, "$794M", "$4.4M/s", 42.0, 1),
        ] {
            leaderboard.insert(
                name.to_string(),
                LeaderEntry {
                    name: name.to_string(),
                    suit: suit.to_string(),
                    valuation_log: vlog,
                    valuation_display: vdisp.to_string(),
                    rps_display: rdisp.to_string(),
                    ep_total: ep,
                    prestige_count: prest,
                },
            );
        }

        Self {
            next_id: 1,
            rng: seed ^ 0x9E3779B97F4A7C15,
            clients: HashMap::new(),
            rooms,
            stocks,
            leaderboard,
        }
    }

    fn gen_room_code(&mut self) -> String {
        const CHARS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        for _ in 0..32 {
            let mut s = String::with_capacity(5);
            for _ in 0..5 {
                self.rng = self.rng.wrapping_mul(6364136223846793005).wrapping_add(1);
                let idx = ((self.rng >> 33) as usize) % CHARS.len();
                s.push(CHARS[idx] as char);
            }
            if !self.rooms.contains_key(&s) {
                return s;
            }
        }
        format!("SYN{}", self.next_id)
    }

    fn market_json(&self) -> String {
        let rows: Vec<String> = self.stocks.iter().map(|s| s.to_json()).collect();
        format!("{{\"type\":\"market_tick\",\"stocks\":[{}]}}", rows.join(","))
    }

    fn leaderboard_json(&self) -> String {
        let mut rows: Vec<&LeaderEntry> = self.leaderboard.values().collect();
        rows.sort_by(|a, b| {
            b.valuation_log
                .partial_cmp(&a.valuation_log)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        let items: Vec<String> = rows
            .into_iter()
            .take(15)
            .map(|r| {
                format!(
                    "{{\"name\":\"{}\",\"suit\":\"{}\",\"valuationLog\":{:.3},\"valuationDisplay\":\"{}\",\"rpsDisplay\":\"{}\",\"epTotal\":{:.0},\"prestigeCount\":{}}}",
                    json_esc(&r.name),
                    json_esc(&r.suit),
                    r.valuation_log,
                    json_esc(&r.valuation_display),
                    json_esc(&r.rps_display),
                    r.ep_total,
                    r.prestige_count
                )
            })
            .collect();
        format!("{{\"players\":[{}]}}", items.join(","))
    }

    fn room_state_json(&self, room_code: &str) -> String {
        let mut members: Vec<&PlayerClient> = self
            .clients
            .values()
            .filter(|c| c.room == room_code)
            .collect();
        members.sort_by(|a, b| {
            b.valuation_log
                .partial_cmp(&a.valuation_log)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        let m_json: Vec<String> = members
            .iter()
            .map(|m| {
                format!(
                    "{{\"id\":{},\"name\":\"{}\",\"suit\":\"{}\",\"valuationLog\":{:.3},\"valuationDisplay\":\"{}\",\"rpsDisplay\":\"{}\",\"epTotal\":{:.0},\"prestigeCount\":{},\"sprintDeltaLog\":{:.3},\"sprintDeltaDisplay\":\"{}\"}}",
                    m.id,
                    json_esc(&m.name),
                    json_esc(&m.suit),
                    m.valuation_log,
                    json_esc(&m.valuation_display),
                    json_esc(&m.rps_display),
                    m.ep_total,
                    m.prestige_count,
                    m.sprint_delta_log,
                    json_esc(&m.sprint_delta_display)
                )
            })
            .collect();

        let (proj_name, proj_desc, proj_ep, proj_pct, proj_tier, sprint_active, sprint_rem, sprint_id, host_id) =
            if let Some(rm) = self.rooms.get(room_code) {
                let (pn, pd, pep) = rm.current_project();
                (
                    pn,
                    pd,
                    pep,
                    rm.project_progress,
                    rm.project_tier + 1,
                    rm.sprint_active,
                    rm.sprint_remaining_sec,
                    rm.sprint_id,
                    rm.host_id,
                )
            } else {
                ("Global Fiber Backbone", "", 3, 0.0, 1, false, 0, 0, 0)
            };

        let partner_count = members.len().saturating_sub(1);
        let synergy_pct = (partner_count * 15).min(150);

        format!(
            "{{\"type\":\"room_state\",\"room\":\"{}\",\"hostId\":{},\"onlineTotal\":{},\"synergyPct\":{},\"project\":{{\"tier\":{},\"name\":\"{}\",\"desc\":\"{}\",\"epReward\":{},\"progress\":{:.1}}},\"sprint\":{{\"active\":{},\"remainingSec\":{},\"sprintId\":{}}},\"members\":[{}]}}",
            json_esc(room_code),
            host_id,
            self.clients.len(),
            synergy_pct,
            proj_tier,
            json_esc(proj_name),
            json_esc(proj_desc),
            proj_ep,
            proj_pct,
            sprint_active,
            sprint_rem,
            sprint_id,
            m_json.join(",")
        )
    }

    fn broadcast_room(&mut self, room_code: &str, payload: &str) {
        let ids: Vec<u64> = self
            .clients
            .iter()
            .filter(|(_, c)| c.room == room_code)
            .map(|(&id, _)| id)
            .collect();
        for id in ids {
            if let Some(c) = self.clients.get_mut(&id) {
                let _ = send_ws_text(&mut c.stream, payload);
            }
        }
    }

    fn broadcast_all(&mut self, payload: &str) {
        let ids: Vec<u64> = self.clients.keys().copied().collect();
        for id in ids {
            if let Some(c) = self.clients.get_mut(&id) {
                let _ = send_ws_text(&mut c.stream, payload);
            }
        }
    }

    fn record_leader(&mut self, cid: u64) {
        if let Some(c) = self.clients.get(&cid) {
            if c.name.trim().is_empty() {
                return;
            }
            let entry = LeaderEntry {
                name: c.name.clone(),
                suit: c.suit.clone(),
                valuation_log: c.valuation_log,
                valuation_display: c.valuation_display.clone(),
                rps_display: c.rps_display.clone(),
                ep_total: c.ep_total,
                prestige_count: c.prestige_count,
            };
            self.leaderboard.insert(c.name.clone(), entry);
        }
    }
}

fn send_http(stream: &mut TcpStream, status: &str, content_type: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n{}",
        status,
        content_type,
        body.len(),
        body
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn handle_client(mut stream: TcpStream, hub_arc: Arc<Mutex<Hub>>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut header_buf = [0u8; 4096];
    let n = match stream.read(&mut header_buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let req = String::from_utf8_lossy(&header_buf[..n]);
    let first_line = req.lines().next().unwrap_or("");

    // HTTP Health & Leaderboard endpoints
    let is_ws = req.to_ascii_lowercase().contains("upgrade: websocket");
    if !is_ws {
        if first_line.starts_with("GET /health") {
            let hub = hub_arc.lock().unwrap();
            let body = format!(
                "{{\"ok\":true,\"game\":\"empire-tycoon\",\"online\":{},\"rooms\":{}}}",
                hub.clients.len(),
                hub.rooms.len()
            );
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }
        if first_line.starts_with("GET /api/leaderboard") {
            let hub = hub_arc.lock().unwrap();
            let body = hub.leaderboard_json();
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }
        send_http(
            &mut stream,
            "200 OK",
            "text/plain",
            "Empire Tycoon — Powered by Dilly Cloud\n",
        );
        return;
    }

    // RFC 6455 WebSocket Upgrade Handshake
    let mut ws_key = None;
    for line in req.lines() {
        let lower = line.to_ascii_lowercase();
        if lower.starts_with("sec-websocket-key:") {
            ws_key = line.split_once(':').map(|(_, v)| v.trim().to_string());
            break;
        }
    }
    let key = match ws_key {
        Some(k) => k,
        None => {
            send_http(&mut stream, "400 Bad Request", "text/plain", "Missing Sec-WebSocket-Key");
            return;
        }
    };
    let accept = compute_ws_accept(&key);
    let upgrade = format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
        accept
    );
    if stream.write_all(upgrade.as_bytes()).is_err() {
        return;
    }

    let _ = stream.set_read_timeout(Some(Duration::from_millis(250)));
    let write_clone = match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    };

    let client_id = {
        let mut hub = hub_arc.lock().unwrap();
        let id = hub.next_id;
        hub.next_id += 1;
        hub.clients.insert(
            id,
            PlayerClient {
                id,
                name: format!("Tycoon #{}", id),
                suit: String::new(),
                room: GLOBAL_ROOM.to_string(),
                valuation_log: 1.0,
                valuation_display: "$10".to_string(),
                rps_display: "$0/s".to_string(),
                ep_total: 0.0,
                prestige_count: 0,
                sprint_delta_log: 0.0,
                sprint_delta_display: "$0".to_string(),
                stream: write_clone,
            },
        );
        let online = hub.clients.len();
        let market = hub.market_json();
        let lb = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", hub.leaderboard_json());
        let welcome = format!(
            "{{\"type\":\"welcome\",\"id\":{},\"online\":{},\"room\":\"{}\"}}",
            id, online, GLOBAL_ROOM
        );
        if let Some(c) = hub.clients.get_mut(&id) {
            let _ = send_ws_text(&mut c.stream, &welcome);
            let _ = send_ws_text(&mut c.stream, &market);
            let _ = send_ws_text(&mut c.stream, &lb);
        }
        let rs = hub.room_state_json(GLOBAL_ROOM);
        hub.broadcast_room(GLOBAL_ROOM, &rs);
        redis_bus::emit(
            "PLAYER_JOINED",
            "INFO",
            &format!("Tycoon #{} joined Empire Tycoon ({} online)", id, online),
            &format!("{{\"online\":{}}}", online),
        );
        id
    };

    let mut read_buf: Vec<u8> = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];

    loop {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(m) => {
                read_buf.extend_from_slice(&chunk[..m]);
                while let Some((opcode, payload, consumed)) = try_decode_frame(&read_buf) {
                    read_buf.drain(..consumed);
                    match opcode {
                        0x8 => {
                            let _ = stream.write_all(&encode_frame(0x8, &[]));
                            cleanup_client(&hub_arc, client_id);
                            return;
                        }
                        0x9 => {
                            let _ = stream.write_all(&encode_frame(0xA, &payload));
                        }
                        0x1 => {
                            if let Ok(text) = String::from_utf8(payload) {
                                handle_ws_message(&hub_arc, client_id, &text);
                            }
                        }
                        _ => {}
                    }
                }
            }
            Err(e)
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut =>
            {
                continue;
            }
            Err(_) => break,
        }
    }

    cleanup_client(&hub_arc, client_id);
}

fn cleanup_client(hub_arc: &Arc<Mutex<Hub>>, client_id: u64) {
    let mut hub = hub_arc.lock().unwrap();
    if let Some(removed) = hub.clients.remove(&client_id) {
        let room = removed.room;
        let still_has = hub.clients.values().any(|c| c.room == room);
        if !still_has && room != GLOBAL_ROOM {
            hub.rooms.remove(&room);
        } else {
            let rs = hub.room_state_json(&room);
            hub.broadcast_room(&room, &rs);
        }
    }
}

fn update_client_profile_fields(c: &mut PlayerClient, msg: &str) {
    if let Some(n) = json_str(msg, "name") {
        let trimmed = n.trim();
        if !trimmed.is_empty() {
            c.name = trimmed.chars().take(28).collect();
        }
    }
    if let Some(s) = json_str(msg, "suit") {
        c.suit = s.chars().take(32).collect();
    }
    if let Some(vl) = json_f64(msg, "valuationLog") {
        if vl.is_finite() {
            c.valuation_log = vl;
        }
    }
    if let Some(vd) = json_str(msg, "valuationDisplay") {
        c.valuation_display = vd.chars().take(24).collect();
    }
    if let Some(rd) = json_str(msg, "rpsDisplay") {
        c.rps_display = rd.chars().take(24).collect();
    }
    if let Some(ep) = json_f64(msg, "epTotal") {
        if ep.is_finite() {
            c.ep_total = ep.max(0.0);
        }
    }
    if let Some(pr) = json_f64(msg, "prestigeCount") {
        if pr.is_finite() {
            c.prestige_count = pr.max(0.0) as u32;
        }
    }
    if let Some(sd) = json_f64(msg, "sprintDeltaLog") {
        if sd.is_finite() {
            c.sprint_delta_log = sd;
        }
    }
    if let Some(sdd) = json_str(msg, "sprintDeltaDisplay") {
        c.sprint_delta_display = sdd.chars().take(24).collect();
    }
}

fn handle_ws_message(hub_arc: &Arc<Mutex<Hub>>, client_id: u64, msg: &str) {
    let mtype = match json_str(msg, "type") {
        Some(t) => t,
        None => return,
    };

    let mut hub = hub_arc.lock().unwrap();
    match mtype.as_str() {
        "ping" => {
            if let Some(c) = hub.clients.get_mut(&client_id) {
                let _ = send_ws_text(&mut c.stream, "{\"type\":\"pong\"}");
            }
        }
        "leaderboard" => {
            let lb = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", hub.leaderboard_json());
            if let Some(c) = hub.clients.get_mut(&client_id) {
                let _ = send_ws_text(&mut c.stream, &lb);
            }
        }
        "sync_stats" => {
            let room = if let Some(c) = hub.clients.get_mut(&client_id) {
                update_client_profile_fields(c, msg);
                c.room.clone()
            } else {
                return;
            };
            hub.record_leader(client_id);
            let rs = hub.room_state_json(&room);
            hub.broadcast_room(&room, &rs);
        }
        "join_global" => {
            let old_room = if let Some(c) = hub.clients.get_mut(&client_id) {
                update_client_profile_fields(c, msg);
                let prev = c.room.clone();
                c.room = GLOBAL_ROOM.to_string();
                prev
            } else {
                return;
            };
            hub.record_leader(client_id);
            if old_room != GLOBAL_ROOM {
                let old_rs = hub.room_state_json(&old_room);
                hub.broadcast_room(&old_room, &old_rs);
            }
            let rs = hub.room_state_json(GLOBAL_ROOM);
            hub.broadcast_room(GLOBAL_ROOM, &rs);
        }
        "create_room" => {
            let code = hub.gen_room_code();
            hub.rooms.insert(code.clone(), SyndicateRoom::new(client_id));
            let old_room = if let Some(c) = hub.clients.get_mut(&client_id) {
                update_client_profile_fields(c, msg);
                let prev = c.room.clone();
                c.room = code.clone();
                let created = format!("{{\"type\":\"room_created\",\"code\":\"{}\"}}", code);
                let _ = send_ws_text(&mut c.stream, &created);
                prev
            } else {
                return;
            };
            hub.record_leader(client_id);
            if old_room != code {
                let old_rs = hub.room_state_json(&old_room);
                hub.broadcast_room(&old_room, &old_rs);
            }
            let rs = hub.room_state_json(&code);
            hub.broadcast_room(&code, &rs);
            redis_bus::emit(
                "ROOM_CREATED",
                "INFO",
                &format!("Syndicate room {} opened", code),
                &format!("{{\"room\":\"{}\"}}", code),
            );
        }
        "join_room" => {
            let code = json_str(msg, "code")
                .unwrap_or_default()
                .trim()
                .to_ascii_uppercase();
            if !hub.rooms.contains_key(&code) {
                if let Some(c) = hub.clients.get_mut(&client_id) {
                    let _ = send_ws_text(
                        &mut c.stream,
                        &format!(
                            "{{\"type\":\"error\",\"message\":\"Syndicate Room '{}' not found.\"}}",
                            json_esc(&code)
                        ),
                    );
                }
                return;
            }
            let (old_room, joiner_name) = if let Some(c) = hub.clients.get_mut(&client_id) {
                update_client_profile_fields(c, msg);
                let prev = c.room.clone();
                c.room = code.clone();
                let joined = format!("{{\"type\":\"room_joined\",\"code\":\"{}\"}}", code);
                let _ = send_ws_text(&mut c.stream, &joined);
                (prev, c.name.clone())
            } else {
                return;
            };
            hub.record_leader(client_id);
            if old_room != code {
                let old_rs = hub.room_state_json(&old_room);
                hub.broadcast_room(&old_room, &old_rs);
            }
            let sys = format!(
                "{{\"type\":\"chat_msg\",\"from\":\"SYNDICATE\",\"system\":true,\"text\":\"{} joined the Syndicate! (+15% Partner Synergy)\"}}",
                json_esc(&joiner_name)
            );
            hub.broadcast_room(&code, &sys);
            let rs = hub.room_state_json(&code);
            hub.broadcast_room(&code, &rs);
        }
        "chat" => {
            let text = json_str(msg, "text").unwrap_or_default();
            let trimmed = text.trim();
            if trimmed.is_empty() {
                return;
            }
            let (room, sender_name, suit) = match hub.clients.get(&client_id) {
                Some(c) => (c.room.clone(), c.name.clone(), c.suit.clone()),
                None => return,
            };
            let clean: String = trimmed.chars().take(180).collect();
            let payload = format!(
                "{{\"type\":\"chat_msg\",\"fromId\":{},\"from\":\"{}\",\"suit\":\"{}\",\"system\":false,\"text\":\"{}\"}}",
                client_id,
                json_esc(&sender_name),
                json_esc(&suit),
                json_esc(&clean)
            );
            hub.broadcast_room(&room, &payload);
        }
        "gift_cash" => {
            let target_id = json_f64(msg, "targetId").unwrap_or(0.0) as u64;
            let amount_str = json_str(msg, "amountStr").unwrap_or_else(|| "0".to_string());
            let amount_display = json_str(msg, "amountDisplay").unwrap_or_else(|| "$0".to_string());
            let (room, sender_name) = match hub.clients.get(&client_id) {
                Some(c) => (c.room.clone(), c.name.clone()),
                None => return,
            };
            let target_name = match hub.clients.get(&target_id) {
                Some(t) if t.room == room => t.name.clone(),
                _ => return,
            };
            let gift_payload = format!(
                "{{\"type\":\"cash_gift_received\",\"from\":\"{}\",\"amountStr\":\"{}\",\"amountDisplay\":\"{}\"}}",
                json_esc(&sender_name),
                json_esc(&amount_str),
                json_esc(&amount_display)
            );
            if let Some(t) = hub.clients.get_mut(&target_id) {
                let _ = send_ws_text(&mut t.stream, &gift_payload);
            }
            let feed = format!(
                "{{\"type\":\"chat_msg\",\"from\":\"WIRE DESK\",\"system\":true,\"text\":\"{} wired a {} Capital Grant to {}!\"}}",
                json_esc(&sender_name),
                json_esc(&amount_display),
                json_esc(&target_name)
            );
            hub.broadcast_room(&room, &feed);
        }
        "trigger_bull_boost" => {
            let mult = json_f64(msg, "mult").unwrap_or(3.0).clamp(2.0, 5.0);
            let dur = json_f64(msg, "durationSec").unwrap_or(90.0).clamp(30.0, 300.0) as u32;
            let (room, sender_name) = match hub.clients.get(&client_id) {
                Some(c) => (c.room.clone(), c.name.clone()),
                None => return,
            };
            let ev = format!(
                "{{\"type\":\"bull_boost_started\",\"from\":\"{}\",\"mult\":{:.1},\"durationSec\":{}}}",
                json_esc(&sender_name),
                mult,
                dur
            );
            hub.broadcast_room(&room, &ev);
            let feed = format!(
                "{{\"type\":\"chat_msg\",\"from\":\"WALL STREET\",\"system\":true,\"text\":\"{} ignited a Room-Wide {}× Bull Market Surge ({}s)!\"}}",
                json_esc(&sender_name),
                mult as u32,
                dur
            );
            hub.broadcast_room(&room, &feed);
        }
        "contribute_project" => {
            let pct = json_f64(msg, "amountPct").unwrap_or(10.0).clamp(2.0, 50.0);
            let (room, sender_name) = match hub.clients.get(&client_id) {
                Some(c) => (c.room.clone(), c.name.clone()),
                None => return,
            };
            let completed = if let Some(rm) = hub.rooms.get_mut(&room) {
                rm.add_contribution(&sender_name, pct)
            } else {
                None
            };
            let feed = format!(
                "{{\"type\":\"chat_msg\",\"from\":\"MEGA-PROJECT\",\"system\":true,\"text\":\"{} funded +{:.0}% of the Syndicate Mega-Project!\"}}",
                json_esc(&sender_name),
                pct
            );
            hub.broadcast_room(&room, &feed);
            if let Some((pname, ep_reward, mult, dur)) = completed {
                let done = format!(
                    "{{\"type\":\"project_completed\",\"projectName\":\"{}\",\"epReward\":{},\"mult\":{:.1},\"durationSec\":{}}}",
                    json_esc(pname),
                    ep_reward,
                    mult,
                    dur
                );
                hub.broadcast_room(&room, &done);
                redis_bus::emit(
                    "PROJECT_COMPLETED",
                    "INFO",
                    &format!("Syndicate {} completed Mega-Project {}", room, pname),
                    &format!("{{\"room\":\"{}\",\"project\":\"{}\"}}", json_esc(&room), json_esc(pname)),
                );
            }
            let rs = hub.room_state_json(&room);
            hub.broadcast_room(&room, &rs);
        }
        "start_sprint" => {
            let dur = json_f64(msg, "durationSec").unwrap_or(120.0).clamp(15.0, 300.0) as u32;
            let (room, sender_name) = match hub.clients.get(&client_id) {
                Some(c) => (c.room.clone(), c.name.clone()),
                None => return,
            };
            let sprint_id = if let Some(rm) = hub.rooms.get_mut(&room) {
                if rm.sprint_active {
                    return;
                }
                rm.sprint_active = true;
                rm.sprint_remaining_sec = dur;
                rm.sprint_id += 1;
                rm.sprint_id
            } else {
                return;
            };
            for c in hub.clients.values_mut() {
                if c.room == room {
                    c.sprint_delta_log = 0.0;
                    c.sprint_delta_display = "$0".to_string();
                }
            }
            let ev = format!(
                "{{\"type\":\"sprint_started\",\"sprintId\":{},\"durationSec\":{},\"startedBy\":\"{}\"}}",
                sprint_id,
                dur,
                json_esc(&sender_name)
            );
            hub.broadcast_room(&room, &ev);
            redis_bus::emit(
                "SPRINT_STARTED",
                "INFO",
                &format!("{} started a {}s Capitalist Sprint", sender_name, dur),
                &format!("{{\"room\":\"{}\",\"durationSec\":{}}}", json_esc(&room), dur),
            );
            let rs = hub.room_state_json(&room);
            hub.broadcast_room(&room, &rs);
        }
        "trade_stock" => {
            let ticker = json_str(msg, "ticker").unwrap_or_default().to_ascii_uppercase();
            let action = json_str(msg, "action").unwrap_or_default().to_ascii_lowercase();
            let shares = json_f64(msg, "shares").unwrap_or(1.0);
            let is_buy = action == "buy";
            let mut touched = false;
            for st in &mut hub.stocks {
                if st.ticker == ticker {
                    st.apply_trade_impulse(is_buy, shares);
                    touched = true;
                    break;
                }
            }
            if touched {
                let m = hub.market_json();
                hub.broadcast_all(&m);
                redis_bus::emit(
                    "STOCK_TRADE",
                    "INFO",
                    &format!("{} {} x{:.0} on the Tycoon exchange", if is_buy { "BUY" } else { "SELL" }, ticker, shares),
                    &format!("{{\"ticker\":\"{}\",\"side\":\"{}\",\"shares\":{:.2}}}", json_esc(&ticker), if is_buy { "buy" } else { "sell" }, shares),
                );
            }
        }
        _ => {}
    }
}

fn spawn_ticker_thread(hub_arc: Arc<Mutex<Hub>>) {
    thread::spawn(move || {
        let mut tick_count: u64 = 0;
        loop {
            thread::sleep(Duration::from_secs(1));
            tick_count += 1;
            let mut hub = hub_arc.lock().unwrap();

            // Step shared 5-stock Wall Street exchange every 2 seconds
            if tick_count % 2 == 0 {
                let mut rng = hub.rng;
                for st in &mut hub.stocks {
                    st.step(&mut rng);
                }
                hub.rng = rng;
                if !hub.clients.is_empty() {
                    let market = hub.market_json();
                    hub.broadcast_all(&market);
                }
            }

            // Broadcast refreshed leaderboard every 6 seconds
            if tick_count % 6 == 0 && !hub.clients.is_empty() {
                let lb = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", hub.leaderboard_json());
                hub.broadcast_all(&lb);
            }

            // Tick active Capitalist Sprint timers
            let active_rooms: Vec<String> = hub
                .rooms
                .iter()
                .filter(|(_, r)| r.sprint_active)
                .map(|(k, _)| k.clone())
                .collect();

            for code in active_rooms {
                let ended = if let Some(rm) = hub.rooms.get_mut(&code) {
                    if rm.sprint_remaining_sec > 1 {
                        rm.sprint_remaining_sec -= 1;
                        false
                    } else {
                        rm.sprint_remaining_sec = 0;
                        rm.sprint_active = false;
                        true
                    }
                } else {
                    false
                };

                if ended {
                    let winner = hub
                        .clients
                        .values()
                        .filter(|c| c.room == code)
                        .max_by(|a, b| {
                            a.sprint_delta_log
                                .partial_cmp(&b.sprint_delta_log)
                                .unwrap_or(std::cmp::Ordering::Equal)
                        })
                        .map(|w| (w.id, w.name.clone(), w.sprint_delta_display.clone()));

                    if let Some((wid, wname, wdisp)) = winner {
                        let ev = format!(
                            "{{\"type\":\"sprint_ended\",\"winnerId\":{},\"winnerName\":\"{}\",\"earnedDisplay\":\"{}\",\"epReward\":5}}",
                            wid,
                            json_esc(&wname),
                            json_esc(&wdisp)
                        );
                        hub.broadcast_room(&code, &ev);
                        let feed = format!(
                            "{{\"type\":\"chat_msg\",\"from\":\"SPRINT RESULT\",\"system\":true,\"text\":\"{} WON the Capitalist Sprint ({} earned) and claimed +5 Bonus EP!\"}}",
                            json_esc(&wname),
                            json_esc(&wdisp)
                        );
                        hub.broadcast_room(&code, &feed);
                        redis_bus::emit(
                            "SPRINT_ENDED",
                            "INFO",
                            &format!("{} won a Capitalist Sprint in room {}", wname, code),
                            &format!("{{\"room\":\"{}\",\"winner\":\"{}\"}}", json_esc(&code), json_esc(&wname)),
                        );
                    }
                }
                let rs = hub.room_state_json(&code);
                hub.broadcast_room(&code, &rs);
            }
        }
    });
}

fn main() {
    let port = std::env::args()
        .nth(1)
        .or_else(|| std::env::var("PORT").ok())
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(8086);

    let bind_addr = format!("0.0.0.0:{}", port);
    let listener = TcpListener::bind(&bind_addr).expect("Failed to bind Empire Tycoon server");
    println!(
        "[Empire Tycoon Rust Server] Listening on ws://127.0.0.1:{} (GET /health, /api/leaderboard)",
        port
    );

    let hub = Arc::new(Mutex::new(Hub::new()));
    spawn_ticker_thread(Arc::clone(&hub));

    let bus = redis_bus::init_global("empire-tycoon", "Empire Tycoon", port, false);
    {
        let h = Arc::clone(&hub);
        redis_bus::spawn_heartbeat(move || {
            let hub = h.lock().unwrap();
            let sprints = hub.rooms.values().filter(|r| r.sprint_active).count();
            let syndicates = hub.rooms.len().saturating_sub(1);
            let global_online = hub.clients.values().filter(|c| c.room == GLOBAL_ROOM).count();
            redis_bus::Sample {
                status: "ok",
                online_players: hub.clients.len(),
                active_rooms: syndicates,
                postgres_connected: false,
                detail_json: format!(
                    "{{\"syndicates\":{},\"activeSprints\":{},\"globalRoomOnline\":{},\"stocks\":{},\"leaderboardSize\":{}}}",
                    syndicates,
                    sprints,
                    global_online,
                    hub.stocks.len(),
                    hub.leaderboard.len()
                ),
            }
        });
    }
    {
        let h_cmd = Arc::clone(&hub);
        let h_evt = Arc::clone(&hub);
        bus.spawn_listeners(
            move |action, message, _from| {
                if action == "ANNOUNCE" && !message.trim().is_empty() {
                    let payload = format!(
                        "{{\"type\":\"chat_msg\",\"from\":\"DILLY CLOUD HQ\",\"system\":true,\"text\":\"{}\"}}",
                        json_esc(&message.chars().take(200).collect::<String>())
                    );
                    h_cmd.lock().unwrap().broadcast_all(&payload);
                }
            },
            move |src, kind, summary, _raw| {
                // Cross-game news: Dilly Exchange IPOs/press show up on the Empire Tycoon wire.
                if src == "dilly-exchange" && (kind == "IPO_LISTED" || kind == "PRESS_CONFERENCE") {
                    let payload = format!(
                        "{{\"type\":\"chat_msg\",\"from\":\"DX NEWSWIRE\",\"system\":true,\"text\":\"{}\"}}",
                        json_esc(&summary.chars().take(200).collect::<String>())
                    );
                    h_evt.lock().unwrap().broadcast_all(&payload);
                }
            },
        );
    }
    redis_bus::emit("SERVICE_STARTED", "INFO", "Empire Tycoon online", "{}");

    for incoming in listener.incoming() {
        if let Ok(stream) = incoming {
            let h = Arc::clone(&hub);
            thread::spawn(move || handle_client(stream, h));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stock_buy_and_sell_move_shared_price() {
        let mut st = StockQuote::new("LMON", "Lemonade Global Corp", "Consumer", 100.0, 0.04);
        st.apply_trade_impulse(true, 10.0);
        assert!(st.price > 100.0, "Buy impulse should lift stock price");
        let peak = st.price;
        st.apply_trade_impulse(false, 10.0);
        assert!(st.price < peak, "Sell impulse should drop stock price");
    }

    #[test]
    fn syndicate_project_completes_and_advances_tier() {
        let mut rm = SyndicateRoom::new(1);
        assert!(rm.add_contribution("Alice", 45.0).is_none());
        assert!(rm.add_contribution("Bob", 40.0).is_none());
        let done = rm.add_contribution("Alice", 20.0);
        assert!(done.is_some(), "Project should complete at >= 100%");
        let (name, ep, mult, _dur) = done.unwrap();
        assert_eq!(name, "Global Fiber Backbone");
        assert_eq!(ep, 3);
        assert_eq!(mult, 3.0);
        assert_eq!(rm.project_tier, 1);
        assert_eq!(rm.project_progress, 0.0);
    }
}
