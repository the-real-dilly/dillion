//! Core market microstructure, OHLC candlesticks, Fake Press Conferences,
//! Empire Tycoon Player Ventures, and DillyCast YES/NO Prediction Markets.

use crate::ws::json_esc;

#[derive(Clone, Debug)]
pub struct Candle {
    pub t: u64,
    pub o: f64,
    pub h: f64,
    pub l: f64,
    pub c: f64,
    pub v: f64,
}

#[derive(Clone, Debug)]
pub struct Stock {
    pub ticker: String,
    pub name: String,
    pub sector: String,
    pub ceo: String,
    pub ceo_avatar: String,
    pub world_rank: u8,
    pub shares_billion: f64, // Market Cap = price * shares_billion ($B)
    pub dividend_yield: f64, // quarterly payout per share fraction
    pub price: f64,
    pub open_price: f64,
    pub prev_price: f64,
    pub base_price: f64,
    pub volatility: f64,
    pub momentum: f64,
    pub volume_24h: f64,
    pub halted: bool,
    pub candles: Vec<Candle>,
}

impl Stock {
    pub fn new(
        ticker: impl Into<String>,
        name: impl Into<String>,
        sector: impl Into<String>,
        ceo: impl Into<String>,
        ceo_avatar: impl Into<String>,
        world_rank: u8,
        shares_billion: f64,
        base_price: f64,
        volatility: f64,
        dividend_yield: f64,
        rng: &mut u64,
    ) -> Self {
        let mut candles = Vec::with_capacity(40);
        let mut p = base_price * 0.96;
        for i in 0..32u64 {
            let r1 = next_rand_signed(rng);
            let r2 = next_rand_signed(rng);
            let o = p;
            let c = (o * (1.0 + r1 * volatility * 1.15 + (base_price - o) / base_price * 0.06))
                .clamp(base_price * 0.45, base_price * 2.5);
            let h = o.max(c) * (1.0 + r2.abs() * volatility * 0.65);
            let l = o.min(c) * (1.0 - r2.abs() * volatility * 0.65);
            let v = (1200.0 + r1.abs() * 8500.0) * (12.0 - world_rank as f64).max(1.0);
            candles.push(Candle { t: i, o, h, l, c, v });
            p = c;
        }
        let open_price = candles.first().map(|c| c.o).unwrap_or(base_price);
        Self {
            ticker: ticker.into(),
            name: name.into(),
            sector: sector.into(),
            ceo: ceo.into(),
            ceo_avatar: ceo_avatar.into(),
            world_rank,
            shares_billion,
            dividend_yield,
            price: p,
            open_price,
            prev_price: p,
            base_price,
            volatility,
            momentum: 0.0,
            volume_24h: 45_000.0 * (12.0 - world_rank as f64).max(1.0),
            halted: false,
            candles,
        }
    }

    pub fn market_cap_b(&self) -> f64 {
        self.price * self.shares_billion
    }

    pub fn step(&mut self, tick_sec: u64, new_candle: bool, vol_scale: f64, rng: &mut u64) {
        if self.halted {
            return;
        }
        let u = next_rand_signed(rng);
        let revert = (self.base_price - self.price) / self.base_price * 0.014;
        let delta = revert + u * self.volatility * vol_scale + self.momentum;
        self.momentum *= 0.68;
        if self.momentum.abs() < 0.0005 {
            self.momentum = 0.0;
        }
        self.prev_price = self.price;
        self.price = (self.price * (1.0 + delta)).clamp(self.base_price * 0.2, self.base_price * 8.0);
        let vol_add = (240.0 + u.abs() * 1800.0) * (12.0 - self.world_rank as f64).max(1.0);
        self.volume_24h += vol_add;

        if new_candle || self.candles.is_empty() {
            self.candles.push(Candle {
                t: tick_sec,
                o: self.prev_price,
                h: self.prev_price.max(self.price),
                l: self.prev_price.min(self.price),
                c: self.price,
                v: vol_add,
            });
            if self.candles.len() > 42 {
                self.candles.remove(0);
            }
        } else if let Some(last) = self.candles.last_mut() {
            last.h = last.h.max(self.price);
            last.l = last.l.min(self.price);
            last.c = self.price;
            last.v += vol_add;
        }
    }

    pub fn apply_order_impact(&mut self, is_buy: bool, shares: f64) {
        if self.halted {
            return;
        }
        let clamped = shares.clamp(1.0, 5000.0);
        let pct = (0.003 + clamped.ln_1p() * 0.0045).min(0.065);
        self.prev_price = self.price;
        if is_buy {
            self.price *= 1.0 + pct;
            self.momentum += pct * 0.25;
        } else {
            self.price *= (1.0 - pct).max(0.25);
            self.momentum -= pct * 0.25;
        }
        self.price = self.price.clamp(self.base_price * 0.2, self.base_price * 8.0);
        self.volume_24h += clamped * 15.0;
        if let Some(last) = self.candles.last_mut() {
            last.h = last.h.max(self.price);
            last.l = last.l.min(self.price);
            last.c = self.price;
            last.v += clamped * 15.0;
        }
    }

    pub fn apply_press_shock(&mut self, shock_pct: f64) {
        self.prev_price = self.price;
        self.price = (self.price * (1.0 + shock_pct)).clamp(self.base_price * 0.1, self.base_price * 12.0);
        self.momentum += shock_pct * 0.32;
        self.volume_24h += 95_000.0;
        if let Some(last) = self.candles.last_mut() {
            last.h = last.h.max(self.price);
            last.l = last.l.min(self.price);
            last.c = self.price;
            last.v += 95_000.0;
        }
    }

    pub fn to_json(&self) -> String {
        let day_pct = if self.open_price > 0.0 {
            (self.price - self.open_price) / self.open_price * 100.0
        } else {
            0.0
        };
        let c_items: Vec<String> = self
            .candles
            .iter()
            .map(|c| {
                format!(
                    "{{\"t\":{},\"o\":{:.2},\"h\":{:.2},\"l\":{:.2},\"c\":{:.2},\"v\":{:.0}}}",
                    c.t, c.o, c.h, c.l, c.c, c.v
                )
            })
            .collect();
        format!(
            "{{\"ticker\":\"{}\",\"name\":\"{}\",\"sector\":\"{}\",\"ceo\":\"{}\",\"ceoAvatar\":\"{}\",\"worldRank\":{},\"price\":{:.2},\"openPrice\":{:.2},\"basePrice\":{:.2},\"volatility\":{:.4},\"sharesBillion\":{:.2},\"halted\":{},\"changePct\":{:.2},\"marketCapB\":{:.1},\"dividendYield\":{:.4},\"volume\":{:.0},\"candles\":[{}]}}",
            json_esc(&self.ticker),
            json_esc(&self.name),
            json_esc(&self.sector),
            json_esc(&self.ceo),
            json_esc(&self.ceo_avatar),
            self.world_rank,
            self.price,
            self.open_price,
            self.base_price,
            self.volatility,
            self.shares_billion,
            self.halted,
            day_pct,
            self.market_cap_b(),
            self.dividend_yield,
            self.volume_24h,
            c_items.join(",")
        )
    }
}

#[derive(Clone, Debug)]
pub struct PressScript {
    pub ticker: &'static str,
    pub company: &'static str,
    pub ceo: &'static str,
    pub ceo_avatar: &'static str,
    pub teaser: &'static str,
    pub headline: &'static str,
    pub quote: &'static str,
    pub journalist_q: &'static str,
    pub shock_pct: f64, // positive = bullish surge, negative = bearish drop
}

#[derive(Clone, Debug)]
pub struct OwnedPressScript {
    pub ticker: String,
    pub company: String,
    pub ceo: String,
    pub ceo_avatar: String,
    pub teaser: String,
    pub headline: String,
    pub quote: String,
    pub journalist_q: String,
    pub shock_pct: f64,
}

impl From<&PressScript> for OwnedPressScript {
    fn from(s: &PressScript) -> Self {
        Self {
            ticker: s.ticker.to_string(),
            company: s.company.to_string(),
            ceo: s.ceo.to_string(),
            ceo_avatar: s.ceo_avatar.to_string(),
            teaser: s.teaser.to_string(),
            headline: s.headline.to_string(),
            quote: s.quote.to_string(),
            journalist_q: s.journalist_q.to_string(),
            shock_pct: s.shock_pct,
        }
    }
}

pub const PRESS_SCRIPTS: &[PressScript] = &[
    PressScript {
        ticker: "DLAI",
        company: "Dilly AI Corp",
        ceo: "Dill Gates",
        ceo_avatar: "🤖",
        teaser: "Dilly AI calls an unscheduled Silicon Brine keynote — analysts whisper about AGI-5!",
        headline: "DILLY AI UNVEILS 'BRINE-GPT 9' — 10× FASTER THAN EVERY RIVAL!",
        quote: "Our new Pickle-Core neural cluster solved quantum finance during lunch. We're printing trillions.",
        journalist_q: "WSJ: 'Is it true Brine-GPT 9 already runs 40% of Wall Street?'",
        shock_pct: 0.16,
    },
    PressScript {
        ticker: "DLAI",
        company: "Dilly AI Corp",
        ceo: "Dill Gates",
        ceo_avatar: "🤖",
        teaser: "Emergency Dilly AI press briefing after datacenter steam alarms trigger on live radar!",
        headline: "DILLY AI ROGUE MODEL ACCIDENTALLY ORDERED 4 MILLION PICKLE JARS",
        quote: "Look, the alignment bug is patched—and frankly we're reselling the jars to Dilly Deli at cost.",
        journalist_q: "Bloomberg: 'How much compute did the pickle procurement consume?'",
        shock_pct: -0.11,
    },
    PressScript {
        ticker: "DLYG",
        company: "Dilly Gaming Global",
        ceo: "Commander Dilly",
        ceo_avatar: "🎮",
        teaser: "Dilly Gaming CEO steps onto the neon stage holding a mystery golden cartridge!",
        headline: "DILLY GAMING CROSSES 1.2 BILLION ACTIVE PLAYERS — RECORD REVENUE!",
        quote: "Zero downloads, instant WebGL 2, and Imperium Royale just smashed every esports viewership chart!",
        journalist_q: "IGN: 'Are you acquiring two rival console makers next quarter?'",
        shock_pct: 0.15,
    },
    PressScript {
        ticker: "DLYG",
        company: "Dilly Gaming Global",
        ceo: "Commander Dilly",
        ceo_avatar: "🎮",
        teaser: "Dilly Gaming holds an abrupt investor call regarding server load spikes across Europe.",
        headline: "DILLY GAMING DELAYS SPACE VR HEADSET BY ONE QUARTER FOR POLISH",
        quote: "We refuse to ship anything less than perfection. Short-sellers will regret betting against gamers.",
        journalist_q: "CNBC: 'Will Q3 margins dip during the hardware re-tooling?'",
        shock_pct: -0.09,
    },
    PressScript {
        ticker: "DELI",
        company: "Dilly Deli Worldwide",
        ceo: "Chef Brine",
        ceo_avatar: "🥪",
        teaser: "Chef Brine wheels a velvet-draped silver platter onto the Dilly Deli global press stage!",
        headline: "DILLY DELI LAUNCHES 24/7 DRONE-DELIVERED 'SOVEREIGN REUBEN' — 50,000 STORES!",
        quote: "Our secret Kosher Dill Aioli just achieved 94% global customer retention. Every continent eats Dilly.",
        journalist_q: "FT: 'Has Dilly Deli officially overtaken Big Oil in daily cash flow?'",
        shock_pct: 0.14,
    },
    PressScript {
        ticker: "DELI",
        company: "Dilly Deli Worldwide",
        ceo: "Chef Brine",
        ceo_avatar: "🥪",
        teaser: "Dilly Deli summons reporters after rival chain claims it stole the Garlic Rye formula!",
        headline: "DILLY DELI FACES TEMPORARY MUSTARD SUPPLY BOTTLENECK IN EUROPE",
        quote: "Our Dijon reserves are completely fine—it's just a 48-hour freight delay at Rotterdam!",
        journalist_q: "Reuters: 'Will sandwich prices climb $0.50 during the squeeze?'",
        shock_pct: -0.10,
    },
    PressScript {
        ticker: "DLAI",
        company: "Dilly AI Corp",
        ceo: "Dill Gates",
        ceo_avatar: "🤖",
        teaser: "Joint press podium set up with Dilly AI & Orbital Transit banners side-by-side!",
        headline: "DILLY AI BREAKS GROUND ON ZERO-GRAVITY LUNAR AI SUPERCLUSTER!",
        quote: "Space is cold, solar is free, and Dilly AI now owns the first off-world inference citadel.",
        journalist_q: "TechCrunch: 'Does this cement Dilly AI as the first $10 Trillion company?'",
        shock_pct: 0.19,
    },
    PressScript {
        ticker: "QNTX",
        company: "Quantex Silicon Foundry",
        ceo: "Dr. Elena Vance",
        ceo_avatar: "🔬",
        teaser: "Quantex Foundry unveils a sealed cleanroom wafer live on DX-TV!",
        headline: "QUANTEX SHIPS 0.4nm PHOTONIC CHIPS EXCLUSIVELY FOR DILLY AI!",
        quote: "Zero thermal throttling. Our entire 2027 fabrication output is already prepaid in cash.",
        journalist_q: "Barron's: 'What does this contract add to quarterly EPS?'",
        shock_pct: 0.14,
    },
    PressScript {
        ticker: "ORBT",
        company: "Orbital Transit Corp",
        ceo: "Capt. Vance Sterling",
        ceo_avatar: "🚀",
        teaser: "Orbital Transit cuts to live telemetry from Launchpad 7 in the Mojave Desert!",
        headline: "ORBITAL TRANSIT REUSABLE HEAVY BOOSTER NAILS 100TH LANDING!",
        quote: "Payload cost to lunar orbit just dropped 60%. Commercial bookings tripled overnight.",
        journalist_q: "Aviation Week: 'Is a Mars freight corridor opening this year?'",
        shock_pct: 0.13,
    },
    PressScript {
        ticker: "BRNE",
        company: "BrineBank Financial",
        ceo: "Victoria Sterling",
        ceo_avatar: "🏦",
        teaser: "BrineBank Chairwoman steps up to the Federal Reserve press microphone...",
        headline: "BRINEBANK ANNOUNCES SURPRISE INTEREST RATE CUT — WALL ST. EXPLODES!",
        quote: "Liquidity is flowing, corporate credit is booming, and growth equities are wide open.",
        journalist_q: "WSJ: 'Are we entering a generational bull super-cycle?'",
        shock_pct: 0.11,
    },
];

#[derive(Clone, Debug)]
pub struct ActivePressConf {
    pub id: u32,
    pub phase: &'static str, // "rumor" | "verdict"
    pub remaining_sec: u32,
    pub script: OwnedPressScript,
}

impl ActivePressConf {
    pub fn to_json(&self) -> String {
        format!(
            "{{\"id\":{},\"phase\":\"{}\",\"remainingSec\":{},\"ticker\":\"{}\",\"company\":\"{}\",\"ceo\":\"{}\",\"ceoAvatar\":\"{}\",\"teaser\":\"{}\",\"headline\":\"{}\",\"quote\":\"{}\",\"journalistQ\":\"{}\",\"bullish\":{},\"shockPct\":{:.1}}}",
            self.id,
            self.phase,
            self.remaining_sec,
            json_esc(&self.script.ticker),
            json_esc(&self.script.company),
            json_esc(&self.script.ceo),
            json_esc(&self.script.ceo_avatar),
            json_esc(&self.script.teaser),
            if self.phase == "verdict" { json_esc(&self.script.headline) } else { String::new() },
            if self.phase == "verdict" { json_esc(&self.script.quote) } else { String::new() },
            json_esc(&self.script.journalist_q),
            self.script.shock_pct >= 0.0,
            if self.phase == "verdict" { self.script.shock_pct * 100.0 } else { 0.0 }
        )
    }
}

/// Live Empire Tycoon Player (or AI Tycoon) listed on Dilly Exchange so traders can BUY EQUITY into them!
#[derive(Clone, Debug)]
pub struct PlayerVenture {
    pub id: String,
    pub ticker: String,
    pub player_name: String,
    pub company_name: String,
    pub suit: String,
    pub is_live_player: bool,
    pub valuation_log: f64,
    pub valuation_display: String,
    pub rps_display: String,
    pub prestige_count: u32,
    pub share_price: f64,
    pub open_price: f64,
    pub history: Vec<f64>,
    pub last_seen_tick: u64,
}

impl PlayerVenture {
    pub fn to_json(&self) -> String {
        let chg = if self.open_price > 0.0 {
            (self.share_price - self.open_price) / self.open_price * 100.0
        } else {
            0.0
        };
        let hist: Vec<String> = self.history.iter().map(|v| format!("{:.2}", v)).collect();
        format!(
            "{{\"id\":\"{}\",\"ticker\":\"{}\",\"playerName\":\"{}\",\"companyName\":\"{}\",\"suit\":\"{}\",\"isLivePlayer\":{},\"valuationLog\":{:.3},\"valuationDisplay\":\"{}\",\"rpsDisplay\":\"{}\",\"prestigeCount\":{},\"sharePrice\":{:.2},\"changePct\":{:.2},\"history\":[{}]}}",
            json_esc(&self.id),
            json_esc(&self.ticker),
            json_esc(&self.player_name),
            json_esc(&self.company_name),
            json_esc(&self.suit),
            self.is_live_player,
            self.valuation_log,
            json_esc(&self.valuation_display),
            json_esc(&self.rps_display),
            self.prestige_count,
            self.share_price,
            chg,
            hist.join(",")
        )
    }
}

#[derive(Clone, Debug)]
pub enum PredictionRule {
    PriceAbove { ticker: String, target: f64 },
    NextPressBullish,
    TitanOutperform { a: String, b: String, start_a: f64, start_b: f64 },
    TycoonVentureSurge { venture_id: String, start_price: f64, target_pct: f64 },
    BigThreeGreen { start_sum: f64 },
    ManualEvent,
}

#[derive(Clone, Debug)]
pub struct PredictionMarket {
    pub id: u32,
    pub category: String,
    pub title: String,
    pub subtitle: String,
    pub yes_price: f64, // 0.05..0.95 ($1.00 payout if YES)
    pub volume_usd: f64,
    pub remaining_sec: u32,
    pub rule: PredictionRule,
}

impl PredictionMarket {
    pub fn apply_bet(&mut self, is_yes: bool, contracts: f64) {
        let imp = (0.015 + contracts.clamp(1.0, 2000.0).ln_1p() * 0.012).min(0.14);
        if is_yes {
            self.yes_price = (self.yes_price + imp).clamp(0.05, 0.95);
        } else {
            self.yes_price = (self.yes_price - imp).clamp(0.05, 0.95);
        }
        let price = if is_yes { self.yes_price } else { 1.0 - self.yes_price };
        self.volume_usd += contracts * price;
    }

    pub fn to_json(&self) -> String {
        format!(
            "{{\"id\":{},\"category\":\"{}\",\"title\":\"{}\",\"subtitle\":\"{}\",\"yesPrice\":{:.2},\"noPrice\":{:.2},\"volumeUsd\":{:.0},\"remainingSec\":{}}}",
            self.id,
            json_esc(&self.category),
            json_esc(&self.title),
            json_esc(&self.subtitle),
            self.yes_price,
            1.0 - self.yes_price,
            self.volume_usd,
            self.remaining_sec
        )
    }
}

#[derive(Clone, Debug)]
pub struct TapePrint {
    pub ticker: String,
    pub side: String, // "BUY" | "SELL" | "SHORT"
    pub shares: f64,
    pub price: f64,
    pub trader: String,
}

impl TapePrint {
    pub fn to_json(&self) -> String {
        format!(
            "{{\"ticker\":\"{}\",\"side\":\"{}\",\"shares\":{:.0},\"price\":{:.2},\"trader\":\"{}\"}}",
            json_esc(&self.ticker),
            json_esc(&self.side),
            self.shares,
            self.price,
            json_esc(&self.trader)
        )
    }
}

pub fn next_rand_signed(rng: &mut u64) -> f64 {
    *rng = rng
        .wrapping_mul(6364136223846793005)
        .wrapping_add(1442695040888963407);
    ((*rng >> 33) as f64) / ((1u64 << 31) as f64) * 2.0 - 1.0
}

pub fn build_initial_stocks(rng: &mut u64) -> Vec<Stock> {
    // Top 3 Companies in the ENTIRE WORLD: #1 Dilly AI, #2 Dilly Gaming, #3 Dilly Deli!
    vec![
        Stock::new("DLAI", "Dilly AI Corp", "Frontier AI", "Dill Gates", "🤖", 1, 5.0, 970.0, 0.017, 0.004, rng),
        Stock::new("DLYG", "Dilly Gaming Global", "Gaming & Esports", "Commander Dilly", "🎮", 2, 5.0, 720.0, 0.015, 0.005, rng),
        Stock::new("DELI", "Dilly Deli Worldwide", "Food & Retail", "Chef Brine", "🥪", 3, 5.0, 590.0, 0.012, 0.007, rng),
        Stock::new("QNTX", "Quantex Silicon Foundry", "Semiconductors", "Dr. Elena Vance", "🔬", 4, 4.0, 412.0, 0.018, 0.004, rng),
        Stock::new("ORBT", "Orbital Transit Corp", "Aerospace", "Capt. Sterling", "🚀", 5, 3.0, 260.0, 0.020, 0.003, rng),
        Stock::new("AERO", "Helium-3 Galactic Mining", "Space Energy", "Nova Vance", "☄️", 6, 3.0, 204.0, 0.022, 0.004, rng),
        Stock::new("BRNE", "BrineBank Financial", "Banking", "Victoria Sterling", "🏦", 7, 3.0, 180.0, 0.011, 0.009, rng),
        Stock::new("LMON", "Lemonade Global Holdings", "Consumer", "Maya Chen", "🍋", 8, 4.0, 105.0, 0.014, 0.008, rng),
        Stock::new("NOVA", "NovaMed BioLabs", "Biotech", "Dr. Julian K.", "🧬", 9, 2.5, 136.0, 0.021, 0.003, rng),
        Stock::new("PIZA", "BrickOven Express Intl.", "Dining", "Sofia Conti", "🍕", 10, 2.5, 76.0, 0.013, 0.006, rng),
    ]
}

pub fn build_default_ventures() -> Vec<PlayerVenture> {
    vec![
        PlayerVenture {
            id: "ai_ty_apex".to_string(),
            ticker: "TY-APEX".to_string(),
            player_name: "Apex Sovereign (Tycoon)".to_string(),
            company_name: "Apex Venture Holdings".to_string(),
            suit: "suit_quantum_crown".to_string(),
            is_live_player: false,
            valuation_log: 11.4,
            valuation_display: "$251B".to_string(),
            rps_display: "$1.4B/s".to_string(),
            prestige_count: 5,
            share_price: 248.0,
            open_price: 242.0,
            history: vec![240.0, 242.0, 244.5, 246.0, 248.0],
            last_seen_tick: 0,
        },
        PlayerVenture {
            id: "ai_ty_lemon".to_string(),
            ticker: "TY-LEMN".to_string(),
            player_name: "MainSt Mogul (Tycoon)".to_string(),
            company_name: "Golden Citrus Syndicate".to_string(),
            suit: "suit_gold_tux".to_string(),
            is_live_player: false,
            valuation_log: 8.6,
            valuation_display: "$398M".to_string(),
            rps_display: "$2.2M/s".to_string(),
            prestige_count: 2,
            share_price: 64.5,
            open_price: 62.0,
            history: vec![61.0, 62.0, 63.2, 63.8, 64.5],
            last_seen_tick: 0,
        },
        PlayerVenture {
            id: "ai_ty_mars".to_string(),
            ticker: "TY-MARS".to_string(),
            player_name: "Helios Orbital (Tycoon)".to_string(),
            company_name: "Red Planet Logistics".to_string(),
            suit: "suit_space_admiral".to_string(),
            is_live_player: false,
            valuation_log: 13.1,
            valuation_display: "$12.6T".to_string(),
            rps_display: "$70B/s".to_string(),
            prestige_count: 7,
            share_price: 415.0,
            open_price: 405.0,
            history: vec![402.0, 406.0, 410.0, 412.5, 415.0],
            last_seen_tick: 0,
        },
    ]
}
