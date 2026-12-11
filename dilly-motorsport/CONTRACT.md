# Dilly Motorsport module contract

Core (dms-core): `tracks.js`, `physics.js`, `ai.js`, `race.js`, `util.js`, `trackmesh.js`, `render.js`, `main.js`, `../dilly-motorsport.html`.
Art/audio/HUD (dms-art): `cars.js` (+ `liveries.js`), `audio.js`, `hud.js`. `main.js` loads those three with a dynamic
`import()` and falls back to built-in placeholders when a file is missing (`// INTEGRATION:` in `main.js`).

## Coordinates

three.js world: +Y up, metres. `yaw = 0` faces +Z; forward = `(sin yaw, 0, cos yaw)`; the car's right = `(-cos yaw, 0, sin yaw)`
(so with yaw 0 the right-hand side is **-X**). Track lateral offset `lat` is positive to the right of the driving direction.

## Car state (owned by `physics.js`, one object per car)

| field | meaning |
|---|---|
| `id`, `series` (`"formula"` \| `"stock"`; pace car: `isPace = true`, `series = "pace"`), `liveryId` (int) | identity |
| `x, y, z` | ground point under the car centre |
| `yaw, pitch, roll` | radians. Apply as `mesh.rotation.set(pitch, yaw, roll)` with `rotation.order = "YXZ"`. **pitch + = nose down, roll + = right side down** (three.js convention) |
| `speed` (m/s), `rpm`, `maxRpm`, `gear` (-1 R, 0 N, 1..n) | motion |
| `throttle, brake` 0..1, `steer` -1..1 (right +), `steerAngle` (front wheel angle, rad, right +) | driver / chassis |
| `wheelSpin[4]` (accumulated rad, + = rolling forward), `susp[4]` (m, + = compressed, 0 = static ride height), `slip[4]` 0..1, `surface[4]` (`asphalt` `kerb` `grass` `gravel` `apron`) | per wheel, order FL, FR, RL, RR (FL is the car's left = +X at yaw 0) |
| `damage` 0..1, `boost` (overtake boost active), `drafting` 0..1, `inPit`, `retired`, `hidden`, `driverName`, `number` | race status |

Extra fields the core also provides: `vx, vy, vz` (world velocity), `vf, vr` (forward / right speed), `fuel`, `fuelMax`,
`tyreWear[4]`, `tyreTemp[4]`, `boostAvail`, `boostEnergy`, `inPitLane`, `isPlayer`, `rd` (race data: laps, best lap, pit state ...).

### Note for `cars.js` (as of dms-art `bbddb50`)

`cars.js` documents its own pose as "pitch + = nose up, roll + = right side down" with "+X = the car's right", applies
`rotation.set(-pitch, yaw, -roll)`, steers the front pivots by `+steerAngle` and puts wheel 0 (FL) at -X. In three.js with
+Z forward, -X is physically the car's *right*, so its frame is a mirror image of the physics frame. `render.js` hands
`updateCarMesh` a *view* object (`fillView`): `pitch`, `roll`, `steer`, `steerAngle` negated and the wheel arrays mirrored
(`[FR, FL, RR, RL]`); after its own negation the mesh ends up with exactly the physics pose, so the result on screen is
correct. If `cars.js` moves to the canonical convention above, drop `fillView` / `SWAP` in `render.js`.
Cockpit / hood eye points (`mesh.userData.cam`) are in the mesh's local frame and are used as-is, so the stock eye sits
behind the interior's steering wheel. A side effect of the mirror: the stock driver (interior at local -X) sits on the
physical right; moving the interior and `cam.cockpit` to +X would seat him on the left.

## `cars.js`

- `makeCarMesh(series, liveryId, opts) -> THREE.Group` (`opts.number`, `opts.driverName`, `opts.cockpit`). Origin = ground centre
  under the car, +Z forward, wheels pivot internally. Pace car: `makeCarMesh("stock", 0, { number: 0 })`, `render.js` adds the light bar.
- `updateCarMesh(mesh, car, dt, camDist) -> effects[]` (sets position/rotation itself), optional `createEffects(scene)` ->
  `{ emit(effects), update(dt), setViewportHeight(h) }`, optional `setCockpitVisible(mesh, on)`; camera points in
  `mesh.userData.cam` (`cockpit`, `hood`, `chase`, `tv`).

## `audio.js`

`createAudio() -> { start(), setListener(car, cam), update(cars, dt, cam), event(type, data), mute(on) }`.
Events sent by `main.js`: `gearUp`, `gearDown` (player only), `collision {intensity}`, `kerb {intensity}`,
`pitLimiter {on}`, `flagGreen`, `flagYellow`, `flagChequered`, `countdown {n}` (lights lit) and `countdown {go: true}`.

## `hud.js`

`createHud(rootEl) -> { update(raceState, playerCar, dt), show(name, data), hide(name) }` (`show("results", rows)` at the end).
`raceState` (from `race.js` `raceState(R)`):

```
session "race"|"practice"|"quali", phase "formation"|"grid"|"green"|"chequered"|"finished", series, track, trackName,
lap, totalLaps, position, fieldSize,
standings [{ id, driverName, number, gapS, lastLapS, bestLapS, inPit, retired, lapsDown, isPlayer, liveryId, finished, penaltyS }],
flag "green"|"yellow"|"chequered"|"none" ("none" during pace laps), countdown (s to lights out on the grid), lights (0..5),
lapTimeS, bestLapS, lastLapS, deltaS (vs own best, null if none), sectors { cur, last[3], best[3] },
fuel 0..1, fuelLaps, tyreWear[4] 0..1, tyreTemp[4], damage,
boostZones { zones: [{start, end, detect}], available, active, eligible, energy },
trackMap { points: [[x, z]...], cars: [{ id, x, z, isPlayer, isPace? }] },
caution { phase, reason, count } | null, pit { state, request, serviceT, serviceTotal, limiter, limit, stops },
penaltyS, warnings, lapValid, messages [{t, text, car}], finished, results, speedKmh, gear, rpm, maxRpm, drafting
```

## Test API (`window.DMS`, see `main.js`)

`start(cfg)`, `state()`, `race`, `player()`, `advance(sec)` (simulate + render once), `step(n)` (simulate only), `frame(dt)`,
`teleport(s, lat, v)`, `setInput({steer, throttle, brake, ...} | null)`, `camera(mode)`, `setPlayerAI(on)`, `pit(on)`,
`pause(on)`, `menu(name)`, `quality(q)`, `stats()` (draw calls, triangles, geometries, textures of the last frame), `ready`,
`modules`. Set `window.DMS_HOLD_RAF = true` before load to stop the rAF loop (manual stepping); `DMS_PRESERVE = true`
keeps the drawing buffer for screenshots.

## Race control notes (`race.js`)

- Stock cautions (ovals only): `wait` (field eases to 1.35x pace speed) -> `lead` (pace car leaves pit exit when the leader
  is min(220 m, 0.12 L) to min(900 m, 0.35 L) short of it, single file by physical order, pits open) -> `oneToGo` (double file, free pass, pace car peels
  off) -> green. Caution laps count from when the pace car has the leader; the restart waits until the line has closed up
  (every car within 140 m of its slot) or one extra lap. Road and street courses use local yellows only.
- Pit lane: `T.pit` `sIn < sWallA ... sWallB < sOut` (wrap-aware); `pitLaneLat` and the AI use forward distances, so a lane
  may span more than half a lap (Gherkin Bowl). AI cars slow to 1.15x the limit before the entry road peels off.
- AI ovals: for 20 s after a green flag the pack keeps longer gaps and does not bump-draft, so restarts do not accordion.

## Touch layout (`dilly-motorsport.html`)

`main.js` adds `body.dms-touch` on coarse-pointer devices. The page CSS then moves `hud.js` panels out of the thumb zones
(minimap and speed panel up from the bottom, status panel up the right side, pills hidden) and, in portrait, shrinks the pads,
moves pause/camera to the left edge and widens `.dms-info`. If `hud.js` renames `.dms-map`, `.dms-stat`, `.dms-speed`,
`.dms-info` or `.dms-times`, update those overrides too. Toasts go through `hud.toast` when the HUD is loaded.
