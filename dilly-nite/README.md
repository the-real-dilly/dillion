# DILLY NITE — developer notes

An original build-and-fight battle royale for the Dilly Gaming site: zero-build Three.js ES modules (no bundler), same conventions as `last-zone/` (importmap, `?q=low`, `window.DN` test API, Playwright E2E with SwiftShader).

Originality rule: this is our own game, not a recreation of any existing one. Use only our names (Brine Blimp, Golden Jar, Last Dill Standing, the POI / heal / cosmetic names in `data.js`), our own layouts and our own look. Some internal ids (`tilted`, `llama`, `chug`, `jumpFromBus`…) are legacy code identifiers only and never shown to players.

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
- `world.js`: `buildWorld(seed)`, `terrainH(W,x,z)`, `groundAt(W,x,z,py)` (must include built ramps/floors), `surfaceAt`, `poiAt`, `raycastWorld(W,ox,oy,oz,dx,dy,dz,maxD,opts)` (terrain, building boxes, living `W.props`, `W.builds`), `buildKey`, `computeBuildSlot(p,piece,rot,gyOff=0)` (`gyOff=-1`: one storey down, the hillside fallback), `placeBuild(W,p,piece,rot,slotOverride?)`, `damageBuild`, `editBuildWall(W,b,mode=null)` (sets `b.editMode` 0 Solid / 1 Door / 2 Window / 3 Arch, `null` cycles; `b.editDoor` mirrors mode 1 for old callers; bumps `b.version`/`W.version`), `EDIT_NAMES`, `collideWorld`. `raycastWorld` opts: `onlyBuilds`, `ignoreBuilds`, `solidWalls` (edited walls count as whole panels; used for edit/repair targeting). World data: `W.buildings`, `W.boxes`, `W.props` (~2050: pine/oak/maple/boulder/car/crate/fence/haybale/barrel/lamp/bench, `hp,yield,weakOff,destroyed`), `W.chests` (~196), `W.llamas` (3), `W.lootSpots` (~527), `W.launchPads` (8), `W.builds` Map.
- `mapgen.js` (new): terrain features (mountains, hills, rivers, coast cliffs/beaches, quarry), 10 m A* road network, bridges, signs, ~15 landmarks (`W.landmarks`), town extras and scenery; fills `W.roads`, `W.bridges`, `W.signs`, `W.rivers`, `W.deco`, `W.wires`, `W.paint`, `W.fields` (~100 buildings in total). `detail.js` (new): ground-paint texture, sign atlas and landmark meshes for render.js.
- `sim.js`: `DT=1/60`, `emptyInput()`, `createMatch(W,opts)`, `addPlayer`, `step(M,dt)`, `thankBusDriver`, `jumpFromBus`, `openChest`, `openLlama`, `claimSupplyDrop`, `swingPickaxe`, `tryPlaceBuild`, `tryEditBuild(M,p,b?,mode?)`, `targetBuild`, `repairBuild(M,p,b?)`, `repairCost(b)`, `aimVec`, `aimTrace`, `useConsumable`, `bestInteract`, `triggerEmote`, `spawnSupplyDrop`, `forceVictory`, `advanceStormTo`, `curSlotItem`. Match `M`: `{W,seed,rng,t,mode,bus,storm,players,items,crates,llamas,supplyDrops,rockets,events,feed,nextId,alive,over,winner,stats}`. Player states `bus|fall|glide|ground|dead`; 6-slot hotbar (slot 0 pickaxe); mats `{wood,brick,metal}`; shield-then-hp damage; **storm bypasses shield**. Movement fields: `stamina` (0-100), `tacSprint`, `sliding`, `mantleT`, `coyoteT`, `jumpBufT`, `fsaReady`; input may carry the camera crosshair point (`aimOn, aimX, aimY, aimZ`) that `aimVec` aims shots / edits at. Events added by the upstream merge: `edit {editMode, editName}`, `repair`, `siphon {hpGain, shGain, matsGain}`, `slide`, `mantle`, `jump`.
- `bots.js`: `initBots(M,count)`, `updateBots(M,dt)`.
- `render.js`: `R`, `createRenderer(canvas,quality)`, `buildIslandScene(W)`, `updateStormMesh`, `updateEnvironment`, `syncWorldProps`, `syncBuildMeshes` (rebuild on `b.version` change; instanced buckets keyed by piece, material and edit mode; meshes from `actors.js` `makeBuildMesh(piece,mat,editMode)`), `spawnFX`, `updateFX`, `renderFrame`, `disposeWorldScene`.
- `main.js`: game loop, input (kb/mouse/gamepad/touch), lobby scene, career in localStorage `dillion:dillynite`, exposes `window.DN_G`, `DN_R`, `DN` (`state, play, title, jumpBus, thankDriver, teleport, look, input, give, giveMats, buildMode, placeBuild, editWall(mode?), repairBuild, harvest, openNearestChest, emote, spawnSupplyDrop, step, advance, god, forceVictory, spawnBotsNear, mapOpen, aimFix, cam, prof`). `window.DN_HOLD_RAF = true` before load stops the RAF loop so tests can step with `DN.frame`.
- **Imports are version-stamped**: every relative module import (`./sim.js?v=…`) and the `main.js` script tag carry the same `?v=` stamp, otherwise the browser loads a module twice. `scripts/stamp.py` rewrites the stamps in `dilly-nite.html` and `dilly-nite/*.js` (the Pages workflow runs it with the commit SHA). New modules must import with a `?v=` stamp too.

## Gameplay
1. **Brine Blimp**: flies a seeded line over the island at y≈235, 46 m/s; players start aboard, `Space` jumps, `B` salutes the pilot (killfeed), auto-eject at the end.
2. **Skydive/Glider**: W dives; glider auto-deploys <55 m AGL; Space toggles above that; landing -> ground.
3. **9 POIs** from `data.js` (Highbrine Plaza, Maple Hollow, Glassmere Lake, Rustbelt Yard, Market Mile, Cedar Bend, Harvest Flats, Pepper Ridge, Fryer Junction).
4. **Looting**: floor loot, golden chests, 3 Golden Jars, supply drops, rarity colours/beams, ammo types, 8 weapons incl. rocket launcher, heals (Shield Sip, Shield Flask, Bandages, Med Kit, Brine Juice, Big Dill Keg).
5. **Harvest + build**: pickaxe with weak-point crits; wood/brick/metal; wall/floor/ramp/cone on a 4 m grid, turbo build, wall edits (`G` cycles Solid / Door / Window / Arch), repair (interact on a damaged own build), walkable ramps, structure HP, siphon (+25 hp/shield, +30 of each mat per elimination; 50/50 in Blitz).
6. **Movement**: run / sprint, tactical sprint on a stamina pool, crouch-slide (slide-jump keeps momentum), ledge mantle, coyote time + jump buffer.
7. **Brine Storm**: 6 phases from `STORM_PHASES`, green-teal wall, minimap/map circles.
8. **Extras**: launch pads, emotes, Locker (skins/pickaxes/gliders/emotes; Champion Parasol unlocks on a win), "Last Dill Standing" summary, mobile touch controls.

## Remaining work, in order
1. Cross-check existing files' exports vs contracts; fix mismatches.
2. Write `sim.js`, `bots.js` (then Node ESM headless sanity: build world, bus jump, chest, harvest, place wall/ramp & climb, edit door, storm shrink, bot combat).
3. Write `render.js`, `main.js`; verify every DOM id used by `hud.js`/`main.js` exists in `../dilly-nite.html`.
4. Playwright E2E modeled on the M7 script (lobby+locker, bus+thank, glide+land, harvest+chest+shield, build+ramp climb+edit, combat+storm+victory, mobile). Screenshots to inspect visually. Save a 1280x720 shot as `img/dilly-nite.png`.
5. Hub: add card to `app.js`, link in `index.html` drawer, add `dilly-nite.html` to `scripts/stamp.py`; run `python3 scripts/stamp.py`.
6. `git fetch` and check for upstream changes before pushing; never force-push.
