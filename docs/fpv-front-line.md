# FPV Front Line

Standalone browser game at [the public launch page](https://dillion.dillonmay.com/fpv-front-line/). The private co-op host serves the same client. GitHub Pages has no process for hosting persistent co-op sessions.

## Start playing

Column Run gives you two minutes to make contact with seven moving vehicles. A new aircraft launches after each impact. An orange arrow points back to a column that has passed. The mountain pass, vehicle specifications and flight model are fictional game mechanics.

Vale Campaign starts with the Vale Union and the Orin Compact controlling opposite ends of the pass. Capture all three posts or earn 180 points. A soldier or a crewed vehicle can occupy a post. The flying camera cannot. The pilot remains in the valley when the drone is active. The command map shows team reports and the currently assigned post. Moving the squads changes where they go and what the hauler supplies. Unattended low-stock friendly posts get priority for emergency deliveries.

|Action|Standard controller|Keyboard and mouse|
|---|---|---|
|Select / choose|D-pad / A|Tab and Enter in menus|
|Fly or move|Left stick|W/S forward and back, Z/X slide|
|Turn / climb or descend|Right stick|A/D, Space/Q or arrows|
|Boost or sprint|LT|Left Shift|
|Drone / on foot|Y|Tab|
|Enter or leave a friendly truck|X|E|
|Pulse / reload|RT / A|Click or Q / R|
|Treat injury / service truck|Left / right stick click|H / F|
|Map / camera|LB / RB|M / V|
|Pause / back|Menu / B|Escape|

Use a USB or Bluetooth controller with a standard browser mapping. Press a button while this tab is focused. Losing the active gamepad pauses solo play. Phones provide two sticks and contextual actions. Only Chase and FPV are available in Column Run. Spectator in the campaign follows a surviving friendly unit. The command map pauses the solo world. The shared world continues in co-op.

## Existing architecture and boundaries

Dillion is a static game library. The root index loads app.js, which renders the library, carousel and search results. The Pages workflow stages a subset of the repository and scripts/stamp.py versions asset references. Iron Ridge uses its own simulation and older vendored Three.js. Dilly Gone Mad extends a different global game runtime. Neither game imports this one. The new title isolates its renderer to avoid changing the versions or controls used elsewhere. The engine directory contains Three.js 0.182.0 from the npm distribution with its MIT license. To update, replace the matching core, module and WebGPU minified files together and rerun both renderer checks.

### State and time

- world.mjs owns versioned state, seeded layouts, climate, factions, loadouts, material tables, validation and the accumulator. One step is 1/60 s. A stalled callback catches up by at most 250 ms. Simulation time determines scoring and timeout.
- host.mjs validates sequence numbers, bounds controls and clears held input after 19 frames without an update. Discrete commands run once. physics.mjs integrates avatar movement, spring suspension, battery, equipment load, injuries, fictional pulse projectiles, reloads, fuel and repair. Cover damage lives in authoritative state. Trees, power lines and roadside markers are scenery.
- campaign.mjs handles perception, civilian movement, squads, reinforcements, transports, capture and results. The decision selector prioritizes civilian safety, recovery and contact before a utility-scored movement branch. Squad members regroup on a leader. Memory expires after eight simulated seconds. Local decisions run every eight ticks, distant decisions every 30. Movement continues at the fixed rate.
- tasks.mjs chooses relief, defense or capture assignments from post ownership, current stock and nearby threats. Completion pays stock, points, XP and trust. A cooperating council shares observations at 60% trust. Below 30%, base production loses a unit per cycle. Passive scoring is reduced at empty posts.
- worker.js runs local play off the UI thread. Every two seconds and on pause it returns a save snapshot. link.js keeps the local campaign, scores, equipment and graphics choices in browser storage. These saves are local to the browser. The solo campaign and the private host never exchange progress.

### Presentation and network

- main.js manages menus and the game lifecycle. controls.js reads standard gamepads, touch and keyboard. instruments.js derives the instruments and command map from snapshots. audio.js uses procedural motor and pulse effects, spatial panning and an impulse-response reverb.
- render.js loads a WebGPU renderer when available and falls back to WebGL 2. landscape.js generates ground, road, mountains, sky and weather. High quality adds shadow maps, denser vegetation and layered mist. Balanced limits the pixel budget. Trees are instanced by tile, the camera frustum culls tiles, distance selects detail, and cover tests hide obscured distant actors. Reusable instanced geometry buffers cap the number of rendered effects. No separate gigabyte-sized texture pack is required.
- The host runs a single co-op campaign. Up to eight players share Vale Union orders. The most recent valid order overrides automatic planning for 45 seconds. POST requests poll at up to 20 Hz with one request in flight per client. The server decides movement, visibility, collisions, rewards and ownership. It does not accept client positions or scores. A spatial grid filters reported contacts. wire.mjs omits AI internals and transmits changes to static cover as health values. The client reconstructs the layout from the seed, interpolates other actors, and replays unacknowledged movement against the latest authoritative local actor. Game outcomes stay authoritative.
- A private invitation key authorizes joining. Random individual bearer credentials last 24 hours. Only token digests are stored on disk. Browser session storage supports reload in the same tab. This is separate from Dilly ID. Orders are shared by design. Disconnected seats remain reserved until expiry. Input expires quickly and the clock sleeps shortly after every client disconnects. A completed co-op round rolls over after 20 seconds and carries XP into the next round.

## Development and checks

Use Node 24 with node:sqlite. Serve the repository root from a loopback address. Python browser tests require Playwright and Chromium. Set CHROMIUM if necessary.

```sh
python3 -m http.server 3817 --bind 127.0.0.1
# In another terminal at the repository root
node --test tests/site/front_line.mjs tests/site/front_host.mjs tests/site/iron_ridge.mjs
node tests/site/front_bench.mjs 8 30
python3 tests/site/front_line.py
python3 tests/site/dilly_demo.py
```

The first browser test substitutes a standard gamepad input device and observes worker messages. It exercises the public UI. For hardware acceptance, pair a physical controller, check both sticks and triggers, disconnect it mid-flight, then reconnect and resume. For graphics acceptance, test High and Balanced on an integrated and a discrete desktop GPU, recording 60 seconds of frame times in each mode. Check the active backend in Pause. The 60 FPS target requires 16.67 ms per frame. Server simulation timing does not measure GPU performance.

The benchmark runs a deterministic campaign, drives all players, serializes every client's snapshot every third tick and prints latency percentiles and bytes per second. It excludes the actual network, HTTP headers, checkpoints and graphics. Run on an idle system when comparing changes.

A sample run with Node 24.22.3 in the cloud workspace used eight simulated pilots for 30 seconds.

|Measured work|Median|95th percentile|99th percentile|
|---|---:|---:|---:|
|Simulation only|0.118 ms|1.008 ms|3.150 ms|
|Steps including all eight snapshots|2.329 ms|7.983 ms|16.903 ms|

Payload averaged 121,577 bytes per client per second before transport overhead. Snapshot processing occasionally exceeded a 16.67 ms tick budget. Profile before increasing room sizes.

## Running a private host

Use a disposable key for testing. In production set a high-entropy FRONT_KEY through a secret manager. Do not put the key into a URL, static assets, a commit or a client build. FRONT_ORIGIN must exactly match the browser origin, including scheme and non-default port, without a trailing slash.

```sh
export FRONT_ORIGIN=http://127.0.0.1:8411
export FRONT_DB=/tmp/dilly-front-test.db
read -rsp 'Private join key (24+ characters) ' FRONT_KEY
export FRONT_KEY
node services/front-line/server.mjs
```

Open [the local co-op build](http://127.0.0.1:8411/fpv-front-line/?coop). Select Join co-op and enter the key. To test a disposable host run `python3 tests/site/front_coop.py` in a second terminal with the same FRONT_ORIGIN and FRONT_KEY.

The host serves only the game files and its two fonts. The repository root and database are not web roots. Forward the game and /fpv-api/ from one HTTPS origin to the loopback listener. Preserve the Origin header. Rate limit joins at the reverse proxy. Browsers need a secure context or localhost for gamepad and WebGPU support.

- Use services/front-line/front-line.service for a Linux host with Node 24 at /usr/bin/node. Copy fpv-front-line, services/front-line, media/barlow.woff and dilly-ai/assets/space.woff2 into /opt/front-line preserving directories. The protected /etc/front-line.env file supplies FRONT_ORIGIN and FRONT_KEY. The unit keeps data in /var/lib/front-line. Install and start the service through systemd. Verify GET /fpv-api/health and run a browser join before opening access.
- The optional Compose template uses a named volume and listens on loopback. Run `docker compose -f services/front-line/compose.yaml config --quiet` followed by `docker compose -f services/front-line/compose.yaml up -d --build`. Container builds need adequate free disk. Run only one process per database.
- Optional radio lines use FRONT_MODEL on the Node host and an existing local Ollama server on 127.0.0.1:11434. Leave unset to disable. The adapter sends selected simulation facts, never player prompts or credentials. Generated dialogue is plain text and cannot issue commands. The adapter test uses an isolated HTTP fixture. No model weights are bundled.
- Migration 001 creates the campaign and pilot tables. SQLite uses WAL and transactional checkpoints every two seconds and on graceful shutdown. Stop the host before copying the database and any WAL files together, or use SQLite's online backup API. For rollback restore the matching executable, client and database backup. Never reuse a database from an incompatible simulation version.

## Phased roadmap and release limits

1. **Playable foundation.** Keep the timed challenge and campaign independently launchable. Regression gates cover timing, impacts, wear, recovery, destructible cover, perception, logistics, orders, mission generation and state restoration.
2. **Co-op validation.** The current implementation supports a small private session. Before larger playtests, measure jitter and loss, add a disconnected-player policy, improve reconnect handling during round rollover, and load-test under the actual HTTPS proxy. Test on the intended host before publishing its address.
3. **World and characters.** Replace procedural limb swings with rigged animation blends, expand the compact decision selector into authored behavior trees and add more faction diplomacy. The current model abstracts injury, suspension and resources. It is not a physical or medical training simulator.
4. **Visual performance.** Measure desktop GPU frame times, improve contact shadows, add volumetric light scattering beyond the current fog layers and stream authored terrain assets by region. The first version streams renderer modules on demand and generates the valley in memory. Hardware occlusion queries and a full asset streamer remain future work.
5. **Operations.** Add account-backed cross-device progression, multi-room orchestration and migration rehearsals before any public multiplayer rollout. Keep site deployment independent of private server releases.
