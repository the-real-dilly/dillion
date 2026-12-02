// =====================================================================
// DILLY GONE MAD — DNS GHERKIN (PCV-69) nuclear supercarrier visuals
//  Rebuilt around the existing gameplay collision (dgm-setpieces.js):
//   - walkable deck box x ∈ [cx-125, cx+125], z ∈ [cz-33, cz+27.5], top y = 14.2
//   - stern boat ramp at z = cz+14, catapult 1 lane z = cz-8 (x cx+16 → cx+124)
//   - arresting wires at x = cx-96/-85/-74/-63, landing line z ≈ cz-4
//  Local frame: +X = bow, +Z = starboard, y = world height. Nothing here
//  changes heights or collision: it only draws the ship.
// =====================================================================
import { makeRealKit } from "./dgm-real-models.js";

export function buildSupercarrier(C, CARRIER, pivot) {
  const { THREE } = C;
  const R = makeRealKit(C), K = R.lib, M = R.M;
  const { Builder, GEO, MX, mergeParts, boxUV, UVS, decal, decalMat, textTex, cachedMat, plane, ell, rod, ciws, quadLauncher, navLight } = K;
  const PI = Math.PI, HP = PI / 2;
  const DY = CARRIER.deckY; // 14.2 — flight deck top (collision height)
  const HAZE = 0x98a1ab, HAZE_LT = 0xa9b1ba, HAZE_DK = 0x707883, BOOT = 0x6e2620, SOOT = 0x26292d, WHITE = 0xe8eaec, YEL = 0xf2c318;

  const root = new THREE.Group(); root.name = "dns-gherkin";
  root.position.set(CARRIER.x, 0, CARRIER.z);
  pivot.add(root);

  // ---------------------------------------------------------------- deck plan (inside the collision rectangle)
  const OUTLINE = [
    [-125, 23], [-66, 24], [-66, 27.5], [-50, 27.5], [-50, 24], [-45, 24], [-45, 27.5], [-3, 27.5], [-3, 24],
    [4, 24], [4, 27.5], [20, 27.5], [20, 24], [30, 24], [30, 27.5], [46, 27.5], [46, 24], [96, 23], [113, 19.5], [122, 13], [125, 5],
    [125, -6], [122, -12.5], [112, -20], [86, -24], [62, -26], [40, -29], [26, -33], [-92, -33], [-108, -33], [-118, -31.5], [-125, -27]
  ];
  // angled landing area: centreline passes wire 3 (x = -74, z = -4) at 9°
  const ANG = 0.158; const zLand = (x) => -4 - ANG * (x + 74);
  const ELEV = [[30, 46, 1], [4, 20, 1], [-66, -50, 1], [-108, -92, -1]]; // x0, x1, side
  const shapeOf = (pts, s = 1) => { const sh = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? sh.lineTo(x * s, -z * s) : sh.moveTo(x * s, -z * s))); return sh; };

  // ---------------------------------------------------------------- 1. hull, sponsons, flight deck slab
  const B = Builder().use("hull");
  const H = K.shipHull({ L: 238, B: 31, T: 8.6, D: 11.6, N: 52, sheer: 0.8, knuckle: false, hull: HAZE, boot: BOOT, deck: HAZE_DK, entry: 1.5, deckEntry: 1.5, bowStart: 0.58, transom: 0.92, rake: 1.1, stripeTop: 1.5, bootTop: 0.35, deckW: 1.2, deckLag: 0.14 });
  B.geo(H.geo, MX(-3, 0, 0, 0, HP, 0), null);
  // hangar gallery + sponson band between hull top and the flight deck (extruded, inset deck plan)
  {
    const inner = OUTLINE.map(([x, z]) => [x * 0.985 - 1.5, z * 0.86 - 0.6]);
    const g = new THREE.ExtrudeGeometry(shapeOf(inner), { depth: 1.8, bevelEnabled: false }); g.rotateX(-HP); g.translate(0, 11.1, 0);
    B.geo(g, null, HAZE);
    const g2 = new THREE.ExtrudeGeometry(shapeOf(OUTLINE), { depth: 1.25, bevelEnabled: false }); g2.rotateX(-HP); g2.translate(0, DY - 1.27, 0);
    B.geo(g2, null, HAZE_DK);
  }
  // sponson struts under the overhangs
  for (let x = -112; x <= 100; x += 12) for (const s of [-1, 1]) {
    const edge = s > 0 ? 23 : (x > 26 ? -26 + Math.max(0, (x - 60) * 0.05) : -32);
    B.box(x, 11.4, s * (Math.abs(edge) - 3.5), 0.8, 3.6, 7.5, HAZE_DK, s * 0.55, 0, 0, 0.1);
  }
  // hangar bay openings + boat/stern openings + fantail
  B.use("paint");
  for (const [x0, x1] of [[-70, -48], [0, 22], [28, 48]]) B.box((x0 + x1) / 2, 9.7, 18.55 + 0.1, x1 - x0, 4.6, 0.3, 0x1a1d21, 0, 0, 0, 0);
  B.box(-104, 9.7, -18.6, 14, 4.6, 0.3, 0x1a1d21, 0, 0, 0, 0);
  B.box(-121.2, 9.4, 0, 0.4, 3.6, 20, 0x1a1d21, 0, 0, 0, 0); // stern fantail opening
  for (const s of [-1, 1]) B.box(-121.1, 9.4, s * 10.2, 0.6, 3.8, 0.5, HAZE_LT, 0, 0, 0, 0);
  // anchors / hawse pipes, bow ram
  for (const s of [-1, 1]) { B.box(100, 9.0, s * 9.4, 3.2, 2.4, 0.6, SOOT, 0, s * -0.35, 0, 0.1); B.box(100.5, 7.4, s * 9.6, 1.4, 2.6, 0.9, 0x15171a, 0, s * -0.35, 0, 0.1); }
  // ---------------------------------------------------------------- 2. deck-edge elevators (flush, inside the deck plan) + catwalks + galleries
  B.use("steel");
  for (const [x0, x1, s] of ELEV) {
    B.box((x0 + x1) / 2, DY - 2.0, s * (s > 0 ? 28.0 : 33.2), x1 - x0 + 1, 2.8, 0.6, HAZE_DK, 0, 0, 0, 0.05); // door/track recess
    for (const xx of [x0 + 2, x1 - 2]) B.box(xx, DY - 4.5, s * (s > 0 ? 27.9 : 33.0), 0.7, 6.5, 0.7, SOOT, 0, 0, 0, 0.05);
  }
  // catwalk galleries (1.2 m below deck) around the edge, incl. the forward port corner
  B.use("paint");
  for (const [x0, z, L, w] of [[-120, 25.2, 214, 2.2], [-122, -33.6, 146, 2.0]]) B.box(x0 + L / 2, DY - 1.35, z, L, 0.25, w, 0x4a5058, 0, 0, 0, 0.02);
  B.box(80, DY - 1.35, -29.5, 66, 0.25, 7, 0x4a5058, 0, 0.05, 0, 0.02); // forward port catwalk sponson (fills under the deck rectangle)
  B.box(118, DY - 1.35, 19, 12, 0.25, 9, 0x4a5058, 0, 0, 0, 0.02);
  // life-raft canister racks under the deck edge
  B.use("paint");
  for (let x = -112; x <= 92; x += 7) for (const s of [-1, 1]) { if (s < 0 && x > 30 && x < 60) continue; const z = s > 0 ? 25.6 : -31.8; if (s > 0 && ELEV.some(([a, b]) => x > a - 3 && x < b + 3)) continue; B.cylX(x, DY - 2.4, z + s * 1.4, 0.45, 1.6, 0xf3f4f6, 8); B.cylX(x + 1.9, DY - 2.4, z + s * 1.4, 0.45, 1.6, 0xf3f4f6, 8); }
  // ---------------------------------------------------------------- 3. self-defence sponsons: 2× CIWS, 2× RAM, 2× NSSM
  for (const [x, z, ry] of [[-118, 25.5, 2.4], [112, -20.5, -0.6]]) { B.use("hull"); B.box(x, DY - 3.2, z, 7, 1.0, 7, HAZE); B.use("paint"); ciws(B, x, DY - 2.7, z, ry, 0xdfe2e6); }
  for (const [x, z, ry] of [[-120, -27, -2.6], [104, 22, 0.9]]) { B.use("hull"); B.box(x, DY - 3.0, z, 6.5, 1.0, 6.5, HAZE); B.use("paint"); B.cyl(x, DY - 1.9, z, 1.1, 1.4, HAZE_LT); B.box(x, DY - 0.6, z, 2.2, 1.8, 2.6, 0xd4d8dc, 0.35, ry, 0, 0.1); }
  for (const [x, z, ry] of [[-114, -30.5, -2.2], [96, 23.6, 0.7]]) { B.use("hull"); B.box(x, DY - 3.4, z, 7, 1.0, 7, HAZE); quadLauncher(B, x, DY - 2.9, z, ry, 8, 4.6, HAZE_LT, 0.35, 0.3); }
  // stern drop lights frame + ensign staff + boat ramp (walkable: x cx-134..cx-101, z cz+14)
  B.use("steel");
  B.box(-129, 0.15, 14, 10.5, 1.0, 7.5, 0x48505a); B.box(-129, 0.72, 14, 10.5, 0.12, 0.35, YEL);
  {
    const ang = Math.atan2(DY - 0.65, 24.5), Lr = Math.hypot(DY - 0.65, 24.5);
    B.box(-113.25, (0.65 + DY) / 2 - 0.3, 14, Lr, 0.5, 4.4, 0x56606b, 0, 0, ang, 0.05);
    for (const s of [-1, 1]) { B.box(-113.25, (0.65 + DY) / 2 + 0.75, 14 + s * 2.1, Lr, 0.12, 0.12, YEL, 0, 0, ang, 0); for (let k = 0; k <= 6; k++) { const t = k / 6; B.box(-125.5 + t * 24.5, 0.65 + t * (DY - 0.65) + 0.45, 14 + s * 2.1, 0.12, 1.0, 0.12, 0x9aa1a9, 0, 0, 0, 0); } }
    B.box(-104.5, DY - 0.02, 14, 7, 0.06, 4.6, 0x1b1e22, 0, 0, 0, 0); // deck-edge hatch where the gangway arrives
  }
  // ---------------------------------------------------------------- 4. the island (starboard, between elevators 2 and 3)
  const IX0 = -41, IX1 = -7, IZ0 = 18.6, IZ1 = 26.4, ICX = (IX0 + IX1) / 2, ICZ = (IZ0 + IZ1) / 2;
  B.use("hull");
  const lvl = (x0, x1, z0, z1, y0, h, col = HAZE_LT, cham = 1.2) => B.prism([[x0 + cham, z0], [x1 - cham, z0], [x1, z0 + cham], [x1, z1 - cham], [x1 - cham, z1], [x0 + cham, z1], [x0, z1 - cham], [x0, z0 + cham]], y0, h, col, 0.995, 0.99);
  lvl(IX0, IX1, IZ0, IZ1, DY, 3.1);
  lvl(IX0 + 0.6, IX1 - 0.3, IZ0 + 0.2, IZ1 - 0.1, DY + 3.1, 3.0);
  lvl(IX0 + 1.5, IX1 - 0.8, IZ0 + 0.3, IZ1 - 0.2, DY + 6.1, 3.0);
  lvl(IX0 + 3.0, IX1 + 0.6, IZ0 - 0.4, IZ1 - 0.2, DY + 9.1, 3.2, HAZE_LT); // navigation bridge (overhangs forward)
  lvl(IX0 + 2.2, IX0 + 15.5, IZ0 - 1.1, IZ1 - 0.6, DY + 12.3, 3.0, HAZE_LT); // Pri-Fly (aft, overhangs the deck)
  lvl(IX0 + 6, IX1 - 3, IZ0 + 0.8, IZ1 - 0.9, DY + 12.3, 2.6, HAZE);
  B.box(ICX, DY + 15.4, ICZ, 18, 0.5, 6, HAZE_DK);
  // bridge wings + external ladders + platforms
  B.box(IX1 - 3, DY + 9.3, IZ0 - 1.6, 5, 0.3, 2.4, HAZE_DK); B.box(IX1 - 3, DY + 9.3, IZ1 + 1.4, 5, 0.3, 2.4, HAZE_DK);
  B.use("paint");
  for (let k = 0; k < 4; k++) B.box(IX0 - 0.6, DY + 1.6 + k * 3.05, IZ1 - 1.5 - (k % 2) * 3, 0.9, 0.12, 3.4, 0x4a5058, 0.75 * (k % 2 ? 1 : -1), 0, 0, 0);
  // glass bands (bridge sloped forward glass, Pri-Fly wrap-around glass, flag bridge)
  B.use("glass");
  B.box(IX1 + 0.5, DY + 10.9, ICZ - 0.3, 0.2, 1.4, 7.0, 0x0d1a26, 0, 0, -0.32, 0);
  B.box(ICX + 3, DY + 10.9, IZ0 - 0.48, 26, 1.3, 0.12, 0x0d1a26, 0, 0, 0, 0);
  B.box(ICX + 3, DY + 10.9, IZ1 - 0.28, 26, 1.3, 0.12, 0x0d1a26, 0, 0, 0, 0);
  B.box(IX0 + 8.8, DY + 13.9, IZ0 - 1.18, 12.6, 1.7, 0.12, 0x10202e, 0, 0, 0.12, 0);
  B.box(IX0 + 2.18, DY + 13.9, ICZ - 0.8, 0.12, 1.7, 7.4, 0x10202e, 0, 0, 0, 0);
  B.box(ICX + 1, DY + 7.6, IZ0 - 0.04, 22, 0.8, 0.1, 0x0d1a26, 0, 0, 0, 0);
  // mast: forward pole/tripod mast with yards, aft lattice mast — rotating antennas are separate groups
  B.use("steel");
  const MXF = IX1 - 9, MXA = IX0 + 8;
  rod(B, MXF, DY + 15.4, ICZ, MXF, DY + 34, ICZ, 0.55, 0x9aa1aa);
  for (const s of [-1, 1]) rod(B, MXF - 4, DY + 15.4, ICZ + s * 2.4, MXF, DY + 27, ICZ, 0.28, 0x9aa1aa);
  B.box(MXF, DY + 22.2, ICZ, 3.4, 0.35, 4.2, 0x8f979f); // SPS-48 platform
  B.box(MXF, DY + 28, ICZ, 0.5, 0.3, 9.5, 0x9aa1aa); B.box(MXF, DY + 31.5, ICZ, 0.4, 0.25, 6.5, 0x9aa1aa); // yardarms
  for (const s of [-1, 1]) { B.cyl(MXF, DY + 29.6, ICZ + s * 4.3, 0.05, 3.2, 0xd7dbe0, 0, 0, 0, 0.05, 6); B.cyl(MXF, DY + 33.2, ICZ + s * 3.0, 0.05, 3.4, 0xd7dbe0, 0, 0, 0, 0.05, 6); }
  B.cyl(MXF, DY + 36.8, ICZ, 0.08, 5.6, 0xd7dbe0, 0, 0, 0, 0.04, 6); // top whip
  for (const [dx, dy] of [[0, 15.4], [4, 15.4]]) for (const s of [-1, 1]) rod(B, MXA + dx, DY + dy, ICZ + s * 2.2, MXA + 2, DY + 24, ICZ, 0.22, 0x9aa1aa); // aft lattice mast
  for (let k = 0; k < 4; k++) B.box(MXA + 2, DY + 17 + k * 1.9, ICZ, 2.6 - k * 0.4, 0.12, 3.6 - k * 0.6, 0x9aa1aa, 0, 0, 0, 0);
  B.box(MXA + 2, DY + 24, ICZ, 2.4, 0.3, 2.4, 0x8f979f);
  // radomes (SATCOM / landing radar), ESM boxes, whips
  B.use("paint");
  for (const [x, y, z, r] of [[IX0 + 1.5, DY + 12.6, IZ1 + 0.6, 1.5], [IX1 - 1.2, DY + 15.8, IZ1 - 1.2, 1.2], [IX0 + 13, DY + 15.9, IZ0 + 1, 1.0], [-50, DY - 1.5, 28.4, 1.6], [-56, DY - 1.5, 28.4, 1.25], [-104, DY + 0.6, -34.2, 1.2]]) { B.cyl(x, y - r * 0.6, z, r * 0.45, r * 0.8, HAZE_LT, 0, 0, 0, r * 0.45, 8); B.sph(x, y + r * 0.2, z, r, r, r, 0xf1f3f5); }
  for (const x of [IX0 + 4, IX0 + 12, ICX + 6, IX1 - 4]) B.cyl(x, DY + 18.5, IZ1 - 0.2, 0.06, 6.5, 0xd7dbe0, 0.12, 0, 0, 0.03, 6);
  for (const x of [IX0 + 5, IX1 - 6]) B.box(x, DY + 16.2, ICZ, 1.6, 1.2, 1.6, 0x5c636c);
  // ---------------------------------------------------------------- 5. deck furniture: JBDs, shuttles, wires, lens, lights
  B.use("steel");
  const CATS = [
    { x0: 16, x1: 124, z0: -8, z1: -8, jbd: false, name: 1 }, { x0: 20, x1: 124, z0: 8, z1: 8, jbd: true, name: 2 },
    { x0: -38, x1: 22, z0: zLand(-38) - 6, z1: zLand(22) - 6, jbd: true, name: 3 }, { x0: -44, x1: 10, z0: zLand(-44) - 15, z1: zLand(10) - 15, jbd: false, name: 4 }
  ];
  for (const c of CATS) {
    const a = Math.atan2(-(c.z1 - c.z0), c.x1 - c.x0), sx = c.x0, sz = c.z0;
    const back = 8.5, bx = sx - Math.cos(a) * back, bz = sz + Math.sin(a) * back;
    if (c.jbd) { // raised jet blast deflector: hinged panel at ~50°
      B.box(bx + Math.cos(a) * 1.3, DY + 1.9, bz - Math.sin(a) * 1.3, 0.45, 4.2, 10.5, 0x8a9299, 0, a, 0.72, 0.06);
      for (const o of [-3.5, 0, 3.5]) B.box(bx + Math.cos(a) * 2.6 + Math.sin(a) * o, DY + 0.9, bz - Math.sin(a) * 2.6 + Math.cos(a) * o, 2.6, 0.25, 0.3, 0x3a3f45, 0, a, -0.5, 0);
    } else B.box(bx, DY + 0.03, bz, 3.2, 0.07, 10.5, 0x5a6168, 0, a, 0, 0);
    B.box(sx + Math.cos(a) * 1.2, DY + 0.18, sz - Math.sin(a) * 1.2, 1.4, 0.3, 0.6, 0x2d3237, 0, a, 0, 0.05); // shuttle
  }
  // arresting gear: 4 cross-deck pendants on bow-spring supports (perpendicular to the ship's axis, spanning the landing area)
  for (let w = 0; w < 4; w++) {
    const x = -96 + w * 11, zc = zLand(x), za = Math.max(-22, zc - 13), zb = Math.min(14, zc + 13);
    B.cyl(x, DY + 0.13, (za + zb) / 2, 0.07, zb - za, 0x9aa0a6, HP, 0, 0, 0.07, 6);
    for (const z of [za, za + (zb - za) / 3, za + 2 * (zb - za) / 3, zb]) B.box(x, DY + 0.07, z, 0.5, 0.14, 0.18, 0x30353a, 0, 0, 0, 0);
    for (const z of [za - 1.2, zb + 1.2]) B.box(x, DY + 0.06, z, 1.0, 0.12, 1.4, 0x44494f, 0, 0, 0, 0); // sheave dampers
  }
  // IFLOLS optical landing lens on the port sponson (x cx-60)
  B.use("paint");
  B.box(-60, DY + 0.35, -29.6, 3.2, 0.7, 2.6, 0x3d434a); B.box(-60, DY + 2.6, -29.6, 1.3, 3.8, 1.2, 0x1e2226); B.box(-60, DY + 2.4, -28.9, 6.4, 0.32, 0.3, 0x202428);
  // deck support vehicles (static): tow tractors, crash truck, forklift, "Tilly" crane, fuel/oxygen carts
  const tractor = (x, z, h, col = YEL) => { B.box(x, DY + 0.55, z, 2.6, 0.8, 1.7, col, 0, h, 0, 0.12); B.box(x - Math.cos(h) * 0.6, DY + 1.15, z + Math.sin(h) * 0.6, 0.9, 0.55, 1.4, 0x2a2e33, 0, h, 0, 0.08); B.use("rubber"); for (const sx of [-0.85, 0.85]) for (const sz of [-0.85, 0.85]) B.cyl(x + Math.cos(h) * sx + Math.sin(h) * sz, DY + 0.32, z - Math.sin(h) * sx + Math.cos(h) * sz, 0.32, 0.3, 0x141517, HP, h, 0, 0.32, 8); B.use("paint"); };
  B.use("paint");
  for (const [x, z, h] of [[-58, 20.5, 0.2], [-28, 15.5, 1.6], [12, 14.5, 0], [58, 14.5, 0.4], [-102, 18, -0.3], [88, 3, 1.2], [-6, -27, 0.4]]) tractor(x, z, h);
  // crash & salvage truck + Tilly crane (beside the island)
  B.box(-46, DY + 1.3, 16.8, 7.6, 2.3, 2.7, 0xb91c1c, 0, 0, 0, 0.2); B.box(-46, DY + 1.6, 16.8, 7.7, 0.4, 2.76, 0xf1f5f9, 0, 0, 0, 0); B.box(-42.8, DY + 2.0, 16.8, 1.5, 1.0, 2.5, 0x111827, 0, 0, 0, 0.05); B.cyl(-47.5, DY + 2.75, 16.8, 0.25, 1.2, 0xe5e7eb, 0, 0, HP * 0.6);
  B.box(-3, DY + 1.4, 16.2, 6, 2.2, 3.4, YEL, 0, 0, 0, 0.2); rod(B, -4.5, DY + 2.4, 16.2, -11, DY + 9, 16.2, 0.32, YEL); B.box(-11.2, DY + 7.4, 16.2, 0.2, 3.2, 0.2, 0x222222, 0, 0, 0, 0);
  for (const [x, z] of [[-36, 15.4], [-31, 15.4], [-18, 15.6]]) { B.box(x, DY + 0.55, z, 2.0, 0.9, 1.2, x < -30 ? 0xe5e7eb : 0x2563eb, 0, 0, 0, 0.1); }
  // bomb/ordnance trolleys near the bow
  for (let k = 0; k < 5; k++) { B.box(70 + k * 3.2, DY + 0.5, 17.8, 2.4, 0.3, 1.2, 0xfacc15, 0, 0, 0, 0.05); B.cylX(70 + k * 3.2, DY + 0.95, 17.8, 0.28, 2.6, 0x4d5d3a, 8); }
  B.build(root, 1600);

  // ---------------------------------------------------------------- 6. painted flight deck (one ShapeGeometry with UVs over the collision rectangle)
  const DW = 4096, DH = 1024, X0 = -125, Z0 = -33, LX = 250, LZ = 60.5;
  const dcv = document.createElement("canvas"); dcv.width = DW; dcv.height = DH; const dx = dcv.getContext("2d");
  const PX = (x) => (x - X0) / LX * DW, PZ = (z) => (z - Z0) / LZ * DH, SC = DW / LX;
  {
    dx.fillStyle = "#43474d"; dx.fillRect(0, 0, DW, DH);
    // non-skid panels & grit
    for (let i = 0; i < 90; i++) { const v = 62 + (Math.random() * 14 | 0); dx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.35)`; dx.fillRect(Math.random() * DW, Math.random() * DH, 120 + Math.random() * 360, 60 + Math.random() * 200); }
    for (let i = 0; i < 26000; i++) { const a = Math.random() * 0.08; dx.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`; dx.fillRect(Math.random() * DW, Math.random() * DH, 2 + Math.random() * 3, 2); }
    // tie-down grid (pad-eyes)
    dx.fillStyle = "rgba(20,22,25,0.55)"; for (let x = X0 + 3; x < 124; x += 3.2) for (let z = Z0 + 2; z < 27; z += 3.2) dx.fillRect(PX(x), PZ(z), 4, 4);
    // oil stains, rubber & exhaust scorch in the landing area and behind the catapults
    for (let i = 0; i < 160; i++) { const x = -120 + Math.random() * 90, z = zLand(x) + (Math.random() - 0.5) * 8; dx.fillStyle = "rgba(14,15,17,0.22)"; dx.fillRect(PX(x), PZ(z), 50 + Math.random() * 170, 3 + Math.random() * 5); }
    for (let i = 0; i < 40; i++) { dx.fillStyle = "rgba(30,24,18,0.18)"; dx.beginPath(); dx.ellipse(Math.random() * DW, Math.random() * DH, 20 + Math.random() * 60, 10 + Math.random() * 30, Math.random() * 3, 0, 7); dx.fill(); }
    const line = (pts, col, w, dash = []) => { dx.strokeStyle = col; dx.lineWidth = w; dx.setLineDash(dash); dx.beginPath(); pts.forEach(([x, z], i) => (i ? dx.lineTo(PX(x), PZ(z)) : dx.moveTo(PX(x), PZ(z)))); dx.stroke(); dx.setLineDash([]); };
    // deck-edge white line all round
    const inset = OUTLINE.map(([x, z]) => [x * 0.993, z * 0.965]); line(inset.concat([inset[0]]), "rgba(240,240,236,0.9)", 0.22 * SC);
    // landing area: edge lines, dashed centreline, red/white ramp stripes, foul line
    const xa = -125, xb = 52;
    line([[xa, zLand(xa) - 11], [xb, zLand(xb) - 11]], "#f2f2ee", 0.35 * SC); line([[xa, zLand(xa) + 11], [xb, zLand(xb) + 11]], "#f2f2ee", 0.35 * SC);
    line([[xa + 2, zLand(xa + 2)], [xb, zLand(xb)]], "#f2f2ee", 0.32 * SC, [6 * SC, 4 * SC]);
    line([[xa + 4, zLand(xa + 4) + 0.6], [xb, zLand(xb) + 0.6]], "#f2c318", 0.12 * SC, [6 * SC, 4 * SC]);
    for (let k = 0; k < 9; k++) { dx.fillStyle = k % 2 ? "#f2f2ee" : "#c81e1e"; dx.fillRect(PX(-124.6), PZ(zLand(-124) - 11 + k * 22 / 9), 1.6 * SC, 22 / 9 * SC); }
    for (let x = xa + 6; x < xb; x += 4) { const z = zLand(x) + 14.5; dx.fillStyle = (Math.floor((x - xa) / 4) % 2) ? "#c81e1e" : "#f2f2ee"; dx.save(); dx.translate(PX(x), PZ(z)); dx.rotate(-Math.atan(ANG)); dx.fillRect(0, 0, 4 * SC, 0.35 * SC); dx.restore(); }
    // touchdown/wire index bars & wire numbers
    for (let w = 0; w < 4; w++) { const x = -96 + w * 11; dx.fillStyle = "rgba(242,242,238,0.75)"; for (const s of [-1, 1]) { dx.fillRect(PX(x) - 0.2 * SC, PZ(zLand(x) + s * 12.2) - 0.8 * SC, 0.4 * SC, 1.6 * SC); } dx.save(); dx.translate(PX(x + 1.2), PZ(zLand(x) - 13.8)); dx.rotate(HP); dx.font = `900 ${2.2 * SC}px 'Barlow Condensed', Impact, sans-serif`; dx.textAlign = "center"; dx.fillText(String(w + 1), 0, 0); dx.restore(); }
    // centreline lights (dots) — drawn, plus 3D lights below
    // catapult tracks: slot, white edge lines, yellow shuttle start triangle, numbered
    for (const c of CATS) {
      line([[c.x0, c.z0], [c.x1, c.z1]], "#22262b", 0.5 * SC); line([[c.x0, c.z0 - 1.2], [c.x1, c.z1 - 1.2]], "rgba(242,242,238,0.85)", 0.16 * SC); line([[c.x0, c.z0 + 1.2], [c.x1, c.z1 + 1.2]], "rgba(242,242,238,0.85)", 0.16 * SC);
      for (let t = 0; t <= 1; t += 0.08) { const x = c.x0 + (c.x1 - c.x0) * t, z = c.z0 + (c.z1 - c.z0) * t; dx.fillStyle = "#f2c318"; dx.fillRect(PX(x), PZ(z) - 0.9 * SC, 0.25 * SC, 1.8 * SC); }
      dx.fillStyle = "#f2c318"; dx.beginPath(); dx.moveTo(PX(c.x0 - 2), PZ(c.z0) - 2 * SC); dx.lineTo(PX(c.x0 + 2), PZ(c.z0)); dx.lineTo(PX(c.x0 - 2), PZ(c.z0) + 2 * SC); dx.fill();
      // JBD hatching behind
      const a = Math.atan2(c.z1 - c.z0, c.x1 - c.x0); dx.save(); dx.translate(PX(c.x0 - 8.5 * Math.cos(a)), PZ(c.z0 - 8.5 * Math.sin(a))); dx.rotate(a);
      for (let k = -5; k < 5; k++) { dx.fillStyle = k % 2 ? "#1d1f22" : "#e8b912"; dx.fillRect(-1.6 * SC, k * 1.05 * SC, 3.2 * SC, 1.05 * SC); } dx.restore();
      dx.save(); dx.translate(PX(c.x0 + 6), PZ(c.z0 + 3.2)); dx.rotate(HP); dx.fillStyle = "#f2f2ee"; dx.font = `900 ${2.2 * SC}px 'Barlow Condensed', Impact, sans-serif`; dx.textAlign = "center"; dx.fillText(String(c.name), 0, 0); dx.restore();
    }
    // elevator outlines (yellow/black hazard border)
    for (const [x0, x1, s] of ELEV) { const z0 = s > 0 ? 24.2 : -33, z1 = s > 0 ? 27.5 : -27.5; const zz0 = s > 0 ? 17 : z0, zz1 = s > 0 ? z1 : -20; dx.lineWidth = 0.5 * SC; dx.setLineDash([1.2 * SC, 1.2 * SC]); dx.strokeStyle = "#e8b912"; dx.strokeRect(PX(x0), PZ(zz0), (x1 - x0) * SC, (zz1 - zz0) * (DH / LZ)); dx.strokeStyle = "#16181b"; dx.lineDashOffset = 1.2 * SC; dx.strokeRect(PX(x0), PZ(zz0), (x1 - x0) * SC, (zz1 - zz0) * (DH / LZ)); dx.lineDashOffset = 0; dx.setLineDash([]); }
    // yellow taxi lines + safe-walk lanes
    line([[-118, 17], [-80, 16], [-50, 13], [-10, 11], [20, 10], [60, 10]], "#e8b912", 0.18 * SC);
    line([[-100, 17], [-60, 12], [-30, 3], [0, -6], [16, -8]], "#e8b912", 0.18 * SC);
    line([[20, 12], [60, 14], [100, 14]], "#e8b912", 0.18 * SC);
    line([[IX0 - 2, 17.2], [IX1 + 2, 17.2]], "#f2f2ee", 0.14 * SC, [1 * SC, 0.8 * SC]);
    // giant hull numbers: bow and aft end of the landing area (read from astern)
    const big = (x, z, txt, h) => { dx.save(); dx.translate(PX(x), PZ(z)); dx.rotate(HP); dx.font = `900 ${h * SC}px 'Barlow Condensed', Impact, sans-serif`; dx.textAlign = "center"; dx.textBaseline = "middle"; dx.fillStyle = "#111316"; dx.fillText(txt, 0.5 * SC, 0.5 * SC); dx.fillStyle = "#f4f4f0"; dx.fillText(txt, 0, 0); dx.lineWidth = 0.12 * SC; dx.strokeStyle = "#111316"; dx.strokeText(txt, 0, 0); dx.restore(); };
    big(108, 0, "69", 17); big(-112, zLand(-112) - 1, "69", 8);
    // helicopter spots
    for (const [x, z] of [[-115, 20.5], [70, -20]]) { dx.strokeStyle = "#f2f2ee"; dx.lineWidth = 0.25 * SC; dx.beginPath(); dx.arc(PX(x), PZ(z), 3 * SC, 0, 7); dx.stroke(); }
  }
  const deckTex = new THREE.CanvasTexture(dcv); deckTex.encoding = THREE.sRGBEncoding; deckTex.anisotropy = 8;
  const deckGeo = new THREE.ShapeGeometry(shapeOf(OUTLINE)); deckGeo.rotateX(-HP);
  { const p = deckGeo.attributes.position, uv = deckGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - X0) / LX, 1 - (p.getZ(i) - Z0) / LZ); }
  const deckMesh = new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.92, metalness: 0.05 }));
  deckMesh.position.y = DY + 0.012; deckMesh.receiveShadow = true; root.add(deckMesh);

  // ---------------------------------------------------------------- 7. markings: hull numbers, name, island numbers, flags
  const numMat = cachedMat("cvn69num", () => decalMat(textTex("69", { w: 512, h: 384, col: "#f3f4f6", shadow: "#16181c", wear: 600 })));
  for (const s of [-1, 1]) decal(root, numMat, 96, 8.2, s * (H.sideX(99, 8.2) + 0.25), 12, 9, 0, s > 0 ? 0 : PI, 0);
  const isl = cachedMat("cvn69isl", () => decalMat(textTex("69", { w: 512, h: 384, col: "#f8fafc", stroke: "#0f1115", lw: 14, family: "'Barlow Condensed', Impact, sans-serif" })));
  decal(root, isl, ICX - 3, DY + 6.8, IZ0 + 0.25, 8, 6, 0, PI, 0); decal(root, isl, ICX - 3, DY + 6.8, IZ1 - 0.05, 8, 6, 0, 0, 0);
  decal(root, cachedMat("cvnname", () => decalMat(textTex("GHERKIN", { w: 1024, h: 160, col: "#e5e7eb", wear: 400 }))), -121.6, 6.8, 0, 26, 3.6, 0, -HP, 0);
  const flagG = K.flag(root, "pickle", MXF - 0.4, DY + 31.6, ICZ, 2.4);
  K.flag(root, "pickle", -123, 13, 0, 1.6); // stern ensign

  // ---------------------------------------------------------------- 8. rotating antennas (contracts used by dgm-setpieces: radar, radar2, awacs, flag)
  const radar = new THREE.Group(); radar.position.set(MXF, DY + 23.4, ICZ); root.add(radar);
  { const Rb = Builder().use("steel"); Rb.box(0, 2.0, 0.4, 0.4, 4.6, 5.2, 0x7d858e, 0, 0, -0.25, 0.05); for (let k = 0; k < 6; k++) Rb.box(0.25, 0.1 + k * 0.78, 0.4, 0.1, 0.1, 5.0, 0x9aa1aa, 0, 0, -0.25, 0); Rb.cyl(0, -0.3, 0, 0.6, 0.8, 0x5c636c); Rb.build(radar); }
  const radar2 = new THREE.Group(); radar2.position.set(MXA + 2, DY + 25.8, ICZ); root.add(radar2);
  { const Rb = Builder().use("steel"); for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.14; Rb.box(Math.sin(a) * 3.6 - 0.6 + Math.cos(a) * 0.0, 0.9, Math.cos(a) * 3.6 - 3.6, 0.12, 2.4, 1.1, 0xb4bcc4, 0, a, 0, 0); } Rb.box(-0.4, 0.9, -0.1, 0.4, 0.4, 0.4, 0x5c636c); rod(Rb, 0, 0, 0, -0.2, 0.9, 0, 0.18, 0x5c636c); Rb.build(radar2); }
  // small rotating secondary radar on the forward mast top
  const radar3 = new THREE.Group(); radar3.position.set(MXF, DY + 32.8, ICZ); root.add(radar3);
  { const Rb = Builder().use("steel"); Rb.box(0, 0, 0, 0.3, 0.4, 3.2, 0x3f454d); Rb.build(radar3); }

  // ---------------------------------------------------------------- 9. parked air wing (instanced): folded-wing strike fighters, AEW, helicopters
  const FIG = K.FIGHTERS;
  const instFrom = (Bd, mats) => { const out = []; for (const k in Bd.buckets) { const bk = Bd.buckets[k], all = bk.base.concat(bk.hi); if (!all.length) continue; const g = mergeParts(all); boxUV(g, UVS[k] || 0.2); out.push([g, M[k] || k]); } return out; };
  const placeInst = (parts, list, scale = 1, shadow = true) => {
    const ims = []; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(scale, scale, scale);
    for (const [g, mat] of parts) {
      const im = new THREE.InstancedMesh(g, mat, list.length); im.castShadow = shadow; im.receiveShadow = shadow;
      list.forEach(([x, y, z, h], i) => { v.set(x, y, z); q.setFromEuler(e.set(0, h, 0)); im.setMatrixAt(i, m4.compose(v, q, s)); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere && im.computeBoundingSphere(); root.add(im); ims.push(im);
    }
    return ims;
  };
  // strike fighter with wings folded at mid-span
  const jetParts = (() => {
    const S = FIG.hornet, w0 = S.wing[0], w1 = S.wing[1], f = 4.3, t = (f - w0.x) / (w1.x - w0.x);
    const wf = { x: f, y: w0.y + (w1.y - w0.y) * t, zLE: w0.zLE + (w1.zLE - w0.zLE) * t, zTE: w0.zTE + (w1.zTE - w0.zTE) * t, t: w0.t + (w1.t - w0.t) * t };
    const Bj = Builder(); K.fighterParts(Bj, Object.assign({}, S, { wing: [w0, wf] }), true);
    Bj.use("air");
    for (const s of [-1, 1]) {
      const g = K.wingGeo([wf, w1].map((w) => ({ x: s * (w.x - f), y: w.y - wf.y, zLE: w.zLE, zTE: w.zTE, t: w.t })));
      Bj.geo(g, MX(s * f, wf.y + 0.05, 0, 0, 0, s * (HP + 0.18)), S.c1);
    }
    Bj.use("glass"); Bj.sph(0, S.canopy[4] + 0.15, S.canopy[3], S.canopy[0], S.canopy[1], S.canopy[2], 0x0e1822);
    Bj.use("rubber"); for (const [x, z] of [[0, 5.4], [-1.4, -1.2], [1.4, -1.2]]) { Bj.cyl(x, -1.35, z, 0.35, 0.3, 0x141517, 0, 0, HP, 0.35, 8); Bj.box(x, -0.85, z, 0.12, 0.9, 0.12, 0x9aa1aa, 0, 0, 0, 0); }
    return instFrom(Bj);
  })();
  const jy = DY + 1.72;
  const parkedJets = [
    // bow "row" (starboard bow, clear of cat 1)
    [64, jy, 16.5, -2.2], [74, jy, 17, -2.2], [84, jy, 16.8, -2.2], [94, jy, 15.8, -2.1], [104, jy, 13, -2.0],
    // cat 2 spotted aircraft (launch-ready) + one behind
    [24, jy, 8, HP], [8, jy, 4, 1.3],
    // "the street" between island and deck centre
    [-20, jy, 9.5, -0.3], [-52, jy, 10, -0.2],
    // aft starboard "junkyard" (outside the landing area)
    [-82, jy, 20.6, 2.6], [-94, jy, 20.8, 2.6], [-106, jy, 20.8, 2.6], [-70, jy, 19.8, 2.7],
    // waist (port forward, beside cat 3/4 run-out)
    [48, jy, -21.5, 0.9], [36, jy, -24.5, 0.9]
  ];
  placeInst(jetParts, parkedJets);
  // AEW "Brine Eye" twin-turboprop with folded wings + rotodome (one of them carries the rotating dome group)
  const aewParts = (() => {
    const Ba = Builder().use("air"), c = 0xd5d9de, c2 = 0xb9bfc6;
    Ba.loft([ell(8.6, 0.2, 0.2, 1.0, 12), ell(7.6, 0.9, 0.95, 1.2, 12), ell(5, 1.25, 1.4, 1.4, 12), ell(-3, 1.2, 1.35, 1.5, 12), ell(-7, 0.7, 0.8, 1.8, 12), ell(-8.4, 0.2, 0.3, 2.0, 12)], c);
    Ba.box(0, 2.6, 0.4, 0.8, 0.3, 4.2, c2); // wing centre section
    for (const s of [-1, 1]) {
      Ba.box(s * 3.6, 2.5, 0.6, 6.8, 0.35, 3.4, c2); // inner wing to fold
      Ba.box(s * 7.2, 2.0, -4.2, 0.4, 3.2, 9.5, c2, 0, 0, 0); // outer wing folded aft along the fuselage
      Ba.cylZ(s * 3.6, 2.2, 1.8, 0.75, 4.6, 0x9ea6ae, 0.6, 12); // nacelle
      Ba.use("steel"); for (let k = 0; k < 4; k++) Ba.box(s * 3.6, 2.2, 4.3, 0.22, 3.6, 0.08, 0x2a2e33, 0, 0, k * PI / 4, 0); Ba.use("air");
      Ba.box(s * 2.2, 3.0, -8.2, 0.18, 2.6, 1.8, c2); Ba.box(s * 4.6, 3.0, -8.2, 0.18, 2.6, 1.8, c2);
    }
    Ba.box(0, 2.0, -8.0, 7.6, 0.2, 1.9, c2);
    Ba.cyl(0, 3.6, -1.6, 0.25, 1.6, 0x9ea6ae); Ba.use("glass"); Ba.box(0, 2.1, 7.0, 1.4, 0.6, 1.0, 0x0e1822, 0.4);
    Ba.use("rubber"); for (const [x, z] of [[0, 6.5], [-2.4, 0.5], [2.4, 0.5]]) Ba.cyl(x, 0.35, z, 0.45, 0.35, 0x141517, 0, 0, HP, 0.45, 8);
    return instFrom(Ba);
  })();
  const aewSpots = [[-112, DY, 11, 2.0], [-38, DY, 12.5, 2.9]];
  placeInst(aewParts, aewSpots);
  const awacs = new THREE.Group(); { const [x, y, z, h] = aewSpots[1]; awacs.position.set(x - Math.sin(h) * 1.6, y + 4.6, z - Math.cos(h) * 1.6); }
  { const Rd = Builder().use("paint"); Rd.cyl(0, 0, 0, 3.6, 0.55, 0xeef0f2, 0, 0, 0, 3.6, 24); Rd.box(0, 0, 0, 6.6, 0.32, 0.5, 0x1f2937, 0, 0, 0, 0); Rd.build(awacs); } root.add(awacs);
  for (let i = 0; i < aewSpots.length - 1; i++) { const [x, y, z, h] = aewSpots[i]; const g = new THREE.Group(); g.position.set(x - Math.sin(h) * 1.6, y + 4.6, z - Math.cos(h) * 1.6); const Rd = Builder().use("paint"); Rd.cyl(0, 0, 0, 3.6, 0.55, 0xeef0f2, 0, 0, 0, 3.6, 24); Rd.build(g); root.add(g); }
  // utility helicopters with folded rotors & tails
  const heliParts = (() => {
    const Bh = Builder().use("air"), c = 0x8a939c;
    Bh.loft([ell(4.2, 0.4, 0.5, 1.6, 12), ell(3.4, 1.15, 1.1, 1.7, 12), ell(0, 1.25, 1.35, 1.9, 12), ell(-2.6, 1.1, 1.2, 2.0, 12), ell(-4.0, 0.5, 0.6, 2.3, 12)], c);
    Bh.cylZ(-0.6, 3.1, -6.2, 0.32, 5.2, c, 0.22, 10); // tail boom (folded alongside)
    Bh.box(1.2, 3.6, -8.6, 0.22, 2.4, 1.2, c);
    Bh.cyl(0, 3.6, 0, 0.35, 0.8, 0x3a3f45);
    Bh.use("steel"); for (const a of [0.1, -0.1, 0.25, -0.25]) Bh.box(Math.sin(a) * 4, 4.0, -3.8 + Math.abs(a) * 1.5, 0.45, 0.08, 7.6, 0x2a2e33, 0, a, 0, 0); // folded blades
    Bh.use("glass"); Bh.box(0, 2.1, 3.5, 1.9, 0.9, 0.8, 0x0e1822, 0.5);
    Bh.use("rubber"); for (const [x, z] of [[-1.3, 1.5], [1.3, 1.5], [0, -4.0]]) Bh.cyl(x, 0.35, z, 0.38, 0.3, 0x141517, 0, 0, HP, 0.38, 8);
    return instFrom(Bh);
  })();
  placeInst(heliParts, [[-115, DY, 20.5, 2.4], [70, DY, -20, 1.0]]);

  // ---------------------------------------------------------------- 10. deck crew in coloured jerseys (instanced, animated)
  const CREW_COL = { yellow: 0xf2c318, green: 0x22a447, purple: 0x7c3aed, red: 0xdc2626, blue: 0x2563eb, brown: 0x7c4a1e, white: 0xf3f4f6 };
  const crewTop = (() => { const Bc = Builder().use("paint"); Bc.box(0, 1.25, 0, 0.5, 0.6, 0.3, 0xffffff, 0, 0, 0, 0.06); Bc.hsph(0, 1.67, 0, 0.15, 0.13, 0.16, 0xffffff); for (const s of [-1, 1]) Bc.box(s * 0.32, 1.2, 0.02, 0.13, 0.52, 0.14, 0xffffff, 0, 0, s * 0.12, 0.03); return mergeParts(Bc.buckets.paint.base); })();
  const crewLow = (() => { const Bc = Builder().use("paint"); for (const s of [-1, 1]) Bc.box(s * 0.12, 0.48, 0, 0.17, 0.92, 0.2, 0x3b3f2e, 0, 0, 0, 0.03); Bc.box(0, 0.98, 0, 0.44, 0.12, 0.26, 0x3b3f2e, 0, 0, 0, 0.02); Bc.sph(0, 1.62, 0.02, 0.12, 0.13, 0.12, 0xd2a47f); Bc.box(0, 1.65, 0.13, 0.22, 0.06, 0.05, 0x111111, 0, 0, 0, 0); for (const s of [-1, 1]) Bc.box(s * 0.12, 0.05, 0.05, 0.16, 0.1, 0.3, 0x1b1b1b, 0, 0, 0, 0.02); return mergeParts(Bc.buckets.paint.base); })();
  const crewMatTop = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), crewMatLow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const CREW = [];
  const crew = (x, z, col, mode = "stand", ax = 0, az = 0) => CREW.push({ x, z, x0: x, z0: z, col, mode, ax, az, ph: Math.random() * 6.28, h: Math.random() * 6.28 });
  // catapult crews, shooters, plane captains, ordnance, fuel, LSO platform, safety
  crew(28, 4.5, "yellow", "signal"); crew(30, 11.5, "green", "stand"); crew(18, 11, "green", "kneel"); crew(34, 5.2, "white", "stand"); crew(40, 3.8, "purple", "walk", 6, 0);
  crew(12, -12, "yellow", "signal"); crew(22, -12.5, "green", "stand"); crew(6, -11, "red", "walk", 0, 4); crew(44, -12, "white", "stand");
  crew(-60, -27.5, "white", "stand"); crew(-61.5, -28.2, "white", "stand"); crew(-58.6, -28, "white", "wave"); // LSOs
  crew(66, 13.5, "brown", "stand"); crew(76, 13.8, "brown", "kneel"); crew(86, 13.4, "purple", "walk", 0, 2); crew(96, 12.6, "red", "walk", 5, 0); crew(102, 10.5, "brown", "stand");
  crew(-84, 17, "brown", "stand"); crew(-96, 17.2, "purple", "walk", 4, 0); crew(-108, 17.5, "red", "stand"); crew(-75, 16.5, "green", "kneel");
  crew(-24, 13.5, "yellow", "signal"); crew(-14, 6.5, "blue", "walk", 0, 3); crew(-46, 13, "red", "stand"); crew(-43, 14, "red", "stand"); crew(-4, 12.5, "blue", "stand");
  crew(-112, 14.8, "green", "stand"); crew(-34, 9.0, "blue", "walk", 8, 0); crew(52, -18.5, "brown", "stand"); crew(40, -21.5, "purple", "stand"); crew(60, -16, "yellow", "signal");
  crew(-52, 13.6, "white", "stand"); crew(110, 0, "green", "kneel"); crew(-9, 3, "yellow", "walk", 0, 5); crew(80, -4, "white", "stand");
  const ctop = new THREE.InstancedMesh(crewTop, crewMatTop, CREW.length), clow = new THREE.InstancedMesh(crewLow, crewMatLow, CREW.length);
  ctop.castShadow = clow.castShadow = true; const _col = new THREE.Color();
  CREW.forEach((c, i) => ctop.setColorAt(i, _col.set(CREW_COL[c.col])));
  ctop.instanceColor.needsUpdate = true;
  root.add(ctop, clow);
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  function updateCrew(t) {
    for (let i = 0; i < CREW.length; i++) {
      const c = CREW[i]; let y = DY, h = c.h, sy = 1, tilt = 0;
      if (c.mode === "walk") { const u = Math.sin(t * 0.35 + c.ph); c.x = c.x0 + c.ax * u; c.z = c.z0 + c.az * u; h = Math.atan2(c.ax * Math.cos(t * 0.35 + c.ph), c.az * Math.cos(t * 0.35 + c.ph)); y += Math.abs(Math.sin(t * 6 + c.ph)) * 0.06; }
      else if (c.mode === "kneel") { sy = 0.72; tilt = 0.12; }
      else if (c.mode === "signal") { h = HP + Math.sin(t * 0.7 + c.ph) * 0.6; tilt = Math.sin(t * 3 + c.ph) * 0.05; }
      else if (c.mode === "wave") { h = -HP; tilt = Math.sin(t * 4) * 0.08; }
      else h = c.h + Math.sin(t * 0.2 + c.ph) * 0.4;
      _v.set(c.x, y, c.z); _q.setFromEuler(_e.set(tilt, h, 0)); _s.set(1, sy, 1); _m4.compose(_v, _q, _s);
      ctop.setMatrixAt(i, _m4); clow.setMatrixAt(i, _m4);
    }
    ctop.instanceMatrix.needsUpdate = true; clow.instanceMatrix.needsUpdate = true;
  }
  updateCrew(0);

  // ---------------------------------------------------------------- 11. deck lighting: edge / centreline / drop lights, lens (instanced emissive dots)
  const LIGHTS = [];
  for (let x = -120; x <= 50; x += 6) LIGHTS.push([x, DY + 0.06, zLand(x), 0xfff6e0]); // landing centreline
  for (let x = -120; x <= 52; x += 9) for (const s of [-1, 1]) LIGHTS.push([x, DY + 0.06, zLand(x) + s * 11.2, 0xf2f2ee]);
  for (let k = 0; k < 8; k++) LIGHTS.push([-122.4, DY - 1.4 - k * 1.1, zLand(-122), 0xffb020]); // stern drop lights
  for (const [x, z] of OUTLINE) LIGHTS.push([x * 0.995, DY + 0.08, z * 0.97, 0x60a5fa]); // deck-edge blue
  for (let k = -2; k <= 2; k++) LIGHTS.push([-60, DY + 2.4, -28.7 + k * 0.6, 0x22ff66]); // lens datum bars
  LIGHTS.push([-60, DY + 2.9, -28.7, 0xff9a1a], [-60, DY + 3.5, -28.7, 0xff9a1a]); // meatball
  const lightIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), LIGHTS.length);
  LIGHTS.forEach(([x, y, z, c], i) => { lightIM.setMatrixAt(i, _m4.makeTranslation(x, y, z)); lightIM.setColorAt(i, _col.set(c)); });
  lightIM.instanceMatrix.needsUpdate = true; lightIM.instanceColor.needsUpdate = true; root.add(lightIM);
  const strobe = navLight(root, M.navW, MXF, DY + 39.7, ICZ, 0.35, 1.2); navLight(root, M.navR, MXF, DY + 36.2, ICZ + 1.0, 0.3); navLight(root, M.navG, 122, DY + 0.5, 12.6, 0.4); navLight(root, M.navR, 122, DY + 0.5, -12.6, 0.4); void strobe;

  // ---------------------------------------------------------------- 12. escort group (visual only, anchored offshore)
  const escorts = [];
  if (R.allyDestroyer) for (const [ex, ez, eh, num, nm] of [[CARRIER.x + 120, CARRIER.z - 165, HP + 0.05, "51", "DILL RAMAGE"], [CARRIER.x - 230, CARRIER.z + 150, HP - 0.08, "57", "PICKLETON"]]) {
    try { const m = R.allyDestroyer(num, false, nm); m.position.set(ex, 0, ez); m.rotation.y = eh; C.scene.add(m); escorts.push({ m, x: ex, z: ez, ph: Math.random() * 6 }); } catch (e) { console.warn("[dgm-supercarrier] escort", e); }
  }

  // ---------------------------------------------------------------- 13. per-frame: crew, steam wisps, antennas, lights at night, escorts bobbing
  let t = 0, steamCd = 0;
  const prevTick = window.__dgmUpdateExp;
  window.__dgmUpdateExp = function (dt) {
    if (prevTick) prevTick(dt);
    t += dt;
    if (!root.parent) return;
    radar3.rotation.y += dt * 3.2;
    for (const e of escorts) { e.m.position.y = Math.sin(t * 1.2 + e.ph) * 0.3; e.m.rotation.z = Math.sin(t * 0.9 + e.ph) * 0.015; }
    if (CARRIER.sunk) return;
    // only animate crew & steam when someone could see it
    const cam = C.camera; const near = cam ? Math.hypot(cam.position.x - CARRIER.x, cam.position.z - CARRIER.z) < 700 : true;
    if (near) {
      updateCrew(t);
      steamCd -= dt;
      if (steamCd <= 0 && C.spawnQ) { steamCd = 0.35; const c = CATS[(Math.random() * 2) | 0], u = Math.random(); const x = c.x0 + (c.x1 - c.x0) * u, z = c.z0 + (c.z1 - c.z0) * u; C.spawnQ(0, CARRIER.x + x, DY + 0.3 + (CARRIER.root ? CARRIER.root.position.y : 0), CARRIER.z + z, 0.6, 1.2, 0.2, 1.1, 2.4, 0.95, 0.97, 1.0, 0, 0.9); }
      const night = C.TOD && C.TOD.lamp != null ? C.TOD.lamp : 0;
      if (night > 0.25 && C.dynGlow) {
        const ry = CARRIER.root ? CARRIER.root.position.y : 0;
        C.dynGlow.add(CARRIER.x + ICX, DY + 15 + ry, CARRIER.z + IZ0 - 4, 1.0, 0.75, 0.45, 26, 0.6); // island floodlights onto the deck
        C.dynGlow.add(CARRIER.x - 60, DY + 3 + ry, CARRIER.z - 28.7, 1.0, 0.6, 0.1, 5, 0.9);
        C.dynGlow.add(CARRIER.x - 122, DY - 4 + ry, CARRIER.z + zLand(-122), 1.0, 0.7, 0.2, 6, 0.8);
      }
    }
  };

  return { root, radar, radar2, awacs, flag: flagG, deck: deckMesh, crew: CREW, parkedJets: parkedJets.length, escorts: escorts.length, lights: LIGHTS.length, outline: OUTLINE, cats: CATS };
}
