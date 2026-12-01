# Empire Tycoon — Authoritative Rust Multiplayer Server

Zero-dependency pure-Rust WebSocket & HTTP server powering real-time multiplayer for **Empire Tycoon**:
- **Live Wall Street Global Lobby & Private 5-Char Syndicate Rooms** (`create_room`, `join_room`, `join_global`)
- **Syndicate Synergy Bonus**: `+15%` live global revenue per active partner in your Syndicate Room
- **Shared Live Stock Exchange**: 5 mega-cap tickers (`LMON`, `DILL`, `ORBT`, `QNTX`, `AERO`) whose prices react in real time to every connected player's trades
- **Co-op Syndicate Mega-Projects**: Pool contributions together to trigger room-wide ×3 Revenue Booms & Bonus Empire Points
- **Competitive Capitalist Sprint Duels**: Live authoritative timed wealth races with automatic winner payout
- **Player-to-Player Cash Gifts, Room-Wide EP Bull Market Boosts & Live Syndicate Chat**

## Run Locally

```bash
cd empire-tycoon/server
cargo run --release -- 8086
```

Endpoints on the same port (`8086` default):
- `ws://127.0.0.1:8086` — WebSocket multiplayer protocol
- `GET /health` — Server status & live player/room counts
- `GET /api/leaderboard` — Live global tycoon valuation rankings
