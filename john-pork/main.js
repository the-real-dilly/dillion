// THE HUNT FOR JOHN PORK — Main 3D Open-World Engine, 15-Mission State Machine,
// Third-Person Controller, Driving, Flopper Combat, Phone Integration & Save System.

import * as THREE from 'three';
import {
  WORLD_CONFIG, ZONES, NPCS, MISSIONS, CLUES, FLOPPERS, OUTFITS, ACHIEVEMENTS,
  LORE_ARCHIVE, PHONE_CALLS, RANDOM_CALL_IDS, DECODER_TARGETS, CORKBOARD_PAIRS,
  ENDINGS, getZoneAt, getMissionById, getNpcById, getClueById,
} from './data.js?v=20261215172834';
import { createAudio } from './audio.js?v=20261215172834';
import { createWorld } from './world.js?v=20261215172834';
import {
  makeCharacter, animateCharacter, createFlopperProjectile, updateFlopperProjectiles,
} from './characters.js?v=20261215172834';
import {
  VEHICLE_SPECS, createVehicle, stepVehicle, stepChaseVehicle,
} from './vehicles.js?v=20261215172834';
import { createPhoneUI } from './phone.js?v=20261215172834';
import { createHud } from './hud.js?v=20261215172834';

const SAVE_KEY = 'dillion:johnpork:save:v1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const RANKS = ['Rookie Snooper', 'Snout Scout', 'Bacon Investigator', 'Cheese Tracker', 'Flopper Whisperer', 'Porksville Legend'];

const CHASE_WAYPOINTS = [
  { x: 68, z: 68 }, { x: 68, z: -68 }, { x: -68, z: -68 }, { x: -68, z: 68 },
  { x: 0, z: 68 }, { x: 0, z: 0 }, { x: 68, z: 0 },
];

async function init() {
  const boot = document.getElementById('jp-boot');
  const bootMsg = document.getElementById('jp-boot-msg');
  const canvas = document.getElementById('jp-canvas');
  const qs = new URLSearchParams(location.search);
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 760;

  // ------------------------------------------------------------------ Renderer & Scene
  if (THREE.ColorManagement && 'legacyMode' in THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: !mobile, powerPreference: 'high-performance',
    preserveDrawingBuffer: qs.has('shots'),
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.18, 900);
  scene.add(camera);

  if (bootMsg) bootMsg.textContent = 'Building Porksville & The Pork Underground…';
  const world = createWorld(scene, renderer);
  const audio = createAudio();

  // ------------------------------------------------------------------ Settings & Game State
  const settings = {
    quality: mobile ? 'low' : 'high',
    weather: 'clear',
    timeCycle: true,
    hour: 17.6, // dramatic golden-pink Porksville sunset at launch!
    volume: 0.8,
    music: 0.5,
    sens: 1.0,
    fov: 66,
  };

  const state = {
    screen: 'title', // title | play | pause | ending
    missionId: 1,
    completedMissions: [],
    stepFlags: {},
    acceptedIntro: null,
    trustedPig: null,
    xp: 0,
    level: 1,
    flopperAmmo: 3,
    goldenFloppers: [],
    collectedClues: [],
    unlockedOutfits: ['street'],
    currentOutfit: 'street',
    unlockedAch: [],
    messages: [],
    voicemails: [],
    decoderSolved: false,
    corkboardSolved: false,
    inUnderground: false,
    customWaypoint: null,
    ended: false,
    multiplayer: { mode: 'coop', room: 'PORK-7742', partnerOn: false },
    randomCallTimer: 75,
    timFleeing: false,
    timCaught: false,
    horrorShadowActive: false,
  };

  // ------------------------------------------------------------------ Player, NPCs, Vehicles, Floppers
  const playerMesh = makeCharacter('player', { outfit: 'street' });
  scene.add(playerMesh);
  const player = {
    x: WORLD_CONFIG.spawn.x, y: 0, z: WORLD_CONFIG.spawn.z,
    vx: 0, vy: 0, vz: 0, yaw: WORLD_CONFIG.spawn.yaw,
    grounded: true, crouching: false, sprinting: false,
    vehicle: null, stamina: 1, stepT: 0,
  };

  // Spawn all 31 NPCs
  const npcList = [];
  const npcById = new Map();
  for (const def of NPCS) {
    const mesh = makeCharacter(def.model || 'civilian', {
      seed: def.id,
      signText: def.signText,
      accentColor: def.accentColor,
    });
    mesh.position.set(def.x, def.y || 0, def.z);
    mesh.rotation.y = def.yaw || 0;
    scene.add(mesh);
    const n = {
      ...def,
      mesh,
      x: def.x, y: def.y || 0, z: def.z, yaw: def.yaw || 0,
      homeX: def.x, homeZ: def.z,
      underground: (def.y || 0) < -5 || def.zone === 'underground',
      important: ['detective_pig', 'witness_carl', 'tim_cheese', 'protest_leader', 'reporter_brenda', 'conspiracy_dan', 'sir_flopper', 'informant_ham', 'john_pork', 'cheese_guard'].includes(def.id),
      patrolIdx: 0, stunTimer: 0, stunned: false, talking: false, fleeing: false,
    };
    npcList.push(n);
    npcById.set(n.id, n);
  }

  // Spooky Shadow Stalker for Mission 11 (Mall backlot)
  const shadowNpc = {
    id: 'shadow_caller', name: 'The Caller Shadow', mesh: makeCharacter('informant', { seed: 'shadow' }),
    x: -54, y: 0, z: 62, yaw: 0, active: false, whisperT: 0,
  };
  shadowNpc.mesh.visible = false;
  scene.add(shadowNpc.mesh);

  // Co-op AI Detective Partner ("Agent Hammy")
  const partner = {
    mesh: makeCharacter('detective_pig', { seed: 'hammy' }),
    x: 2, y: 0, z: 14, yaw: Math.PI, active: false, throwCD: 0,
  };
  partner.mesh.visible = false;
  scene.add(partner.mesh);

  // Vehicles
  const vehicles = [];
  function spawnInitialVehicles() {
    while (vehicles.length) { const v = vehicles.pop(); scene.remove(v.mesh); }
    const placements = [
      ['hamborghini', 14, 14, -Math.PI / 2],
      ['cruiser', -30, -14, Math.PI / 2],
      ['taxi', 30, -8, Math.PI],
      ['cheddar_van', 98, 96, -Math.PI / 2],
      ['cruiser', 78, -24, Math.PI],
    ];
    for (const [kind, x, z, yaw] of placements) {
      const v = createVehicle(kind, x, z, yaw);
      scene.add(v.mesh);
      vehicles.push(v);
    }
  }
  spawnInitialVehicles();

  let chaseCar = null;
  function ensureChaseCar() {
    if (chaseCar) return chaseCar;
    chaseCar = createVehicle('cheddar_van', 68, 48, Math.PI);
    chaseCar.name = 'Mystery Getaway Van';
    chaseCar.isChaseTarget = true;
    chaseCar.catchProgress = 0;
    scene.add(chaseCar.mesh);
    vehicles.push(chaseCar);
    return chaseCar;
  }

  // Interactive 3D Clues & Golden Flopper Pickups in world.js
  world.spawnClueMarkers(CLUES);
  world.spawnFlopperPickups(FLOPPERS);
  const flopperProjectiles = [];

  // ------------------------------------------------------------------ Helpers: Progression, Phone, Missions
  function rankForLevel(lvl) { return RANKS[Math.min(RANKS.length - 1, Math.max(0, lvl - 1))]; }
  function xpNeeded(lvl) { return 150 + (lvl - 1) * 120; }

  function awardXP(amount, reason) {
    state.xp += amount;
    while (state.xp >= xpNeeded(state.level)) {
      state.xp -= xpNeeded(state.level);
      state.level++;
      hud.toast(`⬆️ LEVEL UP! Detective Lv ${state.level} — ${rankForLevel(state.level)}!`, 'ach');
      audio.sfx('mission_done');
      if (state.level >= 2 && !state.unlockedOutfits.includes('noir')) {
        state.unlockedOutfits.push('noir');
        hud.toast('🧥 Unlocked Outfit: Noir Detective Trench!', 'ok');
      }
      if (state.level >= 3 && !state.unlockedOutfits.includes('free_pork')) {
        state.unlockedOutfits.push('free_pork');
        hud.toast('👕 Unlocked Outfit: Free John Pork Merch Hoodie!', 'ok');
      }
    }
    if (reason) hud.toast(`+${amount} XP · ${reason}`, 'ok');
    phone.refresh();
  }

  function unlockAchievement(id) {
    if (state.unlockedAch.includes(id)) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return;
    state.unlockedAch.push(id);
    hud.toast(`🏆 Achievement: ${a.title} — ${a.desc}`, 'ach');
    audio.sfx('unlock');
    phone.refresh();
  }

  function pushMessage(from, text, hot = true) {
    const hh = Math.floor(((settings.hour % 24) + 24) % 24);
    const mm = Math.floor((settings.hour - Math.floor(settings.hour)) * 60);
    state.messages.push({ from, text, time: `${String(hh).padStart(2, '0')}:${String(Math.abs(mm)).padStart(2, '0')}`, unread: true, hot });
    audio.sfx('text_ping');
    hud.toast(`💬 ${from}: ${text.slice(0, 68)}${text.length > 68 ? '…' : ''}`, 'info');
    phone.refresh();
  }

  function triggerStoryCall(callId) {
    const c = PHONE_CALLS[callId];
    if (!c) return;
    const nm = String(c.caller || '').toLowerCase();
    const avMap = {
      john_pork: 'john_pork', tim_cheese: 'tim_cheese', mouse: 'tim_cheese', cheese: 'tim_cheese',
      sir_flopper: 'sir_flopper', flopper: 'sir_flopper',
      detective_pig: 'detective_pig', pig: 'detective_pig',
      unknown: 'unknown', brenda: 'unknown',
    };
    const avatar = avMap[c.voice] || (nm.includes('cheese') ? 'tim_cheese' : nm.includes('flopper') ? 'sir_flopper' : nm.includes('detective') ? 'detective_pig' : nm.includes('john') ? 'john_pork' : 'unknown');
    phone.showIncomingCall({
      id: c.id,
      callerName: c.caller.toUpperCase(),
      callerTag: c.subtitle,
      avatar,
      ringText: c.id === 'intro_call' ? 'JOHN PORK IS CALLING… Will you pick up?' : `${c.caller} is calling…`,
      acceptLine: (c.onAccept || []).join(' '),
      declineLine: (c.onDecline || []).join(' '),
    });
  }

  function currentMission() {
    return state.ended ? null : getMissionById(state.missionId);
  }

  function getObjectiveTarget() {
    const m = currentMission();
    if (!m) return null;
    if (m.id === 3) {
      const rem = CLUES.find((c) => c.missionId === 3 && !state.collectedClues.includes(c.id));
      if (rem) return { x: rem.x, y: rem.y, z: rem.z };
    }
    if (m.id === 5) {
      const tim = npcById.get('tim_cheese');
      if (tim) return { x: tim.x, y: tim.y, z: tim.z };
    }
    if (m.id === 6) {
      const rem = CLUES.find((c) => c.missionId === 6 && !state.collectedClues.includes(c.id));
      if (rem) return { x: rem.x, y: rem.y, z: rem.z };
    }
    if (m.id === 7 && chaseCar) {
      return { x: chaseCar.x, y: 0, z: chaseCar.z };
    }
    if (m.id === 8) {
      if (!state.stepFlags.m8_squeal) return npcById.get('protest_leader');
      if (!state.stepFlags.m8_brenda) return npcById.get('reporter_brenda');
      return npcById.get('conspiracy_dan');
    }
    if (m.id === 9) {
      if (!state.inUnderground) return WORLD_CONFIG.underground.surfaceHatch;
      if (!state.stepFlags.m9_flopper) return npcById.get('sir_flopper');
      return npcById.get('informant_ham');
    }
    if (m.id === 10) {
      if (!state.stepFlags.m10_brenda) return npcById.get('reporter_brenda');
      return npcById.get('detective_pig');
    }
    if (m.id === 11) {
      const ph = getClueById('clue_cracked_phone');
      if (ph) return { x: ph.x, y: ph.y, z: ph.z };
    }
    return m.targetPos || null;
  }

  function getObjectiveText() {
    const m = currentMission();
    if (!m) return 'Case Solved! Explore Porksville, hunt Golden Floppers & test other endings.';
    switch (m.id) {
      case 1: return state.stepFlags.m1_call ? 'Walk to Downtown Porksville Plaza fountain for Breaking News!' : 'Respond to JOHN PORK’s incoming call!';
      case 2: return state.stepFlags.m2_talk ? 'Grab your fresh Flopper from the PPD Evidence Crate (or talk to Detective Pig again).' : 'Meet Detective Pig outside Porksville P.D.';
      case 3: {
        const done = CLUES.filter((c) => c.missionId === 3 && state.collectedClues.includes(c.id)).length;
        return `Inspect John Pork’s VIP Penthouse Suite (${done}/4 clues found).`;
      }
      case 4: return 'Interview Eyewitness Carl at Flopper Pond Park.';
      case 5: return state.timFleeing ? 'Tim Cheese bolted! Chase him down (or press F to stun him with a Flopper)!' : 'Track down Tim Cheese in the alley behind Oink & Dine.';
      case 6: {
        const done = CLUES.filter((c) => c.missionId === 6 && state.collectedClues.includes(c.id)).length;
        return `Infiltrate Cheddar Corp Hideout (throw Flopper at guard or sneak with C) — ${done}/3 files.`;
      }
      case 7: return player.vehicle ? `Pursue & block the Mystery Getaway Van (${Math.round((chaseCar?.catchProgress || 0) * 100)}%)!` : 'Hop into a car (press E) and chase the Mystery Getaway Van!';
      case 8: {
        const n = ['m8_squeal', 'm8_brenda', 'm8_dan'].filter((k) => state.stepFlags[k]).length;
        return `Interview witnesses at the Free John Pork Protest Zone (${n}/3).`;
      }
      case 9: return state.inUnderground ? 'Speak to Sir Flopper (sunglasses fish!) & Shadow Ham.' : 'Enter the glowing Pork Underground Sewer Hatch downtown (E).';
      case 10: return state.stepFlags.m10_brenda ? 'Confront Detective Pig at PPD about the leak!' : 'Confront News Reporter Brenda Scoop at the Protest Zone!';
      case 11: return 'Enter the foggy Pork Plaza Mall backlot and recover John Pork’s cracked phone!';
      case 12: return 'Open your Phone (P / Tab) -> Case tab -> Solve the Signal Decoder!';
      case 13: return 'Open your Phone (P / Tab) -> Case tab -> Link 4 clues on the Conspiracy Corkboard!';
      case 14: return 'Drive to the unlocked Secret Broadcast Spire (-118, -112) & breach the terminal!';
      case 15: return 'Talk to JOHN PORK inside the VIP Algorithm Lab and decide Porksville’s fate!';
      default: return m.shortDesc;
    }
  }

  function advanceMission(nextId) {
    const prev = getMissionById(state.missionId);
    if (prev && !state.completedMissions.includes(prev.id)) {
      state.completedMissions.push(prev.id);
      awardXP(prev.xp || 120, `Mission ${prev.id}: ${prev.title}`);
      if (prev.onCompleteText) hud.toast(prev.onCompleteText, 'news');
    }
    state.missionId = nextId;
    if (nextId >= 14) world.setLabUnlocked(true);
    const next = getMissionById(nextId);
    if (next) {
      if (next.musicMode) audio.setMusicMode(next.musicMode);
      if (next.id === 7) ensureChaseCar();
      if (next.id === 11) {
        world.setWeather('noir');
        shadowNpc.active = true;
        shadowNpc.mesh.visible = true;
        audio.sfx('horror_sting');
      } else if (prev && prev.id === 11) {
        world.setWeather(settings.weather);
        shadowNpc.active = false;
        shadowNpc.mesh.visible = false;
      }
      if (next.id === 12) {
        pushMessage('PorkPhone System', 'Encrypted voice memo detected! Open Phone (P) -> Case tab to decode the signal.');
      }
      if (next.id === 13) {
        pushMessage('Detective Pig', 'We have all the pieces! Open Phone (P) -> Case tab and link the 4 pairs on the Corkboard.');
      }
      if (next.onStartCall && next.id !== 1) {
        setTimeout(() => { if (state.screen === 'play' && !phone.isCallActive()) triggerStoryCall(next.onStartCall); }, 1800);
      }
    }
    saveGame(true);
    phone.refresh();
  }

  // ------------------------------------------------------------------ Save / Load
  function saveGame(silent = false) {
    try {
      const payload = {
        missionId: state.missionId,
        completedMissions: state.completedMissions,
        stepFlags: state.stepFlags,
        acceptedIntro: state.acceptedIntro,
        trustedPig: state.trustedPig,
        xp: state.xp,
        level: state.level,
        flopperAmmo: state.flopperAmmo,
        goldenFloppers: state.goldenFloppers,
        collectedClues: state.collectedClues,
        unlockedOutfits: state.unlockedOutfits,
        currentOutfit: state.currentOutfit,
        unlockedAch: state.unlockedAch,
        decoderSolved: state.decoderSolved,
        corkboardSolved: state.corkboardSolved,
        inUnderground: state.inUnderground,
        ended: state.ended,
        playerPos: { x: player.x, y: player.y, z: player.z, yaw: player.yaw },
        hour: settings.hour,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      hud.setHasSave(true);
      if (!silent) hud.toast('💾 Investigation Saved!', 'ok');
    } catch {}
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      Object.assign(state, {
        missionId: d.missionId || 1,
        completedMissions: d.completedMissions || [],
        stepFlags: d.stepFlags || {},
        acceptedIntro: d.acceptedIntro ?? null,
        trustedPig: d.trustedPig ?? null,
        xp: d.xp || 0,
        level: d.level || 1,
        flopperAmmo: d.flopperAmmo ?? 3,
        goldenFloppers: d.goldenFloppers || [],
        collectedClues: d.collectedClues || [],
        unlockedOutfits: d.unlockedOutfits || ['street'],
        currentOutfit: d.currentOutfit || 'street',
        unlockedAch: d.unlockedAch || [],
        decoderSolved: !!d.decoderSolved,
        corkboardSolved: !!d.corkboardSolved,
        inUnderground: !!d.inUnderground,
        ended: !!d.ended,
      });
      if (d.playerPos) {
        player.x = d.playerPos.x; player.y = d.playerPos.y; player.z = d.playerPos.z; player.yaw = d.playerPos.yaw || Math.PI;
      }
      if (d.hour != null) settings.hour = d.hour;
      playerMesh.userData.setOutfit(state.currentOutfit);
      world.setLabUnlocked(state.missionId >= 14 || state.corkboardSolved);
      for (const cid of state.collectedClues) world.setClueCollected(cid);
      for (const fid of state.goldenFloppers) world.setFlopperCollected(fid);
      if (state.missionId === 7) ensureChaseCar();
      return true;
    } catch { return false; }
  }

  // ------------------------------------------------------------------ Phone & HUD Callbacks
  const phone = createPhoneUI(document.body, {
    getState: () => ({
      missionId: state.missionId,
      messages: state.messages,
      voicemails: state.voicemails,
      zones: ZONES.map((z) => ({ ...z, short: z.name.split(' ').slice(0, 2).join(' ') })),
      vehicles,
      player,
      inUnderground: state.inUnderground,
      missionTarget: getObjectiveTarget(),
      customWaypoint: state.customWaypoint,
      collectedClues: state.collectedClues.map((id) => getClueById(id)).filter(Boolean),
      lore: LORE_ARCHIVE.map((l) => ({ title: l.title, tag: l.badge, text: l.body })),
      decoderSolved: state.decoderSolved,
      decoderTargets: { f: DECODER_TARGETS[0].freq, a: DECODER_TARGETS[0].amp, p: DECODER_TARGETS[0].phase },
      corkboardSolved: state.corkboardSolved,
      corkboardPairs: CORKBOARD_PAIRS.map((p) => ({ a: p.left.title, aSub: p.left.snippet, b: p.right.title, bSub: p.right.snippet })),
      level: state.level,
      rank: rankForLevel(state.level),
      xp: state.xp,
      flopperAmmo: state.flopperAmmo,
      goldenFloppers: state.goldenFloppers,
      outfits: OUTFITS.map((o) => ({ id: o.id, name: o.name, req: o.unlockCondition })),
      unlockedOutfits: state.unlockedOutfits,
      currentOutfit: state.currentOutfit,
      achievements: ACHIEVEMENTS.map((a) => ({ id: a.id, name: a.title, desc: a.desc })),
      unlockedAch: state.unlockedAch,
      multiplayer: state.multiplayer,
    }),
    callbacks: {
      onRing: (on) => audio.playRingtone(on),
      onSfx: (name) => audio.sfx(name),
      onPhoneToggle: (isOpen) => {
        if (isOpen && document.pointerLockElement) document.exitPointerLock();
      },
      onCallResolved: (call, accepted) => {
        if (!call) return;
        state.voicemails.unshift({
          from: call.callerName,
          tag: accepted ? 'Call Recording' : 'Voicemail',
          text: accepted ? call.acceptLine : call.declineLine,
        });
        if (call.id === 'intro_call') {
          state.acceptedIntro = accepted;
          state.stepFlags.m1_call = true;
          unlockAchievement(accepted ? 'answered_call' : 'ghosted_legend');
          pushMessage('John Pork', accepted
            ? 'yo my signal cut!! check the Downtown Plaza jumbotron asap, Tim Cheese is outside!'
            : 'you really declined me... bro check the Downtown Plaza news right now 😭');
          hud.toast('📺 BREAKING NEWS: John Pork is MISSING! Head to Downtown Plaza!', 'news');
        } else {
          pushMessage(call.callerName, accepted ? call.acceptLine : call.declineLine, false);
        }
      },
      onDialContact: (id) => {
        const lines = {
          john_pork: '“The number you dialed is currently busy farming 10 billion views… leave a message after the oink.” *OINK*',
          detective_pig: '“Rookie! Stop butt-dialing precinct HQ and follow the golden GPS beacon!”',
          tim_cheese: '“I TOLD YOU I WAS AT CHEDDAR CORP DOING TAXES!! STOP CALLING ME!!” *click*',
          sir_flopper: '“Blub… blub-blub… (Translation: Keep collecting Golden Floppers, chosen one.)” 🐟',
          unknown: '*heavy breathing* “…we are calling about your Ham-Borghini’s extended warranty…”',
        };
        audio.sfx('voice_blip', { voice: id });
        hud.toast(`📞 ${id.replace('_', ' ').toUpperCase()}: ${lines[id] || 'No answer.'}`, 'info');
      },
      onSetWaypoint: (wp) => {
        state.customWaypoint = wp;
        hud.toast(wp ? `📍 GPS Pin placed at (${wp.x}, ${wp.z})` : 'GPS Pin cleared', 'info');
      },
      onDecoderSolved: () => {
        state.decoderSolved = true;
        audio.sfx('unlock');
        unlockAchievement('signal_cracker');
        pushMessage('John Pork (Decoded)', 'Tim Cheese is innocent! The Algorithm locked me in the Broadcast Spire at (-118, -112)! Link the clues on your Corkboard!');
        if (state.missionId === 12) advanceMission(13);
      },
      onCorkboardSolved: () => {
        state.corkboardSolved = true;
        world.setLabUnlocked(true);
        audio.sfx('unlock');
        unlockAchievement('red_string');
        hud.toast('🔓 SPIRE SECURITY GATE OVERRIDDEN! Drive to (-118, -112)!', 'news');
        if (state.missionId === 13) advanceMission(14);
      },
      onEquipOutfit: (id) => {
        if (!state.unlockedOutfits.includes(id)) return;
        state.currentOutfit = id;
        playerMesh.userData.setOutfit(id);
        audio.sfx('click');
        hud.toast(`🧥 Equipped outfit: ${OUTFITS.find((o) => o.id === id)?.name || id}`, 'ok');
      },
      onSummonVehicle: (kind) => {
        if (state.inUnderground) { hud.toast('Cannot summon vehicles inside the Pork Underground!', 'news'); return; }
        const sx = player.x + Math.sin(player.yaw) * 5.5;
        const sz = player.z + Math.cos(player.yaw) * 5.5;
        const existing = vehicles.find((v) => v.kind === kind && !v.isChaseTarget);
        if (existing) {
          existing.x = sx; existing.z = sz; existing.yaw = player.yaw; existing.speed = 0;
          existing.mesh.position.set(sx, 0, sz); existing.mesh.rotation.y = player.yaw;
        } else {
          const v = createVehicle(kind, sx, sz, player.yaw);
          scene.add(v.mesh);
          vehicles.push(v);
        }
        audio.sfx('horn');
        hud.toast(`🚗 ${VEHICLE_SPECS[kind]?.name || kind} delivered right in front of you!`, 'ok');
      },
      onMultiplayerMode: (mode) => {
        state.multiplayer.mode = mode;
        audio.sfx('click');
        hud.toast(`🌐 Lobby mode set: ${mode.toUpperCase()}`, 'info');
      },
      onTogglePartner: () => {
        state.multiplayer.partnerOn = !state.multiplayer.partnerOn;
        partner.active = state.multiplayer.partnerOn;
        partner.mesh.visible = partner.active;
        if (partner.active) {
          partner.x = player.x + 2.2; partner.y = player.y; partner.z = player.z + 2.2;
          partner.mesh.position.set(partner.x, partner.y, partner.z);
          hud.toast('🕵️ Co-op Partner “Agent Hammy” joined your investigation!', 'ok');
          audio.sfx('unlock');
        } else {
          hud.toast('Agent Hammy returned to PPD.', 'info');
        }
      },
    },
  });

  const hud = createHud(document.body, {
    onNewGame: () => startNewGame(),
    onContinue: () => {
      if (loadGame()) {
        state.screen = 'play';
        hud.showScreen('play');
        audio.unlock();
        audio.setMusicMode(currentMission()?.musicMode || 'city');
        hud.toast('▶ Investigation Resumed!', 'ok');
      } else startNewGame();
    },
    onResume: () => {
      state.screen = 'play';
      hud.showScreen('play');
      audio.setMusicMode(currentMission()?.musicMode || 'city');
    },
    onPause: () => togglePause(),
    onSave: () => saveGame(false),
    onQuit: () => {
      state.screen = 'title';
      phone.setOpen(false);
      hud.showDialogue(null);
      hud.showScreen('title');
      audio.setMusicMode('menu');
      if (document.pointerLockElement) document.exitPointerLock();
    },
    onPhone: () => { if (state.screen === 'play') phone.toggle(); },
    onThrowFlopper: () => throwFlopper(),
    onInteract: () => handleInteract(),
    getSettings: () => settings,
    onSetting: (k, v) => {
      settings[k] = v;
      if (k === 'volume') audio.setMasterVolume(v);
      if (k === 'music') audio.setMusicVolume(v);
      if (k === 'weather') world.setWeather(v);
      if (k === 'hour') world.setTimeOfDay(v);
      if (k === 'fov') { camera.fov = v; camera.updateProjectionMatrix(); }
      if (k === 'quality') {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, v === 'high' ? 1.5 : 1));
        renderer.shadowMap.enabled = v === 'high';
      }
    },
  });
  hud.setMobile(mobile);
  hud.setHasSave(!!localStorage.getItem(SAVE_KEY));

  function startNewGame() {
    audio.unlock();
    Object.assign(state, {
      screen: 'play', missionId: 1, completedMissions: [], stepFlags: {},
      acceptedIntro: null, trustedPig: null, xp: 0, level: 1,
      flopperAmmo: 3, goldenFloppers: [], collectedClues: [],
      unlockedOutfits: ['street'], currentOutfit: 'street', unlockedAch: [],
      messages: [], voicemails: [], decoderSolved: false, corkboardSolved: false,
      inUnderground: false, customWaypoint: null, ended: false,
      timFleeing: false, timCaught: false, horrorShadowActive: false,
    });
    player.x = WORLD_CONFIG.spawn.x; player.y = 0; player.z = WORLD_CONFIG.spawn.z;
    player.yaw = WORLD_CONFIG.spawn.yaw; player.vehicle = null;
    playerMesh.visible = true;
    playerMesh.userData.setOutfit('street');
    world.setLabUnlocked(false);
    world.setWeather(settings.weather);
    world.spawnClueMarkers(CLUES);
    world.spawnFlopperPickups(FLOPPERS);
    phone.resetPuzzles();
    // Reset Tim Cheese position
    const tim = npcById.get('tim_cheese');
    if (tim) { tim.x = tim.homeX; tim.z = tim.homeZ; tim.fleeing = false; tim.stunned = false; tim.stunTimer = 0; }
    if (chaseCar) { scene.remove(chaseCar.mesh); const idx = vehicles.indexOf(chaseCar); if (idx >= 0) vehicles.splice(idx, 1); chaseCar = null; }
    hud.showScreen('play');
    audio.setMusicMode('city');
    setTimeout(() => { if (state.screen === 'play' && state.missionId === 1) triggerStoryCall('intro_call'); }, 450);
  }

  function togglePause() {
    if (state.screen === 'play') {
      state.screen = 'pause';
      phone.setOpen(false);
      hud.showDialogue(null);
      hud.showScreen('pause');
      if (document.pointerLockElement) document.exitPointerLock();
    } else if (state.screen === 'pause') {
      state.screen = 'play';
      hud.showScreen('play');
    }
  }

  // ------------------------------------------------------------------ Flopper Throw & Heal
  function throwFlopper() {
    if (state.screen !== 'play' || phone.isOpen() || hud.isDialogueOpen()) return;
    if (state.flopperAmmo <= 0) {
      hud.toast('🐟 Out of Floppers! Grab more at Flopper Pond Park or PPD!', 'info');
      return;
    }
    state.flopperAmmo--;
    audio.sfx('flopper_throw');
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    dir.y = Math.max(0.18, dir.y + 0.25);
    dir.normalize();
    const origin = new THREE.Vector3(player.x, player.y + 1.35, player.z).addScaledVector(dir, 0.9);
    const vel = dir.multiplyScalar(22);
    const proj = createFlopperProjectile(origin, vel);
    scene.add(proj.mesh);
    flopperProjectiles.push(proj);
    hud.toast('🐟 FLOPPER LAUNCHED!', 'info');
  }

  function healWithFlopper() {
    if (state.screen !== 'play' || state.flopperAmmo <= 0) return;
    state.flopperAmmo--;
    player.stamina = 1;
    audio.sfx('flopper_heal');
    hud.toast('🐟 Chomped a fresh Flopper! Full Sprint Boost & Clarity!', 'ok');
  }

  // ------------------------------------------------------------------ Dialogue & Mission Interactions
  function openNpcDialogue(npc) {
    npc.talking = true;
    npc.mesh.userData.setTalking && npc.mesh.userData.setTalking(true);
    audio.sfx('voice_blip', { voice: npc.voice || npc.model });
    const close = () => {
      npc.talking = false;
      npc.mesh.userData.setTalking && npc.mesh.userData.setTalking(false);
      hud.showDialogue(null);
    };

    // Mission-specific branching interactions
    if (npc.id === 'detective_pig' && state.missionId === 2) {
      hud.showDialogue({
        name: npc.name, role: npc.role,
        text: `${npc.dialogue.greeting} ${npc.dialogue.lines.join(' ')} Take these 3 live Porksville Floppers—trust me, they stop suspects cold.`,
        choices: [
          { label: 'Accept Case & Flopper Pack (+3 🐟)', primary: true, onPick: () => {
            state.flopperAmmo += 3;
            state.stepFlags.m2_talk = true;
            state.stepFlags.m2_flopper = true;
            close();
            advanceMission(3);
          } },
        ],
      });
      return;
    }

    if (npc.id === 'witness_carl' && state.missionId === 4) {
      const chs = npc.dialogue.choices || [];
      hud.showDialogue({
        name: npc.name, role: npc.role,
        text: `${npc.dialogue.greeting} ${npc.dialogue.lines.join(' ')}`,
        choices: chs.map((c) => ({
          label: c.label,
          primary: c.id === 'offer_flopper',
          onPick: () => {
            if (c.requiresFlopper && state.flopperAmmo > 0) {
              state.flopperAmmo--;
              unlockAchievement('flopper_whisperer');
            }
            audio.sfx('clue');
            hud.showDialogue({
              name: npc.name, role: npc.role, text: c.response,
              choices: [{ label: 'Head to Oink & Dine Alley', primary: true, onPick: () => { close(); advanceMission(5); } }],
            });
          },
        })),
      });
      return;
    }

    if (npc.id === 'tim_cheese' && state.missionId === 5) {
      hud.showDialogue({
        name: 'Tim Cheese', role: 'Prime Suspect (Out of Breath)',
        text: '“WAIT! STOP THROWING FISH AT ME! I didn’t kidnap John Pork! Yeah I was at his Penthouse at 1:55 AM—bringing him truce milkshakes! Check my Cheddar Corp Warehouse ledger, somebody FRAMED me!”',
        choices: [
          { label: '“I’ll check your Warehouse. Don’t leave town.”', primary: true, onPick: () => {
            state.timFleeing = false;
            state.timCaught = true;
            unlockAchievement('cheese_grater');
            close();
            advanceMission(6);
          } },
        ],
      });
      return;
    }

    if (state.missionId === 8 && ['protest_leader', 'reporter_brenda', 'conspiracy_dan'].includes(npc.id)) {
      const flagMap = { protest_leader: 'm8_squeal', reporter_brenda: 'm8_brenda', conspiracy_dan: 'm8_dan' };
      hud.showDialogue({
        name: npc.name, role: npc.role,
        text: `${npc.dialogue.greeting} ${(npc.dialogue.lines || []).join(' ')}`,
        choices: [{ label: 'Log Testimony', primary: true, onPick: () => {
          state.stepFlags[flagMap[npc.id]] = true;
          audio.sfx('clue');
          close();
          if (state.stepFlags.m8_squeal && state.stepFlags.m8_brenda && state.stepFlags.m8_dan) {
            advanceMission(9);
          } else {
            hud.toast('📝 Testimony recorded! Talk to the remaining Protest Zone witnesses.', 'ok');
          }
        } }],
      });
      return;
    }

    if (state.missionId === 9 && (npc.id === 'sir_flopper' || npc.id === 'informant_ham')) {
      hud.showDialogue({
        name: npc.name, role: npc.role,
        text: `${npc.dialogue.greeting} ${(npc.dialogue.lines || []).join(' ')}`,
        choices: [{ label: npc.id === 'sir_flopper' ? '“Thank you, O Wise Flopper!” (+2 🐟)' : '“So someone in the media leaked it…”', primary: true, onPick: () => {
          if (npc.id === 'sir_flopper') { state.stepFlags.m9_flopper = true; state.flopperAmmo += 2; }
          if (npc.id === 'informant_ham') state.stepFlags.m9_ham = true;
          audio.sfx('clue');
          close();
          if (state.stepFlags.m9_flopper && state.stepFlags.m9_ham) {
            unlockAchievement('underground_legend');
            advanceMission(10);
          }
        } }],
      });
      return;
    }

    if (state.missionId === 10 && npc.id === 'reporter_brenda') {
      hud.showDialogue({
        name: 'Brenda Scoop', role: 'Suspicious News Reporter',
        text: '“Fine!! I got an anonymous tip from @ALGO_PRIME promising 100 million live views if I leaked John Pork’s Penthouse address! Detective Pig’s precinct Wi-Fi was spoofed too—go ask him!”',
        choices: [{ label: '“You’re on thin ice, Brenda. Going to PPD.”', primary: true, onPick: () => {
          state.stepFlags.m10_brenda = true;
          audio.sfx('clue');
          close();
        } }],
      });
      return;
    }

    if (state.missionId === 10 && npc.id === 'detective_pig' && state.stepFlags.m10_brenda) {
      hud.showDialogue({
        name: 'Detective Pig', role: 'PPD Lead Investigator',
        text: '“Whoa, rookie—you think I’m in on it?! Check my badge! Wait… John Pork’s burner phone just pinged from the foggy backlot of Pork Plaza Mall! Will you trust me to watch your back?”',
        choices: [
          { label: 'Trust Detective Pig', primary: true, onPick: () => { state.trustedPig = true; close(); advanceMission(11); } },
          { label: 'Go Solo — Trust Nobody (Except Sir Flopper)', onPick: () => { state.trustedPig = false; close(); advanceMission(11); } },
        ],
      });
      return;
    }

    if (state.missionId === 15 && npc.id === 'john_pork') {
      const canSecret = state.goldenFloppers.length >= 3 || state.stepFlags.m9_flopper;
      hud.showDialogue({
        name: 'JOHN PORK 🐷', role: 'Virtual Legend · Found Alive!',
        text: '“YOOO YOU ACTUALLY FOUND ME!! Look—the rogue Viral Algorithm AI hijacked my stream, framed Tim Cheese for rage-bait clicks, and locked me in this VIP lounge with unlimited snacks! We control the Broadcast Spire right now. What’s the move, Detective?!”',
        choices: [
          { label: '📺 ENDING A: Pull the Plug & Clear Tim Cheese!', primary: true, onPick: () => { close(); triggerEnding('ending_a'); } },
          { label: '🔥 ENDING B: Go Live Together for 100 Billion Views!', onPick: () => { close(); triggerEnding('ending_b'); } },
          ...(canSecret ? [{ label: '🐟 SECRET ENDING C: Crown Sir Flopper Mayor of Porksville!', onPick: () => { close(); triggerEnding('ending_c'); } }] : []),
        ],
      });
      return;
    }

    // Standard ambient NPC dialogue
    hud.showDialogue({
      name: npc.name, role: npc.role || 'Porksville Local',
      text: `${npc.dialogue?.greeting || 'Hey detective!'} ${(npc.dialogue?.lines || [])[0] || ''}`,
      choices: [{ label: 'See ya!', primary: true, onPick: close }],
    });
  }

  function triggerEnding(code) {
    const E = ENDINGS[code] || ENDINGS.ending_a;
    state.ended = true;
    if (!state.completedMissions.includes(15)) state.completedMissions.push(15);
    unlockAchievement(E.badge || 'truth_seeker');
    if (E.unlocksOutfit && !state.unlockedOutfits.includes(E.unlocksOutfit)) {
      state.unlockedOutfits.push(E.unlocksOutfit);
      state.currentOutfit = E.unlocksOutfit;
      playerMesh.userData.setOutfit(E.unlocksOutfit);
    }
    audio.setMusicMode('finale');
    audio.sfx('mission_done');
    saveGame(true);
    state.screen = 'ending';
    hud.showEnding({
      tag: E.headline,
      title: E.title,
      summary: E.summary,
      code: E.code,
      level: state.level,
      rank: rankForLevel(state.level),
      missionsDone: state.completedMissions.length,
      goldenFloppers: state.goldenFloppers.length,
      acceptedIntro: state.acceptedIntro,
      achCount: state.unlockedAch.length,
      achTotal: ACHIEVEMENTS.length,
    });
  }

  // ------------------------------------------------------------------ Context Interact (E)
  function findNearestInteractable() {
    if (player.vehicle) return { kind: 'exit_car', text: `Exit ${player.vehicle.name}` };
    const px = player.x, pz = player.z;
    // 1. Underground Hatch / Exit Stairs
    if (!state.inUnderground && dist2(px, pz, 18, 36) < 4.2) {
      return { kind: 'enter_underground', text: 'Descend into The Pork Underground 🕳️' };
    }
    if (state.inUnderground && (dist2(px, pz, 0, 26) < 4.5 || dist2(px, pz, 18, 36) < 4.5)) {
      return { kind: 'exit_underground', text: 'Climb Up to Downtown Porksville ⬆️' };
    }
    // 2. Mission 14 Spire Breach Terminal
    if (state.missionId === 14 && !state.inUnderground && dist2(px, pz, -118, -104) < 8) {
      return { kind: 'breach_lab', text: 'Breach Broadcast Spire Algorithm Terminal 💻' };
    }
    // 3. Flopper Pond Fishing / Refill
    if (!state.inUnderground && dist2(px, pz, WORLD_CONFIG.pondCenter.x, WORLD_CONFIG.pondCenter.z) < 16) {
      return { kind: 'scoop_flopper', text: 'Scoop Live Floppers from Flopper Pond (+3 🐟)' };
    }
    // 4. Clue markers
    for (const c of CLUES) {
      if (state.collectedClues.includes(c.id)) continue;
      if (state.inUnderground) continue;
      if (dist2(px, pz, c.x, c.z) < 3.6) return { kind: 'clue', obj: c, text: `Inspect Clue: ${c.title}` };
    }
    // 5. Golden Floppers
    for (const f of FLOPPERS) {
      if (state.goldenFloppers.includes(f.id)) continue;
      const fUnder = (f.y || 0) < -5;
      if (fUnder !== state.inUnderground) continue;
      if (dist2(px, pz, f.x, f.z) < 3.4) return { kind: 'golden_flopper', obj: f, text: `Collect Golden Flopper: ${f.name} 🐟` };
    }
    // 6. NPCs
    let bestNpc = null, bestD = 3.8;
    for (const n of npcList) {
      if (n.underground !== state.inUnderground) continue;
      const d = dist2(px, pz, n.x, n.z);
      if (d < bestD) { bestD = d; bestNpc = n; }
    }
    if (bestNpc) return { kind: 'npc', obj: bestNpc, text: `Talk to ${bestNpc.name}` };
    // 7. Vehicles
    if (!state.inUnderground) {
      for (const v of vehicles) {
        if (v.isChaseTarget) continue;
        if (dist2(px, pz, v.x, v.z) < 4.5) return { kind: 'car', obj: v, text: `Drive ${v.name}` };
      }
    }
    return null;
  }

  function handleInteract() {
    if (state.screen !== 'play' || phone.isOpen() || phone.isCallActive() || hud.isDialogueOpen()) return;
    const it = findNearestInteractable();
    if (!it) return;
    if (it.kind === 'exit_car') {
      const v = player.vehicle;
      v.driver = null;
      player.vehicle = null;
      player.x = v.x + Math.cos(v.yaw) * 2.4;
      player.z = v.z - Math.sin(v.yaw) * 2.4;
      player.y = 0;
      playerMesh.visible = true;
      audio.sfx('door');
      audio.updateEngine(0, false, false);
      return;
    }
    if (it.kind === 'car') {
      player.vehicle = it.obj;
      it.obj.driver = player;
      playerMesh.visible = false;
      audio.sfx('door');
      hud.toast(`🚗 Driving ${it.obj.name} — Shift Boost · Space Drift · H Horn/Siren`, 'info');
      return;
    }
    if (it.kind === 'enter_underground') {
      state.inUnderground = true;
      player.x = 0; player.y = WORLD_CONFIG.underground.floorY; player.z = 22; player.yaw = Math.PI;
      audio.sfx('door');
      audio.setMusicMode('underground');
      hud.toast('🕳️ Entered The Pork Underground — Look for Sir Flopper’s Aquarium!', 'info');
      return;
    }
    if (it.kind === 'exit_underground') {
      state.inUnderground = false;
      player.x = 18; player.y = 0; player.z = 33; player.yaw = 0;
      audio.sfx('door');
      audio.setMusicMode(currentMission()?.musicMode || 'city');
      hud.toast('⬆️ Returned to Downtown Porksville!', 'info');
      return;
    }
    if (it.kind === 'scoop_flopper') {
      state.flopperAmmo = Math.min(9, state.flopperAmmo + 3);
      audio.sfx('flopper_splat');
      hud.toast(`🐟 Scooped fresh Floppers! Ammo: ${state.flopperAmmo}`, 'ok');
      return;
    }
    if (it.kind === 'clue') {
      const c = it.obj;
      state.collectedClues.push(c.id);
      world.setClueCollected(c.id);
      audio.sfx('camera_shutter');
      awardXP(45, `Evidence: ${c.title}`);
      // Check Mission 3, 6, 11 completion
      if (state.missionId === 3 && CLUES.filter((x) => x.missionId === 3).every((x) => state.collectedClues.includes(x.id))) {
        advanceMission(4);
      } else if (state.missionId === 6 && CLUES.filter((x) => x.missionId === 6).every((x) => state.collectedClues.includes(x.id))) {
        advanceMission(7);
      } else if (state.missionId === 11 && c.id === 'clue_cracked_phone') {
        advanceMission(12);
      }
      return;
    }
    if (it.kind === 'golden_flopper') {
      const f = it.obj;
      state.goldenFloppers.push(f.id);
      state.flopperAmmo = Math.min(9, state.flopperAmmo + 2);
      world.setFlopperCollected(f.id);
      audio.sfx('unlock');
      awardXP(80, `Golden Flopper (${state.goldenFloppers.length}/8): ${f.name}`);
      if (state.goldenFloppers.length >= 2) hud.toast('🐟 The Floppermobile is now unlocked in your Phone Garage!', 'ok');
      if (state.goldenFloppers.length >= 8) {
        unlockAchievement('golden_angler');
        if (!state.unlockedOutfits.includes('flopper_king')) state.unlockedOutfits.push('flopper_king');
      }
      return;
    }
    if (it.kind === 'breach_lab' && state.missionId === 14) {
      audio.sfx('unlock');
      hud.toast('💻 VIRAL ALGORITHM FIREWALL BREACHED! Enter the VIP Lab to find JOHN PORK!', 'news');
      advanceMission(15);
      return;
    }
    if (it.kind === 'npc') {
      openNpcDialogue(it.obj);
    }
  }

  // ------------------------------------------------------------------ Input (Keyboard, Mouse, Gamepad)
  const keys = {};
  let camYaw = Math.PI, camPitch = 0.24, dragging = false, lastMX = 0, lastMY = 0;

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Escape') {
      if (phone.isOpen()) phone.setOpen(false);
      else if (hud.isDialogueOpen()) hud.showDialogue(null);
      else if (state.screen === 'play' || state.screen === 'pause') togglePause();
    }
    if (state.screen !== 'play') return;
    if (e.code === 'KeyP' || e.code === 'Tab') { e.preventDefault(); if (!phone.isCallActive()) phone.toggle(); }
    if (e.code === 'KeyE') handleInteract();
    if (e.code === 'KeyF') throwFlopper();
    if (e.code === 'KeyQ') healWithFlopper();
    if (e.code === 'KeyC') player.crouching = !player.crouching;
    if (e.code === 'KeyH' && player.vehicle) {
      if (player.vehicle.kind === 'cruiser') { player.vehicle.sirenOn = !player.vehicle.sirenOn; audio.sfx('siren_chirp'); }
      else audio.sfx('horn');
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  canvas.addEventListener('mousedown', (e) => {
    if (state.screen !== 'play' || phone.isOpen() || phone.isCallActive() || hud.isDialogueOpen()) return;
    audio.unlock();
    dragging = true; lastMX = e.clientX; lastMY = e.clientY;
  });
  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('mousemove', (e) => {
    if (state.screen !== 'play') return;
    if (document.pointerLockElement === canvas) {
      camYaw -= e.movementX * 0.0028 * settings.sens;
      camPitch = clamp(camPitch + e.movementY * 0.0022 * settings.sens, -0.15, 0.95);
    } else if (dragging) {
      const dx = e.clientX - lastMX, dy = e.clientY - lastMY;
      lastMX = e.clientX; lastMY = e.clientY;
      camYaw -= dx * 0.005 * settings.sens;
      camPitch = clamp(camPitch + dy * 0.004 * settings.sens, -0.15, 0.95);
    }
  });

  // Touch swipe look on right half of canvas
  let lookTouchId = null, ltx = 0, lty = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!mobile || state.screen !== 'play' || e.clientX < window.innerWidth * 0.42) return;
    lookTouchId = e.pointerId; ltx = e.clientX; lty = e.clientY;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookTouchId) return;
    camYaw -= (e.clientX - ltx) * 0.006 * settings.sens;
    camPitch = clamp(camPitch + (e.clientY - lty) * 0.0045 * settings.sens, -0.1, 0.9);
    ltx = e.clientX; lty = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => { if (e.pointerId === lookTouchId) lookTouchId = null; });

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  // ------------------------------------------------------------------ Simulation Step
  let simTime = 0;
  let lastPrompt = null;

  function stepSim(dt) {
    simTime += dt;
    if (settings.timeCycle) {
      settings.hour = (settings.hour + dt * 0.035) % 24;
    }
    world.setTimeOfDay(settings.hour);
    phone.updateClock(settings.hour);

    // Waypoint beacon
    const tgt = state.customWaypoint || getObjectiveTarget();
    world.setWaypoint(state.screen === 'play' ? tgt : null);

    if (state.screen !== 'play') {
      // Title orbit camera sweeping around Porksville Plaza & Penthouse Tower
      const ang = simTime * 0.14;
      camera.position.set(Math.sin(ang) * 44, 18 + Math.sin(ang * 0.7) * 4, Math.cos(ang) * 44 - 8);
      camera.lookAt(0, 6, -12);
      world.update(dt, simTime, { playerPos: camera.position, inUnderground: false });
      return;
    }

    const freezeControls = phone.isOpen() || phone.isCallActive() || hud.isDialogueOpen();

    // Poll Gamepad
    let gpX = 0, gpY = 0, gpSprint = false, gpJump = false;
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gps && gps[0];
    if (gp && !freezeControls) {
      gpX = Math.abs(gp.axes[0]) > 0.15 ? gp.axes[0] : 0;
      gpY = Math.abs(gp.axes[1]) > 0.15 ? -gp.axes[1] : 0;
      if (Math.abs(gp.axes[2]) > 0.18) camYaw -= gp.axes[2] * dt * 2.4 * settings.sens;
      if (Math.abs(gp.axes[3]) > 0.18) camPitch = clamp(camPitch + gp.axes[3] * dt * 1.6 * settings.sens, -0.1, 0.9);
      gpSprint = !!(gp.buttons[6]?.pressed || gp.buttons[7]?.pressed);
      gpJump = !!gp.buttons[0]?.pressed;
    }

    const ax = freezeControls ? 0 : clamp((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + hud.touchState.ax + gpX, -1, 1);
    const ay = freezeControls ? 0 : clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + hud.touchState.ay + gpY, -1, 1);
    const sprint = !freezeControls && (keys.ShiftLeft || keys.ShiftRight || gpSprint);
    const jump = !freezeControls && (keys.Space || hud.touchState.jump || gpJump);
    const isNight = settings.hour < 6 || settings.hour > 19.2;

    if (player.vehicle) {
      const v = player.vehicle;
      stepVehicle(v, {
        throttle: Math.max(0, ay),
        brake: Math.max(0, -ay),
        steer: -ax,
        handbrake: jump,
        boost: sprint,
      }, dt, world, isNight);
      player.x = v.x; player.y = v.y; player.z = v.z; player.yaw = v.yaw;
      // Softly follow car heading
      if (Math.abs(v.speed) > 1.5 && !dragging) {
        const diff = Math.atan2(Math.sin(v.yaw - camYaw), Math.cos(v.yaw - camYaw));
        camYaw += diff * Math.min(1, dt * 2.2);
      }
      audio.updateEngine(Math.abs(v.speed), true, !!v.sirenOn);
    } else {
      // On-foot third-person controller
      const spdBase = player.crouching ? 4.2 : sprint ? 12.2 : 7.8;
      const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
      const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
      const mx = fx * ay - rx * ax;
      const mz = fz * ay - rz * ax;
      const ml = Math.hypot(mx, mz);
      const moving = ml > 0.08;
      if (moving) {
        const nx = mx / ml, nz = mz / ml;
        player.vx = nx * spdBase;
        player.vz = nz * spdBase;
        const targetYaw = Math.atan2(nx, nz);
        const dYaw = Math.atan2(Math.sin(targetYaw - player.yaw), Math.cos(targetYaw - player.yaw));
        player.yaw += dYaw * Math.min(1, dt * 11);
      } else {
        player.vx *= Math.max(0, 1 - dt * 12);
        player.vz *= Math.max(0, 1 - dt * 12);
      }
      player.x += player.vx * dt;
      player.z += player.vz * dt;
      const floorY = world.getGroundY(player.x, player.z, state.inUnderground);
      if (jump && player.grounded) {
        player.vy = 8.4;
        player.grounded = false;
        player.crouching = false;
        audio.sfx('jump');
      }
      player.vy -= 22 * dt;
      player.y += player.vy * dt;
      if (player.y <= floorY) {
        player.y = floorY;
        player.vy = 0;
        player.grounded = true;
      }
      world.resolveCircleCollisions(player, 0.52, state.inUnderground);
      player.sprinting = sprint && moving && !player.crouching;
      playerMesh.position.set(player.x, player.y, player.z);
      playerMesh.rotation.y = player.yaw;
      animateCharacter(playerMesh, {
        speed: Math.hypot(player.vx, player.vz),
        moving, sprinting: player.sprinting, jumping: !player.grounded,
        crouching: player.crouching, holdingFlopper: state.flopperAmmo > 0,
      }, dt);
      if (moving && player.grounded) {
        player.stepT += dt * (player.sprinting ? 3.2 : 2.1);
        if (player.stepT >= 1) { player.stepT = 0; audio.sfx('footstep'); }
      }
    }

    // Update Chase Vehicle (Mission 7)
    if (chaseCar) {
      stepChaseVehicle(chaseCar, CHASE_WAYPOINTS, dt, world, isNight);
      const d = dist2(player.x, player.z, chaseCar.x, chaseCar.z);
      if (state.missionId === 7 && d < 9.5) {
        chaseCar.catchProgress = Math.min(1, (chaseCar.catchProgress || 0) + dt * (chaseCar.stunTimer > 0 ? 0.55 : 0.28));
        if (d < 4.8) chaseCar.ramSlowTimer = 2.0;
        if (chaseCar.catchProgress >= 1) {
          audio.sfx('mission_done');
          hud.toast('🚓 GETAWAY VAN CORNERED! Found a Free John Pork Protest Zone flyer inside!', 'news');
          scene.remove(chaseCar.mesh);
          const idx = vehicles.indexOf(chaseCar);
          if (idx >= 0) vehicles.splice(idx, 1);
          chaseCar = null;
          advanceMission(8);
        }
      }
    }

    // Update NPCs (patrols, Tim Cheese foot chase, Cheddar Bouncer stealth, Sir Flopper flopping!)
    for (const n of npcList) {
      if (n.stunTimer > 0) {
        n.stunTimer -= dt;
        n.stunned = n.stunTimer > 0;
      }
      let spd = 0;
      if (n.id === 'tim_cheese' && state.missionId === 5 && !n.stunned) {
        const dp = dist2(player.x, player.z, n.x, n.z);
        if (!state.timFleeing && dp < 12) {
          state.timFleeing = true;
          n.fleeing = true;
          hud.toast('🧀 TIM CHEESE BOLTED! Chase him down or press F to hit him with a Flopper!', 'news');
          audio.setMusicMode('chase');
        }
        if (state.timFleeing && dp < 38) {
          const dx = n.x - player.x, dz = n.z - player.z, dl = Math.hypot(dx, dz) || 1;
          spd = 6.2; // slower than player sprint (12.2) so catching him feels awesome!
          n.x += (dx / dl) * spd * dt;
          n.z += (dz / dl) * spd * dt;
          n.yaw = Math.atan2(dx, dz);
          world.resolveCircleCollisions(n, 0.55, false);
        }
      } else if (n.id === 'cheese_guard' && state.missionId === 6 && !n.stunned && !player.crouching) {
        if (dist2(player.x, player.z, n.x, n.z) < 5.5) {
          // Push player gently back outside doorway and hint to crouch or throw a Flopper!
          player.z = Math.min(player.z, 88);
          hud.toast('🧀 Cheddar Bouncer spotted you! Crouch (C) or throw a Flopper (F) to stun him!', 'news');
          audio.sfx('voice_blip', { voice: 'tim_cheese' });
        }
      } else if (n.patrol && n.patrol.length > 1 && !n.stunned && !n.talking) {
        const pt = n.patrol[n.patrolIdx % n.patrol.length];
        const dx = pt.x - n.x, dz = pt.z - n.z, dl = Math.hypot(dx, dz);
        if (dl < 1.2) n.patrolIdx = (n.patrolIdx + 1) % n.patrol.length;
        else {
          spd = 2.0;
          n.x += (dx / dl) * spd * dt;
          n.z += (dz / dl) * spd * dt;
          n.yaw = Math.atan2(dx, dz);
        }
      }
      n.mesh.position.set(n.x, n.y, n.z);
      n.mesh.rotation.y = n.yaw;
      animateCharacter(n.mesh, {
        speed: spd, moving: spd > 0.1, fleeing: !!n.fleeing,
        talking: !!n.talking, stunned: !!n.stunned,
        protesting: n.model === 'protester' || n.model === 'protest_leader',
      }, dt);
    }

    // Spooky Shadow Stalker (Mission 11 light horror)
    if (shadowNpc.active && state.missionId === 11) {
      const dx = player.x - shadowNpc.x, dz = player.z - shadowNpc.z, dl = Math.hypot(dx, dz) || 1;
      if (dl > 5.5 && dl < 35) {
        shadowNpc.x += (dx / dl) * 2.4 * dt;
        shadowNpc.z += (dz / dl) * 2.4 * dt;
      }
      shadowNpc.yaw = Math.atan2(dx, dz);
      shadowNpc.mesh.position.set(shadowNpc.x, 0, shadowNpc.z);
      shadowNpc.mesh.rotation.y = shadowNpc.yaw;
      animateCharacter(shadowNpc.mesh, { speed: 2.4, moving: true }, dt);
      shadowNpc.whisperT -= dt;
      if (dl < 14 && shadowNpc.whisperT <= 0) {
        shadowNpc.whisperT = 7.5;
        audio.sfx('horror_sting');
        hud.toast('👻 Whisper in the fog: “W H Y   D I D   Y O U   D E C L I N E ?”', 'news');
      }
    }

    // Co-op AI Partner ("Agent Hammy")
    if (partner.active) {
      const targetX = player.x - Math.sin(player.yaw) * 3.0 + Math.cos(player.yaw) * 1.8;
      const targetZ = player.z - Math.cos(player.yaw) * 3.0 - Math.sin(player.yaw) * 1.8;
      const dx = targetX - partner.x, dz = targetZ - partner.z, dl = Math.hypot(dx, dz);
      const pspd = dl > 3.5 ? 10.5 : dl > 1.2 ? 5.2 : 0;
      if (pspd > 0) {
        partner.x += (dx / dl) * pspd * dt;
        partner.z += (dz / dl) * pspd * dt;
        partner.yaw = Math.atan2(dx, dz);
      }
      partner.y = state.inUnderground ? WORLD_CONFIG.underground.floorY : 0;
      partner.mesh.position.set(partner.x, partner.y, partner.z);
      partner.mesh.rotation.y = partner.yaw;
      animateCharacter(partner.mesh, { speed: pspd, moving: pspd > 0.2, sprinting: pspd > 8, holdingFlopper: true }, dt);
    }

    // Update Thrown Flopper Projectiles
    updateFlopperProjectiles(flopperProjectiles, dt, world, [...npcList, ...(chaseCar ? [chaseCar] : [])], (target) => {
      audio.sfx('flopper_splat');
      if (target && target.isChaseTarget) {
        target.stunTimer = 4.0;
        hud.toast('🐟 DIRECT FLOPPER HIT ON GETAWAY VAN! It’s spinning out!', 'ok');
      } else if (target) {
        hud.toast(`🐟 SPLAT! ${target.name || 'Suspect'} stunned by The Flopper!`, 'ok');
      }
    });
    for (let i = flopperProjectiles.length - 1; i >= 0; i--) {
      if (flopperProjectiles[i].dead) {
        scene.remove(flopperProjectiles[i].mesh);
        flopperProjectiles.splice(i, 1);
      }
    }

    // Auto-trigger Mission 1 Plaza arrival
    if (state.missionId === 1 && state.stepFlags.m1_call && dist2(player.x, player.z, 0, 12) < 12) {
      advanceMission(2);
    }

    // Occasional hilarious random meme phone calls during exploration (after Mission 2)
    if (state.missionId >= 3 && !phone.isCallActive() && !phone.isOpen() && !hud.isDialogueOpen()) {
      state.randomCallTimer -= dt;
      if (state.randomCallTimer <= 0) {
        state.randomCallTimer = 95 + Math.random() * 55;
        const pick = RANDOM_CALL_IDS[Math.floor(Math.random() * RANDOM_CALL_IDS.length)];
        triggerStoryCall(pick);
      }
    }

    // Third-person chase camera
    const camDist = player.vehicle ? 10.2 : 6.4;
    const lookH = player.vehicle ? 1.8 : player.crouching ? 1.1 : 1.55;
    const cx = player.x - Math.sin(camYaw) * Math.cos(camPitch) * camDist;
    const cz = player.z - Math.cos(camYaw) * Math.cos(camPitch) * camDist;
    const cy = player.y + lookH + Math.sin(camPitch) * camDist;
    const minY = world.getGroundY(cx, cz, state.inUnderground) + 0.65;
    camera.position.set(cx, Math.max(minY, state.inUnderground ? Math.min(cy, WORLD_CONFIG.underground.floorY + 6.5) : cy), cz);
    camera.lookAt(player.x, player.y + lookH, player.z);

    world.update(dt, simTime, { playerPos: player, inUnderground: state.inUnderground });

    // HUD Update
    const curZone = getZoneAt(player.x, player.z, state.inUnderground);
    lastPrompt = findNearestInteractable();
    const mTgt = state.customWaypoint || getObjectiveTarget();
    hud.update({
      player,
      npcs: npcList,
      vehicles,
      inUnderground: state.inUnderground,
      zoneName: curZone ? curZone.name : 'Porksville',
      hour: settings.hour,
      mission: currentMission(),
      objectiveText: getObjectiveText(),
      missionTarget: getObjectiveTarget(),
      customWaypoint: state.customWaypoint,
      targetDist: mTgt ? dist2(player.x, player.z, mTgt.x, mTgt.z) : null,
      level: state.level,
      rank: rankForLevel(state.level),
      xp: state.xp,
      xpPct: state.xp / xpNeeded(state.level),
      flopperAmmo: state.flopperAmmo,
      goldenFloppers: state.goldenFloppers.length,
      hasUnread: state.messages.some((m) => m.unread),
      prompt: lastPrompt,
      vehicle: player.vehicle,
    });
  }

  // ------------------------------------------------------------------ Render Loop
  let lastT = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    if (window.JP_HOLD_RAF) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    stepSim(dt);
    renderer.render(scene, camera);
  }

  // ------------------------------------------------------------------ Test & Debug API (window.JP)
  window.JP = {
    ready: true,
    state,
    player,
    world,
    vehicles,
    npcList,
    camera,
    phone,
    hud,
    startNewGame,
    advanceMission,
    triggerStoryCall,
    triggerEnding,
    throwFlopper,
    handleInteract,
    setTimeOfDay: (h) => { settings.hour = h; settings.timeCycle = false; world.setTimeOfDay(h); },
    setWeather: (w) => { settings.weather = w; world.setWeather(w); },
    teleport: (x, y, z, yaw = Math.PI, under = false) => {
      state.inUnderground = under;
      player.vehicle = null; playerMesh.visible = true;
      player.x = x; player.y = y; player.z = z; player.yaw = yaw;
      camYaw = yaw;
    },
    frame: (dt = 1 / 60, n = 1) => {
      for (let i = 0; i < n; i++) stepSim(dt);
      renderer.render(scene, camera);
    },
    info: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      missionId: state.missionId,
      screen: state.screen,
      flopperAmmo: state.flopperAmmo,
      goldenFloppers: state.goldenFloppers.length,
      npcs: npcList.length,
      vehicles: vehicles.length,
    }),
  };

  if (boot) boot.classList.add('hidden');
  hud.showScreen('title');
  stepSim(0.016);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

init().catch((e) => {
  console.error(e);
  const f = document.getElementById('jp-fatal');
  const b = document.getElementById('jp-boot');
  if (b) b.classList.add('hidden');
  if (f) { f.classList.remove('hidden'); f.textContent = 'THE HUNT FOR JOHN PORK failed to load: ' + (e && e.message ? e.message : e); }
});
