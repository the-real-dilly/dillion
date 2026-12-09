// DILLY NITE - second-wave places: eight medium named POIs (layouts only; terrain tweaks live in mapgen.js, decoration
// meshes in detail.js). Called from mapgen.genMapDetail before the road network is routed so A* connects every place.
// Pure data generation, deterministic (own seeded rng). Helpers come in through X so there is no import cycle.
import { mulberry32 } from "./util.js?v=20261208233859";

export function genPlaces(G, X) {
  const { W, ctx, H } = G;
  const { OCC, occTest, occCircle, occRect, props } = X;
  const rng = mulberry32((W.seed ^ 0x2f6e2b1) >>> 0);
  const rr = (a, b) => a + (b - a) * rng();
  const PI = Math.PI, TAU = PI * 2;
  const P = (id) => ctx.poiById[id];

  const bld = (p, dx, dz, s) => G.bld({ poiId: p.id, x: p.x + dx, z: p.z + dz, ...s });
  const deco = (o) => { if (o.y == null) o.y = H(o.x, o.z); return G.deco(o); };
  const solid = (x0, z0, x1, z1, hgt, y, surf = "wood") => ctx.addBox(x0, y, z0, x1, y + hgt, z1, surf, 0, { part: "collider" });
  const pole = (x, z, r, hgt, y) => { solid(x - r, z - r, x + r, z + r, hgt, y == null ? H(x, z) : y, "metal"); };
  const keep = (x0, z0, x1, z1) => occRect(W, x0, z0, x1, z1, OCC.DECO);
  const loot = (p, n, rad, minR = 6) => {
    for (let t = 0, k = 0; t < n * 14 && k < n; t++) {
      const a = rng() * TAU, d = minR + rng() * (rad - minR), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h = H(x, z);
      if (h < 1.0 || occTest(W, x, z, 1.6, OCC.BLD | OCC.DECO | OCC.ROAD | OCC.BRIDGE)) continue;
      ctx.addLoot(x, h + 0.3, z, 1); k++;
    }
  };
  const chest = (p, x, z, y, yaw) => ctx.addChest(p.id, y == null ? H(x, z) : y, z, yaw == null ? rng() * TAU : yaw);
  const scatter = (kind, p, n, rmin, rmax, sc0 = 0.9, sc1 = 1.2) => {
    for (let t = 0, k = 0; t < n * 14 && k < n; t++) {
      const a = rng() * TAU, d = rr(rmin, rmax);
      if (props(G, kind, p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, rr(sc0, sc1), rng() * TAU)) k++;
    }
  };
  const disc = (x, z, r, c, a = 0.85) => G.paint({ t: "disc", x, z, r, c, a });
  // a small graded terrace for a building out on a slope (raw: no grid snapping)
  const terrace = (x, z, r, h, o) => { if (h == null) h = H(x, z); o = o || r + 7; W._pads.push({ x, z, r, o, o2: o * o, h }); return h; };
  const gable = (b, color, snow, hgt) => deco({ k: "gable", x: b.x, z: b.z, y: b.y + b.h + 0.5, w: b.w + 1.0, d: b.d + 1.0, hgt: hgt || Math.min(b.w, b.d) * 0.5, yaw: Math.abs(Math.cos(b.yaw)) >= 0.5 ? 0 : PI / 2, color, snow: !!snow });
  const ch = (p, x, z, y, yaw) => { ctx.addChest(p.id, x, y == null ? H(x, z) : y, z, yaw == null ? rng() * TAU : yaw); };

  // ---------------------------------------------------------------------------------------------
  // CROCK CANNERY - the island's pickle factory: conveyor halls, brine vats, a striped smokestack, a giant jar
  {
    const p = P("cannery"), y0 = p.baseH;
    disc(p.x, p.z + 4, 30, "#9a9488", 0.75); disc(p.x, p.z - 4, 16, "#8b857a", 0.6);
    const hall = bld(p, 0, -22, { kind: "cannery_hall", w: 30, d: 14, floors: 1, floorH: 6.4, color: "#bfd8c6", roofColor: "#475569", accentColor: "#16a34a", yaw: 0, surf: "metal", openHangar: true });
    bld(p, 0, 30, { kind: "cannery_warehouse", w: 22, d: 11, floors: 1, floorH: 5.2, color: "#d6d3d1", roofColor: "#44403c", accentColor: "#f59e0b", yaw: 0, surf: "metal", openHangar: true });
    bld(p, -34, -2, { kind: "cannery_office", w: 11, d: 10, floors: 2, color: "#b4533c", roofColor: "#3f3f46", accentColor: "#fde68a", yaw: PI / 2, surf: "brick" });
    bld(p, -32, 20, { kind: "brine_lab", chests: 1, w: 9, d: 8, floors: 2, color: "#e2e8f0", roofColor: "#0f766e", accentColor: "#5eead4", yaw: PI / 2, surf: "concrete" });
    bld(p, 32, -34, { kind: "boiler_house", w: 9, d: 9, floors: 2, color: "#a8a29e", roofColor: "#292524", accentColor: "#ef4444", yaw: 0, surf: "brick", chests: 1 });
    bld(p, 30, 16, { kind: "cannery_canteen", w: 10, d: 8, floors: 1, color: "#fde68a", roofColor: "#166534", accentColor: "#22c55e", yaw: PI / 2, surf: "concrete" });
    // conveyor gantry from the hall to the vat yard, four brine vats, smokestack
    deco({ k: "gantry", x: p.x + 24, z: p.z - 14, y: y0, len: 26, hgt: 6, yaw: PI / 2 });
    for (let i = 0; i < 4; i++) {
      const vx = p.x + 42, vz = p.z - 14 + i * 9;
      deco({ k: "vat", x: vx, z: vz, y: y0, r: 3.6, hgt: 7.2, color: i % 2 ? "#4ade80" : "#65a30d" });
      solid(vx - 3.6, vz - 3.6, vx + 3.6, vz + 3.6, 7, y0, "metal");
    }
    keep(p.x + 36, p.z - 20, p.x + 48, p.z + 18);
    deco({ k: "stack", x: p.x + 14, z: p.z - 38, y: y0, hgt: 36, r: 1.7 });
    solid(p.x + 12, p.z - 40, p.x + 16, p.z - 36, 9, y0, "brick"); keep(p.x + 9, p.z - 43, p.x + 19, p.z - 33);
    // the giant jar by the gate (clear of the road end at the plaza centre)
    deco({ k: "giantjar", x: p.x - 16, z: p.z - 4, y: y0, hgt: 11, yaw: 0.3 });
    solid(p.x - 19.5, p.z - 7.5, p.x - 12.5, p.z - 0.5, 8, y0, "metal"); keep(p.x - 21, p.z - 9, p.x - 11, p.z + 1);
    for (let i = 0; i < 9; i++) props(G, "crate", p.x - 12 + (i % 3) * 2.4, p.z + 18 + ((i / 3) | 0) * 2.4, 0.9, rng() * 6);
    for (let i = 0; i < 4; i++) props(G, "barrel", p.x + 14 + i * 1.5, p.z + 24, 1);
    props(G, "car", p.x + 14, p.z + 38, 1.2, 0.2); props(G, "car", p.x - 26, p.z + 42, 1.2, -0.3);
    for (let i = 0; i < 7; i++) props(G, "fence", p.x - 44 + i * 2.5, p.z + 48, 1, 0);
    for (let i = 0; i < 5; i++) props(G, "lamp", p.x - 20 + i * 10, p.z + 11, 1, 0);
    scatter("pine", p, 8, 54, 68);
    ch(p, p.x + 36, p.z + 26); ch(p, hall.x + 11, hall.z, hall.y + 0.25);
    loot(p, 9, 50, 14);
  }

  // ---------------------------------------------------------------------------------------------
  // WOBBLY WHEEL FAIR - an abandoned fairground: ferris wheel, carousel, big top, funhouse, coaster lift hill
  {
    const p = P("fair"), y0 = p.baseH;
    disc(p.x, p.z, 46, "#b49a6c", 0.7); disc(p.x, p.z, 20, "#9d8a62", 0.6);
    deco({ k: "ferris", x: p.x - 4, z: p.z - 14, y: y0, r: 13.5, yaw: 0 });
    solid(p.x - 9, p.z - 16, p.x + 1, p.z - 12, 14, y0, "metal"); keep(p.x - 20, p.z - 22, p.x + 12, p.z - 8);
    deco({ k: "carousel", x: p.x - 28, z: p.z + 14, y: y0, r: 6.6 });
    solid(p.x - 34.5, p.z + 7.5, p.x - 21.5, p.z + 20.5, 3.4, y0, "wood"); keep(p.x - 36, p.z + 6, p.x - 20, p.z + 22);
    const top = bld(p, 28, -26, { kind: "big_top", w: 17, d: 17, floors: 1, floorH: 6.5, color: "#fca5a5", roofColor: "#be123c", accentColor: "#fef08a", yaw: 0, surf: "wood", openHangar: true });
    deco({ k: "bigtop", x: top.x, z: top.z, y: top.y + top.h + 0.4, r: 11.5, hgt: 7.5 });
    bld(p, -34, -24, { kind: "funhouse", w: 12, d: 10, floors: 2, color: "#c4b5fd", roofColor: "#7e22ce", accentColor: "#f0abfc", yaw: 0, surf: "wood" });
    bld(p, -38, 36, { kind: "spook_house", w: 10, d: 10, floors: 2, color: "#78716c", roofColor: "#1c1917", accentColor: "#a3e635", yaw: PI / 2, surf: "wood", chests: 1 });
    bld(p, 8, 40, { kind: "ticket_booth", w: 6, d: 5, floors: 1, color: "#fde68a", roofColor: "#b91c1c", accentColor: "#ef4444", yaw: 0, surf: "wood", chests: 0 });
    bld(p, 32, 14, { kind: "bumper_pavilion", w: 18, d: 12, floors: 1, floorH: 5, color: "#7dd3fc", roofColor: "#1d4ed8", accentColor: "#facc15", yaw: 0, surf: "metal", openHangar: true });
    bld(p, -4, 22, { kind: "snack_bar", w: 9, d: 7, floors: 1, color: "#fdba74", roofColor: "#9a3412", accentColor: "#fef08a", yaw: 0, surf: "wood" });
    deco({ k: "coaster", x: p.x + 52, z: p.z + 12, y: y0, yaw: PI / 2, len: 44 });
    solid(p.x + 49, p.z - 9, p.x + 55, p.z + 33, 3.4, y0, "wood"); keep(p.x + 46, p.z - 12, p.x + 58, p.z + 36);
    deco({ k: "arch", x: p.x, z: p.z + 54, y: H(p.x, p.z + 54), w: 14, hgt: 7.5, yaw: 0 });
    pole(p.x - 7.4, p.z + 54, 0.4, 6); pole(p.x + 7.4, p.z + 54, 0.4, 6);
    for (let i = 0; i < 6; i++) props(G, "bench", p.x - 16 + i * 6.4, p.z + 6, 1, 0);
    for (let i = 0; i < 6; i++) props(G, "lamp", p.x - 25 + i * 10, p.z + 31, 1, 0);
    for (let i = 0; i < 5; i++) props(G, "crate", p.x + 14 + (i % 3) * 2.4, p.z - 4 + ((i / 3) | 0) * 2.4, 0.9);
    scatter("oak", p, 6, 58, 70);
    ch(p, p.x - 6, p.z - 6); ch(p, p.x - 24, p.z + 24); ch(p, p.x + 40, p.z + 28);
    loot(p, 9, 52, 10);
  }

  // ---------------------------------------------------------------------------------------------
  // PARCH MESA - dusty outpost on a flat-topped mesa: motel, water tower, gas stop, garage, diner
  {
    const p = P("mesa"), y0 = p.baseH;
    disc(p.x, p.z, 44, "#c9a066", 0.8); disc(p.x, p.z, 18, "#b88e58", 0.6);
    bld(p, -6, -32, { kind: "dust_motel", w: 24, d: 9, floors: 2, color: "#f5c39b", roofColor: "#9a3412", accentColor: "#2dd4bf", yaw: 0, surf: "brick" });
    bld(p, -38, -4, { kind: "cactus_cafe", w: 12, d: 9, floors: 1, color: "#fde68a", roofColor: "#b45309", accentColor: "#22c55e", yaw: PI / 2, surf: "wood" });
    bld(p, 32, 24, { kind: "dust_stop_shop", w: 10, d: 7, floors: 1, color: "#f1f5f9", roofColor: "#b91c1c", accentColor: "#facc15", yaw: 0, surf: "concrete" });
    deco({ k: "canopy", x: p.x + 32, z: p.z + 6, y: y0, w: 12, d: 8, hgt: 4.6 });
    for (const [ox, oz] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) pole(p.x + 32 + ox, p.z + 6 + oz, 0.3, 4.6, y0);
    deco({ k: "pump", x: p.x + 29.5, z: p.z + 6, y: y0 }); deco({ k: "pump", x: p.x + 34.5, z: p.z + 6, y: y0 }); keep(p.x + 24, p.z + 1, p.x + 40, p.z + 11);
    bld(p, -34, 22, { kind: "desert_garage", w: 14, d: 10, floors: 1, floorH: 4.6, color: "#a8a29e", roofColor: "#44403c", accentColor: "#f59e0b", yaw: 0, surf: "metal", openHangar: true });
    bld(p, 32, -28, { kind: "sheriff_office", chests: 1, w: 9, d: 8, floors: 2, color: "#e7d3a9", roofColor: "#78350f", accentColor: "#fbbf24", yaw: 0, surf: "wood" });
    bld(p, 0, 34, { kind: "trading_post", w: 14, d: 9, floors: 1, color: "#d6a373", roofColor: "#7c2d12", accentColor: "#f97316", yaw: 0, surf: "wood" });
    deco({ k: "wtower", x: p.x - 20, z: p.z - 8, y: y0, hgt: 17, r: 5 });
    solid(p.x - 24, p.z - 12, p.x - 16, p.z - 4, 3, y0, "wood");
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pole(p.x - 20 + sx * 3.6, p.z - 8 + sz * 3.6, 0.35, 17, y0);
    keep(p.x - 25, p.z - 13, p.x - 15, p.z - 3);
    deco({ k: "windmill", x: p.x + 14, z: p.z - 14, y: y0, hgt: 13 }); pole(p.x + 14, p.z - 14, 0.9, 5, y0); keep(p.x + 11, p.z - 17, p.x + 17, p.z - 11);
    for (let i = 0, n = 0; i < 60 && n < 12; i++) {
      const a = rng() * TAU, d = rr(14, 52), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (occTest(W, x, z, 3, OCC.BLD | OCC.DECO | OCC.ROAD)) continue;
      deco({ k: "cactus", x, z, y: H(x, z), s: rr(0.8, 1.5), yaw: rng() * TAU }); occCircle(W, x, z, 1.4, OCC.DECO); n++;
    }
    scatter("boulder", p, 6, 40, 60, 0.9, 2.0);
    props(G, "car", p.x - 10, p.z + 14, 1.2, 1.2); props(G, "car", p.x + 46, p.z + 8, 1.25, 0.1);
    for (let i = 0; i < 5; i++) props(G, "barrel", p.x - 30 + i * 1.5, p.z + 38, 1);
    for (let i = 0; i < 4; i++) props(G, "crate", p.x + 8 + i * 2.5, p.z + 22, 0.9);
    ch(p, p.x + 20, p.z - 6); ch(p, p.x - 6, p.z + 8);
    loot(p, 9, 50, 10);
  }

  // ---------------------------------------------------------------------------------------------
  // SKYJAR OBSERVATORY - a summit plateau on the Slate Teeth: domed observatory, big dish, dorm and workshops
  {
    const p = P("observ"), y0 = p.baseH;
    disc(p.x, p.z, 30, "#8d887f", 0.6);
    const main = bld(p, 0, -6, { kind: "observatory_main", w: 12, d: 12, floors: 3, color: "#e7e5e4", roofColor: "#475569", accentColor: "#38bdf8", yaw: 0, surf: "concrete" });
    deco({ k: "dome", x: main.x, z: main.z, y: main.y + main.h + 0.7, r: 6.6, color: "#f8fafc" });
    bld(p, -22, 8, { kind: "visitor_center", w: 14, d: 10, floors: 1, color: "#fde68a", roofColor: "#0f766e", accentColor: "#14b8a6", yaw: 0, surf: "concrete" });
    const ann = bld(p, 20, 6, { kind: "telescope_annex", chests: 1, w: 8, d: 8, floors: 2, color: "#cbd5e1", roofColor: "#334155", accentColor: "#a78bfa", yaw: PI / 2, surf: "concrete" });
    deco({ k: "dome", x: ann.x, z: ann.z, y: ann.y + ann.h + 0.7, r: 4.2, color: "#e2e8f0" });
    bld(p, -20, -22, { kind: "star_dorm", chests: 1, w: 12, d: 9, floors: 2, color: "#94a3b8", roofColor: "#1e293b", accentColor: "#facc15", yaw: PI / 2, surf: "concrete" });
    bld(p, 2, 24, { kind: "weather_hut", chests: 1, w: 6, d: 6, floors: 3, color: "#d6d3d1", roofColor: "#7f1d1d", accentColor: "#ef4444", yaw: 0, surf: "concrete" });
    deco({ k: "dish", x: p.x + 31, z: p.z - 6, y: y0, r: 8.5, yaw: -0.5 });
    solid(p.x + 28, p.z - 9, p.x + 34, p.z - 3, 4, y0, "metal"); keep(p.x + 22, p.z - 15, p.x + 40, p.z + 3);
    for (let i = 0; i < 6; i++) props(G, "bench", p.x - 16 + i * 6.5, p.z + 18, 1, 0);
    scatter("boulder", p, 6, 30, 46, 0.9, 2.2);
    for (let i = 0; i < 4; i++) props(G, "crate", p.x - 8 + i * 2.4, p.z - 32, 0.9);
    ch(p, p.x - 8, p.z + 2); ch(p, p.x + 8, p.z + 18);
    loot(p, 8, 36, 10);
  }

  // ---------------------------------------------------------------------------------------------
  // SALTBACK CHALETS - alpine village on the bench west of the peak: gable-roofed chalets, great lodge, ski lift
  {
    const p = P("chalets"), y0 = p.baseH;
    disc(p.x, p.z, 46, "#eef4fa", 0.8); disc(p.x, p.z, 30, "#e2eaf3", 0.7);
    const lodge = bld(p, -4, -26, { kind: "grand_lodge", w: 16, d: 12, floors: 3, color: "#92400e", roofColor: "#e2e8f0", accentColor: "#fbbf24", yaw: 0, surf: "wood" });
    gable(lodge, "#7f1d1d", true, 5.6);
    const chal = [[-30, -6, "#a16207", "#38bdf8"], [-28, 16, "#b45309", "#f87171"], [28, 16, "#78350f", "#4ade80"]];
    chal.forEach(([dx, dz, col, acc], i) => { const b = bld(p, dx, dz, { kind: "alpine_chalet_" + i, w: 9, d: 8, floors: 2, color: col, roofColor: "#e2e8f0", accentColor: acc, yaw: i % 2 ? PI / 2 : 0, surf: "wood", chests: 1 }); gable(b, "#6b3f1c", true, 3.6); });
    const cafe = bld(p, 4, 30, { kind: "ski_cafe", w: 12, d: 8, floors: 1, color: "#fde68a", roofColor: "#b91c1c", accentColor: "#ef4444", yaw: 0, surf: "wood" });
    gable(cafe, "#9a3412", true, 3.2);
    const stn = bld(p, 24, -30, { kind: "gondola_station", w: 8, d: 8, floors: 2, color: "#cbd5e1", roofColor: "#334155", accentColor: "#f97316", yaw: PI / 2, surf: "concrete", chests: 1 });
    const pts = []; for (let i = 0; i < 5; i++) { const x = stn.x + 9 + i * 10, z = stn.z + 1 - i * 1.5; pts.push([x, z, H(x, z)]); }
    deco({ k: "skilift", pts, base: [stn.x + 4, stn.z, stn.y + 5.4] });
    pts.forEach(([x, z, y]) => { pole(x, z, 0.4, 9, y); occCircle(W, x, z, 3, OCC.DECO); });
    deco({ k: "firepit", x: p.x + 6, z: p.z + 6, y: y0 }); occCircle(W, p.x + 6, p.z + 6, 3, OCC.DECO);
    for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.4; props(G, "bench", p.x + 6 + Math.cos(a) * 4.2, p.z + 6 + Math.sin(a) * 4.2, 1, a + PI / 2); }
    scatter("pine", p, 20, 38, 64, 1.0, 1.7);
    for (let i = 0; i < 5; i++) props(G, "crate", p.x - 14 + i * 2.4, p.z + 10, 0.9);
    ch(p, p.x + 12, p.z + 20);
    loot(p, 8, 42, 8);
  }

  // ---------------------------------------------------------------------------------------------
  // GHERKIN BAYOU - houses on mud islets between shallow pools, linked by boardwalks, cypress and boats
  {
    const p = P("bayou"), yD = 1.55;
    disc(p.x, p.z, 66, "#4a5f34", 0.55); disc(p.x, p.z, 30, "#5b6e3c", 0.45);
    const homes = [
      [-32, -22, 9, 8, "#a3b18a", "#d9b44a", "stilt_house_a"], [28, -26, 9, 8, "#c9a66b", "#2dd4bf", "stilt_house_b"],
      [-38, 14, 8, 8, "#8fa68a", "#f87171", "stilt_house_c"], [34, 12, 9, 8, "#b8a07a", "#fde68a", "stilt_house_d"]
    ];
    homes.forEach(([dx, dz, w, d, col, acc, kind], i) => {
      terrace(p.x + dx, p.z + dz, Math.max(w, d) * 0.5 + 3.4, 1.4, Math.max(w, d) * 0.5 + 7);
      bld(p, dx, dz, { kind, w, d, floors: 2, color: col, roofColor: "#5b4a2e", accentColor: acc, yaw: i % 2 ? PI / 2 : 0, surf: "wood", chests: i === 1 || i === 3 ? 1 : undefined });
    });
    terrace(p.x, p.z, 12, 1.4, 19);
    terrace(p.x - 2, p.z + 34, 10, 1.4, 16);
    bld(p, -2, 34, { kind: "bayou_cookhouse", w: 13, d: 9, floors: 1, color: "#d6b88d", roofColor: "#7c2d12", accentColor: "#f97316", yaw: 0, surf: "wood" });
    // boardwalks (decks over the pools): the main line is on the plaza axis, spurs reach every house
    const walk = (x0, z0, x1, z1, w = 2.6) => {
      const ax = Math.abs(x1 - x0) > Math.abs(z1 - z0), hw = w / 2;
      deco({ k: "boardwalk", x0: p.x + x0, z0: p.z + z0, x1: p.x + x1, z1: p.z + z1, y: yD, w });
      const bx0 = p.x + Math.min(x0, x1) - (ax ? 0 : hw), bz0 = p.z + Math.min(z0, z1) - (ax ? hw : 0), bx1 = p.x + Math.max(x0, x1) + (ax ? 0 : hw), bz1 = p.z + Math.max(z0, z1) + (ax ? hw : 0);
      ctx.addBox(bx0, yD - 0.3, bz0, bx1, yD, bz1, "wood", 0, { part: "wall", color: "#8a6a47", bridge: true });
      occRect(W, bx0 - 1, bz0 - 1, bx1 + 1, bz1 + 1, OCC.DECO);
    };
    walk(-36, 1, 36, 1); walk(-26, -22, -26, 1); walk(24, -26, 24, 1); walk(-32, 1, -32, 14); walk(30, 1, 30, 12);
    walk(0, 1, 0, 34); walk(0, -30, 0, 1);
    for (const [dx, dz, yw] of [[-20, -10, 0.4], [14, -12, -0.6], [-10, 22, 1.2], [20, 24, 0.3]]) deco({ k: "boat", x: p.x + dx, z: p.z + dz, y: 0.0, yaw: yw });
    for (let t = 0, n = 0; t < 500 && n < 18; t++) {
      const a = rng() * TAU, d = rr(10, 66), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h = H(x, z);
      if (occTest(W, x, z, 2.6, OCC.BLD | OCC.DECO | OCC.ROAD) || h < -0.7) continue;
      deco({ k: "cypress", x, z, y: h, s: rr(0.9, 1.5), yaw: rng() * TAU }); occCircle(W, x, z, 1.8, OCC.DECO);
      solid(x - 0.55, z - 0.55, x + 0.55, z + 0.55, 6, h, "wood"); n++;
    }
    for (let i = 0; i < 12; i++) props(G, i % 2 ? "barrel" : "crate", p.x - 24 + (i % 6) * 2.2 + rr(-0.5, 0.5), p.z + 24 + ((i / 6) | 0) * 2.4, 0.9);
    ch(p, p.x + 16, p.z + 2, yD); ch(p, p.x - 18, p.z + 2, yD);
    loot(p, 8, 46, 10);
  }

  // ---------------------------------------------------------------------------------------------
  // SPRAY POINT RESORT - a beach terrace under the east bluffs: hotel tower, shop row, tiki bar, water slide, boardwalk
  {
    const p = P("resort");
    disc(p.x - 6, p.z, 48, "#e9d9a6", 0.85); disc(p.x - 22, p.z, 14, "#d8c68e", 0.5);
    const hotel = bld(p, -32, -6, { kind: "spray_hotel", chests: 1, w: 14, d: 12, floors: 5, color: "#fbcfe8", roofColor: "#0e7490", accentColor: "#fde047", yaw: PI / 2, surf: "concrete" });
    deco({ k: "tallsign", x: hotel.x, z: hotel.z, y: hotel.y + hotel.h + 0.7, w: 11, hgt: 3.2, color: "#fde047" });
    const shops = [[-12, -34, "boardwalk_grill", "#fdba74", "#b91c1c"], [-12, -14, "surf_shop", "#7dd3fc", "#0369a1"], [-12, 40, "pickle_pier_shop", "#bbf7d0", "#15803d"]];
    shops.forEach(([dx, dz, kind, col, roof]) => bld(p, dx, dz, { kind, w: 9, d: 8, floors: 1, color: col, roofColor: roof, accentColor: "#fef08a", yaw: PI / 2, surf: "wood" }));
    bld(p, 8, 6, { kind: "tiki_bar", w: 10, d: 9, floors: 1, floorH: 4.0, color: "#d6a373", roofColor: "#78350f", accentColor: "#f97316", yaw: PI / 2, surf: "wood", openHangar: true });
    bld(p, 14, -22, { kind: "lifeguard_tower", w: 4.4, d: 4.4, floors: 2, color: "#f8fafc", roofColor: "#dc2626", accentColor: "#ef4444", yaw: 0, surf: "wood", chests: 1 });
    deco({ k: "slide", x: p.x - 24, z: p.z + 30, y: p.baseH, hgt: 14 }); solid(p.x - 28, p.z + 26, p.x - 20, p.z + 34, 14, p.baseH, "wood"); keep(p.x - 31, p.z + 23, p.x - 17, p.z + 37);
    const bx = p.x + 20, by = H(bx, p.z) + 0.15;
    deco({ k: "boardwalk", x0: bx, z0: p.z - 56, x1: bx, z1: p.z + 56, y: by, w: 4.6, rail: true });
    ctx.addBox(bx - 2.3, by - 0.3, p.z - 56, bx + 2.3, by, p.z + 56, "wood", 0, { part: "wall", color: "#a07a4a", bridge: true });
    occRect(W, bx - 4, p.z - 58, bx + 4, p.z + 58, OCC.DECO);
    for (let i = 0; i < 12; i++) props(G, "lamp", bx - 3.4, p.z - 50 + i * 9, 1, 0);
    for (let i = 0; i < 9; i++) { const x = p.x + 30 + rr(-1, 5), z = p.z - 44 + i * 11 + rr(-2, 2); if (!occTest(W, x, z, 2, OCC.BLD | OCC.DECO) && H(x, z) > 1.2) deco({ k: "umbrella", x, z, y: H(x, z), color: ["#ef4444", "#facc15", "#38bdf8", "#f472b6", "#4ade80"][i % 5] }); }
    for (let i = 0; i < 14; i++) {
      const x = p.x - 4 + rr(-6, 8) + (i % 2) * 16, z = p.z - 52 + i * 8 + rr(-2, 2);
      if (!occTest(W, x, z, 3, OCC.BLD | OCC.DECO | OCC.ROAD) && H(x, z) > 1.2) { deco({ k: "palm", x, z, y: H(x, z), s: rr(0.9, 1.3), yaw: rng() * TAU }); occCircle(W, x, z, 1.6, OCC.DECO); }
    }
    for (const z of [-30, 10, 30]) props(G, "bench", bx + 4, p.z + z, 1, PI / 2);
    for (let i = 0; i < 4; i++) props(G, "crate", p.x - 22 + i * 2.4, p.z - 30, 0.9);
    ch(p, p.x + 4, p.z - 30); ch(p, p.x - 6, p.z + 26); ch(p, p.x + 26, p.z + 18);
    loot(p, 9, 50, 8);
  }

  gullet();

  // ---------------------------------------------------------------------------------------------
  // GULLET COVE - fishing village stepped down a sea cliff to a pebble cove: inn, net loft, lighthouse, piers, boats
  function gullet() {
    const p = P("gullet");
    disc(p.x, p.z, 30, "#a09a8a", 0.6);
    // clifftop terrace (plateau, inland of the bluff edge)
    bld(p, 6, -8, { kind: "gull_inn", w: 14, d: 10, floors: 2, color: "#e2e8f0", roofColor: "#1d4ed8", accentColor: "#38bdf8", yaw: 0, surf: "wood" });
    bld(p, -16, 24, { kind: "net_loft", w: 12, d: 9, floors: 1, color: "#a16207", roofColor: "#451a03", accentColor: "#fde68a", yaw: PI / 2, surf: "wood", openHangar: true });
    bld(p, 28, -22, { kind: "cove_cottage_a", w: 9, d: 8, floors: 2, color: "#fecaca", roofColor: "#7f1d1d", accentColor: "#fef2f2", yaw: PI / 2, surf: "wood", chests: 1 });
    bld(p, 34, 8, { kind: "cove_cottage_b", w: 9, d: 8, floors: 2, color: "#bfdbfe", roofColor: "#1e3a8a", accentColor: "#e0f2fe", yaw: 0, surf: "wood", chests: 1 });
    const lh = bld(p, 30, -48, { kind: "gull_lighthouse", w: 6, d: 6, floors: 4, color: "#f8fafc", roofColor: "#b91c1c", accentColor: "#ef4444", yaw: 0, surf: "concrete", chests: 1 });
    deco({ k: "beacon", x: lh.x, z: lh.z, y: lh.y + lh.h + 0.6, r: 3.3 });
    // lower town on the cove shelf (own graded terraces)
    const shelf = [[-432, -413, 12, 8, 1, "fish_market", "#fdba74", "#0f766e", PI / 2, true], [-426, -428, 10, 8, 1, "boat_shed", "#94a3b8", "#334155", 0, true]];
    for (const [x, z, w, d, fl, kind, col, roof, yaw, hang] of shelf) {
      terrace(x, z, Math.max(w, d) * 0.5 + 3, H(x, z), Math.max(w, d) * 0.5 + 9);
      G.bld({ poiId: p.id, kind, x, z, w, d, floors: fl, floorH: hang ? 4.2 : 3.6, color: col, roofColor: roof, accentColor: "#fde68a", yaw, surf: "wood", openHangar: hang, chests: kind === "fish_market" ? undefined : 0 });
    }
    // two piers reaching into the cove (found from the real shoreline), boats and a harbour crane
    const dockAt = (x, z, dx, dz, len) => {
      let s = 0; while (s < 40 && H(x + dx * s, z + dz * s) > 0.9) s++;
      const x0 = x + dx * (s - 3), z0 = z + dz * (s - 3), x1 = x0 + dx * len, z1 = z0 + dz * len;
      deco({ k: "dock", x0, z0, x1, z1, y: 1.15, w: 3.2 });
      ctx.addBox(Math.min(x0, x1) - (dx ? 0 : 1.6), 0.85, Math.min(z0, z1) - (dz ? 0 : 1.6), Math.max(x0, x1) + (dx ? 0 : 1.6), 1.15, Math.max(z0, z1) + (dz ? 0 : 1.6), "wood", 0, { part: "wall", color: "#a07a4a", bridge: true });
      occRect(W, Math.min(x0, x1) - 4, Math.min(z0, z1) - 4, Math.max(x0, x1) + 4, Math.max(z0, z1) + 4, OCC.DECO);
      return [x0, z0, x1, z1];
    };
    const d1 = dockAt(-440, -418, -1, 0, 30), d2 = dockAt(-436, -430, 0, -1, 28);
    ch(p, d1[2] + 2.5, d1[3], 1.15, 1.5); ch(p, d2[2], d2[3] + 2.5, 1.15, 0);
    deco({ k: "boat", x: d1[2] + 8, z: d1[3] + 4.2, y: 0, yaw: PI / 2 }); deco({ k: "boat", x: d1[2] + 14, z: d1[3] - 4.4, y: 0, yaw: PI / 2 + 0.2 });
    deco({ k: "boat", x: d2[2] + 4.6, z: d2[3] + 10, y: 0, yaw: 0.2 }); deco({ k: "boat", x: d2[2] - 4.6, z: d2[3] + 16, y: 0, yaw: -0.2 });
    deco({ k: "crane", x: -432, z: -406, y: H(-432, -406), yaw: PI / 2 }); pole(-432, -406, 1.4, 9);
    for (let i = 0; i < 5; i++) props(G, "crate", p.x - 14 + i * 2.3, p.z + 40, 0.9);
    for (let i = 0; i < 4; i++) props(G, "barrel", p.x + 16 + i * 1.5, p.z + 32, 1);
    props(G, "car", p.x + 34, p.z + 34, 1.2, 0.5);
    for (let i = 0; i < 8; i++) props(G, "fence", p.x - 6 + i * 2.5, p.z + 44, 1, 0);
    ch(p, p.x - 22, p.z - 6); ch(p, p.x + 14, p.z + 28);
    loot(p, 6, 44, 8);
  }
}
