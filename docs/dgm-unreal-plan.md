# Dilly Gone Mad: Unreal Engine 5 port (plan)

Goal: a downloadable, realistic-looking PC version of Dilly Gone Mad (DGM), rebuilt in
Unreal Engine 5. The web version stays live and keeps its own code; the Unreal version
is a separate project that ports the same game design, not the same code.

Status: planning. Nothing below is built yet.

## Decisions made (Dec 2026)

| Question | Answer | What it means |
|---|---|---|
| 1.0 map size | **Full web map** | Every district, airport, Fort Brinewater, harbor. Biggest single driver of schedule. |
| Dev PC | **Windows, RTX 2060–3060 class** | Workable at medium editor settings. Lumen in the editor will be slow at Epic quality; develop at "High"/"Medium" scalability, use Nanite + Virtual Shadow Maps, profile often. 32 GB RAM strongly recommended (upgrade if 16 GB). |
| Source control | **Perforce / Diversion** | Recommended: **Diversion** (cloud-hosted, built for Unreal, free tier for small teams; check its current limits). Perforce Helix Core is the alternative but needs a server you host. Either way it runs on your PC; this session reaches it through Remote Control. |
| Art budget | **Free assets only** | Fab free content, Quixel Megascans, MetaHuman, Poly Haven/ambientCG, City Sample buildings/vehicles where its licence allows (Unreal projects only), plus Blender work. Cars are the weak spot: plan on modelling a small set of original car bodies and reusing them with colour/trim variants. |
| Online | **Co-op at launch** | 2–4 players, one player hosts (listen server), no servers to pay for. Built with Unreal replication from day one; every system (vehicles, weapons, wanted level, missions, aircraft) must be designed networked. Matchmaking/invites/NAT relay through Epic Online Services (free, works without Steam). |
| Store | **Own website only** | Download link on dillion.dillonmay.com. GitHub Pages can't host it (100 MB file / ~1 GB site limits; the game will be 5–20 GB), so the build goes on separate download storage (e.g. Cloudflare R2 or similar object storage, a few dollars a month) with a small launcher/patcher later. Windows code signing is strongly recommended so SmartScreen doesn't scare players away. |

**Revised timeline:** full map + co-op roughly doubles the work in section 4. Realistic
estimate for 1.0: **18–30 months** part-time. The Phase 1 vertical slice stays small (one
block) and must include 2-player co-op, so networking problems show up early.

---

## 1. What carries over and what doesn't

| Carries over (design) | Rebuilt from scratch |
|---|---|
| City layout of Los Pepinos (districts, road graph, landmarks, airport, Fort Brinewater) as reference data | All rendering, meshes, materials, lighting |
| Mission scripts, dialogue lines, radio station concepts, names | All gameplay code (driving, on-foot, cops, weapons, aircraft) |
| Tuning numbers (speeds, damage, wanted rules, prices) | UI (rebuilt in UMG/Common UI) |
| Trailer shot list (as a Sequencer storyboard) | Audio (MetaSounds), music stems |

The current game is about 1.1 MB of JavaScript in one HTML file plus two modules. It is
the design document; it is not portable code.

---

## 2. Key decisions (need your answer before Phase 0)

1. **Scope of 1.0.** Recommended: one dense district + downtown + airport + Fort
   Brinewater, not the whole web map. Open worlds balloon; ship a smaller city that looks
   great, expand after.
2. **Who runs the editor.** Unreal cannot run in this cloud container (no GPU, no Windows/
   Mac). Options:
   - **A (recommended):** your PC runs Unreal; this session connects to your project folder
     through Remote Control, so I can write C++/config, run builds and read logs there.
   - **B:** I write code and docs here; you open the editor, place things and test.
3. **Hardware.** Minimum for development: RTX 3070 / RX 6800 class GPU, 32 GB RAM, 8-core
   CPU, 250 GB free SSD. Mac (Apple Silicon) works but Lumen/Nanite are better on Windows.
4. **Source control.** UE content is large binary files. Options: a new GitHub repo with
   Git LFS (paid storage beyond 1 GB / bandwidth beyond the free tier), or Perforce/
   Diversion (free tiers for small teams). Recommended: new repo `dilly-gone-mad-ue` with
   LFS; keep it out of the website repo.
5. **Art budget.** Free route (Fab free assets, Quixel Megascans, MetaHuman, Poly Haven,
   your own Blender work) vs buying asset packs (cars, city kits) on Fab. Realistic cars
   are the hardest free asset to find.
6. **Multiplayer.** Recommended: single-player for 1.0; Unreal's built-in replication for a
   later co-op mode. The existing Rust hub can stay for accounts/leaderboards via HTTP.
7. **Store.** itch.io (free), Steam ($100 per game, Steamworks SDK), Epic Games Store.

---

## 3. Tech mapping

| DGM web feature | Unreal 5 approach |
|---|---|
| Open-world city, chunk streaming | World Partition + Level Instances; PCG framework for street furniture, props, foliage |
| Roads, traffic, pedestrians | ZoneGraph lanes + Mass Entity (MassTraffic/MassCrowd, as in Epic's City Sample) |
| Cars, boats, jet ski | Chaos Vehicles (wheeled); custom buoyancy for boats (Water plugin) |
| Helicopter, stunt plane, jets, gunship | Custom C++ flight model (port the web tuning), Enhanced Input |
| Tank | Chaos Vehicles with track simulation, turret as separate skeletal bone |
| Dilly + peds | MetaHuman (original Dilly design, never a real person's likeness), Motion Matching for locomotion, Control Rig IK |
| Slapstick weapons, explosions, ragdolls | Gameplay Ability System (GAS) for weapons/abilities, Chaos physics + physical animation for ragdolls, Niagara for effects. No gore; blood stays off. |
| Cops, wanted level | Behaviour Trees + EQS, State Tree for pursuit tactics |
| Missions, heist | Data-driven mission graph (Data Assets + State Tree) |
| Interiors (penthouse, shops), mod shop, wardrobe | Streamed sub-levels; customization via material parameters + modular meshes |
| Day/night, weather, rain | Sky Atmosphere + Volumetric Clouds + Ultra Dynamic Sky-style setup; wet-surface material layer |
| Lighting | Lumen GI + reflections, Virtual Shadow Maps, Nanite for buildings/props |
| Radio stations, voiced dialogue | MetaSounds for procedural stations; recorded or licensed VO; subtitles |
| HUD, menus | UMG + Common UI (gamepad + mouse) |
| Trailer | Sequencer + Movie Render Queue (offline-rendered 4K trailer) |
| Saves | SaveGame objects; Steam Cloud later |

Language split: core systems in C++ (vehicles, flight, wanted, missions, save), content and
tuning in Blueprints/Data Assets so non-programmers can iterate.

---

## 4. Phases

Rough durations assume you part-time plus me writing code; double them if art is mostly
hand-made.

### Phase 0: setup (1–2 weeks)
- Install the latest UE 5.x, Visual Studio/Rider, Git LFS.
- Create `dilly-gone-mad-ue` repo, project template (C++), CI build on GitHub Actions
  (Windows runner, packaged nightly build).
- Coding standards, folder layout, naming rules, original-content checklist.
- Connect Remote Control so this session can build and test on your PC.

### Phase 1: vertical slice (6–10 weeks)
One downtown block set at golden hour, playable start to finish:
- Dilly (MetaHuman) walking, running, entering/exiting a car.
- One car with good handling, camera, sound.
- Traffic + pedestrians on a few streets.
- Cops + 1–3 star wanted level, one slapstick weapon.
- One short mission.
- HUD, pause menu, save/load.
- Lumen/Nanite lighting pass. Target: 60 fps at 1440p on the dev PC.
**Gate:** you play it and decide whether to continue. This is the cheapest point to stop.

### Phase 2: core systems (2–3 months)
Full on-foot + driving + weapons, all ground vehicles, 5-star wanted, mission framework,
radio, wardrobe, mod shop, day/night + weather, interiors.

### Phase 3: air, sea, military (1–2 months)
Helicopter, plane, boats, jet ski, Brinebreaker tank, Dillwing/Brinehog jets, gunship,
airport, Fort Brinewater.

### Phase 4: content build-out (3–5 months)
Remaining districts, missions, bank heist, side activities, ambient life, VO.

### Phase 5: polish and ship (1–2 months)
Performance on min-spec hardware, settings menu (DLSS/FSR/TSR), controller support,
accessibility, crash reporting, store page, Sequencer trailer, code signing, release.

**Total: roughly 9–14 months to 1.0**, with Phase 1 as the go/no-go checkpoint.

---

## 5. Costs

| Item | Cost |
|---|---|
| Unreal Engine | Free until a product earns $1M gross; then 5% royalty above that (check Epic's current EULA before release) |
| Dev PC upgrade (if needed) | $0–2,000 |
| Git LFS storage / bandwidth | ~$5–20/month at this size |
| Asset packs (optional) | $0–500+ |
| Code signing | Windows cert ~$100–400/yr; Apple Developer $99/yr (Mac build only) |
| Steam | $100 per game (recoupable) |
| Voice actors / music licence (optional) | varies |

---

## 6. Risks

- **Scope.** Open-world games are the hardest genre to finish. Mitigation: small 1.0 map,
  Phase 1 gate.
- **Art bottleneck.** Code is the easy part; realistic vehicles and buildings take most of
  the time. Mitigation: Fab/Megascans kits, modular buildings, PCG.
- **I can't see the editor directly.** Mitigation: Remote Control to your PC, automated
  screenshot/test maps, packaged CI builds.
- **IP.** The web game has repeatedly picked up real names (GTA vehicles, SR-71, Top Gun
  references). A sold game gets more scrutiny. Every visible name, logo, vehicle shape and
  song must be original or properly licensed; real aircraft/tank designs need a clearly
  fictional silhouette and name. No real brands, no imitation of another game's logo,
  fonts or map layout.
- **Performance.** Lumen + Nanite + Mass crowds is heavy. Mitigation: scalability settings
  from day one, test on a mid-range GPU monthly.

---

## 7. Immediate next steps

1. You answer the decisions in section 2 (scope, hardware, repo, budget, store).
2. I write the Phase 0 kit: repo layout, `.gitattributes` for LFS, C++ module skeleton
   (vehicle, flight, wanted, mission), CI workflow, coding/IP checklist.
3. You install Unreal and open the project; connect Remote Control.
4. Start the vertical slice.
