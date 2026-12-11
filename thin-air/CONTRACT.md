# THIN AIR — shared contract (core / art helpers)

THIN AIR is Dilly Gaming's flagship game: a 3D climbing game in which a rope team climbs a fictional giant, **the Brinehorn (8,540 m)**.

**Version 1 is SINGLE PLAYER.** You climb roped to 1–3 AI teammates (choose 0–3; the default is 2). Build the sim so it holds an array of climbers with per-climber input sources, so online co-op can be added later without a rewrite. Do not build any networking now.

**Look:** low-poly with flat or soft shading, colourful down suits, a steep snowy mountain and a deep dark-blue sky. The sea of clouds sits below the climbers and stars show near the summit.

**Theme:** the higher the team climbs, the less oxygen they have and the more each player's brain lies to them. Hallucinations appear that only the player sees. The AI teammates don't react to them, which is a hint that they aren't real. When one climber slips, the rope drags the others, so the team must self-arrest together.

**Originality (hard rules):**
- Never use the name "Death Zone", K2 or any real mountain, real brands, real people, or real route/feature names. "Bottleneck", "Hillary Step" and "Abruzzi" are examples of names you must not use.
- Never copy the reel's yeti-on-a-yellow-couch gag.
- No gore: falls end in a tumble, a snow puff and a "you slid back to camp" screen. No blood and no bodies.
- Only CC0 or self-made assets; credit anything external in `assets/CREDITS.md`. Procedural is preferred.

## Site conventions
- The site is static GitHub Pages with zero build: ES modules plus an importmap `{ "imports": { "three": "./vendor/three.module.js" } }`. three.js is r149. Add-ons live in `vendor/jsm/` (postprocessing, shaders, loaders, utils).
- **Files:**
  - the page is `thin-air.html` at the repo root
  - modules go in `thin-air/*.js`
- **Imports:** module imports use a version query, `./thin-air/x.js?v=20261210164520`. Copy the stamp style and the version.json check snippet from the `<head>` of `dilly-nite.html`. The deploy rewrites these stamps.
- **Backend text:** player-facing text calls the backend "Dilly Cloud".
- **Branches:** commit on your own branch only. Never push, never touch `main`, and never edit another helper's files.

## Ownership
- **core** (branch `ta-core`):
  - `thin-air.html`
  - `thin-air/{main,sim,mountain,terrain,rope,climber,oxygen,hallucinate,ai,net,flow,input,camera,render,util}.js`
  - `thin-air/CONTRACT.md` (copy of this file, kept updated)
  - `thin-air/tests/*`
- **art** (branch `ta-art`):
  - `thin-air/{look,climbers,props,hallucinations,sky,fx,audio,hud}.js`
  - `thin-air/dev-*.html`
Core ships simple placeholder versions of anything art provides, so the game is playable before integration. Mark each integration point with `// INTEGRATION: <module>.<fn>`.

## World units and conventions
- **Units:** metres. **Axes:** +Y up. **Yaw:** radians, 0 = facing −Z.
- **Altitude (core decision, replaces `alt = 5100 + y`):** the vertical scale is compressed. `alt = 5100 + 5·y` (`ALT_SCALE = 5`, base camp y=0, summit y≈688). Horizontal distances are true metres. Always use `M.altOf(y)` / `M.yOfAlt(alt)`; never hard-code the factor.
- **The mountain:** the core owns the heightfield and surfaces in `mountain.js`.
  - It provides `M.height(x,z)`, `M.normal(x,z)`, `M.surface(x,z)`, and `M.route` (an ordered list of waypoints).
  - Surface types: `'snow' | 'ice' | 'rock' | 'crevasse' | 'cornice'`.
  - It also provides `M.camps[]`, `M.features[]` (ladders, fixed ropes, anchors, seracs), and `M.sections[]`.
- **Sections:**

  | # | Section | Height (m) |
  |---|---|---|
  | 1 | Base Camp | 5,100 |
  | 2 | The Shattered Icefall (crevasses, ladders) | to Camp I, 5,900 |
  | 3 | The Ink Couloir (steep ice and rock, fixed ropes) | to Camp II, 6,700 |
  | 4 | The Windback Shoulder (gusts, cornices) | to Camp III, 7,500 |
  | 5 | The Serac Gate (overhanging ice, falling-ice timing) | to Camp IV, 8,000 |
  | 6 | The Summit Ridge (knife edge, the worst hypoxia) | to the summit, 8,540 |

  Core may tune the heights.

## Climber state (core writes, art reads), one object per climber
```js
{ id, name, isLocal, isBot, look: { suit:0xRRGGBB, accent:0x.., helmet:0x.., pack:0x.., pattern:0..3 },
  x,y,z, yaw, vx,vy,vz, speed,
  mode: 'walk'|'climb'|'ladder'|'fall'|'arrest'|'brace'|'down'|'rest'|'summit'|'emote',
  grounded, slope, surface,
  axeL, axeR,            // 0 = holstered/idle, 0..1 swing phase, 2 = planted in ice
  stepPhase,             // 0..1 walk/climb cycle
  hands: {L:[x,y,z]|null, R:[x,y,z]|null}, feet: {L:[..]|null, R:[..]|null}, // optional IK targets on the wall
  o2, o2Flow,            // 0..1 tank, 0..1 regulator flow
  hypoxia,               // 0..1 (drives fx/audio/hallucinations)
  stamina,               // 0..1
  ropeTension,           // 0..1 at this climber's tie-in
  slipping,              // bool: feet losing grip, about to fall
  breath,                // 0..1 breathing phase (for mask fog/audio)
  emote: null|'wave'|'point'|'summit'|'shrug',
  ping: null|{kind,x,y,z} }
```

## Rope
- The rope runs as one polyline through all climbers in order.
- Core exposes `rope.points` (Float32Array xyz), `rope.segments`, and per-segment tension 0..1.
- Art renders it with `makeRope(opts)` and `updateRope(obj, points, count, tension)`. Colour shifts with tension, and the rope sags when slack.

## Art module APIs (art implements; core calls)
- **look.js:**
  - `PALETTE`
  - `SUIT_PRESETS[]`: 12+ colourful original suit combos with fictional climber names
  - `makeSnowMaterial()`, `makeRockMaterial()`, `makeIceMaterial()`. Each is a three material that may read the vertex attributes `aSurf` (float surface id) and `aSlope`.
  - `makeTerrainMaterial()`: one material that blends snow, rock and ice by `aSurf` and `aSlope`, with snow sparkle and flat low-poly facets.
- **climbers.js:**
  - `makeClimber(look, opts)` returns an Object3D. Opts: `{ local, lod }`.
  - `updateClimber(obj, state, dt, camDist)` poses the whole body from the state above: walk and climb cycles, axe swings, fall tumble, arrest pose, ladder, summit emote, breath puffs, an O2 mask and goggles.
  - `disposeClimber(obj)`.
  - Shared gear: helmet, goggles, O2 mask and hose, backpack with O2 bottle, harness, crampons, two ice axes.
- **props.js:**
  - `makeProp(kind, opts)` returns an Object3D. Kinds: `'tent'`, `'pennants'` (a colourful line of pennants), `'o2-cache'`, `'ladder'` (opts.len), `'anchor'`, `'fixed-rope'` (opts.points), `'summit-cairn'`, `'camp-lamp'`, `'crate'`, `'stove'`, `'flagpole'` (summit flag in Dilly colours), `'rock'`, `'serac'`.
- **hallucinations.js:**
  - `HALLUCINATIONS`: an array of `{ id, kind:'gag'|'trap'|'lure'|'voice', minHypoxia, scale, sound, desc }`.
  - `makeHallucination(id, opts)` returns an Object3D. It has an optional `.userData.update(dt, t, viewerPos)` and should shimmer or fade in and out at its edges.
  - Ship 16+ original entries. Examples:
    - a giant pickle lounging in a deckchair under a beach umbrella with a cocoa mug
    - a ringing red phone box
    - a steaming hot-dog cart with no vendor
    - an inflatable flamingo pool float
    - a grand piano playing itself
    - a granny knitting in a rocking chair who waves
    - a vending machine selling "AIR"
    - a glowing arcade cabinet
    - a snowman DJ booth with lights
    - a penguin waiter with a tray
    - a lighthouse in the snow
    - a sunlit picnic blanket
    - a goldfish bowl floating at head height
    - a camel
    - a front door standing alone, ajar with warm light behind it
  - Gameplay lures and traps:
    - a phantom teammate waving from a ledge off-route
    - a fake ladder over a crevasse
    - a fake fixed rope
    - a fake O2 cache
    - a false summit flag
    - fake camp tent lights
- **sky.js:** `createSky(scene, renderer)` returns `{ update(dt, {alt, time, storm, wind, camPos}), setWeather(w) }`. It draws:
  - a dark blue gradient that gets darker and shows stars with altitude
  - a low sun with a gentle glare
  - a sea of clouds far below
  - distant low-poly peaks on the horizon
  - fog that matches the sky
- **fx.js:**
  - `createFX(renderer, scene, camera)` returns `{ render(dt), setHypoxia(h, pulse), setWhiteout(w), setFlash(c), resize(w,h) }`. Hypoxia drives a vignette that closes in, edge warp and wobble, a chromatic split, desaturation, a heartbeat-timed pulse and slight double vision. Whiteout is a spindrift fog. It must cost less than 3 ms at 1080p on a mid GPU, with a cheap mode for mobile.
  - `createSnow(scene)` returns `{ update(dt, wind, camPos, intensity) }`.
- **audio.js:** `createAudio({context?})` returns `{ start(), update(dt, listener, world), event(name, data), mute(b), setVolume(v) }`.
  - It is procedural WebAudio: layered wind that rises with altitude and gusts, breathing that speeds up and goes ragged with hypoxia, a heartbeat, crampon crunch on snow versus scrape on ice, axe thunks, rope creak and snap-taut, slip scrape, tumble whoosh, arrest scrape, distant avalanche rumble, falling-ice crack, O2 hiss, camp-reached sting, a summit fanfare, a ping blip, and sparse ambient music.
  - Hallucination sounds are spatial and heard only by the viewer: a phone ring, piano, a DJ beat, granny humming, distant voices calling the player's name.
  - Hypoxia muffles everything with a low-pass filter.
  - Events: `step{surface}`, `axe`, `slip`, `fall`, `arrest`, `ropeTaut{amount}`, `gust{amount}`, `avalanche{dist}`, `icefall{pos}`, `o2{on}`, `camp`, `summit`, `ping`, `hallucination{id,pos,on}`, `ui{kind}`.
- **hud.js:** `createHud(root)` returns `{ update(h, dt), show(screen, data), hide(screen), toast(text, kind), setLayout(mobile) }`. The fields of `h`:
  - `alt`, `o2` (the true value), `o2Shown` (what the gauge shows, which may lie when hypoxia is high), `o2Flow`, `stamina`, `hypoxia`
  - `team[{id,name,color,alt,o2,status,dist,isLocal}]`
  - `ropeTension`, `section`, `nextCamp{name,alt,dist}`, `objective`
  - `pings[{sx,sy,kind,who}]`, `prompts[{key,text}]`, `warnings[]`, `timer`
- **Screens:** `'title'`, `'setup'` (suit picker, team size 0–3, difficulty, start section), `'pause'`, `'camp'`, `'fell'`, `'summit'` (stats), `'settings'`. The style is clean, high-contrast and readable on snow, with an original logo wordmark "THIN AIR".

## Later (not now)
Online co-op through a Dilly Cloud room relay. Keep the climbers-array design and the per-climber input sources so it can be added later. Do not build it now.


---

## Core implementation notes (ta-core keeps this section current)

### Mountain numbers (`mountain.js`, seedless, ~0.9 s to build in Node)
| Camp | alt (m) | y | route s (m) |
|---|---|---|---|
| Base Camp | 5,100 | 0 | 0 |
| Camp I | 5,900 | 160 | 482 |
| Camp II | 6,700 | 320 | 751 |
| Camp III | 7,500 | 480 | 1,118 |
| Camp IV | 8,000 | 580 | 1,330 |
| Summit | 8,540 | 688 | 1,577 |

Sections (`M.sections[i]`: `{idx,id,name,blurb,s0,s1,fromCamp,toCamp,alt0,alt1}`): 0 `icefall` The Shattered Icefall (482 m of route), 1 `couloir` The Ink Couloir (269 m), 2 `shoulder` The Windback Shoulder (367 m), 3 `serac` The Serac Gate (212 m), 4 `ridge` The Summit Ridge (247 m). The Base Camp row of the table above is section 0's start, not a section. The ridge rock step is called "the Broken Tooth".
- Heightfield: 4 m grid, `M.grid = {x0:-1400, z0:-1200, cell:4, nx:701, nz:751}`, `M.H` Float32 heights, `M.S` Uint8 surface ids. `M.height(x,z)` interpolates the triangles with the (0,0)-(1,1) diagonal, exactly like the terrain mesh. Heights run from −702 (far below, hidden by the cloud sea) to 688.
- Surface ids: `0 snow, 1 ice, 2 rock, 3 crevasse, 4 cornice` (`SURF`, `SURF_NAMES`). The terrain mesh writes `aSurf` (float id) and `aSlope` (0..1 = slope/90°) per vertex, flat-shaded and non-indexed. **Crevasse cells:** core draws the slot itself (stencil hole, see Rendering), so `makeTerrainMaterial` should shade `aSurf == 3` as snow (at most a faint blue tint); a dark tint shows the 4 m grid around the slot.
- Features: `M.route` (samples `{x,y,z,s,tx,tz,rx,rz,w,prof,surf,grade,sec}`; `rx,rz` = right/leeward), `M.routeAt(s)`, `M.routeQuery(x,z)`, `M.ladders[{a,b,len,crevasse,s0,s1}]` (2), `M.fixedRopes[{id,points,anchors,s0,s1}]` (3), `M.anchors` (19), `M.caches` (4 O2 caches), `M.crevasses[{id,x,z,ax,az,len,width,depth,hidden,s}]` (33; 7 hidden snow bridges), `M.seracs` (44), `M.cornices[{points:[{crest,lip,s}]}]`, `M.campProps[campIdx][{kind,x,y,z,yaw,...}]`, `M.features` (flat list), `M.zones` (slough, icefall, gust, cornice).

### Files
- `thin-air/placeholders.js` exports `look, climbers, props, hallucinations, sky, fx, audio` (same names/signatures as the art modules). `thin-air/placeholders-hud.js` exports `createHud`.
- **Integration:** in `main.js`, replace e.g. `const look = PH.look; // INTEGRATION: look...` with `import * as look from "./look.js?v=20261210164520";` (same for climbers, props, hallucinations, sky, fx, audio) and swap the `createHud` import to `./hud.js`. Every call site is marked `// INTEGRATION: <module>.<fn>` (main.js, render.js).

### Climber state: core extras beyond the contract object
`idx` (rope order, 0 = lead), `gait: 'walk'|'kick'|'front'` (`mode 'climb'` = kick or front), `flowSet` (0..4 regulator setting; `o2Flow = flowSet/4`), `bottles` (spares), `o2Shown` (the lying gauge value), `clip` (null or `{fr,k}` fixed-rope clip), `brace` (bool), `ladder` (`{L, t, bal -1..1}` while on a ladder), `fall` (`{kind:'slide'|'drop', t, speed, spin}`), `down` (`{kind:'hang'|'knock'|'clip', t}`), `busy`/`busyKind` (e.g. re-clipping), `hauling`, `exertion`, `slipRisk` (0..1), `routeS`. `ping` is `{kind,x,y,z,t}` where kind is `nothing` (a hallucination), `spot`, `ladder`, `anchor`, `cache`, `camp`, `teammate`, `serac`, `crevasse`.
Pose hints for art: `mode 'down'` with `down.kind 'hang'` = hanging on the rope in a crevasse or below a lip; `'knock'` = knocked flat (gust, ice, stumble); `'clip'` = held by the fixed rope.

### Rope (`rope.js`)
`sim.rope = { n, seg:8, sub:4, count, segments, points: Float32Array(count*3), tension: Float32Array(segments) 0..1, nodeTension: Float32Array(count), length: Float32Array(segments), maxStretch, curStretch, energy }`. Nodes = `segments*sub + 1`; node `k*sub` is pinned to climber `k`'s harness. Core calls `climbers.makeRope({ maxSegments: rope.count, color })` once per team and `climbers.updateRope(obj, rope.points, rope.count, rope.tension, rope.nodeTension)` every frame (5th argument is extra and optional). Solo (team 0) has no rope object.

### Rendering (`render.js`) conventions art should know
- Static props are **batched** by core into merged meshes per material and 300 m tile, which cuts draw calls from ~500 to ~250. Keep prop materials opaque and shared per look. Objects that contain lights, transparent materials, ShaderMaterials, instanced meshes or `userData.noBatch = true` are kept as separate objects.
- `makeProp` conventions: `ladder` is centred on its origin, runs along local **+Z**, and has length `opts.len` (core orients it with `lookAt(b)`). `fixed-rope` `opts.points` are in **world** coordinates (core adds the object at the origin). `pennants` `opts.a = [0,0,0]`, `opts.b = [dx,dy,dz]` local. `tent` `opts.variant` is 0..4 and `opts.glow`. Core adds one warm PointLight per camp and passes `camp-lamp` `opts.light = false`. `serac` takes `opts.size` and `opts.overhang`. Core toggles `o2-cache` visibility when a cache is taken.
- Crevasses: core draws each visible crevasse as a stencil mask plus slot walls (renderOrder −5/−4, terrain is −8), so climbers that fall in stay visible inside the slot. Hidden bridges show only a faint sag strip. Once a bridge is revealed, wands mark it, and once it collapses it becomes a slot.
- Core also draws route wands (instanced), the cornice overhang lip, ping beacons, falling-ice shadows and chunks, and snow puffs (one Points pool). Art may restyle any of these later through core.
- The WebGL renderer is created with `stencil: true`. `fx.render(dt)` must call `renderer.render(scene, camera)` (or composite) itself. Core calls `renderer.info.reset()` before it (`autoReset = false`) so `TA.renderInfo()` reports one frame.

### Art call details (what core passes)
- `climbers.makeClimber(look, { local, lod: 0 })`, `updateClimber(obj, climberState, dt, camDist)`. Core hides the local climber in first person (`obj.visible = false`).
- `hallucinations.makeHallucination(id, opts)` with `opts = { scale, len (fake-ladder), points (fake-fixed-rope, LOCAL to the instance origin) }`. Core sets `position`, `rotation.y`, and **`obj.userData.alpha` (0..1 fade) every frame before calling `obj.userData.update(dt, t, viewerPos)`; update must apply alpha to its materials.** Core sets `visible = false` when alpha < 0.01. A fake ladder is wrapped by core and oriented like a real ladder. `kind: 'voice'` entries never get a mesh (audio only).
- Trap behaviour is chosen by id keywords (`trapKind`): `ladder`, `fixed-rope`/`rope`, `o2-cache`/`cache`, `summit-flag`/`flag`, `tent`, `teammate`/`phantom`, `voice`. Anything else is a harmless gag, so art ids should keep these words for the 6 traps and lures.
- `sky.update(dt, { alt, time /*clock seconds of day*/, storm, wind, camPos, night /*0..1*/, sunElev /*deg*/, sunDir /*[x,y,z]*/, whiteout })`. If `sky.horizon` (a THREE.Color) exists, core copies it into fog and background colour every frame.
- `fx.setHypoxia(h, pulse)` with h already scaled by the "Hypoxia effects" setting; `fx.setWhiteout(w)` (storm on the ridge, slough, gusts); `fx.setFlash(0xffffff)` on catches.
- `snow.update(dt, windDirXZ, camPos, intensity 0..1)`.
- `audio.update(dt, camera, { wind, hypoxia, breath, alt, storm })`. Events core emits: `step{surface}` (local only), `axe`, `slip`, `fall`, `arrest`, `ropeTaut{amount}`, `gust{amount}` (also a quieter one at the tell), `avalanche{dist}`, `icefall{pos, tell?}`, `o2{on}`, `camp`, `summit`, `ping`, `hallucination{id,pos,on}`, `ui{kind}`.

### HUD (`hud.update(h, dt)`) extra fields
`flowSet` (0..4), `bottles`, `progress` (0..1 through the section), `section{idx,id,name}`, `mode`, `gait`, `slipRisk`, `slipping`, `balance` (ladder −1..1 or null), `rhythm{since,target,window,last:'good'|'rushed'|'late'|'auto'|null,combo}` (kick-step meter), `axes{L,R}` (front-pointing), `clip`, `busy{kind,left}`, `falling{t,window,braced}` (brace window after a "Falling!" call), `storm`, `night`, `whiteout`, `difficulty`, `prompts[{key,text,urgent}]`, `pings[{sx,sy,kind,who,label}]` (screen px, computed by core), `timer{clock,turnaround,late,elapsed,total}`.
Optional hud methods core uses if present: `callout({name,text,color,kind,isLocal})` (teammate radio lines, else core falls back to `toast`), `clearFeed()`, `showPlay(on)`.
Screens: every `show(screen, data)` gets `data.onAction(action, payload)`; buttons use `data-act`.
- `title{best,summits,unlocked}` → `play|settings`
- `setup{cfg,suits,sections[{idx,name,camp,alt,locked}],onChange(cfg)}` → `start(cfg)|back`
- `pause` → `resume|settings|restart|quit`
- `settings{settings,onChange(k,v)}` → `back`
- `camp{camp,next,time,stats,team}` → `continue|quit`
- `fell{camp,reason}` → `retry|quit`
- `summit{stats,cfg,best,sectionNames}` → `again|title`

### Sim API (`sim.js`, DOM-free)
`createSim({ M, section, team 0..3, position 'lead'|'middle'|'last'|index, difficulty 'easy'|'normal'|'fever', seed, suit, suits, halluList, hypoFx, autopilot })`. Then `sim.step(dt, input)` with input `{ mx, mz (world move), ax, ay (raw axes), stepL, stepR, brace, jump, haul, clip, give, flowSet, flowDelta }`, plus `sim.ping(origin, dir)`, `sim.hudData()`, `sim.state()`, and `drain(sim)` → `{events, callouts, toasts}`. `sim.phase` is `'climb'|'slide'|'fell'|'camp'|'summit'`. `sim.climbers[]` gives one input source per climber (bots use `ai.think`), ready for co-op. `sim.local.director` holds the local player's hallucinations, which never reach the AI. `sim.view = {pos, dir}` is the camera, used for hallucination framing.

### Test API (`window.TA`)
`ready, start({section, team, difficulty, seed, position, suit, autopilot}), frame(dt=1/60, n=1)` (works with `window.TA_HOLD_RAF = true`), `state()`, `teleport(sectionIdOrIndexOr{x,y,z})`, `teleportS(routeS)`, `setO2(v)`, `setHypoxia(v)` (pass −1 to release), `forceSlip(id?)`, `forceHallucination(id, near?)`, `ping(target?)`, `brace(on)`, `autopilot(on)`, `completeSection()`, `renderInfo()`, `setQuality(q)`, `pause(on)`, `screen()`, `clearSave()`.
