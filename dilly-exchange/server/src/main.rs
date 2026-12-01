//! Dilly Exchange (DX) — Dedicated Zero-Dependency Rust Stock Market & DillyCast Prediction Server
//!
//! Default Port: 8087 (ws://127.0.0.1:8087, GET /health, GET /api/market, GET /api/leaderboard)

mod market;
mod ws;

use market::{
    build_default_ventures, build_initial_stocks, next_rand_signed, ActivePressConf, PlayerVenture,
    PredictionMarket, PredictionRule, Stock, TapePrint, PRESS_SCRIPTS,
};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use ws::{compute_ws_accept, encode_frame, json_esc, json_f64, json_str, send_ws_text, try_decode_frame};

struct TraderClient {
    name: String,
    net_worth: f64,
    rank_title: String,
    stream: TcpStream,
}

#[derive(Clone)]
struct LeaderRow {
    name: String,
    net_worth: f64,
    rank_title: String,
}

struct ExchangeState {
    next_client_id: u64,
    next_market_id: u32,
    next_press_id: u32,
    tick_sec: u64,
    rng: u64,
    stocks: Vec<Stock>,
    ventures: Vec<PlayerVenture>,
    predictions: Vec<PredictionMarket>,
    active_press: Option<ActivePressConf>,
    last_press_bullish: Option<bool>,
    next_press_countdown: u32,
    tape: Vec<TapePrint>,
    clients: HashMap<u64, TraderClient>,
    leaderboard: HashMap<String, LeaderRow>,
}

impl ExchangeState {
    fn new() -> Self {
        let seed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0xD111_CAFE_9001);
        let mut rng = seed ^ 0x9E3779B97F4A7C15;
        let stocks = build_initial_stocks(&mut rng);
        let ventures = build_default_ventures();

        let mut leaderboard = HashMap::new();
        for (name, nw, rank) in [
            ("Dill Buffett", 2_450_000.0, "Exchange Sovereign"),
            ("Brine Capital LP", 1_180_000.0, "Hedge Fund Titan"),
            ("DillyCast Queen", 640_000.0, "Quant Shark"),
            ("Option Pickle", 315_000.0, "Floor Trader"),
        ] {
            leaderboard.insert(
                name.to_string(),
                LeaderRow {
                    name: name.to_string(),
                    net_worth: nw,
                    rank_title: rank.to_string(),
                },
            );
        }

        let mut ex = Self {
            next_client_id: 1,
            next_market_id: 101,
            next_press_id: 1,
            tick_sec: 32,
            rng,
            stocks,
            ventures,
            predictions: Vec::new(),
            active_press: None,
            last_press_bullish: None,
            next_press_countdown: 24,
            tape: Vec::new(),
            clients: HashMap::new(),
            leaderboard,
        };
        ex.ensure_prediction_markets();
        ex
    }

    fn stock_price(&self, ticker: &str) -> f64 {
        self.stocks
            .iter()
            .find(|s| s.ticker == ticker)
            .map(|s| s.price)
            .unwrap_or(100.0)
    }

    fn ensure_prediction_markets(&mut self) {
        let has_price = self
            .predictions
            .iter()
            .any(|p| matches!(p.rule, PredictionRule::PriceAbove { .. }));
        if !has_price {
            let dlai = self.stock_price("DLAI");
            let target = ((dlai * 1.018) * 2.0).round() / 2.0;
            let id = self.next_market_id;
            self.next_market_id += 1;
            self.predictions.push(PredictionMarket {
                id,
                category: "STOCKS",
                title: format!("Will Dilly AI ($DLAI) close above ${:.2}?", target),
                subtitle: "Settles YES ($1.00) if $DLAI prints above target when countdown hits 0.".to_string(),
                yes_price: 0.44,
                volume_usd: 18_400.0,
                remaining_sec: 65,
                rule: PredictionRule::PriceAbove { ticker: "DLAI", target },
            });
        }

        let has_press = self
            .predictions
            .iter()
            .any(|p| matches!(p.rule, PredictionRule::NextPressBullish));
        if !has_press {
            let id = self.next_market_id;
            self.next_market_id += 1;
            self.predictions.push(PredictionMarket {
                id,
                category: "PRESS CONF",
                title: "Will the next DX-TV Press Conference be BULLISH (+%)?".to_string(),
                subtitle: "Bet YES if the CEO drops a rally catalyst; NO if scandal/delay crashes the stock!".to_string(),
                yes_price: 0.58,
                volume_usd: 26_900.0,
                remaining_sec: 55,
                rule: PredictionRule::NextPressBullish,
            });
        }

        let has_clash = self
            .predictions
            .iter()
            .any(|p| matches!(p.rule, PredictionRule::TitanOutperform { .. }));
        if !has_clash {
            let deli = self.stock_price("DELI");
            let dlyg = self.stock_price("DLYG");
            let id = self.next_market_id;
            self.next_market_id += 1;
            self.predictions.push(PredictionMarket {
                id,
                category: "TITAN CLASH",
                title: "Will Dilly Deli ($DELI) outperform Dilly Gaming ($DLYG)?".to_string(),
                subtitle: "Settles YES if $DELI % return beats $DLYG over the 75-second window.".to_string(),
                yes_price: 0.50,
                volume_usd: 15_200.0,
                remaining_sec: 75,
                rule: PredictionRule::TitanOutperform {
                    a: "DELI",
                    b: "DLYG",
                    start_a: deli,
                    start_b: dlyg,
                },
            });
        }

        let has_tycoon = self
            .predictions
            .iter()
            .any(|p| matches!(p.rule, PredictionRule::TycoonVentureSurge { .. }));
        if !has_tycoon {
            // Prefer a LIVE Empire Tycoon player venture if connected!
            let pick = self
                .ventures
                .iter()
                .find(|v| v.is_live_player)
                .or_else(|| self.ventures.first())
                .cloned();
            if let Some(v) = pick {
                let id = self.next_market_id;
                self.next_market_id += 1;
                self.predictions.push(PredictionMarket {
                    id,
                    category: "TYCOON PLAYERS",
                    title: format!("Will {} (${}) gain +2.5% share value?", v.company_name, v.ticker),
                    subtitle: format!(
                        "Bet on Empire Tycoon mogul {} growing valuation & attracting investors!",
                        v.player_name
                    ),
                    yes_price: 0.48,
                    volume_usd: 11_750.0,
                    remaining_sec: 80,
                    rule: PredictionRule::TycoonVentureSurge {
                        venture_id: v.id,
                        start_price: v.share_price,
                        target_pct: 0.025,
                    },
                });
            }
        }

        let has_big3 = self
            .predictions
            .iter()
            .any(|p| matches!(p.rule, PredictionRule::BigThreeGreen { .. }));
        if !has_big3 {
            let sum = self.stock_price("DLAI") + self.stock_price("DLYG") + self.stock_price("DELI");
            let id = self.next_market_id;
            self.next_market_id += 1;
            self.predictions.push(PredictionMarket {
                id,
                category: "BIG 3 INDEX",
                title: "Will the Big 3 Dilly Index (DLAI + DLYG + DELI) finish GREEN?".to_string(),
                subtitle: "Settles YES if the combined value of the world's top 3 companies rises!".to_string(),
                yes_price: 0.54,
                volume_usd: 31_400.0,
                remaining_sec: 70,
                rule: PredictionRule::BigThreeGreen { start_sum: sum },
            });
        }
    }

    fn trigger_press_conference(&mut self, preferred_ticker: Option<&str>) -> String {
        let idx = if let Some(tk) = preferred_ticker {
            let matches: Vec<usize> = PRESS_SCRIPTS
                .iter()
                .enumerate()
                .filter(|(_, s)| s.ticker == tk)
                .map(|(i, _)| i)
                .collect();
            if !matches.is_empty() {
                let pick = ((next_rand_signed(&mut self.rng).abs() * 1000.0) as usize) % matches.len();
                matches[pick]
            } else {
                ((next_rand_signed(&mut self.rng).abs() * 1000.0) as usize) % PRESS_SCRIPTS.len()
            }
        } else {
            ((next_rand_signed(&mut self.rng).abs() * 1000.0) as usize) % PRESS_SCRIPTS.len()
        };

        let script = PRESS_SCRIPTS[idx].clone();
        let id = self.next_press_id;
        self.next_press_id += 1;
        let pc = ActivePressConf {
            id,
            phase: "rumor",
            remaining_sec: 8,
            script,
        };
        let payload = format!("{{\"type\":\"press_conference\",\"event\":{}}}", pc.to_json());
        self.active_press = Some(pc);
        self.next_press_countdown = 46;
        payload
    }

    fn step_one_second(&mut self) -> Vec<String> {
        self.tick_sec += 1;
        let new_candle = self.tick_sec % 6 == 0;
        let mut events = Vec::new();

        // 1. Step all 10 global equities
        let mut rng = self.rng;
        for st in &mut self.stocks {
            st.step(self.tick_sec, new_candle, &mut rng);
        }

        // 2. Organic drift on AI Empire Tycoon ventures so the Venture Board is always alive
        for v in &mut self.ventures {
            if !v.is_live_player {
                let u = next_rand_signed(&mut rng);
                let delta = 0.002 + u * 0.015;
                v.share_price = (v.share_price * (1.0 + delta)).clamp(15.0, 2500.0);
                v.history.push((v.share_price * 100.0).round() / 100.0);
                if v.history.len() > 20 {
                    v.history.remove(0);
                }
            }
        }
        self.rng = rng;

        // Prune disconnected live Empire Tycoon player ventures after 90s idle
        let now_tick = self.tick_sec;
        self.ventures
            .retain(|v| !v.is_live_player || now_tick.saturating_sub(v.last_seen_tick) <= 90);

        // 3. Step Televised Fake Press Conferences (rumor -> verdict shock -> clear)
        let mut trigger_auto = false;
        let mut shock_to_apply: Option<(&'static str, f64)> = None;
        let mut press_broadcast: Option<String> = None;

        if let Some(pc) = self.active_press.as_mut() {
            if pc.remaining_sec > 1 {
                pc.remaining_sec -= 1;
            } else if pc.phase == "rumor" {
                pc.phase = "verdict";
                pc.remaining_sec = 14;
                shock_to_apply = Some((pc.script.ticker, pc.script.shock_pct));
                self.last_press_bullish = Some(pc.script.shock_pct >= 0.0);
                press_broadcast = Some(format!(
                    "{{\"type\":\"press_conference\",\"event\":{}}}",
                    pc.to_json()
                ));
            } else {
                self.active_press = None;
                press_broadcast = Some("{\"type\":\"press_conference\",\"event\":null}".to_string());
            }
        } else if self.next_press_countdown > 1 {
            self.next_press_countdown -= 1;
        } else {
            trigger_auto = true;
        }

        if let Some((ticker, shock)) = shock_to_apply {
            for st in &mut self.stocks {
                if st.ticker == ticker {
                    st.apply_press_shock(shock);
                    break;
                }
            }
            self.tape.insert(
                0,
                TapePrint {
                    ticker: ticker.to_string(),
                    side: if shock >= 0.0 { "BUY".to_string() } else { "SELL".to_string() },
                    shares: 1500.0,
                    price: self.stock_price(ticker),
                    trader: "DX-TV CATALYST".to_string(),
                },
            );
            self.tape.truncate(24);
        }
        if let Some(pb) = press_broadcast {
            events.push(pb);
        }
        if trigger_auto {
            let pb = self.trigger_press_conference(None);
            events.push(pb);
        }

        // 4. Tick & Settle Kalshi-Style YES/NO Prediction Markets
        let mut settled_ids = Vec::new();
        for pm in &mut self.predictions {
            // Subtle market probability drift reflecting live underlying price!
            let target_p = match &pm.rule {
                PredictionRule::PriceAbove { ticker, target } => {
                    let cur = self
                        .stocks
                        .iter()
                        .find(|s| s.ticker == *ticker)
                        .map(|s| s.price)
                        .unwrap_or(*target);
                    let ratio = (cur - *target) / target.max(1.0);
                    (0.5 + ratio * 10.0).clamp(0.08, 0.92)
                }
                PredictionRule::TitanOutperform { a, b, start_a, start_b } => {
                    let pa = self.stocks.iter().find(|s| s.ticker == *a).map(|s| s.price).unwrap_or(*start_a);
                    let pb = self.stocks.iter().find(|s| s.ticker == *b).map(|s| s.price).unwrap_or(*start_b);
                    let diff = (pa / start_a.max(1.0)) - (pb / start_b.max(1.0));
                    (0.5 + diff * 8.0).clamp(0.1, 0.9)
                }
                PredictionRule::BigThreeGreen { start_sum } => {
                    let cur = self.stocks.iter().take(3).map(|s| s.price).sum::<f64>();
                    let diff = (cur - *start_sum) / start_sum.max(1.0);
                    (0.5 + diff * 10.0).clamp(0.1, 0.9)
                }
                _ => pm.yes_price,
            };
            pm.yes_price = (pm.yes_price * 0.85 + target_p * 0.15).clamp(0.05, 0.95);

            if pm.remaining_sec > 1 {
                pm.remaining_sec -= 1;
            } else {
                settled_ids.push(pm.id);
            }
        }

        for sid in settled_ids {
            if let Some(pos) = self.predictions.iter().position(|p| p.id == sid) {
                let pm = self.predictions.remove(pos);
                let outcome_yes = match &pm.rule {
                    PredictionRule::PriceAbove { ticker, target } => self.stock_price(ticker) >= *target,
                    PredictionRule::NextPressBullish => self.last_press_bullish.unwrap_or(true),
                    PredictionRule::TitanOutperform { a, b, start_a, start_b } => {
                        let ra = self.stock_price(a) / start_a.max(1.0);
                        let rb = self.stock_price(b) / start_b.max(1.0);
                        ra >= rb
                    }
                    PredictionRule::TycoonVentureSurge {
                        venture_id,
                        start_price,
                        target_pct,
                    } => self
                        .ventures
                        .iter()
                        .find(|v| v.id == *venture_id)
                        .map(|v| (v.share_price - *start_price) / start_price.max(1.0) >= *target_pct)
                        .unwrap_or(false),
                    PredictionRule::BigThreeGreen { start_sum } => {
                        let cur = self.stock_price("DLAI")
                            + self.stock_price("DLYG")
                            + self.stock_price("DELI");
                        cur >= *start_sum
                    }
                };
                events.push(format!(
                    "{{\"type\":\"kalshi_settled\",\"marketId\":{},\"title\":\"{}\",\"outcome\":\"{}\"}}",
                    pm.id,
                    json_esc(&pm.title),
                    if outcome_yes { "YES" } else { "NO" }
                ));
            }
        }
        self.ensure_prediction_markets();

        // 5. Quarterly Dividend payout notification every 90s
        if self.tick_sec % 90 == 0 {
            events.push("{\"type\":\"dividend_payout\"}".to_string());
        }

        events
    }

    fn upsert_tycoon_venture(&mut self, msg: &str) {
        let vid = json_str(msg, "ventureId").unwrap_or_else(|| "live_tycoon".to_string());
        let player_name = json_str(msg, "playerName").unwrap_or_else(|| "Apex Mogul".to_string());
        let company_name = json_str(msg, "companyName").unwrap_or_else(|| "Apex Holdings".to_string());
        let suit = json_str(msg, "suit").unwrap_or_default();
        let val_log = json_f64(msg, "valuationLog").unwrap_or(4.0).clamp(0.0, 40.0);
        let val_disp = json_str(msg, "valuationDisplay").unwrap_or_else(|| "$10K".to_string());
        let rps_disp = json_str(msg, "rpsDisplay").unwrap_or_else(|| "$100/s".to_string());
        let prestige = json_f64(msg, "prestigeCount").unwrap_or(0.0).max(0.0) as u32;

        // Derive realistic investable share price from Empire Tycoon valuation log10
        let derived_price = (12.0 + val_log.powf(1.55) * 4.2 + (prestige as f64) * 18.0).clamp(10.0, 3500.0);

        if let Some(existing) = self.ventures.iter_mut().find(|v| v.id == vid) {
            existing.player_name = player_name.chars().take(28).collect();
            existing.company_name = company_name.chars().take(34).collect();
            existing.suit = suit.chars().take(32).collect();
            existing.valuation_log = val_log;
            existing.valuation_display = val_disp.chars().take(20).collect();
            existing.rps_display = rps_disp.chars().take(20).collect();
            existing.prestige_count = prestige;
            // Blend organic valuation changes smoothly with live investor price impact
            existing.share_price = (existing.share_price * 0.65 + derived_price * 0.35).clamp(10.0, 3500.0);
            existing.last_seen_tick = self.tick_sec;
            existing.history.push((existing.share_price * 100.0).round() / 100.0);
            if existing.history.len() > 20 {
                existing.history.remove(0);
            }
        } else {
            let clean_tag: String = company_name
                .chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .take(4)
                .collect::<String>()
                .to_ascii_uppercase();
            let ticker = if clean_tag.len() >= 2 {
                format!("ET-{}", clean_tag)
            } else {
                format!("ET-{}", self.ventures.len() + 1)
            };
            self.ventures.insert(
                0,
                PlayerVenture {
                    id: vid,
                    ticker,
                    player_name: player_name.chars().take(28).collect(),
                    company_name: company_name.chars().take(34).collect(),
                    suit: suit.chars().take(32).collect(),
                    is_live_player: true,
                    valuation_log: val_log,
                    valuation_display: val_disp.chars().take(20).collect(),
                    rps_display: rps_disp.chars().take(20).collect(),
                    prestige_count: prestige,
                    share_price: derived_price,
                    open_price: derived_price,
                    history: vec![derived_price; 6],
                    last_seen_tick: self.tick_sec,
                },
            );
        }
    }

    fn snapshot_json(&self) -> String {
        let stocks_j: Vec<String> = self.stocks.iter().map(|s| s.to_json()).collect();
        let ventures_j: Vec<String> = self.ventures.iter().map(|v| v.to_json()).collect();
        let preds_j: Vec<String> = self.predictions.iter().map(|p| p.to_json()).collect();
        let tape_j: Vec<String> = self.tape.iter().take(16).map(|t| t.to_json()).collect();
        let press_j = self
            .active_press
            .as_ref()
            .map(|p| p.to_json())
            .unwrap_or_else(|| "null".to_string());
        format!(
            "{{\"type\":\"exchange_tick\",\"tick\":{},\"online\":{},\"nextPressIn\":{},\"press\":{},\"stocks\":[{}],\"ventures\":[{}],\"predictions\":[{}],\"tape\":[{}]}}",
            self.tick_sec,
            self.clients.len(),
            self.next_press_countdown,
            press_j,
            stocks_j.join(","),
            ventures_j.join(","),
            preds_j.join(","),
            tape_j.join(",")
        )
    }

    fn leaderboard_json(&self) -> String {
        let mut rows: Vec<&LeaderRow> = self.leaderboard.values().collect();
        rows.sort_by(|a, b| {
            b.net_worth
                .partial_cmp(&a.net_worth)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        let items: Vec<String> = rows
            .into_iter()
            .take(15)
            .map(|r| {
                format!(
                    "{{\"name\":\"{}\",\"netWorth\":{:.2},\"rankTitle\":\"{}\"}}",
                    json_esc(&r.name),
                    r.net_worth,
                    json_esc(&r.rank_title)
                )
            })
            .collect();
        format!("{{\"traders\":[{}]}}", items.join(","))
    }

    fn broadcast(&mut self, payload: &str) {
        let ids: Vec<u64> = self.clients.keys().copied().collect();
        for id in ids {
            if let Some(c) = self.clients.get_mut(&id) {
                let _ = send_ws_text(&mut c.stream, payload);
            }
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

fn handle_client(mut stream: TcpStream, ex_arc: Arc<Mutex<ExchangeState>>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut header_buf = [0u8; 4096];
    let n = match stream.read(&mut header_buf) {
        Ok(n) if n > 0 => n,
        _ => return,
    };
    let req = String::from_utf8_lossy(&header_buf[..n]);
    let first_line = req.lines().next().unwrap_or("");

    if !req.to_ascii_lowercase().contains("upgrade: websocket") {
        if first_line.starts_with("GET /health") {
            let ex = ex_arc.lock().unwrap();
            let body = format!(
                "{{\"ok\":true,\"game\":\"dilly-exchange\",\"online\":{},\"stocks\":{},\"ventures\":{},\"predictions\":{}}}",
                ex.clients.len(),
                ex.stocks.len(),
                ex.ventures.len(),
                ex.predictions.len()
            );
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }
        if first_line.starts_with("GET /api/market") {
            let ex = ex_arc.lock().unwrap();
            let body = ex.snapshot_json();
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }
        if first_line.starts_with("GET /api/leaderboard") {
            let ex = ex_arc.lock().unwrap();
            let body = ex.leaderboard_json();
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }
        send_http(
            &mut stream,
            "200 OK",
            "text/plain",
            "Dilly Exchange (DX) Rust Stock & Prediction Engine (connect via WebSocket)\n",
        );
        return;
    }

    let mut ws_key = None;
    for line in req.lines() {
        if line.to_ascii_lowercase().starts_with("sec-websocket-key:") {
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
    let upgrade = format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
        compute_ws_accept(&key)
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
        let mut ex = ex_arc.lock().unwrap();
        let id = ex.next_client_id;
        ex.next_client_id += 1;
        ex.clients.insert(
            id,
            TraderClient {
                name: format!("Trader #{}", id),
                net_worth: 100_000.0,
                rank_title: "Retail Intern".to_string(),
                stream: write_clone,
            },
        );
        let welcome = format!("{{\"type\":\"welcome\",\"id\":{},\"online\":{}}}", id, ex.clients.len());
        let snap = ex.snapshot_json();
        let lb = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", ex.leaderboard_json());
        if let Some(c) = ex.clients.get_mut(&id) {
            let _ = send_ws_text(&mut c.stream, &welcome);
            let _ = send_ws_text(&mut c.stream, &snap);
            let _ = send_ws_text(&mut c.stream, &lb);
        }
        id
    };

    let mut read_buf = Vec::with_capacity(4096);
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
                            ex_arc.lock().unwrap().clients.remove(&client_id);
                            return;
                        }
                        0x9 => {
                            let _ = stream.write_all(&encode_frame(0xA, &payload));
                        }
                        0x1 => {
                            if let Ok(text) = String::from_utf8(payload) {
                                handle_message(&ex_arc, client_id, &text);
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

    ex_arc.lock().unwrap().clients.remove(&client_id);
}

fn handle_message(ex_arc: &Arc<Mutex<ExchangeState>>, client_id: u64, msg: &str) {
    let mtype = match json_str(msg, "type") {
        Some(t) => t,
        None => return,
    };
    let mut ex = ex_arc.lock().unwrap();
    match mtype.as_str() {
        "ping" => {
            if let Some(c) = ex.clients.get_mut(&client_id) {
                let _ = send_ws_text(&mut c.stream, "{\"type\":\"pong\"}");
            }
        }
        "sync_trader" => {
            let mut row = None;
            if let Some(c) = ex.clients.get_mut(&client_id) {
                if let Some(n) = json_str(msg, "name") {
                    let tr = n.trim();
                    if !tr.is_empty() {
                        c.name = tr.chars().take(26).collect();
                    }
                }
                if let Some(nw) = json_f64(msg, "netWorth") {
                    if nw.is_finite() {
                        c.net_worth = nw.max(0.0);
                    }
                }
                if let Some(rk) = json_str(msg, "rankTitle") {
                    c.rank_title = rk.chars().take(28).collect();
                }
                row = Some(LeaderRow {
                    name: c.name.clone(),
                    net_worth: c.net_worth,
                    rank_title: c.rank_title.clone(),
                });
            }
            if let Some(r) = row {
                ex.leaderboard.insert(r.name.clone(), r);
            }
        }
        "trade_stock" => {
            let ticker = json_str(msg, "ticker").unwrap_or_default().to_ascii_uppercase();
            let side = json_str(msg, "side").unwrap_or_else(|| "BUY".to_string()).to_ascii_uppercase();
            let shares = json_f64(msg, "shares").unwrap_or(1.0).clamp(1.0, 5000.0);
            let trader = ex
                .clients
                .get(&client_id)
                .map(|c| c.name.clone())
                .unwrap_or_else(|| "Trader".to_string());
            let is_buy = side == "BUY" || side == "COVER";
            let mut exec_price = None;
            for st in &mut ex.stocks {
                if st.ticker == ticker {
                    st.apply_order_impact(is_buy, shares);
                    exec_price = Some(st.price);
                    break;
                }
            }
            if let Some(price) = exec_price {
                ex.tape.insert(
                    0,
                    TapePrint {
                        ticker,
                        side,
                        shares,
                        price,
                        trader,
                    },
                );
                ex.tape.truncate(24);
                let snap = ex.snapshot_json();
                ex.broadcast(&snap);
            }
        }
        "bet_kalshi" => {
            let market_id = json_f64(msg, "marketId").unwrap_or(0.0) as u32;
            let side = json_str(msg, "side").unwrap_or_else(|| "YES".to_string()).to_ascii_uppercase();
            let contracts = json_f64(msg, "contracts").unwrap_or(10.0).clamp(1.0, 5000.0);
            let is_yes = side == "YES";
            let mut updated = false;
            for pm in &mut ex.predictions {
                if pm.id == market_id {
                    pm.apply_bet(is_yes, contracts);
                    updated = true;
                    break;
                }
            }
            if updated {
                let snap = ex.snapshot_json();
                ex.broadcast(&snap);
            }
        }
        "trigger_press_conf" => {
            let pref = json_str(msg, "ticker").map(|s| s.to_ascii_uppercase());
            let payload = ex.trigger_press_conference(pref.as_deref());
            ex.broadcast(&payload);
            let snap = ex.snapshot_json();
            ex.broadcast(&snap);
        }
        "register_tycoon_player" => {
            ex.upsert_tycoon_venture(msg);
            let snap = ex.snapshot_json();
            ex.broadcast(&snap);
        }
        "trade_venture" => {
            let vid = json_str(msg, "ventureId").unwrap_or_default();
            let is_buy = json_str(msg, "action").unwrap_or_else(|| "buy".to_string()).to_ascii_lowercase() == "buy";
            let shares = json_f64(msg, "shares").unwrap_or(1.0).clamp(1.0, 1000.0);
            let mut changed = false;
            let mut tk = String::new();
            let mut px = 0.0;
            for v in &mut ex.ventures {
                if v.id == vid {
                    let pct = (0.008 + shares.ln_1p() * 0.01).min(0.08);
                    v.share_price = if is_buy {
                        (v.share_price * (1.0 + pct)).clamp(10.0, 3500.0)
                    } else {
                        (v.share_price * (1.0 - pct)).clamp(10.0, 3500.0)
                    };
                    v.history.push((v.share_price * 100.0).round() / 100.0);
                    if v.history.len() > 20 {
                        v.history.remove(0);
                    }
                    tk = v.ticker.clone();
                    px = v.share_price;
                    changed = true;
                    break;
                }
            }
            if changed {
                let trader = ex
                    .clients
                    .get(&client_id)
                    .map(|c| c.name.clone())
                    .unwrap_or_else(|| "Investor".to_string());
                ex.tape.insert(
                    0,
                    TapePrint {
                        ticker: tk,
                        side: if is_buy { "BUY".to_string() } else { "SELL".to_string() },
                        shares,
                        price: px,
                        trader,
                    },
                );
                ex.tape.truncate(24);
                let snap = ex.snapshot_json();
                ex.broadcast(&snap);
            }
        }
        "chat" => {
            let text = json_str(msg, "text").unwrap_or_default();
            let clean: String = text.trim().chars().take(160).collect();
            if clean.is_empty() {
                return;
            }
            let from = ex
                .clients
                .get(&client_id)
                .map(|c| c.name.clone())
                .unwrap_or_else(|| "Trader".to_string());
            let payload = format!(
                "{{\"type\":\"chat_msg\",\"from\":\"{}\",\"text\":\"{}\"}}",
                json_esc(&from),
                json_esc(&clean)
            );
            ex.broadcast(&payload);
        }
        "leaderboard" => {
            let lb = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", ex.leaderboard_json());
            if let Some(c) = ex.clients.get_mut(&client_id) {
                let _ = send_ws_text(&mut c.stream, &lb);
            }
        }
        _ => {}
    }
}

fn spawn_exchange_loop(ex_arc: Arc<Mutex<ExchangeState>>) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(1));
        let mut ex = ex_arc.lock().unwrap();
        let events = ex.step_one_second();
        if !ex.clients.is_empty() {
            for ev in events {
                ex.broadcast(&ev);
            }
            let snap = ex.snapshot_json();
            ex.broadcast(&snap);
            if ex.tick_sec % 6 == 0 {
                let lb = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", ex.leaderboard_json());
                ex.broadcast(&lb);
            }
        }
    });
}

fn main() {
    let port = std::env::args()
        .nth(1)
        .or_else(|| std::env::var("PORT").ok())
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(8087);

    let listener = TcpListener::bind(format!("0.0.0.0:{}", port))
        .expect("Failed to bind Dilly Exchange Rust server");
    println!(
        "[Dilly Exchange (DX) Rust Server] Listening on ws://127.0.0.1:{} (/health, /api/market, /api/leaderboard)",
        port
    );

    let ex = Arc::new(Mutex::new(ExchangeState::new()));
    spawn_exchange_loop(Arc::clone(&ex));

    for incoming in listener.incoming() {
        if let Ok(stream) = incoming {
            let arc = Arc::clone(&ex);
            thread::spawn(move || handle_client(stream, arc));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn big_three_dilly_companies_lead_the_world() {
        let ex = ExchangeState::new();
        assert_eq!(ex.stocks[0].ticker, "DLAI");
        assert_eq!(ex.stocks[1].ticker, "DLYG");
        assert_eq!(ex.stocks[2].ticker, "DELI");
        assert!(ex.stocks[0].market_cap_b() > ex.stocks[1].market_cap_b());
        assert!(ex.stocks[1].market_cap_b() > ex.stocks[2].market_cap_b());
        assert!(ex.stocks[2].market_cap_b() > ex.stocks[3].market_cap_b());
    }

    #[test]
    fn kalshi_bet_moves_odds_and_press_conf_shocks_price() {
        let mut ex = ExchangeState::new();
        let m0_before = ex.predictions[0].yes_price;
        ex.predictions[0].apply_bet(true, 100.0);
        assert!(ex.predictions[0].yes_price > m0_before);

        let _ = ex.trigger_press_conference(Some("DLAI"));
        assert!(ex.active_press.is_some());
        let before_px = ex.stock_price("DLAI");
        // Advance through 8s rumor phase into verdict shock
        for _ in 0..9 {
            let _ = ex.step_one_second();
        }
        assert!((ex.stock_price("DLAI") - before_px).abs() > 1.0);
    }

    #[test]
    fn empire_tycoon_player_lists_as_investable_venture() {
        let mut ex = ExchangeState::new();
        ex.upsert_tycoon_venture(
            r#"{"ventureId":"player_42","playerName":"DillyCEO","companyName":"Pickle Corp","valuationLog":9.5,"valuationDisplay":"$3.16B","rpsDisplay":"$18M/s","prestigeCount":3}"#,
        );
        let found = ex.ventures.iter().find(|v| v.id == "player_42");
        assert!(found.is_some());
        assert!(found.unwrap().is_live_player);
        assert!(found.unwrap().share_price > 50.0);
    }
}
