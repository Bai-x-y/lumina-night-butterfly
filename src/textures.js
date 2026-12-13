import * as THREE from 'three';

import skyMacroUrl from '../assets/processed/sky_macro.jpg';
import skyForestUrl from '../assets/processed/sky_forest.jpg';
import skyOceanUrl from '../assets/processed/sky_ocean.jpg';
import skyStarlitUrl from '../assets/processed/sky_starlit.jpg';

import barkColUrl from '../assets/processed/bark_col.jpg';
import barkNrmUrl from '../assets/processed/bark_nrm.jpg';
import barkRghUrl from '../assets/processed/bark_rgh.jpg';

import rockColUrl from '../assets/processed/rock_col.jpg';
import rockNrmUrl from '../assets/processed/rock_nrm.jpg';
import rockRghUrl from '../assets/processed/rock_rgh.jpg';

import groundColUrl from '../assets/processed/ground_col.jpg';
import groundNrmUrl from '../assets/processed/ground_nrm.jpg';

import leafColUrl from '../assets/processed/leaf_col.jpg';
import leafNrmUrl from '../assets/processed/leaf_nrm.jpg';
import leafRghUrl from '../assets/processed/leaf_rgh.jpg';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

/** Dark velvety macro leaf: color map + bump map with midrib and lateral veins. */
export function makeLeafTextures(maxAniso = 8) {
  const W = 512, H = 1024;
  const r = mulberry32(7);
  const [c, g] = canvas(W, H);
  const [b, bg] = canvas(W, H);

  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#121517');
  grad.addColorStop(0.22, '#2a2f32');
  grad.addColorStop(0.5, '#3d4346');
  grad.addColorStop(0.78, '#2a2f32');
  grad.addColorStop(1, '#121517');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  bg.fillStyle = '#7a7a7a'; bg.fillRect(0, 0, W, H);

  // velvety mottling
  for (let i = 0; i < 14000; i++) {
    const x = r() * W, y = r() * H, s = r() * 2.2 + 0.4;
    const v = r() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${r() * 0.045})`;
    g.fillRect(x, y, s, s);
    bg.fillStyle = `rgba(${v},${v},${v},${r() * 0.12})`;
    bg.fillRect(x, y, s, s);
  }

  const stroke = (ctx, color, width, pts) => {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    ctx.stroke();
  };

  // lateral veins
  const N = 17;
  for (let i = 1; i < N; i++) {
    const y0 = H * (1 - i / N);
    const k = 1 - i / (N + 4);
    for (const side of [-1, 1]) {
      const jitter = (r() - 0.5) * 18;
      const pts = [W / 2, y0, W / 2 + side * W * 0.2, y0 - H * 0.028 + jitter, W / 2 + side * W * 0.5, y0 - H * 0.085 + jitter];
      stroke(g, 'rgba(0,0,0,0.35)', 5 * k, pts);
      stroke(g, `rgba(150,158,162,${0.5 * k})`, 2.2 * k, pts);
      stroke(bg, '#b8b8b8', 4.5 * k, pts);
      // fine secondary veins
      for (let q = 0; q < 5; q++) {
        const t = 0.25 + r() * 0.6;
        const sx = W / 2 + side * W * 0.5 * t, sy = y0 - H * 0.085 * t * t;
        const ex = sx + side * (r() * 30 + 10), ey = sy + (r() - 0.6) * 40;
        stroke(g, 'rgba(140,148,150,0.18)', 1, [sx, sy, (sx + ex) / 2, (sy + ey) / 2 + 6, ex, ey]);
        stroke(bg, '#9a9a9a', 1.2, [sx, sy, (sx + ex) / 2, (sy + ey) / 2 + 6, ex, ey]);
      }
    }
  }
  // midrib (tapering)
  for (let s = 0; s < 40; s++) {
    const y1 = H * (1 - s / 40), y2 = H * (1 - (s + 1) / 40);
    const w = 9 * (1 - s / 44);
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = w + 4;
    g.beginPath(); g.moveTo(W / 2, y1); g.lineTo(W / 2, y2); g.stroke();
    g.strokeStyle = 'rgba(165,172,176,0.75)'; g.lineWidth = w;
    g.beginPath(); g.moveTo(W / 2, y1); g.lineTo(W / 2, y2); g.stroke();
    bg.strokeStyle = '#e0e0e0'; bg.lineWidth = w + 3;
    bg.beginPath(); bg.moveTo(W / 2, y1); bg.lineTo(W / 2, y2); bg.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;
  const bump = new THREE.CanvasTexture(b);
  bump.anisotropy = maxAniso;
  return { map, bump };
}

export function makeGroundTexture() {
  const S = 512;
  const r = mulberry32(11);
  const [c, g] = canvas(S, S);
  g.fillStyle = '#0d1114'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const x = r() * S, y = r() * S, rad = r() * 40 + 8;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const v = Math.floor(r() * 30 + 10);
    gr.addColorStop(0, `rgba(${v},${v + 4},${v + 6},0.35)`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(r() * 60);
    g.fillStyle = `rgba(${v},${v + 5},${v + 8},${r() * 0.25})`;
    g.fillRect(r() * S, r() * S, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(40, 40);
  return t;
}

const DEFAULT_WING_PALETTE = {
  stops: ['#f4feff', '#62eeff', '#0ea8ff', '#0c43c8', '#050c26'],
  helenaBand: true,
  border: 'rgba(4,8,24,0.92)',
  veinDark: 'rgba(2,10,36,0.52)',
  veinGlow: 'rgba(210,252,255,0.68)',
  dotCore: 'rgba(246,253,255,1)',
  dotEdge: 'rgba(130,225,255,0)',
  bodyColor: '#08152b',
  bodyGlow: '#78f2ff',
};

function buildWingPaths(shape) {
  const fore = new Path2D();
  const hind = new Path2D();
  if (shape === 'swallowtail') {
    fore.moveTo(6, 124);
    fore.bezierCurveTo(44, 38, 168, 4, 250, 12);
    fore.bezierCurveTo(234, 68, 206, 112, 162, 130);
    fore.lineTo(6, 132);
    fore.closePath();

    hind.moveTo(6, 128);
    hind.bezierCurveTo(116, 124, 210, 142, 204, 184);
    hind.bezierCurveTo(198, 206, 182, 212, 198, 250);
    hind.bezierCurveTo(170, 248, 152, 224, 122, 228);
    hind.bezierCurveTo(72, 232, 24, 204, 6, 134);
    hind.closePath();
  } else if (shape === 'luna') {
    fore.moveTo(6, 122);
    fore.bezierCurveTo(54, 42, 178, 14, 246, 28);
    fore.bezierCurveTo(242, 78, 218, 116, 168, 132);
    fore.lineTo(6, 134);
    fore.closePath();

    hind.moveTo(6, 130);
    hind.bezierCurveTo(114, 128, 198, 144, 186, 182);
    hind.bezierCurveTo(176, 204, 138, 208, 146, 250);
    hind.bezierCurveTo(122, 250, 102, 226, 78, 218);
    hind.bezierCurveTo(32, 202, 10, 170, 6, 134);
    hind.closePath();
  } else {
    // Sweeping Morpho rhetenor helena (光明女神蝶) falcate forewing & scalloped hindwing
    fore.moveTo(6, 126);
    fore.bezierCurveTo(36, 42, 146, 8, 251, 16);
    fore.bezierCurveTo(246, 50, 232, 82, 210, 108);
    fore.bezierCurveTo(192, 126, 166, 132, 136, 134);
    fore.lineTo(6, 134);
    fore.closePath();

    hind.moveTo(6, 128);
    hind.bezierCurveTo(106, 122, 198, 138, 206, 180);
    hind.bezierCurveTo(210, 212, 178, 240, 134, 248);
    hind.bezierCurveTo(82, 254, 26, 224, 6, 134);
    hind.closePath();
  }
  return { fore, hind };
}

function drawWingOnContext(g, S, pal, shape = 'morpho') {
  const { fore, hind } = buildWingPaths(shape);

  const fill = () => {
    const gr = g.createRadialGradient(8, 128, 4, 8, 128, 250);
    gr.addColorStop(0, pal.stops[0]);
    gr.addColorStop(0.22, pal.stops[1]);
    gr.addColorStop(0.55, pal.stops[2]);
    gr.addColorStop(0.82, pal.stops[3]);
    gr.addColorStop(1, pal.stops[4]);
    return gr;
  };

  for (const p of [hind, fore]) {
    if (shape === 'glasswing') {
      g.save();
      g.globalAlpha = 0.24;
      g.fillStyle = fill();
      g.fill(p);
      g.globalAlpha = 1.0;
      g.clip(p);
      g.lineWidth = 22;
      g.strokeStyle = pal.stops[1];
      g.stroke(p);
      g.lineWidth = 10;
      g.strokeStyle = pal.border;
      g.stroke(p);
      g.restore();
    } else {
      g.fillStyle = fill();
      g.fill(p);

      // Luminous Morpho helena pearl-white/ice-blue median band ("光明圣带")
      if (pal.helenaBand) {
        g.save();
        g.clip(p);
        const band = g.createLinearGradient(74, 34, 186, 210);
        band.addColorStop(0.0, 'rgba(255,255,255,0)');
        band.addColorStop(0.32, 'rgba(220,253,255,0.22)');
        band.addColorStop(0.46, 'rgba(255,255,255,0.92)');
        band.addColorStop(0.55, 'rgba(235,254,255,0.88)');
        band.addColorStop(0.68, 'rgba(130,242,255,0.24)');
        band.addColorStop(1.0, 'rgba(255,255,255,0)');
        g.fillStyle = band;
        g.fillRect(0, 0, S, S);
        g.restore();
      }

      // Fine radiating iridescent Morpho scale highlights
      g.save();
      g.clip(p);
      g.strokeStyle = pal.veinGlow;
      g.globalAlpha = 0.24;
      g.lineWidth = 1.6;
      for (let k = 0; k < 10; k++) {
        const ang = -0.82 + (k / 9) * 1.56;
        g.beginPath();
        g.moveTo(12, 128);
        g.lineTo(12 + Math.cos(ang) * 230, 128 + Math.sin(ang) * 230);
        g.stroke();
      }
      g.restore();

      g.save();
      g.clip(p);
      g.lineWidth = 18;
      g.strokeStyle = pal.border;
      g.stroke(p);
      g.restore();
    }
  }

  const veins = shape === 'swallowtail'
    ? [[246, 16], [224, 52], [198, 88], [168, 120], [198, 164], [186, 232], [126, 222], [58, 202]]
    : shape === 'luna'
      ? [[242, 32], [220, 62], [192, 94], [166, 120], [178, 168], [136, 236], [84, 210], [42, 184]]
      : [[248, 22], [228, 52], [205, 86], [178, 116], [204, 160], [196, 200], [150, 236], [92, 238], [48, 214]];

  for (const [x, y] of veins) {
    g.strokeStyle = pal.veinDark; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(8, 128); g.quadraticCurveTo((8 + x) * 0.5, (128 + y) * 0.5 + (y < 128 ? 10 : -10), x * 0.94, y * 0.94 + 128 * 0.06); g.stroke();
    g.strokeStyle = pal.veinGlow; g.lineWidth = 1.0;
    g.beginPath(); g.moveTo(8, 128); g.quadraticCurveTo((8 + x) * 0.5, (128 + y) * 0.5 + (y < 128 ? 10 : -10), x * 0.8, y * 0.8 + 128 * 0.2); g.stroke();
  }

  if (shape === 'luna') {
    // Glowing crescent eyespot on luna forewing
    const eg = g.createRadialGradient(148, 72, 1, 148, 72, 14);
    eg.addColorStop(0, pal.dotCore);
    eg.addColorStop(0.45, pal.stops[0]);
    eg.addColorStop(1, pal.dotEdge);
    g.fillStyle = eg;
    g.beginPath(); g.arc(148, 72, 14, 0, Math.PI * 2); g.fill();
  }

  const dots = shape === 'luna'
    ? [[218, 42], [204, 72], [186, 102], [168, 168], [134, 240], [72, 198]]
    : [
        [232, 30], [218, 54], [203, 78], [188, 102], [170, 120],
        [192, 166], [184, 198], [156, 224], [116, 236], [76, 224], [46, 198],
      ];
  for (const [x, y] of dots) {
    const gr = g.createRadialGradient(x, y, 0, x, y, 5.2);
    gr.addColorStop(0, pal.dotCore);
    gr.addColorStop(0.55, pal.dotCore);
    gr.addColorStop(1, pal.dotEdge);
    g.fillStyle = gr; g.fillRect(x - 5.5, y - 5.5, 11, 11);
  }
}

/** Generate a high-res 512x512 3D wing texture + symmetric 2D specimen preview PNG dataUrl for Codex UI. */
export function makeVariantWingTexture(palette = DEFAULT_WING_PALETTE, shape = 'morpho') {
  const S = 512;
  const [c, g] = canvas(S, S);
  g.save();
  g.scale(2, 2);
  drawWingOnContext(g, 256, palette, shape);
  g.restore();

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;

  // Render crisp symmetrical specimen preview (220x160) for Codex cards & discovery toast
  const PW = 220, PH = 160;
  const [pc, pg] = canvas(PW, PH);
  const scale = 0.21;
  const cx = PW * 0.5, cy = PH * 0.50;
  pg.save();
  pg.translate(cx + 2, cy - 256 * scale);
  pg.scale(scale, scale);
  pg.drawImage(c, 0, 0);
  pg.restore();
  pg.save();
  pg.translate(cx - 2, cy - 256 * scale);
  pg.scale(-scale, scale);
  pg.drawImage(c, 0, 0);
  pg.restore();

  // Body & curved antennae
  pg.strokeStyle = palette.bodyColor || '#091d38';
  pg.lineWidth = 4; pg.lineCap = 'round';
  pg.beginPath(); pg.moveTo(cx, cy - 16); pg.lineTo(cx, cy + 28); pg.stroke();
  pg.strokeStyle = palette.bodyGlow || '#5ceaff';
  pg.lineWidth = 1.6;
  pg.beginPath(); pg.moveTo(cx, cy - 16); pg.lineTo(cx, cy - 2); pg.stroke();
  pg.lineWidth = 1.2;
  pg.beginPath(); pg.moveTo(cx, cy - 16); pg.quadraticCurveTo(cx - 8, cy - 28, cx - 14, cy - 33); pg.stroke();
  pg.beginPath(); pg.moveTo(cx, cy - 16); pg.quadraticCurveTo(cx + 8, cy - 28, cx + 14, cy - 33); pg.stroke();

  return { texture, dataUrl: pc.toDataURL('image/png') };
}

/** Single Morpho wing, hinge on left edge (x=0), forewing toward top (forward). */
export function makeWingTexture() {
  return makeVariantWingTexture(DEFAULT_WING_PALETTE).texture;
}

export function makeGlowTexture() {
  const S = 128;
  const [c, g] = canvas(S, S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Tileable Procedural Noise & PBR Texture Generators ----------

function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileNoise2(x, y, period, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2(x, y, basePeriod, seed, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise2(x * freq, y * freq, basePeriod * freq, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function hexToRgbStr(hex, alpha = 1) {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${alpha})`;
}

/** Equirectangular night sky + glowing moon + wispy clouds for PMREMGenerator IBL. */
export function makeNightEnvEquirect(cfg) {
  const W = 512, H = 256;
  const [c, g] = canvas(W, H);
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0.0, hexToRgbStr(cfg.sky, 1));
  gr.addColorStop(0.42, hexToRgbStr(cfg.hemiTop, 1));
  gr.addColorStop(0.52, hexToRgbStr(cfg.fog, 1));
  gr.addColorStop(1.0, '#010306');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);

  // Soft moon & atmospheric corona in upper-left sky
  const mx = W * 0.28, my = H * 0.24;
  const corona = g.createRadialGradient(mx, my, 4, mx, my, 95);
  corona.addColorStop(0, '#ffffff');
  corona.addColorStop(0.14, hexToRgbStr(cfg.moonColor, 0.9));
  corona.addColorStop(0.45, hexToRgbStr(cfg.moonColor, 0.25));
  corona.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = corona;
  g.fillRect(mx - 100, my - 100, 200, 200);

  // Wispy night cloud streaks for glossy water & droplet reflections
  const r = mulberry32(cfg.sky ^ 91);
  for (let i = 0; i < 42; i++) {
    const cx = r() * W;
    const cy = H * (0.14 + r() * 0.34);
    const rw = 26 + r() * 68;
    const rh = 4 + r() * 11;
    g.save();
    g.translate(cx, cy);
    g.scale(1, rh / rw);
    const cg = g.createRadialGradient(0, 0, 0, 0, 0, rw);
    cg.addColorStop(0, hexToRgbStr(cfg.moonColor, 0.14 + r() * 0.14));
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = cg;
    g.beginPath(); g.arc(0, 0, rw, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tileable gnarled tree bark PBR set: map, bump, roughness. */
export function makeBarkTextures(maxAniso = 8) {
  const S = 256;
  const [ca, ga] = canvas(S, S);
  const [cb, gb] = canvas(S, S);
  const [cr, gr] = canvas(S, S);
  const imgA = ga.createImageData(S, S);
  const imgB = gb.createImageData(S, S);
  const imgR = gr.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const warp = fbm2(u * 4, v * 4, 4, 13, 3) * 0.35;
      const furrowRaw = Math.abs(fbm2((u + warp) * 14, v * 3, 14, 29, 4) * 2 - 1);
      const ridge = 1 - Math.pow(furrowRaw, 0.65);
      const micro = fbm2(u * 16, v * 16, 16, 47, 3);
      const moss = Math.max(0, fbm2(u * 5, v * 5, 5, 71, 3) - 0.56) * 2.2;

      const idx = (y * S + x) * 4;
      const base = 14 + ridge * 26 + micro * 10;
      imgA.data[idx] = Math.min(255, base * 0.86 + moss * 12);
      imgA.data[idx + 1] = Math.min(255, base * 0.96 + moss * 36);
      imgA.data[idx + 2] = Math.min(255, base * 0.90 + moss * 26);
      imgA.data[idx + 3] = 255;

      const hVal = Math.max(0, Math.min(255, ridge * 210 + micro * 45));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = hVal;
      imgB.data[idx + 3] = 255;

      // Wet crevices smoother (lower roughness), dry ridges rougher
      const rough = Math.max(85, Math.min(245, 135 + ridge * 95 - moss * 45));
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rough;
      imgR.data[idx + 3] = 255;
    }
  }
  ga.putImageData(imgA, 0, 0);
  gb.putImageData(imgB, 0, 0);
  gr.putImageData(imgR, 0, 0);

  const map = new THREE.CanvasTexture(ca);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(cb);
  const roughness = new THREE.CanvasTexture(cr);
  for (const t of [map, bump, roughness]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
  }
  return { map, bump, roughness };
}

/** Tileable porous basalt & sea-rock PBR set: map, bump, roughness. */
export function makeRockCoralTextures(maxAniso = 8) {
  const S = 256;
  const [ca, ga] = canvas(S, S);
  const [cb, gb] = canvas(S, S);
  const [cr, gr] = canvas(S, S);
  const imgA = ga.createImageData(S, S);
  const imgB = gb.createImageData(S, S);
  const imgR = gr.createImageData(S, S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const macro = fbm2(u * 5, v * 5, 5, 103, 4);
      const pores = Math.abs(fbm2(u * 16, v * 16, 16, 131, 3) - 0.5) * 2.0;
      const crack = Math.pow(Math.min(1, pores * 1.35), 0.7);
      const h = macro * 0.6 + crack * 0.4;

      const idx = (y * S + x) * 4;
      const lum = 18 + h * 46;
      imgA.data[idx] = lum * 0.78;
      imgA.data[idx + 1] = lum * 0.94;
      imgA.data[idx + 2] = lum * 1.15;
      imgA.data[idx + 3] = 255;

      const bVal = Math.max(0, Math.min(255, h * 255));
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bVal;
      imgB.data[idx + 3] = 255;

      const rough = Math.max(75, Math.min(240, 125 + crack * 100));
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rough;
      imgR.data[idx + 3] = 255;
    }
  }
  ga.putImageData(imgA, 0, 0);
  gb.putImageData(imgB, 0, 0);
  gr.putImageData(imgR, 0, 0);

  const map = new THREE.CanvasTexture(ca);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(cb);
  const roughness = new THREE.CanvasTexture(cr);
  for (const t of [map, bump, roughness]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
  }
  return { map, bump, roughness };
}

/** Organic spotted mushroom cap textures: map, bump, emissiveMap. */
export function makeMushroomTextures(maxAniso = 8) {
  const S = 256;
  const [ca, ga] = canvas(S, S);
  const [cb, gb] = canvas(S, S);
  const [ce, ge] = canvas(S, S);
  const r = mulberry32(211);

  // Lathe UV: v=0 top apex, v=1 outer rim, u around circumference
  const grad = ga.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0.0, '#102927');
  grad.addColorStop(0.55, '#153a36');
  grad.addColorStop(0.88, '#1a4c44');
  grad.addColorStop(1.0, '#26786a');
  ga.fillStyle = grad; ga.fillRect(0, 0, S, S);

  gb.fillStyle = '#808080'; gb.fillRect(0, 0, S, S);
  const eGrad = ge.createLinearGradient(0, 0, 0, S);
  eGrad.addColorStop(0.0, '#041210');
  eGrad.addColorStop(0.65, '#0c302a');
  eGrad.addColorStop(1.0, '#2ee8b6');
  ge.fillStyle = eGrad; ge.fillRect(0, 0, S, S);

  // Subtle radial striations
  for (let i = 0; i < 64; i++) {
    const x = (i / 64) * S + (r() - 0.5) * 3;
    ga.strokeStyle = 'rgba(85,220,185,0.12)';
    ga.lineWidth = 1.2;
    ga.beginPath(); ga.moveTo(x, 0); ga.lineTo(x, S); ga.stroke();
    gb.strokeStyle = i % 2 === 0 ? '#a8a8a8' : '#5c5c5c';
    gb.lineWidth = 1.5;
    gb.beginPath(); gb.moveTo(x, S * 0.2); gb.lineTo(x, S); gb.stroke();
  }

  // Soft bioluminescent flecks near mid-to-outer cap
  for (let i = 0; i < 38; i++) {
    const sx = r() * S;
    const sy = S * (0.28 + r() * 0.65);
    const sr = 3 + r() * 7;
    for (const ctx of [ga, ge]) {
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
      sg.addColorStop(0, 'rgba(130,255,222,0.55)');
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
    }
    const bg = gb.createRadialGradient(sx, sy, 0, sx, sy, sr);
    bg.addColorStop(0, 'rgba(220,220,220,0.6)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    gb.fillStyle = bg;
    gb.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  }

  const map = new THREE.CanvasTexture(ca);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(cb);
  const emissiveMap = new THREE.CanvasTexture(ce);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, bump, emissiveMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = maxAniso;
  }
  return { map, bump, emissiveMap };
}

/** Seamless tileable tangent-space water normal map for rippling PBR reflections. */
export function makeWaterNormalTexture() {
  const S = 256;
  const [c, g] = canvas(S, S);
  const img = g.createImageData(S, S);
  const height = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const v = (y / S) * Math.PI * 2;
      const w = (
        Math.sin(u * 2 + v * 3) * 0.40
        + Math.cos(u * 5 - v * 2) * 0.25
        + Math.sin(u * 7 + v * 6) * 0.14
        + (fbm2((x / S) * 8, (y / S) * 8, 8, 307, 3) - 0.5) * 0.65
      );
      height[y * S + x] = w;
    }
  }

  const strength = 2.6;
  for (let y = 0; y < S; y++) {
    const ym = (y - 1 + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const dx = (height[y * S + xp] - height[y * S + xm]) * strength;
      const dy = (height[yp * S + x] - height[ym * S + x]) * strength;
      const len = Math.hypot(-dx, -dy, 1.0);
      const nx = (-dx / len) * 0.5 + 0.5;
      const ny = (-dy / len) * 0.5 + 0.5;
      const nz = (1.0 / len) * 0.5 + 0.5;
      const idx = (y * S + x) * 4;
      img.data[idx] = Math.round(nx * 255);
      img.data[idx + 1] = Math.round(ny * 255);
      img.data[idx + 2] = Math.round(nz * 255);
      img.data[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  return tex;
}

/** Botanical dark fern frond texture (alpha cutout ready). */
export function makeFernTexture() {
  const W = 256, H = 512;
  const [c, g] = canvas(W, H);

  // Curved central stem (rachis)
  g.strokeStyle = '#18322a';
  g.lineWidth = 4; g.lineCap = 'round';
  g.beginPath();
  g.moveTo(W * 0.5, H * 0.98);
  g.quadraticCurveTo(W * 0.52, H * 0.5, W * 0.5, H * 0.04);
  g.stroke();

  // 24 pairs of tapering leaflets (pinnae)
  const pairs = 24;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = H * (0.90 - t * 0.84);
    const span = W * 0.44 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92 + 0.16);
    const leafletW = 11 * (1 - t * 0.55);
    for (const side of [-1, 1]) {
      const tipX = W * 0.5 + side * span;
      const tipY = y - 16 - (1 - t) * 10;
      const gr = g.createLinearGradient(W * 0.5, y, tipX, tipY);
      gr.addColorStop(0, '#0f241f');
      gr.addColorStop(0.65, '#1d4438');
      gr.addColorStop(1, '#2b6456');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(W * 0.5, y);
      g.quadraticCurveTo(W * 0.5 + side * span * 0.45, y - leafletW * 1.1, tipX, tipY);
      g.quadraticCurveTo(W * 0.5 + side * span * 0.52, y + leafletW * 0.35, W * 0.5, y + leafletW * 0.45);
      g.closePath();
      g.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Clustered dark woodland foliage bough alpha texture for tree canopies. */
export function makeCanopyTexture() {
  const S = 256;
  const [c, g] = canvas(S, S);
  const r = mulberry32(419);

  for (let i = 0; i < 68; i++) {
    const ang = r() * Math.PI * 2;
    const dist = Math.pow(r(), 0.7) * (S * 0.38);
    const lx = S * 0.5 + Math.cos(ang) * dist;
    const ly = S * 0.5 + Math.sin(ang) * dist;
    const lr = 14 + r() * 20;
    const rot = r() * Math.PI;
    g.save();
    g.translate(lx, ly);
    g.rotate(rot);
    const shade = Math.floor(14 + r() * 24);
    g.fillStyle = `rgb(${shade}, ${shade + 12}, ${shade + 8})`;
    g.beginPath();
    g.ellipse(0, 0, lr, lr * 0.52, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Smoky quartz / crystalline mineral map + bump texture. */
export function makeCrystalTextures() {
  const S = 256;
  const [ca, ga] = canvas(S, S);
  const [cb, gb] = canvas(S, S);
  const r = mulberry32(523);

  const gr = ga.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, '#bfefff');
  gr.addColorStop(0.45, '#3b7ea6');
  gr.addColorStop(1, '#121834');
  ga.fillStyle = gr; ga.fillRect(0, 0, S, S);
  gb.fillStyle = '#808080'; gb.fillRect(0, 0, S, S);

  for (let i = 0; i < 36; i++) {
    const x0 = r() * S, y0 = r() * S;
    const x1 = x0 + (r() - 0.5) * 90, y1 = y0 + 30 + r() * 80;
    ga.strokeStyle = `rgba(210,248,255,${0.08 + r() * 0.16})`;
    ga.lineWidth = 1 + r() * 1.5;
    ga.beginPath(); ga.moveTo(x0, y0); ga.lineTo(x1, y1); ga.stroke();

    gb.strokeStyle = i % 2 === 0 ? '#b8b8b8' : '#585858';
    gb.lineWidth = 1.5;
    gb.beginPath(); gb.moveTo(x0, y0); gb.lineTo(x1, y1); gb.stroke();
  }

  const map = new THREE.CanvasTexture(ca);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(cb);
  return { map, bump };
}

// ---------- Offline Data-URI Photorealistic PBR & Panorama Loader ----------

function makePlaceholderCanvas(kind) {
  const [c, g] = canvas(2, 2);
  if (kind === 'normal') {
    g.fillStyle = 'rgb(128,128,255)';
  } else if (kind === 'roughness') {
    g.fillStyle = 'rgb(160,160,160)';
  } else {
    g.fillStyle = 'rgb(12,18,24)';
  }
  g.fillRect(0, 0, 2, 2);
  return c;
}

function loadDataTexture(dataUrl, opts = {}) {
  const kind = opts.kind || 'color';
  const tex = new THREE.Texture(makePlaceholderCanvas(kind));
  if (kind === 'color' || kind === 'sky') {
    tex.colorSpace = THREE.SRGBColorSpace;
  } else {
    tex.colorSpace = THREE.NoColorSpace;
  }
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  } else {
    tex.wrapS = opts.wrapS ?? THREE.ClampToEdgeWrapping;
    tex.wrapT = opts.wrapT ?? THREE.ClampToEdgeWrapping;
  }
  if (opts.anisotropy) {
    tex.anisotropy = opts.anisotropy;
  }
  if (opts.equirect) {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
  }
  tex.needsUpdate = true;

  const img = new Image();
  img.onload = () => {
    tex.image = img;
    tex.needsUpdate = true;
    if (opts.onLoad) opts.onLoad(tex);
  };
  img.src = dataUrl;
  return tex;
}

/**
 * Load all bundled photorealistic panoramic skies and PBR normal/roughness sets
 * via inlined data URIs (100% compatible with file:// execution).
 */
export function loadPhotorealTextures(maxAniso = 8, onSkyReady = null) {
  const skies = {
    macro_leaf: loadDataTexture(skyMacroUrl, {
      kind: 'sky',
      equirect: true,
      onLoad: (t) => onSkyReady && onSkyReady('macro_leaf', t),
    }),
    deep_forest: loadDataTexture(skyForestUrl, {
      kind: 'sky',
      equirect: true,
      onLoad: (t) => onSkyReady && onSkyReady('deep_forest', t),
    }),
    biolum_ocean: loadDataTexture(skyOceanUrl, {
      kind: 'sky',
      equirect: true,
      onLoad: (t) => onSkyReady && onSkyReady('biolum_ocean', t),
    }),
    starlit_ruins: loadDataTexture(skyStarlitUrl, {
      kind: 'sky',
      equirect: true,
      onLoad: (t) => onSkyReady && onSkyReady('starlit_ruins', t),
    }),
  };

  const barkTex = {
    map: loadDataTexture(barkColUrl, { kind: 'color', repeat: [2, 5], anisotropy: maxAniso }),
    normal: loadDataTexture(barkNrmUrl, { kind: 'normal', repeat: [2, 5], anisotropy: maxAniso }),
    roughness: loadDataTexture(barkRghUrl, { kind: 'roughness', repeat: [2, 5], anisotropy: maxAniso }),
  };

  const rockTex = {
    map: loadDataTexture(rockColUrl, { kind: 'color', repeat: [2, 2], anisotropy: maxAniso }),
    normal: loadDataTexture(rockNrmUrl, { kind: 'normal', repeat: [2, 2], anisotropy: maxAniso }),
    roughness: loadDataTexture(rockRghUrl, { kind: 'roughness', repeat: [2, 2], anisotropy: maxAniso }),
  };

  const groundTex = {
    map: loadDataTexture(groundColUrl, { kind: 'color', repeat: [36, 36], anisotropy: maxAniso }),
    normal: loadDataTexture(groundNrmUrl, { kind: 'normal', repeat: [36, 36], anisotropy: maxAniso }),
  };

  const leafPbr = {
    map: loadDataTexture(leafColUrl, { kind: 'color', anisotropy: maxAniso }),
    normal: loadDataTexture(leafNrmUrl, { kind: 'normal', anisotropy: maxAniso }),
    roughness: loadDataTexture(leafRghUrl, { kind: 'roughness', anisotropy: maxAniso }),
  };

  return { skies, barkTex, rockTex, groundTex, leafPbr };
}

/** Liquid-glass optical dewdrop material (IOR 1.333 + iridescence, depthWrite preserved). */
export function createDewMaterial(colorHex, emissiveHex, emissiveIntensity = 0.28) {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity,
    ior: 1.333,
    reflectivity: 0.94,
    roughness: 0.04,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    iridescence: 0.36,
    iridescenceIOR: 1.333,
    envMapIntensity: 2.1,
    transparent: true,
    opacity: 0.88,
    depthWrite: true,
  });
}
