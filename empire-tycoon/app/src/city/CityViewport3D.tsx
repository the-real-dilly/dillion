import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Sun,
  Moon,
  Sunset,
  Clock,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Lock,
  Sparkles,
  Building2,
  X,
} from 'lucide-react';
import { ALL_BUSINESSES, BUSINESS_BY_ID, DISTRICTS, LANDMARKS } from '../data/businesses';
import { D, formatMoney, formatRate } from '../engine/decimal';
import { computeGlobalModifiers, getBusinessMetrics } from '../engine/economy';
import type { DistrictId } from '../engine/types';
import { useGameStore } from '../store/useGameStore';

const BLOCK_W = 24;
const BLOCK_D = 24;
const GAP = 4;
const STEP_X = BLOCK_W + GAP;
const STEP_Z = BLOCK_D + GAP;

function districtOrigin(col: number, row: number): [number, number] {
  const x = (col - 1.5) * STEP_X;
  const z = (row - 0.5) * STEP_Z;
  return [x, z];
}

// Compute deterministic lot slots within each district for every business
function buildLotMap(): Record<string, { x: number; z: number; district: DistrictId }> {
  const perDistrict: Record<string, string[]> = {};
  for (const b of ALL_BUSINESSES) {
    if (!perDistrict[b.district]) perDistrict[b.district] = [];
    perDistrict[b.district].push(b.id);
  }
  const map: Record<string, { x: number; z: number; district: DistrictId }> = {};
  const offsets: [number, number][] = [
    [-6.2, -5.8],
    [0.0, -5.8],
    [6.2, -5.8],
    [-6.2, 0.5],
    [6.2, 0.5],
    [-6.2, 6.4],
    [0.0, 6.4],
    [6.2, 6.4],
    [-3.1, -2.5],
    [3.1, -2.5],
    [-3.1, 3.4],
    [3.1, 3.4],
  ];
  for (const d of DISTRICTS) {
    const [ox, oz] = districtOrigin(d.gridCol, d.gridRow);
    const list = perDistrict[d.id] || [];
    list.forEach((bizId, idx) => {
      const [lx, lz] = offsets[idx % offsets.length];
      map[bizId] = { x: ox + lx, z: oz + lz, district: d.id };
    });
  }
  return map;
}

const LOT_MAP = buildLotMap();

function ownershipTier(owned: number): number {
  if (owned <= 0) return 0;
  if (owned < 10) return 1;
  if (owned < 50) return 2;
  if (owned < 200) return 3;
  return 4;
}

function createWindowTexture(colorHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 6; y < 122; y += 16) {
    for (let x = 6; x < 122; x += 14) {
      ctx.fillStyle = (x + y) % 3 === 0 ? colorHex : '#cbd5e1';
      ctx.globalAlpha = 0.72 + ((x * 7 + y * 3) % 28) / 100;
      ctx.fillRect(x, y, 8, 9);
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildBusinessMesh(
  bizId: string,
  tier: number,
  windowMatPool: THREE.MeshStandardMaterial[],
): THREE.Group {
  const def = BUSINESS_BY_ID[bizId];
  const g = new THREE.Group();
  g.userData.businessId = bizId;
  const accent = new THREE.Color(def?.accentColor || '#10b981');
  const bodyMat = new THREE.MeshStandardMaterial({
    color: tier >= 3 ? 0x1e293b : 0x263449,
    roughness: tier >= 3 ? 0.25 : 0.6,
    metalness: tier >= 3 ? 0.65 : 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accent,
    roughness: 0.35,
    metalness: 0.35,
    emissive: accent,
    emissiveIntensity: 0.22,
  });
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: accent,
    emissiveMap: createWindowTexture(def?.accentColor || '#38bdf8'),
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.75,
  });
  windowMatPool.push(winMat);

  if (tier === 0) {
    // Empty prepared commercial parcel
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.12, 3.8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }),
    );
    pad.position.y = 0.06;
    g.add(pad);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), accentMat);
    marker.position.y = 0.3;
    g.add(marker);
    return g;
  }

  // Base plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.26, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x141d2e, roughness: 0.8 }),
  );
  plinth.position.y = 0.13;
  plinth.receiveShadow = true;
  g.add(plinth);

  const style = def?.buildingStyle || 'tower';

  if (tier === 1) {
    if (style === 'stand' || style === 'kiosk') {
      const booth = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.8), bodyMat);
      booth.position.y = 0.95;
      booth.castShadow = true;
      g.add(booth);
      const awning = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 2.2), accentMat);
      awning.position.set(0, 1.85, 0.1);
      awning.rotation.x = 0.18;
      awning.castShadow = true;
      g.add(awning);
    } else if (style === 'wash' || style === 'station') {
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.32, 2.8), accentMat);
      canopy.position.y = 2.0;
      canopy.castShadow = true;
      g.add(canopy);
      for (const sx of [-1.4, 1.4]) {
        for (const sz of [-1.0, 1.0]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.8, 8), bodyMat);
          p.position.set(sx, 1.1, sz);
          g.add(p);
        }
      }
      const kiosk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.3), winMat);
      kiosk.position.set(0, 0.9, -0.4);
      g.add(kiosk);
    } else if (style === 'bank') {
      const hall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.5, 3.0), bodyMat);
      hall.position.y = 1.5;
      hall.castShadow = true;
      g.add(hall);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.0, 4), accentMat);
      roof.position.y = 3.25;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
    } else {
      const h = style === 'tech' || style === 'orbital' ? 3.2 : 2.1;
      const box = new THREE.Mesh(new THREE.BoxGeometry(3.1, h, 3.0), winMat);
      box.position.y = h / 2 + 0.25;
      box.castShadow = true;
      g.add(box);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.28, 3.2), accentMat);
      trim.position.y = h + 0.36;
      g.add(trim);
    }
  } else if (tier === 2) {
    // Mid-rise multi-story building
    const h = 4.6;
    const main = new THREE.Mesh(new THREE.BoxGeometry(3.4, h, 3.4), winMat);
    main.position.y = h / 2 + 0.25;
    main.castShadow = true;
    g.add(main);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 2.2), bodyMat);
    wing.position.set(1.1, 1.65, 0.8);
    wing.castShadow = true;
    g.add(wing);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.3, 3.6), accentMat);
    crown.position.y = h + 0.4;
    g.add(crown);
  } else if (tier === 3) {
    // Sleek corporate skyscraper with architectural setback
    const h1 = 6.2;
    const h2 = 3.2;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(3.6, h1, 3.6), winMat);
    lower.position.y = h1 / 2 + 0.25;
    lower.castShadow = true;
    g.add(lower);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.5, h2, 2.5), winMat);
    upper.position.y = h1 + h2 / 2 + 0.25;
    upper.castShadow = true;
    g.add(upper);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.28, 2.7), accentMat);
    band.position.y = h1 + h2 + 0.35;
    g.add(band);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1.6, 8), accentMat);
    mast.position.y = h1 + h2 + 1.2;
    g.add(mast);
  } else {
    // Tier 4: Iconic Supertall Gold-Crowned Empire Megatower
    const h1 = 7.4;
    const h2 = 4.8;
    const h3 = 2.6;
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(3.8, h1, 3.8), winMat);
    b1.position.y = h1 / 2 + 0.25;
    b1.castShadow = true;
    g.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, h2, 2.8), winMat);
    b2.position.y = h1 + h2 / 2 + 0.25;
    b2.castShadow = true;
    g.add(b2);
    const b3 = new THREE.Mesh(new THREE.BoxGeometry(1.9, h3, 1.9), bodyMat);
    b3.position.y = h1 + h2 + h3 / 2 + 0.25;
    b3.castShadow = true;
    g.add(b3);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.85,
      roughness: 0.2,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
    });
    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.4, 2.15), goldMat);
    crown.position.y = h1 + h2 + h3 + 0.42;
    g.add(crown);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 3.0, 6), goldMat);
    spire.position.y = h1 + h2 + h3 + 2.1;
    g.add(spire);
  }

  g.traverse((obj) => {
    obj.userData.businessId = bizId;
  });
  return g;
}

export const CityViewport3D: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedBizId, setSelectedBizId] = useState<string | null>(null);
  const [focusDistrict, setFocusDistrict] = useState<DistrictId | null>(null);

  const game = useGameStore((s) => s.game);
  const buyBusiness = useGameStore((s) => s.buyBusiness);
  const unlockDistrict = useGameStore((s) => s.unlockDistrict);
  const buildLandmark = useGameStore((s) => s.buildLandmark);
  const updateSettings = useGameStore((s) => s.updateSettings);

  // Compact reactive fingerprint so 3D scene rebuilds ONLY when visual city state changes!
  const citySignature = useMemo(() => {
    const tiers = ALL_BUSINESSES.map((b) => ownershipTier(game.businesses[b.id]?.owned ?? 0)).join(',');
    const dists = game.unlockedDistricts.join(',');
    const lms = game.landmarks.join(',');
    return `${tiers}|${dists}|${lms}|hq:${game.corporate.formed ? game.corporate.hqLevel : 0}|sp:${game.space.unlocked ? 1 : 0}`;
  }, [game.businesses, game.unlockedDistricts, game.landmarks, game.corporate.formed, game.corporate.hqLevel, game.space.unlocked]);

  const cameraCtrlRef = useRef<{
    target: THREE.Vector3;
    zoom: number;
    angle: number;
  }>({
    target: new THREE.Vector3(-4, 2, 0),
    zoom: 1.32,
    angle: Math.PI / 4,
  });

  const dayModeRef = useRef(game.settings.cityDayNightMode);
  dayModeRef.current = game.settings.cityDayNightMode;

  const latestBuiltRef = useRef<Record<string, number>>({});
  for (const b of ALL_BUSINESSES) {
    latestBuiltRef.current[b.id] = game.businesses[b.id]?.lastBuiltAt ?? 0;
  }

  const sceneRefs = useRef<{
    dynamicGroup: THREE.Group | null;
    windowMats: THREE.MeshStandardMaterial[];
    rocket: THREE.Group | null;
    hqBeacon: THREE.Mesh | null;
    buildingGroups: Map<string, THREE.Group>;
  }>({
    dynamicGroup: null,
    windowMats: [],
    rocket: null,
    hqBeacon: null,
    buildingGroups: new Map(),
  });

  // Boot Three.js Renderer + Ground + Traffic + Pedestrians + Animation Loop
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1528);
    scene.fog = new THREE.FogExp2(0x0b1528, 0.0028);

    const w = el.clientWidth || 900;
    const h = el.clientHeight || 540;
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.5, 500);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    // Dynamic Lighting (Day / Sunset / Night)
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5e0, 1.75);
    sun.position.set(45, 70, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -82;
    sun.shadow.camera.right = 82;
    sun.shadow.camera.top = 82;
    sun.shadow.camera.bottom = -82;
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rim.position.set(-55, 34, -45);
    scene.add(rim);

    // Waterfront ocean plane around metropolis
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0c3457,
      roughness: 0.22,
      metalness: 0.58,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.65;
    scene.add(water);

    // Island foundation slab + Seawall promenade
    const island = new THREE.Mesh(
      new THREE.BoxGeometry(STEP_X * 4 + 10, 1.1, STEP_Z * 2 + 10),
      new THREE.MeshStandardMaterial({ color: 0x26354a, roughness: 0.78, metalness: 0.12 }),
    );
    island.position.y = -0.55;
    island.receiveShadow = true;
    scene.add(island);

    // Asphalt highway strips between districts
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x283548, roughness: 0.8 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const hRoad = new THREE.Mesh(new THREE.BoxGeometry(STEP_X * 4 + 6, 0.06, 3.8), roadMat);
    hRoad.position.set(0, 0.02, 0);
    hRoad.receiveShadow = true;
    scene.add(hRoad);

    for (let sx = -52; sx <= 52; sx += 5) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.07, 0.18), stripeMat);
      dash.position.set(sx, 0.03, 0);
      scene.add(dash);
    }
    for (const col of [-1, 0, 1]) {
      const vRoad = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.06, STEP_Z * 2 + 6), roadMat);
      vRoad.position.set(col * STEP_X, 0.02, 0);
      vRoad.receiveShadow = true;
      scene.add(vRoad);
      for (let sz = -26; sz <= 26; sz += 5) {
        if (Math.abs(sz) < 2.2) continue;
        const vDash = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 2.0), stripeMat);
        vDash.position.set(col * STEP_X, 0.03, sz);
        scene.add(vDash);
      }
    }

    // Traffic vehicles driving along main avenues
    const cars: { mesh: THREE.Group; axis: 'x' | 'z'; lane: number; pos: number; dir: number; speed: number }[] = [];
    const carColors = [0x10b981, 0xfacc15, 0x38bdf8, 0xf97316, 0xe2e8f0, 0xef4444];
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    for (let i = 0; i < 20; i++) {
      const cg = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.42, 0.62),
        new THREE.MeshStandardMaterial({ color: carColors[i % carColors.length], roughness: 0.35, metalness: 0.45 }),
      );
      body.position.y = 0.28;
      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.32, 0.54),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }),
      );
      cab.position.set(-0.05, 0.55, 0);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.48), headMat);
      hl.position.set(0.58, 0.28, 0);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.48), tailMat);
      tl.position.set(-0.58, 0.28, 0);
      cg.add(body, cab, hl, tl);
      scene.add(cg);

      const isX = i < 12;
      const dir = i % 2 === 0 ? 1 : -1;
      const lane = isX ? (dir > 0 ? 0.85 : -0.85) : [-STEP_X, 0, STEP_X][i % 3] + (dir > 0 ? 0.85 : -0.85);
      cars.push({
        mesh: cg,
        axis: isX ? 'x' : 'z',
        lane,
        pos: ((i * 19) % 90) - 45,
        dir,
        speed: 4.5 + (i % 4) * 1.4,
      });
    }

    // Animated pedestrians strolling avenues
    const peds: { mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number; radius: number }[] = [];
    const pedGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.65, 6);
    for (let i = 0; i < 28; i++) {
      const d = DISTRICTS[i % DISTRICTS.length];
      const [ox, oz] = districtOrigin(d.gridCol, d.gridRow);
      const pm = new THREE.Mesh(
        pedGeo,
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x34d399 : 0xfbbf24, roughness: 0.6 }),
      );
      pm.position.set(ox, 0.36, oz);
      scene.add(pm);
      peds.push({
        mesh: pm,
        baseX: ox + ((i * 7) % 14) - 7,
        baseZ: oz + ((i * 11) % 14) - 7,
        phase: i * 0.9,
        radius: 1.5 + (i % 3) * 0.8,
      });
    }

    // Dynamic buildings/districts/landmarks layer
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    sceneRefs.current.dynamicGroup = dynamicGroup;

    // Multi-touch pinch-zoom, 1-finger/mouse drag pan, wheel zoom & building raycast tap
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const activePointers = new Map<number, { x: number; y: number }>();
    let dragging = false;
    let moved = 0;
    let lastX = 0;
    let lastY = 0;
    let lastPinchDist = 0;

    const getPinchDist = () => {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return 0;
      return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    };

    const onDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        dragging = true;
        moved = 0;
        lastX = e.clientX;
        lastY = e.clientY;
      } else if (activePointers.size === 2) {
        dragging = false;
        moved = 999; // Suppress tap raycast during pinch
        lastPinchDist = getPinchDist();
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        const dist = getPinchDist();
        if (lastPinchDist > 10 && dist > 10) {
          const ratio = lastPinchDist / dist;
          const ctrl = cameraCtrlRef.current;
          ctrl.zoom = Math.max(0.48, Math.min(1.85, ctrl.zoom * ratio));
        }
        lastPinchDist = dist;
        return;
      }
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      moved += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      const ctrl = cameraCtrlRef.current;
      const panScale = 0.085 * ctrl.zoom;
      const cos = Math.cos(ctrl.angle);
      const sin = Math.sin(ctrl.angle);
      ctrl.target.x = Math.max(-52, Math.min(52, ctrl.target.x - (dx * cos - dy * sin) * panScale));
      ctrl.target.z = Math.max(-28, Math.min(28, ctrl.target.z - (dx * sin + dy * cos) * panScale));
    };
    const onUp = (e: PointerEvent) => {
      const wasSingle = activePointers.size === 1;
      activePointers.delete(e.pointerId);
      if (activePointers.size === 1) {
        const rem = Array.from(activePointers.values())[0];
        lastX = rem.x;
        lastY = rem.y;
        dragging = true;
        lastPinchDist = 0;
        return;
      }
      if (!dragging && !wasSingle) return;
      dragging = false;
      if (wasSingle && moved < 10) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(dynamicGroup.children, true);
        for (const h of hits) {
          const bid = h.object.userData?.businessId as string | undefined;
          if (bid && BUSINESS_BY_ID[bid]) {
            setSelectedBizId(bid);
            break;
          }
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const ctrl = cameraCtrlRef.current;
      ctrl.zoom = Math.max(0.48, Math.min(1.85, ctrl.zoom + (e.deltaY > 0 ? 0.1 : -0.1)));
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      if (!el) return;
      const nw = el.clientWidth || 900;
      const nh = el.clientHeight || 540;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    // Floating 3D golden/emerald revenue orbs rising from active buildings
    const revOrbs: { mesh: THREE.Mesh; speed: number; phase: number; bizIdx: number }[] = [];
    const orbGeo = new THREE.SphereGeometry(0.28, 8, 8);
    const orbGoldMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 });
    const orbGreenMat = new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.9 });
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(orbGeo, i % 2 === 0 ? orbGoldMat : orbGreenMat);
      m.visible = false;
      scene.add(m);
      revOrbs.push({ mesh: m, speed: 3.2 + (i % 5) * 0.7, phase: i * 0.65, bizIdx: i });
    }

    // Smooth camera interpolation state
    const camCurTarget = cameraCtrlRef.current.target.clone();
    let camCurZoom = cameraCtrlRef.current.zoom;
    let camCurAngle = cameraCtrlRef.current.angle;

    // Animation loop
    let rafId = 0;
    let prevT = performance.now();
    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prevT) / 1000);
      prevT = now;
      const tSec = now / 1000;

      // Smoothly glide camera isometric placement toward target/zoom/angle
      const ctrl = cameraCtrlRef.current;
      const smooth = 1 - Math.exp(-8 * dt);
      camCurTarget.lerp(ctrl.target, smooth);
      camCurZoom += (ctrl.zoom - camCurZoom) * smooth;
      camCurAngle += (ctrl.angle - camCurAngle) * smooth;

      const dist = 62 * camCurZoom;
      camera.position.set(
        camCurTarget.x + Math.cos(camCurAngle) * dist,
        44 * camCurZoom,
        camCurTarget.z + Math.sin(camCurAngle) * dist,
      );
      camera.lookAt(camCurTarget);

      // Day / Sunset / Night dynamic lighting cycle
      const mode = dayModeRef.current;
      let phase = (tSec * 0.045) % 1; // 0..1 full cycle in ~22s when auto
      if (mode === 'day') phase = 0.25;
      else if (mode === 'sunset') phase = 0.52;
      else if (mode === 'night') phase = 0.82;

      const daylight = Math.max(0, Math.sin(phase * Math.PI * 2));
      const sunsetGlow = Math.exp(-Math.pow((phase - 0.52) / 0.1, 2));
      const nightFactor = Math.max(0, 1 - daylight - sunsetGlow * 0.45);

      sun.position.set(
        Math.cos(phase * Math.PI * 2) * 80,
        20 + daylight * 62 + sunsetGlow * 14,
        Math.sin(phase * Math.PI * 2) * 58,
      );
      sun.intensity = 0.65 + daylight * 1.65 + sunsetGlow * 1.15;
      sun.color.setRGB(
        1.0,
        0.58 + daylight * 0.40 + sunsetGlow * 0.10,
        0.38 + daylight * 0.58 - sunsetGlow * 0.22,
      );
      hemi.intensity = 0.62 + daylight * 0.85 + sunsetGlow * 0.40;
      hemi.color.setRGB(
        0.45 + daylight * 0.45 + sunsetGlow * 0.48,
        0.58 + daylight * 0.35 + sunsetGlow * 0.06,
        0.85 + daylight * 0.14 - sunsetGlow * 0.28,
      );
      rim.intensity = 0.5 + nightFactor * 0.55 + sunsetGlow * 0.45;
      rim.color.setRGB(
        0.18 + sunsetGlow * 0.78,
        0.55 + sunsetGlow * 0.05,
        0.92 - sunsetGlow * 0.48,
      );

      const skyR = 0.04 + daylight * 0.22 + sunsetGlow * 0.42;
      const skyG = 0.07 + daylight * 0.38 + sunsetGlow * 0.18;
      const skyB = 0.15 + daylight * 0.56 + sunsetGlow * 0.16;
      (scene.background as THREE.Color).setRGB(skyR, skyG, skyB);
      (scene.fog as THREE.FogExp2).color.setRGB(skyR, skyG, skyB);
      waterMat.color.setRGB(
        0.04 + daylight * 0.09 + sunsetGlow * 0.20,
        0.15 + daylight * 0.24 + sunsetGlow * 0.08,
        0.28 + daylight * 0.34 + sunsetGlow * 0.08,
      );

      for (const wm of sceneRefs.current.windowMats) {
        wm.emissiveIntensity = 0.24 + sunsetGlow * 0.62 + nightFactor * 1.08;
      }

      // Move cars
      for (const c of cars) {
        c.pos += c.dir * c.speed * dt;
        const limit = c.axis === 'x' ? 56 : 28;
        if (c.pos > limit) c.pos = -limit;
        if (c.pos < -limit) c.pos = limit;
        if (c.axis === 'x') {
          c.mesh.position.set(c.pos, 0.05, c.lane);
          c.mesh.rotation.y = c.dir > 0 ? 0 : Math.PI;
        } else {
          c.mesh.position.set(c.lane, 0.05, c.pos);
          c.mesh.rotation.y = c.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        }
      }

      // Move pedestrians
      for (const p of peds) {
        const a = tSec * 0.9 + p.phase;
        p.mesh.position.set(
          p.baseX + Math.cos(a) * p.radius,
          0.36 + Math.abs(Math.sin(a * 4)) * 0.08,
          p.baseZ + Math.sin(a) * p.radius,
        );
      }

      // Construction elastic rise animation for recently purchased buildings!
      const wallNow = Date.now();
      const activeBuildingList: THREE.Group[] = [];
      for (const [bid, grp] of sceneRefs.current.buildingGroups.entries()) {
        if (grp.userData.owned) activeBuildingList.push(grp);
        const builtAt = latestBuiltRef.current[bid] || 0;
        const age = (wallNow - builtAt) / 1000;
        if (age >= 0 && age < 1.2) {
          const ease = 1 - Math.pow(1 - age / 1.2, 3);
          const overshoot = age > 0.7 ? Math.sin(((age - 0.7) / 0.5) * Math.PI) * 0.08 : 0;
          grp.scale.y = Math.max(0.15, ease + overshoot);
        } else if (grp.scale.y !== 1) {
          grp.scale.y = 1;
        }
      }

      // Animate rising gold/emerald revenue orbs floating above active skyscrapers
      if (activeBuildingList.length > 0) {
        for (const o of revOrbs) {
          const grp = activeBuildingList[o.bizIdx % activeBuildingList.length];
          const progress = (tSec * 0.42 + o.phase) % 1;
          const swirl = tSec * 2.2 + o.phase * 3;
          o.mesh.visible = true;
          o.mesh.position.set(
            grp.position.x + Math.cos(swirl) * 1.1,
            2.5 + progress * 14.5,
            grp.position.z + Math.sin(swirl) * 1.1,
          );
          const sc = Math.sin(progress * Math.PI) * 1.15;
          o.mesh.scale.setScalar(Math.max(0.05, sc));
        }
      }

      // HQ beacon spin + pulse + Spaceport rocket periodic launch animation
      if (sceneRefs.current.hqBeacon) {
        sceneRefs.current.hqBeacon.rotation.y = tSec * 1.5;
        const pulse = 1 + Math.sin(tSec * 3.5) * 0.07;
        sceneRefs.current.hqBeacon.scale.set(pulse, pulse, pulse);
      }
      if (sceneRefs.current.rocket) {
        const cycle = tSec % 10;
        const alt = cycle > 5.5 ? Math.pow(cycle - 5.5, 2.25) * 3.6 : 0;
        sceneRefs.current.rocket.position.y = 0.25 + alt;
        sceneRefs.current.rocket.visible = cycle < 9.5;
        const flame = sceneRefs.current.rocket.children[2];
        if (flame) {
          const fScale = cycle > 5.2 ? 0.9 + Math.sin(tSec * 38) * 0.35 : 0.25;
          flame.scale.set(1, fScale, 1);
        }
      }

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      renderer.forceContextLoss();
      renderer.dispose();
      el.innerHTML = '';
    };
  }, []);

  // Rebuild dynamic city districts, businesses, HQ, and landmarks only when citySignature changes
  useEffect(() => {
    const dyn = sceneRefs.current.dynamicGroup;
    if (!dyn) return;
    while (dyn.children.length > 0) dyn.remove(dyn.children[0]);
    sceneRefs.current.windowMats = [];
    sceneRefs.current.buildingGroups.clear();
    sceneRefs.current.rocket = null;
    sceneRefs.current.hqBeacon = null;

    const gState = useGameStore.getState().game;

    // 1. Districts base slabs, trees, streetlights
    for (const d of DISTRICTS) {
      const [ox, oz] = districtOrigin(d.gridCol, d.gridRow);
      const unlocked = gState.unlockedDistricts.includes(d.id);
      const baseColor = unlocked ? new THREE.Color(d.groundColor).lerp(new THREE.Color(0x475569), 0.35) : new THREE.Color(0x162033);
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(BLOCK_W, 0.24, BLOCK_D),
        new THREE.MeshStandardMaterial({
          color: baseColor,
          roughness: 0.82,
          metalness: 0.08,
        }),
      );
      slab.position.set(ox, 0.12, oz);
      slab.receiveShadow = true;
      dyn.add(slab);

      // Perimeter curb accent
      const borderMat = new THREE.MeshStandardMaterial({
        color: unlocked ? new THREE.Color(d.accentColor) : 0x334155,
        emissive: unlocked ? new THREE.Color(d.accentColor) : 0x000000,
        emissiveIntensity: unlocked ? 0.5 : 0,
      });
      const border = new THREE.Mesh(new THREE.BoxGeometry(BLOCK_W + 0.35, 0.09, BLOCK_D + 0.35), borderMat);
      border.position.set(ox, 0.045, oz);
      dyn.add(border);

      if (unlocked) {
        // Trees & warm streetlights on corners
        for (const [tx, tz] of [
          [-10.2, -10.2],
          [10.2, -10.2],
          [-10.2, 10.2],
          [10.2, 10.2],
        ]) {
          const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.2, 1.0, 6),
            new THREE.MeshStandardMaterial({ color: 0x5c4033 }),
          );
          trunk.position.set(ox + tx, 0.65, oz + tz);
          const foliage = new THREE.Mesh(
            new THREE.ConeGeometry(0.85, 2.0, 7),
            new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.8 }),
          );
          foliage.position.set(ox + tx, 1.9, oz + tz);
          foliage.castShadow = true;
          dyn.add(trunk, foliage);

          // Streetlamp
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.08, 2.2, 6),
            new THREE.MeshStandardMaterial({ color: 0x64748b }),
          );
          pole.position.set(ox + tx * 0.84, 1.2, oz + tz * 0.84);
          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xfef08a }),
          );
          bulb.position.set(ox + tx * 0.84, 2.35, oz + tz * 0.84);
          dyn.add(pole, bulb);
        }
      }
    }

    // 2. Business Buildings
    for (const b of ALL_BUSINESSES) {
      const lot = LOT_MAP[b.id];
      if (!lot) continue;
      const distUnlocked = gState.unlockedDistricts.includes(lot.district);
      const owned = gState.businesses[b.id]?.owned ?? 0;
      if (!distUnlocked && owned === 0) continue;
      const tier = ownershipTier(owned);
      const mesh = buildBusinessMesh(b.id, tier, sceneRefs.current.windowMats);
      mesh.userData.owned = owned > 0;
      mesh.position.set(lot.x, 0.22, lot.z);
      dyn.add(mesh);
      sceneRefs.current.buildingGroups.set(b.id, mesh);
    }

    // 3. Visible Corporate Headquarters Tower (grows with hqLevel!)
    if (gState.corporate.formed) {
      const targetDist = gState.unlockedDistricts.includes('global_hq')
        ? DISTRICTS.find((d) => d.id === 'global_hq')!
        : DISTRICTS[0];
      const [hx, hz] = districtOrigin(targetDist.gridCol, targetDist.gridRow);
      const hqH = 5.5 + gState.corporate.hqLevel * 2.2;
      const hqGroup = new THREE.Group();
      const hqMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.8,
        roughness: 0.18,
        emissive: 0xeab308,
        emissiveMap: createWindowTexture('#facc15'),
        emissiveIntensity: 0.55,
      });
      sceneRefs.current.windowMats.push(hqMat);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, hqH, 4.4), hqMat);
      tower.position.y = hqH / 2 + 0.22;
      tower.castShadow = true;
      hqGroup.add(tower);

      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        metalness: 0.9,
        roughness: 0.15,
        emissive: 0xd97706,
        emissiveIntensity: 0.4,
      });
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.3, 1.1, 8), goldMat);
      crown.position.y = hqH + 0.8;
      hqGroup.add(crown);

      const beacon = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.14, 8, 24), goldMat);
      beacon.position.y = hqH + 1.5;
      beacon.rotation.x = Math.PI / 2;
      hqGroup.add(beacon);
      sceneRefs.current.hqBeacon = beacon;

      hqGroup.position.set(hx, 0, hz);
      dyn.add(hqGroup);
    }

    // 4. Unlockable Landmarks
    for (const lm of LANDMARKS) {
      if (!gState.landmarks.includes(lm.id)) continue;
      const dist = DISTRICTS.find((d) => d.id === lm.district);
      if (!dist) continue;
      const [lx, lz] = districtOrigin(dist.gridCol, dist.gridRow);
      const goldMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        metalness: 0.85,
        roughness: 0.2,
        emissive: 0xb45309,
        emissiveIntensity: 0.3,
      });
      if (lm.id === 'orbital_tether') {
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.45, 70, 12),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.72 }),
        );
        beam.position.set(lx, 35, lz);
        dyn.add(beam);
      } else {
        const monument = new THREE.Mesh(
          new THREE.OctahedronGeometry(lm.id === 'apex_spire' ? 2.4 : 1.5, 0),
          goldMat,
        );
        monument.position.set(lx, lm.id === 'apex_spire' ? 14 : 4.2, lz);
        const pedestal = new THREE.Mesh(
          new THREE.CylinderGeometry(1.6, 2.1, lm.id === 'apex_spire' ? 11 : 2.6, 8),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 }),
        );
        pedestal.position.set(lx, lm.id === 'apex_spire' ? 5.6 : 1.4, lz);
        dyn.add(pedestal, monument);
      }
    }

    // 5. Spaceport Launchpad + Animated Orbital Rocket
    if (gState.unlockedDistricts.includes('spaceport') || gState.space.unlocked) {
      const sp = DISTRICTS.find((d) => d.id === 'spaceport')!;
      const [sx, sz] = districtOrigin(sp.gridCol, sp.gridRow);
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 4.8, 0.5, 16),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 }),
      );
      pad.position.set(sx, 0.35, sz);
      dyn.add(pad);

      const rocket = new THREE.Group();
      const hull = new THREE.Mesh(
        new THREE.CylinderGeometry(0.65, 0.85, 5.4, 12),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.3 }),
      );
      hull.position.y = 3.2;
      const nose = new THREE.Mesh(
        new THREE.ConeGeometry(0.65, 1.8, 12),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x0891b2, emissiveIntensity: 0.4 }),
      );
      nose.position.y = 6.8;
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.6, 2.4, 10),
        new THREE.MeshBasicMaterial({ color: 0xf97316 }),
      );
      flame.rotation.x = Math.PI;
      flame.position.y = -0.3;
      rocket.add(hull, nose, flame);
      rocket.position.set(sx, 0.3, sz);
      dyn.add(rocket);
      sceneRefs.current.rocket = rocket;
    }
  }, [citySignature]);

  const jumpToDistrict = (dId: DistrictId) => {
    const d = DISTRICTS.find((x) => x.id === dId);
    if (!d) return;
    const [ox, oz] = districtOrigin(d.gridCol, d.gridRow);
    cameraCtrlRef.current.target.set(ox, 0, oz);
    cameraCtrlRef.current.zoom = 0.82;
    setFocusDistrict(dId);
  };

  const mods = computeGlobalModifiers(game);
  const selectedDef = selectedBizId ? BUSINESS_BY_ID[selectedBizId] : null;
  const selectedMet = selectedBizId ? getBusinessMetrics(game, selectedBizId, mods) : null;
  const cash = D(game.cash);

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="panel-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-emerald-400" />
            <span>Interactive 3D Metropolis</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Drag to pan · Pinch or scroll to zoom · Tap any building to inspect or expand!
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['auto', Clock, 'Auto'],
            ['day', Sun, 'Day'],
            ['sunset', Sunset, 'Sunset'],
            ['night', Moon, 'Night'],
          ] as const).map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => updateSettings({ cityDayNightMode: id })}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 border transition cursor-pointer ${
                game.settings.cityDayNightMode === id
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              cameraCtrlRef.current.zoom = Math.max(0.48, cameraCtrlRef.current.zoom - 0.18);
            }}
            className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              cameraCtrlRef.current.zoom = Math.min(1.85, cameraCtrlRef.current.zoom + 0.18);
            }}
            className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              cameraCtrlRef.current.angle += Math.PI / 4;
            }}
            className="p-2 rounded-lg bg-slate-900/80 border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
            title="Rotate 45°"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3D Canvas Viewport */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#070b14] shadow-2xl">
        <div
          ref={containerRef}
          id="city-3d-canvas"
          className="w-full h-[300px] sm:h-[440px] lg:h-[520px] touch-none cursor-grab active:cursor-grabbing"
        />

        {/* Floating Building Inspector Card */}
        {selectedDef && selectedMet && (
          <div className="absolute top-3 right-3 w-72 max-w-[calc(100%-1.5rem)] panel-surface rounded-2xl p-4 shadow-2xl border border-emerald-500/35">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-400">
                  {selectedDef.district.replace('_', ' ')} · Tier {ownershipTier(selectedMet.owned)}
                </div>
                <h3 className="font-display font-bold text-base text-white">{selectedDef.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBizId(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 my-3 text-xs">
              <div className="bg-[#070b14] rounded-lg p-2">
                <div className="text-slate-400 text-[10px]">Owned</div>
                <div className="font-mono-num font-bold text-white">{selectedMet.owned}</div>
              </div>
              <div className="bg-[#070b14] rounded-lg p-2">
                <div className="text-slate-400 text-[10px]">Cashflow</div>
                <div className="font-mono-num font-bold text-emerald-400">
                  {formatRate(selectedMet.revenuePerSec)}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={!selectedMet.canAfford}
              onClick={() => buyBusiness(selectedDef.id)}
              className="btn-emerald w-full py-2 rounded-xl text-xs font-mono-num cursor-pointer"
            >
              Build {selectedMet.buyCount}× ({formatMoney(selectedMet.buyCost)})
            </button>
          </div>
        )}

        {/* District Quick-Jump Overlay Bar */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center gap-1.5 overflow-x-auto pb-0.5 pointer-events-auto">
          {DISTRICTS.map((d) => {
            const unlocked = game.unlockedDistricts.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => jumpToDistrict(d.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap border backdrop-blur-md transition cursor-pointer ${
                  focusDistrict === d.id
                    ? 'bg-emerald-500/30 border-emerald-400 text-white'
                    : unlocked
                      ? 'bg-[#070b14]/85 border-slate-700 text-slate-200 hover:border-emerald-400/60'
                      : 'bg-[#070b14]/75 border-slate-800 text-slate-500'
                }`}
              >
                {unlocked ? '' : '🔒 '}
                {d.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Districts Expansion + Landmarks Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 panel-surface rounded-2xl p-4">
          <h2 className="font-display font-bold text-base text-white mb-3">
            City Districts ({game.unlockedDistricts.length}/8 Developed)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DISTRICTS.map((d) => {
              const unlocked = game.unlockedDistricts.includes(d.id);
              const cost = D(d.unlockCost);
              const canUnlock = !unlocked && cash.gte(cost);
              return (
                <div key={d.id} className="panel-card rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: unlocked ? d.accentColor : '#475569' }}
                      />
                      <span className="font-bold text-sm text-white truncate">{d.name}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{d.subtitle}</p>
                    <p className="text-[11px] text-emerald-300 font-medium mt-0.5">{d.bonusLabel}</p>
                  </div>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => jumpToDistrict(d.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 shrink-0 cursor-pointer"
                    >
                      Focus
                    </button>
                  ) : (
                    <button
                      type="button"
                      id={`unlock-district-${d.id}`}
                      disabled={!canUnlock}
                      onClick={() => unlockDistrict(d.id)}
                      className="btn-gold px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num shrink-0 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>{formatMoney(cost)}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-4 panel-surface rounded-2xl p-4">
          <h2 className="font-display font-bold text-base text-white mb-3 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Metropolis Landmarks</span>
          </h2>
          <div className="space-y-2.5">
            {LANDMARKS.map((lm) => {
              const built = game.landmarks.includes(lm.id);
              const distReady = game.unlockedDistricts.includes(lm.district);
              const cost = D(lm.cost);
              const canBuild = !built && distReady && cash.gte(cost);
              return (
                <div key={lm.id} className="panel-card rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-amber-200">{lm.name}</span>
                    {built ? (
                      <span className="text-[11px] font-bold text-emerald-400">Built</span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canBuild}
                        onClick={() => buildLandmark(lm.id)}
                        className="btn-gold px-2.5 py-1 rounded-lg text-[11px] font-mono-num cursor-pointer"
                      >
                        {formatMoney(cost)}
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">{lm.description}</p>
                  <div className="text-[11px] font-semibold text-emerald-300">
                    +{lm.globalBonusPct}% Global Revenue {!distReady && '(Unlock district first)'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
