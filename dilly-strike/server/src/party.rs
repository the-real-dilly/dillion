/* ==========================================================================
   Casual parties, matchmaking and bots (socket side; the pure rules are in casual.rs).

   Client -> server
     party        {name, map, code, agent}  join/create the lobby `code` (pre-match)
     party_map    {map}                     host picks the lobby's map
     party_leave  {}
     queue        {name, map}               host (or a solo player) starts matchmaking
     queue_cancel {}
     leave_match  {}                        back to the lobby (or idle) from a match
     bot_state    {bots:[{id,x,y,z,yaw}]}   match host: positions of the bots it simulates
     bot_hit      {bot, target, dmg, hs}    match host: a bot shot someone
     hit          {target, dmg, hs, weapon} as before; in a match the target may be a bot
   Server -> client
     party        {code, host, map, queued, members:[{id,name,agent,host}]}
     party_error  {text}
     queue        {queued, waited_ms, fill_in_ms, players}
     match_start  {id, match, map, team, host, alpha, omega, players, bots}
     bot_add      {bot, host} / bot_remove {id} / bot_host {bots}
     state / player_join / leave / damaged / kill / chat as in a public room

   Everyone in a party plays on the same team. The match host's game runs the bot AI
   (it has the map colliders and line of sight); damage, kills and scores stay here.
   Parties and matches live on this pod only (the DMZ runs a single Strike server).
   ========================================================================== */

use super::{maps, pg_escape, MapDef, MatchState, Player, Room};
use dilly_strike_server::casual::{self, Group, TEAM_SIZE};
use dilly_strike_server::util::{encode_frame, json_esc, json_f64, json_str, Json};
use std::io::Write;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Phase {
    Idle,
    Lobby,
    Queue,
    Match,
}

pub struct Party {
    pub host: String,
    pub map: &'static MapDef,
}

pub struct Queued {
    /// party code, or "@<player id>" for a solo player
    pub key: String,
    pub map: &'static MapDef,
    pub since: u64,
}

pub struct Bot {
    pub id: String,
    pub name: String,
    pub team: String,
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub yaw: f64,
    pub hp: i32,
    pub armor: i32,
    pub kills: u32,
    pub deaths: u32,
}

pub struct Casual {
    pub map: &'static MapDef,
    /// player whose game simulates the bots
    pub host: String,
    pub bots: Vec<Bot>,
    pub next_bot: u32,
}

/// Room key of a player who is not in any match room (nobody else is in it).
pub fn idle_room(pid: &str) -> String {
    format!("~{}", pid)
}

fn deliver(g: &mut MatchState, pid: &str, json: &str) {
    if let Some(p) = g.players.get_mut(pid) {
        let _ = p.stream.write_all(&encode_frame(0x1, json.as_bytes()));
    }
}

fn room_send(g: &mut MatchState, room: &str, json: &str, except: Option<&str>) {
    let frame = encode_frame(0x1, json.as_bytes());
    for (id, p) in g.players.iter_mut() {
        if p.lobby == room && p.phase == Phase::Match && except.map_or(true, |e| e != id) {
            let _ = p.stream.write_all(&frame);
        }
    }
}

fn player_json(p: &Player) -> String {
    format!(
        "{{\"id\":\"{}\",\"name\":\"{}\",\"team\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"z\":{:.2},\"yaw\":{:.2},\"weapon\":\"{}\",\"hp\":{},\"kills\":{},\"deaths\":{}}}",
        json_esc(&p.id), json_esc(&p.name), json_esc(&p.team), p.x, p.y, p.z, p.yaw, json_esc(&p.weapon), p.hp, p.kills, p.deaths
    )
}

fn bot_json(b: &Bot) -> String {
    format!(
        "{{\"id\":\"{}\",\"name\":\"{}\",\"team\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"z\":{:.2},\"yaw\":{:.2},\"weapon\":\"vandal\",\"hp\":{},\"kills\":{},\"deaths\":{},\"bot\":true}}",
        json_esc(&b.id), json_esc(&b.name), json_esc(&b.team), b.x, b.y, b.z, b.yaw, b.hp, b.kills, b.deaths
    )
}

fn members(g: &MatchState, code: &str) -> Vec<String> {
    let mut v: Vec<(&String, &Player)> = g.players.iter().filter(|(_, p)| p.party == code).collect();
    v.sort_by(|a, b| a.0.cmp(b.0));
    v.into_iter().map(|(id, _)| id.clone()).collect()
}

/// Players of a queued group who are still waiting.
fn group_members(g: &MatchState, key: &str) -> Vec<String> {
    match key.strip_prefix('@') {
        Some(pid) => g.players.get(pid).filter(|p| p.phase == Phase::Queue).map(|_| vec![pid.to_string()]).unwrap_or_default(),
        None => members(g, key).into_iter().filter(|id| g.players[id].phase == Phase::Queue).collect(),
    }
}

fn send_party(g: &mut MatchState, code: &str) {
    let Some(party) = g.parties.get(code) else { return };
    let (host, map) = (party.host.clone(), party.map);
    let queued = g.queue.iter().any(|q| q.key == code);
    let ids = members(g, code);
    let list: Vec<String> = ids
        .iter()
        .map(|id| {
            let p = &g.players[id];
            format!(
                "{{\"id\":\"{}\",\"name\":\"{}\",\"agent\":\"{}\",\"host\":{},\"in_match\":{}}}",
                json_esc(id), json_esc(&p.name), json_esc(&p.agent), *id == host, p.phase == Phase::Match
            )
        })
        .collect();
    let tail = format!(
        "\"code\":\"{}\",\"host\":\"{}\",\"map\":\"{}\",\"queued\":{},\"members\":[{}]}}",
        json_esc(code), json_esc(&host), map.id, queued, list.join(",")
    );
    for id in ids {
        // "you": the recipient's own id, so the menu can tell itself apart from friends
        let msg = format!("{{\"type\":\"party\",\"you\":\"{}\",{}", json_esc(&id), tail);
        deliver(g, &id, &msg);
    }
}

fn clean_name(raw: Option<String>) -> Option<String> {
    let c: String = raw?.trim().chars().filter(|c| !c.is_control()).take(16).collect();
    (!c.is_empty()).then_some(c)
}

fn clean_agent(raw: Option<String>) -> String {
    raw.unwrap_or_default().chars().filter(|c| c.is_ascii_alphanumeric()).take(16).collect()
}

/* ---------------- lobby (party) ---------------- */

fn join_party(g: &mut MatchState, pid: &str, text: &str) {
    let code = super::clean_lobby(json_str(text, "code").as_deref());
    if code.is_empty() {
        deliver(g, pid, "{\"type\":\"party_error\",\"text\":\"Lobby codes are 3-12 letters or numbers.\"}");
        return;
    }
    if g.players.get(pid).map_or(true, |p| p.phase == Phase::Match) {
        return;
    }
    if g.players[pid].party == code {
        // refresh name / agent only
    } else {
        if members(g, &code).len() >= TEAM_SIZE {
            deliver(g, pid, "{\"type\":\"party_error\",\"text\":\"That lobby is full (5 players).\"}");
            return;
        }
        leave_queue(g, pid);
        leave_party(g, pid);
    }
    let map = maps::resolve(json_str(text, "map").as_deref());
    let queued = g.queue.iter().any(|q| q.key == code);
    let p = g.players.get_mut(pid).unwrap();
    if let Some(n) = clean_name(json_str(text, "name")) {
        p.name = n;
    }
    let agent = clean_agent(json_str(text, "agent"));
    if !agent.is_empty() {
        p.agent = agent;
    }
    p.party = code.clone();
    p.phase = if queued { Phase::Queue } else { Phase::Lobby };
    p.lobby = idle_room(pid);
    g.parties.entry(code.clone()).or_insert_with(|| Party { host: pid.to_string(), map });
    send_party(g, &code);
}

/// Leave the current party (not the match). A new host is picked if the host leaves.
fn leave_party(g: &mut MatchState, pid: &str) {
    let Some(code) = g.players.get_mut(pid).map(|p| std::mem::take(&mut p.party)) else { return };
    if code.is_empty() {
        return;
    }
    if let Some(p) = g.players.get_mut(pid) {
        if p.phase != Phase::Match {
            p.phase = Phase::Idle;
        }
    }
    let rest = members(g, &code);
    if rest.is_empty() {
        g.parties.remove(&code);
        g.queue.retain(|q| q.key != code);
        return;
    }
    if g.parties.get(&code).map_or(false, |p| p.host == pid) {
        // prefer someone still in the lobby as the new host
        let next = rest.iter().find(|id| g.players[*id].phase != Phase::Match).unwrap_or(&rest[0]).clone();
        g.parties.get_mut(&code).unwrap().host = next;
    }
    if group_members(g, &code).is_empty() {
        g.queue.retain(|q| q.key != code);
    }
    send_party(g, &code);
}

/* ---------------- queue ---------------- */

fn queue(g: &mut MatchState, pid: &str, text: &str, now: u64) {
    let Some(p) = g.players.get_mut(pid) else { return };
    if p.phase == Phase::Match || p.phase == Phase::Queue {
        return;
    }
    if let Some(n) = clean_name(json_str(text, "name")) {
        p.name = n;
    }
    let agent = clean_agent(json_str(text, "agent"));
    if !agent.is_empty() {
        p.agent = agent;
    }
    let code = p.party.clone();
    if code.is_empty() {
        p.phase = Phase::Queue;
        p.lobby = idle_room(pid);
        let map = maps::resolve(json_str(text, "map").as_deref());
        g.queue.push(Queued { key: format!("@{}", pid), map, since: now });
        queue_status(g, now);
        return;
    }
    // friends already in a match: drop straight in with them (takes a bot slot on their team)
    if members(g, &code).iter().any(|id| g.players[id].phase == Phase::Match) {
        join_party_match(g, pid, &code);
        return;
    }
    let Some(party) = g.parties.get(&code) else { return };
    if party.host != pid {
        deliver(g, pid, "{\"type\":\"party_error\",\"text\":\"The lobby host starts the match.\"}");
        return;
    }
    let map = party.map;
    for id in members(g, &code) {
        let m = g.players.get_mut(&id).unwrap();
        if m.phase == Phase::Lobby {
            m.phase = Phase::Queue;
        }
    }
    g.queue.push(Queued { key: code.clone(), map, since: now });
    send_party(g, &code);
    queue_status(g, now);
}

fn join_party_match(g: &mut MatchState, pid: &str, code: &str) {
    let Some(mate) = members(g, code).into_iter().find(|id| g.players[id].phase == Phase::Match) else { return };
    let (mid, team) = (g.players[&mate].lobby.clone(), g.players[&mate].team.clone());
    let Some(m) = g.matches.get_mut(&mid) else { return };
    let Some(i) = m.bots.iter().rposition(|b| b.team == team) else {
        deliver(g, pid, "{\"type\":\"party_error\",\"text\":\"Your party's team is full right now.\"}");
        return;
    };
    let bid = m.bots.remove(i).id;
    room_send(g, &mid, &format!("{{\"type\":\"bot_remove\",\"id\":\"{}\"}}", json_esc(&bid)), None);
    let idx = humans(g, &mid).iter().filter(|id| g.players[*id].team == team).count();
    put_in_match(g, pid, &mid, &team, idx);
    let join = format!("{{\"type\":\"player_join\",\"player\":{}}}", player_json(&g.players[pid]));
    room_send(g, &mid, &join, Some(pid));
    send_match_start(g, pid, &mid);
    send_party(g, code);
}

fn leave_queue(g: &mut MatchState, pid: &str) {
    let Some(p) = g.players.get(pid) else { return };
    if p.phase != Phase::Queue {
        return;
    }
    let code = p.party.clone();
    if code.is_empty() {
        g.queue.retain(|q| q.key != format!("@{}", pid));
        g.players.get_mut(pid).unwrap().phase = Phase::Idle;
        deliver(g, pid, "{\"type\":\"queue\",\"queued\":false}");
        return;
    }
    // anyone in a party cancels the search for the whole party
    g.queue.retain(|q| q.key != code);
    for id in members(g, &code) {
        let m = g.players.get_mut(&id).unwrap();
        if m.phase == Phase::Queue {
            m.phase = Phase::Lobby;
        }
        deliver(g, &id, "{\"type\":\"queue\",\"queued\":false}");
    }
    send_party(g, &code);
}

fn queue_status(g: &mut MatchState, now: u64) {
    let fill = casual::fill_after_ms();
    let entries: Vec<(String, &'static MapDef, u64)> = g.queue.iter().map(|q| (q.key.clone(), q.map, q.since)).collect();
    for (key, map, since) in &entries {
        let on_map: usize = entries.iter().filter(|e| e.1.id == map.id).map(|e| group_members(g, &e.0).len()).sum();
        let oldest = entries.iter().filter(|e| e.1.id == map.id).map(|e| e.2).min().unwrap_or(*since);
        let msg = format!(
            "{{\"type\":\"queue\",\"queued\":true,\"waited_ms\":{},\"fill_in_ms\":{},\"players\":{},\"needed\":{}}}",
            now.saturating_sub(*since),
            (oldest + fill).saturating_sub(now),
            on_map,
            TEAM_SIZE * 2
        );
        for id in group_members(g, key) {
            deliver(g, &id, &msg);
        }
    }
}

/* ---------------- matches ---------------- */

fn add_bot(g: &mut MatchState, mid: &str, team: &str, at: Option<(f64, f64, f64)>) -> Option<String> {
    let m = g.matches.get_mut(mid)?;
    let taken: Vec<String> = m.bots.iter().map(|b| b.name.clone()).collect();
    let idx = m.bots.iter().filter(|b| b.team == team).count() + 1;
    let ([sx, _, sz], yaw) = m.map.spawn(team == "alpha", idx);
    let (x, y, z) = at.unwrap_or((sx, 0.0, sz));
    m.next_bot += 1;
    let bot = Bot {
        id: format!("{}b{}", mid.trim_start_matches('~'), m.next_bot),
        name: casual::bot_name(&taken),
        team: team.to_string(),
        x, y, z, yaw,
        hp: 100, armor: 50, kills: 0, deaths: 0,
    };
    let js = bot_json(&bot);
    m.bots.push(bot);
    Some(js)
}

fn humans(g: &MatchState, mid: &str) -> Vec<String> {
    let mut v: Vec<String> = g.players.iter().filter(|(_, p)| p.phase == Phase::Match && p.lobby == mid).map(|(id, _)| id.clone()).collect();
    v.sort();
    v
}

fn put_in_match(g: &mut MatchState, pid: &str, mid: &str, team: &str, idx: usize) {
    let map = g.matches[mid].map;
    let ([sx, _, sz], yaw) = map.spawn(team == "alpha", idx);
    let p = g.players.get_mut(pid).unwrap();
    p.phase = Phase::Match;
    p.lobby = mid.to_string();
    p.map = map;
    p.team = team.to_string();
    p.x = sx;
    p.y = 0.0;
    p.z = sz;
    p.yaw = yaw;
    p.hp = 100;
    p.armor = 50;
    p.kills = 0;
    p.deaths = 0;
}

fn send_match_start(g: &mut MatchState, pid: &str, mid: &str) {
    let m = &g.matches[mid];
    let room = Room { map: m.map, lobby: mid.to_string() };
    let [a, o] = g.scores.get(&room.key()).copied().unwrap_or([0, 0]);
    let players: Vec<String> = humans(g, mid).iter().map(|id| player_json(&g.players[id])).collect();
    let bots: Vec<String> = m.bots.iter().map(bot_json).collect();
    let p = &g.players[pid];
    let msg = format!(
        "{{\"type\":\"match_start\",\"id\":\"{}\",\"match\":\"{}\",\"map\":\"{}\",\"map_code\":\"{}\",\"team\":\"{}\",\"host\":\"{}\",\"party\":\"{}\",\"alpha\":{},\"omega\":{},\"players\":[{}],\"bots\":[{}]}}",
        json_esc(pid), json_esc(mid), m.map.id, m.map.code, json_esc(&p.team), json_esc(&m.host), json_esc(&p.party),
        a, o, players.join(","), bots.join(",")
    );
    deliver(g, pid, &msg);
}

fn start_match(g: &mut MatchState, map: &'static MapDef, alpha: &[String], omega: &[String]) {
    g.next_match += 1;
    let mid = format!("~M{}", g.next_match);
    let teams: [(&str, Vec<String>); 2] = [
        ("alpha", alpha.iter().flat_map(|k| group_members(g, k)).collect()),
        ("omega", omega.iter().flat_map(|k| group_members(g, k)).collect()),
    ];
    g.queue.retain(|q| !alpha.contains(&q.key) && !omega.contains(&q.key));
    let host = teams[0].1.first().or(teams[1].1.first()).cloned().unwrap_or_default();
    if host.is_empty() {
        return;
    }
    g.matches.insert(mid.clone(), Casual { map, host, bots: Vec::new(), next_bot: 0 });
    let mut everyone = Vec::new();
    for (team, ids) in &teams {
        for (i, id) in ids.iter().enumerate() {
            put_in_match(g, id, &mid, team, i);
            everyone.push(id.clone());
        }
        for _ in ids.len()..TEAM_SIZE {
            add_bot(g, &mid, team, None);
        }
    }
    let room = Room { map, lobby: mid.clone() };
    g.scores.insert(room.key(), [0, 0]);
    for id in &everyone {
        send_match_start(g, id, &mid);
    }
    let mut codes: Vec<String> = everyone.iter().map(|id| g.players[id].party.clone()).filter(|c| !c.is_empty()).collect();
    codes.dedup();
    for c in codes {
        send_party(g, &c);
    }
    println!("[Strike Casual] match {} on {}: {} players, {} bots", mid, map.code, everyone.len(), g.matches[&mid].bots.len());
}

/// Queued group joins a running match on its map by taking bot slots. True if it did.
fn join_running(g: &mut MatchState, key: &str, map: &'static MapDef) -> bool {
    let ids = group_members(g, key);
    if ids.is_empty() {
        return false;
    }
    let mut mids: Vec<String> = g.matches.iter().filter(|(_, m)| m.map.id == map.id).map(|(k, _)| k.clone()).collect();
    mids.sort();
    for mid in mids {
        let hs = humans(g, &mid);
        let count = |team: &str| hs.iter().filter(|id| g.players[*id].team == team).count();
        let m = &g.matches[&mid];
        let bots_of = |team: &str| m.bots.iter().filter(|b| b.team == team).count();
        let (h, b) = ([count("alpha"), count("omega")], [bots_of("alpha"), bots_of("omega")]);
        let Some(t) = casual::join_team(h, b, ids.len(), TEAM_SIZE) else {
            continue;
        };
        let team = if t == 0 { "alpha" } else { "omega" };
        // replace that many bots on the team
        let mut removed = Vec::new();
        {
            let m = g.matches.get_mut(&mid).unwrap();
            for _ in 0..ids.len() {
                if let Some(i) = m.bots.iter().rposition(|b| b.team == team) {
                    removed.push(m.bots.remove(i).id);
                }
            }
        }
        for bid in removed {
            room_send(g, &mid, &format!("{{\"type\":\"bot_remove\",\"id\":\"{}\"}}", json_esc(&bid)), None);
        }
        let start = hs.iter().filter(|id| g.players[*id].team == team).count();
        g.queue.retain(|q| q.key != key);
        for (i, id) in ids.iter().enumerate() {
            put_in_match(g, id, &mid, team, start + i);
        }
        for id in &ids {
            let join = format!("{{\"type\":\"player_join\",\"player\":{}}}", player_json(&g.players[id]));
            room_send(g, &mid, &join, Some(id));
        }
        for id in &ids {
            send_match_start(g, id, &mid);
        }
        if !key.starts_with('@') {
            send_party(g, key);
        }
        return true;
    }
    false
}

/// Take a player out of their match (they left it or disconnected); a bot takes the slot.
fn leave_match(g: &mut MatchState, pid: &str) {
    let Some(p) = g.players.get(pid) else { return };
    if p.phase != Phase::Match {
        return;
    }
    let (mid, team, pos, name) = (p.lobby.clone(), p.team.clone(), (p.x, p.y, p.z), p.name.clone());
    {
        let p = g.players.get_mut(pid).unwrap();
        p.phase = if p.party.is_empty() { Phase::Idle } else { Phase::Lobby };
        p.lobby = idle_room(pid);
    }
    room_send(g, &mid, &format!("{{\"type\":\"leave\",\"id\":\"{}\",\"name\":\"{}\"}}", json_esc(pid), json_esc(&name)), None);
    let rest = humans(g, &mid);
    if rest.is_empty() {
        if let Some(m) = g.matches.remove(&mid) {
            g.scores.remove(&Room { map: m.map, lobby: mid.clone() }.key());
        }
        return;
    }
    let host_changed = g.matches.get(&mid).map_or(false, |m| m.host == pid);
    if host_changed {
        g.matches.get_mut(&mid).unwrap().host = rest[0].clone();
    }
    let host = g.matches[&mid].host.clone();
    if let Some(bj) = add_bot(g, &mid, &team, Some(pos)) {
        room_send(g, &mid, &format!("{{\"type\":\"bot_add\",\"host\":\"{}\",\"bot\":{}}}", json_esc(&host), bj), None);
    }
    if host_changed {
        let bots: Vec<String> = g.matches[&mid].bots.iter().map(bot_json).collect();
        deliver(g, &host, &format!("{{\"type\":\"bot_host\",\"bots\":[{}]}}", bots.join(",")));
    }
    let code = g.players[pid].party.clone();
    if !code.is_empty() {
        send_party(g, &code);
    }
}

/* ---------------- bots + damage ---------------- */

fn bot_state(g: &mut MatchState, pid: &str, text: &str) {
    let Some(p) = g.players.get(pid) else { return };
    let mid = p.lobby.clone();
    if p.phase != Phase::Match || g.matches.get(&mid).map_or(true, |m| m.host != pid) {
        return;
    }
    let Some(Json::Arr(list)) = Json::parse(text).and_then(|j| j.get("bots").cloned()) else { return };
    let mut out = Vec::new();
    {
        let m = g.matches.get_mut(&mid).unwrap();
        for item in list.iter().take(TEAM_SIZE * 2) {
            let (Some(id), Some(x), Some(y), Some(z)) = (item.str_of("id"), item.num_of("x"), item.num_of("y"), item.num_of("z")) else { continue };
            let yaw = item.num_of("yaw").unwrap_or(0.0);
            let Some(b) = m.bots.iter_mut().find(|b| b.id == id) else { continue };
            if !m.map.in_bounds(x, y, z) {
                continue;
            }
            b.x = x;
            b.y = y;
            b.z = z;
            b.yaw = yaw;
            out.push(format!(
                "{{\"type\":\"state\",\"id\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"z\":{:.2},\"yaw\":{:.2},\"pitch\":0,\"weapon\":\"vandal\"}}",
                json_esc(id), x, y, z, yaw
            ));
        }
    }
    for s in out {
        room_send(g, &mid, &s, Some(pid));
    }
}

enum Who {
    Human(String),
    Bot(String),
}

/// Apply a hit inside a casual match (attacker and victim may be humans or bots).
fn hit(g: &mut MatchState, mid: &str, attacker: Who, target: &str, dmg: i32, hs: bool, weapon: &str) {
    let Some(m) = g.matches.get(mid) else { return };
    let map = m.map;
    let (att_id, att_name, att_team) = match &attacker {
        Who::Human(id) => match g.players.get(id) {
            Some(p) if p.phase == Phase::Match && p.lobby == mid => (id.clone(), p.name.clone(), p.team.clone()),
            _ => return,
        },
        Who::Bot(id) => match m.bots.iter().find(|b| &b.id == id && b.hp > 0) {
            Some(b) => (id.clone(), b.name.clone(), b.team.clone()),
            None => return,
        },
    };
    let victim_is_bot = m.bots.iter().any(|b| b.id == target);
    // (name, team, hp, armor) after the hit; None = invalid target
    let result = if victim_is_bot {
        let b = g.matches.get_mut(mid).unwrap().bots.iter_mut().find(|b| b.id == target).unwrap();
        if b.team == att_team || b.hp <= 0 {
            return;
        }
        let absorb = (dmg / 2).min(b.armor);
        b.armor -= absorb;
        b.hp = (b.hp - (dmg - absorb)).max(0);
        let out = (b.name.clone(), b.hp, b.armor);
        if b.hp <= 0 {
            b.deaths += 1;
            b.hp = 100;
            b.armor = 50;
        }
        out
    } else {
        let Some(v) = g.players.get_mut(target) else { return };
        if v.phase != Phase::Match || v.lobby != mid || v.team == att_team || v.hp <= 0 {
            return;
        }
        let absorb = (dmg / 2).min(v.armor);
        v.armor -= absorb;
        v.hp = (v.hp - (dmg - absorb)).max(0);
        let out = (v.name.clone(), v.hp, v.armor);
        if v.hp <= 0 {
            v.deaths += 1;
            v.hp = 100;
            v.armor = 50;
        }
        out
    };
    let (vic_name, hp, armor) = result;
    if !victim_is_bot {
        let dm = format!(
            "{{\"type\":\"damaged\",\"id\":\"{}\",\"hp\":{},\"armor\":{},\"by\":\"{}\",\"hs\":{}}}",
            json_esc(target), hp, armor, json_esc(&att_name), hs
        );
        deliver(g, target, &dm);
    }
    if hp > 0 {
        return;
    }
    match &attacker {
        Who::Human(id) => {
            if let Some(p) = g.players.get_mut(id) {
                p.kills += 1;
            }
        }
        Who::Bot(id) => {
            if let Some(b) = g.matches.get_mut(mid).and_then(|m| m.bots.iter_mut().find(|b| &b.id == id)) {
                b.kills += 1;
            }
        }
    }
    let key = Room { map, lobby: mid.to_string() }.key();
    let sc = g.scores.entry(key).or_insert([0, 0]);
    if att_team == "alpha" { sc[0] += 1 } else { sc[1] += 1 }
    let [a, o] = *sc;
    // career stats for humans only
    let mut sql = String::new();
    if let Who::Human(_) = attacker {
        sql += &format!(
            "INSERT INTO dilly_strike_stats (callsign, kills, deaths, headshots, updated_at) VALUES ('{0}', 1, 0, {1}, NOW()) \
             ON CONFLICT (callsign) DO UPDATE SET kills = dilly_strike_stats.kills + 1, headshots = dilly_strike_stats.headshots + {1}, updated_at = NOW();",
            pg_escape(&att_name), if hs { 1 } else { 0 }
        );
    }
    if !victim_is_bot {
        sql += &format!(
            "INSERT INTO dilly_strike_stats (callsign, kills, deaths, headshots, updated_at) VALUES ('{}', 0, 1, 0, NOW()) \
             ON CONFLICT (callsign) DO UPDATE SET deaths = dilly_strike_stats.deaths + 1, updated_at = NOW();",
            pg_escape(&vic_name)
        );
    }
    if !sql.is_empty() {
        g.ha.pg_exec_async(sql);
    }
    let km = format!(
        "{{\"type\":\"kill\",\"killer\":\"{}\",\"killerId\":\"{}\",\"killerTeam\":\"{}\",\"victim\":\"{}\",\"victimId\":\"{}\",\"weapon\":\"{}\",\"hs\":{},\"alpha\":{},\"omega\":{}}}",
        json_esc(&att_name), json_esc(&att_id), json_esc(&att_team), json_esc(&vic_name), json_esc(target), json_esc(weapon), hs, a, o
    );
    room_send(g, mid, &km, None);
}

/* ---------------- entry points ---------------- */

/// Message types handled here. `hit` only while the player is in a casual match.
pub fn wants(g: &MatchState, pid: &str, mtype: &str) -> bool {
    match mtype {
        "party" | "party_map" | "party_leave" | "queue" | "queue_cancel" | "leave_match" | "bot_state" | "bot_hit" => true,
        "hit" => g.players.get(pid).map_or(false, |p| p.phase == Phase::Match),
        _ => false,
    }
}

pub fn handle(g: &mut MatchState, pid: &str, mtype: &str, text: &str, now: u64) {
    match mtype {
        "party" => join_party(g, pid, text),
        "party_map" => {
            let code = g.players.get(pid).map(|p| p.party.clone()).unwrap_or_default();
            let ok = g.parties.get(&code).map_or(false, |p| p.host == pid) && !g.queue.iter().any(|q| q.key == code);
            if ok {
                g.parties.get_mut(&code).unwrap().map = maps::resolve(json_str(text, "map").as_deref());
                send_party(g, &code);
            }
        }
        "party_leave" => {
            leave_queue(g, pid);
            leave_party(g, pid);
            deliver(g, pid, "{\"type\":\"party\",\"code\":\"\",\"members\":[]}");
        }
        "queue" => queue(g, pid, text, now),
        "queue_cancel" => leave_queue(g, pid),
        "leave_match" => leave_match(g, pid),
        "bot_state" => bot_state(g, pid, text),
        "bot_hit" => {
            let Some(p) = g.players.get(pid) else { return };
            let mid = p.lobby.clone();
            if p.phase != Phase::Match || g.matches.get(&mid).map_or(true, |m| m.host != pid) {
                return;
            }
            let (Some(bot), Some(target)) = (json_str(text, "bot"), json_str(text, "target")) else { return };
            let dmg = (json_f64(text, "dmg").unwrap_or(15.0) as i32).clamp(1, 40);
            let hs = text.contains("\"hs\":true");
            hit(g, &mid, Who::Bot(bot), &target, dmg, hs, "Dill-47");
        }
        "hit" => {
            let mid = g.players[pid].lobby.clone();
            let Some(target) = json_str(text, "target") else { return };
            let dmg = (json_f64(text, "dmg").unwrap_or(25.0) as i32).clamp(1, 160);
            let hs = text.contains("\"hs\":true") || text.contains("\"hs\": true");
            let weapon = json_str(text, "weapon").unwrap_or_else(|| "vandal".to_string());
            hit(g, &mid, Who::Human(pid.to_string()), &target, dmg, hs, &weapon);
        }
        _ => {}
    }
}

/// Before a player switches to a public room (legacy `join`) or disconnects.
pub fn leave_everything(g: &mut MatchState, pid: &str) {
    leave_match(g, pid);
    leave_queue(g, pid);
    leave_party(g, pid);
}

/// Matchmaker tick (about twice a second).
pub fn tick(g: &mut MatchState, now: u64) {
    // drop groups whose players all left
    let keys: Vec<String> = g.queue.iter().map(|q| q.key.clone()).collect();
    for k in keys {
        if group_members(g, &k).is_empty() {
            g.queue.retain(|q| q.key != k);
        }
    }
    // join running matches first (bot slots), oldest group first
    let mut entries: Vec<(String, &'static MapDef, u64)> = g.queue.iter().map(|q| (q.key.clone(), q.map, q.since)).collect();
    entries.sort_by_key(|e| e.2);
    for (key, map, _) in &entries {
        join_running(g, key, map);
    }
    // new matches per map
    let fill = casual::fill_after_ms();
    for map in maps::MAPS.iter().copied() {
        let groups: Vec<Group> = g
            .queue
            .iter()
            .filter(|q| q.map.id == map.id)
            .map(|q| Group { key: q.key.clone(), size: group_members(g, &q.key).len(), since_ms: q.since })
            .collect();
        if let Some((a, o)) = casual::plan_match(&groups, TEAM_SIZE, now, fill) {
            start_match(g, map, &a, &o);
        }
    }
    if now.saturating_sub(g.last_queue_status) >= 1000 {
        g.last_queue_status = now;
        queue_status(g, now);
    }
}
