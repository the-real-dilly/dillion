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
- **Units:** metres. **Axes:** +Y up. Game altitude is `alt = 5100 + y` (base camp at y=0, summit at y=3440). **Yaw:** radians, 0 = facing −Z.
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
