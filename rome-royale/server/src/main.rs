//! IMPERIUM ROYALE — Authoritative Rust WebSocket Multiplayer Server
//! Zero external crates. Runs 20Hz authoritative Clash Royale matches with:
//! - Quick Matchmaking Queue (`queue`)
//! - Private Friend Duel Room Codes (`create_room` / `join_room`)
//! - Authoritative Elixir, Deck Cycling, Deployment Validation & Combat Simulation
//! - Live Emote Relay (`emote`) & Forfeit (`forfeit`)
//! - HTTP Health (`GET /health`) & ELO Trophy Leaderboard (`GET /api/leaderboard`)
//!
//! Run: cargo run --release --manifest-path rome-royale/server/Cargo.toml -- [port]

mod cards;
use dilly_core::redis_bus;
mod sim;
mod ws;

use sim::BattleSim;
use std::collections::HashMap;
use std::env;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use ws::{compute_ws_accept, encode_frame, json_esc, json_f64, json_str, json_str_array, send_ws_text, try_decode_frame};

struct ClientEntry {
    #[allow(dead_code)]
    id: u64,
    name: String,
    deck: Vec<String>,
    stream: TcpStream,
    room_code: Option<String>,
    side: Option<u8>,
    /// Client address for the admin activity log (display only).
    ip: Option<String>,
}

struct Room {
    #[allow(dead_code)]
    code: String,
    host_id: u64,
    guest_id: Option<u64>,
    sim: Option<BattleSim>,
    started: bool,
    settled: bool,
}

#[derive(Clone)]
struct LeaderRow {
    name: String,
    trophies: i32,
    wins: u32,
    losses: u32,
    crowns: u32,
}

struct HubState {
    next_id: u64,
    clients: HashMap<u64, ClientEntry>,
    queue: Vec<u64>,
    rooms: HashMap<String, Room>,
    leaderboard: HashMap<String, LeaderRow>,
}

impl HubState {
    fn new() -> Self {
        let mut lb = HashMap::new();
        for (name, trophies, wins, losses, crowns) in [
            ("ImperatorCaesar", 1840, 42, 8, 108),
            ("LegateScipio", 1590, 34, 11, 84),
            ("PraetorAurelius", 1360, 27, 13, 66),
            ("TribuneValeria", 1120, 21, 14, 51),
            ("CenturionMaximus", 890, 16, 12, 39),
        ] {
            lb.insert(
                name.to_string(),
                LeaderRow {
                    name: name.to_string(),
                    trophies,
                    wins,
                    losses,
                    crowns,
                },
            );
        }
        Self {
            next_id: 1,
            clients: HashMap::new(),
            queue: Vec::new(),
            rooms: HashMap::new(),
            leaderboard: lb,
        }
    }

    fn gen_room_code(&mut self) -> String {
        const CHARS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.subsec_nanos() as u64)
            .unwrap_or(1337);
        let mut s = nanos ^ self.next_id.wrapping_mul(2654435761);
        for _ in 0..100 {
            let mut code = String::with_capacity(5);
            for _ in 0..5 {
                s = s.wrapping_mul(6364136223846793005).wrapping_add(1);
                let idx = ((s >> 33) as usize) % CHARS.len();
                code.push(CHARS[idx] as char);
            }
            if !self.rooms.contains_key(&code) {
                return code;
            }
        }
        format!("RM{:03}", self.next_id % 1000)
    }

    fn record_result(&mut self, winner_name: &str, loser_name: &str, w_crowns: u8, l_crowns: u8) {
        let w = self
            .leaderboard
            .entry(winner_name.to_string())
            .or_insert_with(|| LeaderRow {
                name: winner_name.to_string(),
                trophies: 100,
                wins: 0,
                losses: 0,
                crowns: 0,
            });
        w.trophies += 30;
        w.wins += 1;
        w.crowns += w_crowns as u32;

        let l = self
            .leaderboard
            .entry(loser_name.to_string())
            .or_insert_with(|| LeaderRow {
                name: loser_name.to_string(),
                trophies: 100,
                wins: 0,
                losses: 0,
                crowns: 0,
            });
        l.trophies = (l.trophies - 18).max(0);
        l.losses += 1;
        l.crowns += l_crowns as u32;
    }

    fn leaderboard_json(&self) -> String {
        let mut rows: Vec<&LeaderRow> = self.leaderboard.values().collect();
        rows.sort_by(|a, b| b.trophies.cmp(&a.trophies));
        let mut out = String::from("{\"players\":[");
        for (i, r) in rows.iter().take(15).enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push_str(&format!(
                "{{\"name\":\"{}\",\"trophies\":{},\"wins\":{},\"losses\":{},\"crowns\":{}}}",
                json_esc(&r.name),
                r.trophies,
                r.wins,
                r.losses,
                r.crowns
            ));
        }
        out.push_str("]}");
        out
    }
}

fn send_to_client(hub: &mut HubState, cid: u64, msg: &str) {
    if let Some(c) = hub.clients.get_mut(&cid) {
        let _ = send_ws_text(&mut c.stream, msg);
    }
}

fn start_room_match(hub: &mut HubState, code: &str) {
    let (host_id, guest_id) = match hub.rooms.get(code) {
        Some(r) => match r.guest_id {
            Some(g) => (r.host_id, g),
            None => return,
        },
        None => return,
    };

    let (blue_name, blue_deck) = match hub.clients.get(&host_id) {
        Some(c) => (c.name.clone(), c.deck.clone()),
        None => return,
    };
    let (red_name, red_deck) = match hub.clients.get(&guest_id) {
        Some(c) => (c.name.clone(), c.deck.clone()),
        None => return,
    };

    let seed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(101);
    let sim = BattleSim::new(
        blue_name.clone(),
        &blue_deck,
        red_name.clone(),
        &red_deck,
        seed,
    );

    if let Some(c) = hub.clients.get_mut(&host_id) {
        c.room_code = Some(code.to_string());
        c.side = Some(0);
    }
    if let Some(c) = hub.clients.get_mut(&guest_id) {
        c.room_code = Some(code.to_string());
        c.side = Some(1);
    }

    let snap_blue = sim.to_snapshot_json(0);
    let snap_red = sim.to_snapshot_json(1);

    if let Some(r) = hub.rooms.get_mut(code) {
        r.sim = Some(sim);
        r.started = true;
        r.settled = false;
    }

    let start_blue = format!(
        "{{\"type\":\"match_start\",\"room\":\"{}\",\"side\":0,\"opponent\":\"{}\"}}",
        json_esc(code),
        json_esc(&red_name)
    );
    let start_red = format!(
        "{{\"type\":\"match_start\",\"room\":\"{}\",\"side\":1,\"opponent\":\"{}\"}}",
        json_esc(code),
        json_esc(&blue_name)
    );
    send_to_client(hub, host_id, &start_blue);
    send_to_client(hub, host_id, &snap_blue);
    send_to_client(hub, guest_id, &start_red);
    send_to_client(hub, guest_id, &snap_red);
}

fn spawn_sim_loop(state: Arc<Mutex<HubState>>) {
    thread::spawn(move || {
        let mut last = Instant::now();
        loop {
            thread::sleep(Duration::from_millis(50)); // 20Hz authoritative tick
            let now = Instant::now();
            let dt = (now - last).as_secs_f64().min(0.1);
            last = now;

            let mut hub = match state.lock() {
                Ok(g) => g,
                Err(_) => continue,
            };

            let codes: Vec<String> = hub.rooms.keys().cloned().collect();
            let mut finished_rooms: Vec<(String, u64, u64, String, String, Option<u8>, u8, u8)> =
                Vec::new();
            let mut outbound: Vec<(u64, String)> = Vec::new();

            for code in codes {
                if let Some(room) = hub.rooms.get_mut(&code) {
                    if !room.started {
                        continue;
                    }
                    let Some(guest_id) = room.guest_id else { continue };
                    let host_id = room.host_id;
                    if let Some(sim) = room.sim.as_mut() {
                        sim.step(dt);
                        outbound.push((host_id, sim.to_snapshot_json(0)));
                        outbound.push((guest_id, sim.to_snapshot_json(1)));
                        if sim.finished && !room.settled {
                            room.settled = true;
                            finished_rooms.push((
                                code.clone(),
                                host_id,
                                guest_id,
                                sim.players[0].name.clone(),
                                sim.players[1].name.clone(),
                                sim.winner,
                                sim.players[0].crowns,
                                sim.players[1].crowns,
                            ));
                        }
                    }
                }
            }

            for (cid, payload) in outbound {
                send_to_client(&mut hub, cid, &payload);
            }

            for (code, host_id, guest_id, b_name, r_name, winner, b_crowns, r_crowns) in finished_rooms {
                if let Some(w) = winner {
                    if w == 0 {
                        hub.record_result(&b_name, &r_name, b_crowns, r_crowns);
                    } else {
                        hub.record_result(&r_name, &b_name, r_crowns, b_crowns);
                    }
                }
                let end_msg = format!(
                    "{{\"type\":\"match_over\",\"winner\":{},\"crowns\":[{},{}]}}",
                    match winner {
                        Some(w) => w.to_string(),
                        None => "null".to_string(),
                    },
                    b_crowns,
                    r_crowns
                );
                send_to_client(&mut hub, host_id, &end_msg);
                send_to_client(&mut hub, guest_id, &end_msg);
                if let Some(c) = hub.clients.get_mut(&host_id) {
                    c.room_code = None;
                    c.side = None;
                }
                if let Some(c) = hub.clients.get_mut(&guest_id) {
                    c.room_code = None;
                    c.side = None;
                }
                hub.rooms.remove(&code);
            }
        }
    });
}

fn handle_ws_message(state: &Arc<Mutex<HubState>>, cid: u64, text: &str) {
    let msg_type = match json_str(text, "type") {
        Some(t) => t,
        None => return,
    };

    let mut hub = match state.lock() {
        Ok(g) => g,
        Err(_) => return,
    };

    // Optional name & deck sync on queue/create/join
    if let Some(name) = json_str(text, "name") {
        let trimmed = name.trim();
        if !trimmed.is_empty() {
            if let Some(c) = hub.clients.get_mut(&cid) {
                let new_name: String = trimmed.chars().take(24).collect();
                if c.name != new_name {
                    // First real name for this connection (or a rename): report who is playing.
                    let first = c.name.starts_with("Legate#");
                    c.name = new_name;
                    redis_bus::player_event(
                        "PLAYER_JOINED", "INFO", &c.name, c.ip.as_deref(),
                        if first { "entered the arena" } else { "changed name" },
                    );
                }
            }
        }
    }
    if let Some(deck) = json_str_array(text, "deck") {
        if deck.len() == 8 {
            if let Some(c) = hub.clients.get_mut(&cid) {
                c.deck = deck;
            }
        }
    }

    match msg_type.as_str() {
        "ping" => {
            send_to_client(&mut hub, cid, "{\"type\":\"pong\"}");
        }
        "leaderboard" => {
            let lb = hub.leaderboard_json();
            let msg = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", lb);
            send_to_client(&mut hub, cid, &msg);
        }
        "queue" => {
            let mut next_q = std::mem::take(&mut hub.queue);
            next_q.retain(|&id| id != cid && hub.clients.contains_key(&id));
            hub.queue = next_q;
            if let Some(other) = hub.queue.pop() {
                if other != cid && hub.clients.contains_key(&other) {
                    let code = hub.gen_room_code();
                    hub.rooms.insert(
                        code.clone(),
                        Room {
                            code: code.clone(),
                            host_id: other,
                            guest_id: Some(cid),
                            sim: None,
                            started: false,
                            settled: false,
                        },
                    );
                    start_room_match(&mut hub, &code);
                    return;
                }
            }
            hub.queue.push(cid);
            send_to_client(&mut hub, cid, "{\"type\":\"queued\"}");
        }
        "cancel_queue" => {
            hub.queue.retain(|&id| id != cid);
            send_to_client(&mut hub, cid, "{\"type\":\"queue_cancelled\"}");
        }
        "create_room" => {
            hub.queue.retain(|&id| id != cid);
            let code = hub.gen_room_code();
            hub.rooms.insert(
                code.clone(),
                Room {
                    code: code.clone(),
                    host_id: cid,
                    guest_id: None,
                    sim: None,
                    started: false,
                    settled: false,
                },
            );
            if let Some(c) = hub.clients.get_mut(&cid) {
                c.room_code = Some(code.clone());
                c.side = Some(0);
            }
            let msg = format!("{{\"type\":\"room_created\",\"code\":\"{}\"}}", json_esc(&code));
            send_to_client(&mut hub, cid, &msg);
        }
        "join_room" => {
            let code = json_str(text, "code")
                .unwrap_or_default()
                .trim()
                .to_uppercase();
            hub.queue.retain(|&id| id != cid);
            let can_join = hub
                .rooms
                .get(&code)
                .map(|r| !r.started && r.guest_id.is_none() && r.host_id != cid)
                .unwrap_or(false);
            if can_join {
                if let Some(r) = hub.rooms.get_mut(&code) {
                    r.guest_id = Some(cid);
                }
                start_room_match(&mut hub, &code);
            } else {
                send_to_client(
                    &mut hub,
                    cid,
                    "{\"type\":\"error\",\"message\":\"Room not found or already in battle.\"}",
                );
            }
        }
        "play_card" => {
            let slot = json_f64(text, "slot").unwrap_or(-1.0) as isize;
            let x = json_f64(text, "x").unwrap_or(-1.0);
            let y = json_f64(text, "y").unwrap_or(-1.0);
            let (room_code, side) = match hub.clients.get(&cid) {
                Some(c) => (c.room_code.clone(), c.side),
                None => return,
            };
            if slot < 0 || slot >= 4 {
                return;
            }
            if let (Some(code), Some(s)) = (room_code, side) {
                if let Some(room) = hub.rooms.get_mut(&code) {
                    if let Some(sim) = room.sim.as_mut() {
                        match sim.play_card(s, slot as usize, x, y) {
                            Ok(card_id) => {
                                let host_id = room.host_id;
                                let guest_id = room.guest_id;
                                let snap_b = sim.to_snapshot_json(0);
                                let snap_r = sim.to_snapshot_json(1);
                                let played = format!(
                                    "{{\"type\":\"card_played\",\"side\":{},\"card\":\"{}\",\"x\":{:.2},\"y\":{:.2}}}",
                                    s, card_id, x, y
                                );
                                send_to_client(&mut hub, host_id, &played);
                                send_to_client(&mut hub, host_id, &snap_b);
                                if let Some(gid) = guest_id {
                                    send_to_client(&mut hub, gid, &played);
                                    send_to_client(&mut hub, gid, &snap_r);
                                }
                            }
                            Err(reason) => {
                                let msg = format!(
                                    "{{\"type\":\"play_rejected\",\"reason\":\"{}\"}}",
                                    reason
                                );
                                send_to_client(&mut hub, cid, &msg);
                            }
                        }
                    }
                }
            }
        }
        "ability" => {
            // Champion ability activation (additive message; older clients never send it).
            let (room_code, side) = match hub.clients.get(&cid) {
                Some(c) => (c.room_code.clone(), c.side),
                None => return,
            };
            if let (Some(code), Some(s)) = (room_code, side) {
                if let Some(room) = hub.rooms.get_mut(&code) {
                    if let Some(sim) = room.sim.as_mut() {
                        match sim.activate_ability(s) {
                            Ok(card_id) => {
                                let host_id = room.host_id;
                                let guest_id = room.guest_id;
                                let snap_b = sim.to_snapshot_json(0);
                                let snap_r = sim.to_snapshot_json(1);
                                let used = format!(
                                    "{{\"type\":\"ability_used\",\"side\":{},\"card\":\"{}\"}}",
                                    s, card_id
                                );
                                send_to_client(&mut hub, host_id, &used);
                                send_to_client(&mut hub, host_id, &snap_b);
                                if let Some(gid) = guest_id {
                                    send_to_client(&mut hub, gid, &used);
                                    send_to_client(&mut hub, gid, &snap_r);
                                }
                            }
                            Err(reason) => {
                                let msg = format!(
                                    "{{\"type\":\"play_rejected\",\"reason\":\"{}\"}}",
                                    reason
                                );
                                send_to_client(&mut hub, cid, &msg);
                            }
                        }
                    }
                }
            }
        }
        "emote" => {
            let emote = json_str(text, "emote").unwrap_or_else(|| "salute".into());
            let (room_code, side) = match hub.clients.get(&cid) {
                Some(c) => (c.room_code.clone(), c.side),
                None => return,
            };
            if let (Some(code), Some(s)) = (room_code, side) {
                let ids = hub.rooms.get(&code).map(|r| (r.host_id, r.guest_id));
                if let Some((hid, gid)) = ids {
                    let msg = format!(
                        "{{\"type\":\"emote\",\"side\":{},\"emote\":\"{}\"}}",
                        s,
                        json_esc(&emote)
                    );
                    send_to_client(&mut hub, hid, &msg);
                    if let Some(g) = gid {
                        send_to_client(&mut hub, g, &msg);
                    }
                }
            }
        }
        "forfeit" => {
            forfeit_client(&mut hub, cid);
        }
        _ => {}
    }
}

fn forfeit_client(hub: &mut HubState, cid: u64) {
    hub.queue.retain(|&id| id != cid);
    let room_code = hub.clients.get(&cid).and_then(|c| c.room_code.clone());
    let Some(code) = room_code else { return };
    if let Some(room) = hub.rooms.remove(&code) {
        let other = if room.host_id == cid {
            room.guest_id
        } else {
            Some(room.host_id)
        };
        if let Some(oid) = other {
            let winner_side = if room.host_id == oid { 0 } else { 1 };
            let msg = format!(
                "{{\"type\":\"match_over\",\"winner\":{},\"crowns\":[{},{}],\"reason\":\"opponent_left\"}}",
                winner_side,
                if winner_side == 0 { 3 } else { 0 },
                if winner_side == 1 { 3 } else { 0 }
            );
            send_to_client(hub, oid, &msg);
            if let Some(c) = hub.clients.get_mut(&oid) {
                c.room_code = None;
                c.side = None;
            }
        }
    }
    if let Some(c) = hub.clients.get_mut(&cid) {
        c.room_code = None;
        c.side = None;
    }
}

fn handle_client(mut stream: TcpStream, state: Arc<Mutex<HubState>>) {
    let _ = stream.set_nodelay(true);
    // Whole request even when the proxy splits it into several packets (dilly_core::http).
    let req = match dilly_core::http::read_request_string(&mut stream) {
        Some(r) => r,
        None => return,
    };

    let client_ip = dilly_core::http::client_ip_for_log(&req, stream.peer_addr().ok());
    // Check for HTTP health / leaderboard endpoints
    let first_line = req.lines().next().unwrap_or("");
    let is_ws = req
        .lines()
        .any(|l| l.to_ascii_lowercase().starts_with("sec-websocket-key:"));

    if !is_ws {
        let (status, body) = if first_line.contains("/api/leaderboard") {
            let body = state
                .lock()
                .map(|h| h.leaderboard_json())
                .unwrap_or_else(|_| "{\"players\":[]}".into());
            ("200 OK", body)
        } else {
            let (online, matches) = state
                .lock()
                .map(|h| (h.clients.len(), h.rooms.len()))
                .unwrap_or((0, 0));
            (
                "200 OK",
                format!(
                    "{{\"ok\":true,\"game\":\"imperium-royale\",\"online\":{},\"rooms\":{}}}",
                    online, matches
                ),
            )
        };
        let resp = format!(
            "HTTP/1.1 {}\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            status,
            body.len(),
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        return;
    }

    // Complete RFC 6455 WebSocket Handshake
    let key = req
        .lines()
        .find_map(|l| {
            let lower = l.to_ascii_lowercase();
            if lower.starts_with("sec-websocket-key:") {
                Some(l.split_once(':')?.1.trim().to_string())
            } else {
                None
            }
        })
        .unwrap_or_default();
    if key.is_empty() {
        return;
    }

    let accept = compute_ws_accept(&key);
    let handshake = format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
        accept
    );
    if stream.write_all(handshake.as_bytes()).is_err() {
        return;
    }

    let writer = match stream.try_clone() {
        Ok(w) => w,
        Err(_) => return,
    };

    let cid = {
        let mut hub = match state.lock() {
            Ok(g) => g,
            Err(_) => return,
        };
        let id = hub.next_id;
        hub.next_id += 1;
        hub.clients.insert(
            id,
            ClientEntry {
                id,
                name: format!("Legate#{}", id),
                deck: Vec::new(),
                stream: writer,
                room_code: None,
                side: None,
                ip: client_ip.clone(),
            },
        );
        let welcome = format!(
            "{{\"type\":\"welcome\",\"id\":{},\"online\":{}}}",
            id,
            hub.clients.len()
        );
        send_to_client(&mut hub, id, &welcome);
        id
    };

    let mut acc: Vec<u8> = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];
    loop {
        match stream.read(&mut chunk) {
            Ok(0) | Err(_) => break,
            Ok(r) => {
                acc.extend_from_slice(&chunk[..r]);
                while let Some((opcode, payload, consumed)) = try_decode_frame(&acc) {
                    acc.drain(..consumed);
                    match opcode {
                        0x1 => {
                            if let Ok(text) = String::from_utf8(payload) {
                                handle_ws_message(&state, cid, &text);
                            }
                        }
                        0x8 => {
                            let close_frame = encode_frame(0x8, &[]);
                            let _ = stream.write_all(&close_frame);
                            break;
                        }
                        0x9 => {
                            let pong = encode_frame(0xA, &payload);
                            let _ = stream.write_all(&pong);
                        }
                        _ => {}
                    }
                }
            }
        }
    }

    if let Ok(mut hub) = state.lock() {
        forfeit_client(&mut hub, cid);
        if let Some(c) = hub.clients.remove(&cid) {
            if !c.name.starts_with("Legate#") {
                redis_bus::player_event("PLAYER_LEFT", "INFO", &c.name, c.ip.as_deref(), "left the arena");
            }
        }
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let port: u16 = args
        .get(1)
        .and_then(|s| s.parse().ok())
        .or_else(|| env::var("PORT").ok().and_then(|s| s.parse().ok()))
        .unwrap_or(8085);

    let state = Arc::new(Mutex::new(HubState::new()));
    spawn_sim_loop(Arc::clone(&state));

    let bus = redis_bus::init_global("rome-royale", "Imperium Royale", port, false);
    {
        let st = Arc::clone(&state);
        redis_bus::spawn_heartbeat(move || {
            let hub = st.lock().unwrap();
            redis_bus::Sample {
                status: "ok",
                online_players: hub.clients.len(),
                active_rooms: hub.rooms.len(),
                postgres_connected: false,
                detail_json: format!(
                    "{{\"queueDepth\":{},\"activeMatches\":{},\"leaderboardSize\":{}}}",
                    hub.queue.len(),
                    hub.rooms.len(),
                    hub.leaderboard.len()
                ),
            }
        });
    }
    {
        let st = Arc::clone(&state);
        bus.spawn_listeners(
            move |action, message, _from| {
                if action == "ANNOUNCE" && !message.trim().is_empty() {
                    let payload = format!(
                        "{{\"type\":\"announcement\",\"from\":\"Dilly Cloud HQ\",\"text\":\"{}\"}}",
                        redis_bus::json_escape(&message.chars().take(200).collect::<String>())
                    );
                    let mut hub = st.lock().unwrap();
                    for c in hub.clients.values_mut() {
                        let _ = send_ws_text(&mut c.stream, &payload);
                    }
                }
            },
            |_src, _kind, _summary, _raw| {},
        );
    }
    redis_bus::emit("SERVICE_STARTED", "INFO", "Imperium Royale arena online", "{}");

    let addr = format!("0.0.0.0:{}", port);
    let listener = TcpListener::bind(&addr).expect("Failed to bind Imperium Royale Rust server");
    println!(
        "[Imperium Royale Rust Server] Authoritative 20Hz arena listening on ws://0.0.0.0:{}",
        port
    );

    for stream in listener.incoming().flatten() {
        let st = Arc::clone(&state);
        thread::spawn(move || handle_client(stream, st));
    }
}
