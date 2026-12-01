# Imperium Royale — Authoritative Rust WebSocket Server

Zero-dependency RFC 6455 WebSocket + HTTP authoritative 20Hz battle server written in pure Rust.

## Features
- **Quick Matchmaking Queue** (`queue` / `cancel_queue`)
- **Private Friend Duel Rooms** (`create_room` / `join_room` with 5-character Roman codes)
- **Authoritative 20Hz Simulation** (`src/sim.rs`): elixir regeneration (`1×`, `2×` final minute, `3×` sudden death overtime), 8-card deck shuffling & cycling, valid deployment pocket checks, bridge pathfinding, melee/ranged/splash/charge/flying/building-only targeting, Caesar shockwave + haste aura, Jupiter's Bolt stun, towers, crowns, and tiebreaker rules.
- **Emotes & Live ELO Leaderboard**: `GET /health` and `GET /api/leaderboard`.

## Run Locally
```bash
cargo run --release --manifest-path rome-royale/server/Cargo.toml -- 8085
```

## Run Tests
```bash
cargo test --manifest-path rome-royale/server/Cargo.toml
```
