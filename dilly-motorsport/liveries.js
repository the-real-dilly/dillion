// Dilly Motorsport - livery data + procedural livery canvases (all fictional).
// Each livery canvas is a 1024x512 atlas: left side, right side, top, front, rear + a swatch palette.

export const ATLAS = {
  W: 1024, H: 512,
  RG: {
    sideL: [0, 0, 1024, 176], sideR: [0, 176, 1024, 176],
    top: [0, 352, 704, 160], front: [704, 352, 150, 160], rear: [854, 352, 150, 160],
    pal: [1008, 352, 16, 160],
  },
  SW: { tyre: 0, carbon: 1, metal: 2, glass: 3, white: 4, dark: 5, accent: 6, light: 7 },
  SWATCH: ['#141518', '#25282d', '#8d959d', '#16232b', '#e9ecee', '#0b0c0e', '#c8cdd2', '#fff3c4'],
  cfg: {
    formula: { zmin: -3.0, zmax: 2.7, ymax: 1.1, xh: 1.05 },
    stock: { zmin: -2.7, zmax: 2.7, ymax: 1.45, xh: 1.1 },
  },
};

const T = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|'));
const FORMULA_TEAMS = T(`
Brine Co. Racing|#1f9d55|#f4efd8|#0d3b24
Crunch Cola Works|#d7263d|#ffffff|#1b1b1b
Gherkin Garage GP|#3f6f17|#c6e03a|#0f1a08
DillyNet Motorsport|#1479ff|#00e5ff|#0a1a3a
Relish Racing|#e6b800|#7a1f1f|#ffffff
Tangy Tyres Grand Prix|#ff7b00|#1d1d1f|#ffffff
Vinny's Vinegar Team|#7b2cbf|#e0aaff|#240046
PickleTek Dynamics|#00a896|#f0f3bd|#02353c
Sour Cream Fuels|#f1f1f1|#2a9d8f|#264653
Ferment Energy|#b5179e|#ffd60a|#240046
Dill-Bit Tools Racing|#ffc300|#0b0b0b|#ffffff
Kosher Kwik Lube|#0077b6|#ffffff|#ffb703
Cornichon Credit|#6a994e|#bc4749|#f2e8cf
Snap Pea Bank|#8ac926|#1982c4|#ffffff
Zesty Zip Mobile|#ff006e|#3a0ca3|#ffffff
Briney Brakes Racing|#4361ee|#f72585|#ffffff
Mustard Motor Oil|#e9c46a|#e76f51|#264653
Vinegar Velocity|#9d0208|#faa307|#370617
Fermenta Speed|#2b2d42|#ef233c|#edf2f4
Jar Lid Motorsport|#adb5bd|#e63946|#1d3557
Olive Oil Athletic|#606c38|#fefae0|#283618
Cucumber Cool GP|#2ec4b6|#cbf3f0|#ff9f1c
Dilly Dairy Racing|#fafafa|#1c7c54|#d62828
Brinewood Classic|#3d405b|#81b29a|#f2cc8f
`);
const STOCK_TEAMS = T(`
Crunch Cola Racing|#d7263d|#ffffff|#111111
Brine Co. Motorsports|#2d9c4f|#ffffff|#0b3d1f
Gherkin Garage Racing|#4f7d1c|#e6f04a|#111111
DillyNet Speed Team|#1d5fd6|#6fe3ff|#06163a
Relish Radio Racing|#f2c200|#c1121f|#111111
Tangy Tyre Racing|#ff7a00|#111111|#ffffff
Vinegar Hill Motorsports|#6a1b9a|#e1bee7|#ffffff
Mustard Oil Racing|#ffd23f|#3bceac|#0e0e0e
Sour Pickle Racing|#7cb518|#2b2d42|#ffffff
Kosher Kwik Lube Racing|#0096c7|#ffffff|#ffb703
Fermenta Energy Racing|#e63946|#ffb703|#1d3557
Jar Lid Motorsports|#adb5bd|#d90429|#2b2d42
PickleTek Racing|#00a896|#f0f3bd|#05445e
Dill-Bit Tools Racing|#ffc300|#0b0b0b|#ffffff
Snap Pea Bank Racing|#8ac926|#1982c4|#ffffff
Cornichon Credit Racing|#588157|#e63946|#f1faee
Zesty Zip Racing|#ff006e|#3a0ca3|#ffffff
Briney Brakes Racing|#3a86ff|#ff006e|#ffffff
Olive Oil Athletic|#606c38|#fefae0|#bc6c25
Cucumber Cool Racing|#2ec4b6|#ffffff|#ff9f1c
Dilly Dairy Racing|#f8f9fa|#1c7c54|#d62828
Brinewood Classics|#264653|#e9c46a|#f4a261
Barrel Aged Racing|#8b5a2b|#f4d58d|#1b1b1b
Half Sour Hustlers|#9ef01a|#2b2d42|#ffffff
Bread & Butter Brigade|#f7b538|#780116|#ffffff
Spear & Slice Racing|#38b000|#d8f3dc|#081c15
Pucker Power Racing|#ff5400|#ffbd00|#390099
Garlic Dill Racing|#e5e5e5|#2d6a4f|#000000
Sweet Gherkin Speed|#f15bb5|#00bbf9|#fee440
Hot Pepper Pickle Co.|#b00020|#ffd166|#111111
Lunch Counter Racing|#355070|#e56b6f|#eaac8b
Midnight Brine Racing|#0b132b|#5bc0be|#f7f7ff
`);

export const SPONSORS = [
  ['BRINE CO.', '#0e7a3e', '#ffffff', 0], ['CRUNCH COLA', '#d7263d', '#ffffff', 3], ['GHERKIN GARAGE', '#2f4f12', '#e6f04a', 5],
  ['DILLYNET', '#0b1f5c', '#37e1ff', 2], ['RELISH RADIO', '#ffcf1a', '#7a1f1f', 4], ['TANGY TYRES', '#ff7b00', '#111111', 3],
  ['PICKLETEK', '#023b3a', '#7ff5e0', 5], ["VINNY'S VINEGAR", '#3c096c', '#e0aaff', 1], ['SOUR CREAM FUELS', '#ffffff', '#1d6f68', 1],
  ['FERMENT ENERGY', '#240046', '#ffd60a', 2], ['DILL-BIT TOOLS', '#111111', '#ffc300', 5], ['KOSHER KWIK LUBE', '#ffffff', '#0077b6', 3],
  ['CORNICHON CREDIT', '#f2e8cf', '#386641', 4], ['SNAP PEA BANK', '#1982c4', '#ffffff', 0], ['ZESTY ZIP', '#3a0ca3', '#ff8fc7', 2],
  ['BRINEY BRAKES', '#111111', '#ff3b3b', 3], ['MUSTARD MOTOR OIL', '#e9b800', '#2b1b00', 1], ['JAR LID', '#1d3557', '#f1faee', 4],
  ['OLIVE OIL ATHLETIC', '#283618', '#fefae0', 0], ['CUCUMBER COOL', '#1b998b', '#ffffff', 1], ['DILLY DAIRY', '#ffffff', '#1c7c54', 0],
  ['BARREL AGED', '#4a2c0f', '#f4d58d', 5], ['PUCKER POWER', '#ffbd00', '#390099', 3], ['DILLY GAMING', '#0f2f25', '#7dffb0', 2],
];
export const CONTINGENCY = ['PICKLE PLUG SPARK', 'DILL OIL', 'GHERKIN TYRES', 'BRINE BRAKES', 'CRUNCH CHAINS', 'JARLID FILTERS', 'KOSHER COOLANT', 'RELISH RADIATORS', 'VINEGAR SHOCKS'];

function mkList(rows, series) {
  return rows.map(([name, c1, c2, c3], i) => ({
    id: i, series, name, short: name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(),
    colors: [c1, c2, c3], pat: (i * 5 + (series === 'stock' ? 3 : 1)) % 12,
    numStyle: (i * 7 + (series === 'stock' ? 1 : 2)) % 6,
    number: series === 'stock' ? ((i * 17 + 3) % 98) + 1 : ((i * 13 + 5) % 98) + 1,
    sponsorIdx: [(i * 3) % SPONSORS.length, (i * 3 + 7) % SPONSORS.length, (i * 3 + 13) % SPONSORS.length, (i * 3 + 19) % SPONSORS.length],
    helmet: [c2, c1, c3],
  }));
}
export const LIVERIES = { formula: mkList(FORMULA_TEAMS, 'formula'), stock: mkList(STOCK_TEAMS, 'stock') };

export function lum(hex) {
  const n = parseInt(hex.slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
export function shade(hex, a) { // a>0 lighten, a<0 darken
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(a >= 0 ? c + (255 - c) * a : c * (1 + a))));
  return '#' + [f(r), f(g), f(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const FONT = '"Arial Black","Impact","DejaVu Sans",Arial,sans-serif';

function logo(ctx, kind, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = col; ctx.strokeStyle = col;
  if (kind === 0) { // pickle
    ctx.rotate(-0.5); ctx.beginPath(); ctx.ellipse(0, 0, s * 0.95, s * 0.45, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.28)'; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(i * s * 0.35, 0, s * 0.07, 0, 7); ctx.fill(); }
  } else if (kind === 1) { ctx.beginPath(); ctx.moveTo(0, -s); ctx.bezierCurveTo(s, 0, s * 0.7, s, 0, s); ctx.bezierCurveTo(-s * 0.7, s, -s, 0, 0, -s); ctx.fill(); }
  else if (kind === 2) { ctx.beginPath(); ctx.moveTo(s * 0.3, -s); ctx.lineTo(-s * 0.6, s * 0.1); ctx.lineTo(-s * 0.05, s * 0.1); ctx.lineTo(-s * 0.3, s); ctx.lineTo(s * 0.6, -s * 0.15); ctx.lineTo(s * 0.05, -s * 0.15); ctx.closePath(); ctx.fill(); }
  else if (kind === 3) { ctx.lineWidth = s * 0.28; ctx.beginPath(); ctx.arc(0, 0, s * 0.8, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, 7); ctx.fill(); }
  else if (kind === 4) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.45 : s; const a = -1.57 + i * 0.628; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
  else { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * 1.047; ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s); } ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(0, 0, s * 0.4, 0, 7); ctx.fill(); }
  ctx.restore();
}

function mkApi(ctx, name) {
  const [x, y, w, h] = ATLAS.RG[name];
  const facing = name === 'sideR' ? 'l' : 'r';
  const X = (f) => (facing === 'r' ? f * w : (1 - f) * w);
  const Y = (v) => (1 - v) * h;
  const g = {
    ctx, x, y, w, h, X, Y, name,
    begin() { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.translate(x, y); },
    end() { ctx.restore(); },
    poly(pts, fill) { ctx.beginPath(); pts.forEach(([f, v], i) => (i ? ctx.lineTo(X(f), Y(v)) : ctx.moveTo(X(f), Y(v)))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); },
    rect(f0, v0, f1, v1, fill) { g.poly([[f0, v0], [f1, v0], [f1, v1], [f0, v1]], fill); },
    text(str, f, v, size, col, o = {}) {
      ctx.save(); ctx.translate(X(f), Y(v)); ctx.rotate(g.tr || 0); ctx.scale(g.tsx || 1, 1); if (o.rot) ctx.rotate(o.rot);
      ctx.font = `${o.italic === false ? '' : 'italic '}900 ${size}px ${FONT}`; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle';
      if (o.maxW) { const mw = ctx.measureText(str).width; if (mw > o.maxW) ctx.scale(o.maxW / mw, 1); }
      if (o.stroke) { ctx.lineWidth = o.sw || size * 0.12; ctx.strokeStyle = o.stroke; ctx.lineJoin = 'round'; ctx.strokeText(str, 0, 0); }
      ctx.fillStyle = col; ctx.fillText(str, 0, 0); ctx.restore();
    },
    block(f, v, wpx, hpx, sp, size) { // sponsor block
      const [t, bg, fg, lg] = sp; ctx.save(); ctx.translate(X(f), Y(v)); ctx.rotate(g.tr || 0); ctx.scale(g.tsx || 1, 1);
      ctx.fillStyle = bg; const r = hpx * 0.2; ctx.beginPath(); ctx.moveTo(-wpx / 2 + r, -hpx / 2); ctx.arcTo(wpx / 2, -hpx / 2, wpx / 2, hpx / 2, r); ctx.arcTo(wpx / 2, hpx / 2, -wpx / 2, hpx / 2, r); ctx.arcTo(-wpx / 2, hpx / 2, -wpx / 2, -hpx / 2, r); ctx.arcTo(-wpx / 2, -hpx / 2, wpx / 2, -hpx / 2, r); ctx.fill();
      logo(ctx, lg, -wpx / 2 + hpx * 0.45, 0, hpx * 0.28, fg);
      ctx.font = `italic 900 ${size}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const tw = ctx.measureText(t).width; const avail = wpx - hpx * 0.95;
      ctx.save(); ctx.translate(-wpx / 2 + hpx * 0.85, 0); if (tw > avail) ctx.scale(avail / tw, 1); ctx.fillStyle = fg; ctx.fillText(t, 0, 0); ctx.restore(); ctx.restore();
    },
    logo(kind, f, v, s, col) { logo(ctx, kind, X(f), Y(v), s, col); },
  };
  return g;
}

function pattern(g, spec, series) {
  const [c1, c2, c3] = spec.colors; const p = spec.pat; const ctx = g.ctx;
  switch (p) {
    case 0: g.poly([[0.22, 0], [0.36, 0], [0.56, 1], [0.42, 1]], c2); g.poly([[0.38, 0], [0.41, 0], [0.61, 1], [0.58, 1]], c3); break;
    case 1: g.poly([[0, 0], [1, 0], [1, 0.28], [0, 0.42]], c2); g.poly([[0, 0.42], [1, 0.28], [1, 0.32], [0, 0.46]], c3); break;
    case 2: g.poly([[0, 0.40], [0.85, 0.46], [1, 0.40], [0.85, 0.34], [0, 0.34]], c2); g.poly([[0, 0.5], [0.85, 0.54], [1, 0.5], [0, 0.46]], c3); break;
    case 3: for (let i = 0; i < 4; i++) g.poly([[0.1 + i * 0.12, 0], [0.18 + i * 0.12, 0], [0.34 + i * 0.12, 0.5], [0.18 + i * 0.12, 1], [0.1 + i * 0.12, 1], [0.26 + i * 0.12, 0.5]], i % 2 ? c3 : c2); break;
    case 4: { const n = 10; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) g.rect(0.02 + i * 0.012, j / 3, 0.032 + i * 0.012, (j + 1) / 3, i < 4 ? c3 : c2); g.rect(0.14, 0, 0.16, 1, c2); break; }
    case 5: { const gr = ctx.createLinearGradient(g.X(0), 0, g.X(1), 0); gr.addColorStop(0, c2); gr.addColorStop(0.5, c1); gr.addColorStop(1, c1); ctx.fillStyle = gr; ctx.fillRect(0, 0, g.w, g.h); g.poly([[0.55, 1], [0.7, 1], [0.5, 0], [0.4, 0]], c3); break; }
    case 6: g.poly([[0.1, 0.1], [0.78, 0.1], [0.98, 0.5], [0.78, 0.9], [0.1, 0.9], [0.3, 0.5]], c2); g.poly([[0.18, 0.2], [0.72, 0.2], [0.88, 0.5], [0.72, 0.8], [0.18, 0.8], [0.34, 0.5]], c1); break;
    case 7: ctx.save(); ctx.globalAlpha = 0.55; for (let i = 0; i < 18; i++) for (let j = 0; j < 4; j++) { const f = i / 17, v = j / 3 * 0.9 + ((i & 1) ? 0.1 : 0); if (v < 0.75 - f * 0.4) { ctx.fillStyle = (i + j) % 3 ? c2 : c3; ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * 1.047; ctx.lineTo(g.X(f) + Math.cos(a) * g.h * 0.16, g.Y(v) + Math.sin(a) * g.h * 0.16); } ctx.fill(); } } ctx.restore(); break;
    case 8: { ctx.beginPath(); ctx.moveTo(g.X(0), g.Y(0)); for (let i = 0; i <= 40; i++) { const f = i / 40; ctx.lineTo(g.X(f), g.Y(0.38 + 0.12 * Math.sin(f * 14))); } ctx.lineTo(g.X(1), g.Y(0)); ctx.closePath(); ctx.fillStyle = c2; ctx.fill(); ctx.beginPath(); for (let i = 0; i <= 40; i++) { const f = i / 40; ctx.lineTo(g.X(f), g.Y(0.44 + 0.12 * Math.sin(f * 14))); } for (let i = 40; i >= 0; i--) { const f = i / 40; ctx.lineTo(g.X(f), g.Y(0.47 + 0.12 * Math.sin(f * 14))); } ctx.fillStyle = c3; ctx.fill(); break; }
    case 9: g.rect(0, 0.40, 1, 0.52, c2); g.rect(0, 0.54, 1, 0.58, c3); g.rect(0, 0.28, 1, 0.31, c3); break;
    case 10: for (let i = 0; i < 6; i++) g.poly([[0.02 + i * 0.05, 0], [0.07 + i * 0.05, 0], [0.04 + i * 0.05, 1]], i % 2 ? c3 : c2); g.poly([[0, 0], [0.3, 0], [0.2, 0.18], [0, 0.22]], c2); break;
    default: { const gr = ctx.createLinearGradient(0, 0, 0, g.h); gr.addColorStop(0, c1); gr.addColorStop(0.55, c1); gr.addColorStop(1, c2); ctx.fillStyle = gr; ctx.fillRect(0, 0, g.w, g.h); for (let i = 0; i < 3; i++) g.rect(0.55 + i * 0.05, 0, 0.57 + i * 0.05, 1, c3); }
  }
}

function drawNum(g, str, f, v, h, spec, rot) {
  const [c1, c2, c3] = spec.colors; const dark = lum(c1) > 0.55; const fill = dark ? '#111' : '#fff'; const st = spec.numStyle; const ctx = g.ctx;
  const size = h * 1.25;
  const cx = g.X(f), cy = g.Y(v);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(g.tr || 0); ctx.scale(g.tsx || 1, 1); if (rot) ctx.rotate(rot);
  ctx.font = `italic 900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(str).width;
  if (st === 1) { ctx.fillStyle = c2; ctx.beginPath(); ctx.ellipse(0, 0, Math.max(tw * 0.62, h * 0.7), h * 0.7, 0, 0, 7); ctx.fill(); ctx.lineWidth = h * 0.07; ctx.strokeStyle = c3; ctx.stroke(); ctx.fillStyle = lum(c2) > 0.55 ? '#111' : '#fff'; ctx.fillText(str, 0, h * 0.04); }
  else if (st === 2) { ctx.fillStyle = c3; ctx.fillRect(-tw / 2 - h * 0.18, -h * 0.62, tw + h * 0.36, h * 1.24); ctx.fillStyle = lum(c3) > 0.55 ? '#111' : '#fff'; ctx.fillText(str, 0, h * 0.04); }
  else if (st === 3) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(str, h * 0.07, h * 0.09); ctx.lineWidth = h * 0.09; ctx.strokeStyle = c3; ctx.lineJoin = 'round'; ctx.strokeText(str, 0, 0); ctx.fillStyle = fill; ctx.fillText(str, 0, 0); }
  else if (st === 4) { ctx.lineWidth = h * 0.1; ctx.strokeStyle = fill; ctx.lineJoin = 'round'; ctx.strokeText(str, 0, 0); ctx.fillStyle = c2; ctx.fillText(str, 0, 0); }
  else if (st === 5) { ctx.fillStyle = c2; ctx.beginPath(); ctx.moveTo(-tw / 2 - h * 0.4, h * 0.6); ctx.lineTo(-tw / 2, -h * 0.6); ctx.lineTo(tw / 2 + h * 0.4, -h * 0.6); ctx.lineTo(tw / 2, h * 0.6); ctx.fill(); ctx.fillStyle = lum(c2) > 0.55 ? '#111' : '#fff'; ctx.fillText(str, 0, h * 0.04); }
  else { ctx.lineWidth = h * 0.12; ctx.strokeStyle = c3; ctx.lineJoin = 'round'; ctx.strokeText(str, 0, 0); ctx.fillStyle = fill; ctx.fillText(str, 0, 0); }
  ctx.restore();
}

function sideFormula(g, spec, num, S) {
  const [c1, c2, c3] = spec.colors; const sp = spec.sponsorIdx.map((i) => SPONSORS[i]);
  g.rect(0, 0, 1, 0.07, c3); // floor edge
  // sidepod sponsors
  g.block(0.40, 0.24, 270, 40, sp[0], 30);
  g.block(0.23, 0.2, 130, 30, sp[1], 20);
  // engine cover
  drawNum(g, String(num), 0.37, 0.67, 46, spec);
  g.text(spec.name.toUpperCase().replace(/ (RACING|MOTORSPORT|GP|WORKS|TEAM)$/, ''), 0.19, 0.58, 20, lum(c1) > 0.55 ? '#111' : '#fff', { maxW: 110 });
  // nose / front wing endplate
  g.block(0.82, 0.22, 100, 24, sp[2], 15);
  g.text(String(num), 0.955, 0.17, 24, '#fff', { stroke: '#111' });
  // rear wing endplate
  g.rect(0.0, 0.46, 0.12, 0.98, c3); g.text(sp[3][0].split(' ')[0], 0.06, 0.72, 20, '#fff', { maxW: 80 });
  // halo
  g.logo(spec.sponsorIdx[1] % 6, 0.52, 0.84, 9, c2);
}
function topFormula(g, spec, num) {
  const [c1, c2, c3] = spec.colors; const sp = spec.sponsorIdx.map((i) => SPONSORS[i]);
  // centre stripe
  g.rect(0, 0.46, 1, 0.54, c2); g.rect(0, 0.44, 1, 0.46, c3); g.rect(0, 0.54, 1, 0.56, c3);
  drawNum(g, String(num), 0.855, 0.5, 16, spec);
  g.block(0.30, 0.5, 100, 18, sp[0], 11);
  // helmet (centered around z=-0.05 -> f ~0.518)
  const f = (-0.05 + 3.0) / 5.7; const [h1, h2, h3] = spec.helmet; const ctx = g.ctx;
  ctx.save(); ctx.fillStyle = h1; ctx.beginPath(); ctx.ellipse(g.X(f), g.Y(0.5), 0.17 * 123, 0.17 * 90, 0, 0, 7); ctx.fill();
  g.rect(f - 0.05, 0.47, f + 0.05, 0.53, h2); g.rect(f - 0.05, 0.44, f + 0.05, 0.47, h3); ctx.restore();
  // wings
  g.rect(0.91, 0.0, 1, 1, c3); g.rect(0.915, 0.1, 0.995, 0.9, c1);
  g.rect(0, 0.0, 0.1, 1, c3); g.text(sp[1][0], 0.045, 0.5, 11, '#fff', { maxW: 36 });
}
function frontFormula(g, spec) { const [c1, c2, c3] = spec.colors; g.rect(0, 0, 1, 1, c1); g.rect(0, 0.2, 1, 0.35, c2); g.rect(0, 0.0, 1, 0.12, c3); g.rect(0.45, 0.4, 0.55, 1, c2); }
function rearFormula(g, spec) { const [c1, c2, c3] = spec.colors; g.rect(0, 0, 1, 1, c1); g.rect(0, 0.5, 1, 0.7, c3); g.rect(0.46, 0, 0.54, 1, '#bd141a'); }

function sideStock(g, spec, num, S, name) {
  const [c1, c2, c3] = spec.colors; const sp = spec.sponsorIdx.map((i) => SPONSORS[i]); const fg = lum(c1) > 0.55 ? '#111' : '#fff';
  g.rect(0, 0.0, 1, 0.16, c3); g.rect(0, 0.14, 1, 0.16, c2);
  drawNum(g, String(num), 0.52, 0.45, 60, spec);
  g.text((name || spec.name.split(' ')[0]).toUpperCase(), 0.52, 0.205, 15, '#fff', { maxW: 160, stroke: '#000', sw: 3 });
  g.block(0.82, 0.40, 200, 38, sp[0], 24);
  g.block(0.82, 0.22, 170, 26, sp[1], 17);
  g.block(0.19, 0.45, 215, 40, sp[2], 25);
  // contingency panels on rear quarter
  const ctx = g.ctx; const panel = [0.06, 0.08, 0.30, 0.64];
  g.rect(0.04, 0.40, 0.31, 0.64, '#0d0f12');
  for (let i = 0; i < 6; i++) { const col = i % 3; const row = (i / 3) | 0; const sx = 0.05 + col * 0.085, sy = 0.62 - row * 0.1; g.rect(sx, sy - 0.08, sx + 0.08, sy, ['#e63946', '#ffd166', '#06d6a0', '#118ab2', '#f8f9fa', '#ef476f'][(i + spec.id) % 6]); g.text(CONTINGENCY[(i + spec.id) % CONTINGENCY.length].split(' ')[0], sx + 0.04, sy - 0.04, 9, '#111', { maxW: 0.075 * g.w * 0.9, italic: false }); }
  // contingency panels on front fender
  g.rect(0.70, 0.12, 0.95, 0.16, c2);
  g.text('DILLY CUP SERIES', 0.5, 0.78, 14, lum(c1) > 0.5 ? '#222' : '#ddd', { italic: true });
  g.text('PICKLE CUP', 0.5, 0.15, 11, '#fff', { italic: false });
  g.logo(spec.sponsorIdx[0] % 6, 0.62, 0.30, 7, c2);
}
function topStock(g, spec, num) {
  const [c1, c2, c3] = spec.colors; const sp = spec.sponsorIdx.map((i) => SPONSORS[i]);
  g.rect(0, 0.46, 1, 0.54, c2); g.rect(0, 0.54, 1, 0.56, c3);
  { const a = g.tr, b = g.tsx; g.tr = Math.PI; g.tsx = 1.78; drawNum(g, String(num), 0.40, 0.5, 40, spec); g.tr = a; g.tsx = b; }
  g.block(0.84, 0.5, 210, 64, sp[0], 38);
  g.text(sp[1][0], 0.115, 0.5, 22, '#fff', { stroke: '#000', maxW: 110 });
}
function frontStock(g, spec) {
  const [c1, c2, c3] = spec.colors; const ctx = g.ctx;
  g.rect(0, 0, 1, 1, c1); g.rect(0, 0.0, 1, 0.14, '#16181b'); g.rect(0, 0.14, 1, 0.19, c2);
  g.rect(0.26, 0.30, 0.74, 0.50, '#0b0c0e'); for (let i = 0; i < 6; i++) g.rect(0.28 + i * 0.075, 0.32, 0.31 + i * 0.075, 0.48, '#2b2e33');
  // headlight stickers
  [0.13, 0.87].forEach((f) => { ctx.save(); ctx.fillStyle = '#e8edf2'; ctx.beginPath(); ctx.ellipse(g.X(f), g.Y(0.43), g.w * 0.1, g.h * 0.1, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#ffdf6a'; ctx.beginPath(); ctx.ellipse(g.X(f), g.Y(0.43), g.w * 0.065, g.h * 0.062, 0, 0, 7); ctx.fill(); ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); });
  g.rect(0.0, 0.58, 1, 0.62, c3); g.text(SPONSORS[spec.sponsorIdx[0]][0], 0.5, 0.8, 16, lum(c1) > 0.55 ? '#111' : '#fff', { maxW: 96 });
}
function rearStock(g, spec, num) {
  const [c1, c2, c3] = spec.colors; const ctx = g.ctx;
  g.rect(0, 0, 1, 1, c1); g.rect(0, 0, 1, 0.14, '#16181b');
  g.rect(0.04, 0.30, 0.34, 0.50, '#a1111b'); g.rect(0.66, 0.30, 0.96, 0.50, '#a1111b'); g.rect(0.04, 0.34, 0.34, 0.37, '#6e0a11'); g.rect(0.66, 0.34, 0.96, 0.37, '#6e0a11');
  g.rect(0.38, 0.28, 0.62, 0.44, '#e8edf2'); g.text(String(num), 0.5, 0.36, 18, '#111', { italic: false });
  // spoiler face
  g.rect(0, 0.64, 1, 0.9, c2); g.text(SPONSORS[spec.sponsorIdx[1]][0], 0.5, 0.77, 18, lum(c2) > 0.55 ? '#111' : '#fff', { maxW: 92 });
}

const cache = new Map();
export function drawLivery(series, liveryId, o = {}) {
  const list = LIVERIES[series]; const spec = list[((liveryId % list.length) + list.length) % list.length];
  const num = o.number != null ? o.number : spec.number;
  const c = document.createElement('canvas'); c.width = ATLAS.W; c.height = ATLAS.H; const ctx = c.getContext('2d');
  ctx.fillStyle = spec.colors[0]; ctx.fillRect(0, 0, ATLAS.W, ATLAS.H);
  const [pxp, pyp, pw, ph] = ATLAS.RG.pal; ATLAS.SWATCH.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(pxp, pyp + i * 20, pw, 20); });
  const isF = series === 'formula';
  ['sideL', 'sideR', 'top', 'front', 'rear'].forEach((nm) => {
    const g = mkApi(ctx, nm); g.begin();
    if (nm === 'top') { if (isF) { g.tr = Math.PI; g.tsx = 1.6; } else { g.tr = Math.PI / 2; g.tsx = 0.56; } }
    ctx.fillStyle = spec.colors[0]; ctx.fillRect(0, 0, g.w, g.h);
    if (nm === 'sideL' || nm === 'sideR' || nm === 'top') pattern(g, spec, series);
    if (nm === 'sideL' || nm === 'sideR') (isF ? sideFormula : sideStock)(g, spec, num, series, o.driverName);
    else if (nm === 'top') (isF ? topFormula : topStock)(g, spec, num);
    else if (nm === 'front') (isF ? frontFormula : frontStock)(g, spec);
    else (isF ? rearFormula : rearStock)(g, spec, num);
    g.end();
  });
  return c;
}
export function getLivery(series, liveryId) { const list = LIVERIES[series]; return list[((liveryId % list.length) + list.length) % list.length]; }
