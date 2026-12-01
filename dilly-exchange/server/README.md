# Dilly Exchange (DX) — Dedicated Rust Stock Market & DillyCast Prediction Engine

Zero-dependency pure-Rust WebSocket + HTTP exchange backend powering both:
1. **Dilly Exchange (DX)** (`dilly-exchange/index.html`) — standalone stock trading, shorting, DillyCast YES/NO event prediction contracts, televised Fake Press Conferences, and live Empire Tycoon player venture investing.
2. **Empire Tycoon** (`empire-tycoon/index.html`) — live integrated market feed & player venture publisher.

## World's Top Listed Mega-Cap Corporations
- `#1` **`$DLAI` — Dilly AI Corp** (`$4.85T` Market Cap)
- `#2` **`$DLYG` — Dilly Gaming Global** (`$3.60T` Market Cap)
- `#3` **`$DELI` — Dilly Deli Worldwide** (`$2.95T` Market Cap)
- Plus 7 global sector equities (`$QNTX`, `$ORBT`, `$AERO`, `$BRNE`, `$LMON`, `$NOVA`, `$PIZA`) + dynamic **Empire Tycoon Player Venture IPOs**!

## Run Locally

```bash
cd dilly-exchange/server
cargo run --release -- 8087
```

Endpoints on port `8087`:
- `ws://127.0.0.1:8087` — Real-time exchange WebSocket (1Hz ticks, OHLC candles, Level-2 order book, Press Conferences, DillyCast YES/NO settlements, Empire Tycoon player listings)
- `GET /health` — Server status & live exchange telemetry
- `GET /api/market` — Live snapshot of equities, player ventures, and DillyCast contracts
- `GET /api/leaderboard` — Top Dilly Exchange traders by Net Worth
