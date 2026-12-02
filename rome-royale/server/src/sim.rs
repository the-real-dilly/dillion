//! Authoritative 20Hz Roman arena card-battle simulation engine in pure Rust.
//! Mirrors the client's single-player engine in `app/src/engine/sim.ts`.

use crate::cards::{card_by_id, evo_mods, CardKind, TargetMask, DEFAULT_DECK, EVO_SLOTS};
use crate::ws::json_esc;

pub const ARENA_W: f64 = 18.0;
pub const ARENA_H: f64 = 32.0;
pub const RIVER_Y: f64 = 16.0;
pub const LEFT_BRIDGE_X: f64 = 3.5;
pub const RIGHT_BRIDGE_X: f64 = 14.5;
pub const REGULATION_SEC: f64 = 180.0;
pub const OVERTIME_SEC: f64 = 60.0;
pub const MAX_ELIXIR: f64 = 10.0;
pub const JUMP_DURATION: f64 = 0.8;
pub const JUMP_COOLDOWN: f64 = 4.0;
pub const JUMP_MIN: f64 = 3.0;
pub const JUMP_MAX: f64 = 5.5;
pub const SHIELD_ALLY_RADIUS: f64 = 3.5;

#[derive(Clone, Debug)]
pub struct Tower {
    pub id: u32,
    pub side: u8, // 0 = Blue (bottom), 1 = Red (top)
    pub is_king: bool,
    #[allow(dead_code)]
    pub lane: u8, // 0 = left, 1 = right, 2 = center
    pub x: f64,
    pub y: f64,
    pub hp: f64,
    pub max_hp: f64,
    pub range: f64,
    pub dmg: f64,
    pub hit_speed: f64,
    pub cooldown: f64,
    pub active: bool,
    pub stun: f64,
}

#[derive(Clone, Debug)]
pub struct Unit {
    pub id: u32,
    pub card_id: &'static str,
    pub side: u8,
    pub x: f64,
    pub y: f64,
    pub hp: f64,
    pub max_hp: f64,
    pub is_building: bool,
    pub flying: bool,
    pub deploy_timer: f64,
    pub cooldown: f64,
    pub stun: f64,
    pub charge_dist: f64,
    pub charging: bool,
    pub attack_anim: f64,
    pub dir_x: f64,
    pub dir_y: f64,
    pub evolved: bool,
    pub dmg_mult: f64,
    pub hs_mult: f64,
    pub evo_splash: f64,
    pub heal_per_hit: f64,
    /// Remaining leap time (Bronze Colossus) and leap start/end points.
    pub jump_t: f64,
    pub jump_cd: f64,
    pub jump_from: (f64, f64),
    pub jump_to: (f64, f64),
    /// Remaining Testudo shield time and champion ability cooldown.
    pub shield: f64,
    pub ability_cd: f64,
}

#[derive(Clone, Debug)]
pub struct Projectile {
    pub id: u32,
    pub side: u8,
    pub kind: &'static str, // "arrow" | "boulder" | "fire" | "bolt" | "tower" | "pilum" | "greek_fire" | "lightning"
    pub x: f64,
    pub y: f64,
    pub start_x: f64,
    pub start_y: f64,
    pub target_x: f64,
    pub target_y: f64,
    pub progress: f64,
    pub duration: f64,
    pub dmg: f64,
    pub tower_dmg_mult: f64,
    pub splash_radius: f64,
    pub stun_sec: f64,
    pub knockback: f64,
    pub target_unit_id: Option<u32>,
    pub target_tower_id: Option<u32>,
}

#[derive(Clone, Debug)]
pub struct EffectEvent {
    pub id: u32,
    pub kind: &'static str,
    pub x: f64,
    pub y: f64,
    pub radius: f64,
    pub side: u8,
    pub ttl: f64,
}

#[derive(Clone, Debug)]
pub struct PlayerHand {
    pub name: String,
    pub elixir: f64,
    pub deck: Vec<&'static str>,
    pub hand: [usize; 4], // indices into deck
    pub queue: Vec<usize>,
    pub crowns: u8,
    /// Evolution charge per deck index.
    pub evo_charge: [u32; 8],
}

impl PlayerHand {
    pub fn new(name: String, custom_deck: &[String], seed: u64) -> Self {
        let mut deck: Vec<&'static str> = Vec::with_capacity(8);
        for cid in custom_deck {
            if let Some(def) = card_by_id(cid) {
                if !deck.contains(&def.id) && deck.len() < 8 {
                    deck.push(def.id);
                }
            }
        }
        for &fallback in &DEFAULT_DECK {
            if deck.len() >= 8 {
                break;
            }
            if !deck.contains(&fallback) {
                deck.push(fallback);
            }
        }

        // Deterministic Fisher-Yates shuffle
        let mut order: Vec<usize> = (0..8).collect();
        let mut s = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        for i in (1..8).rev() {
            s = s.wrapping_mul(6364136223846793005).wrapping_add(1);
            let j = ((s >> 33) as usize) % (i + 1);
            order.swap(i, j);
        }

        Self {
            name,
            elixir: 5.0,
            deck,
            hand: [order[0], order[1], order[2], order[3]],
            queue: vec![order[4], order[5], order[6], order[7]],
            crowns: 0,
            evo_charge: [0; 8],
        }
    }

    /// Plays needed before the evolved form of the card at `deck_idx` (0 = cannot evolve).
    pub fn evo_need(&self, deck_idx: usize) -> u32 {
        if deck_idx >= EVO_SLOTS {
            return 0;
        }
        card_by_id(self.deck[deck_idx]).map_or(0, |d| d.evo_cycles)
    }

    pub fn next_card_id(&self) -> &'static str {
        self.deck[self.queue[0]]
    }
}

pub struct BattleSim {
    pub match_time: f64,
    pub overtime: bool,
    pub finished: bool,
    pub winner: Option<u8>, // Some(0), Some(1), or None for draw
    pub elixir_mult: f64,
    pub players: [PlayerHand; 2],
    pub towers: Vec<Tower>,
    pub units: Vec<Unit>,
    pub projectiles: Vec<Projectile>,
    pub effects: Vec<EffectEvent>,
    next_entity_id: u32,
}

impl BattleSim {
    pub fn new(
        blue_name: String,
        blue_deck: &[String],
        red_name: String,
        red_deck: &[String],
        seed: u64,
    ) -> Self {
        let towers = vec![
            Tower {
                id: 0,
                side: 0,
                is_king: false,
                lane: 0,
                x: LEFT_BRIDGE_X,
                y: 25.0,
                hp: 1600.0,
                max_hp: 1600.0,
                range: 7.2,
                dmg: 78.0,
                hit_speed: 0.85,
                cooldown: 0.0,
                active: true,
                stun: 0.0,
            },
            Tower {
                id: 1,
                side: 0,
                is_king: false,
                lane: 1,
                x: RIGHT_BRIDGE_X,
                y: 25.0,
                hp: 1600.0,
                max_hp: 1600.0,
                range: 7.2,
                dmg: 78.0,
                hit_speed: 0.85,
                cooldown: 0.0,
                active: true,
                stun: 0.0,
            },
            Tower {
                id: 2,
                side: 0,
                is_king: true,
                lane: 2,
                x: 9.0,
                y: 28.8,
                hp: 2800.0,
                max_hp: 2800.0,
                range: 7.5,
                dmg: 95.0,
                hit_speed: 1.0,
                cooldown: 0.0,
                active: false,
                stun: 0.0,
            },
            Tower {
                id: 3,
                side: 1,
                is_king: false,
                lane: 0,
                x: LEFT_BRIDGE_X,
                y: 7.0,
                hp: 1600.0,
                max_hp: 1600.0,
                range: 7.2,
                dmg: 78.0,
                hit_speed: 0.85,
                cooldown: 0.0,
                active: true,
                stun: 0.0,
            },
            Tower {
                id: 4,
                side: 1,
                is_king: false,
                lane: 1,
                x: RIGHT_BRIDGE_X,
                y: 7.0,
                hp: 1600.0,
                max_hp: 1600.0,
                range: 7.2,
                dmg: 78.0,
                hit_speed: 0.85,
                cooldown: 0.0,
                active: true,
                stun: 0.0,
            },
            Tower {
                id: 5,
                side: 1,
                is_king: true,
                lane: 2,
                x: 9.0,
                y: 3.2,
                hp: 2800.0,
                max_hp: 2800.0,
                range: 7.5,
                dmg: 95.0,
                hit_speed: 1.0,
                cooldown: 0.0,
                active: false,
                stun: 0.0,
            },
        ];

        Self {
            match_time: 0.0,
            overtime: false,
            finished: false,
            winner: None,
            elixir_mult: 1.0,
            players: [
                PlayerHand::new(blue_name, blue_deck, seed),
                PlayerHand::new(red_name, red_deck, seed.wrapping_add(9973)),
            ],
            towers,
            units: Vec::new(),
            projectiles: Vec::new(),
            effects: Vec::new(),
            next_entity_id: 100,
        }
    }

    fn alloc_id(&mut self) -> u32 {
        let id = self.next_entity_id;
        self.next_entity_id += 1;
        id
    }

    pub fn can_deploy(&self, side: u8, kind: CardKind, x: f64, y: f64) -> bool {
        if x < 0.5 || x > ARENA_W - 0.5 || y < 0.5 || y > ARENA_H - 0.5 {
            return false;
        }
        if kind == CardKind::Spell {
            return true;
        }
        let enemy_left_dead = self.towers[if side == 0 { 3 } else { 0 }].hp <= 0.0;
        let enemy_right_dead = self.towers[if side == 0 { 4 } else { 1 }].hp <= 0.0;
        if side == 0 {
            if y >= 17.2 && y <= 30.8 {
                return true;
            }
            if enemy_left_dead && x <= 9.0 && y >= 10.8 && y <= 15.0 {
                return true;
            }
            if enemy_right_dead && x >= 9.0 && y >= 10.8 && y <= 15.0 {
                return true;
            }
            false
        } else {
            if y >= 1.2 && y <= 14.8 {
                return true;
            }
            if enemy_left_dead && x <= 9.0 && y >= 17.0 && y <= 21.2 {
                return true;
            }
            if enemy_right_dead && x >= 9.0 && y >= 17.0 && y <= 21.2 {
                return true;
            }
            false
        }
    }

    /// Authoritatively validate & deploy a card from a player's 4-card hand slot (0..4).
    pub fn play_card(&mut self, side: u8, slot: usize, x: f64, y: f64) -> Result<&'static str, &'static str> {
        if self.finished {
            return Err("match_finished");
        }
        if side > 1 || slot >= 4 {
            return Err("invalid_slot");
        }
        let deck_idx = self.players[side as usize].hand[slot];
        let card_id = self.players[side as usize].deck[deck_idx];
        let def = card_by_id(card_id).ok_or("unknown_card")?;

        if self.players[side as usize].elixir + 0.001 < def.cost {
            return Err("insufficient_elixir");
        }
        if !self.can_deploy(side, def.kind, x, y) {
            return Err("invalid_position");
        }
        if def.ability_cost > 0.0
            && self.units.iter().any(|u| u.side == side && u.card_id == def.id && u.hp > 0.0)
        {
            return Err("champion_active");
        }

        // Evolution cycle: bank normal plays from an Evolution slot until the evolved form is ready.
        let need = self.players[side as usize].evo_need(deck_idx);
        let mut evolved = false;
        if need > 0 {
            if self.players[side as usize].evo_charge[deck_idx] >= need {
                evolved = true;
                self.players[side as usize].evo_charge[deck_idx] = 0;
            } else {
                self.players[side as usize].evo_charge[deck_idx] += 1;
            }
        }
        let (hp_mult, dmg_mult, hs_mult, evo_splash, heal_per_hit) =
            if evolved { evo_mods(def.id) } else { (1.0, 1.0, 1.0, 0.0, 0.0) };

        // Spend elixir & cycle hand cleanly
        self.players[side as usize].elixir = (self.players[side as usize].elixir - def.cost).max(0.0);
        let next_idx = self.players[side as usize].queue.remove(0);
        self.players[side as usize].hand[slot] = next_idx;
        self.players[side as usize].queue.push(deck_idx);

        if def.kind == CardKind::Spell {
            let king = &self.towers[if side == 0 { 2 } else { 5 }];
            let sx = king.x;
            let sy = king.y;
            let proj_kind = match def.id {
                "pilum_barrage" => "pilum",
                "greek_fire" => "greek_fire",
                _ => "lightning",
            };
            let pid = self.alloc_id();
            self.projectiles.push(Projectile {
                id: pid,
                side,
                kind: proj_kind,
                x: sx,
                y: sy,
                start_x: sx,
                start_y: sy,
                target_x: x,
                target_y: y,
                progress: 0.0,
                duration: def.spell_delay.max(0.1),
                dmg: def.dmg,
                tower_dmg_mult: 0.35,
                splash_radius: def.splash_radius,
                stun_sec: def.stun_sec,
                knockback: def.knockback,
                target_unit_id: None,
                target_tower_id: None,
            });
            return Ok(card_id);
        }

        // Spawn Troops or Building with clean geometric formation offsets
        let offsets: &[(f64, f64)] = match def.count {
            1 => &[(0.0, 0.0)],
            2 => &[(-0.7, 0.0), (0.7, 0.0)],
            3 => &[(0.0, -0.55), (-0.7, 0.45), (0.7, 0.45)],
            _ => &[
                (-0.9, -0.5),
                (0.0, -0.65),
                (0.9, -0.5),
                (-0.85, 0.5),
                (0.0, 0.65),
                (0.85, 0.5),
            ],
        };

        let fwd_y = if side == 0 { -1.0 } else { 1.0 };
        for i in 0..def.count {
            let (ox, oy) = offsets[i % offsets.len()];
            let ux = (x + ox).clamp(0.8, ARENA_W - 0.8);
            let uy = (y + oy).clamp(0.8, ARENA_H - 0.8);
            let uid = self.alloc_id();
            self.units.push(Unit {
                id: uid,
                card_id: def.id,
                side,
                x: ux,
                y: uy,
                hp: (def.hp * hp_mult).round(),
                max_hp: (def.hp * hp_mult).round(),
                is_building: def.kind == CardKind::Building,
                flying: def.flying,
                deploy_timer: 0.85,
                cooldown: 0.25,
                stun: 0.0,
                charge_dist: 0.0,
                charging: false,
                attack_anim: 0.0,
                dir_x: 0.0,
                dir_y: fwd_y,
                evolved,
                dmg_mult,
                hs_mult,
                evo_splash,
                heal_per_hit,
                jump_t: 0.0,
                jump_cd: 0.0,
                jump_from: (0.0, 0.0),
                jump_to: (0.0, 0.0),
                shield: 0.0,
                ability_cd: if def.ability_cooldown > 0.0 { 3.0 } else { 0.0 },
            });
        }

        if evolved {
            let eid = self.alloc_id();
            self.effects.push(EffectEvent { id: eid, kind: "evolve", x, y, radius: 1.8, side, ttl: 0.9 });
        }
        // Julius Caesar / Bronze Colossus spawn shockwave!
        if def.deploy_aoe_dmg > 0.0 {
            self.apply_aoe(side, x, y, def.deploy_aoe_radius, def.deploy_aoe_dmg, 0.4, 0.0, 1.0);
            let eid = self.alloc_id();
            self.effects.push(EffectEvent {
                id: eid,
                kind: if def.jump_dmg > 0.0 { "colossus_quake" } else { "caesar_slam" },
                x,
                y,
                radius: def.deploy_aoe_radius,
                side,
                ttl: 0.65,
            });
        } else {
            let eid = self.alloc_id();
            self.effects.push(EffectEvent {
                id: eid,
                kind: "spawn",
                x,
                y,
                radius: 1.4,
                side,
                ttl: 0.45,
            });
        }

        Ok(card_id)
    }

    /// Activate the side's champion ability (Testudo Wall).
    pub fn activate_ability(&mut self, side: u8) -> Result<&'static str, &'static str> {
        if self.finished {
            return Err("match_finished");
        }
        if side > 1 {
            return Err("invalid_side");
        }
        let idx = self
            .units
            .iter()
            .position(|u| {
                u.side == side
                    && u.hp > 0.0
                    && u.deploy_timer <= 0.0
                    && card_by_id(u.card_id).map_or(false, |d| d.ability_cost > 0.0)
            })
            .ok_or("no_champion")?;
        let def = card_by_id(self.units[idx].card_id).ok_or("unknown_card")?;
        if self.units[idx].ability_cd > 0.0 {
            return Err("ability_cooldown");
        }
        if self.players[side as usize].elixir + 0.001 < def.ability_cost {
            return Err("insufficient_elixir");
        }
        self.players[side as usize].elixir = (self.players[side as usize].elixir - def.ability_cost).max(0.0);
        self.units[idx].shield = def.ability_duration;
        self.units[idx].ability_cd = def.ability_cooldown;
        let (x, y) = (self.units[idx].x, self.units[idx].y);
        let eid = self.alloc_id();
        self.effects.push(EffectEvent { id: eid, kind: "testudo", x, y, radius: SHIELD_ALLY_RADIUS, side, ttl: 0.8 });
        Ok(def.id)
    }

    /// Damage multiplier for a unit at (x, y) given active Testudo shields.
    fn shield_mult(shields: &[(u32, u8, f64, f64)], uid: u32, side: u8, x: f64, y: f64) -> f64 {
        let mut m = 1.0_f64;
        for &(sid, sside, sx, sy) in shields {
            if sid == uid {
                return 0.25;
            }
            if sside == side && hypot2(sx - x, sy - y) <= SHIELD_ALLY_RADIUS {
                m = 0.5;
            }
        }
        m
    }

    fn active_shields(&self) -> Vec<(u32, u8, f64, f64)> {
        self.units
            .iter()
            .filter(|u| u.shield > 0.0 && u.hp > 0.0)
            .map(|u| (u.id, u.side, u.x, u.y))
            .collect()
    }

    fn hit_unit(&mut self, uid: u32, dmg: f64) {
        let shields = self.active_shields();
        if let Some(u) = self.units.iter_mut().find(|x| x.id == uid) {
            u.hp -= dmg * Self::shield_mult(&shields, u.id, u.side, u.x, u.y);
        }
    }

    pub fn step(&mut self, dt: f64) {
        if self.finished {
            return;
        }
        let dt = dt.clamp(0.0, 0.1);
        self.match_time += dt;

        // Elixir multiplier: 1x normal, 2x final minute, 3x Sudden Death Overtime
        self.elixir_mult = if self.overtime {
            3.0
        } else if self.match_time >= REGULATION_SEC - 60.0 {
            2.0
        } else {
            1.0
        };
        let elixir_gain = (dt / 2.8) * self.elixir_mult;
        for p in &mut self.players {
            p.elixir = (p.elixir + elixir_gain).min(MAX_ELIXIR);
        }

        // Decay visual effect events
        for e in &mut self.effects {
            e.ttl -= dt;
        }
        self.effects.retain(|e| e.ttl > 0.0);

        // 1. Update Units (deploy, stun, Caesar aura, target acquisition, movement, combat)
        self.step_units(dt);

        // 2. Update Towers (watchtowers + awakened Emperor Citadels)
        self.step_towers(dt);

        // 3. Advance Projectiles & Spells
        self.step_projectiles(dt);

        // 4. Prune dead units & evaluate crowns / win conditions
        self.units.retain(|u| u.hp > 0.0);
        self.update_crowns_and_victory();
    }

    fn step_units(&mut self, dt: f64) {
        let len = self.units.len();
        // Precompute rally aura positions (e.g. Julius Caesar) for O(n) buff check
        let mut auras: Vec<(u8, f64, f64, f64)> = Vec::new();
        for u in &self.units {
            if u.hp > 0.0 && u.deploy_timer <= 0.0 {
                if let Some(d) = card_by_id(u.card_id) {
                    if d.aura_haste > 0.0 {
                        auras.push((u.side, u.x, u.y, d.aura_haste));
                    }
                }
            }
        }

        // Snapshot positions/HP for targeting
        let snap_units: Vec<(u32, u8, f64, f64, f64, bool, bool)> = self
            .units
            .iter()
            .map(|u| (u.id, u.side, u.x, u.y, u.hp, u.flying, u.is_building))
            .collect();

        let mut pending_melee: Vec<(u8, Option<u32>, Option<u32>, f64, f64, f64, f64)> = Vec::new();
        let mut pending_proj: Vec<Projectile> = Vec::new();
        let mut pending_fx: Vec<(&'static str, f64, f64, f64, u8)> = Vec::new();
        // Leap landings: (side, x, y, radius, dmg)
        let mut pending_quakes: Vec<(u8, f64, f64, f64, f64)> = Vec::new();

        for idx in 0..len {
            let def = match card_by_id(self.units[idx].card_id) {
                Some(d) => d,
                None => continue,
            };
            if self.units[idx].hp <= 0.0 {
                continue;
            }
            if self.units[idx].attack_anim > 0.0 {
                self.units[idx].attack_anim = (self.units[idx].attack_anim - dt).max(0.0);
            }
            if self.units[idx].deploy_timer > 0.0 {
                self.units[idx].deploy_timer = (self.units[idx].deploy_timer - dt).max(0.0);
                continue;
            }
            if self.units[idx].shield > 0.0 {
                self.units[idx].shield = (self.units[idx].shield - dt).max(0.0);
            }
            if self.units[idx].ability_cd > 0.0 {
                self.units[idx].ability_cd = (self.units[idx].ability_cd - dt).max(0.0);
            }
            // Colossus leap in flight: arc toward the landing point, quake on touchdown.
            if self.units[idx].jump_t > 0.0 {
                let u = &mut self.units[idx];
                u.jump_t = (u.jump_t - dt).max(0.0);
                let jp = 1.0 - u.jump_t / JUMP_DURATION;
                u.x = u.jump_from.0 + (u.jump_to.0 - u.jump_from.0) * jp;
                u.y = u.jump_from.1 + (u.jump_to.1 - u.jump_from.1) * jp;
                if u.jump_t <= 0.0 {
                    pending_quakes.push((u.side, u.x, u.y, def.jump_radius, def.jump_dmg));
                    u.jump_cd = JUMP_COOLDOWN;
                    u.cooldown = u.cooldown.max(0.4);
                }
                continue;
            }
            if self.units[idx].jump_cd > 0.0 {
                self.units[idx].jump_cd = (self.units[idx].jump_cd - dt).max(0.0);
            }
            if self.units[idx].is_building && def.lifetime > 0.0 {
                self.units[idx].hp -= (self.units[idx].max_hp / def.lifetime) * dt;
                if self.units[idx].hp <= 0.0 {
                    continue;
                }
            }
            if self.units[idx].stun > 0.0 {
                self.units[idx].stun = (self.units[idx].stun - dt).max(0.0);
                self.units[idx].charging = false;
                self.units[idx].charge_dist = 0.0;
                continue;
            }

            let u_side = self.units[idx].side;
            let ux = self.units[idx].x;
            let uy = self.units[idx].y;

            let mut haste = 1.0_f64;
            for &(asid, ax, ay, ah) in &auras {
                if asid == u_side && hypot2(ux - ax, uy - ay) <= 4.0 {
                    haste = haste.max(1.0 + ah);
                }
            }
            self.units[idx].cooldown = (self.units[idx].cooldown - dt * haste).max(0.0);

            // Find best enemy unit within sight radius (6.5 tiles, or range if larger)
            let sight = def.range.max(6.2);
            let mut best_unit: Option<(u32, f64, f64, f64)> = None;
            for &(tid, tside, tx, ty, thp, tflying, tbuilding) in &snap_units {
                if tside == u_side || thp <= 0.0 {
                    continue;
                }
                match def.target_mask {
                    TargetMask::Ground if tflying => continue,
                    TargetMask::BuildingsOnly if !tbuilding => continue,
                    _ => {}
                }
                let d = hypot2(tx - ux, ty - uy);
                if d <= sight && best_unit.map_or(true, |b| d < b.3) {
                    best_unit = Some((tid, tx, ty, d));
                }
            }

            // Find closest living enemy tower
            let mut best_tower: Option<(u32, f64, f64, f64)> = None;
            for t in &self.towers {
                if t.side == u_side || t.hp <= 0.0 {
                    continue;
                }
                let d = hypot2(t.x - ux, t.y - uy);
                // Prefer lane tower on same side until destroyed
                let eff_d = if t.is_king { d + 1.8 } else { d };
                if best_tower.map_or(true, |b| eff_d < b.3) {
                    best_tower = Some((t.id, t.x, t.y, d));
                }
            }

            // Choose target: unit if closer or in range, otherwise enemy tower
            enum Target {
                Unit(u32, f64, f64, f64),
                Tower(u32, f64, f64, f64),
            }
            let chosen = match (best_unit, best_tower) {
                (Some(u), Some(t)) => {
                    if u.3 <= def.range + 0.5 || u.3 < t.3 {
                        Some(Target::Unit(u.0, u.1, u.2, u.3))
                    } else {
                        Some(Target::Tower(t.0, t.1, t.2, t.3))
                    }
                }
                (Some(u), None) => Some(Target::Unit(u.0, u.1, u.2, u.3)),
                (None, Some(t)) => Some(Target::Tower(t.0, t.1, t.2, t.3)),
                (None, None) => None,
            };

            let Some(target) = chosen else { continue };
            let (tx, ty, dist, target_rad, t_uid, t_tid) = match target {
                Target::Unit(id, x, y, d) => (x, y, d, 0.55, Some(id), None),
                Target::Tower(id, x, y, d) => (x, y, d, 1.35, None, Some(id)),
            };

            // Bronze Colossus: leap onto ground troops 3–5.5 tiles away.
            if def.jump_dmg > 0.0 && self.units[idx].jump_cd <= 0.0 && dist >= JUMP_MIN && dist <= JUMP_MAX {
                if let Some(tid) = t_uid {
                    let target_flying = snap_units.iter().any(|s| s.0 == tid && s.5);
                    if !target_flying {
                        let u = &mut self.units[idx];
                        u.jump_t = JUMP_DURATION;
                        u.jump_from = (ux, uy);
                        u.jump_to = (tx, ty);
                        let n = dist.max(0.001);
                        u.dir_x = (tx - ux) / n;
                        u.dir_y = (ty - uy) / n;
                        u.charging = false;
                        continue;
                    }
                }
            }

            if dist <= def.range + target_rad {
                // In Attack Range!
                let dx = tx - ux;
                let dy = ty - uy;
                let n = hypot2(dx, dy).max(0.001);
                self.units[idx].dir_x = dx / n;
                self.units[idx].dir_y = dy / n;

                if self.units[idx].cooldown <= 0.0 {
                    self.units[idx].cooldown = def.hit_speed * self.units[idx].hs_mult;
                    self.units[idx].attack_anim = 0.28;
                    let dmg_mult = if self.units[idx].charging { def.charge_mult } else { 1.0 };
                    let dmg = def.dmg * dmg_mult * self.units[idx].dmg_mult;
                    self.units[idx].charging = false;
                    self.units[idx].charge_dist = 0.0;
                    if self.units[idx].heal_per_hit > 0.0 {
                        let u = &mut self.units[idx];
                        u.hp = (u.hp + u.max_hp * u.heal_per_hit).min(u.max_hp);
                    }
                    let splash = if def.splash_radius > 0.0 { def.splash_radius } else { self.units[idx].evo_splash };
                    let evolved = self.units[idx].evolved;

                    if def.is_ranged {
                        let pkind = match def.id {
                            "velites" if evolved => "fire_arrow",
                            "onager_catapult" => "boulder",
                            "vesta_priestess" => "fire",
                            "scorpio_ballista" => "bolt",
                            _ => "arrow",
                        };
                        let dur = (dist / def.proj_speed.max(6.0)).clamp(0.12, 1.0);
                        pending_proj.push(Projectile {
                            id: 0,
                            side: u_side,
                            kind: pkind,
                            x: ux,
                            y: uy,
                            start_x: ux,
                            start_y: uy,
                            target_x: tx,
                            target_y: ty,
                            progress: 0.0,
                            duration: dur,
                            dmg,
                            tower_dmg_mult: 1.0,
                            splash_radius: splash,
                            stun_sec: 0.0,
                            knockback: 0.0,
                            target_unit_id: t_uid,
                            target_tower_id: t_tid,
                        });
                    } else {
                        pending_melee.push((u_side, t_uid, t_tid, tx, ty, dmg, splash));
                        if def.jump_dmg > 0.0 {
                            pending_fx.push(("colossus_smash", tx, ty, splash, u_side));
                        } else if splash > 0.0 {
                            pending_fx.push(("cleave", ux, uy, splash, u_side));
                        } else if dmg_mult > 1.5 {
                            pending_fx.push(("charge_hit", tx, ty, 1.5, u_side));
                        }
                    }
                }
            } else if !self.units[idx].is_building && def.speed > 0.0 {
                // Move toward target, routing ground troops smoothly over nearest Roman Bridge!
                let (goal_x, goal_y) = if !def.flying
                    && ((uy > RIVER_Y + 0.8 && ty < RIVER_Y - 0.8)
                        || (uy < RIVER_Y - 0.8 && ty > RIVER_Y + 0.8))
                {
                    let bridge_x = if (ux - LEFT_BRIDGE_X).abs() <= (ux - RIGHT_BRIDGE_X).abs() {
                        LEFT_BRIDGE_X
                    } else {
                        RIGHT_BRIDGE_X
                    };
                    if (ux - bridge_x).abs() > 0.9 {
                        (bridge_x, if uy > RIVER_Y { RIVER_Y + 1.1 } else { RIVER_Y - 1.1 })
                    } else {
                        (bridge_x, RIVER_Y)
                    }
                } else {
                    (tx, ty)
                };

                let dx = goal_x - ux;
                let dy = goal_y - uy;
                let dlen = hypot2(dx, dy).max(0.001);
                let spd = if self.units[idx].charging {
                    def.speed * 1.45
                } else {
                    def.speed
                };
                let step_d = (spd * dt).min(dlen);
                self.units[idx].x = (ux + (dx / dlen) * step_d).clamp(0.7, ARENA_W - 0.7);
                self.units[idx].y = (uy + (dy / dlen) * step_d).clamp(0.7, ARENA_H - 0.7);
                self.units[idx].dir_x = dx / dlen;
                self.units[idx].dir_y = dy / dlen;

                if def.charge_mult > 1.0 {
                    self.units[idx].charge_dist += step_d;
                    if self.units[idx].charge_dist >= 3.0 {
                        self.units[idx].charging = true;
                    }
                }
            }
        }

        // Soft separation so ground troops form natural Roman battle lines instead of stacking on 1 pixel
        for i in 0..self.units.len() {
            if self.units[i].is_building {
                continue;
            }
            for j in (i + 1)..self.units.len() {
                if self.units[j].is_building || self.units[i].flying != self.units[j].flying {
                    continue;
                }
                let dx = self.units[j].x - self.units[i].x;
                let dy = self.units[j].y - self.units[i].y;
                let d = hypot2(dx, dy);
                let min_d = 0.72;
                if d > 0.001 && d < min_d {
                    let push = (min_d - d) * 0.35;
                    let nx = dx / d;
                    let ny = dy / d;
                    self.units[i].x = (self.units[i].x - nx * push).clamp(0.7, ARENA_W - 0.7);
                    self.units[i].y = (self.units[i].y - ny * push).clamp(0.7, ARENA_H - 0.7);
                    self.units[j].x = (self.units[j].x + nx * push).clamp(0.7, ARENA_W - 0.7);
                    self.units[j].y = (self.units[j].y + ny * push).clamp(0.7, ARENA_H - 0.7);
                }
            }
        }

        // Apply deferred melee hits, projectiles, and fx
        for (side, t_uid, t_tid, tx, ty, dmg, splash) in pending_melee {
            if splash > 0.0 {
                self.apply_aoe(side, tx, ty, splash, dmg, 1.0, 0.0, 0.0);
            } else if let Some(uid) = t_uid {
                self.hit_unit(uid, dmg);
            } else if let Some(tid) = t_tid {
                self.damage_tower(tid, dmg);
            }
        }
        for (side, x, y, r, dmg) in pending_quakes {
            self.apply_aoe(side, x, y, r, dmg, 1.0, 0.0, 0.6);
            let eid = self.alloc_id();
            self.effects.push(EffectEvent { id: eid, kind: "colossus_quake", x, y, radius: r, side, ttl: 0.7 });
        }
        for mut p in pending_proj {
            p.id = self.alloc_id();
            self.projectiles.push(p);
        }
        for (kind, x, y, r, side) in pending_fx {
            let eid = self.alloc_id();
            self.effects.push(EffectEvent {
                id: eid,
                kind,
                x,
                y,
                radius: r,
                side,
                ttl: 0.35,
            });
        }
    }

    fn step_towers(&mut self, dt: f64) {
        let mut shots: Vec<Projectile> = Vec::new();
        for t in &mut self.towers {
            if t.hp <= 0.0 || !t.active {
                continue;
            }
            if t.stun > 0.0 {
                t.stun = (t.stun - dt).max(0.0);
                continue;
            }
            t.cooldown = (t.cooldown - dt).max(0.0);
            if t.cooldown > 0.0 {
                continue;
            }
            let mut closest: Option<(u32, f64, f64, f64)> = None;
            for u in &self.units {
                if u.side == t.side || u.hp <= 0.0 || u.deploy_timer > 0.0 {
                    continue;
                }
                let d = hypot2(u.x - t.x, u.y - t.y);
                if d <= t.range && closest.map_or(true, |c| d < c.3) {
                    closest = Some((u.id, u.x, u.y, d));
                }
            }
            if let Some((uid, ux, uy, d)) = closest {
                t.cooldown = t.hit_speed;
                shots.push(Projectile {
                    id: 0,
                    side: t.side,
                    kind: if t.is_king { "bolt" } else { "tower" },
                    x: t.x,
                    y: t.y,
                    start_x: t.x,
                    start_y: t.y,
                    target_x: ux,
                    target_y: uy,
                    progress: 0.0,
                    duration: (d / 16.0).clamp(0.12, 0.55),
                    dmg: t.dmg,
                    tower_dmg_mult: 1.0,
                    splash_radius: 0.0,
                    stun_sec: 0.0,
                    knockback: 0.0,
                    target_unit_id: Some(uid),
                    target_tower_id: None,
                });
            }
        }
        for mut s in shots {
            s.id = self.alloc_id();
            self.projectiles.push(s);
        }
    }

    fn step_projectiles(&mut self, dt: f64) {
        let mut arrived: Vec<Projectile> = Vec::new();
        let mut keep: Vec<Projectile> = Vec::new();

        for mut p in self.projectiles.drain(..) {
            // Homing update for unit-targeted arrows
            if p.splash_radius <= 0.0 {
                if let Some(uid) = p.target_unit_id {
                    if let Some(u) = self.units.iter().find(|x| x.id == uid && x.hp > 0.0) {
                        p.target_x = u.x;
                        p.target_y = u.y;
                    }
                }
            }
            p.progress += dt / p.duration.max(0.05);
            let t = p.progress.clamp(0.0, 1.0);
            p.x = p.start_x + (p.target_x - p.start_x) * t;
            p.y = p.start_y + (p.target_y - p.start_y) * t;
            if p.progress >= 1.0 {
                arrived.push(p);
            } else {
                keep.push(p);
            }
        }
        self.projectiles = keep;

        for p in arrived {
            if p.splash_radius > 0.0 {
                self.apply_aoe(
                    p.side,
                    p.target_x,
                    p.target_y,
                    p.splash_radius,
                    p.dmg,
                    p.tower_dmg_mult,
                    p.stun_sec,
                    p.knockback,
                );
                let fx_kind = match p.kind {
                    "pilum" => "pilum_hit",
                    "greek_fire" => "greek_fire_hit",
                    "lightning" => "lightning_hit",
                    "boulder" => "boulder_hit",
                    _ => "fire_hit",
                };
                let eid = self.alloc_id();
                self.effects.push(EffectEvent {
                    id: eid,
                    kind: fx_kind,
                    x: p.target_x,
                    y: p.target_y,
                    radius: p.splash_radius,
                    side: p.side,
                    ttl: 0.6,
                });
            } else if let Some(uid) = p.target_unit_id {
                self.hit_unit(uid, p.dmg);
            } else if let Some(tid) = p.target_tower_id {
                self.damage_tower(tid, p.dmg * p.tower_dmg_mult);
            }
        }
    }

    fn apply_aoe(
        &mut self,
        attacker_side: u8,
        cx: f64,
        cy: f64,
        radius: f64,
        dmg: f64,
        tower_mult: f64,
        stun_sec: f64,
        knockback: f64,
    ) {
        let shields = self.active_shields();
        for u in &mut self.units {
            if u.side == attacker_side || u.hp <= 0.0 {
                continue;
            }
            let d = hypot2(u.x - cx, u.y - cy);
            if d <= radius + 0.55 {
                u.hp -= dmg * Self::shield_mult(&shields, u.id, u.side, u.x, u.y);
                if stun_sec > 0.0 {
                    u.stun = u.stun.max(stun_sec);
                    u.charging = false;
                    u.charge_dist = 0.0;
                }
                if knockback > 0.0 && !u.is_building && u.max_hp < 2000.0 {
                    let nx = if d > 0.01 { (u.x - cx) / d } else { 0.0 };
                    let ny = if d > 0.01 { (u.y - cy) / d } else { if attacker_side == 0 { -1.0 } else { 1.0 } };
                    u.x = (u.x + nx * knockback).clamp(0.8, ARENA_W - 0.8);
                    u.y = (u.y + ny * knockback).clamp(0.8, ARENA_H - 0.8);
                }
            }
        }
        let mut hit_towers: Vec<u32> = Vec::new();
        for t in &mut self.towers {
            if t.side == attacker_side || t.hp <= 0.0 {
                continue;
            }
            if hypot2(t.x - cx, t.y - cy) <= radius + 1.35 {
                hit_towers.push(t.id);
                if stun_sec > 0.0 {
                    t.stun = t.stun.max(stun_sec);
                }
            }
        }
        for tid in hit_towers {
            self.damage_tower(tid, dmg * tower_mult);
        }
    }

    fn damage_tower(&mut self, tid: u32, dmg: f64) {
        let mut wake_king: Option<usize> = None;
        let mut destroyed_pos: Option<(f64, f64, u8)> = None;
        for t in &mut self.towers {
            if t.id == tid && t.hp > 0.0 {
                t.hp = (t.hp - dmg).max(0.0);
                if t.is_king {
                    t.active = true;
                }
                if t.hp <= 0.0 {
                    destroyed_pos = Some((t.x, t.y, t.side));
                    if !t.is_king {
                        wake_king = Some(if t.side == 0 { 2 } else { 5 });
                    }
                }
                break;
            }
        }
        if let Some(kidx) = wake_king {
            self.towers[kidx].active = true;
        }
        if let Some((x, y, side)) = destroyed_pos {
            let eid = self.alloc_id();
            self.effects.push(EffectEvent {
                id: eid,
                kind: "tower_fall",
                x,
                y,
                radius: 3.4,
                side,
                ttl: 1.0,
            });
        }
    }

    fn update_crowns_and_victory(&mut self) {
        let blue_king_dead = self.towers[2].hp <= 0.0;
        let red_king_dead = self.towers[5].hp <= 0.0;

        let blue_crowns = if red_king_dead {
            3
        } else {
            (if self.towers[3].hp <= 0.0 { 1 } else { 0 })
                + (if self.towers[4].hp <= 0.0 { 1 } else { 0 })
        };
        let red_crowns = if blue_king_dead {
            3
        } else {
            (if self.towers[0].hp <= 0.0 { 1 } else { 0 })
                + (if self.towers[1].hp <= 0.0 { 1 } else { 0 })
        };

        let prev_b = self.players[0].crowns;
        let prev_r = self.players[1].crowns;
        self.players[0].crowns = blue_crowns;
        self.players[1].crowns = red_crowns;

        // Instant 3-crown King destruction
        if red_king_dead && !blue_king_dead {
            self.finished = true;
            self.winner = Some(0);
            return;
        }
        if blue_king_dead && !red_king_dead {
            self.finished = true;
            self.winner = Some(1);
            return;
        }
        if blue_king_dead && red_king_dead {
            self.finished = true;
            self.winner = None;
            return;
        }

        // Sudden Death Overtime: first crown scored wins immediately!
        if self.overtime && (blue_crowns != prev_b || red_crowns != prev_r) {
            if blue_crowns > red_crowns {
                self.finished = true;
                self.winner = Some(0);
                return;
            } else if red_crowns > blue_crowns {
                self.finished = true;
                self.winner = Some(1);
                return;
            }
        }

        // End of regulation
        if !self.overtime && self.match_time >= REGULATION_SEC {
            if blue_crowns != red_crowns {
                self.finished = true;
                self.winner = Some(if blue_crowns > red_crowns { 0 } else { 1 });
            } else {
                self.overtime = true;
            }
            return;
        }

        // End of overtime -> Tiebreaker by lowest remaining tower HP!
        if self.overtime && self.match_time >= REGULATION_SEC + OVERTIME_SEC {
            self.finished = true;
            if blue_crowns != red_crowns {
                self.winner = Some(if blue_crowns > red_crowns { 0 } else { 1 });
            } else {
                let blue_min = self
                    .towers
                    .iter()
                    .filter(|t| t.side == 0 && t.hp > 0.0)
                    .map(|t| t.hp)
                    .fold(f64::MAX, f64::min);
                let red_min = self
                    .towers
                    .iter()
                    .filter(|t| t.side == 1 && t.hp > 0.0)
                    .map(|t| t.hp)
                    .fold(f64::MAX, f64::min);
                self.winner = if (blue_min - red_min).abs() < 1.0 {
                    None
                } else if blue_min > red_min {
                    Some(0)
                } else {
                    Some(1)
                };
            }
        }
    }

    /// Serialize compact per-player JSON snapshot (each player only sees their own elixir & hand).
    pub fn to_snapshot_json(&self, viewer_side: u8) -> String {
        let p = &self.players[viewer_side as usize];
        let opp = &self.players[if viewer_side == 0 { 1 } else { 0 }];
        let rem = if !self.overtime {
            (REGULATION_SEC - self.match_time).max(0.0)
        } else {
            (REGULATION_SEC + OVERTIME_SEC - self.match_time).max(0.0)
        };

        let mut s = String::with_capacity(2048);
        s.push_str("{\"type\":\"state\",\"side\":");
        s.push_str(&viewer_side.to_string());
        s.push_str(",\"time\":");
        s.push_str(&format!("{:.2}", self.match_time));
        s.push_str(",\"remaining\":");
        s.push_str(&format!("{:.1}", rem));
        s.push_str(",\"overtime\":");
        s.push_str(if self.overtime { "true" } else { "false" });
        s.push_str(",\"elixirMult\":");
        s.push_str(&format!("{:.0}", self.elixir_mult));
        s.push_str(",\"finished\":");
        s.push_str(if self.finished { "true" } else { "false" });
        s.push_str(",\"winner\":");
        match self.winner {
            Some(w) => s.push_str(&w.to_string()),
            None => s.push_str("null"),
        }
        s.push_str(",\"elixir\":");
        s.push_str(&format!("{:.2}", p.elixir));
        s.push_str(",\"crowns\":[");
        s.push_str(&self.players[0].crowns.to_string());
        s.push(',');
        s.push_str(&self.players[1].crowns.to_string());
        s.push_str("],\"names\":[\"");
        s.push_str(&json_esc(&self.players[0].name));
        s.push_str("\",\"");
        s.push_str(&json_esc(&self.players[1].name));
        s.push_str("\"],\"oppName\":\"");
        s.push_str(&json_esc(&opp.name));
        s.push_str("\",\"hand\":[\"");
        for i in 0..4 {
            if i > 0 {
                s.push_str("\",\"");
            }
            s.push_str(p.deck[p.hand[i]]);
        }
        s.push_str("\"],\"nextCard\":\"");
        s.push_str(p.next_card_id());
        s.push('"');
        // Evolution charge / requirement per hand slot and the viewer's champion ability state.
        s.push_str(",\"evo\":[");
        for i in 0..4 {
            if i > 0 {
                s.push(',');
            }
            s.push_str(&p.evo_charge[p.hand[i]].to_string());
        }
        s.push_str("],\"evoNeed\":[");
        for i in 0..4 {
            if i > 0 {
                s.push(',');
            }
            s.push_str(&p.evo_need(p.hand[i]).to_string());
        }
        let champ = self.units.iter().find(|u| {
            u.side == viewer_side && u.hp > 0.0 && card_by_id(u.card_id).map_or(false, |d| d.ability_cost > 0.0)
        });
        let (champ_cd, champ_active) = match champ {
            Some(c) => (c.ability_cd.max(c.deploy_timer), c.shield),
            None => (-1.0, 0.0),
        };
        s.push_str(&format!("],\"champCd\":{:.2},\"champActive\":{:.2}", champ_cd, champ_active));
        s.push_str(",\"towers\":[");
        for (i, t) in self.towers.iter().enumerate() {
            if i > 0 {
                s.push(',');
            }
            s.push_str(&format!(
                "{{\"id\":{},\"side\":{},\"king\":{},\"x\":{:.2},\"y\":{:.2},\"hp\":{:.0},\"maxHp\":{:.0},\"active\":{},\"stun\":{:.2}}}",
                t.id, t.side, t.is_king, t.x, t.y, t.hp, t.max_hp, t.active, t.stun
            ));
        }
        s.push_str("],\"units\":[");
        for (i, u) in self.units.iter().enumerate() {
            if i > 0 {
                s.push(',');
            }
            s.push_str(&format!(
                "{{\"id\":{},\"card\":\"{}\",\"side\":{},\"x\":{:.2},\"y\":{:.2},\"hp\":{:.0},\"maxHp\":{:.0},\"fly\":{},\"bld\":{},\"dep\":{:.2},\"stun\":{:.2},\"chg\":{},\"atk\":{:.2},\"dx\":{:.2},\"dy\":{:.2},\"evo\":{},\"jmp\":{:.2},\"shd\":{:.2}}}",
                u.id, u.card_id, u.side, u.x, u.y, u.hp, u.max_hp, u.flying, u.is_building, u.deploy_timer, u.stun, u.charging, u.attack_anim, u.dir_x, u.dir_y,
                u.evolved,
                if u.jump_t > 0.0 { 1.0 - u.jump_t / JUMP_DURATION } else { 0.0 },
                u.shield
            ));
        }
        s.push_str("],\"projectiles\":[");
        for (i, pr) in self.projectiles.iter().enumerate() {
            if i > 0 {
                s.push(',');
            }
            s.push_str(&format!(
                "{{\"id\":{},\"side\":{},\"kind\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"tx\":{:.2},\"ty\":{:.2},\"p\":{:.2},\"r\":{:.2}}}",
                pr.id, pr.side, pr.kind, pr.x, pr.y, pr.target_x, pr.target_y, pr.progress.clamp(0.0, 1.0), pr.splash_radius
            ));
        }
        s.push_str("],\"effects\":[");
        for (i, ef) in self.effects.iter().enumerate() {
            if i > 0 {
                s.push(',');
            }
            s.push_str(&format!(
                "{{\"id\":{},\"kind\":\"{}\",\"x\":{:.2},\"y\":{:.2},\"r\":{:.2},\"side\":{},\"ttl\":{:.2}}}",
                ef.id, ef.kind, ef.x, ef.y, ef.radius, ef.side, ef.ttl
            ));
        }
        s.push_str("]}");
        s
    }
}

#[inline]
fn hypot2(dx: f64, dy: f64) -> f64 {
    (dx * dx + dy * dy).sqrt()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn authoritative_deploy_elixir_and_combat_work() {
        let mut sim = BattleSim::new("Caesar".into(), &[], "Brutus".into(), &[], 42);
        // Find a troop card in Blue's starting hand
        let mut slot = 0;
        for i in 0..4 {
            let cid = sim.players[0].deck[sim.players[0].hand[i]];
            if card_by_id(cid).unwrap().cost <= 5.0 {
                slot = i;
                break;
            }
        }
        // Invalid position in enemy territory before watchtower falls must be rejected for troops
        let cid = sim.players[0].deck[sim.players[0].hand[slot]];
        if card_by_id(cid).unwrap().kind != CardKind::Spell {
            assert!(sim.play_card(0, slot, 3.5, 8.0).is_err());
        }
        assert!(sim.play_card(0, slot, 3.5, 21.0).is_ok());
        // Advance 25 seconds of real 20Hz simulation
        for _ in 0..500 {
            sim.step(0.05);
        }
        assert!(sim.match_time >= 24.9);
        assert!(sim.players[0].elixir <= MAX_ELIXIR);
    }

    fn deck(ids: &[&str]) -> Vec<String> {
        ids.iter().map(|s| s.to_string()).collect()
    }

    fn slot_of(sim: &BattleSim, side: usize, card: &str) -> Option<usize> {
        (0..4).find(|&i| sim.players[side].deck[sim.players[side].hand[i]] == card)
    }

    /// Cycle cards until `card` is in hand, playing other cards harmlessly in the back corner.
    fn bring_to_hand(sim: &mut BattleSim, side: usize, card: &str) -> usize {
        for _ in 0..16 {
            if let Some(s) = slot_of(sim, side, card) {
                return s;
            }
            sim.players[side].elixir = MAX_ELIXIR;
            let y = if side == 0 { 30.0 } else { 2.0 };
            let other = (0..4).find(|&i| card_by_id(sim.players[side].deck[sim.players[side].hand[i]]).unwrap().kind != CardKind::Spell).unwrap_or(0);
            let _ = sim.play_card(side as u8, other, 1.0, y);
        }
        panic!("{card} never reached the hand");
    }

    #[test]
    fn evolution_slot_cycles_into_evolved_form() {
        let d = deck(&["legionaries", "velites", "centurion", "gladiator", "praetorian_titan", "aquila_eagles", "greek_fire", "julius_caesar"]);
        let mut sim = BattleSim::new("Blue".into(), &d, "Red".into(), &[], 3);
        assert_eq!(sim.players[0].evo_need(0), 1);
        assert_eq!(sim.players[0].evo_need(4), 0, "gladiator outside the evo slots cannot evolve");
        let s = bring_to_hand(&mut sim, 0, "legionaries");
        sim.players[0].elixir = MAX_ELIXIR;
        sim.play_card(0, s, 9.0, 22.0).unwrap();
        assert!(sim.units.iter().filter(|u| u.card_id == "legionaries").all(|u| !u.evolved));
        sim.units.clear();
        let s = bring_to_hand(&mut sim, 0, "legionaries");
        sim.players[0].elixir = MAX_ELIXIR;
        sim.play_card(0, s, 9.0, 22.0).unwrap();
        let evo: Vec<&Unit> = sim.units.iter().filter(|u| u.card_id == "legionaries").collect();
        assert_eq!(evo.len(), 3);
        assert!(evo.iter().all(|u| u.evolved && (u.max_hp - 476.0).abs() < 0.5));
        assert!(sim.to_snapshot_json(0).contains("\"evo\":true"));
    }

    #[test]
    fn colossus_leaps_onto_distant_troops() {
        let d = deck(&["bronze_colossus", "legionaries", "velites", "centurion", "gladiator", "aquila_eagles", "greek_fire", "julius_caesar"]);
        let mut sim = BattleSim::new("Blue".into(), &d, "Red".into(), &d, 5);
        let s = bring_to_hand(&mut sim, 0, "bronze_colossus");
        sim.units.clear();
        sim.players[0].elixir = MAX_ELIXIR;
        sim.play_card(0, s, 9.0, 24.0).unwrap();
        let s = bring_to_hand(&mut sim, 1, "centurion");
        sim.units.retain(|u| u.card_id == "bronze_colossus");
        sim.players[1].elixir = MAX_ELIXIR;
        // Knock out Blue's left tower so Red may drop a troop in the pocket near the colossus.
        sim.towers[0].hp = 0.0;
        sim.play_card(1, s, 8.0, 19.6).unwrap();
        let mut leapt = false;
        for _ in 0..60 {
            sim.step(0.05);
            if sim.units.iter().any(|u| u.card_id == "bronze_colossus" && u.jump_t > 0.0) {
                leapt = true;
            }
        }
        assert!(leapt, "colossus should leap at a troop 3-5.5 tiles away");
        assert!(sim.effects.iter().any(|e| e.kind == "colossus_quake") || sim.units.iter().all(|u| u.card_id != "centurion" || u.hp < u.max_hp));
    }

    #[test]
    fn champion_is_unique_and_testudo_reduces_damage() {
        let d = deck(&["legatus_corvinus", "legionaries", "velites", "centurion", "gladiator", "aquila_eagles", "greek_fire", "julius_caesar"]);
        let mut sim = BattleSim::new("Blue".into(), &d, "Red".into(), &[], 11);
        assert_eq!(sim.activate_ability(0), Err("no_champion"));
        let s = bring_to_hand(&mut sim, 0, "legatus_corvinus");
        sim.units.clear();
        sim.players[0].elixir = MAX_ELIXIR;
        sim.play_card(0, s, 9.0, 27.0).unwrap();
        for _ in 0..80 {
            sim.step(0.05);
        }
        assert!(sim.to_snapshot_json(0).contains("\"champCd\":0.00"));
        sim.players[0].elixir = MAX_ELIXIR;
        assert_eq!(sim.activate_ability(0), Ok("legatus_corvinus"));
        assert_eq!(sim.activate_ability(0), Err("ability_cooldown"));
        let champ_id = sim.units.iter().find(|u| u.card_id == "legatus_corvinus").unwrap().id;
        let before = sim.units.iter().find(|u| u.id == champ_id).unwrap().hp;
        sim.hit_unit(champ_id, 400.0);
        let after = sim.units.iter().find(|u| u.id == champ_id).unwrap().hp;
        assert!((before - after - 100.0).abs() < 0.01, "Testudo should block 75%");
        // A second copy cannot be deployed while the first is alive.
        let s2 = bring_to_hand(&mut sim, 0, "legatus_corvinus");
        sim.players[0].elixir = MAX_ELIXIR;
        assert_eq!(sim.play_card(0, s2, 9.0, 27.0), Err("champion_active"));
    }

    #[test]
    fn king_destruction_triggers_three_crown_victory() {
        let mut sim = BattleSim::new("Blue".into(), &[], "Red".into(), &[], 7);
        sim.damage_tower(5, 5000.0);
        sim.step(0.05);
        assert!(sim.finished);
        assert_eq!(sim.winner, Some(0));
        assert_eq!(sim.players[0].crowns, 3);
    }
}
