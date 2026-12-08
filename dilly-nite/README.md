# DILLY NITE — handoff for Claude (WORK IN PROGRESS, NOT YET PLAYABLE)

User request: "Build a Fortnite clone called Dilly Nite, as close as possible to the original Fortnite with the battle bus and everything." Target: OG Chapter 1 Battle Royale, zero-build Three.js ES modules (no bundler), same conventions as `last-zone/` (importmap, `?q=low`, `window.DN` test API, Playwright E2E with `HOLD_RAF` + SwiftShader).

## Status (as of this commit)
| File | State |
|---|---|
| `util.js`, `data.js` | DONE, `node --check` OK. Source of truth for constants/APIs (weapons, heals, mats, POIs, storm phases, skins/pickaxes/gliders/emotes, `LOADOUT_DEFAULT`). |
| `world.js` | WRITTEN by a subagent, syntax OK, **not tested**. Verify it exports everything below. |
| `actors.js`, `audio.js` | WRITTEN by subagent, syntax OK, **not tested in browser**. |
| `hud.js`, `../dilly-nite.html` | WRITTEN by subagent, syntax OK, **DOM IDs not cross-checked**. |
| `sim.js`, `bots.js`, `render.js`, `main.js` | **MISSING** (subagents ran out of quota). Must be written. |
| Hub integration (`index.html`, `app.js`, `scripts/stamp.py`) | NOT done. Do last, after it plays. |

First step: `ls dilly-nite/`, `for f in dilly-nite/*.js; do node --check $f; done`, and `grep -n "^export" dilly-nite/*.js` to see what really exists. Reconcile against the contracts below (modules import each other by these names).

## Module contracts
- `world.js`: `buildWorld(seed)`, `terrainH(W,x,z)`, `groundAt(W,x,z,py)` (must include built ramps/floors), `surfaceAt`, `poiAt`, `raycastWorld(W,ox,oy,oz,dx,dy,dz,maxD,opts)` (terrain, building boxes, living `W.props`, `W.builds`), `buildKey`, `computeBuildSlot(p,piece,rot)`, `placeBuild`, `damageBuild`, `editBuildWall` (toggles `b.editDoor`, bumps `b.version`/`W.version`), `collideWorld`. World data: `W.buildings`, `W.boxes`, `W.props` (trees/boulders/cars, `hp,yield,weakOff,destroyed`), `W.chests` (85+), `W.llamas` (3), `W.lootSpots` (260+), `W.launchPads` (8), `W.builds` Map.
- `sim.js`: `DT=1/60`, `emptyInput()`, `createMatch(W,opts)`, `addPlayer`, `step(M,dt)`, `thankBusDriver`, `jumpFromBus`, `openChest`, `openLlama`, `claimSupplyDrop`, `swingPickaxe`, `tryPlaceBuild`, `tryEditBuild`, `useConsumable`, `bestInteract`, `triggerEmote`, `spawnSupplyDrop`, `forceVictory`, `advanceStormTo`, `curSlotItem`. Match `M`: `{W,seed,rng,t,mode,bus,storm,players,items,crates,llamas,supplyDrops,rockets,events,feed,nextId,alive,over,winner,stats}`. Player states `bus|fall|glide|ground|dead`; 6-slot hotbar (slot 0 pickaxe); mats `{wood,brick,metal}`; shield-then-hp damage; **storm bypasses shield**.
- `bots.js`: `initBots(M,count)`, `updateBots(M,dt)`.
- `render.js`: `R`, `createRenderer(canvas,quality)`, `buildIslandScene(W)`, `updateStormMesh`, `updateEnvironment`, `syncWorldProps`, `syncBuildMeshes` (rebuild on `b.version` change), `spawnFX`, `updateFX`, `renderFrame`, `disposeWorldScene`.
- `main.js`: game loop, input (kb/mouse/gamepad/touch), lobby scene, career in localStorage `dillion:dillynite`, exposes `window.DN_G`, `DN_R`, `DN` (`state, play, title, jumpBus, thankDriver, teleport, look, input, give, giveMats, buildMode, placeBuild, editWall, harvest, openNearestChest, emote, spawnSupplyDrop, step, advance, god, forceVictory, spawnBotsNear`).

## Gameplay requirements (OG Fortnite fidelity)
1. **Battle Bus**: flies a seeded diagonal over the island at y≈235, 46 m/s; players start in it, `Space` jumps, `B` thanks the bus driver (killfeed), auto-eject at end. Hot-air-balloon bus mesh.
2. **Skydive/Glider**: W dives; glider auto-deploys <55 m AGL; Space toggles above that; landing -> ground.
3. **9 POIs**: Tilted Towers, Pleasant Park, Loot Lake, Dusty Depot, Retail Row, Salty Springs, Fatal Fields, Tomato Town, Greasy Grove (positions in `data.js`).
4. **Looting**: floor loot, 85+ golden chests, 3 llamas, supply drops (legendary + chug/big pot), rarity colors/beams, ammo types, 8 weapons incl. RPG, heals (mini, big pot, bandage, medkit, slurp, chug).
5. **Harvest + build**: pickaxe with weak-point crits; wood/brick/metal; wall/floor/ramp/cone on 4 m grid, turbo build, mat cycle, ramp rotate, wall edit (doorway), walkable ramps, structure HP, RPG/shotgun build damage.
6. **Storm**: 6 phases from `STORM_PHASES`, purple wall, minimap/map circles.
7. **Extras**: launch pads, emotes, Locker (skins/pickaxes/gliders/emotes; Victory Umbrella unlocks on win), Victory Royale summary, mobile touch controls (390x844, 0px overflow).

## Remaining work, in order
1. Cross-check existing files' exports vs contracts; fix mismatches.
2. Write `sim.js`, `bots.js` (then Node ESM headless sanity: build world, bus jump, chest, harvest, place wall/ramp & climb, edit door, storm shrink, bot combat).
3. Write `render.js`, `main.js`; verify every DOM id used by `hud.js`/`main.js` exists in `../dilly-nite.html`.
4. Playwright E2E modeled on the M7 script (lobby+locker, bus+thank, glide+land, harvest+chest+shield, build+ramp climb+edit, combat+storm+victory, mobile). Screenshots to inspect visually. Save a 1280x720 shot as `img/dilly-nite.png`.
5. Hub: add card to `app.js`, link in `index.html` drawer, add `dilly-nite.html` to `scripts/stamp.py`; run `python3 scripts/stamp.py`.
6. `git fetch` and check for upstream changes before pushing; never force-push.
