//! Dilly Exchange (DX) — Dedicated Zero-Dependency Rust Stock Market & DillyCast Prediction Server
//!
//! Default Port: 8087 (ws://127.0.0.1:8087, GET /health, GET /api/market, GET /api/leaderboard)

mod admin_auth;
use dilly_core::ha;
mod persist;
mod market;
use dilly_core::redis_bus;
mod ws;

use admin_auth::verify_admin_hmac;
use market::{
    build_default_ventures, build_initial_stocks, next_rand_signed, ActivePressConf,
    OwnedPressScript, PlayerVenture, PredictionMarket, PredictionRule, Stock, TapePrint,
    PRESS_SCRIPTS,
};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use ws::{
    compute_ws_accept, encode_frame, json_bool, json_esc, json_f64, json_str, send_ws_text,
    try_decode_frame,
};

struct TraderClient {
    name: String,
    net_worth: f64,
    rank_title: String,
    stream: TcpStream,
    /// Client address for the admin activity log (display only).
    ip: Option<String>,
}

#[derive(Clone)]
struct LeaderRow {
    name: String,
    net_worth: f64,
    rank_title: String,
}

#[derive(Clone)]
struct RestingOrder {
    id: String,
    ticker: String,
    side: String,       // BUY | SELL | SHORT | COVER
    order_type: String, // LIMIT | STOP | STOP_LIMIT
    shares: f64,
    limit_price: Option<f64>,
    stop_price: Option<f64>,
    trader: String,
}

impl RestingOrder {
    fn to_json(&self) -> String {
        let lp = self
            .limit_price
            .map(|v| format!("{:.2}", v))
            .unwrap_or_else(|| "null".to_string());
        let sp = self
            .stop_price
            .map(|v| format!("{:.2}", v))
            .unwrap_or_else(|| "null".to_string());
        format!(
            "{{\"id\":\"{}\",\"ticker\":\"{}\",\"side\":\"{}\",\"orderType\":\"{}\",\"shares\":{:.0},\"limitPrice\":{},\"stopPrice\":{},\"trader\":\"{}\"}}",
            json_esc(&self.id),
            json_esc(&self.ticker),
            json_esc(&self.side),
            json_esc(&self.order_type),
            self.shares,
            lp,
            sp,
            json_esc(&self.trader)
        )
    }
}

struct ExchangeState {
    next_client_id: u64,
    next_market_id: u32,
    next_press_id: u32,
    tick_sec: u64,
    rng: u64,
    market_halted: bool,
    volatility_scale: f64,
    admin_secret: Option<String>,
    stocks: Vec<Stock>,
    ventures: Vec<PlayerVenture>,
    predictions: Vec<PredictionMarket>,
    active_press: Option<ActivePressConf>,
    last_press_bullish: Option<bool>,
    next_press_countdown: u32,
    tape: Vec<TapePrint>,
    resting_orders: Vec<RestingOrder>,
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
        let leaderboard = HashMap::new();

        let admin_secret = std::env::var("DX_ADMIN_SHARED_SECRET")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| s.len() >= 16);

        let mut ex = Self {
            next_client_id: 1,
            next_market_id: 101,
            next_press_id: 1,
            tick_sec: 12,
            rng,
            market_halted: false,
            volatility_scale: 1.0,
            admin_secret,
            stocks,
            ventures,
            predictions: Vec::new(),
            active_press: None,
            last_press_bullish: None,
            next_press_countdown: 0,
            tape: Vec::new(),
            resting_orders: Vec::new(),
            clients: HashMap::new(),
            leaderboard,
        };
        ex.ensure_prediction_markets();
        ex
    }

    fn persist_prices_to_redis(&self) {
        let lines: Vec<String> = self
            .stocks
            .iter()
            .map(|s| format!("{}|{:.2}|{:.0}", s.ticker, s.price, s.volume_24h))
            .collect();
        redis_bus::set_kv("dilly:dx:prices", lines.join("\n"));
    }

    fn persist_leaderboard_to_redis(&self) {
        let lines: Vec<String> = self
            .leaderboard
            .values()
            .map(|r| {
                format!(
                    "{}|{:.2}|{}",
                    r.name.replace('|', " ").replace('\n', " "),
                    r.net_worth,
                    r.rank_title.replace('|', " ").replace('\n', " ")
                )
            })
            .collect();
        redis_bus::set_kv("dilly:dx:leaderboard", lines.join("\n"));
    }

    fn hydrate_from_redis(&mut self) {
        if let Some(raw_prices) = redis_bus::get_kv_sync("dilly:dx:prices") {
            for line in raw_prices.lines() {
                let parts: Vec<&str> = line.split('|').collect();
                if parts.len() >= 3 {
                    if let (Ok(px), Ok(vol)) = (parts[1].parse::<f64>(), parts[2].parse::<f64>()) {
                        if let Some(st) = self.stocks.iter_mut().find(|s| s.ticker == parts[0]) {
                            if px.is_finite() && px > 0.0 {
                                st.price = px;
                                st.prev_price = px;
                                st.volume_24h = vol.max(0.0);
                                if let Some(last) = st.candles.last_mut() {
                                    last.c = px;
                                    last.h = last.h.max(px);
                                    last.l = last.l.min(px);
                                }
                            }
                        }
                    }
                }
            }
        }
        if let Some(raw_lb) = redis_bus::get_kv_sync("dilly:dx:leaderboard") {
            for line in raw_lb.lines() {
                let parts: Vec<&str> = line.split('|').collect();
                if parts.len() >= 3 {
                    let name = parts[0].trim();
                    if !name.is_empty() {
                        if let Ok(nw) = parts[1].parse::<f64>() {
                            if nw.is_finite() && nw >= 0.0 {
                                self.leaderboard.insert(
                                    name.to_string(),
                                    LeaderRow {
                                        name: name.to_string(),
                                        net_worth: nw,
                                        rank_title: parts[2].trim().to_string(),
                                    },
                                );
                            }
                        }
                    }
                }
            }
        }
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
                category: "STOCKS".to_string(),
                title: format!("Will Dilly AI ($DLAI) close above ${:.2}?", target),
                subtitle: "Settles YES ($1.00) if $DLAI prints above target when countdown hits 0.".to_string(),
                yes_price: 0.44,
                volume_usd: 18_400.0,
                remaining_sec: 65,
                rule: PredictionRule::PriceAbove { ticker: "DLAI".to_string(), target },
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
                category: "PRESS CONF".to_string(),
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
                category: "TITAN CLASH".to_string(),
                title: "Will Dilly Deli ($DELI) outperform Dilly Gaming ($DLYG)?".to_string(),
                subtitle: "Settles YES if $DELI % return beats $DLYG over the 75-second window.".to_string(),
                yes_price: 0.50,
                volume_usd: 15_200.0,
                remaining_sec: 75,
                rule: PredictionRule::TitanOutperform {
                    a: "DELI".to_string(),
                    b: "DLYG".to_string(),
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
                    category: "TYCOON PLAYERS".to_string(),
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
                category: "BIG 3 INDEX".to_string(),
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

        let script = OwnedPressScript::from(&PRESS_SCRIPTS[idx]);
        self.launch_custom_press_conference(script, 8)
    }

    fn launch_custom_press_conference(&mut self, script: OwnedPressScript, rumor_sec: u32) -> String {
        let id = self.next_press_id;
        self.next_press_id += 1;
        let pc = ActivePressConf {
            id,
            phase: "rumor",
            remaining_sec: rumor_sec.clamp(2, 30),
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

        // 1. Pure order-driven equities: advance candle intervals without any synthetic price drift or fake volume
        let mut rng = self.rng;
        if !self.market_halted {
            let vscale = self.volatility_scale;
            for st in &mut self.stocks {
                st.step(self.tick_sec, new_candle, vscale, &mut rng);
            }
        }
        self.rng = rng;

        // Prune disconnected live Empire Tycoon player ventures after 90s idle
        let now_tick = self.tick_sec;
        self.ventures
            .retain(|v| !v.is_live_player || now_tick.saturating_sub(v.last_seen_tick) <= 90);

        // 2. Step explicitly-launched Press Conferences only (no random background auto-press shocks)
        let mut shock_to_apply: Option<(String, f64)> = None;
        let mut press_broadcast: Option<String> = None;

        if let Some(pc) = self.active_press.as_mut() {
            if pc.remaining_sec > 1 {
                pc.remaining_sec -= 1;
            } else if pc.phase == "rumor" {
                pc.phase = "verdict";
                pc.remaining_sec = 14;
                shock_to_apply = Some((pc.script.ticker.clone(), pc.script.shock_pct));
                self.last_press_bullish = Some(pc.script.shock_pct >= 0.0);
                press_broadcast = Some(format!(
                    "{{\"type\":\"press_conference\",\"event\":{}}}",
                    pc.to_json()
                ));
            } else {
                self.active_press = None;
                press_broadcast = Some("{\"type\":\"press_conference\",\"event\":null}".to_string());
            }
        }

        if let Some((ticker, shock)) = shock_to_apply {
            for st in &mut self.stocks {
                if st.ticker == ticker {
                    st.apply_press_shock(shock);
                    break;
                }
            }
        }
        if let Some(pb) = press_broadcast {
            events.push(pb);
        }

        // 4. Tick & Settle DillyCast YES/NO Prediction Markets
        let mut settled_ids = Vec::new();
        for pm in &mut self.predictions {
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

            if !matches!(pm.rule, PredictionRule::ManualEvent) {
                if pm.remaining_sec > 1 {
                    pm.remaining_sec -= 1;
                } else {
                    settled_ids.push(pm.id);
                }
            } else if pm.remaining_sec > 1 {
                pm.remaining_sec -= 1;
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
                    PredictionRule::ManualEvent => true,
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
        if self.tick_sec % 90 == 0 && !self.market_halted {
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
        let resting_j: Vec<String> = self.resting_orders.iter().take(60).map(|o| o.to_json()).collect();
        let press_j = self
            .active_press
            .as_ref()
            .map(|p| p.to_json())
            .unwrap_or_else(|| "null".to_string());
        format!(
            "{{\"type\":\"exchange_tick\",\"tick\":{},\"online\":{},\"marketHalted\":{},\"volatilityScale\":{:.2},\"nextPressIn\":{},\"press\":{},\"stocks\":[{}],\"ventures\":[{}],\"predictions\":[{}],\"tape\":[{}],\"restingOrders\":[{}]}}",
            self.tick_sec,
            self.clients.len(),
            self.market_halted,
            self.volatility_scale,
            self.next_press_countdown,
            press_j,
            stocks_j.join(","),
            ventures_j.join(","),
            preds_j.join(","),
            tape_j.join(","),
            resting_j.join(",")
        )
    }

    fn admin_ipo_stock(&mut self, body: &str) -> Result<String, String> {
        let raw_tk = json_str(body, "ticker").unwrap_or_default();
        let ticker: String = raw_tk
            .trim()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .take(6)
            .collect::<String>()
            .to_ascii_uppercase();
        if ticker.len() < 2 {
            return Err("Ticker must be 2-6 alphanumeric characters.".to_string());
        }
        if self.stocks.iter().any(|s| s.ticker == ticker) {
            return Err(format!("Ticker ${} is already listed on Dilly Exchange.", ticker));
        }
        if self.stocks.len() >= 40 {
            return Err("Maximum listed equities (40) reached.".to_string());
        }

        let name: String = json_str(body, "name")
            .unwrap_or_else(|| format!("{} Corp", ticker))
            .trim()
            .chars()
            .take(40)
            .collect();
        let sector: String = json_str(body, "sector")
            .unwrap_or_else(|| "Technology".to_string())
            .trim()
            .chars()
            .take(28)
            .collect();
        let ceo: String = json_str(body, "ceo")
            .unwrap_or_else(|| "Founder CEO".to_string())
            .trim()
            .chars()
            .take(28)
            .collect();
        let ceo_avatar: String = json_str(body, "ceoAvatar")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "🚀".to_string())
            .chars()
            .take(4)
            .collect();
        let price = json_f64(body, "price").unwrap_or(125.0).clamp(1.0, 50_000.0);
        let shares_b = json_f64(body, "sharesBillion").unwrap_or(2.0).clamp(0.05, 50.0);
        let vol = json_f64(body, "volatility").unwrap_or(0.018).clamp(0.002, 0.12);
        let div = json_f64(body, "dividendYield").unwrap_or(0.004).clamp(0.0, 0.08);
        let rank = json_f64(body, "worldRank")
            .map(|r| r.clamp(1.0, 99.0) as u8)
            .unwrap_or((self.stocks.len() + 1).min(99) as u8);

        let mut rng = self.rng;
        let mut stock = Stock::new(
            ticker.clone(),
            name.clone(),
            sector,
            ceo,
            ceo_avatar,
            rank,
            shares_b,
            price,
            vol,
            div,
            &mut rng,
        );
        // Set exact IPO debut price on the latest candle!
        stock.price = price;
        stock.open_price = price;
        if let Some(last) = stock.candles.last_mut() {
            last.c = price;
            last.h = last.h.max(price);
            last.l = last.l.min(price);
        }
        self.rng = rng;

        let stock_json = stock.to_json();
        self.stocks.push(stock);
        self.stocks.sort_by_key(|s| s.world_rank);

        self.tape.insert(
            0,
            TapePrint {
                ticker: ticker.clone(),
                side: "IPO".to_string(),
                shares: (shares_b * 1000.0).clamp(100.0, 50_000.0),
                price,
                trader: "DX LISTING DESK".to_string(),
            },
        );
        self.tape.truncate(24);

        let chat = format!(
            "{{\"type\":\"chat_msg\",\"from\":\"🏛️ DX LISTING BELL\",\"text\":\"IPO LIVE: {} (${}) debuted at ${:.2}/sh!\"}}",
            json_esc(&name),
            json_esc(&ticker),
            price
        );
        self.broadcast(&chat);
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!("{{\"ok\":true,\"stock\":{}}}", stock_json))
    }

    fn admin_update_stock(&mut self, body: &str) -> Result<String, String> {
        let ticker = json_str(body, "ticker")
            .unwrap_or_default()
            .trim()
            .to_ascii_uppercase();
        let st = self
            .stocks
            .iter_mut()
            .find(|s| s.ticker == ticker)
            .ok_or_else(|| format!("Unknown ticker: {}", ticker))?;

        if let Some(px) = json_f64(body, "price") {
            if px.is_finite() && px >= 1.0 && px <= 100_000.0 {
                st.prev_price = st.price;
                st.price = px;
                if let Some(last) = st.candles.last_mut() {
                    last.h = last.h.max(px);
                    last.l = last.l.min(px);
                    last.c = px;
                }
            }
        }
        if let Some(bp) = json_f64(body, "basePrice") {
            if bp.is_finite() && bp >= 1.0 && bp <= 100_000.0 {
                st.base_price = bp;
            }
        }
        if let Some(v) = json_f64(body, "volatility") {
            if v.is_finite() {
                st.volatility = v.clamp(0.001, 0.15);
            }
        }
        if let Some(dy) = json_f64(body, "dividendYield") {
            if dy.is_finite() {
                st.dividend_yield = dy.clamp(0.0, 0.10);
            }
        }
        if let Some(sb) = json_f64(body, "sharesBillion") {
            if sb.is_finite() {
                st.shares_billion = sb.clamp(0.05, 100.0);
            }
        }
        if let Some(rk) = json_f64(body, "worldRank") {
            if rk.is_finite() {
                st.world_rank = rk.clamp(1.0, 99.0) as u8;
            }
        }
        if let Some(h) = json_bool(body, "halted") {
            st.halted = h;
        }
        if let Some(shock) = json_f64(body, "shockPct") {
            if shock.is_finite() && shock.abs() > 0.0001 {
                st.apply_press_shock(shock.clamp(-0.60, 1.00));
            }
        }

        let stock_json = st.to_json();
        self.stocks.sort_by_key(|s| s.world_rank);
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!("{{\"ok\":true,\"stock\":{}}}", stock_json))
    }

    fn admin_delist_stock(&mut self, body: &str) -> Result<String, String> {
        let ticker = json_str(body, "ticker")
            .unwrap_or_default()
            .trim()
            .to_ascii_uppercase();
        if self.stocks.len() <= 3 {
            return Err("Cannot delist below 3 active corporations.".to_string());
        }
        let pos = self
            .stocks
            .iter()
            .position(|s| s.ticker == ticker)
            .ok_or_else(|| format!("Ticker {} not found.", ticker))?;
        self.stocks.remove(pos);
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!("{{\"ok\":true,\"delisted\":\"{}\"}}", json_esc(&ticker)))
    }

    fn admin_launch_press(&mut self, body: &str) -> Result<String, String> {
        let ticker = json_str(body, "ticker")
            .unwrap_or_else(|| "DLAI".to_string())
            .trim()
            .to_ascii_uppercase();
        let stock_info = self
            .stocks
            .iter()
            .find(|s| s.ticker == ticker)
            .map(|s| (s.name.clone(), s.ceo.clone(), s.ceo_avatar.clone()))
            .unwrap_or_else(|| (format!("{} Corp", ticker), "Executive CEO".to_string(), "📢".to_string()));

        let headline = json_str(body, "headline").unwrap_or_default();
        if headline.trim().is_empty() {
            let pb = self.trigger_press_conference(Some(&ticker));
            self.broadcast(&pb);
            let snap = self.snapshot_json();
            self.broadcast(&snap);
            return Ok(format!("{{\"ok\":true,\"event\":{}}}", self.active_press.as_ref().map(|p| p.to_json()).unwrap_or_else(|| "null".to_string())));
        }

        let company = json_str(body, "company").filter(|s| !s.trim().is_empty()).unwrap_or(stock_info.0);
        let ceo = json_str(body, "ceo").filter(|s| !s.trim().is_empty()).unwrap_or(stock_info.1);
        let ceo_avatar = json_str(body, "ceoAvatar").filter(|s| !s.trim().is_empty()).unwrap_or(stock_info.2);
        let teaser = json_str(body, "teaser")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("BREAKING: {} calls emergency DX-TV press briefing!", company));
        let quote = json_str(body, "quote")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "This announcement changes global markets forever.".to_string());
        let journalist_q = json_str(body, "journalistQ")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("DX-TV: 'How will traders react to ${} right now?'", ticker));
        let shock_pct = json_f64(body, "shockPct").unwrap_or(0.15).clamp(-0.50, 0.80);
        let rumor_sec = json_f64(body, "rumorSec").unwrap_or(6.0).clamp(2.0, 25.0) as u32;

        let script = OwnedPressScript {
            ticker,
            company,
            ceo,
            ceo_avatar,
            teaser,
            headline: headline.trim().chars().take(120).collect(),
            quote: quote.trim().chars().take(180).collect(),
            journalist_q: journalist_q.trim().chars().take(140).collect(),
            shock_pct,
        };
        let pb = self.launch_custom_press_conference(script, rumor_sec);
        self.broadcast(&pb);
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!(
            "{{\"ok\":true,\"event\":{}}}",
            self.active_press.as_ref().map(|p| p.to_json()).unwrap_or_else(|| "null".to_string())
        ))
    }

    fn admin_create_dillycast(&mut self, body: &str) -> Result<String, String> {
        let title: String = json_str(body, "title")
            .unwrap_or_default()
            .trim()
            .chars()
            .take(110)
            .collect();
        if title.len() < 5 {
            return Err("DillyCast title must be at least 5 characters.".to_string());
        }
        let category: String = json_str(body, "category")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "SPECIAL EVENT".to_string())
            .trim()
            .to_ascii_uppercase()
            .chars()
            .take(20)
            .collect();
        let subtitle: String = json_str(body, "subtitle")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Official DillyCast market listed by Exchange Operations.".to_string())
            .trim()
            .chars()
            .take(150)
            .collect();
        let yes_price = json_f64(body, "yesPrice").unwrap_or(0.50).clamp(0.05, 0.95);
        let remaining_sec = json_f64(body, "durationSec").unwrap_or(180.0).clamp(20.0, 3600.0) as u32;
        let ticker_opt = json_str(body, "ticker")
            .map(|s| s.trim().to_ascii_uppercase())
            .filter(|s| !s.is_empty());
        let target_opt = json_f64(body, "targetPrice").filter(|p| p.is_finite() && *p > 0.0);

        let rule = match (ticker_opt, target_opt) {
            (Some(tk), Some(tp)) => PredictionRule::PriceAbove { ticker: tk, target: tp },
            _ => PredictionRule::ManualEvent,
        };

        let id = self.next_market_id;
        self.next_market_id += 1;
        let pm = PredictionMarket {
            id,
            category,
            title,
            subtitle,
            yes_price,
            volume_usd: 25_000.0,
            remaining_sec,
            rule,
        };
        let pm_json = pm.to_json();
        self.predictions.insert(0, pm);
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!("{{\"ok\":true,\"market\":{}}}", pm_json))
    }

    fn admin_settle_dillycast(&mut self, body: &str) -> Result<String, String> {
        let market_id = json_f64(body, "marketId").unwrap_or(0.0) as u32;
        let outcome_raw = json_str(body, "outcome")
            .unwrap_or_else(|| "YES".to_string())
            .trim()
            .to_ascii_uppercase();
        let outcome = if outcome_raw == "NO" { "NO" } else { "YES" };

        let pos = self
            .predictions
            .iter()
            .position(|p| p.id == market_id)
            .ok_or_else(|| format!("DillyCast market #{} not found.", market_id))?;
        let pm = self.predictions.remove(pos);
        let ev = format!(
            "{{\"type\":\"kalshi_settled\",\"marketId\":{},\"title\":\"{}\",\"outcome\":\"{}\"}}",
            pm.id,
            json_esc(&pm.title),
            outcome
        );
        self.broadcast(&ev);
        self.ensure_prediction_markets();
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!(
            "{{\"ok\":true,\"settledMarketId\":{},\"outcome\":\"{}\"}}",
            pm.id, outcome
        ))
    }

    fn admin_upsert_venture(&mut self, body: &str) -> Result<String, String> {
        let ticker: String = json_str(body, "ticker")
            .unwrap_or_else(|| format!("VIP-{}", self.ventures.len() + 1))
            .trim()
            .to_ascii_uppercase()
            .chars()
            .take(10)
            .collect();
        let company_name: String = json_str(body, "companyName")
            .unwrap_or_else(|| "Dilly Sovereign Ventures".to_string())
            .trim()
            .chars()
            .take(36)
            .collect();
        let player_name: String = json_str(body, "playerName")
            .unwrap_or_else(|| "Featured Founder".to_string())
            .trim()
            .chars()
            .take(28)
            .collect();
        let share_price = json_f64(body, "sharePrice").unwrap_or(180.0).clamp(5.0, 25_000.0);
        let val_disp: String = json_str(body, "valuationDisplay")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "$1.0B".to_string())
            .chars()
            .take(20)
            .collect();
        let rps_disp: String = json_str(body, "rpsDisplay")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "$12M/s".to_string())
            .chars()
            .take(20)
            .collect();
        let id = format!("admin_{}", ticker.to_ascii_lowercase());

        let v = PlayerVenture {
            id: id.clone(),
            ticker,
            player_name,
            company_name,
            suit: "suit_quantum_crown".to_string(),
            is_live_player: false,
            valuation_log: 10.0,
            valuation_display: val_disp,
            rps_display: rps_disp,
            prestige_count: 5,
            share_price,
            open_price: share_price,
            history: vec![share_price; 6],
            last_seen_tick: self.tick_sec,
        };
        let vj = v.to_json();
        if let Some(pos) = self.ventures.iter().position(|x| x.id == id) {
            self.ventures[pos] = v;
        } else {
            self.ventures.insert(0, v);
        }
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!("{{\"ok\":true,\"venture\":{}}}", vj))
    }

    fn admin_market_control(&mut self, body: &str) -> Result<String, String> {
        if let Some(h) = json_bool(body, "marketHalted") {
            self.market_halted = h;
            let notice = format!(
                "{{\"type\":\"chat_msg\",\"from\":\"🚨 EXCHANGE REGULATOR\",\"text\":\"{}\"}}",
                if h {
                    "CIRCUIT BREAKER TRIGGERED: All Dilly Exchange trading temporarily HALTED by Admin."
                } else {
                    "TRADING RESUMED: Dilly Exchange order books are LIVE!"
                }
            );
            self.broadcast(&notice);
        }
        if let Some(vs) = json_f64(body, "volatilityScale") {
            if vs.is_finite() {
                self.volatility_scale = vs.clamp(0.1, 5.0);
            }
        }
        if let Some(msg) = json_str(body, "broadcastChat") {
            let clean: String = msg.trim().chars().take(180).collect();
            if !clean.is_empty() {
                let notice = format!(
                    "{{\"type\":\"chat_msg\",\"from\":\"📢 DX EXCHANGE DESK\",\"text\":\"{}\"}}",
                    json_esc(&clean)
                );
                self.broadcast(&notice);
            }
        }
        if json_bool(body, "triggerDividend").unwrap_or(false) {
            self.broadcast("{\"type\":\"dividend_payout\"}");
        }
        let snap = self.snapshot_json();
        self.broadcast(&snap);
        Ok(format!(
            "{{\"ok\":true,\"marketHalted\":{},\"volatilityScale\":{:.2}}}",
            self.market_halted, self.volatility_scale
        ))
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

fn read_http_request(stream: &mut TcpStream) -> Option<(String, String, HashMap<String, String>, String)> {
    // Shared reader (dilly_core::http): headers + Content-Length body, packet splits handled.
    let raw = dilly_core::http::read_request_string(stream)?;
    let (header_str, body) = match raw.split_once("\r\n\r\n") {
        Some((h, b)) => (format!("{}\r\n\r\n", h), b.to_string()),
        None => return None,
    };
    let mut lines = header_str.lines();
    let first_line = lines.next()?.to_string();
    let mut headers = HashMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }
    Some((first_line, header_str, headers, body))
}

fn handle_client(mut stream: TcpStream, ex_arc: Arc<Mutex<ExchangeState>>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let (first_line, req, headers, body) = match read_http_request(&mut stream) {
        Some(r) => r,
        None => return,
    };
    let client_ip = dilly_core::http::client_ip_for_log(&req, stream.peer_addr().ok());

    if !req.to_ascii_lowercase().contains("upgrade: websocket") {
        let mut parts = first_line.split_whitespace();
        let method = parts.next().unwrap_or("GET");
        let full_path = parts.next().unwrap_or("/");
        let path = full_path.split('?').next().unwrap_or(full_path);

        if method == "GET" && (path == "/health" || path == "/healthz") {
            let ex = ex_arc.lock().unwrap();
            let body = format!(
                "{{\"ok\":true,\"game\":\"dilly-exchange\",\"online\":{},\"stocks\":{},\"ventures\":{},\"predictions\":{},\"marketHalted\":{},\"adminBridgeEnabled\":{}}}",
                ex.clients.len(),
                ex.stocks.len(),
                ex.ventures.len(),
                ex.predictions.len(),
                ex.market_halted,
                ex.admin_secret.is_some()
            );
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }
        if method == "GET" && path == "/api/market" {
            let ex = ex_arc.lock().unwrap();
            let body = ex.snapshot_json();
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }
        if method == "GET" && path == "/api/leaderboard" {
            let ex = ex_arc.lock().unwrap();
            let body = ex.leaderboard_json();
            send_http(&mut stream, "200 OK", "application/json", &body);
            return;
        }

        // LOCKED-DOWN INTERNAL ADMIN BRIDGE (HMAC-SHA256 signed by dilly-admin-auth ONLY)
        if path.starts_with("/internal/admin/") {
            let mut ex = ex_arc.lock().unwrap();
            let auth_check = verify_admin_hmac(
                ex.admin_secret.as_deref(),
                headers.get("x-dx-admin-timestamp").map(|s| s.as_str()),
                headers.get("x-dx-admin-signature").map(|s| s.as_str()),
                method,
                path,
                &body,
            );
            if let Err(reason) = auth_check {
                let err_json = format!("{{\"ok\":false,\"error\":\"{}\"}}", json_esc(reason));
                send_http(&mut stream, "403 Forbidden", "application/json", &err_json);
                return;
            }

            let result: Result<String, String> = match (method, path) {
                ("GET", "/internal/admin/state") => Ok(ex.snapshot_json()),
                ("POST", "/internal/admin/ipo") => ex.admin_ipo_stock(&body),
                ("POST", "/internal/admin/stock/update") => ex.admin_update_stock(&body),
                ("POST", "/internal/admin/stock/delist") => ex.admin_delist_stock(&body),
                ("POST", "/internal/admin/press") => ex.admin_launch_press(&body),
                ("POST", "/internal/admin/dillycast") => ex.admin_create_dillycast(&body),
                ("POST", "/internal/admin/dillycast/settle") => ex.admin_settle_dillycast(&body),
                ("POST", "/internal/admin/venture/ipo") => ex.admin_upsert_venture(&body),
                ("POST", "/internal/admin/market-control") => ex.admin_market_control(&body),
                _ => Err(format!("Unknown admin endpoint: {} {}", method, path)),
            };

            match result {
                Ok(json) => {
                    if method == "POST" {
                        let kind = match path {
                            "/internal/admin/ipo" => "IPO_LISTED",
                            "/internal/admin/press" => "PRESS_CONFERENCE",
                            "/internal/admin/stock/delist" => "STOCK_DELISTED",
                            "/internal/admin/market-control" => "MARKET_CONTROL",
                            _ => "ADMIN_ACTION",
                        };
                        let tk = json_str(&body, "ticker").unwrap_or_default();
                        redis_bus::emit(
                            kind,
                            if kind == "STOCK_DELISTED" || kind == "MARKET_CONTROL" { "WARN" } else { "INFO" },
                            &format!("Owner admin: {} {}", path.trim_start_matches("/internal/admin/"), if tk.is_empty() { String::new() } else { format!("${}", tk) }),
                            &format!("{{\"ticker\":\"{}\"}}", json_esc(&tk)),
                        );
                    }
                    send_http(&mut stream, "200 OK", "application/json", &json)
                }
                Err(msg) => {
                    let err_json = format!("{{\"ok\":false,\"error\":\"{}\"}}", json_esc(&msg));
                    send_http(&mut stream, "400 Bad Request", "application/json", &err_json);
                }
            }
            return;
        }

        send_http(
            &mut stream,
            "200 OK",
            "text/plain",
            "Dilly Exchange (DX) — Powered by Dilly Cloud\n",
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
                ip: client_ip.clone(),
            },
        );
        let welcome = format!("{{\"type\":\"welcome\",\"id\":{},\"online\":{}}}", id, ex.clients.len());
        redis_bus::emit(
            "CLIENT_CONNECTED",
            "INFO",
            &format!("Trader #{} connected ({} online)", id, ex.clients.len()),
            &format!("{{\"online\":{}}}", ex.clients.len()),
        );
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
                            drop_trader(&ex_arc, client_id);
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

    drop_trader(&ex_arc, client_id);
}

/// Removes a trader and reports who left (named traders only).
fn drop_trader(ex_arc: &Arc<Mutex<ExchangeState>>, client_id: u64) {
    if let Some(c) = ex_arc.lock().unwrap().clients.remove(&client_id) {
        if !c.name.starts_with("Trader #") {
            redis_bus::player_event("PLAYER_LEFT", "INFO", &c.name, c.ip.as_deref(),
                &format!("left with net worth {:.0}", c.net_worth));
        }
    }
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
                        let new_name: String = tr.chars().take(26).collect();
                        if c.name != new_name {
                            let first = c.name.starts_with("Trader #");
                            c.name = new_name;
                            redis_bus::player_event(
                                "PLAYER_JOINED", "INFO", &c.name, c.ip.as_deref(),
                                if first { "opened the trading floor" } else { "changed name" },
                            );
                        }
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
                let changed = ex
                    .leaderboard
                    .get(&r.name)
                    .map(|prev| (prev.net_worth - r.net_worth).abs() >= 1.0 || prev.rank_title != r.rank_title)
                    .unwrap_or(true);
                ex.leaderboard.insert(r.name.clone(), r);
                if changed {
                    ex.persist_leaderboard_to_redis();
                    let lb = format!("{{\"type\":\"leaderboard\",\"data\":{}}}", ex.leaderboard_json());
                    ex.broadcast(&lb);
                }
            }
        }
        "place_limit_order" => {
            if ex.market_halted {
                return;
            }
            let id = json_str(msg, "orderId").unwrap_or_else(|| format!("ord_{}", ex.tick_sec));
            let ticker = json_str(msg, "ticker").unwrap_or_default().to_ascii_uppercase();
            let side = json_str(msg, "side").unwrap_or_else(|| "BUY".to_string()).to_ascii_uppercase();
            let order_type = json_str(msg, "orderType").unwrap_or_else(|| "LIMIT".to_string()).to_ascii_uppercase();
            let shares = json_f64(msg, "shares").unwrap_or(1.0).clamp(1.0, 5000.0);
            let limit_price = json_f64(msg, "limitPrice").filter(|v| v.is_finite() && *v > 0.0);
            let stop_price = json_f64(msg, "stopPrice").filter(|v| v.is_finite() && *v > 0.0);
            let trader = ex
                .clients
                .get(&client_id)
                .map(|c| c.name.clone())
                .unwrap_or_else(|| "Trader".to_string());
            if ex.stocks.iter().any(|s| s.ticker == ticker && !s.halted) {
                ex.resting_orders.retain(|o| o.id != id);
                ex.resting_orders.insert(
                    0,
                    RestingOrder {
                        id,
                        ticker: ticker.clone(),
                        side: side.clone(),
                        order_type: order_type.clone(),
                        shares,
                        limit_price,
                        stop_price,
                        trader: trader.clone(),
                    },
                );
                ex.resting_orders.truncate(80);
                redis_bus::emit(
                    "ORDER_PLACED",
                    "INFO",
                    &format!("{} queued {} {} {} ${}", trader, order_type, side, shares as u64, ticker),
                    &format!("{{\"ticker\":\"{}\",\"side\":\"{}\",\"shares\":{:.0}}}", json_esc(&ticker), json_esc(&side), shares),
                );
                let snap = ex.snapshot_json();
                ex.broadcast(&snap);
            }
        }
        "cancel_limit_order" => {
            if let Some(id) = json_str(msg, "orderId") {
                let before = ex.resting_orders.len();
                ex.resting_orders.retain(|o| o.id != id);
                if ex.resting_orders.len() != before {
                    let snap = ex.snapshot_json();
                    ex.broadcast(&snap);
                }
            }
        }
        "trade_stock" => {
            if ex.market_halted {
                return;
            }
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
                    if st.halted {
                        return;
                    }
                    st.apply_order_impact(is_buy, shares);
                    exec_price = Some(st.price);
                    break;
                }
            }
            if let Some(price) = exec_price {
                // Prune any resting orders on this ticker that have now crossed into fill territory
                ex.resting_orders.retain(|o| {
                    if o.ticker != ticker {
                        return true;
                    }
                    let buy_side = o.side == "BUY" || o.side == "COVER";
                    if o.order_type == "LIMIT" {
                        if let Some(lp) = o.limit_price {
                            return !(if buy_side { price <= lp } else { price >= lp });
                        }
                    } else if o.order_type == "STOP" {
                        if let Some(sp) = o.stop_price {
                            return !(if buy_side { price >= sp } else { price <= sp });
                        }
                    }
                    true
                });
                ex.persist_prices_to_redis();
                redis_bus::emit(
                    "STOCK_TRADE",
                    "INFO",
                    &format!("{} {} {} ${} @ ${:.2}", trader, side, shares as u64, ticker, price),
                    &format!(
                        "{{\"ticker\":\"{}\",\"side\":\"{}\",\"shares\":{},\"price\":{:.2}}}",
                        json_esc(&ticker),
                        json_esc(&side),
                        shares,
                        price
                    ),
                );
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
        "trade_option" => {
            if ex.market_halted {
                return;
            }
            let ticker = json_str(msg, "ticker").unwrap_or_default().to_ascii_uppercase();
            let opt_type = json_str(msg, "optionType").unwrap_or_else(|| "CALL".to_string()).to_ascii_uppercase();
            let action = json_str(msg, "action").unwrap_or_else(|| "BTO".to_string()).to_ascii_uppercase();
            let contracts = json_f64(msg, "contracts").unwrap_or(1.0).clamp(1.0, 500.0);
            let delta = json_f64(msg, "delta").unwrap_or(0.5).abs().clamp(0.05, 1.0);
            let trader = ex
                .clients
                .get(&client_id)
                .map(|c| c.name.clone())
                .unwrap_or_else(|| "Trader".to_string());
            let is_call = opt_type == "CALL";
            let is_long_flow = action == "BTO" || action == "BTC";
            let bullish = (is_call && is_long_flow) || (!is_call && !is_long_flow);
            let equiv_shares = (contracts * 100.0 * delta * 0.35).clamp(1.0, 5000.0);
            let mut exec_price = None;
            for st in &mut ex.stocks {
                if st.ticker == ticker {
                    if st.halted {
                        return;
                    }
                    st.apply_order_impact(bullish, equiv_shares);
                    exec_price = Some(st.price);
                    break;
                }
            }
            if let Some(price) = exec_price {
                ex.persist_prices_to_redis();
                let side_label = format!("{} {}", action, if is_call { "CALL" } else { "PUT" });
                redis_bus::emit(
                    "OPTION_TRADE",
                    "INFO",
                    &format!("{} {} {}x ${} (spot ${:.2})", trader, side_label, contracts as u64, ticker, price),
                    &format!(
                        "{{\"ticker\":\"{}\",\"action\":\"{}\",\"optionType\":\"{}\",\"contracts\":{},\"spot\":{:.2}}}",
                        json_esc(&ticker),
                        json_esc(&action),
                        json_esc(&opt_type),
                        contracts,
                        price
                    ),
                );
                ex.tape.insert(
                    0,
                    TapePrint {
                        ticker,
                        side: if bullish { "BUY".to_string() } else { "SELL".to_string() },
                        shares: equiv_shares.round(),
                        price,
                        trader: format!("{} (OPT)", trader),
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
                redis_bus::emit(
                    "DILLYCAST_BET",
                    "INFO",
                    &format!("{} contracts {} on DillyCast #{}", contracts as u64, side, market_id),
                    &format!("{{\"marketId\":{},\"side\":\"{}\",\"contracts\":{}}}", market_id, json_esc(&side), contracts),
                );
                let snap = ex.snapshot_json();
                ex.broadcast(&snap);
            }
        }
        "trigger_press_conf" => {
            let pref = json_str(msg, "ticker").map(|s| s.to_ascii_uppercase());
            let payload = ex.trigger_press_conference(pref.as_deref());
            redis_bus::emit(
                "PRESS_CONFERENCE",
                "INFO",
                &format!("DX-TV press conference started ({})", pref.as_deref().unwrap_or("random CEO")),
                "{}",
            );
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

// ---------- Persistence (see persist.rs) ----------
impl ExchangeState {
    fn to_snapshot(&self) -> String {
        use persist::Line;
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let mut o = String::with_capacity(64 * 1024);
        Line::new("DXSNAP").u(persist::VERSION as u64).u(now).end(&mut o);
        Line::new("META")
            .u(self.next_market_id as u64)
            .u(self.next_press_id as u64)
            .u(self.tick_sec)
            .b(self.market_halted)
            .f(self.volatility_scale)
            .u(match self.last_press_bullish { None => 0, Some(false) => 1, Some(true) => 2 })
            .u(self.next_press_countdown as u64)
            .end(&mut o);
        for st in &self.stocks {
            Line::new("STOCK")
                .s(&st.ticker).s(&st.name).s(&st.sector).s(&st.ceo).s(&st.ceo_avatar)
                .u(st.world_rank as u64)
                .f(st.shares_billion).f(st.dividend_yield)
                .f(st.price).f(st.open_price).f(st.prev_price).f(st.base_price)
                .f(st.volatility).f(st.momentum).f(st.volume_24h)
                .b(st.halted)
                .end(&mut o);
            for c in &st.candles {
                Line::new("CANDLE").s(&st.ticker).u(c.t).f(c.o).f(c.h).f(c.l).f(c.c).f(c.v).end(&mut o);
            }
        }
        for v in &self.ventures {
            let hist: Vec<String> = v.history.iter().map(|x| format!("{:?}", x)).collect();
            Line::new("VENTURE")
                .s(&v.id).s(&v.ticker).s(&v.player_name).s(&v.company_name).s(&v.suit)
                .b(v.is_live_player)
                .f(v.valuation_log).s(&v.valuation_display).s(&v.rps_display)
                .u(v.prestige_count as u64)
                .f(v.share_price).f(v.open_price)
                .s(&hist.join(","))
                .u(v.last_seen_tick)
                .end(&mut o);
        }
        for p in &self.predictions {
            let l = Line::new("PRED")
                .u(p.id as u64).s(&p.category).s(&p.title).s(&p.subtitle)
                .f(p.yes_price).f(p.volume_usd).u(p.remaining_sec as u64);
            let l = match &p.rule {
                PredictionRule::PriceAbove { ticker, target } => l.s("price_above").s(ticker).f(*target),
                PredictionRule::NextPressBullish => l.s("next_press_bullish"),
                PredictionRule::TitanOutperform { a, b, start_a, start_b } => {
                    l.s("titan_outperform").s(a).s(b).f(*start_a).f(*start_b)
                }
                PredictionRule::TycoonVentureSurge { venture_id, start_price, target_pct } => {
                    l.s("venture_surge").s(venture_id).f(*start_price).f(*target_pct)
                }
                PredictionRule::BigThreeGreen { start_sum } => l.s("big_three_green").f(*start_sum),
                PredictionRule::ManualEvent => l.s("manual"),
            };
            l.end(&mut o);
        }
        for r in self.leaderboard.values() {
            Line::new("LEADER").s(&r.name).f(r.net_worth).s(&r.rank_title).end(&mut o);
        }
        for t in &self.tape {
            Line::new("TAPE").s(&t.ticker).s(&t.side).f(t.shares).f(t.price).s(&t.trader).end(&mut o);
        }
        Line::new("END").end(&mut o);
        o
    }

    /// Restores a snapshot. Returns false (and changes nothing) if it is unreadable or truncated.
    fn apply_snapshot(&mut self, body: &str) -> bool {
        use persist::Fields;
        let mut lines = body.lines();
        let Some(first) = lines.next() else { return false };
        let (k, mut f) = Fields::parse(first);
        if k != "DXSNAP" || f.u() == 0 {
            return false;
        }
        if !body.trim_end().ends_with("END") {
            return false; // partial write: keep the fresh market instead
        }
        let mut stocks: Vec<Stock> = Vec::new();
        let mut ventures: Vec<PlayerVenture> = Vec::new();
        let mut predictions: Vec<PredictionMarket> = Vec::new();
        let mut leaderboard: HashMap<String, LeaderRow> = HashMap::new();
        let mut tape: Vec<TapePrint> = Vec::new();
        let mut meta: Option<Fields> = None;
        for line in lines {
            let (kind, mut f) = Fields::parse(line);
            match kind.as_str() {
                "META" => meta = Some(f),
                "STOCK" if f.len() >= 16 => {
                    let ticker = f.s();
                    // start from the built-in definition when there is one (keeps code-side fields)
                    let mut st = self.stocks.iter().find(|s| s.ticker == ticker).cloned().unwrap_or_else(|| Stock {
                        ticker: ticker.clone(),
                        name: String::new(),
                        sector: String::new(),
                        ceo: String::new(),
                        ceo_avatar: String::new(),
                        world_rank: 0,
                        shares_billion: 1.0,
                        dividend_yield: 0.0,
                        price: 100.0,
                        open_price: 100.0,
                        prev_price: 100.0,
                        base_price: 100.0,
                        volatility: 0.01,
                        momentum: 0.0,
                        volume_24h: 0.0,
                        halted: false,
                        candles: Vec::new(),
                    });
                    st.name = f.s();
                    st.sector = f.s();
                    st.ceo = f.s();
                    st.ceo_avatar = f.s();
                    st.world_rank = f.u().min(255) as u8;
                    st.shares_billion = f.f();
                    st.dividend_yield = f.f();
                    st.price = f.f();
                    st.open_price = f.f();
                    st.prev_price = f.f();
                    st.base_price = f.f();
                    st.volatility = f.f();
                    st.momentum = f.f();
                    st.volume_24h = f.f();
                    st.halted = f.b();
                    st.candles.clear();
                    if st.price > 0.0 {
                        stocks.push(st);
                    }
                }
                "CANDLE" => {
                    let ticker = f.s();
                    if let Some(st) = stocks.iter_mut().find(|s| s.ticker == ticker) {
                        st.candles.push(market::Candle { t: f.u(), o: f.f(), h: f.f(), l: f.f(), c: f.f(), v: f.f() });
                    }
                }
                "VENTURE" => {
                    let id = f.s();
                    let ticker = f.s();
                    let player_name = f.s();
                    let company_name = f.s();
                    let suit = f.s();
                    let is_live_player = f.b();
                    let valuation_log = f.f();
                    let valuation_display = f.s();
                    let rps_display = f.s();
                    let prestige_count = f.u() as u32;
                    let share_price = f.f();
                    let open_price = f.f();
                    let history = f.s().split(',').filter_map(|x| x.parse::<f64>().ok()).collect();
                    let last_seen_tick = f.u();
                    ventures.push(PlayerVenture {
                        id, ticker, player_name, company_name, suit, is_live_player, valuation_log,
                        valuation_display, rps_display, prestige_count, share_price, open_price, history,
                        last_seen_tick,
                    });
                }
                "PRED" => {
                    let id = f.u() as u32;
                    let category = f.s();
                    let title = f.s();
                    let subtitle = f.s();
                    let yes_price = f.f().clamp(0.05, 0.95);
                    let volume_usd = f.f();
                    let remaining_sec = f.u() as u32;
                    let rule = match f.s().as_str() {
                        "price_above" => PredictionRule::PriceAbove { ticker: f.s(), target: f.f() },
                        "next_press_bullish" => PredictionRule::NextPressBullish,
                        "titan_outperform" => PredictionRule::TitanOutperform { a: f.s(), b: f.s(), start_a: f.f(), start_b: f.f() },
                        "venture_surge" => PredictionRule::TycoonVentureSurge { venture_id: f.s(), start_price: f.f(), target_pct: f.f() },
                        "big_three_green" => PredictionRule::BigThreeGreen { start_sum: f.f() },
                        "manual" => PredictionRule::ManualEvent,
                        _ => continue,
                    };
                    predictions.push(PredictionMarket { id, category, title, subtitle, yes_price, volume_usd, remaining_sec, rule });
                }
                "LEADER" => {
                    let name = f.s();
                    let net_worth = f.f();
                    let rank_title = f.s();
                    leaderboard.insert(name.clone(), LeaderRow { name, net_worth, rank_title });
                }
                "TAPE" => tape.push(TapePrint { ticker: f.s(), side: f.s(), shares: f.f(), price: f.f(), trader: f.s() }),
                _ => {}
            }
        }
        if stocks.is_empty() {
            return false;
        }
        if let Some(mut m) = meta {
            self.next_market_id = (m.u() as u32).max(101);
            self.next_press_id = (m.u() as u32).max(1);
            self.tick_sec = m.u();
            self.market_halted = m.b();
            self.volatility_scale = m.f().clamp(0.05, 10.0);
            self.last_press_bullish = match m.u() { 1 => Some(false), 2 => Some(true), _ => None };
            self.next_press_countdown = m.u() as u32;
        }
        let max_pred = predictions.iter().map(|p| p.id).max().unwrap_or(0);
        self.next_market_id = self.next_market_id.max(max_pred + 1);
        self.stocks = stocks;
        self.ventures = ventures;
        self.predictions = predictions;
        self.leaderboard = leaderboard;
        self.tape = tape;
        self.active_press = None;
        self.ensure_prediction_markets();
        true
    }
}

/// `synced` is false when the saved state could not be read at start (store unreachable):
/// keep retrying the read, apply it if found, and only then begin saving, so a temporarily
/// unreachable database never gets overwritten by a fresh market.
fn spawn_persistence(ex_arc: Arc<Mutex<ExchangeState>>, store: persist::Store, mut synced: bool) {
    let every = persist::save_interval_secs();
    thread::spawn(move || {
        let mut last_err = String::new();
        loop {
            thread::sleep(Duration::from_secs(every));
            if !synced {
                match store.load() {
                    Ok(Some(body)) => {
                        let ok = ex_arc.lock().unwrap().apply_snapshot(&body);
                        println!("[DX persist] store reachable again; {} saved market", if ok { "restored" } else { "could not read" });
                        synced = true;
                    }
                    Ok(None) => synced = true,
                    Err(_) => continue,
                }
            }
            let body = ex_arc.lock().unwrap().to_snapshot(); // serialize under the lock, write outside it
            match store.save(&body) {
                Ok(()) => last_err.clear(),
                Err(e) if e != last_err => {
                    eprintln!("[DX persist] save failed: {}", e);
                    last_err = e;
                }
                Err(_) => {}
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

    let ha_ctx = ha::HaContext::from_env("dilly-exchange");
    if let Ok(s) = std::env::var("DX_ADMIN_SHARED_SECRET") {
        if !s.trim().is_empty() && !ha::dev_mode() && (s.trim().len() < 32 || ha::looks_like_placeholder(&s)) {
            eprintln!("[dilly-exchange] REFUSING TO START: DX_ADMIN_SHARED_SECRET must be at least 32 characters and not a placeholder (deploy/scripts/gen-env.sh), or set DILLY_ENV=dev.");
            std::process::exit(78);
        }
    }
    let store = persist::Store::from_env(&ha_ctx);
    let mut state = ExchangeState::new();
    let mut synced = true;
    match store.load() {
        Ok(Some(body)) => {
            if state.apply_snapshot(&body) {
                println!(
                    "[DX persist] restored {} stocks, {} ventures, {} DillyCast markets, {} leaderboard rows from {}",
                    state.stocks.len(), state.ventures.len(), state.predictions.len(), state.leaderboard.len(), store.describe()
                );
            } else {
                eprintln!("[DX persist] saved state in {} was unreadable; starting a fresh market", store.describe());
            }
        }
        Ok(None) => println!("[DX persist] state store: {} (nothing saved yet)", store.describe()),
        Err(e) => {
            synced = false;
            eprintln!("[DX persist] could not read {} ({}); trading on a fresh market, saving paused until it is reachable", store.describe(), e);
        }
    }
    let ex = Arc::new(Mutex::new(state));
    spawn_exchange_loop(Arc::clone(&ex));
    if store.enabled() {
        spawn_persistence(Arc::clone(&ex), store, synced);
    }

    let bus = redis_bus::init_global("dilly-exchange", "Dilly Exchange (DX)", port, true);
    ex.lock().unwrap().hydrate_from_redis();
    {
        let st = Arc::clone(&ex);
        redis_bus::spawn_heartbeat(move || {
            let ex = st.lock().unwrap();
            let (top_tk, top_px) = ex
                .stocks
                .first()
                .map(|s| (s.ticker.clone(), s.price))
                .unwrap_or_default();
            redis_bus::Sample {
                status: if ex.market_halted { "degraded" } else { "ok" },
                online_players: ex.clients.len(),
                active_rooms: ex.predictions.len(),
                postgres_connected: false,
                detail_json: format!(
                    "{{\"stocks\":{},\"ventures\":{},\"dillycastMarkets\":{},\"marketHalted\":{},\"volatilityScale\":{:.2},\"pressLive\":{},\"tapePrints\":{},\"topTicker\":\"{}\",\"topPrice\":{:.2}}}",
                    ex.stocks.len(),
                    ex.ventures.len(),
                    ex.predictions.len(),
                    ex.market_halted,
                    ex.volatility_scale,
                    ex.active_press.is_some(),
                    ex.tape.len(),
                    json_esc(&top_tk),
                    top_px
                ),
            }
        });
    }
    {
        let st = Arc::clone(&ex);
        bus.spawn_listeners(
            move |action, message, _from| {
                let mut ex = st.lock().unwrap();
                match action {
                    "ANNOUNCE" if !message.trim().is_empty() => {
                        let payload = format!(
                            "{{\"type\":\"chat_msg\",\"from\":\"Dilly Cloud HQ\",\"text\":\"{}\"}}",
                            json_esc(&message.chars().take(200).collect::<String>())
                        );
                        ex.broadcast(&payload);
                    }
                    "HALT" => {
                        ex.market_halted = true;
                        redis_bus::emit("MARKET_HALTED", "WARN", "Dilly Exchange halted via ops command", "{}");
                    }
                    "RESUME" => {
                        ex.market_halted = false;
                        redis_bus::emit("MARKET_RESUMED", "INFO", "Dilly Exchange resumed via ops command", "{}");
                    }
                    _ => {}
                }
            },
            |_src, _kind, _summary, _raw| {},
        );
    }
    redis_bus::emit("SERVICE_STARTED", "INFO", "Dilly Exchange (DX) online", "{}");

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

    fn strip_header(s: &str) -> String {
        s.lines().skip(1).collect::<Vec<_>>().join("\n")
    }

    #[test]
    fn snapshot_roundtrip_restores_market() {
        let mut a = ExchangeState::new();
        for _ in 0..40 {
            a.step_one_second();
        }
        a.market_halted = true;
        a.volatility_scale = 1.75;
        a.leaderboard.insert(
            "Pickle\tTrader".into(),
            LeaderRow { name: "Pickle\tTrader".into(), net_worth: 1_234_567.891, rank_title: "Brine \"Baron\"".into() },
        );
        if let Some(st) = a.stocks.first_mut() {
            st.price = 123.456789012345;
        }
        let snap = a.to_snapshot();
        assert!(snap.ends_with("END\n"));

        let mut b = ExchangeState::new();
        assert!(b.apply_snapshot(&snap), "snapshot should load");
        assert_eq!(strip_header(&b.to_snapshot()), strip_header(&snap), "restored state re-serializes identically");
        assert!(b.market_halted);
        assert_eq!(b.stocks[0].price, 123.456789012345);
        assert_eq!(b.leaderboard["Pickle\tTrader"].rank_title, "Brine \"Baron\"");
        assert_eq!(b.stocks[0].candles.len(), a.stocks[0].candles.len());
    }

    #[test]
    fn truncated_or_garbage_snapshot_is_ignored() {
        let a = ExchangeState::new();
        let snap = a.to_snapshot();
        let cut = &snap[..snap.len() / 2];
        let mut b = ExchangeState::new();
        let before = strip_header(&b.to_snapshot());
        assert!(!b.apply_snapshot(cut));
        assert!(!b.apply_snapshot("hello world"));
        assert_eq!(strip_header(&b.to_snapshot()), before, "failed loads leave the market untouched");
    }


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

    #[test]
    fn admin_hmac_enforces_secret_signature_and_freshness() {
        let secret = "super-locked-down-dx-admin-bridge-secret-2026";
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs()
            .to_string();
        let body = r#"{"ticker":"PIKL","price":250}"#;
        let canonical = format!("{}\nPOST\n/internal/admin/ipo\n{}", now, body);
        let sig = admin_auth::hmac_sha256_hex(secret.as_bytes(), canonical.as_bytes());

        // Valid signature passes
        assert!(verify_admin_hmac(
            Some(secret),
            Some(&now),
            Some(&sig),
            "POST",
            "/internal/admin/ipo",
            body
        ).is_ok());

        // Missing secret fails closed
        assert!(verify_admin_hmac(
            None,
            Some(&now),
            Some(&sig),
            "POST",
            "/internal/admin/ipo",
            body
        ).is_err());

        // Tampered body fails
        assert!(verify_admin_hmac(
            Some(secret),
            Some(&now),
            Some(&sig),
            "POST",
            "/internal/admin/ipo",
            r#"{"ticker":"PIKL","price":9999}"#
        ).is_err());

        // Expired timestamp fails
        assert!(verify_admin_hmac(
            Some(secret),
            Some("1700000000"),
            Some(&sig),
            "POST",
            "/internal/admin/ipo",
            body
        ).is_err());
    }

    #[test]
    fn admin_can_ipo_halt_update_and_delist_stocks() {
        let mut ex = ExchangeState::new();
        let before = ex.stocks.len();
        let res = ex.admin_ipo_stock(
            r#"{"ticker":"PIKL","name":"Pickle Robotics","sector":"Robotics","ceo":"Dr. Dill","ceoAvatar":"🤖","price":320.0,"sharesBillion":2.5,"volatility":0.02,"dividendYield":0.005,"worldRank":4}"#,
        );
        assert!(res.is_ok());
        assert_eq!(ex.stocks.len(), before + 1);
        assert!((ex.stock_price("PIKL") - 320.0).abs() < 0.01);

        // Halt and update price
        assert!(ex.admin_update_stock(r#"{"ticker":"PIKL","halted":true,"price":400.0}"#).is_ok());
        let pikl = ex.stocks.iter().find(|s| s.ticker == "PIKL").unwrap();
        assert!(pikl.halted);
        assert!((pikl.price - 400.0).abs() < 0.01);

        // Custom Press Conf & DillyCast market
        assert!(ex.admin_launch_press(r#"{"ticker":"PIKL","headline":"PIKL SHIPS 1M BOTS","shockPct":0.25}"#).is_ok());
        assert!(ex.active_press.is_some());
        assert!(ex.admin_create_dillycast(r#"{"title":"Will $PIKL hit $500?","ticker":"PIKL","targetPrice":500,"yesPrice":0.42}"#).is_ok());

        // Delist
        assert!(ex.admin_delist_stock(r#"{"ticker":"PIKL"}"#).is_ok());
        assert_eq!(ex.stocks.len(), before);
    }

    #[test]
    fn cloud_prices_stay_flat_without_orders_and_move_only_on_real_trades() {
        let mut ex = ExchangeState::new();
        let start_prices: Vec<(String, f64)> = ex
            .stocks
            .iter()
            .map(|s| (s.ticker.clone(), s.price))
            .collect();
        // Run 30 seconds with zero orders: prices and volumes must remain 100% unchanged (no fake ticks)
        for _ in 0..30 {
            let _ = ex.step_one_second();
        }
        for (tk, p0) in &start_prices {
            let st = ex.stocks.iter().find(|s| &s.ticker == tk).unwrap();
            assert!((st.price - p0).abs() < 1e-9, "{} drifted without orders!", tk);
            assert_eq!(st.volume_24h, 0.0, "{} had fake volume without orders!", tk);
        }
        assert!(ex.tape.is_empty());

        // Now apply a real BUY order on DLAI -> price moves strictly UP with exact real volume
        let dlai_before = ex.stock_price("DLAI");
        ex.stocks[0].apply_order_impact(true, 25.0);
        let dlai_after_buy = ex.stock_price("DLAI");
        assert!(dlai_after_buy > dlai_before);
        assert!((ex.stocks[0].volume_24h - 25.0).abs() < 1e-6);

        // Apply a real SELL order on DLAI -> price moves strictly DOWN
        ex.stocks[0].apply_order_impact(false, 40.0);
        let dlai_after_sell = ex.stock_price("DLAI");
        assert!(dlai_after_sell < dlai_after_buy);
        assert!((ex.stocks[0].volume_24h - 65.0).abs() < 1e-6);
    }

    #[test]
    fn resting_limit_orders_and_market_halt_enforcement() {
        let state = Arc::new(Mutex::new(ExchangeState::new()));
        // Place a resting limit buy on DLAI
        handle_message(
            &state,
            42,
            r#"{"type":"place_limit_order","orderId":"ord_1","ticker":"DLAI","side":"BUY","orderType":"LIMIT","shares":50,"limitPrice":600.0}"#,
        );
        {
            let ex = state.lock().unwrap();
            assert_eq!(ex.resting_orders.len(), 1);
            assert_eq!(ex.resting_orders[0].ticker, "DLAI");
            assert!(ex.snapshot_json().contains("\"restingOrders\":[{"));
        }
        // Cancel resting limit order
        handle_message(&state, 42, r#"{"type":"cancel_limit_order","orderId":"ord_1"}"#);
        {
            let ex = state.lock().unwrap();
            assert!(ex.resting_orders.is_empty());
        }
        // Market halt blocks trades completely
        let p_before = {
            let mut ex = state.lock().unwrap();
            ex.market_halted = true;
            ex.stock_price("DLAI")
        };
        handle_message(&state, 42, r#"{"type":"trade_stock","ticker":"DLAI","side":"BUY","shares":100}"#);
        {
            let ex = state.lock().unwrap();
            assert!((ex.stock_price("DLAI") - p_before).abs() < 1e-9);
            assert!(ex.tape.is_empty());
        }
    }
}

