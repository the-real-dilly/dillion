# Dillion

[FPV Front Line](fpv-front-line/) brings controller flight, Column Run and a persistent Vale campaign to Dilly Gaming. See the [architecture, controls, tests, private host setup and roadmap](docs/fpv-front-line.md).

"The daily landing": seven prompts a day, rare answers launch you farther from Earth. Static site (no build step).
Includes THIN AIR (`thin-air.html`, the studio's flagship: a single-player low-poly 3D mountaineering game on the fictional Brinehorn, roped to AI teammates, with oxygen, self-arrest and hallucinations); Dilly Goes Wild (`dilly-goes-wild.html`, a standalone top-down city game featured on the home page and Games hub — `#play` / `#trailer` in its URL skip the title card), a mini crossword, Orbit Scramble, Rover Rescue, Memory Match and Higher or Lower, a daily mission twist, and a starship that launches in the background. Open `index.html` or run `python3 -m http.server`. An original Mars-themed take on the daily-prompt game format, with a parody pixel Elon who pops out of a crater.
Dilly Gone Mad (`dilly-gone-mad.html`): a cinematic 3D open-world driving game in Three.js (vendored in `vendor/`), with slapstick cartoon weapons (fifteen of them, from a lacrosse stick and a squirt gun to pie launchers, banana peels, bubble guns, a confetti bazooka and the piss nuke; nobody gets hurt). The world is about 3.6 km across: downtown plus streamed districts (hills with the LOS PEPINOS sign, suburbs over Dill Bridge, the port, the Salt Flats desert through the Pickle Ridge tunnel) on a road graph with a freeway loop, a 24-minute day, weather with storms and random street events; `?debug=1` shows streaming stats. `#play` starts the game, `#trailer` plays the trailer.

## Backend & Cloud Architecture

- **[Backend Architecture & Diagrams](docs/BACKEND_ARCHITECTURE.md)** — Full architecture diagrams (system topology, Redis Live Ops & messaging bus, Dilly Exchange order-driven trading & persistence, auth/admin security flows, Zero-Trust Kubernetes NetworkPolicies, data schema, and API/WebSocket references) for all 9 backend services.
- **[Deployment & Hardening Guide](deploy/README.md)** — Raspberry Pi (`systemd` / ARM64 Docker), Docker Compose, and CIS-hardened Kubernetes (K3s / `kubeadm`) deployment runbooks.
