// ============================================================================
// THE CASE OF THE MISSING FLOPPA — 2D Illustrated Scene Renderer & SVG Portraits
// Pure HTML5 2D Canvas (virtual 1280x720) + Crisp Illustrated SVG Portraits
// Zero external image dependencies.
// ============================================================================

const W = 1280;
const H = 720;

// ----------------------------------------------------------------------------
// Shared Drawing & Math Helpers
// ----------------------------------------------------------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth = 2) {
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawRadialGlow(ctx, x, y, r, innerColor, outerColor = 'rgba(0,0,0,0)') {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, innerColor);
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawVignette(ctx, strength = 0.55) {
  const g = ctx.createRadialGradient(W * 0.5, H * 0.48, H * 0.25, W * 0.5, H * 0.5, W * 0.68);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.68, `rgba(4,4,10,${(strength * 0.35).toFixed(3)})`);
  g.addColorStop(1, `rgba(2,2,8,${strength.toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function drawDustMotes(ctx, t, count, color, x0 = 0, y0 = 0, w = W, h = H) {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const sx = hash01(i * 1.7 + 3.1);
    const sy = hash01(i * 2.9 + 7.3);
    const sp = 0.25 + hash01(i * 4.1) * 0.55;
    const x = x0 + ((sx * w + Math.sin(t * sp + i) * 28 + w) % w);
    const y = y0 + ((sy * h - t * (8 + sp * 10) + h * 10) % h);
    const alpha = 0.18 + 0.42 * (0.5 + 0.5 * Math.sin(t * (1.2 + sp) + i * 2.1));
    const rad = 1.1 + hash01(i * 5.3) * 2.1;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRainStreaks(ctx, t, x, y, w, h, count = 48, slant = -14, color = 'rgba(175,215,255,0.34)') {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const rx = hash01(i * 3.7 + 1.1) * (w + 60) - 30;
    const speed = 260 + hash01(i * 5.9) * 240;
    const len = 18 + hash01(i * 7.3) * 24;
    const ry = ((hash01(i * 11.1) * h + t * speed) % (h + len)) - len;
    ctx.lineWidth = 0.9 + hash01(i * 2.3) * 1.1;
    ctx.beginPath();
    ctx.moveTo(x + rx, y + ry);
    ctx.lineTo(x + rx + slant * (len / 40), y + ry + len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSteamWisps(ctx, cx, cy, spreadX, height, t, count = 6, color = 'rgba(255,255,255,0.22)') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const phase = ((t * (0.28 + (i % 3) * 0.08) + i / count) % 1);
    const bx = cx + (hash01(i * 4.3) - 0.5) * spreadX;
    const by = cy - phase * height;
    const alpha = Math.sin(phase * Math.PI) * 0.65;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 3 + phase * 8;
    ctx.beginPath();
    ctx.moveTo(bx, by + 20);
    ctx.bezierCurveTo(
      bx - 14 * Math.sin(t * 1.6 + i),
      by + 6,
      bx + 14 * Math.cos(t * 1.3 + i),
      by - 10,
      bx + Math.sin(t + i) * 8,
      by - 26
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawNeonText(ctx, text, x, y, size, color, t, seed = 1, align = 'center') {
  const flick = Math.sin(t * 17.3 + seed * 11) * Math.sin(t * 4.7 + seed);
  const on = flick > -0.82 ? 1 : 0.42;
  ctx.save();
  ctx.font = `900 ${size}px "Trebuchet MS", "Arial Black", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = on;
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = on * 0.85;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawFramedArt(ctx, x, y, w, h, frameOuter, frameInner, paintFn) {
  ctx.save();
  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(x + 6, y + 8, w, h);
  // Outer frame
  ctx.fillStyle = frameOuter;
  ctx.fillRect(x, y, w, h);
  // Inner trim
  ctx.strokeStyle = frameInner;
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  // Clip interior
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 10, y + 10, w - 20, h - 20);
  ctx.clip();
  paintFn(x + 10, y + 10, w - 20, h - 20);
  ctx.restore();
  // Glass sheen
  const sheen = ctx.createLinearGradient(x, y, x + w, y + h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.06)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x + 10, y + 10, w - 20, h - 20);
  ctx.restore();
}

function drawPerspectiveFloor(ctx, yTop, yBot, colorTop, colorBot, lines = 12, lineColor = 'rgba(0,0,0,0.22)') {
  const g = ctx.createLinearGradient(0, yTop, 0, yBot);
  g.addColorStop(0, colorTop);
  g.addColorStop(1, colorBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, yTop, W, yBot - yTop);

  ctx.save();
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1.5;
  // Perspective verticals
  for (let i = -lines; i <= lines; i++) {
    const tx = W * 0.5 + i * (W / lines) * 0.65;
    const bx = W * 0.5 + i * (W / lines) * 1.45;
    ctx.beginPath();
    ctx.moveTo(tx, yTop);
    ctx.lineTo(bx, yBot);
    ctx.stroke();
  }
  // Horizontal plank/tile lines
  for (let j = 1; j <= 6; j++) {
    const p = Math.pow(j / 6, 1.55);
    const yy = yTop + p * (yBot - yTop);
    ctx.beginPath();
    ctx.moveTo(0, yy);
    ctx.lineTo(W, yy);
    ctx.stroke();
  }
  ctx.restore();
}

// ----------------------------------------------------------------------------
// 1. EXPRESSIVE ILLUSTRATED SVG CHARACTER PORTRAITS
// ----------------------------------------------------------------------------

function normalizeMood(mood) {
  const m = String(mood || 'neutral').toLowerCase().trim();
  const allowed = [
    'neutral', 'happy', 'smug', 'suspicious', 'angry',
    'shocked', 'sad', 'worried', 'mysterious', 'excited', 'serious'
  ];
  return allowed.includes(m) ? m : 'neutral';
}

function moodExtrasSVG(mood) {
  if (mood === 'shocked') {
    return `<g stroke="#ffe066" stroke-width="2.4" stroke-linecap="round">
      <line x1="14" y1="22" x2="23" y2="27"/>
      <line x1="12" y1="34" x2="22" y2="35"/>
      <line x1="106" y1="22" x2="97" y2="27"/>
      <line x1="108" y1="34" x2="98" y2="35"/>
    </g>`;
  }
  if (mood === 'worried' || mood === 'sad') {
    return `<path d="M97 34 C97 34 102 42 102 46 C102 49 99.5 51 97 51 C94.5 51 92 49 92 46 C92 42 97 34 97 34 Z" fill="#7be8ff" opacity="0.85"/>`;
  }
  if (mood === 'angry') {
    return `<path d="M96 18 L100 24 L106 20 M94 26 L100 24 L104 30" fill="none" stroke="#ff4d6d" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (mood === 'happy' || mood === 'excited' || mood === 'smug') {
    return `<g fill="#ffe27a" opacity="0.9">
      <path d="M18 22 L20 27 L25 29 L20 31 L18 36 L16 31 L11 29 L16 27 Z"/>
      <path d="M102 18 L103.5 22 L107.5 23.5 L103.5 25 L102 29 L100.5 25 L96.5 23.5 L100.5 22 Z"/>
    </g>`;
  }
  return '';
}

function wrapPortrait(id, bg1, bg2, rimColor, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" role="img" aria-label="${id}">
  <defs>
    <radialGradient id="bg_${id}" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </radialGradient>
    <radialGradient id="vig_${id}" cx="50%" cy="50%" r="55%">
      <stop offset="65%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0.48)"/>
    </radialGradient>
    <clipPath id="clip_${id}">
      <rect x="2" y="2" width="116" height="116" rx="14"/>
    </clipPath>
  </defs>
  <g clip-path="url(#clip_${id})">
    <rect x="0" y="0" width="120" height="120" fill="url(#bg_${id})"/>
    ${inner}
    <rect x="0" y="0" width="120" height="120" fill="url(#vig_${id})"/>
  </g>
  <rect x="2" y="2" width="116" height="116" rx="14" fill="none" stroke="${rimColor}" stroke-width="2.5" opacity="0.85"/>
</svg>`;
}

export function getPortraitSVG(charId, mood = 'neutral') {
  const id = String(charId || 'player').toLowerCase().trim();
  const m = normalizeMood(mood);
  const uid = `${id}_${m}`;
  const fx = moodExtrasSVG(m);

  // ---- BIG FLOPPA (Gregory/Gosha Caracal) ----
  if (id === 'big_floppa' || id === 'floppa') {
    const lidY = m === 'shocked' ? 50 : m === 'angry' ? 56 : m === 'suspicious' ? 57 : 54.5;
    const pupilR = m === 'shocked' ? 2.4 : 3.2;
    const mouth = m === 'happy' || m === 'smug'
      ? `<path d="M52 84 Q60 90 68 83" fill="none" stroke="#3b2214" stroke-width="2.3" stroke-linecap="round"/>`
      : m === 'shocked'
      ? `<ellipse cx="60" cy="86" rx="5.5" ry="6.5" fill="#4a1d1d" stroke="#2c160c" stroke-width="1.8"/>`
      : m === 'angry'
      ? `<path d="M50 86 Q60 80 70 86" fill="none" stroke="#3b2214" stroke-width="2.5" stroke-linecap="round"/>`
      : `<path d="M51 84 Q56 87 60 84 Q64 87 69 84" fill="none" stroke="#3b2214" stroke-width="2.2" stroke-linecap="round"/>`;
    const brow = m === 'angry'
      ? `<path d="M36 49 L52 54 M84 49 L68 54" stroke="#2a160c" stroke-width="3" stroke-linecap="round"/>`
      : m === 'suspicious'
      ? `<path d="M37 51 L52 53 M68 52 L84 49" stroke="#2a160c" stroke-width="2.6" stroke-linecap="round"/>`
      : `<path d="M38 51 Q46 49 52 52 M68 52 Q74 49 82 51" fill="none" stroke="#6b3f20" stroke-width="2" stroke-linecap="round"/>`;

    return wrapPortrait(uid, '#5c3820', '#1c100a', '#e8a956', `
      <!-- Warm halo -->
      <circle cx="60" cy="64" r="46" fill="#d49b6a" opacity="0.12"/>
      <!-- Shoulders / sleek dark collar -->
      <path d="M18 122 Q24 94 60 94 Q96 94 102 122 Z" fill="#231915"/>
      <path d="M40 96 Q60 107 80 96 L76 112 Q60 118 44 112 Z" fill="#3a2820"/>
      <!-- Neck fur -->
      <path d="M45 88 L45 103 Q60 108 75 103 L75 88 Z" fill="#c78a57"/>
      <!-- Tall black-backed triangular Caracal ears -->
      <path d="M26 52 L20 13 L48 37 Z" fill="#181210" stroke="#0d0a09" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M94 52 L100 13 L72 37 Z" fill="#181210" stroke="#0d0a09" stroke-width="1.5" stroke-linejoin="round"/>
      <!-- Inner ear cream fluff -->
      <path d="M29 48 L25 22 L44 39 Z" fill="#e8c7a7"/>
      <path d="M91 48 L95 22 L76 39 Z" fill="#e8c7a7"/>
      <path d="M31 45 L29 29 L41 40 Z" fill="#d49b6a" opacity="0.55"/>
      <path d="M89 45 L91 29 L79 40 Z" fill="#d49b6a" opacity="0.55"/>
      <!-- Iconic long curved black ear tufts -->
      <path d="M20 14 Q11 5 6 12 Q13 11 19 18 Z" fill="#110d0b"/>
      <path d="M21 13 Q14 2 10 5 Q16 7 20 15 Z" fill="#110d0b"/>
      <path d="M100 14 Q109 5 114 12 Q107 11 101 18 Z" fill="#110d0b"/>
      <path d="M99 13 Q106 2 110 5 Q104 7 100 15 Z" fill="#110d0b"/>
      <!-- Head shape (tawny-tan fur) -->
      <path d="M28 56 C26 38 42 32 60 32 C78 32 94 38 92 56 C93 74 82 91 60 93 C38 91 27 74 28 56 Z" fill="#d49b6a"/>
      <!-- Cheek highlights & forehead shading -->
      <path d="M32 58 C34 40 46 35 60 35 C74 35 86 40 88 58 C84 48 74 42 60 42 C46 42 36 48 32 58 Z" fill="#bf8351" opacity="0.5"/>
      <ellipse cx="38" cy="70" rx="8" ry="10" fill="#e5b98e" opacity="0.55"/>
      <ellipse cx="82" cy="70" rx="8" ry="10" fill="#e5b98e" opacity="0.55"/>
      <!-- White chin & lower muzzle -->
      <ellipse cx="60" cy="85" rx="16" ry="10" fill="#f7efe4"/>
      <ellipse cx="52" cy="79" rx="10" ry="7" fill="#f3e6d5"/>
      <ellipse cx="68" cy="79" rx="10" ry="7" fill="#f3e6d5"/>
      <!-- Dark tear-stripe markings from inner eye down muzzle -->
      <path d="M49 60 Q45 69 44 77" fill="none" stroke="#2c1910" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M71 60 Q75 69 76 77" fill="none" stroke="#2c1910" stroke-width="2.6" stroke-linecap="round"/>
      <!-- Dark forehead M-markings -->
      <path d="M55 43 L54 50 M65 43 L66 50" stroke="#4a2b17" stroke-width="1.8" stroke-linecap="round" opacity="0.65"/>
      <!-- Calm unimpressed half-lidded amber eyes -->
      <ellipse cx="45" cy="59" rx="8.5" ry="6.2" fill="#f0b63a" stroke="#1f1109" stroke-width="1.8"/>
      <ellipse cx="75" cy="59" rx="8.5" ry="6.2" fill="#f0b63a" stroke="#1f1109" stroke-width="1.8"/>
      <ellipse cx="45" cy="59" rx="${pupilR * 0.6}" ry="${pupilR * 1.45}" fill="#140b06"/>
      <ellipse cx="75" cy="59" rx="${pupilR * 0.6}" ry="${pupilR * 1.45}" fill="#140b06"/>
      <circle cx="42.5" cy="57" r="1.7" fill="#fff8e0"/>
      <circle cx="72.5" cy="57" r="1.7" fill="#fff8e0"/>
      <!-- Half-lidded upper eyelids (iconic Floppa unimpressed vibe) -->
      <path d="M35.5 ${lidY} L54.5 ${lidY + 1.5} L54.5 51 L35.5 51 Z" fill="#c98d5c"/>
      <path d="M65.5 ${lidY + 1.5} L84.5 ${lidY} L84.5 51 L65.5 51 Z" fill="#c98d5c"/>
      <path d="M36 ${lidY} L54 ${lidY + 1.5}" stroke="#1f1109" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M66 ${lidY + 1.5} L84 ${lidY}" stroke="#1f1109" stroke-width="2.2" stroke-linecap="round"/>
      ${brow}
      <!-- Nose -->
      <path d="M54 71 Q60 69 66 71 L60 77 Z" fill="#b55d53" stroke="#3b1d18" stroke-width="1.2"/>
      <line x1="60" y1="77" x2="60" y2="84" stroke="#3b2214" stroke-width="1.8"/>
      ${mouth}
      <!-- Whisker dots & subtle whiskers -->
      <g fill="#2b1910">
        <circle cx="46" cy="79" r="1.1"/><circle cx="49" cy="81" r="1.1"/>
        <circle cx="74" cy="79" r="1.1"/><circle cx="71" cy="81" r="1.1"/>
      </g>
      <g stroke="#f5e9d7" stroke-width="1.2" opacity="0.75">
        <line x1="43" y1="78" x2="21" y2="75"/><line x1="43" y1="81" x2="22" y2="84"/>
        <line x1="77" y1="78" x2="99" y2="75"/><line x1="77" y1="81" x2="98" y2="84"/>
      </g>
      ${fx}
    `);
  }

  // ---- JOHN PORK ----
  if (id === 'john_pork') {
    const mouth = m === 'happy' || m === 'excited' || m === 'smug'
      ? `<path d="M49 85 Q60 93 71 85" fill="none" stroke="#6b2b3d" stroke-width="2.5" stroke-linecap="round"/>`
      : m === 'shocked'
      ? `<ellipse cx="60" cy="87" rx="5.5" ry="6" fill="#521d2d"/>`
      : m === 'worried' || m === 'sad'
      ? `<path d="M50 88 Q60 82 70 88" fill="none" stroke="#6b2b3d" stroke-width="2.3" stroke-linecap="round"/>`
      : `<path d="M51 86 Q60 90 69 86" fill="none" stroke="#6b2b3d" stroke-width="2.3" stroke-linecap="round"/>`;
    const brow = m === 'angry'
      ? `<path d="M38 49 L52 53 M82 49 L68 53" stroke="#4d3124" stroke-width="3" stroke-linecap="round"/>`
      : m === 'worried' || m === 'sad'
      ? `<path d="M38 53 Q45 48 52 50 M68 50 Q75 48 82 53" fill="none" stroke="#4d3124" stroke-width="2.5" stroke-linecap="round"/>`
      : `<path d="M38 50 Q45 47 52 50 M68 50 Q75 47 82 50" fill="none" stroke="#4d3124" stroke-width="2.6" stroke-linecap="round"/>`;

    return wrapPortrait(uid, '#5c1f57', '#160b24', '#ff7cc2', `
      <!-- Subtle neon glow -->
      <circle cx="60" cy="56" r="44" fill="#ff66b2" opacity="0.16"/>
      <!-- Dark streetwear hoodie/jacket collar -->
      <path d="M14 122 Q20 92 60 92 Q100 92 106 122 Z" fill="#181824"/>
      <path d="M34 94 L46 118 L60 112 L74 118 L86 94 Z" fill="#252538"/>
      <!-- Neck -->
      <path d="M46 86 L46 104 Q60 110 74 104 L74 86 Z" fill="#e58ca1"/>
      <!-- Gold chain -->
      <path d="M41 99 Q60 115 79 99" fill="none" stroke="#f5c542" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="4 2"/>
      <path d="M41 99 Q60 115 79 99" fill="none" stroke="#fff0a6" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Pig ears -->
      <path d="M29 48 C18 35 16 48 22 61 C25 65 30 62 32 58 Z" fill="#e88da3" stroke="#b85c75" stroke-width="1.5"/>
      <path d="M91 48 C102 35 104 48 98 61 C95 65 90 62 88 58 Z" fill="#e88da3" stroke="#b85c75" stroke-width="1.5"/>
      <path d="M27 50 C21 43 21 51 25 57 Z" fill="#c96a82" opacity="0.6"/>
      <path d="M93 50 C99 43 99 51 95 57 Z" fill="#c96a82" opacity="0.6"/>
      <!-- Sculpted pink pig head -->
      <path d="M31 54 C31 32 43 25 60 25 C77 25 89 32 89 54 C89 77 77 94 60 95 C43 94 31 77 31 54 Z" fill="#f29eb0"/>
      <!-- Face shading & highlight -->
      <ellipse cx="42" cy="67" rx="8" ry="6" fill="#ffbfd0" opacity="0.45"/>
      <ellipse cx="78" cy="67" rx="8" ry="6" fill="#ffbfd0" opacity="0.45"/>
      <path d="M34 65 Q38 89 60 93 Q82 89 86 65 Q80 83 60 86 Q40 83 34 65 Z" fill="#d97b93" opacity="0.35"/>
      <!-- Neat brown hair fade -->
      <path d="M31 47 C30 28 43 20 60 20 C77 20 90 28 89 47 C85 37 77 34 60 34 C43 34 35 37 31 47 Z" fill="#523324"/>
      <path d="M36 33 Q48 24 62 26 Q75 25 84 34 Q72 29 60 30 Q47 29 36 33 Z" fill="#6e4733"/>
      <!-- Charismatic friendly eyes -->
      <ellipse cx="45" cy="57" rx="6.5" ry="5.5" fill="#ffffff"/>
      <ellipse cx="75" cy="57" rx="6.5" ry="5.5" fill="#ffffff"/>
      <circle cx="45.5" cy="57" r="3.4" fill="#3a2319"/>
      <circle cx="74.5" cy="57" r="3.4" fill="#3a2319"/>
      <circle cx="44" cy="55.5" r="1.4" fill="#ffffff"/>
      <circle cx="73" cy="55.5" r="1.4" fill="#ffffff"/>
      ${brow}
      <!-- Sculpted pig snout -->
      <ellipse cx="60" cy="72" rx="15" ry="10.5" fill="#f7aec0" stroke="#c96e86" stroke-width="1.8"/>
      <ellipse cx="60" cy="69" rx="11" ry="5" fill="#ffd2de" opacity="0.5"/>
      <ellipse cx="54.5" cy="72.5" rx="3.1" ry="4.5" fill="#6b2538" transform="rotate(-10 54.5 72.5)"/>
      <ellipse cx="65.5" cy="72.5" rx="3.1" ry="4.5" fill="#6b2538" transform="rotate(10 65.5 72.5)"/>
      ${mouth}
      ${fx}
    `);
  }

  // ---- BINGUS (Hairless Sphynx Cat) ----
  if (id === 'bingus') {
    const eyeRy = m === 'suspicious' ? 5.2 : m === 'shocked' ? 8.2 : 7.2;
    const mouth = m === 'smug' || m === 'happy'
      ? `<path d="M53 84 Q60 88 67 83" fill="none" stroke="#7d4a46" stroke-width="2" stroke-linecap="round"/>`
      : m === 'angry'
      ? `<path d="M52 86 Q60 81 68 86" fill="none" stroke="#7d4a46" stroke-width="2.2" stroke-linecap="round"/>`
      : `<path d="M54 84 Q60 86 66 84" fill="none" stroke="#7d4a46" stroke-width="1.9" stroke-linecap="round"/>`;
    return wrapPortrait(uid, '#5c1c4e', '#1a0a1e', '#e574c4', `
      <!-- Velvet shoulders & collar -->
      <path d="M22 122 Q28 96 60 96 Q92 96 98 122 Z" fill="#3a1235"/>
      <!-- Neck wrinkles -->
      <path d="M47 86 L47 104 Q60 109 73 104 L73 86 Z" fill="#ebb5ae"/>
      <path d="M49 94 Q60 98 71 94" fill="none" stroke="#cc8e87" stroke-width="1.5"/>
      <!-- Velvet collar & gold charm -->
      <path d="M43 98 Q60 108 77 98 L77 105 Q60 115 43 105 Z" fill="#6b114f" stroke="#c94da4" stroke-width="1.2"/>
      <circle cx="60" cy="109" r="4" fill="#f5c94c" stroke="#8c6314" stroke-width="1.2"/>
      <!-- Huge bat-like Sphynx ears -->
      <path d="M32 54 C14 40 6 24 14 18 C24 14 42 28 48 42 Z" fill="#f2bfb8" stroke="#c98d86" stroke-width="1.5"/>
      <path d="M88 54 C106 40 114 24 106 18 C96 14 78 28 72 42 Z" fill="#f2bfb8" stroke="#c98d86" stroke-width="1.5"/>
      <path d="M31 50 C18 39 13 28 18 24 C25 22 38 33 43 43 Z" fill="#e69e9c" opacity="0.72"/>
      <path d="M89 50 C102 39 107 28 102 24 C95 22 82 33 77 43 Z" fill="#e69e9c" opacity="0.72"/>
      <!-- Wrinkled pale-pink hairless head -->
      <path d="M33 56 C33 38 45 31 60 31 C75 31 87 38 87 56 C86 73 75 91 60 92 C45 91 34 73 33 56 Z" fill="#f5c6c0"/>
      <!-- Forehead wrinkle lines -->
      <g fill="none" stroke="#cf938c" stroke-width="1.5" stroke-linecap="round">
        <path d="M47 38 Q60 35 73 38"/>
        <path d="M44 43 Q60 40 76 43"/>
        <path d="M48 48 Q60 46 72 48"/>
      </g>
      <!-- Cheek highlights -->
      <ellipse cx="42" cy="70" rx="7" ry="5" fill="#ffe1dc" opacity="0.6"/>
      <ellipse cx="78" cy="70" rx="7" ry="5" fill="#ffe1dc" opacity="0.6"/>
      <!-- Big suspicious glossy eyes -->
      <ellipse cx="46" cy="60" rx="8.5" ry="${eyeRy}" fill="#2b1b24" stroke="#996460" stroke-width="1.4"/>
      <ellipse cx="74" cy="60" rx="8.5" ry="${eyeRy}" fill="#2b1b24" stroke="#996460" stroke-width="1.4"/>
      <ellipse cx="46" cy="60" rx="6.2" ry="${eyeRy - 1.5}" fill="#593b47"/>
      <ellipse cx="74" cy="60" rx="6.2" ry="${eyeRy - 1.5}" fill="#593b47"/>
      <circle cx="46" cy="60" r="3.6" fill="#12090f"/>
      <circle cx="74" cy="60" r="3.6" fill="#12090f"/>
      <!-- Glossy double catchlights -->
      <circle cx="43" cy="57.5" r="2.3" fill="#ffffff"/>
      <circle cx="48.5" cy="62" r="1.1" fill="#ffffff" opacity="0.8"/>
      <circle cx="71" cy="57.5" r="2.3" fill="#ffffff"/>
      <circle cx="76.5" cy="62" r="1.1" fill="#ffffff" opacity="0.8"/>
      ${m === 'suspicious' || m === 'angry'
        ? `<path d="M36 53 L55 56 M84 53 L65 56" stroke="#c98982" stroke-width="3.2" stroke-linecap="round"/>`
        : ''}
      <!-- Delicate pink triangle nose -->
      <path d="M55 73 Q60 71 65 73 L60 78 Z" fill="#e08989"/>
      <line x1="60" y1="78" x2="60" y2="83" stroke="#9e625e" stroke-width="1.4"/>
      ${mouth}
      ${fx}
    `);
  }

  // ---- TIM CHEESE ----
  if (id === 'tim_cheese') {
    const mouth = m === 'smug' || m === 'happy'
      ? `<path d="M50 85 Q60 91 71 84" fill="none" stroke="#2d241f" stroke-width="2.2" stroke-linecap="round"/>
         <rect x="57" y="86" width="5.5" height="4" rx="1" fill="#fffdf5" stroke="#52463f" stroke-width="0.9"/>`
      : m === 'shocked'
      ? `<ellipse cx="60" cy="87" rx="5" ry="5.5" fill="#3b1d1d"/>`
      : `<path d="M52 86 Q60 88 68 85" fill="none" stroke="#2d241f" stroke-width="2.1" stroke-linecap="round"/>`;
    return wrapPortrait(uid, '#18424d', '#0d151f', '#f2c14e', `
      <!-- Cyber amber/teal grid accent -->
      <path d="M0 30 H120 M0 60 H120 M0 90 H120" stroke="#38e8ff" stroke-width="0.6" opacity="0.16"/>
      <!-- Yellow trench coat collar & dark tie -->
      <path d="M12 122 L24 91 L46 95 L60 112 L74 95 L96 91 L108 122 Z" fill="#d9a72e"/>
      <path d="M24 91 L43 114 L52 103 L42 92 Z" fill="#f2c64b"/>
      <path d="M96 91 L77 114 L68 103 L78 92 Z" fill="#f2c64b"/>
      <path d="M55 103 L65 103 L63 122 L57 122 Z" fill="#1e2430"/>
      <!-- Big round pink-lined mouse ears -->
      <circle cx="27" cy="44" r="18" fill="#8c8178" stroke="#59514b" stroke-width="1.6"/>
      <circle cx="93" cy="44" r="18" fill="#8c8178" stroke="#59514b" stroke-width="1.6"/>
      <circle cx="27" cy="45" r="11.5" fill="#e6a3ad"/>
      <circle cx="93" cy="45" r="11.5" fill="#e6a3ad"/>
      <!-- Mouse head -->
      <path d="M35 55 C35 37 46 31 60 31 C74 31 85 37 85 55 C85 71 73 91 60 93 C47 91 35 71 35 55 Z" fill="#998e85"/>
      <ellipse cx="60" cy="76" rx="16" ry="12" fill="#b8aea6"/>
      <!-- Clever sharp eyes -->
      <ellipse cx="48" cy="58" rx="6" ry="5" fill="#ffffff"/>
      <ellipse cx="72" cy="58" rx="6" ry="5" fill="#ffffff"/>
      <circle cx="49" cy="58" r="3" fill="#1a1715"/>
      <circle cx="71" cy="58" r="3" fill="#1a1715"/>
      <circle cx="47.5" cy="56.5" r="1.2" fill="#ffffff"/>
      <circle cx="69.5" cy="56.5" r="1.2" fill="#ffffff"/>
      <path d="M40 51 L55 54 M80 51 L65 54" stroke="#473f3a" stroke-width="2.4" stroke-linecap="round"/>
      <!-- Pointed nose & twitchy whiskers -->
      <ellipse cx="60" cy="73" rx="5.5" ry="4.2" fill="#eb8a99" stroke="#854852" stroke-width="1.2"/>
      <circle cx="58.5" cy="71.5" r="1.3" fill="#ffd6dd"/>
      <g stroke="#e8e2dc" stroke-width="1.3" stroke-linecap="round">
        <line x1="46" y1="74" x2="21" y2="70"/>
        <line x1="46" y1="77" x2="20" y2="79"/>
        <line x1="47" y1="80" x2="25" y2="87"/>
        <line x1="74" y1="74" x2="99" y2="70"/>
        <line x1="74" y1="77" x2="100" y2="79"/>
        <line x1="73" y1="80" x2="95" y2="87"/>
      </g>
      ${mouth}
      <!-- Tilted Noir Fedora -->
      <g transform="rotate(-8 60 32)">
        <ellipse cx="60" cy="34" rx="34" ry="7.5" fill="#2c2623" stroke="#141110" stroke-width="1.4"/>
        <path d="M36 33 L42 13 Q60 9 78 13 L84 33 Z" fill="#3d3530" stroke="#141110" stroke-width="1.4"/>
        <path d="M37 29 Q60 33 83 29 L84 34 Q60 38 36 34 Z" fill="#f2c14e"/>
      </g>
      ${fx}
    `);
  }

  // ---- DETECTIVE PIG ----
  if (id === 'detective_pig') {
    return wrapPortrait(uid, '#283652', '#0f1320', '#d9a441', `
      <!-- Trench coat & popped collar -->
      <path d="M12 122 L22 92 L46 95 L60 112 L74 95 L98 92 L108 122 Z" fill="#6b5b47"/>
      <path d="M22 92 L45 114 L52 100 L38 88 Z" fill="#87735a"/>
      <path d="M98 92 L75 114 L68 100 L82 88 Z" fill="#87735a"/>
      <!-- Gold detective badge glint -->
      <path d="M84 103 L90 100 L96 103 L95 112 L90 116 L85 112 Z" fill="#f5c94c" stroke="#8a6212" stroke-width="1.2"/>
      <path d="M90 96 L91.5 101 L96.5 102.5 L91.5 104 L90 109 L88.5 104 L83.5 102.5 L88.5 101 Z" fill="#fff7cc" opacity="0.9"/>
      <!-- Pig ears -->
      <path d="M30 50 C20 42 19 54 27 62 Z" fill="#d98996"/>
      <path d="M90 50 C100 42 101 54 93 62 Z" fill="#d98996"/>
      <!-- Head -->
      <path d="M32 54 C32 36 44 30 60 30 C76 30 88 36 88 54 C88 76 76 94 60 95 C44 94 32 76 32 54 Z" fill="#eba0ad"/>
      <!-- Stern detective eyes -->
      <ellipse cx="46" cy="56" rx="5.8" ry="4.4" fill="#ffffff"/>
      <ellipse cx="74" cy="56" rx="5.8" ry="4.4" fill="#ffffff"/>
      <circle cx="46.5" cy="56" r="2.8" fill="#1e1714"/>
      <circle cx="73.5" cy="56" r="2.8" fill="#1e1714"/>
      <path d="M37 50 L54 52 M83 50 L66 52" stroke="#452b22" stroke-width="3" stroke-linecap="round"/>
      <!-- Snout -->
      <ellipse cx="60" cy="69" rx="13.5" ry="9" fill="#f5b3c0" stroke="#ba6d7c" stroke-width="1.6"/>
      <ellipse cx="55" cy="69.5" rx="2.6" ry="3.8" fill="#632633"/>
      <ellipse cx="65" cy="69.5" rx="2.6" ry="3.8" fill="#632633"/>
      <!-- Thick detective mustache -->
      <path d="M38 82 C44 75 54 76 60 80 C66 76 76 75 82 82 C75 88 65 86 60 83 C55 86 45 88 38 82 Z" fill="#4a3125" stroke="#291a13" stroke-width="1.2"/>
      <!-- Dark Noir Fedora -->
      <ellipse cx="60" cy="39" rx="39" ry="8.5" fill="#1d222e" stroke="#0d1017" stroke-width="1.5"/>
      <path d="M33 38 L40 16 Q60 11 80 16 L87 38 Z" fill="#2a3142" stroke="#0d1017" stroke-width="1.5"/>
      <path d="M34 34 Q60 39 86 34 L87 39 Q60 44 33 39 Z" fill="#c99738"/>
      ${fx}
    `);
  }

  // ---- NEIGHBOR (Shady Peering Neighbor behind blinds) ----
  if (id === 'neighbor') {
    return wrapPortrait(uid, '#3d2f24', '#120e0c', '#c7a46b', `
      <!-- Bathrobe collar -->
      <path d="M16 122 Q26 93 60 93 Q94 93 104 122 Z" fill="#6e3044"/>
      <path d="M38 94 L56 122 L64 122 L82 94 L72 92 L60 112 L48 92 Z" fill="#8f455c"/>
      <path d="M22 105 H100 M20 114 H100" stroke="#4f1e2e" stroke-width="2" opacity="0.45"/>
      <!-- Disheveled hair & face -->
      <path d="M32 48 C30 28 45 22 60 22 C75 22 90 28 88 48 C88 68 78 90 60 92 C42 90 32 68 32 48 Z" fill="#d9b296"/>
      <path d="M31 44 C28 24 44 17 60 18 C77 17 92 25 89 44 C84 32 74 28 60 30 C46 28 36 32 31 44 Z" fill="#5e524c"/>
      <!-- Peering suspicious eyes behind thick glasses -->
      <ellipse cx="46" cy="58" rx="6" ry="4.2" fill="#ffffff"/>
      <ellipse cx="74" cy="58" rx="6" ry="4.2" fill="#ffffff"/>
      <circle cx="48" cy="58" r="2.6" fill="#1c1917"/>
      <circle cx="76" cy="58" r="2.6" fill="#1c1917"/>
      <!-- Glasses -->
      <rect x="34" y="49" width="23" height="17" rx="5" fill="rgba(180,230,255,0.22)" stroke="#241c18" stroke-width="2.6"/>
      <rect x="63" y="49" width="23" height="17" rx="5" fill="rgba(180,230,255,0.22)" stroke="#241c18" stroke-width="2.6"/>
      <line x1="57" y1="56" x2="63" y2="56" stroke="#241c18" stroke-width="2.6"/>
      <line x1="38" y1="53" x2="44" y2="62" stroke="#ffffff" stroke-width="1.8" opacity="0.5"/>
      <line x1="67" y1="53" x2="73" y2="62" stroke="#ffffff" stroke-width="1.8" opacity="0.5"/>
      <!-- Nose & pursed suspicious mouth -->
      <path d="M59 60 L57 72 L63 72" fill="none" stroke="#9e7458" stroke-width="2" stroke-linecap="round"/>
      <path d="M51 81 Q60 78 69 81" fill="none" stroke="#613f34" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Venetian blind slats framing top & sides -->
      <g fill="#2b211a" opacity="0.88">
        <rect x="0" y="0" width="120" height="10"/>
        <rect x="0" y="16" width="120" height="8"/>
        <rect x="0" y="30" width="120" height="7"/>
        <rect x="0" y="96" width="120" height="7" opacity="0.35"/>
      </g>
      <path d="M0 37 L120 37" stroke="#f0c878" stroke-width="1" opacity="0.45"/>
      ${fx}
    `);
  }

  // ---- BIG SAHNR (Majestic Robed Caracal Leader) ----
  if (id === 'big_sahnr') {
    return wrapPortrait(uid, '#5c3b10', '#120b05', '#ffd166', `
      <!-- Golden sacred halo -->
      <circle cx="60" cy="52" r="46" fill="none" stroke="#ffd166" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.55"/>
      <circle cx="60" cy="52" r="36" fill="#ffbe42" opacity="0.14"/>
      <!-- Ceremonial Golden Hood & Robe -->
      <path d="M8 122 L20 62 C26 24 44 12 60 12 C76 12 94 24 100 62 L112 122 Z" fill="#2e1b10" stroke="#e8b443" stroke-width="2.4"/>
      <path d="M22 122 L30 66 C34 34 46 24 60 24 C74 24 86 34 90 66 L98 122 Z" fill="#170d08"/>
      <!-- Caracal ears poking inside/through hood -->
      <path d="M36 52 L31 23 L51 42 Z" fill="#1c120d"/>
      <path d="M84 52 L89 23 L69 42 Z" fill="#1c120d"/>
      <path d="M31 23 Q24 16 20 20" stroke="#1c120d" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <path d="M89 23 Q96 16 100 20" stroke="#1c120d" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <!-- Noble Caracal face -->
      <path d="M37 58 C37 42 47 36 60 36 C73 36 83 42 83 58 C83 74 74 87 60 89 C46 87 37 74 37 58 Z" fill="#c98e5b"/>
      <ellipse cx="60" cy="80" rx="13" ry="8" fill="#f0e2ce"/>
      <path d="M51 62 Q48 70 47 76 M69 62 Q72 70 73 76" stroke="#2b170c" stroke-width="2" fill="none"/>
      <!-- Glowing wise amber eyes -->
      <ellipse cx="48" cy="59" rx="6.5" ry="4.2" fill="#ffe169" stroke="#241208" stroke-width="1.4"/>
      <ellipse cx="72" cy="59" rx="6.5" ry="4.2" fill="#ffe169" stroke="#241208" stroke-width="1.4"/>
      <ellipse cx="48" cy="59" rx="1.5" ry="3.4" fill="#1a0d05"/>
      <ellipse cx="72" cy="59" rx="1.5" ry="3.4" fill="#1a0d05"/>
      <path d="M55 71 Q60 69 65 71 L60 76 Z" fill="#a85549"/>
      <path d="M53 81 Q60 84 67 81" fill="none" stroke="#3b2010" stroke-width="1.8" stroke-linecap="round"/>
      <!-- Glowing Golden Medallion -->
      <circle cx="60" cy="105" r="10" fill="#ffd166" stroke="#fff3b0" stroke-width="2"/>
      <path d="M55 107 L56 99 L60 104 L64 99 L65 107 Z" fill="#4a280a"/>
      <!-- Staff glow peeking on right -->
      <line x1="103" y1="36" x2="103" y2="120" stroke="#b58328" stroke-width="4"/>
      <circle cx="103" cy="34" r="8" fill="#ffe27a" opacity="0.9"/>
      <circle cx="103" cy="34" r="13" fill="#ffd166" opacity="0.28"/>
      ${fx}
    `);
  }

  // ---- SPHYNX STEVE ----
  if (id === 'sphynx_steve') {
    return wrapPortrait(uid, '#341a47', '#100817', '#b56eff', `
      <!-- Sleek black turtleneck -->
      <path d="M16 122 Q24 94 60 94 Q96 94 104 122 Z" fill="#15141c"/>
      <rect x="44" y="88" width="32" height="16" rx="4" fill="#1f1e29" stroke="#353345" stroke-width="1.2"/>
      <!-- Huge bat ears -->
      <path d="M33 54 C15 41 8 25 16 19 C26 15 43 29 48 43 Z" fill="#e5b5af" stroke="#b8817b" stroke-width="1.5"/>
      <path d="M87 54 C105 41 112 25 104 19 C94 15 77 29 72 43 Z" fill="#e5b5af" stroke="#b8817b" stroke-width="1.5"/>
      <path d="M32 50 C19 40 15 29 20 25 C27 23 39 34 43 44 Z" fill="#d4908e" opacity="0.7"/>
      <path d="M88 50 C101 40 105 29 100 25 C93 23 81 34 77 44 Z" fill="#d4908e" opacity="0.7"/>
      <!-- Hairless cat head -->
      <path d="M34 55 C34 38 46 31 60 31 C74 31 86 38 86 55 C85 73 74 90 60 91 C46 90 35 73 34 55 Z" fill="#ebc0ba"/>
      <path d="M48 38 Q60 36 72 38 M46 43 Q60 41 74 43" fill="none" stroke="#c48e87" stroke-width="1.4" stroke-linecap="round"/>
      <!-- Cool dark shades with neon glint -->
      <path d="M31 53 L57 53 L55 66 Q43 69 33 63 Z" fill="#0d0c14" stroke="#45405c" stroke-width="1.5"/>
      <path d="M89 53 L63 53 L65 66 Q77 69 87 63 Z" fill="#0d0c14" stroke="#45405c" stroke-width="1.5"/>
      <rect x="56" y="54" width="8" height="3.5" fill="#282536"/>
      <path d="M36 56 L47 56 L42 64 L35 62 Z" fill="#ff4dc4" opacity="0.35"/>
      <path d="M68 56 L79 56 L74 64 L67 62 Z" fill="#38e8ff" opacity="0.35"/>
      <!-- Nose & deadpan cool mouth -->
      <path d="M56 72 Q60 70 64 72 L60 76 Z" fill="#cc7c7c"/>
      <path d="M52 82 L68 81" stroke="#6e413e" stroke-width="2" stroke-linecap="round"/>
      ${fx}
    `);
  }

  // ---- MEME HISTORIAN ----
  if (id === 'historian') {
    return wrapPortrait(uid, '#1e3d35', '#0b1714', '#d9b56c', `
      <!-- Tweed jacket -->
      <path d="M12 122 L24 92 L60 96 L96 92 L108 122 Z" fill="#594a38"/>
      <path d="M46 95 L60 118 L74 95 Z" fill="#d9cbb8"/>
      <path d="M56 97 L64 97 L60 105 Z" fill="#8c2d2d"/>
      <!-- Parchment scroll peeking on right -->
      <g transform="rotate(14 96 98)">
        <rect x="86" y="74" width="18" height="44" rx="4" fill="#edd8a6" stroke="#9e7f47" stroke-width="1.5"/>
        <ellipse cx="95" cy="74" rx="9" ry="3.5" fill="#d4b572" stroke="#8a6c36" stroke-width="1.2"/>
        <line x1="90" y1="84" x2="100" y2="84" stroke="#8a6c36" stroke-width="1.4"/>
        <line x1="90" y1="90" x2="100" y2="90" stroke="#8a6c36" stroke-width="1.4"/>
      </g>
      <!-- Head -->
      <path d="M34 56 C34 38 45 32 60 32 C75 32 86 38 86 56 C86 76 75 93 60 94 C45 93 34 76 34 56 Z" fill="#e6bda0"/>
      <!-- Gray beard & eccentric mustache -->
      <path d="M36 74 C38 92 49 98 60 99 C71 98 82 92 84 74 C76 80 68 82 60 82 C52 82 44 80 36 74 Z" fill="#c7c2ba"/>
      <path d="M42 78 Q51 73 60 78 Q69 73 78 78 Q70 84 60 81 Q50 84 42 78 Z" fill="#dedad2"/>
      <!-- Eyes & bushy brows -->
      <ellipse cx="47" cy="57" rx="5.5" ry="4.5" fill="#ffffff"/>
      <ellipse cx="73" cy="57" rx="6.5" ry="5.5" fill="#ffffff"/>
      <circle cx="47.5" cy="57" r="2.5" fill="#241c18"/>
      <circle cx="73" cy="57" r="3" fill="#241c18"/>
      <path d="M38 49 Q47 45 55 50 M64 49 Q73 44 82 49" fill="none" stroke="#b5afa6" stroke-width="3.2" stroke-linecap="round"/>
      <!-- Brass Monocle & chain -->
      <circle cx="73" cy="57" r="10.5" fill="rgba(180,245,255,0.22)" stroke="#e0b248" stroke-width="2.4"/>
      <path d="M68 51 L73 54" stroke="#ffffff" stroke-width="1.6" opacity="0.7" stroke-linecap="round"/>
      <path d="M83 61 Q88 78 82 98" fill="none" stroke="#d4a43b" stroke-width="1.4" stroke-dasharray="2 2"/>
      <!-- Tweed scholar hat -->
      <path d="M26 42 Q60 34 94 42 Q88 47 60 45 Q32 47 26 42 Z" fill="#4f4334"/>
      <path d="M32 40 C35 20 47 16 60 16 C73 16 85 20 88 40 Z" fill="#6e5d48" stroke="#3d3226" stroke-width="1.5"/>
      <path d="M42 20 L48 39 M60 17 L60 39 M78 20 L72 39" stroke="#4a3d2e" stroke-width="1.5" opacity="0.6"/>
      ${fx}
    `);
  }

  // ---- CALLER (Glitchy Hooded Mystery Silhouette) ----
  if (id === 'caller') {
    return wrapPortrait(uid, '#18102e', '#05040a', '#00f0ff', `
      <!-- Scanlines -->
      <g stroke="#00f0ff" stroke-width="1" opacity="0.16">
        <line x1="0" y1="14" x2="120" y2="14"/><line x1="0" y1="26" x2="120" y2="26"/>
        <line x1="0" y1="38" x2="120" y2="38"/><line x1="0" y1="50" x2="120" y2="50"/>
        <line x1="0" y1="62" x2="120" y2="62"/><line x1="0" y1="74" x2="120" y2="74"/>
        <line x1="0" y1="86" x2="120" y2="86"/><line x1="0" y1="98" x2="120" y2="98"/>
      </g>
      <!-- Chromatic offset ghosts -->
      <path d="M12 122 L24 62 C30 24 44 14 60 14 C76 14 90 24 96 62 L108 122 Z" fill="#ff2a85" opacity="0.38" transform="translate(-4, 0)"/>
      <path d="M12 122 L24 62 C30 24 44 14 60 14 C76 14 90 24 96 62 L108 122 Z" fill="#00f0ff" opacity="0.38" transform="translate(4, 0)"/>
      <!-- Dark Hooded Silhouette -->
      <path d="M12 122 L24 62 C30 24 44 14 60 14 C76 14 90 24 96 62 L108 122 Z" fill="#0c0b16" stroke="#363059" stroke-width="1.5"/>
      <ellipse cx="60" cy="58" rx="22" ry="27" fill="#040308"/>
      <!-- Glowing neon eyes -->
      <path d="M42 56 L54 59 L43 61 Z" fill="#00f0ff"/>
      <path d="M78 56 L66 59 L77 61 Z" fill="#ff2a85"/>
      <!-- Glitch static bars -->
      <rect x="16" y="42" width="30" height="3" fill="#00f0ff" opacity="0.7"/>
      <rect x="70" y="72" width="38" height="3.5" fill="#ff2a85" opacity="0.75"/>
      <rect x="28" y="88" width="52" height="2.5" fill="#00f0ff" opacity="0.55"/>
      <rect x="44" y="28" width="24" height="2" fill="#ffffff" opacity="0.6"/>
      ${fx}
    `);
  }

  // ---- PLAYER (Classic Noir Private Detective) ----
  return wrapPortrait(uid, '#253552', '#0b101c', '#f0b85c', `
    <!-- Rain streaks in background -->
    <g stroke="#8ec8ff" stroke-width="1" opacity="0.24">
      <line x1="18" y1="12" x2="12" y2="38"/><line x1="98" y1="16" x2="92" y2="44"/>
      <line x1="106" y1="54" x2="100" y2="82"/><line x1="16" y1="62" x2="10" y2="88"/>
    </g>
    <!-- Popped trench coat collar & tie -->
    <path d="M10 122 L24 88 L46 92 L60 112 L74 92 L96 88 L110 122 Z" fill="#3b3630"/>
    <path d="M24 88 L45 112 L52 99 L38 84 Z" fill="#595046"/>
    <path d="M96 88 L75 112 L68 99 L82 84 Z" fill="#595046"/>
    <path d="M56 102 L64 102 L63 122 L57 122 Z" fill="#8f2934"/>
    <!-- Jaw & lower face -->
    <path d="M36 52 L84 52 L82 74 C80 86 70 94 60 95 C50 94 40 86 38 74 Z" fill="#d9b092"/>
    <!-- Dramatic fedora brim shadow across upper face -->
    <path d="M36 48 L84 48 L83 65 Q60 69 37 65 Z" fill="#17161e" opacity="0.86"/>
    <!-- Determined eye glints under brim shadow -->
    <path d="M43 58 L53 59 L44 61 Z" fill="#ffe19c"/>
    <path d="M77 58 L67 59 L76 61 Z" fill="#ffe19c"/>
    <!-- Nose & noir mouth -->
    <path d="M60 61 L58 72 L62 72" fill="none" stroke="#9c7258" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M51 82 Q60 ${m === 'smug' || m === 'happy' ? '86' : '81'} 69 81" fill="none" stroke="#593a2c" stroke-width="2.1" stroke-linecap="round"/>
    <!-- Classic Noir Fedora -->
    <ellipse cx="60" cy="45" rx="42" ry="9" fill="#1c1d26" stroke="#0d0e14" stroke-width="1.6"/>
    <path d="M32 44 L40 20 Q60 14 80 20 L88 44 Z" fill="#2a2c38" stroke="#0d0e14" stroke-width="1.6"/>
    <path d="M33 39 Q60 44 87 39 L88 44 Q60 49 32 44 Z" fill="#d49b3b"/>
    <!-- Warm amber rim highlight on hat -->
    <path d="M78 21 L86 43" stroke="#f0b85c" stroke-width="1.8" opacity="0.55"/>
    ${fx}
  `);
}

// ----------------------------------------------------------------------------
// In-Scene Animated Character Painters (Canvas 2D)
// ----------------------------------------------------------------------------

function drawCaracalFaceMini(ctx, cx, cy, r, t, opts = {}) {
  const blink = (t % 4.3) > 4.14;
  ctx.save();
  ctx.translate(cx, cy);
  // Ears
  ctx.fillStyle = '#191310';
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -r * 0.2);
  ctx.lineTo(-r * 0.92, -r * 1.45);
  ctx.lineTo(-r * 0.15, -r * 0.65);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(r * 0.72, -r * 0.2);
  ctx.lineTo(r * 0.92, -r * 1.45);
  ctx.lineTo(r * 0.15, -r * 0.65);
  ctx.closePath();
  ctx.fill();
  // Ear tufts
  ctx.strokeStyle = '#110c0a';
  ctx.lineWidth = Math.max(2, r * 0.1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.92, -r * 1.44);
  ctx.quadraticCurveTo(-r * 1.25, -r * 1.72, -r * 1.35, -r * 1.48);
  ctx.moveTo(r * 0.92, -r * 1.44);
  ctx.quadraticCurveTo(r * 1.25, -r * 1.72, r * 1.35, -r * 1.48);
  ctx.stroke();
  // Inner ears
  ctx.fillStyle = '#e6c5a3';
  ctx.beginPath();
  ctx.moveTo(-r * 0.64, -r * 0.3);
  ctx.lineTo(-r * 0.8, -r * 1.15);
  ctx.lineTo(-r * 0.28, -r * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(r * 0.64, -r * 0.3);
  ctx.lineTo(r * 0.8, -r * 1.15);
  ctx.lineTo(r * 0.28, -r * 0.62);
  ctx.closePath();
  ctx.fill();
  // Head
  ctx.fillStyle = opts.fur || '#d49b6a';
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.88, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  // White chin & muzzle
  ctx.fillStyle = '#f5ebdc';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.44, r * 0.38, r * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tear stripes
  ctx.strokeStyle = '#2c180f';
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.beginPath();
  ctx.moveTo(-r * 0.26, r * 0.02);
  ctx.lineTo(-r * 0.36, r * 0.34);
  ctx.moveTo(r * 0.26, r * 0.02);
  ctx.lineTo(r * 0.36, r * 0.34);
  ctx.stroke();
  // Eyes
  if (blink) {
    ctx.strokeStyle = '#24130a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.52, -r * 0.05);
    ctx.lineTo(-r * 0.18, -r * 0.05);
    ctx.moveTo(r * 0.18, -r * 0.05);
    ctx.lineTo(r * 0.52, -r * 0.05);
    ctx.stroke();
  } else {
    ctx.fillStyle = opts.glowEyes ? '#ffe169' : '#e6a832';
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.06, r * 0.19, r * 0.13, 0, 0, Math.PI * 2);
    ctx.ellipse(r * 0.35, -r * 0.06, r * 0.19, r * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#140b06';
    ctx.fillRect(-r * 0.38, -r * 0.16, r * 0.06, r * 0.2);
    ctx.fillRect(r * 0.32, -r * 0.16, r * 0.06, r * 0.2);
    // Half-lid
    ctx.fillStyle = opts.fur || '#c98d5c';
    ctx.fillRect(-r * 0.56, -r * 0.24, r * 0.42, r * 0.12);
    ctx.fillRect(r * 0.14, -r * 0.24, r * 0.42, r * 0.12);
  }
  // Nose
  ctx.fillStyle = '#b55d53';
  ctx.beginPath();
  ctx.moveTo(-r * 0.15, r * 0.22);
  ctx.lineTo(r * 0.15, r * 0.22);
  ctx.lineTo(0, r * 0.36);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawInSceneJohnPork(ctx, x, y, scale, t) {
  const bob = Math.sin(t * 2.1) * 2.5;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);
  // Streetwear hoodie torso
  fillRoundRect(ctx, -38, 22, 76, 98, 20, '#1c1b29', '#34324a', 2);
  // Gold chain
  ctx.strokeStyle = '#f5c94c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 32, 22, 0.2, Math.PI - 0.2);
  ctx.stroke();
  // Ears
  ctx.fillStyle = '#e58ca1';
  ctx.beginPath();
  ctx.ellipse(-30, -14, 11, 14, -0.4, 0, Math.PI * 2);
  ctx.ellipse(30, -14, 11, 14, 0.4, 0, Math.PI * 2);
  ctx.fill();
  // Head
  ctx.fillStyle = '#f29eb0';
  ctx.beginPath();
  ctx.ellipse(0, -8, 30, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  // Neat brown hair fade
  ctx.fillStyle = '#4f3122';
  ctx.beginPath();
  ctx.arc(0, -18, 29, Math.PI, Math.PI * 2);
  ctx.fill();
  // Eyes
  const blink = (t % 3.8) > 3.65;
  if (blink) {
    ctx.strokeStyle = '#3b2219';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, -10); ctx.lineTo(-7, -10);
    ctx.moveTo(7, -10); ctx.lineTo(16, -10);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-11, -10, 5.5, 4.5, 0, 0, Math.PI * 2);
    ctx.ellipse(11, -10, 5.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b1811';
    ctx.beginPath();
    ctx.arc(-11, -10, 2.7, 0, Math.PI * 2);
    ctx.arc(11, -10, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }
  // Snout
  ctx.fillStyle = '#f7afc0';
  ctx.strokeStyle = '#c46c84';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(0, 4, 14, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#6b2538';
  ctx.beginPath();
  ctx.ellipse(-5, 4.5, 2.5, 3.8, -0.15, 0, Math.PI * 2);
  ctx.ellipse(5, 4.5, 2.5, 3.8, 0.15, 0, Math.PI * 2);
  ctx.fill();
  // Friendly smile
  ctx.strokeStyle = '#6b2538';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 14, 9, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawInSceneBingus(ctx, x, y, scale, t) {
  const breathe = Math.sin(t * 2.4) * 2;
  const earTwitch = Math.sin(t * 5.2) > 0.92 ? 0.14 : 0;
  const blink = (t % 4.1) > 3.95;
  ctx.save();
  ctx.translate(x, y + breathe);
  ctx.scale(scale, scale);
  // Reclining hairless cat body
  ctx.fillStyle = '#f0bcb6';
  ctx.beginPath();
  ctx.ellipse(18, 36, 56, 26, -0.06, 0, Math.PI * 2);
  ctx.fill();
  // Tail curling
  ctx.strokeStyle = '#e5aba4';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(68, 36);
  ctx.quadraticCurveTo(96, 28, 92, 6 + Math.sin(t * 2.2) * 5);
  ctx.stroke();
  // Paws draped over chaise
  ctx.fillStyle = '#f5c6c0';
  ctx.beginPath();
  ctx.ellipse(-28, 46, 16, 8, 0.25, 0, Math.PI * 2);
  ctx.ellipse(-8, 52, 16, 8, 0.1, 0, Math.PI * 2);
  ctx.fill();
  // Velvet collar
  ctx.fillStyle = '#6b114f';
  ctx.fillRect(-30, 14, 34, 8);
  ctx.fillStyle = '#f5c94c';
  ctx.beginPath();
  ctx.arc(-14, 24, 4, 0, Math.PI * 2);
  ctx.fill();
  // Head
  ctx.save();
  ctx.translate(-16, -8);
  // Big bat ears
  ctx.save();
  ctx.rotate(-earTwitch);
  ctx.fillStyle = '#f2bfb8';
  ctx.beginPath();
  ctx.moveTo(-18, -6); ctx.lineTo(-42, -32); ctx.lineTo(-6, -20); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e09898';
  ctx.beginPath();
  ctx.moveTo(-18, -8); ctx.lineTo(-35, -26); ctx.lineTo(-10, -18); ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.rotate(earTwitch);
  ctx.fillStyle = '#f2bfb8';
  ctx.beginPath();
  ctx.moveTo(18, -6); ctx.lineTo(42, -32); ctx.lineTo(6, -20); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e09898';
  ctx.beginPath();
  ctx.moveTo(18, -8); ctx.lineTo(35, -26); ctx.lineTo(10, -18); ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Face
  ctx.fillStyle = '#f5c6c0';
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wrinkles
  ctx.strokeStyle = '#cf938c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-9, -15); ctx.quadraticCurveTo(0, -18, 9, -15);
  ctx.moveTo(-11, -11); ctx.quadraticCurveTo(0, -13, 11, -11);
  ctx.stroke();
  // Glossy eyes
  if (blink) {
    ctx.strokeStyle = '#7d4a46';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-15, -2); ctx.lineTo(-4, -2);
    ctx.moveTo(4, -2); ctx.lineTo(15, -2);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#1f1219';
    ctx.beginPath();
    ctx.ellipse(-9, -2, 6, 5.2, 0, 0, Math.PI * 2);
    ctx.ellipse(9, -2, 6, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-11, -4, 1.8, 0, Math.PI * 2);
    ctx.arc(7, -4, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Nose
  ctx.fillStyle = '#de8585';
  ctx.beginPath();
  ctx.moveTo(-4, 7); ctx.lineTo(4, 7); ctx.lineTo(0, 11); ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function drawInSceneSphynxSteve(ctx, x, y, scale, t) {
  const sway = Math.sin(t * 1.4) * 2;
  ctx.save();
  ctx.translate(x + sway, y);
  ctx.scale(scale, scale);
  // Turtleneck body
  fillRoundRect(ctx, -36, 10, 72, 130, 18, '#171620', '#2e2c40', 2);
  // Crossed arms
  fillRoundRect(ctx, -40, 48, 80, 22, 10, '#201e2d', '#3a3752', 1.5);
  // Ears
  ctx.fillStyle = '#e5b5af';
  ctx.beginPath();
  ctx.moveTo(-16, -24); ctx.lineTo(-40, -52); ctx.lineTo(-4, -36); ctx.closePath();
  ctx.moveTo(16, -24); ctx.lineTo(40, -52); ctx.lineTo(4, -36); ctx.closePath();
  ctx.fill();
  // Head
  ctx.fillStyle = '#ebc0ba';
  ctx.beginPath();
  ctx.ellipse(0, -18, 22, 25, 0, 0, Math.PI * 2);
  ctx.fill();
  // Dark shades
  ctx.fillStyle = '#0c0b14';
  ctx.fillRect(-20, -24, 18, 10);
  ctx.fillRect(2, -24, 18, 10);
  ctx.fillRect(-3, -22, 6, 3);
  ctx.fillStyle = 'rgba(255,77,196,0.45)';
  ctx.fillRect(-17, -22, 7, 4);
  ctx.fillStyle = 'rgba(56,232,255,0.45)';
  ctx.fillRect(5, -22, 7, 4);
  ctx.restore();
}

function drawInSceneTimCheese(ctx, x, y, scale, t) {
  const typeBob = Math.sin(t * 8.5) * 1.6;
  ctx.save();
  ctx.translate(x, y + typeBob);
  ctx.scale(scale, scale);
  // Yellow trench coat body
  fillRoundRect(ctx, -38, 14, 76, 118, 18, '#d9a72e', '#9e7315', 2);
  // Lapels
  ctx.fillStyle = '#f2c64b';
  ctx.beginPath();
  ctx.moveTo(-26, 14); ctx.lineTo(-6, 54); ctx.lineTo(-16, 54); ctx.closePath();
  ctx.moveTo(26, 14); ctx.lineTo(6, 54); ctx.lineTo(16, 54); ctx.closePath();
  ctx.fill();
  // Round mouse ears
  ctx.fillStyle = '#8c8178';
  ctx.beginPath();
  ctx.arc(-26, -32, 16, 0, Math.PI * 2);
  ctx.arc(26, -32, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e6a3ad';
  ctx.beginPath();
  ctx.arc(-26, -32, 10, 0, Math.PI * 2);
  ctx.arc(26, -32, 10, 0, Math.PI * 2);
  ctx.fill();
  // Head
  ctx.fillStyle = '#998e85';
  ctx.beginPath();
  ctx.ellipse(0, -14, 24, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  // Eyes
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-9, -16, 4.5, 0, Math.PI * 2);
  ctx.arc(9, -16, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#141210';
  ctx.beginPath();
  ctx.arc(-8, -16, 2.2, 0, Math.PI * 2);
  ctx.arc(10, -16, 2.2, 0, Math.PI * 2);
  ctx.fill();
  // Pink nose & whiskers
  ctx.fillStyle = '#eb8a99';
  ctx.beginPath();
  ctx.ellipse(0, -4, 5, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e5dfd8';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-12, -3); ctx.lineTo(-32, -6);
  ctx.moveTo(-12, 0); ctx.lineTo(-32, 3);
  ctx.moveTo(12, -3); ctx.lineTo(32, -6);
  ctx.moveTo(12, 0); ctx.lineTo(32, 3);
  ctx.stroke();
  // Tilted Noir Fedora
  ctx.save();
  ctx.rotate(-0.14);
  ctx.fillStyle = '#2c2623';
  ctx.beginPath();
  ctx.ellipse(0, -34, 30, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3d3530';
  ctx.beginPath();
  ctx.moveTo(-20, -34); ctx.lineTo(-14, -52); ctx.lineTo(14, -52); ctx.lineTo(20, -34); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(-19, -38, 38, 4);
  ctx.restore();
  ctx.restore();
}

function drawInSceneHistorian(ctx, x, y, scale, t) {
  const sway = Math.sin(t * 1.5) * 2;
  ctx.save();
  ctx.translate(x + sway, y);
  ctx.scale(scale, scale);
  // Tweed coat
  fillRoundRect(ctx, -34, 16, 68, 126, 16, '#594a38', '#362c20', 2);
  // Scroll in hand
  ctx.save();
  ctx.translate(32, 58);
  ctx.rotate(0.28);
  fillRoundRect(ctx, -8, -24, 16, 48, 5, '#edd8a6', '#8f723c', 1.5);
  ctx.restore();
  // Head
  ctx.fillStyle = '#e6bda0';
  ctx.beginPath();
  ctx.ellipse(0, -14, 22, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  // Gray beard
  ctx.fillStyle = '#c7c2ba';
  ctx.beginPath();
  ctx.arc(0, -4, 21, 0.15, Math.PI - 0.15);
  ctx.fill();
  // Eyes & brass monocle
  ctx.fillStyle = '#1c1815';
  ctx.beginPath();
  ctx.arc(-8, -16, 2.5, 0, Math.PI * 2);
  ctx.arc(8, -16, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e0b248';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(8, -16, 8, 0, Math.PI * 2);
  ctx.stroke();
  // Tweed hat
  ctx.fillStyle = '#4f4334';
  ctx.beginPath();
  ctx.ellipse(0, -32, 28, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6e5d48';
  ctx.beginPath();
  ctx.arc(0, -32, 22, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawInSceneBigSahnr(ctx, x, y, scale, t) {
  const hover = Math.sin(t * 1.8) * 2.5;
  ctx.save();
  ctx.translate(x, y + hover);
  ctx.scale(scale, scale);
  // Ceremonial cloak
  ctx.fillStyle = '#2c190f';
  ctx.strokeStyle = '#e8b443';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-48, 148);
  ctx.lineTo(-34, -22);
  ctx.quadraticCurveTo(0, -68, 34, -22);
  ctx.lineTo(48, 148);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Hood interior shadow
  ctx.fillStyle = '#140b06';
  ctx.beginPath();
  ctx.ellipse(0, -14, 28, 34, 0, 0, Math.PI * 2);
  ctx.fill();
  // Caracal face inside hood
  drawCaracalFaceMini(ctx, 0, -10, 22, t, { fur: '#c98e5b', glowEyes: true });
  // Golden medallion
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(0, 38, 11, 0, Math.PI * 2);
  ctx.fill();
  // Glowing ceremonial staff
  ctx.strokeStyle = '#b58328';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(56, -56);
  ctx.lineTo(52, 148);
  ctx.stroke();
  drawRadialGlow(ctx, 56, -60, 36 + Math.sin(t * 3.5) * 6, 'rgba(255,220,100,0.75)', 'rgba(255,180,40,0)');
  ctx.fillStyle = '#fff5b8';
  ctx.beginPath();
  ctx.arc(56, -60, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ----------------------------------------------------------------------------
// 2. ALL 10 ILLUSTRATED ANIMATED SCENES (1280x720)
// ----------------------------------------------------------------------------

// SCENE 1: NOIR DETECTIVE OFFICE
function drawOffice(ctx, flags, t) {
  // Wall gradient
  const wallG = ctx.createLinearGradient(0, 0, 0, 500);
  wallG.addColorStop(0, '#141926');
  wallG.addColorStop(0.6, '#1f2333');
  wallG.addColorStop(1, '#261d1c');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, W, 500);

  // Wood wainscoting
  ctx.fillStyle = '#2b1b14';
  ctx.fillRect(0, 370, W, 130);
  ctx.fillStyle = '#472c1e';
  ctx.fillRect(0, 366, W, 8);

  // Perspective wooden floor
  drawPerspectiveFloor(ctx, 500, H, '#241610', '#120b08', 14, 'rgba(0,0,0,0.35)');

  // --- LARGE RAINY NOIR WINDOW WITH VENETIAN BLINDS (Left-Center) ---
  const wx = 175, wy = 78, ww = 330, wh = 265;
  ctx.save();
  ctx.fillStyle = '#090e1c';
  ctx.fillRect(wx, wy, ww, wh);
  // City skyline outside
  const skyG = ctx.createLinearGradient(wx, wy, wx, wy + wh);
  skyG.addColorStop(0, '#0a1226');
  skyG.addColorStop(0.65, '#192342');
  skyG.addColorStop(1, '#2c1e3d');
  ctx.fillStyle = skyG;
  ctx.fillRect(wx, wy, ww, wh);

  // Distant skyscrapers & lit windows
  const bldgs = [
    [185, 190, 48, 150], [238, 155, 56, 185], [300, 175, 44, 165],
    [350, 140, 62, 200], [418, 185, 52, 155], [472, 205, 34, 135]
  ];
  for (const [bx, by, bw, bh] of bldgs) {
    ctx.fillStyle = '#0c1020';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(255,214,120,0.35)';
    for (let ry = by + 12; ry < wy + wh - 16; ry += 18) {
      for (let rx = bx + 8; rx < bx + bw - 10; rx += 14) {
        if (hash01(rx * 1.3 + ry * 2.1) > 0.45) {
          ctx.fillRect(rx, ry, 6, 8);
        }
      }
    }
  }
  // Neon glow outside window
  drawNeonText(ctx, 'NOIR', wx + 66, wy + 130, 18, '#ff4d94', t, 2);
  drawNeonText(ctx, '24H', wx + 258, wy + 108, 16, '#38e8ff', t, 5);

  // Falling rain streaks on window glass
  drawRainStreaks(ctx, t, wx, wy, ww, wh, 55, -16, 'rgba(170,215,255,0.42)');

  // Venetian blinds slats
  for (let sy = wy + 6; sy < wy + wh; sy += 16) {
    ctx.fillStyle = 'rgba(26,22,28,0.78)';
    ctx.fillRect(wx, sy, ww, 7);
    ctx.fillStyle = 'rgba(130,170,220,0.12)';
    ctx.fillRect(wx, sy + 7, ww, 1.5);
  }
  // Window frame
  ctx.strokeStyle = '#3d281c';
  ctx.lineWidth = 10;
  ctx.strokeRect(wx, wy, ww, wh);
  ctx.restore();

  // Slanted moonlight / blind shadow cast on floor
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#9ac8ff';
  ctx.beginPath();
  ctx.moveTo(wx, wy + wh);
  ctx.lineTo(wx + ww, wy + wh);
  ctx.lineTo(wx + ww + 120, H);
  ctx.lineTo(wx - 40, H);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // --- COAT RACK (Far Left) ---
  ctx.fillStyle = '#382217';
  ctx.fillRect(72, 168, 14, 345);
  ctx.beginPath();
  ctx.moveTo(79, 505); ctx.lineTo(44, 545);
  ctx.moveTo(79, 505); ctx.lineTo(114, 545);
  ctx.strokeStyle = '#382217'; ctx.lineWidth = 9; ctx.stroke();
  // Hanging trench coat
  ctx.fillStyle = '#4f463b';
  ctx.beginPath();
  ctx.moveTo(78, 188); ctx.lineTo(44, 240); ctx.lineTo(48, 390);
  ctx.lineTo(106, 390); ctx.lineTo(108, 240); ctx.closePath();
  ctx.fill();
  // Fedora on top of coat rack
  ctx.fillStyle = '#1e202b';
  ctx.beginPath();
  ctx.ellipse(79, 174, 34, 8, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(58, 173); ctx.lineTo(64, 150); ctx.lineTo(92, 150); ctx.lineTo(98, 173); ctx.closePath();
  ctx.fill();

  // --- CORKBOARD EVIDENCE WALL WITH RED STRINGS (Center-Right) ---
  const cx = 560, cy = 88, cw = 400, ch = 235;
  fillRoundRect(ctx, cx, cy, cw, ch, 6, '#5c3c24', '#382214', 8);
  // Cork texture dots
  ctx.fillStyle = 'rgba(40,20,8,0.22)';
  for (let i = 0; i < 60; i++) {
    ctx.fillRect(cx + 12 + hash01(i * 3.1) * (cw - 24), cy + 12 + hash01(i * 7.3) * (ch - 24), 3, 3);
  }
  // Pinned polaroids & clues
  const pins = [
    [cx + 62, cy + 56, 66, 74, '#f2e8d5', 'FLOPPA'],
    [cx + 204, cy + 48, 72, 68, '#f5e2e8', 'J. PORK'],
    [cx + 318, cy + 68, 62, 70, '#e8d9f0', 'BINGUS'],
    [cx + 132, cy + 150, 74, 60, '#f5ecc8', 'CHEESE'],
    [cx + 266, cy + 155, 76, 56, '#d9eef5', '404?']
  ];
  // Red strings connecting clues
  ctx.strokeStyle = '#e63946';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pins[0][0] + 32, pins[0][1] + 8);
  ctx.lineTo(pins[1][0] + 36, pins[1][1] + 8);
  ctx.lineTo(pins[2][0] + 30, pins[2][1] + 8);
  ctx.moveTo(pins[0][0] + 32, pins[0][1] + 8);
  ctx.lineTo(pins[3][0] + 36, pins[3][1] + 8);
  ctx.lineTo(pins[4][0] + 36, pins[4][1] + 8);
  ctx.lineTo(pins[1][0] + 36, pins[1][1] + 8);
  ctx.stroke();

  for (const [px, py, pw, ph, bg, label] of pins) {
    ctx.fillStyle = bg;
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#241e26';
    ctx.fillRect(px + 6, py + 6, pw - 12, ph - 24);
    ctx.fillStyle = '#332820';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, px + pw * 0.5, py + ph - 6);
    // Red pushpin
    ctx.fillStyle = '#ff3344';
    ctx.beginPath();
    ctx.arc(px + pw * 0.5, py + 6, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- FILING CABINETS (Far Right) ---
  const fx = 1018, fy = 195, fw = 185, fh = 325;
  fillRoundRect(ctx, fx, fy, fw, fh, 5, '#3b4240', '#232927', 3);
  for (let i = 0; i < 3; i++) {
    const dy = fy + 16 + i * 100;
    fillRoundRect(ctx, fx + 12, dy, fw - 24, 86, 4, '#464f4c', '#29302e', 2);
    fillRoundRect(ctx, fx + 62, dy + 16, 60, 20, 2, '#d4b46a', '#5c481c', 1.5);
    fillRoundRect(ctx, fx + 68, dy + 48, 48, 10, 4, '#9ea8a4', '#2a302e', 1.5);
  }
  // Stacked case folders on top
  ctx.fillStyle = '#d9be82';
  ctx.fillRect(fx + 22, fy - 18, 120, 18);
  ctx.fillStyle = '#c4a668';
  ctx.fillRect(fx + 38, fy - 32, 98, 14);

  // --- MAHOGANY DETECTIVE DESK (Foreground Center) ---
  const dx = 220, dy = 455, dw = 760, dh = 230;
  // Desk shadow
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.fillRect(dx - 16, dy + 195, dw + 32, 42);
  // Desk front body
  const deskG = ctx.createLinearGradient(dx, dy, dx, dy + dh);
  deskG.addColorStop(0, '#592c1c');
  deskG.addColorStop(1, '#2b130b');
  fillRoundRect(ctx, dx, dy + 28, dw, dh - 28, 6, deskG, '#1f0d07', 3);
  // Desk top surface
  ctx.fillStyle = '#6e3723';
  ctx.beginPath();
  ctx.moveTo(dx - 24, dy + 32);
  ctx.lineTo(dx + 18, dy - 18);
  ctx.lineTo(dx + dw - 18, dy - 18);
  ctx.lineTo(dx + dw + 24, dy + 32);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8f4d34';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Desk drawers
  for (let side of [dx + 24, dx + dw - 194]) {
    for (let r = 0; r < 2; r++) {
      fillRoundRect(ctx, side, dy + 54 + r * 72, 170, 56, 4, '#472114', '#261009', 2);
      fillRoundRect(ctx, side + 65, dy + 78 + r * 72, 40, 8, 3, '#d9a84c');
    }
  }

  // --- GLOWING OFFICE PC ON DESK ---
  const px = 310, py = 342;
  fillRoundRect(ctx, px, py, 168, 114, 10, '#2e3038', '#17181f', 3);
  fillRoundRect(ctx, px + 12, py + 12, 144, 86, 4, '#0c242e', '#08171e', 2);
  // Animated PC screen content
  ctx.save();
  ctx.fillStyle = '#38f2ff';
  ctx.font = 'bold 11px monospace';
  ctx.fillText('CASE #404: FLOPPA', px + 22, py + 32);
  ctx.fillStyle = '#66ffc2';
  ctx.fillText('STATUS: MISSING', px + 22, py + 50);
  // Waveform
  ctx.strokeStyle = '#38f2ff';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 120; i += 4) {
    const wy2 = py + 74 + Math.sin(t * 5 + i * 0.16) * 8;
    if (i === 0) ctx.moveTo(px + 22 + i, wy2);
    else ctx.lineTo(px + 22 + i, wy2);
  }
  ctx.stroke();
  ctx.restore();
  // PC stand & keyboard
  ctx.fillStyle = '#252730';
  ctx.fillRect(px + 66, py + 114, 36, 14);
  fillRoundRect(ctx, px + 14, py + 128, 140, 18, 4, '#363945', '#1a1b24', 1.5);
  drawRadialGlow(ctx, px + 84, py + 55, 130, 'rgba(56,232,255,0.16)');

  // --- GREEN BANKER'S LAMP ON DESK ---
  const lx = 575, ly = 365;
  ctx.fillStyle = '#c99b3b';
  ctx.fillRect(lx - 4, ly + 22, 8, 56);
  ctx.beginPath();
  ctx.ellipse(lx, ly + 80, 26, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Green glass shade
  ctx.fillStyle = '#1d8a56';
  ctx.beginPath();
  ctx.moveTo(lx - 38, ly + 24);
  ctx.quadraticCurveTo(lx, ly - 8, lx + 38, ly + 24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0e4d2e';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawRadialGlow(ctx, lx, ly + 50, 220, 'rgba(255,204,102,0.30)');

  // --- DESK PHONE WITH BLINKING LED ---
  const phx = 710, phy = 414;
  fillRoundRect(ctx, phx, phy, 78, 42, 8, '#1e1f26', '#0d0e12', 2);
  // Handset
  fillRoundRect(ctx, phx - 6, phy - 12, 90, 18, 9, '#2a2c36', '#101117', 2);
  // Blinking red message LED
  if (Math.sin(t * 4.2) > 0) {
    ctx.fillStyle = '#ff2a4b';
    ctx.beginPath();
    ctx.arc(phx + 62, phy + 16, 4, 0, Math.PI * 2);
    ctx.fill();
    drawRadialGlow(ctx, phx + 62, phy + 16, 18, 'rgba(255,42,75,0.55)');
  }

  // --- STEAMING COFFEE MUG ---
  const mx = 842, my = 420;
  fillRoundRect(ctx, mx, my, 32, 34, 5, '#e8dfd1', '#9e9282', 2);
  ctx.strokeStyle = '#e8dfd1';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(mx + 32, my + 16, 9, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  drawSteamWisps(ctx, mx + 16, my - 4, 16, 56, t, 4, 'rgba(255,245,230,0.32)');

  // Open case file on center desk
  ctx.fillStyle = '#e8d29b';
  ctx.beginPath();
  ctx.moveTo(560, 444); ctx.lineTo(665, 438); ctx.lineTo(676, 470); ctx.lineTo(552, 474); ctx.closePath();
  ctx.fill();

  drawDustMotes(ctx, t, 22, 'rgba(255,220,150,0.65)');
  drawVignette(ctx, 0.58);
}

// SCENE 2: APARTMENT HALLWAY
function drawHallway(ctx, flags, t) {
  // Moody vintage striped wallpaper
  const wallG = ctx.createLinearGradient(0, 0, 0, 520);
  wallG.addColorStop(0, '#29151d');
  wallG.addColorStop(0.55, '#42202b');
  wallG.addColorStop(1, '#2b161c');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, W, 520);

  // Subtle vertical wallpaper stripes
  ctx.fillStyle = 'rgba(255,196,120,0.04)';
  for (let sx = 0; sx < W; sx += 36) {
    ctx.fillRect(sx, 0, 14, 410);
  }
  // Dark wood wainscoting
  ctx.fillStyle = '#241410';
  ctx.fillRect(0, 405, W, 115);
  ctx.fillStyle = '#4f2f22';
  ctx.fillRect(0, 400, W, 9);

  // Perspective hallway floor + runner rug
  drawPerspectiveFloor(ctx, 520, H, '#2b1912', '#140b08', 12, 'rgba(0,0,0,0.32)');
  ctx.fillStyle = '#5e1a28';
  ctx.beginPath();
  ctx.moveTo(260, 520); ctx.lineTo(1020, 520);
  ctx.lineTo(1220, H); ctx.lineTo(60, H); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d4a346';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(295, 520); ctx.lineTo(115, H);
  ctx.moveTo(985, 520); ctx.lineTo(1165, H);
  ctx.stroke();

  // --- FLICKERING CEILING GLOBE LIGHT ---
  const flick = Math.sin(t * 23) * Math.sin(t * 5.7) > -0.78 ? 1 : 0.45;
  ctx.fillStyle = '#3a2d24';
  ctx.fillRect(634, 0, 12, 46);
  ctx.fillStyle = `rgba(255,236,179,${0.9 * flick})`;
  ctx.beginPath();
  ctx.arc(640, 66, 26, 0, Math.PI * 2);
  ctx.fill();
  drawRadialGlow(ctx, 640, 74, 340, `rgba(255,210,120,${0.26 * flick})`);

  // --- DOOR #402 (LEFT — NEIGHBOR PEEPHOLE) ---
  const d1x = 135, d1y = 148, d1w = 215, d1h = 372;
  fillRoundRect(ctx, d1x - 12, d1y - 12, d1w + 24, d1h + 12, 4, '#24140e', '#120a07', 3);
  fillRoundRect(ctx, d1x, d1y, d1w, d1h, 2, '#4d2b1d', '#29150d', 3);
  // Door panels
  fillRoundRect(ctx, d1x + 22, d1y + 30, d1w - 44, 130, 3, '#402317', '#2b160e', 2);
  fillRoundRect(ctx, d1x + 22, d1y + 188, d1w - 44, 152, 3, '#402317', '#2b160e', 2);
  // Brass #402 plate
  fillRoundRect(ctx, d1x + 76, d1y + 52, 64, 28, 4, '#d9ac4c', '#735318', 2);
  ctx.fillStyle = '#241509';
  ctx.font = 'bold 17px serif';
  ctx.textAlign = 'center';
  ctx.fillText('402', d1x + 108, d1y + 72);
  // Sliding Peephole with animated peering Neighbor eye!
  const px = d1x + 108, py = d1y + 116;
  ctx.fillStyle = '#c99b3b';
  ctx.beginPath();
  ctx.arc(px, py, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#120c0a';
  ctx.beginPath();
  ctx.arc(px, py, 13, 0, Math.PI * 2);
  ctx.fill();
  // Peering eye & glass glint inside peephole
  const lookX = Math.sin(t * 1.3) * 3;
  ctx.fillStyle = '#f2ede6';
  ctx.beginPath();
  ctx.ellipse(px, py, 9, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e1917';
  ctx.beginPath();
  ctx.arc(px + lookX, py, 3.2, 0, Math.PI * 2);
  ctx.fill();
  // Brass knob
  ctx.fillStyle = '#e0b24c';
  ctx.beginPath();
  ctx.arc(d1x + d1w - 28, d1y + 210, 10, 0, Math.PI * 2);
  ctx.fill();

  // --- DOOR #404 (CENTER — FLOPPA'S APARTMENT) ---
  const d2x = 515, d2y = 136, d2w = 246, d2h = 384;
  fillRoundRect(ctx, d2x - 14, d2y - 14, d2w + 28, d2h + 14, 4, '#24140e', '#120a07', 3);
  fillRoundRect(ctx, d2x, d2y, d2w, d2h, 2, '#593221', '#2b160d', 3);
  fillRoundRect(ctx, d2x + 26, d2y + 32, d2w - 52, 136, 3, '#4a291b', '#2b160d', 2);
  fillRoundRect(ctx, d2x + 26, d2y + 196, d2w - 52, 156, 3, '#4a291b', '#2b160d', 2);
  // Brass #404 plate
  fillRoundRect(ctx, d2x + 84, d2y + 58, 78, 34, 4, '#f0c154', '#7a5816', 2);
  ctx.fillStyle = '#211307';
  ctx.font = 'bold 21px serif';
  ctx.textAlign = 'center';
  ctx.fillText('404', d2x + 123, d2y + 82);
  // Brass knob
  ctx.fillStyle = '#f0c154';
  ctx.beginPath();
  ctx.arc(d2x + d2w - 30, d2y + 216, 11, 0, Math.PI * 2);
  ctx.fill();

  // Electronic Keypad Lock beside Door #404
  const kx = d2x + d2w + 22, ky = d2y + 178;
  fillRoundRect(ctx, kx, ky, 48, 76, 6, '#232833', '#0e1117', 2);
  fillRoundRect(ctx, kx + 7, ky + 8, 34, 16, 2, flags.door404Open ? '#15472a' : '#3b151a');
  const ledCol = flags.door404Open ? '#4dff88' : '#ff3b5c';
  ctx.fillStyle = ledCol;
  ctx.beginPath();
  ctx.arc(kx + 24, ky + 16, 3.5, 0, Math.PI * 2);
  ctx.fill();
  drawRadialGlow(ctx, kx + 24, ky + 16, 22, flags.door404Open ? 'rgba(77,255,136,0.35)' : 'rgba(255,59,92,0.38)');
  ctx.fillStyle = '#8b95a8';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillRect(kx + 9 + c * 11, ky + 32 + r * 12, 8, 8);
    }
  }

  // Woven Doormat below #404
  ctx.fillStyle = '#8a663e';
  ctx.beginPath();
  ctx.moveTo(d2x + 10, 526); ctx.lineTo(d2x + d2w - 10, 526);
  ctx.lineTo(d2x + d2w + 24, 578); ctx.lineTo(d2x - 24, 578); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#5c4124';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#382412';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('WIPE PAWS', d2x + d2w * 0.5, 558);

  // --- BRASS MAILBOX BANK (Right Wall) ---
  const mbx = 940, mby = 190, mbw = 245, mbh = 195;
  fillRoundRect(ctx, mbx, mby, mbw, mbh, 6, '#382515', '#1c120a', 4);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const bx = mbx + 12 + c * 76;
      const by = mby + 14 + r * 86;
      fillRoundRect(ctx, bx, by, 68, 76, 3, '#c4963b', '#6e4f16', 2);
      ctx.fillStyle = '#241809';
      ctx.fillRect(bx + 12, by + 16, 44, 6);
      ctx.beginPath();
      ctx.arc(bx + 34, by + 48, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Sticking-out envelope in mailbox 404
  ctx.save();
  ctx.translate(mbx + 124, mby + 114);
  ctx.rotate(-0.18);
  fillRoundRect(ctx, 0, 0, 44, 28, 2, '#f5ebd6', '#bfa982', 1.5);
  ctx.restore();

  drawDustMotes(ctx, t, 18, 'rgba(255,220,160,0.55)');
  drawVignette(ctx, 0.56);
}

// SCENE 3: FLOPPA'S LIVING ROOM & COMPUTER DESK
function drawFloppaLiving(ctx, flags, t) {
  // Tawny-gold luxury loft walls
  const wallG = ctx.createLinearGradient(0, 0, 0, 500);
  wallG.addColorStop(0, '#362116');
  wallG.addColorStop(0.55, '#543320');
  wallG.addColorStop(1, '#3b2215');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, W, 500);

  // Warm parquet floor & plush rug
  drawPerspectiveFloor(ctx, 500, H, '#4a2c1a', '#24130a', 14, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = '#7a2b25';
  ctx.beginPath();
  ctx.moveTo(220, 535); ctx.lineTo(1060, 535);
  ctx.lineTo(1160, 685); ctx.lineTo(120, 685); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e0a94c';
  ctx.lineWidth = 4;
  ctx.stroke();

  // --- SUSPICIOUS PHOTOS CORK WALL (Far Left) ---
  fillRoundRect(ctx, 48, 128, 195, 190, 5, '#664329', '#382213', 6);
  const pics = [[66, 146], [148, 152], [86, 224], [156, 232]];
  for (const [px, py] of pics) {
    ctx.fillStyle = '#f2e8d8';
    ctx.fillRect(px, py, 60, 64);
    ctx.fillStyle = '#291f24';
    ctx.fillRect(px + 5, py + 5, 50, 44);
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.arc(px + 30, py + 5, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- GLOWING FLOPPA PC DESK (Left-Center) ---
  fillRoundRect(ctx, 130, 420, 295, 118, 6, '#3d2215', '#1f1009', 3);
  ctx.fillStyle = '#5c3420';
  ctx.fillRect(118, 412, 319, 18);
  // Widescreen monitor
  fillRoundRect(ctx, 185, 300, 195, 108, 8, '#1e2029', '#0e0f14', 3);
  fillRoundRect(ctx, 194, 309, 177, 86, 4, '#14262e');
  ctx.fillStyle = '#ffb84d';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('FLOPPA_OS v4.04', 206, 330);
  ctx.fillStyle = '#66f2ff';
  ctx.font = '11px monospace';
  ctx.fillText('> ENCRYPTED MSG', 206, 350);
  ctx.fillText('> FRIDAY PROTOCOL', 206, 368);
  if (Math.sin(t * 5) > 0) ctx.fillRect(326, 359, 8, 11);
  drawRadialGlow(ctx, 282, 354, 150, 'rgba(255,184,77,0.16)');
  // Keyboard with amber glow
  fillRoundRect(ctx, 210, 416, 138, 14, 3, '#22242e', '#ffb84d', 1);

  // --- FRAMED GOSHA/GREGORY PORTRAIT (SWINGS OPEN WHEN safeOpen) ---
  const gx = 515, gy = 96, gw = 210, gh = 240;
  if (flags.safeOpen) {
    // Revealed recessed steel wall safe
    fillRoundRect(ctx, gx + 12, gy + 16, gw - 24, gh - 32, 6, '#262b33', '#11141a', 4);
    fillRoundRect(ctx, gx + 26, gy + 30, gw - 52, gh - 60, 4, '#14171d', '#3e4654', 2);
    // Glowing golden documents inside safe
    ctx.fillStyle = '#f5c95c';
    ctx.fillRect(gx + 52, gy + 118, 96, 46);
    drawRadialGlow(ctx, gx + gw * 0.5, gy + gh * 0.5, 95, 'rgba(255,210,100,0.28)');
    // Swung-open portrait on left hinge
    ctx.save();
    ctx.translate(gx, gy);
    ctx.transform(0.32, 0.08, 0, 1, -68, 0);
    drawFramedArt(ctx, 0, 0, gw, gh, '#a67929', '#f5d27a', (x, y, w, h) => {
      ctx.fillStyle = '#3b2114';
      ctx.fillRect(x, y, w, h);
      drawCaracalFaceMini(ctx, x + w * 0.5, y + h * 0.54, 58, t);
    });
    ctx.restore();
  } else {
    drawFramedArt(ctx, gx, gy, gw, gh, '#a67929', '#f5d27a', (x, y, w, h) => {
      const bg = ctx.createRadialGradient(x + w * 0.5, y + h * 0.45, 10, x + w * 0.5, y + h * 0.5, w * 0.8);
      bg.addColorStop(0, '#6e4226');
      bg.addColorStop(1, '#26140c');
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, w, h);
      drawCaracalFaceMini(ctx, x + w * 0.5, y + h * 0.56, 62, t);
    });
  }

  // --- LUXURY SOFA WITH CUSHION (Center-Right) ---
  const sx = 475, sy = 415;
  fillRoundRect(ctx, sx, sy, 390, 125, 18, '#7a3f24', '#401e10', 3);
  fillRoundRect(ctx, sx + 28, sy + 52, 334, 62, 12, '#96502e', '#4f2714', 2);
  // Armrests
  fillRoundRect(ctx, sx - 16, sy + 36, 44, 92, 16, '#874627', '#401e10', 2);
  fillRoundRect(ctx, sx + 362, sy + 36, 44, 92, 16, '#874627', '#401e10', 2);
  // Askew golden cushion
  ctx.save();
  ctx.translate(sx + 278, sy + 54);
  ctx.rotate(0.16);
  fillRoundRect(ctx, -38, -32, 76, 64, 14, '#e0a943', '#8c621c', 2);
  ctx.restore();

  // --- OVERSIZED TUFTED-EAR ACCESSORY DISPLAY STAND (Right) ---
  const ex = 945, ey = 325;
  ctx.fillStyle = '#3b2114';
  ctx.fillRect(ex + 22, ey + 92, 16, 105);
  ctx.beginPath();
  ctx.ellipse(ex + 30, ey + 196, 36, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  // Velvet bust
  ctx.fillStyle = '#5c1a2a';
  ctx.beginPath();
  ctx.ellipse(ex + 30, ey + 52, 32, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tufted Caracal Ear Headband on stand!
  ctx.strokeStyle = '#f0c154';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(ex + 30, ey + 42, 30, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#14100e';
  ctx.beginPath();
  ctx.moveTo(ex + 4, ey + 26); ctx.lineTo(ex - 4, ey - 18); ctx.lineTo(ex + 22, ey + 14); ctx.closePath();
  ctx.moveTo(ex + 56, ey + 26); ctx.lineTo(ex + 64, ey - 18); ctx.lineTo(ex + 38, ey + 14); ctx.closePath();
  ctx.fill();

  // --- SECRET DOOR OUTLINE (Far Right Wall) ---
  const sdx = 1070, sdy = 155, sdw = 162, sdh = 345;
  if (flags.secretRoomOpen) {
    fillRoundRect(ctx, sdx, sdy, sdw, sdh, 4, '#1a0f08', '#f0b84c', 3);
    drawRadialGlow(ctx, sdx + sdw * 0.5, sdy + sdh * 0.5, 160, 'rgba(255,184,77,0.45)');
    ctx.fillStyle = '#ffd680';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SECRET VAULT', sdx + sdw * 0.5, sdy + 170);
  } else {
    ctx.strokeStyle = 'rgba(240,184,76,0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(sdx, sdy, sdw, sdh);
    ctx.setLineDash([]);
    // Bookshelf disguise
    fillRoundRect(ctx, sdx + 8, sdy + 12, sdw - 16, sdh - 24, 3, '#3b2215', '#21110a', 2);
    for (let r = 0; r < 4; r++) {
      const by = sdy + 78 + r * 72;
      ctx.fillStyle = '#24130a';
      ctx.fillRect(sdx + 14, by, sdw - 28, 8);
      const bookCols = ['#8c2b2b', '#2b5944', '#c99332', '#324873', '#6b2d5c'];
      for (let b = 0; b < 6; b++) {
        ctx.fillStyle = bookCols[(r + b) % bookCols.length];
        ctx.fillRect(sdx + 20 + b * 20, by - 44 + (b % 2) * 6, 16, 44 - (b % 2) * 6);
      }
    }
  }

  drawDustMotes(ctx, t, 20, 'rgba(255,214,140,0.55)');
  drawVignette(ctx, 0.52);
}

// SCENE 4: FLOPPA'S KITCHEN
function drawFloppaKitchen(ctx, flags, t) {
  // Warm subway-tile kitchen wall
  ctx.fillStyle = '#38302b';
  ctx.fillRect(0, 0, W, 505);
  ctx.strokeStyle = 'rgba(255,240,220,0.08)';
  ctx.lineWidth = 1;
  for (let ty = 24; ty < 505; ty += 28) {
    ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(W, ty); ctx.stroke();
  }

  // Checkered perspective floor
  ctx.save();
  ctx.fillStyle = '#1f1c1a';
  ctx.fillRect(0, 505, W, H - 505);
  const rows = 7, cols = 14;
  for (let r = 0; r < rows; r++) {
    const p0 = Math.pow(r / rows, 1.35);
    const p1 = Math.pow((r + 1) / rows, 1.35);
    const y0 = 505 + p0 * (H - 505);
    const y1 = 505 + p1 * (H - 505);
    for (let c = -2; c < cols + 2; c++) {
      const f0 = (c / cols - 0.5);
      const f1 = ((c + 1) / cols - 0.5);
      const x00 = W * 0.5 + f0 * W * (0.95 + p0 * 0.55);
      const x10 = W * 0.5 + f1 * W * (0.95 + p0 * 0.55);
      const x11 = W * 0.5 + f1 * W * (0.95 + p1 * 0.55);
      const x01 = W * 0.5 + f0 * W * (0.95 + p1 * 0.55);
      ctx.fillStyle = (r + c) % 2 === 0 ? '#d9cdb8' : '#242126';
      ctx.beginPath();
      ctx.moveTo(x00, y0); ctx.lineTo(x10, y0); ctx.lineTo(x11, y1); ctx.lineTo(x01, y1);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // Warm pendant lamps
  for (const lx of [560, 820]) {
    ctx.strokeStyle = '#1f1a18'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, 86); ctx.stroke();
    ctx.fillStyle = '#c9933b';
    ctx.beginPath(); ctx.arc(lx, 96, 26, Math.PI, Math.PI * 2); ctx.fill();
    drawRadialGlow(ctx, lx, 118, 220, 'rgba(255,214,135,0.22)');
  }

  // --- ICONIC OVERSIZED CHROME FLOPPA'S REFRIGERATOR (Left) ---
  const rx = 95, ry = 105, rw = 265, rh = 425;
  if (flags.fridgeOpen) {
    // Open glowing icy interior
    fillRoundRect(ctx, rx, ry, rw, rh, 14, '#1b3547', '#9eb4c4', 4);
    drawRadialGlow(ctx, rx + rw * 0.5, ry + rh * 0.45, 220, 'rgba(130,230,255,0.45)');
    for (let s = 1; s <= 3; s++) {
      ctx.fillStyle = 'rgba(220,245,255,0.45)';
      ctx.fillRect(rx + 14, ry + s * 96, rw - 28, 7);
    }
    // Chilled bottles & shrimp tray inside
    fillRoundRect(ctx, rx + 36, ry + 130, 32, 60, 6, '#5cf2a7');
    fillRoundRect(ctx, rx + 82, ry + 138, 28, 52, 5, '#ff9c66');
    fillRoundRect(ctx, rx + 140, ry + 245, 86, 36, 6, '#f2d9b8');
    // Swung door to the left
    fillRoundRect(ctx, rx - 78, ry + 8, 82, rh - 16, 10, '#8e9ba6', '#4a545c', 3);
  } else {
    const chrome = ctx.createLinearGradient(rx, ry, rx + rw, ry);
    chrome.addColorStop(0, '#8d99a3');
    chrome.addColorStop(0.28, '#dce6ed');
    chrome.addColorStop(0.55, '#a8b5bf');
    chrome.addColorStop(0.85, '#cfdbe3');
    chrome.addColorStop(1, '#79858f');
    fillRoundRect(ctx, rx, ry, rw, rh, 16, chrome, '#49535c', 4);
    // Freezer divider
    ctx.strokeStyle = '#535e69'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(rx + 6, ry + 150); ctx.lineTo(rx + rw - 6, ry + 150); ctx.stroke();
    // Chunky chrome handles
    fillRoundRect(ctx, rx + rw - 32, ry + 48, 12, 76, 5, '#5b6670', '#eef5fa', 1.5);
    fillRoundRect(ctx, rx + rw - 32, ry + 186, 12, 128, 5, '#5b6670', '#eef5fa', 1.5);
    // Colorful magnets & sticky notes
    fillRoundRect(ctx, rx + 32, ry + 36, 98, 34, 4, '#f5c542', '#8c6314', 1.5);
    ctx.fillStyle = '#291a08';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FLOPPA FRI', rx + 81, ry + 57);
    // Sticky notes
    const notes = [
      [rx + 42, ry + 190, '#fff275', 'BUY SHRIMP'],
      [rx + 128, ry + 216, '#ff9ebb', 'NO BINGUS'],
      [rx + 56, ry + 286, '#90f1ef', '404 FUEL']
    ];
    for (const [nx, ny, col, txt] of notes) {
      fillRoundRect(ctx, nx, ny, 76, 62, 2, col, 'rgba(0,0,0,0.18)', 1);
      ctx.fillStyle = '#26201c';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(txt, nx + 38, ny + 34);
    }
  }

  // --- KITCHEN COUNTERTOP (Center) ---
  fillRoundRect(ctx, 415, 365, 520, 155, 6, '#4a2f22', '#261710', 3);
  ctx.fillStyle = '#e6dfd5';
  ctx.fillRect(405, 352, 540, 20);

  // Glowing Mysterious "FLOPPA FUEL" Drink Bottle
  const bx = 525, by = 278;
  drawRadialGlow(ctx, bx + 20, by + 40, 62 + Math.sin(t * 3.2) * 8, 'rgba(92,255,156,0.42)');
  fillRoundRect(ctx, bx + 11, by - 10, 18, 16, 3, '#f0c14b', '#594210', 1.5);
  fillRoundRect(ctx, bx, by + 6, 40, 68, 10, '#38e884', '#16703d', 2);
  fillRoundRect(ctx, bx + 4, by + 26, 32, 24, 3, '#fff6d6');
  ctx.fillStyle = '#174a2b';
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('FLOPPA', bx + 20, by + 36);
  ctx.fillText('FUEL', bx + 20, by + 46);

  // Sleek Blender
  const blx = 675, bly = 248;
  fillRoundRect(ctx, blx + 4, bly + 76, 56, 30, 6, '#363b45', '#181a21', 2);
  ctx.fillStyle = 'rgba(220,242,255,0.36)';
  ctx.strokeStyle = '#b8ccd9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(blx + 12, bly + 76); ctx.lineTo(blx + 4, bly + 8);
  ctx.lineTo(blx + 60, bly + 8); ctx.lineTo(blx + 52, bly + 76); ctx.closePath();
  ctx.fill(); ctx.stroke();
  // Smoothie residue
  ctx.fillStyle = '#ff8a5c';
  ctx.fillRect(blx + 12, bly + 48, 40, 26);
  fillRoundRect(ctx, blx + 2, bly, 60, 10, 4, '#242730');

  // Torn Receipt Scraps on counter
  ctx.fillStyle = '#f7f2e8';
  for (const [rx2, ry2, rot] of [[810, 344, -0.15], [848, 348, 0.22], [872, 340, -0.08]]) {
    ctx.save();
    ctx.translate(rx2, ry2);
    ctx.rotate(rot);
    ctx.fillRect(-14, -10, 28, 20);
    ctx.fillStyle = '#7a7267';
    ctx.fillRect(-10, -4, 18, 2);
    ctx.fillRect(-10, 2, 14, 2);
    ctx.restore();
    ctx.fillStyle = '#f7f2e8';
  }

  // --- PANTRY CABINET (Right) ---
  fillRoundRect(ctx, 985, 130, 215, 390, 6, '#593824', '#2e1b10', 4);
  fillRoundRect(ctx, 1002, 150, 86, 350, 3, '#6b442d', '#362013', 2);
  fillRoundRect(ctx, 1098, 150, 86, 350, 3, '#6b442d', '#362013', 2);
  ctx.fillStyle = '#e0b24c';
  ctx.beginPath();
  ctx.arc(1078, 325, 6, 0, Math.PI * 2);
  ctx.arc(1108, 325, 6, 0, Math.PI * 2);
  ctx.fill();

  drawVignette(ctx, 0.48);
}

// SCENE 5: FLOPPA'S BATHROOM
function drawFloppaBath(ctx, flags, t) {
  // Retro-luxury seafoam-teal tiled wall
  const wallG = ctx.createLinearGradient(0, 0, 0, 510);
  wallG.addColorStop(0, '#18383d');
  wallG.addColorStop(0.55, '#255259');
  wallG.addColorStop(1, '#1a3b40');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, W, 510);

  // Ceramic tile grid
  ctx.strokeStyle = 'rgba(210,255,255,0.1)';
  ctx.lineWidth = 1.2;
  for (let gx = 0; gx < W; gx += 48) {
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, 510); ctx.stroke();
  }
  for (let gy = 0; gy < 510; gy += 48) {
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
  }

  // Mosaic bathroom floor
  drawPerspectiveFloor(ctx, 510, H, '#2e4547', '#172629', 16, 'rgba(255,255,255,0.08)');

  // --- PLUSH BATHROBE ON HOOK (Far Left) ---
  ctx.fillStyle = '#d9ac4c';
  ctx.beginPath(); ctx.arc(105, 190, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7d2238';
  ctx.beginPath();
  ctx.moveTo(105, 198); ctx.lineTo(68, 252); ctx.lineTo(64, 445);
  ctx.lineTo(148, 445); ctx.lineTo(142, 252); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e0b24c'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(105, 206); ctx.lineTo(105, 442); ctx.stroke();

  // --- FOGGY MIRROR CABINET WITH HIDDEN CIPHER GLOW (Left-Center) ---
  const mx = 225, my = 110, mw = 215, mh = 235;
  fillRoundRect(ctx, mx - 10, my - 10, mw + 20, mh + 20, 10, '#c99b3b', '#6b4e16', 3);
  const mirG = ctx.createLinearGradient(mx, my, mx + mw, my + mh);
  mirG.addColorStop(0, '#8fb8bf');
  mirG.addColorStop(0.5, '#b8d9de');
  mirG.addColorStop(1, '#79a1a8');
  fillRoundRect(ctx, mx, my, mw, mh, 6, mirG);
  // Fog condensation layer
  ctx.fillStyle = 'rgba(235,250,255,0.42)';
  ctx.fillRect(mx, my, mw, mh);
  // Hidden cipher glow through steam!
  const cipherAlpha = (flags.mirrorSteamed || flags.mirrorCipherFound)
    ? 0.85
    : 0.25 + 0.2 * Math.sin(t * 2.2);
  ctx.save();
  ctx.globalAlpha = cipherAlpha;
  ctx.fillStyle = '#38f2ff';
  ctx.shadowColor = '#38f2ff';
  ctx.shadowBlur = 14;
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('1 · 2 · 2 · 1', mx + mw * 0.5, my + 115);
  ctx.font = 'bold 14px monospace';
  ctx.fillText('FLOPPA FRIDAY', mx + mw * 0.5, my + 152);
  ctx.restore();
  // Pedestal sink below mirror
  fillRoundRect(ctx, mx + 36, 390, 144, 34, 14, '#e8f0f2', '#9fb5ba', 2);
  fillRoundRect(ctx, mx + 86, 424, 44, 106, 6, '#dce6e8', '#9fb5ba', 2);

  // --- ICONIC CLAWFOOT BATHTUB WITH STEAM & RUBBER DUCK (Center-Right) ---
  const tx = 560, ty = 328, tw = 560, th = 195;
  // Brass shower curtain ring overhead
  ctx.strokeStyle = '#d9ac4c'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(tx + tw * 0.5, 128, 220, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Warm foamy water surface
  ctx.fillStyle = '#8ee3ed';
  ctx.beginPath();
  ctx.ellipse(tx + tw * 0.5, ty + 18, tw * 0.45, 24, 0, 0, Math.PI * 2);
  ctx.fill();
  // Bobbing Yellow Rubber Duck!
  const duckY = ty + 8 + Math.sin(t * 2.8) * 3.5;
  ctx.save();
  ctx.translate(tx + 245, duckY);
  ctx.fillStyle = '#ffe14d';
  ctx.beginPath(); ctx.ellipse(0, 8, 22, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(12, -8, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff7b29';
  ctx.beginPath(); ctx.moveTo(22, -9); ctx.lineTo(34, -5); ctx.lineTo(22, -2); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#171412';
  ctx.beginPath(); ctx.arc(16, -11, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Porcelain tub body
  const tubG = ctx.createLinearGradient(tx, ty, tx, ty + th);
  tubG.addColorStop(0, '#f5fafb');
  tubG.addColorStop(0.6, '#d9e6e8');
  tubG.addColorStop(1, '#aebfc4');
  ctx.fillStyle = tubG;
  ctx.beginPath();
  ctx.moveTo(tx, ty + 14);
  ctx.quadraticCurveTo(tx + 12, ty + th, tx + 96, ty + th);
  ctx.lineTo(tx + tw - 96, ty + th);
  ctx.quadraticCurveTo(tx + tw - 12, ty + th, tx + tw, ty + 14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8ca2a8'; ctx.lineWidth = 3; ctx.stroke();
  // Rolled porcelain rim
  fillRoundRect(ctx, tx - 14, ty + 4, tw + 28, 22, 11, '#ffffff', '#9eb4ba', 2);
  // Gilded lion-paw clawfeet
  for (const fx of [tx + 82, tx + tw - 110]) {
    fillRoundRect(ctx, fx, ty + th - 6, 36, 26, 8, '#d9ac4c', '#7a5816', 2);
  }
  // Brass faucet
  ctx.strokeStyle = '#d9ac4c'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tx + tw - 28, ty + 10); ctx.lineTo(tx + tw - 28, ty - 34); ctx.lineTo(tx + tw - 56, ty - 26);
  ctx.stroke();

  // Animated steam wisps & floating soap bubbles
  drawSteamWisps(ctx, tx + tw * 0.5, ty - 10, 320, 175, t, 8, 'rgba(255,255,255,0.24)');
  for (let i = 0; i < 10; i++) {
    const p = (t * (0.22 + (i % 3) * 0.08) + i * 0.13) % 1;
    const bx = tx + 110 + hash01(i * 6.7) * 340 + Math.sin(t * 2 + i) * 12;
    const by = ty - p * 180;
    const br = 5 + (i % 4) * 3;
    ctx.strokeStyle = `rgba(210,250,255,${(1 - p) * 0.65})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.stroke();
  }

  // --- FLOOR DRAIN & TINY HAIRLESS-CAT PAWPRINT (Foreground) ---
  const drx = 460, dry = 612;
  ctx.fillStyle = '#738285';
  ctx.beginPath(); ctx.ellipse(drx, dry, 26, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#243033'; ctx.lineWidth = 2;
  for (let i = -14; i <= 14; i += 7) {
    ctx.beginPath(); ctx.moveTo(drx + i, dry - 7); ctx.lineTo(drx + i, dry + 7); ctx.stroke();
  }
  // Distinct tiny hairless-cat Sphynx pawprint beside drain!
  const ppx = drx + 56, ppy = dry + 8;
  ctx.fillStyle = 'rgba(245,165,180,0.78)';
  ctx.beginPath(); ctx.ellipse(ppx, ppy, 9, 6, 0.2, 0, Math.PI * 2); ctx.fill();
  for (const [ox, oy] of [[-10, -8], [-3, -11], [5, -10], [11, -5]]) {
    ctx.beginPath(); ctx.arc(ppx + ox, ppy + oy, 3.2, 0, Math.PI * 2); ctx.fill();
  }

  drawVignette(ctx, 0.48);
}

// SCENE 6: FLOPPA'S SECRET STORAGE ROOM
function drawFloppaSecret(ctx, flags, t) {
  // Warm amber hidden vault alcove
  const wallG = ctx.createRadialGradient(W * 0.5, 190, 40, W * 0.5, 360, 740);
  wallG.addColorStop(0, '#593718');
  wallG.addColorStop(0.55, '#2e1b0d');
  wallG.addColorStop(1, '#120a05');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, W, 520);
  drawPerspectiveFloor(ctx, 520, H, '#2e1c0e', '#140b05', 10, 'rgba(0,0,0,0.4)');

  // Hanging Edison bulb
  ctx.strokeStyle = '#1c140e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(640, 0); ctx.lineTo(640, 82); ctx.stroke();
  ctx.fillStyle = '#ffe082';
  ctx.beginPath(); ctx.arc(640, 96, 14, 0, Math.PI * 2); ctx.fill();
  drawRadialGlow(ctx, 640, 96, 310, 'rgba(255,196,92,0.28)');

  // --- LEFT SHELVING WITH UV BLACKLIGHT ---
  fillRoundRect(ctx, 75, 140, 260, 385, 6, '#382214', '#1f120a', 4);
  for (let s = 0; s < 3; s++) {
    ctx.fillStyle = '#24140b';
    ctx.fillRect(85, 240 + s * 100, 240, 12);
  }
  // UV Blacklight flashlight emitting violet glow
  drawRadialGlow(ctx, 205, 214, 95, 'rgba(170,80,255,0.48)');
  fillRoundRect(ctx, 145, 204, 88, 22, 6, '#232030', '#b56eff', 2);
  ctx.fillStyle = '#d9a6ff';
  ctx.fillRect(228, 206, 8, 18);
  // Archive boxes & golden statuette
  fillRoundRect(ctx, 110, 294, 92, 46, 3, '#6e5232', '#3d2c19', 2);
  fillRoundRect(ctx, 216, 286, 82, 54, 3, '#4f3b26', '#2e2114', 2);

  // --- FLOPPA FRIDAY GOLDEN CALENDAR MANIFESTO (Center-Left Wall) ---
  drawFramedArt(ctx, 415, 118, 215, 240, '#b58428', '#ffe082', (x, y, w, h) => {
    ctx.fillStyle = '#f7e9c6';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#b52a2a';
    ctx.fillRect(x, y, w, 40);
    ctx.fillStyle = '#fff5d6';
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FLOPPA FRIDAY', x + w * 0.5, y + 25);
    // Calendar grid with circled Friday
    ctx.strokeStyle = '#c4b08b';
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) {
        ctx.strokeRect(x + 12 + c * 34, y + 54 + r * 36, 30, 30);
      }
    }
    ctx.strokeStyle = '#e62e3d'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x + 163, y + 141, 16, 0, Math.PI * 2);
    ctx.stroke();
  });

  // --- TUNNEL BLUEPRINT MAP (Center-Right Wall) ---
  const bpx = 670, bpy = 132, bpw = 240, bph = 185;
  fillRoundRect(ctx, bpx, bpy, bpw, bph, 4, '#133252', '#d9e8f5', 3);
  ctx.strokeStyle = 'rgba(110,220,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(bpx + 18, bpy + 24, bpw - 36, bph - 48);
  ctx.beginPath();
  ctx.moveTo(bpx + 34, bpy + 135); ctx.lineTo(bpx + 110, bpy + 135);
  ctx.lineTo(bpx + 110, bpy + 74); ctx.lineTo(bpx + 195, bpy + 74);
  ctx.stroke();
  ctx.fillStyle = '#7be8ff';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SEWER -> SANCTUM', bpx + bpw * 0.5, bpy + 166);

  // --- OVERSIZED CARACAL EAR CROWN ON VELVET PEDESTAL (Center) ---
  const cx = 560, cy = 415;
  fillRoundRect(ctx, cx, cy + 48, 155, 130, 6, '#3d2214', '#c99332', 2);
  ctx.fillStyle = '#6b1426';
  ctx.fillRect(cx + 8, cy + 40, 139, 16);
  // Golden Caracal Ear Crown!
  drawRadialGlow(ctx, cx + 77, cy + 12, 78, 'rgba(255,215,90,0.34)');
  ctx.fillStyle = '#f5c542';
  ctx.strokeStyle = '#fff0a6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx + 28, cy + 38);
  ctx.lineTo(cx + 32, cy - 26); // Left caracal ear spire
  ctx.lineTo(cx + 62, cy + 16);
  ctx.lineTo(cx + 77, cy - 8);
  ctx.lineTo(cx + 92, cy + 16);
  ctx.lineTo(cx + 122, cy - 26); // Right caracal ear spire
  ctx.lineTo(cx + 126, cy + 38);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // --- WORKBENCH WITH GLOWING ENCRYPTED USB DRIVE (Right) ---
  fillRoundRect(ctx, 940, 395, 255, 135, 6, '#3d2618', '#1f120b', 3);
  ctx.fillStyle = '#5c3a25';
  ctx.fillRect(928, 385, 279, 16);
  // Encrypted USB drive with pulsing cyan LED
  const ux = 1045, uy = 368;
  drawRadialGlow(ctx, ux + 24, uy + 8, 52 + Math.sin(t * 4.5) * 8, 'rgba(0,240,255,0.45)');
  fillRoundRect(ctx, ux, uy, 46, 18, 4, '#1b202b', '#00f0ff', 1.8);
  ctx.fillStyle = '#b5c2cc';
  ctx.fillRect(ux + 46, uy + 3, 14, 12);
  ctx.fillStyle = '#00f0ff';
  ctx.beginPath(); ctx.arc(ux + 16, uy + 9, 3.5, 0, Math.PI * 2); ctx.fill();

  drawDustMotes(ctx, t, 28, 'rgba(255,214,120,0.72)');
  drawVignette(ctx, 0.58);
}

// SCENE 7: BINGUS'S HIDEOUT — THE HAIRLESS LOUNGE
function drawBingusHideout(ctx, flags, t) {
  // Velvet magenta/plum noir salon
  const wallG = ctx.createLinearGradient(0, 0, 0, 505);
  wallG.addColorStop(0, '#260b24');
  wallG.addColorStop(0.55, '#471540');
  wallG.addColorStop(1, '#260a21');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, W, 505);

  // Draped velvet curtains on edges
  for (const cx of [0, W - 110]) {
    ctx.fillStyle = '#5e1446';
    ctx.fillRect(cx, 0, 110, 520);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let i = 0; i < 4; i++) ctx.fillRect(cx + i * 28, 0, 10, 520);
  }

  // Polished dark marble floor
  drawPerspectiveFloor(ctx, 505, H, '#240f26', '#100612', 12, 'rgba(255,140,220,0.12)');

  // --- WALL OF SUSPICIOUS FLOPPA-VS-BINGUS RIVALRY PHOTOS (Center Wall) ---
  const rx = 385, ry = 88, rw = 440, rh = 205;
  fillRoundRect(ctx, rx, ry, rw, rh, 6, '#2b0d26', '#d49b42', 3);
  const rivals = [
    [rx + 28, ry + 24, 'FLOPPA'],
    [rx + 172, ry + 24, 'VS'],
    [rx + 314, ry + 24, 'BINGUS']
  ];
  for (const [px, py, lbl] of rivals) {
    fillRoundRect(ctx, px, py, 98, 128, 3, '#f2e4e8', '#8f5d72', 2);
    ctx.fillStyle = '#291524';
    ctx.fillRect(px + 8, py + 8, 82, 92);
    ctx.fillStyle = '#471535';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(lbl, px + 49, py + 118);
  }
  // Dramatic red X over Floppa photo
  ctx.strokeStyle = '#ff2a55'; ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(rx + 40, ry + 36); ctx.lineTo(rx + 112, ry + 118);
  ctx.moveTo(rx + 112, ry + 36); ctx.lineTo(rx + 40, ry + 118);
  ctx.stroke();

  // --- NEON SIGN & ESPRESSO BAR (Far Right) ---
  drawNeonText(ctx, 'HAIRLESS', 1055, 138, 28, '#ff52c2', t, 3);
  drawNeonText(ctx, 'LOUNGE', 1055, 174, 24, '#b56eff', t, 7);
  // Espresso counter
  fillRoundRect(ctx, 945, 368, 250, 155, 6, '#361330', '#d49b42', 2);
  ctx.fillStyle = '#1f0c1c';
  ctx.fillRect(935, 358, 270, 16);
  // Chrome espresso machine
  fillRoundRect(ctx, 1010, 278, 92, 80, 8, '#c7d2db', '#525d66', 2);
  ctx.fillStyle = '#242930';
  ctx.fillRect(1024, 316, 64, 36);
  drawSteamWisps(ctx, 1056, 272, 22, 48, t, 4, 'rgba(255,220,245,0.28)');

  // --- SPHYNX STEVE STANDING GUARD (Left) ---
  drawInSceneSphynxSteve(ctx, 245, 375, 1.15, t);

  // --- LOCKED VELVET DIARY ON SIDE TABLE (Center-Left) ---
  ctx.fillStyle = '#c99738';
  ctx.fillRect(428, 438, 12, 92);
  ctx.beginPath(); ctx.ellipse(434, 436, 56, 14, 0, 0, Math.PI * 2); ctx.fill();
  // Velvet diary with gold clasp
  fillRoundRect(ctx, 402, 412, 64, 24, 4, '#7a1252', '#f5c542', 2);
  ctx.fillStyle = '#f5c542';
  ctx.fillRect(429, 418, 10, 12);

  // --- VELVET CHAISE LOUNGE + ANIMATED BINGUS (Center-Right) ---
  const chx = 560, chy = 408;
  fillRoundRect(ctx, chx, chy + 42, 315, 76, 20, '#8a1c64', '#f0b84c', 3);
  // Chaise backrest curve
  ctx.fillStyle = '#9e2273';
  ctx.beginPath();
  ctx.ellipse(chx + 48, chy + 28, 52, 56, -0.25, 0, Math.PI * 2);
  ctx.fill();
  // Gilded legs
  ctx.fillStyle = '#e0b24c';
  ctx.fillRect(chx + 26, chy + 116, 12, 26);
  ctx.fillRect(chx + 272, chy + 116, 12, 26);

  // Bingus reclining on chaise!
  drawInSceneBingus(ctx, chx + 135, chy + 12, 1.18, t);

  drawRadialGlow(ctx, 680, 320, 340, 'rgba(255,92,196,0.14)');
  drawDustMotes(ctx, t, 20, 'rgba(255,180,235,0.52)');
  drawVignette(ctx, 0.56);
}

// SCENE 8: TIM CHEESE'S LABORATORY — CHEDDAR TECH
function drawCheeseLab(ctx, flags, t) {
  // Amber/teal cyber-noir lab walls
  const wallG = ctx.createLinearGradient(0, 0, 0, 505);
  wallG.addColorStop(0, '#0d1a24');
  wallG.addColorStop(0.55, '#132a36');
  wallG.addColorStop(1, '#1a2026');
  ctx.fillStyle = wallG;
  ctx.fillRect(0, 0, W, 505);

  // Tech wall paneling & glowing amber ceiling strips
  ctx.strokeStyle = 'rgba(56,232,255,0.12)';
  ctx.lineWidth = 1.5;
  for (let gx = 80; gx < W; gx += 160) {
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, 505); ctx.stroke();
  }
  fillRoundRect(ctx, 180, 26, 360, 12, 6, '#f5c542');
  fillRoundRect(ctx, 740, 26, 360, 12, 6, '#38e8ff');
  drawRadialGlow(ctx, 360, 40, 220, 'rgba(245,197,66,0.18)');
  drawRadialGlow(ctx, 920, 40, 220, 'rgba(56,232,255,0.18)');

  // Steel grating floor
  drawPerspectiveFloor(ctx, 505, H, '#1b262e', '#0c1217', 16, 'rgba(56,232,255,0.14)');

  // --- STACKED GIANT CHEESE-WHEEL SERVERS (Far Left) ---
  for (let i = 0; i < 3; i++) {
    const cy = 418 - i * 86;
    fillRoundRect(ctx, 56, cy, 175, 76, 12, '#e6b02e', '#8c6210', 3);
    // Swiss cheese holes
    ctx.fillStyle = '#b58014';
    ctx.beginPath();
    ctx.arc(92, cy + 28, 10, 0, Math.PI * 2);
    ctx.arc(148, cy + 48, 13, 0, Math.PI * 2);
    ctx.arc(198, cy + 24, 8, 0, Math.PI * 2);
    ctx.fill();
    // Blinking server LEDs embedded in cheese!
    for (let l = 0; l < 4; l++) {
      const on = Math.sin(t * (4 + l) + i * 2) > 0;
      ctx.fillStyle = on ? (l % 2 === 0 ? '#38f2ff' : '#ff4d6d') : '#1c262e';
      ctx.fillRect(72 + l * 18, cy + 56, 10, 6);
    }
  }
  // Shredded document bin
  fillRoundRect(ctx, 252, 428, 86, 98, 6, '#323c47', '#1a2026', 2);
  ctx.fillStyle = '#f2ede4';
  for (let s = 0; s < 9; s++) {
    ctx.fillRect(262 + s * 7.5, 410 + (s % 3) * 4, 4, 22);
  }

  // --- TIM CHEESE AT MULTI-MONITOR TERMINAL (Left-Center) ---
  drawInSceneTimCheese(ctx, 470, 322, 1.05, t);
  // Curved cyber console desk
  fillRoundRect(ctx, 355, 395, 285, 135, 10, '#222b36', '#38e8ff', 2);
  // Three glowing monitors
  const mons = [[365, 290, 82, 64], [456, 278, 96, 72], [560, 290, 82, 64]];
  for (let i = 0; i < mons.length; i++) {
    const [mx, my, mw, mh] = mons[i];
    fillRoundRect(ctx, mx, my, mw, mh, 5, '#0b1b24', '#38e8ff', 2);
    ctx.strokeStyle = i === 1 ? '#f5c542' : '#38f2ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let x = 8; x < mw - 8; x += 6) {
      const yy = my + mh * 0.5 + Math.sin(t * 4.5 + x * 0.25 + i) * 12;
      if (x === 8) ctx.moveTo(mx + x, yy); else ctx.lineTo(mx + x, yy);
    }
    ctx.stroke();
  }

  // --- HEAVY STEEL COMBINATION VAULT (Back-Right) ---
  const vx = 780, vy = 152, vw = 255, vh = 345;
  fillRoundRect(ctx, vx, vy, vw, vh, 12, '#3a444f', '#1d242b', 5);
  fillRoundRect(ctx, vx + 18, vy + 18, vw - 36, vh - 36, 8, '#4a5663', '#272f38', 3);
  // Vault wheel
  const vcx = vx + vw * 0.5, vcy = vy + vh * 0.48;
  ctx.strokeStyle = '#c4cfd9'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(vcx, vcy, 44, 0, Math.PI * 2); ctx.stroke();
  for (let a = 0; a < 4; a++) {
    const ang = a * Math.PI * 0.5 + 0.35;
    ctx.beginPath();
    ctx.moveTo(vcx + Math.cos(ang) * 44, vcy + Math.sin(ang) * 44);
    ctx.lineTo(vcx - Math.cos(ang) * 44, vcy - Math.sin(ang) * 44);
    ctx.stroke();
  }
  ctx.fillStyle = '#f5c542';
  ctx.beginPath(); ctx.arc(vcx, vcy, 12, 0, Math.PI * 2); ctx.fill();

  // --- PULSING RED SECURITY LASER GRID (OFF WHEN labLaserOff) ---
  const lx1 = 720, lx2 = 1075;
  // Emitter posts
  ctx.fillStyle = '#252c36';
  ctx.fillRect(lx1 - 8, 130, 16, 385);
  ctx.fillRect(lx2 - 8, 130, 16, 385);
  for (let i = 0; i < 6; i++) {
    const ly = 165 + i * 58;
    ctx.fillStyle = flags.labLaserOff ? '#38ff88' : '#ff2a4b';
    ctx.beginPath();
    ctx.arc(lx1, ly, 4, 0, Math.PI * 2);
    ctx.arc(lx2, ly, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!flags.labLaserOff) {
    const pulse = 0.72 + 0.28 * Math.sin(t * 7.5);
    ctx.save();
    ctx.strokeStyle = `rgba(255,36,68,${pulse.toFixed(2)})`;
    ctx.shadowColor = '#ff1a40';
    ctx.shadowBlur = 16;
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const ly = 165 + i * 58;
      ctx.beginPath(); ctx.moveTo(lx1, ly); ctx.lineTo(lx2, ly); ctx.stroke();
    }
    // Cross lasers
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx1, 165); ctx.lineTo(lx2, 455);
    ctx.moveTo(lx1, 455); ctx.lineTo(lx2, 165);
    ctx.stroke();
    ctx.restore();
  }

  // --- CALLER-ID SPOOFER RIG (Foreground Right) ---
  const spx = 1040, spy = 415;
  fillRoundRect(ctx, spx, spy, 195, 132, 8, '#1e2733', '#f5c542', 2);
  fillRoundRect(ctx, spx + 14, spy + 16, 167, 56, 4, '#091821');
  ctx.fillStyle = '#ff6ec7';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SPOOF: JOHN PORK', spx + 97, spy + 38);
  ctx.fillStyle = '#38f2ff';
  ctx.fillText('SIGNAL ACTIVE', spx + 97, spy + 58);
  // Knobs & patch cables
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = '#d9a72e';
    ctx.beginPath(); ctx.arc(spx + 34 + k * 42, spy + 98, 10, 0, Math.PI * 2); ctx.fill();
  }

  drawVignette(ctx, 0.54);
}

// SCENE 9: NEON BACK-ALLEY & UNDERGROUND ENTRANCE
function drawUndergroundEntry(ctx, flags, t) {
  // Midnight storm sky
  const skyG = ctx.createLinearGradient(0, 0, 0, 260);
  skyG.addColorStop(0, '#070a17');
  skyG.addColorStop(1, '#18223d');
  ctx.fillStyle = skyG;
  ctx.fillRect(0, 0, W, 260);

  // Dark brick alley walls
  ctx.fillStyle = '#241a21';
  ctx.fillRect(0, 110, W, 415);
  ctx.strokeStyle = 'rgba(0,0,0,0.36)';
  ctx.lineWidth = 1.5;
  for (let by = 120; by < 520; by += 24) {
    ctx.beginPath(); ctx.moveTo(0, by); ctx.lineTo(W, by); ctx.stroke();
    const off = (by / 24) % 2 === 0 ? 0 : 28;
    for (let bx = off; bx < W; bx += 56) {
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + 24); ctx.stroke();
    }
  }

  // Wet cobblestone alley floor
  drawPerspectiveFloor(ctx, 520, H, '#1b1e29', '#0d1017', 16, 'rgba(130,180,255,0.12)');

  // --- NEON "FLOPPA FRIDAY" GRAFFITI (Left Brick Wall) ---
  drawRadialGlow(ctx, 255, 255, 190, 'rgba(255,77,166,0.22)');
  ctx.save();
  ctx.translate(255, 245);
  ctx.rotate(-0.07);
  drawNeonText(ctx, 'FLOPPA', 0, -24, 46, '#ff4da6', t, 4);
  drawNeonText(ctx, 'FRIDAY', 8, 26, 44, '#38f2ff', t, 9);
  ctx.restore();

  // --- VINTAGE STREETLAMP & SUSPICIOUS MEME HISTORIAN (Left-Center) ---
  ctx.fillStyle = '#242933';
  ctx.fillRect(468, 72, 14, 455);
  ctx.fillRect(442, 68, 66, 12);
  ctx.fillStyle = '#ffe599';
  ctx.beginPath(); ctx.arc(475, 96, 18, 0, Math.PI * 2); ctx.fill();
  // Lamp light cone
  const cone = ctx.createLinearGradient(475, 96, 475, 560);
  cone.addColorStop(0, 'rgba(255,220,130,0.34)');
  cone.addColorStop(1, 'rgba(255,220,130,0)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(458, 96); ctx.lineTo(492, 96); ctx.lineTo(630, 560); ctx.lineTo(320, 560); ctx.closePath();
  ctx.fill();

  drawInSceneHistorian(ctx, 535, 388, 1.12, t);

  // --- HEAVY IRON UNDERGROUND VAULT HATCH & ACOUSTIC KEYPAD (Right) ---
  const hx = 825, hy = 205, hw = 275, hh = 320;
  // Brick archway
  ctx.fillStyle = '#141118';
  ctx.beginPath();
  ctx.arc(hx + hw * 0.5, hy + 110, 148, Math.PI, Math.PI * 2);
  ctx.lineTo(hx + hw + 10, hy + hh);
  ctx.lineTo(hx - 10, hy + hh);
  ctx.closePath();
  ctx.fill();

  if (flags.undergroundOpen) {
    // Open golden subterranean stairs pouring light out!
    const glow = ctx.createRadialGradient(hx + hw * 0.5, hy + 185, 20, hx + hw * 0.5, hy + 185, 220);
    glow.addColorStop(0, 'rgba(255,215,100,0.92)');
    glow.addColorStop(0.5, 'rgba(255,165,50,0.38)');
    glow.addColorStop(1, 'rgba(255,140,20,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(hx - 40, hy - 30, hw + 80, hh + 60);
    // Stone steps descending
    for (let s = 0; s < 6; s++) {
      ctx.fillStyle = `rgba(60,36,16,${0.4 + s * 0.08})`;
      ctx.fillRect(hx + 34 + s * 10, hy + 170 + s * 24, hw - 68 - s * 20, 18);
    }
    // Swung-open iron hatch door on right
    fillRoundRect(ctx, hx + hw - 18, hy + 55, 62, 245, 8, '#363d47', '#1a1f26', 3);
  } else {
    // Closed heavy riveted circular iron hatch
    const hcx = hx + hw * 0.5, hcy = hy + 178;
    ctx.fillStyle = '#333b45';
    ctx.strokeStyle = '#191e24';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(hcx, hcy, 118, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#5a6675'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(hcx, hcy, 96, 0, Math.PI * 2); ctx.stroke();
    // Rivets
    ctx.fillStyle = '#6f7c8c';
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(hcx + Math.cos(ang) * 106, hcy + Math.sin(ang) * 106, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Caracal emblem stamped on hatch
    ctx.fillStyle = '#c99332';
    ctx.beginPath();
    ctx.moveTo(hcx - 26, hcy + 16); ctx.lineTo(hcx - 34, hcy - 34); ctx.lineTo(hcx - 8, hcy - 6);
    ctx.lineTo(hcx + 8, hcy - 6); ctx.lineTo(hcx + 34, hcy - 34); ctx.lineTo(hcx + 26, hcy + 16);
    ctx.closePath();
    ctx.fill();
  }

  // Glowing Acoustic Keypad beside hatch
  const akx = 738, aky = 328;
  fillRoundRect(ctx, akx, aky, 58, 92, 6, '#1c2430', '#38f2ff', 2);
  drawRadialGlow(ctx, akx + 29, aky + 32, 48, 'rgba(56,242,255,0.28)');
  ctx.strokeStyle = '#38f2ff'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 40; i += 4) {
    const wy = aky + 28 + Math.sin(t * 7 + i * 0.4) * 8;
    if (i === 0) ctx.moveTo(akx + 9 + i, wy); else ctx.lineTo(akx + 9 + i, wy);
  }
  ctx.stroke();
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = '#7be8ff';
      ctx.fillRect(akx + 11 + c * 14, aky + 52 + r * 15, 9, 9);
    }
  }

  // --- ANIMATED RAIN PUDDLES & RIPPLES ---
  const puddles = [[295, 610, 120, 26], [760, 625, 145, 30]];
  for (let i = 0; i < puddles.length; i++) {
    const [px, py, rx, ry] = puddles[i];
    ctx.fillStyle = 'rgba(90,150,230,0.24)';
    ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    const rp = (t * 0.9 + i * 0.45) % 1;
    ctx.strokeStyle = `rgba(180,225,255,${(1 - rp) * 0.65})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(px + (i === 0 ? -18 : 22), py, rp * 48, rp * 11, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Rain-soaked green dumpster (under the graffiti)
  {
    const dx = 172, dy = 424, dw = 196, dh = 100;
    fillRoundRect(ctx, dx, dy, dw, dh, 6, '#1f4a35', '#0f2a1d', 3);
    ctx.fillStyle = '#2b5f45';
    ctx.beginPath(); ctx.moveTo(dx - 6, dy + 4); ctx.lineTo(dx + dw + 6, dy - 10); ctx.lineTo(dx + dw + 6, dy + 4); ctx.lineTo(dx - 6, dy + 16); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
    for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(dx + i * dw / 5, dy + 18); ctx.lineTo(dx + i * dw / 5, dy + dh - 6); ctx.stroke(); }
    ctx.fillStyle = '#f0c154'; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center';
    ctx.fillText('NO BINGUS DUMPING', dx + dw / 2, dy + 60);
    ctx.fillStyle = '#e8e2d0'; ctx.fillRect(dx + 30, dy - 4, 34, 12); // soggy pizza box
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(dx + 18, dy + dh + 2, 7, 0, Math.PI * 2); ctx.arc(dx + dw - 18, dy + dh + 2, 7, 0, Math.PI * 2); ctx.fill();
  }
  // Retro payphone booth on the right wall
  {
    const px = 1150, py = 304, pw = 84, ph = 216;
    fillRoundRect(ctx, px, py, pw, ph, 8, '#2a3550', '#7fa7ff', 2);
    fillRoundRect(ctx, px + 8, py + 8, pw - 16, 22, 4, '#0f1830', null);
    ctx.fillStyle = '#7be8ff'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
    ctx.fillText('PHONE', px + pw / 2, py + 23);
    fillRoundRect(ctx, px + 16, py + 46, pw - 32, 86, 6, '#b8bfcc', '#59606e', 2);
    ctx.fillStyle = '#2d3240';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) ctx.fillRect(px + 24 + c * 13, py + 76 + r * 13, 9, 9);
    ctx.fillStyle = '#1b1e26'; ctx.fillRect(px + 20, py + 52, 10, 20);
    const ring = Math.sin(t * 9) > 0.6;
    ctx.strokeStyle = '#1b1e26'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + 25, py + 72); ctx.quadraticCurveTo(px + 6, py + 120 + (ring ? 3 : 0), px + 28, py + 150); ctx.stroke();
    if (ring) { drawRadialGlow(ctx, px + pw / 2, py + 20, 46, 'rgba(255,106,176,0.35)'); }
  }

  // Full alley rain overlay
  drawRainStreaks(ctx, t, 0, 0, W, H, 85, -20, 'rgba(175,215,255,0.32)');
  drawVignette(ctx, 0.58);
}

// SCENE 10: THE FLOPPA UNDERGROUND SANCTUM
function drawUndergroundVault(ctx, flags, t) {
  // Grand subterranean stone chamber
  const bg = ctx.createRadialGradient(W * 0.5, 220, 60, W * 0.5, 360, 780);
  bg.addColorStop(0, '#422c14');
  bg.addColorStop(0.55, '#1e1612');
  bg.addColorStop(1, '#0a0808');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, 520);

  // Carved stone pillars
  for (const px of [95, 290, 930, 1125]) {
    fillRoundRect(ctx, px, 20, 62, 505, 4, '#2b231d', '#14100d', 3);
    ctx.fillStyle = '#47382b';
    ctx.fillRect(px - 8, 20, 78, 24);
    ctx.fillRect(px - 8, 496, 78, 24);
  }

  // Ceremonial stone floor
  drawPerspectiveFloor(ctx, 520, H, '#2b211a', '#120d0a', 14, 'rgba(255,200,100,0.12)');

  // Flickering Golden Braziers
  for (const bx of [215, 1065]) {
    ctx.fillStyle = '#4f3a1e';
    ctx.beginPath();
    ctx.moveTo(bx - 28, 395); ctx.lineTo(bx + 28, 395);
    ctx.lineTo(bx + 18, 425); ctx.lineTo(bx - 18, 425); ctx.closePath();
    ctx.fill();
    ctx.fillRect(bx - 8, 425, 16, 95);
    const fl = Math.sin(t * 9 + bx) * 5;
    drawRadialGlow(ctx, bx, 372, 130 + fl * 2, 'rgba(255,180,50,0.34)');
    ctx.fillStyle = '#ff9824';
    ctx.beginPath();
    ctx.moveTo(bx - 18, 395);
    ctx.quadraticCurveTo(bx - 4, 342 + fl, bx, 336 - fl);
    ctx.quadraticCurveTo(bx + 6, 344 - fl, bx + 18, 395);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff0a6';
    ctx.beginPath();
    ctx.arc(bx, 380, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- GLOWING MEME RELIC PEDESTALS (Left & Right) ---
  const relics = [
    [150, 445, '#ff80c0', 'SNOUT'],
    [1085, 445, '#f5c542', 'TUFT']
  ];
  for (const [rx, ry, col] of relics) {
    fillRoundRect(ctx, rx - 32, ry, 64, 92, 4, '#362b22', '#c99738', 2);
    drawRadialGlow(ctx, rx, ry - 26, 52, `${col}55`);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(rx, ry - 24 + Math.sin(t * 2.6) * 4, 14, 0, Math.PI * 2); ctx.fill();
    // Glass dome
    ctx.strokeStyle = 'rgba(210,245,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(rx, ry - 12, 26, Math.PI, Math.PI * 2);
    ctx.lineTo(rx + 26, ry); ctx.lineTo(rx - 26, ry); ctx.closePath(); ctx.stroke();
  }

  // --- VIP GLASS CHAMBER REVEALING BIG FLOPPA & JOHN PORK TOGETHER (Center-Back) ---
  const cx = 445, cy = 110, cw = 390, ch = 360;
  // Golden chamber backglow
  drawRadialGlow(ctx, cx + cw * 0.5, cy + ch * 0.5, 260,
    flags.floppaFound ? 'rgba(255,220,100,0.45)' : 'rgba(255,195,90,0.28)');
  fillRoundRect(ctx, cx, cy, cw, ch, 18, '#1f1812', '#f0c154', 5);
  // Warm interior dais
  fillRoundRect(ctx, cx + 18, cy + ch - 46, cw - 36, 36, 8, '#5c3c1b', '#e0a943', 2);

  // BIG FLOPPA inside VIP Chamber!
  ctx.save();
  ctx.translate(cx + 128, cy + 205 + Math.sin(t * 1.9) * 2.5);
  // Relaxed regal caracal body
  fillRoundRect(ctx, -40, 22, 80, 108, 24, '#c78a57', '#6e4320', 2);
  fillRoundRect(ctx, -26, 26, 52, 88, 16, '#261a14'); // sleek jacket/vest
  drawCaracalFaceMini(ctx, 0, -14, 34, t);
  ctx.restore();

  // JOHN PORK standing right beside Big Floppa!
  drawInSceneJohnPork(ctx, cx + 265, cy + 205, 1.08, t);

  // Glass reflection pane (opens/fades when floppaFound)
  if (!flags.floppaFound) {
    const glass = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch);
    glass.addColorStop(0, 'rgba(180,240,255,0.18)');
    glass.addColorStop(0.45, 'rgba(255,255,255,0.03)');
    glass.addColorStop(0.75, 'rgba(180,240,255,0.14)');
    glass.addColorStop(1, 'rgba(255,255,255,0.02)');
    fillRoundRect(ctx, cx + 6, cy + 6, cw - 12, ch - 12, 14, glass, 'rgba(180,240,255,0.4)', 2);
  }

  // --- BIG SAHNR IN CEREMONIAL ROBE (Left-Center) ---
  drawInSceneBigSahnr(ctx, 320, 385, 1.05, t);

  // --- GIANT FINAL TRANSMISSION CONSOLE (Foreground Center) ---
  const tx = 440, ty = 528, tw = 400, th = 162;
  fillRoundRect(ctx, tx, ty, tw, th, 14, '#1b222e', '#f0c154', 3);
  // Central cyan transmission screen
  fillRoundRect(ctx, tx + 110, ty + 18, 180, 74, 6, '#081b26', '#38f2ff', 2);
  ctx.strokeStyle = '#38f2ff'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 156; i += 6) {
    const sy = ty + 55 + Math.sin(t * 6 + i * 0.12) * 18;
    if (i === 0) ctx.moveTo(tx + 122 + i, sy); else ctx.lineTo(tx + 122 + i, sy);
  }
  ctx.stroke();
  // Illuminated console buttons
  const btnCols = ['#ff4d6d', '#ffd166', '#38f2ff', '#4dff88'];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = btnCols[i];
    ctx.fillRect(tx + 24 + i * 20, ty + 30, 14, 14);
    ctx.fillRect(tx + 306 + i * 20, ty + 30, 14, 14);
  }
  ctx.fillStyle = '#ffe27a';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('FINAL TRANSMISSION CONSOLE', tx + tw * 0.5, ty + 122);

  drawDustMotes(ctx, t, 34, 'rgba(255,218,120,0.75)');
  drawVignette(ctx, 0.52);
}

// ----------------------------------------------------------------------------
// Sleek Hotspot Hover Highlight Overlay
// ----------------------------------------------------------------------------

function extractHotspotRect(h) {
  if (!h) return null;
  if (typeof h.x === 'number' && typeof h.y === 'number') {
    const w = typeof h.w === 'number' ? h.w : h.width;
    const hgt = typeof h.h === 'number' ? h.h : h.height;
    if (typeof w === 'number' && typeof hgt === 'number') {
      return { x: h.x, y: h.y, w, h: hgt };
    }
  }
  if (Array.isArray(h.rect) && h.rect.length >= 4) {
    return { x: h.rect[0], y: h.rect[1], w: h.rect[2], h: h.rect[3] };
  }
  if (h.bounds && typeof h.bounds.x === 'number') {
    return {
      x: h.bounds.x,
      y: h.bounds.y,
      w: h.bounds.w ?? h.bounds.width,
      h: h.bounds.h ?? h.bounds.height
    };
  }
  return null;
}

function drawHotspotHighlight(ctx, hotspots, hoverId, t) {
  if (!hoverId || !Array.isArray(hotspots)) return;
  const target = hotspots.find((h) => h && h.id === hoverId);
  const r = extractHotspotRect(target);
  if (!r || r.w <= 0 || r.h <= 0) return;

  const pulse = 0.72 + 0.28 * Math.sin(t * 6.5);
  const pad = 4;
  const x = r.x - pad;
  const y = r.y - pad;
  const w = r.w + pad * 2;
  const h = r.h + pad * 2;
  const corner = Math.min(20, w * 0.24, h * 0.24);

  ctx.save();
  // Soft inner sheen
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = `rgba(255,214,102,${(0.08 * pulse).toFixed(3)})`;
  ctx.fill();

  // Outer sleek cyan/gold aura stroke
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, `rgba(255,214,102,${(0.92 * pulse).toFixed(3)})`);
  grad.addColorStop(0.5, `rgba(88,240,255,${(0.88 * pulse).toFixed(3)})`);
  grad.addColorStop(1, `rgba(255,214,102,${(0.92 * pulse).toFixed(3)})`);
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2.2;
  ctx.shadowColor = 'rgba(88,240,255,0.75)';
  ctx.shadowBlur = 14;
  ctx.stroke();

  // Crisp glowing corner brackets
  ctx.strokeStyle = '#ffe58f';
  ctx.shadowColor = '#ffd166';
  ctx.shadowBlur = 10;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + corner); ctx.lineTo(x, y); ctx.lineTo(x + corner, y);
  // Top-right
  ctx.moveTo(x + w - corner, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + corner);
  // Bottom-right
  ctx.moveTo(x + w, y + h - corner); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - corner, y + h);
  // Bottom-left
  ctx.moveTo(x + corner, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - corner);
  ctx.stroke();
  ctx.restore();
}

// ----------------------------------------------------------------------------
// Master Scene Renderer Export
// ----------------------------------------------------------------------------

const SCENE_RENDERERS = {
  office: drawOffice,
  hallway: drawHallway,
  floppa_living: drawFloppaLiving,
  floppa_kitchen: drawFloppaKitchen,
  floppa_bath: drawFloppaBath,
  floppa_secret: drawFloppaSecret,
  bingus_hideout: drawBingusHideout,
  cheese_lab: drawCheeseLab,
  underground_entry: drawUndergroundEntry,
  underground_vault: drawUndergroundVault
};

export function renderScene(ctx, sceneId, state = {}, hoverId = null, t = 0) {
  if (!ctx) return;
  const time = typeof t === 'number' && Number.isFinite(t) ? t : 0;
  const flags = (state && state.flags) ? state.flags : {};
  const hotspots = (state && state.hotspots) ? state.hotspots : null;

  ctx.save();
  ctx.clearRect(0, 0, W, H);

  const renderer = SCENE_RENDERERS[sceneId] || drawOffice;
  renderer(ctx, flags, time);

  drawHotspotHighlight(ctx, hotspots, hoverId, time);
  ctx.restore();
}
