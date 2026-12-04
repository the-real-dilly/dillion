/* ==========================================================================
   DILLY GONE MAD — HA Rust WebSocket Multiplayer Server
   Zero-dependency RFC 6455 WebSocket + Redis Pub/Sub + PostgreSQL + K8s Probes
   Run: cargo run --release --manifest-path dilly-gone-mad/server/Cargo.toml
   ========================================================================== */

use dilly_core::ha;
use dilly_core::redis_bus;

use ha::{pg_escape, HaContext};
use std::collections::HashMap;
use std::env;
use dilly_core::ws::compute_ws_accept;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;

const REDIS_CHANNEL: &str = "dilly:mad:events";

struct Player {
    id: String,
    name: String,
    room: String, // "public" | "RP-CITY" | "RP-DRFT" | "DL-XXXX"
    job: String,  // "Civilian" | "LPPD Officer" | "EMS Medic" | "Mechanic" | "Crime Boss"
    mode: String, // "car" | "foot" | "heli" | "plane" | "boat"
    stream: TcpStream,
    x: f64,
    y: f64,
    z: f64,
    h: f64,
}

struct WorldState {
    next_id: u64,
    players: HashMap<String, Player>,
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let port: u16 = args
        .get(1)
        .and_then(|s| s.parse().ok())
        .or_else(|| env::var("PORT").ok().and_then(|s| s.parse().ok()))
        .unwrap_or(8082);

    let ha_ctx = HaContext::from_env("dilly-gone-mad");

    // Ensure PostgreSQL tables exist if DATABASE_URL is configured
    let _ = ha_ctx.pg_exec(
        "CREATE TABLE IF NOT EXISTS dilly_mad_players (\
            callsign TEXT PRIMARY KEY,\
            last_x DOUBLE PRECISION DEFAULT 0,\
            last_y DOUBLE PRECISION DEFAULT 0,\
            last_z DOUBLE PRECISION DEFAULT 0,\
            mode TEXT DEFAULT 'car',\
            updated_at TIMESTAMPTZ DEFAULT NOW()\
         );\
         CREATE TABLE IF NOT EXISTS dilly_mad_chat (\
            id BIGSERIAL PRIMARY KEY,\
            callsign TEXT NOT NULL,\
            message TEXT NOT NULL,\
            pod_id TEXT NOT NULL,\
            created_at TIMESTAMPTZ DEFAULT NOW()\
         );",
    );

    let state = Arc::new(Mutex::new(WorldState {
        next_id: 1,
        players: HashMap::new(),
    }));

    // Subscribe to Redis Pub/Sub for cross-pod HA fanout (room-isolated)
    {
        let st = Arc::clone(&state);
        ha_ctx.spawn_subscriber(REDIS_CHANNEL.to_string(), move |payload| {
            let room = json_str(payload, "room").unwrap_or_else(|| "public".into());
            let mut g = st.lock().unwrap();
            broadcast_room(&mut g, &room, None, payload);
        });
    }

    let bus = redis_bus::init_global("dilly-gone-mad", "Dilly Gone Mad", port, true);
    {
        let st = Arc::clone(&state);
        let pg = Arc::clone(&ha_ctx.pg_ok);
        redis_bus::spawn_heartbeat(move || {
            let g = st.lock().unwrap();
            let mut rooms = std::collections::HashSet::new();
            for p in g.players.values() {
                rooms.insert(p.room.as_str());
            }
            redis_bus::Sample {
                status: "ok",
                online_players: g.players.len(),
                active_rooms: rooms.len(),
                postgres_connected: pg.load(std::sync::atomic::Ordering::Relaxed),
                detail_json: format!(
                    "{{\"activeSessions\":{},\"rooms\":{}}}",
                    g.players.len(),
                    rooms.len()
                ),
            }
        });
    }
    {
        let st = Arc::clone(&state);
        bus.spawn_listeners(
            move |action, message, _from| {
                if action == "ANNOUNCE" && !message.trim().is_empty() {
                    let ev = format!(
                        "{{\"type\":\"chat\",\"from\":\"Dilly Cloud HQ\",\"text\":\"{}\",\"room\":\"public\"}}",
                        redis_bus::json_escape(&message.chars().take(200).collect::<String>())
                    );
                    let mut g = st.lock().unwrap();
                    let rooms: Vec<String> = g.players.values().map(|p| p.room.clone()).collect();
                    let unique: std::collections::HashSet<String> = rooms.into_iter().collect();
                    for rm in unique {
                        broadcast_room(&mut g, &rm, None, &ev);
                    }
                }
            },
            |_src, _kind, _summary, _raw| {},
        );
    }
    redis_bus::emit("SERVICE_STARTED", "INFO", "Dilly Gone Mad flagship online", "{}");

    let addr = format!("0.0.0.0:{}", port);
    let listener = TcpListener::bind(&addr).expect("Failed to bind Dilly Gone Mad HA server");
    println!(
        "[Dilly Gone Mad HA Server] Listening on ws://0.0.0.0:{} (pod: {})",
        port, ha_ctx.pod_id
    );

    for stream in listener.incoming().flatten() {
        let st = Arc::clone(&state);
        let ctx = ha_ctx.clone();
        thread::spawn(move || handle_client(stream, st, ctx));
    }
}

fn handle_client(mut stream: TcpStream, state: Arc<Mutex<WorldState>>, ha_ctx: HaContext) {
    let _ = stream.set_nodelay(true);
    // Whole request even when the proxy splits it into several packets (dilly_core::http).
    let req = match dilly_core::http::read_request_string(&mut stream) {
        Some(r) => r,
        None => return,
    };

    let client_ip = dilly_core::http::client_ip_for_log(&req, stream.peer_addr().ok());
    let ws_key = req.lines().find_map(|line| {
        if line.to_ascii_lowercase().starts_with("sec-websocket-key:") {
            Some(line.split_once(':')?.1.trim().to_string())
        } else {
            None
        }
    });

    // Kubernetes /healthz, /readyz, and status check
    let Some(key) = ws_key else {
        let cnt = state.lock().unwrap().players.len();
        let body = ha_ctx.health_json("dilly-gone-mad-server", cnt);
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = stream.write_all(resp.as_bytes());
        return;
    };

    let accept = compute_ws_accept(&key);
    let hs = format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
        accept
    );
    if stream.write_all(hs.as_bytes()).is_err() {
        return;
    }

    let write_stream = match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    };

    let pid = {
        let mut g = state.lock().unwrap();
        let id = format!("dm-{}-{:04x}", &ha_ctx.pod_id.chars().take(6).collect::<String>(), g.next_id);
        g.next_id += 1;
        g.players.insert(
            id.clone(),
            Player {
                id: id.clone(),
                name: "Driver".to_string(),
                room: "public".to_string(),
                job: "Civilian".to_string(),
                mode: "car".to_string(),
                stream: write_stream,
                x: 0.0,
                y: 0.0,
                z: 0.0,
                h: 0.0,
            },
        );
        id
    };

    while let Some(msg) = read_ws_frame(&mut stream) {
        process_message(&pid, &msg, &state, &ha_ctx, client_ip.as_deref());
    }

    // Disconnect cleanup (room-scoped)
    let leave_msg = {
        let mut g = state.lock().unwrap();
        if let Some(p) = g.players.remove(&pid) {
            redis_bus::player_event("PLAYER_LEFT", "INFO", &p.name, client_ip.as_deref(), &format!("left room {}", p.room));
            let m = format!("{{\"type\":\"leave\",\"id\":\"{}\",\"room\":\"{}\"}}", pid, escape_json(&p.room));
            broadcast_room(&mut g, &p.room, None, &m);
            Some(m)
        } else {
            None
        }
    };
    if let Some(m) = leave_msg {
        ha_ctx.publish(REDIS_CHANNEL, &m);
    }
}

fn process_message(pid: &str, raw: &str, state: &Arc<Mutex<WorldState>>, ha_ctx: &HaContext, ip: Option<&str>) {
    let mtype = json_str(raw, "type").unwrap_or_default();
    match mtype.as_str() {
        "join" => {
            let name = json_str(raw, "name")
                .map(|s| sanitize(&s, 18))
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Driver".to_string());
            let room = json_str(raw, "room")
                .map(|s| sanitize(&s, 20).to_ascii_uppercase())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "PUBLIC".to_string());
            let job = json_str(raw, "job")
                .map(|s| sanitize(&s, 20))
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Civilian".to_string());
            let mode = json_str(raw, "mode").unwrap_or_else(|| "car".to_string());
            let x = json_num(raw, "x").unwrap_or(0.0);
            let y = json_num(raw, "y").unwrap_or(0.0);
            let z = json_num(raw, "z").unwrap_or(0.0);
            let h = json_num(raw, "h").unwrap_or(0.0);

            let join_ev = {
                let mut g = state.lock().unwrap();
                if let Some(p) = g.players.get_mut(pid) {
                    p.name = name.clone();
                    p.room = room.clone();
                    p.job = job.clone();
                    p.mode = mode.clone();
                    p.x = x; p.y = y; p.z = z; p.h = h;
                }
                let list: Vec<String> = g
                    .players
                    .values()
                    .filter(|p| p.id != pid && p.room == room)
                    .map(|p| {
                        format!(
                            "{{\"id\":\"{}\",\"name\":\"{}\",\"job\":\"{}\",\"mode\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"z\":{:.2},\"h\":{:.3}}}",
                            p.id, escape_json(&p.name), escape_json(&p.job), escape_json(&p.mode), p.x, p.y, p.z, p.h
                        )
                    })
                    .collect();
                let welcome = format!(
                    "{{\"type\":\"welcome\",\"id\":\"{}\",\"pod\":\"{}\",\"room\":\"{}\",\"players\":[{}]}}",
                    pid, escape_json(&ha_ctx.pod_id), escape_json(&room), list.join(",")
                );
                let join_ev = format!(
                    "{{\"type\":\"player_join\",\"room\":\"{}\",\"player\":{{\"id\":\"{}\",\"name\":\"{}\",\"job\":\"{}\",\"mode\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"z\":{:.2},\"h\":{:.3}}}}}",
                    escape_json(&room), pid, escape_json(&name), escape_json(&job), escape_json(&mode), x, y, z, h
                );
                if let Some(p) = g.players.get_mut(pid) {
                    let _ = send_ws_text(&mut p.stream, &welcome);
                }
                broadcast_room(&mut g, &room, Some(pid), &join_ev);
                join_ev
            };
            ha_ctx.publish(REDIS_CHANNEL, &join_ev);
            redis_bus::player_event("PLAYER_JOINED", "INFO", &name, ip, &format!("joined room {room} as {job} ({mode})"));
            ha_ctx.pg_exec_async(format!(
                "INSERT INTO dilly_mad_players (callsign, last_x, last_y, last_z, mode, updated_at) \
                 VALUES ('{}', {:.2}, {:.2}, {:.2}, '{}', NOW()) \
                 ON CONFLICT (callsign) DO UPDATE SET last_x=EXCLUDED.last_x, last_y=EXCLUDED.last_y, last_z=EXCLUDED.last_z, mode=EXCLUDED.mode, updated_at=NOW();",
                pg_escape(&name), x, y, z, pg_escape(&mode)
            ));
        }
        "state" => {
            let x = json_num(raw, "x").unwrap_or(0.0);
            let y = json_num(raw, "y").unwrap_or(0.0);
            let z = json_num(raw, "z").unwrap_or(0.0);
            let h = json_num(raw, "h").unwrap_or(0.0);
            let mode = json_str(raw, "mode").unwrap_or_else(|| "car".to_string());
            let job_in = json_str(raw, "job");
            let ev = {
                let mut g = state.lock().unwrap();
                let (mut nm, mut rm, mut jb) = ("Driver".to_string(), "PUBLIC".to_string(), "Civilian".to_string());
                if let Some(p) = g.players.get_mut(pid) {
                    p.x = x; p.y = y; p.z = z; p.h = h; p.mode = mode.clone();
                    if let Some(j) = job_in { p.job = sanitize(&j, 20); }
                    nm = p.name.clone(); rm = p.room.clone(); jb = p.job.clone();
                }
                let ev = format!(
                    "{{\"type\":\"state\",\"room\":\"{}\",\"id\":\"{}\",\"name\":\"{}\",\"job\":\"{}\",\"mode\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"z\":{:.2},\"h\":{:.3}}}",
                    escape_json(&rm), pid, escape_json(&nm), escape_json(&jb), escape_json(&mode), x, y, z, h
                );
                broadcast_room(&mut g, &rm, Some(pid), &ev);
                ev
            };
            ha_ctx.publish(REDIS_CHANNEL, &ev);
        }
        "chat" => {
            let text = json_str(raw, "text").map(|s| sanitize(&s, 140)).unwrap_or_default();
            if text.is_empty() { return; }
            let (sender, ev) = {
                let mut g = state.lock().unwrap();
                let (sender, rm, jb) = g.players.get(pid)
                    .map(|p| (p.name.clone(), p.room.clone(), p.job.clone()))
                    .unwrap_or_else(|| ("Driver".into(), "PUBLIC".into(), "Civilian".into()));
                let ev = format!(
                    "{{\"type\":\"chat\",\"room\":\"{}\",\"name\":\"{}\",\"job\":\"{}\",\"text\":\"{}\"}}",
                    escape_json(&rm), escape_json(&sender), escape_json(&jb), escape_json(&text)
                );
                broadcast_room(&mut g, &rm, None, &ev);
                (sender, ev)
            };
            ha_ctx.publish(REDIS_CHANNEL, &ev);
            redis_bus::player_event("CHAT", "INFO", &sender, ip, &text);
            ha_ctx.pg_exec_async(format!(
                "INSERT INTO dilly_mad_chat (callsign, message, pod_id) VALUES ('{}', '{}', '{}');",
                pg_escape(&sender), pg_escape(&text), pg_escape(&ha_ctx.pod_id)
            ));
        }
        _ => {}
    }
}

fn broadcast_room(g: &mut WorldState, room: &str, exclude: Option<&str>, msg: &str) {
    let mut dead = Vec::new();
    for (id, p) in g.players.iter_mut() {
        if p.room != room || exclude == Some(id.as_str()) { continue; }
        if send_ws_text(&mut p.stream, msg).is_err() {
            dead.push(id.clone());
        }
    }
    for id in dead {
        g.players.remove(&id);
    }
}

// ---------- RFC 6455 WebSocket Framing & Helpers ----------
fn read_ws_frame(stream: &mut TcpStream) -> Option<String> {
    let mut hdr = [0u8; 2];
    stream.read_exact(&mut hdr).ok()?;
    let opcode = hdr[0] & 0x0f;
    if opcode == 8 { return None; }
    let masked = (hdr[1] & 0x80) != 0;
    let mut len = (hdr[1] & 0x7f) as usize;
    if len == 126 {
        let mut ext = [0u8; 2];
        stream.read_exact(&mut ext).ok()?;
        len = u16::from_be_bytes(ext) as usize;
    } else if len == 127 {
        let mut ext = [0u8; 8];
        stream.read_exact(&mut ext).ok()?;
        len = u64::from_be_bytes(ext) as usize;
    }
    if len > 65536 { return None; }
    let mut mask = [0u8; 4];
    if masked { stream.read_exact(&mut mask).ok()?; }
    let mut payload = vec![0u8; len];
    stream.read_exact(&mut payload).ok()?;
    if masked {
        for i in 0..len { payload[i] ^= mask[i % 4]; }
    }
    if opcode == 9 {
        let _ = stream.write_all(&[0x8a, 0x00]);
        return Some(String::new());
    }
    Some(String::from_utf8_lossy(&payload).to_string())
}

fn send_ws_text(stream: &mut TcpStream, msg: &str) -> std::io::Result<()> {
    let b = msg.as_bytes();
    let mut frame = Vec::with_capacity(b.len() + 10);
    frame.push(0x81);
    if b.len() < 126 {
        frame.push(b.len() as u8);
    } else if b.len() < 65536 {
        frame.push(126);
        frame.extend_from_slice(&(b.len() as u16).to_be_bytes());
    } else {
        frame.push(127);
        frame.extend_from_slice(&(b.len() as u64).to_be_bytes());
    }
    frame.extend_from_slice(b);
    stream.write_all(&frame)
}

fn json_str(raw: &str, key: &str) -> Option<String> {
    let pat = format!("\"{}\"", key);
    let idx = raw.find(&pat)?;
    let rest = &raw[idx + pat.len()..];
    let colon = rest.find(':')?;
    let val = rest[colon + 1..].trim_start();
    if !val.starts_with('"') { return None; }
    let mut out = String::new();
    let mut esc = false;
    for ch in val[1..].chars() {
        if esc { out.push(ch); esc = false; }
        else if ch == '\\' { esc = true; }
        else if ch == '"' { return Some(out); }
        else { out.push(ch); }
    }
    None
}

fn json_num(raw: &str, key: &str) -> Option<f64> {
    let pat = format!("\"{}\"", key);
    let idx = raw.find(&pat)?;
    let rest = &raw[idx + pat.len()..];
    let colon = rest.find(':')?;
    let val = rest[colon + 1..].trim_start();
    let end = val.find(|c: char| !matches!(c, '0'..='9' | '-' | '.' | 'e' | 'E' | '+')).unwrap_or(val.len());
    val[..end].parse().ok()
}

fn sanitize(s: &str, max_len: usize) -> String {
    s.chars().filter(|c| !c.is_control() && *c != '<' && *c != '>').take(max_len).collect()
}

fn escape_json(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

