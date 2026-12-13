import * as THREE from 'three';
import { fetchOnlineLyrics, hydrateEchoOnlinePreview, searchOnlinePopSongs, stripTitleDecorations } from './popmusic.js';
import { toSimplifiedChinese } from './zhconv.js';
import { parseLyrics, findLyricState, detectChorusStartOffset, estimatePreviewStartOffset } from './lyricsync.js';
import { fetchSubsonicLyrics, loadSubsonicConfig, saveSubsonicConfig, buildFuzzyLyricLookupKeys } from './subsonic.js';
import { loadSavedLxFavorites, saveLxFavorites, clearSavedLxFavorites, normalizeLxListName } from './lxmusic.js';
import { saveLocalTracksToDb, clearLocalTracksDb } from './localdb.js';
import { extractDominantColorFromImage } from './colortint.js';

export { parseLyrics };

const ECHO_STORAGE_KEY = 'lumina_echo_journal_v1';
const AUTO_SAVE_LRC_KEY = 'lumina_auto_save_lrc_v1';
const MAX_LOCAL_SESSION_TRACKS = 500;
const MAX_3D_DISPLAY_PER_REALM = 16;
const ALL_REALM_IDS = ['macro_leaf', 'deep_forest', 'biolum_ocean', 'starlit_ruins'];

const REALM_SPATIAL_CONFIG = {
  macro_leaf: { spawn: [0, 6.2, 10], minY: 1.8, maxY: 13.5 },
  deep_forest: { spawn: [0, 7.5, 16], minY: -5.2, maxY: 14.5 },
  biolum_ocean: { spawn: [0, 8.0, 18], minY: 1.5, maxY: 14.0 },
  starlit_ruins: { spawn: [0, 8.5, 20], minY: -4.5, maxY: 15.0 },
};

function makeLyricTexture(text, colorHex = 0x38ecff, mode = 'hero', subLabel = '') {
  const isWisp = mode === 'wisp';
  const isAmbient = mode === 'ambient';
  const w = isWisp ? 1024 : (isAmbient ? 1024 : 2048);
  const h = isWisp ? 224 : (isAmbient ? 224 : 384);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const c = new THREE.Color(colorHex || 0x38ecff);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);

  // Soft borderless dark contrast backing + subtle outer theme aura (zero rectangle edges)
  const auraGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, h * 0.12, w * 0.5, h * 0.5, w * 0.49);
  auraGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.14)`);
  auraGrad.addColorStop(0.62, `rgba(${r}, ${g}, ${b}, 0.05)`);
  auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(0, 0, w, h);

  const backGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, h * 0.06, w * 0.5, h * 0.48, w * 0.46);
  backGrad.addColorStop(0, isWisp ? 'rgba(2, 7, 16, 0.36)' : 'rgba(2, 7, 16, 0.46)');
  backGrad.addColorStop(0.55, 'rgba(2, 7, 16, 0.18)');
  backGrad.addColorStop(1, 'rgba(2, 7, 16, 0)');
  ctx.fillStyle = backGrad;
  ctx.fillRect(0, 0, w, h);

  const len = text.length;
  let fontSize = isWisp ? 48 : (isAmbient ? 46 : 74);
  if (isAmbient) {
    if (len > 24) fontSize = 32;
    else if (len > 17) fontSize = 38;
  } else if (!isWisp) {
    if (len > 24) fontSize = 52;
    else if (len > 17) fontSize = 62;
  } else if (len > 16) {
    fontSize = 40;
  }

  const textY = isAmbient ? h * 0.41 : h * 0.48;
  ctx.font = `600 ${fontSize}px "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans SC", "Hiragino Sans GB", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // Crisp dark edge contour for sharp legibility over bright water & moonbeams
  ctx.save();
  ctx.shadowColor = 'rgba(2, 6, 15, 0.95)';
  ctx.shadowBlur = isAmbient ? 6 : 8;
  ctx.lineWidth = isWisp ? 8 : (isAmbient ? 7 : 12);
  ctx.strokeStyle = 'rgba(2, 6, 15, 0.92)';
  ctx.strokeText(text, w * 0.5, textY, w * 0.9);
  ctx.restore();

  // Pure sharp text ink with tight subtle color rim
  ctx.save();
  ctx.shadowColor = `rgba(${r}, ${g}, ${b}, 0.62)`;
  ctx.shadowBlur = isWisp ? 10 : (isAmbient ? 8 : 12);
  ctx.fillStyle = isWisp
    ? `rgba(${Math.min(255, r + 125)}, ${Math.min(255, g + 125)}, ${Math.min(255, b + 125)}, 0.98)`
    : '#ffffff';
  ctx.fillText(text, w * 0.5, textY, w * 0.9);
  ctx.restore();

  if (!isWisp) {
    const lineY = isAmbient ? h * 0.67 : h * 0.76;
    const lineGrad = ctx.createLinearGradient(w * 0.20, 0, w * 0.80, 0);
    lineGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    lineGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.82)`);
    lineGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = isAmbient ? 2.0 : 2.6;
    ctx.beginPath();
    ctx.moveTo(w * 0.20, lineY);
    ctx.lineTo(w * 0.80, lineY);
    ctx.stroke();

    if (isAmbient && subLabel) {
      ctx.save();
      ctx.font = '500 22px "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans SC", "Hiragino Sans GB", sans-serif';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(2, 6, 15, 0.88)';
      ctx.strokeText(subLabel, w * 0.5, h * 0.83, w * 0.84);
      ctx.shadowColor = 'rgba(2, 6, 15, 0.92)';
      ctx.shadowBlur = 5;
      ctx.fillStyle = `rgba(${Math.min(255, r + 125)}, ${Math.min(255, g + 125)}, ${Math.min(255, b + 125)}, 0.94)`;
      ctx.fillText(subLabel, w * 0.5, h * 0.83, w * 0.84);
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isWisp ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverMotif(ctx, motif, x, y, size, colorHex) {
  const c = new THREE.Color(colorHex || 0x38ecff);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  const cx = x + size * 0.5;
  const cy = y + size * 0.44;
  const accent = `rgb(${Math.min(255, r + 90)}, ${Math.min(255, g + 90)}, ${Math.min(255, b + 90)})`;

  ctx.save();
  // Ambient stars scattered softly across artwork
  for (let i = 0; i < 18; i++) {
    const sx = x + ((i * 97 + 31) % 440) + 20;
    const sy = y + ((i * 151 + 19) % 340) + 20;
    const sr = 1.2 + (i % 3) * 0.9;
    ctx.fillStyle = `rgba(235, 250, 255, ${0.28 + (i % 4) * 0.14})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = accent;
  ctx.shadowColor = `rgba(${r}, ${g}, ${b}, 0.85)`;
  ctx.shadowBlur = 18;

  switch (motif) {
    case 'rain_leaf': {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 86, cy + 72);
      ctx.quadraticCurveTo(cx - 24, cy - 78, cx + 92, cy - 72);
      ctx.quadraticCurveTo(cx + 38, cy + 68, cx - 86, cy + 72);
      ctx.stroke();
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.18)`;
      ctx.fill();
      // Leaf central vein + falling drops
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - 80, cy + 68);
      ctx.quadraticCurveTo(cx, cy - 6, cx + 78, cy - 62);
      ctx.stroke();
      [[-45, -72], [18, -95], [64, -18], [-12, 54]].forEach(([dx, dy]) => {
        ctx.fillStyle = '#e6fbff';
        ctx.beginPath();
        ctx.arc(cx + dx, cy + dy, 6.5, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    }
    case 'dew_orb': {
      const orbGrad = ctx.createRadialGradient(cx - 22, cy - 26, 8, cx, cy, 86);
      orbGrad.addColorStop(0, '#ffffff');
      orbGrad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, 0.52)`);
      orbGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.08)`);
      ctx.fillStyle = orbGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 86, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 114, 0.2, Math.PI * 1.45);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      break;
    }
    case 'moon_bough': {
      ctx.fillStyle = '#ecf7ff';
      ctx.beginPath();
      ctx.arc(cx + 12, cy - 18, 66, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + 28, cy + 88);
      ctx.quadraticCurveTo(cx - 12, cy + 10, x + size - 36, cy + 28);
      ctx.stroke();
      break;
    }
    case 'brook_moss': {
      for (let k = 0; k < 4; k++) {
        ctx.lineWidth = 3.2 - k * 0.4;
        ctx.beginPath();
        const yy = cy - 45 + k * 34;
        ctx.moveTo(x + 48, yy);
        ctx.bezierCurveTo(cx - 50, yy - 32, cx + 50, yy + 32, x + size - 48, yy);
        ctx.stroke();
      }
      break;
    }
    case 'mush_glow': {
      ctx.lineWidth = 3.6;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.26)`;
      ctx.beginPath();
      ctx.ellipse(cx, cy - 10, 92, 46, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy - 8);
      ctx.quadraticCurveTo(cx - 12, cy + 68, cx - 22, cy + 92);
      ctx.lineTo(cx + 22, cy + 92);
      ctx.quadraticCurveTo(cx + 12, cy + 68, cx + 18, cy - 8);
      ctx.stroke();
      break;
    }
    case 'tree_rings': {
      for (let k = 1; k <= 5; k++) {
        ctx.lineWidth = 3.0 - k * 0.35;
        ctx.beginPath();
        ctx.arc(cx, cy, k * 21, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'whale_wave': {
      for (let k = 0; k < 3; k++) {
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        const yy = cy + 24 + k * 24;
        ctx.moveTo(x + 44, yy);
        ctx.quadraticCurveTo(cx, yy - 38, x + size - 44, yy);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.30)`;
      ctx.beginPath();
      ctx.moveTo(cx - 72, cy - 8);
      ctx.quadraticCurveTo(cx - 12, cy - 68, cx + 74, cy - 24);
      ctx.quadraticCurveTo(cx + 96, cy - 48, cx + 108, cy - 16);
      ctx.quadraticCurveTo(cx + 88, cy + 4, cx + 70, cy - 6);
      ctx.quadraticCurveTo(cx - 8, cy + 16, cx - 72, cy - 8);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'jelly_bubble': {
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.28)`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy - 22, 66, Math.PI, Math.PI * 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      [-42, -14, 14, 42].forEach((tx, idx) => {
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(cx + tx, cy - 20);
        ctx.bezierCurveTo(cx + tx - 16, cy + 28, cx + tx + 16, cy + 56, cx + tx + (idx - 1.5) * 6, cy + 94);
        ctx.stroke();
      });
      break;
    }
    case 'moon_rays': {
      for (let k = -2; k <= 2; k++) {
        ctx.lineWidth = 4 - Math.abs(k) * 0.6;
        ctx.beginPath();
        ctx.moveTo(cx + k * 14, y + 36);
        ctx.lineTo(cx + k * 54, cy + 96);
        ctx.stroke();
      }
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy + 72, 92, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      break;
    }
    case 'mirror_galaxy': {
      ctx.lineWidth = 2.6;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy - 12, 108, 34, -0.34 + k * 0.18, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(x + 56, cy + 54);
      ctx.lineTo(x + size - 56, cy + 54);
      ctx.stroke();
      break;
    }
    case 'crystal_chime': {
      [[-46, -12, 0.72], [0, -26, 1.0], [48, -6, 0.78]].forEach(([dx, dy, s]) => {
        ctx.save();
        ctx.translate(cx + dx, cy + dy);
        ctx.scale(s, s);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.24)`;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(0, -64);
        ctx.lineTo(32, 0);
        ctx.lineTo(0, 64);
        ctx.lineTo(-32, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });
      break;
    }
    case 'star_arch': {
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy + 28, 76, Math.PI, Math.PI * 2);
      ctx.moveTo(cx - 76, cy + 28);
      ctx.lineTo(cx - 76, cy + 92);
      ctx.moveTo(cx + 76, cy + 28);
      ctx.lineTo(cx + 76, cy + 92);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy - 6, 10, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      // Luminous butterfly silhouette fallback ('nocturne_vinyl')
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.25)`;
      ctx.lineWidth = 3.4;
      [-1, 1].forEach((side) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.bezierCurveTo(cx + side * 94, cy - 86, cx + side * 112, cy + 8, cx + side * 22, cy + 26);
        ctx.bezierCurveTo(cx + side * 74, cy + 48, cx + side * 46, cy + 96, cx, cy + 36);
        ctx.fill();
        ctx.stroke();
      });
      break;
    }
  }
  ctx.restore();
}

function makeCoverTexture(echo, customImg = null) {
  const w = 640;
  const h = 560;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const col = new THREE.Color(echo.color || 0x38ecff);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  // 1. Subtle vinyl record peeking out on the right side
  const discX = 445;
  const discY = 280;
  const discR = 198;
  const discGrad = ctx.createRadialGradient(discX, discY, 24, discX, discY, discR);
  discGrad.addColorStop(0, '#1a2433');
  discGrad.addColorStop(0.55, '#0b1018');
  discGrad.addColorStop(1, '#070b12');
  ctx.save();
  ctx.shadowColor = 'rgba(0, 4, 12, 0.72)';
  ctx.shadowBlur = 22;
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(discX, discY, discR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.4;
  for (let rad = 76; rad <= 186; rad += 14) {
    ctx.beginPath();
    ctx.arc(discX, discY, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.72)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(discX, discY, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#040914';
  ctx.beginPath();
  ctx.arc(discX, discY, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Rounded Square Album Sleeve on left-center
  const sx = 56;
  const sy = 40;
  const ssize = 480;
  const srad = 26;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 4, 12, 0.76)';
  ctx.shadowBlur = 24;
  drawRoundedRect(ctx, sx, sy, ssize, ssize, srad);
  ctx.fillStyle = '#071220';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRect(ctx, sx, sy, ssize, ssize, srad);
  ctx.clip();

  if (customImg) {
    const iw = customImg.naturalWidth || customImg.width || ssize;
    const ih = customImg.naturalHeight || customImg.height || ssize;
    const scale = Math.max(ssize / iw, ssize / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(customImg, sx + (ssize - dw) * 0.5, sy + (ssize - dh) * 0.5, dw, dh);
  } else {
    const bg = ctx.createLinearGradient(sx, sy, sx + ssize, sy + ssize);
    bg.addColorStop(0, `rgb(${Math.max(8, Math.round(r * 0.16))}, ${Math.max(18, Math.round(g * 0.22))}, ${Math.max(36, Math.round(b * 0.28))})`);
    bg.addColorStop(0.55, '#071526');
    bg.addColorStop(1, `rgb(${Math.max(6, Math.round(r * 0.12))}, ${Math.max(12, Math.round(g * 0.14))}, ${Math.max(28, Math.round(b * 0.24))})`);
    ctx.fillStyle = bg;
    ctx.fillRect(sx, sy, ssize, ssize);

    const glow = ctx.createRadialGradient(sx + ssize * 0.5, sy + ssize * 0.42, 16, sx + ssize * 0.5, sy + ssize * 0.42, ssize * 0.52);
    glow.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.34)`);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx, sy, ssize, ssize);

    drawCoverMotif(ctx, echo.coverMotif || 'nocturne_vinyl', sx, sy, ssize, echo.color);
  }

  // Bottom dark gradient scrim for editorial readability
  const scrim = ctx.createLinearGradient(0, sy + ssize * 0.48, 0, sy + ssize);
  scrim.addColorStop(0, 'rgba(2, 6, 14, 0)');
  scrim.addColorStop(0.52, 'rgba(2, 6, 14, 0.54)');
  scrim.addColorStop(1, 'rgba(2, 6, 14, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(sx, sy + ssize * 0.45, ssize, ssize * 0.55);

  // Top-right music badge
  ctx.fillStyle = 'rgba(4, 12, 24, 0.58)';
  ctx.beginPath();
  ctx.arc(sx + ssize - 40, sy + 40, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${Math.min(255, r + 90)}, ${Math.min(255, g + 90)}, ${Math.min(255, b + 90)}, 0.75)`;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.font = '600 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♪', sx + ssize - 40, sy + 41);

  // Editorial Song Title + Artist on bottom of sleeve
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0, 4, 12, 0.94)';
  ctx.shadowBlur = 10;
  ctx.font = '600 32px "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(echo.title || '《夜曲》', sx + 28, sy + ssize - 56, ssize - 56);

  ctx.font = '500 20px "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = `rgba(${Math.min(255, r + 125)}, ${Math.min(255, g + 125)}, ${Math.min(255, b + 125)}, 0.95)`;
  ctx.fillText(echo.artist || '', sx + 30, sy + ssize - 24, ssize - 60);
  ctx.restore();

  // Outer luminous border rim
  ctx.save();
  drawRoundedRect(ctx, sx, sy, ssize, ssize, srad);
  ctx.strokeStyle = `rgba(${Math.min(255, r + 80)}, ${Math.min(255, g + 80)}, ${Math.min(255, b + 80)}, 0.72)`;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Lazy 128x128 preview thumbnail generation (avoid blocking realm builds with synchronous JPEG encoding)
  let previewUrl = echo.remoteThumbUrl || '';
  let dominantColor = typeof echo.color === 'number' ? echo.color : 0x5ceeff;
  if (customImg) {
    try {
      dominantColor = extractDominantColorFromImage(customImg, dominantColor);
    } catch (_) { /* ignore dominant color extraction errors */ }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return {
    tex,
    previewUrl,
    dominantColor,
    _canvas: canvas,
    _crop: { sx, sy, ssize },
  };
}

const FALLBACK_MELODIES = [
  {
    tempo: 66, timbre: 'piano', steps: 32,
    notes: [
      [0, 587.33, 0.72, 1.8], [2, 698.46, 0.56, 1.4], [4, 880.0, 0.78, 1.8], [7, 1046.5, 0.62, 1.5],
      [10, 880.0, 0.65, 1.6], [12, 783.99, 0.58, 1.4], [14, 659.25, 0.70, 2.0],
      [16, 523.25, 0.70, 1.8], [18, 659.25, 0.55, 1.4], [20, 783.99, 0.76, 1.8], [23, 880.0, 0.65, 1.5],
      [26, 698.46, 0.68, 1.6], [28, 659.25, 0.55, 1.5], [30, 587.33, 0.74, 2.2],
    ],
  },
  {
    tempo: 74, timbre: 'musicbox', steps: 32,
    notes: [
      [0, 1046.5, 0.66, 1.1], [2, 1318.51, 0.58, 1.0], [4, 1567.98, 0.72, 1.3], [6, 1975.53, 0.55, 1.2],
      [8, 1760.0, 0.64, 1.2], [10, 1567.98, 0.54, 1.0], [12, 1318.51, 0.66, 1.4],
      [16, 987.77, 0.64, 1.1], [18, 1174.66, 0.56, 1.0], [20, 1567.98, 0.70, 1.3], [22, 1760.0, 0.58, 1.2],
      [24, 1567.98, 0.62, 1.2], [26, 1318.51, 0.54, 1.1], [28, 1174.66, 0.66, 1.6],
    ],
  },
  {
    tempo: 68, timbre: 'harp', steps: 32,
    notes: [
      [0, 440.0, 0.70, 1.8], [2, 523.25, 0.58, 1.5], [4, 659.25, 0.72, 1.6], [6, 880.0, 0.75, 1.8],
      [9, 783.99, 0.60, 1.5], [12, 659.25, 0.66, 1.7], [14, 587.33, 0.58, 1.6],
      [16, 392.0, 0.70, 1.8], [18, 493.88, 0.58, 1.5], [20, 587.33, 0.70, 1.6], [22, 783.99, 0.74, 1.8],
      [25, 659.25, 0.62, 1.6], [28, 523.25, 0.68, 2.0],
    ],
  },
  {
    tempo: 62, timbre: 'piano', steps: 32,
    notes: [
      [0, 349.23, 0.68, 2.0], [3, 523.25, 0.62, 1.6], [6, 659.25, 0.75, 1.8], [9, 880.0, 0.66, 1.7],
      [12, 783.99, 0.60, 1.5], [14, 659.25, 0.68, 1.8],
      [16, 392.0, 0.66, 2.0], [19, 587.33, 0.60, 1.6], [22, 783.99, 0.72, 1.8], [25, 880.0, 0.64, 1.6],
      [28, 698.46, 0.68, 1.8], [30, 587.33, 0.58, 2.0],
    ],
  },
  {
    tempo: 76, timbre: 'musicbox', steps: 32,
    notes: [
      [0, 659.25, 0.68, 1.2], [2, 783.99, 0.58, 1.0], [4, 987.77, 0.72, 1.2], [6, 1318.51, 0.65, 1.3],
      [8, 1174.66, 0.62, 1.1], [10, 987.77, 0.56, 1.1], [12, 880.0, 0.66, 1.4],
      [16, 659.25, 0.64, 1.2], [18, 880.0, 0.58, 1.0], [20, 987.77, 0.70, 1.2], [22, 1479.98, 0.64, 1.3],
      [24, 1318.51, 0.60, 1.2], [26, 987.77, 0.54, 1.1], [28, 783.99, 0.66, 1.6],
    ],
  },
  {
    tempo: 64, timbre: 'rhodes', steps: 32,
    notes: [
      [0, 392.0, 0.66, 2.0], [2, 493.88, 0.58, 1.6], [4, 587.33, 0.72, 1.8], [8, 739.99, 0.64, 1.8],
      [12, 659.25, 0.62, 1.6], [14, 587.33, 0.54, 1.4],
      [16, 329.63, 0.66, 2.0], [18, 493.88, 0.58, 1.6], [20, 659.25, 0.70, 1.8], [24, 587.33, 0.64, 1.8],
      [28, 493.88, 0.66, 2.2],
    ],
  },
  {
    tempo: 58, timbre: 'rhodes', steps: 32,
    notes: [
      [0, 466.16, 0.70, 2.2], [4, 587.33, 0.64, 1.8], [8, 698.46, 0.76, 2.0], [12, 880.0, 0.66, 1.9],
      [16, 783.99, 0.62, 2.0], [20, 698.46, 0.60, 1.8], [24, 587.33, 0.72, 2.0], [28, 523.25, 0.64, 2.2],
    ],
  },
  {
    tempo: 70, timbre: 'bell', steps: 32,
    notes: [
      [0, 880.0, 0.62, 1.6], [3, 1046.5, 0.56, 1.4], [6, 1174.66, 0.70, 1.7], [10, 1318.51, 0.62, 1.5],
      [14, 1046.5, 0.58, 1.6], [16, 783.99, 0.64, 1.6], [19, 987.77, 0.58, 1.4], [22, 1174.66, 0.68, 1.7],
      [26, 880.0, 0.64, 2.0],
    ],
  },
  {
    tempo: 66, timbre: 'harp', steps: 32,
    notes: [
      [0, 523.25, 0.68, 1.8], [2, 659.25, 0.58, 1.5], [4, 783.99, 0.72, 1.7], [6, 987.77, 0.64, 1.6],
      [8, 1046.5, 0.70, 1.8], [12, 880.0, 0.60, 1.6],
      [16, 440.0, 0.68, 1.8], [18, 587.33, 0.58, 1.5], [20, 783.99, 0.70, 1.7], [22, 880.0, 0.64, 1.6],
      [25, 659.25, 0.62, 1.8], [28, 523.25, 0.68, 2.2],
    ],
  },
  {
    tempo: 60, timbre: 'piano', steps: 32,
    notes: [
      [0, 622.25, 0.72, 2.0], [3, 783.99, 0.60, 1.6], [6, 932.33, 0.76, 1.8], [10, 1174.66, 0.68, 1.8],
      [13, 1046.5, 0.62, 1.6], [16, 587.33, 0.68, 2.0], [19, 783.99, 0.60, 1.6], [22, 932.33, 0.72, 1.8],
      [26, 783.99, 0.64, 1.8], [29, 622.25, 0.70, 2.2],
    ],
  },
  {
    tempo: 72, timbre: 'bell', steps: 32,
    notes: [
      [0, 1174.66, 0.64, 1.5], [2, 1479.98, 0.58, 1.3], [4, 1760.0, 0.72, 1.6], [7, 2217.46, 0.56, 1.4],
      [10, 1760.0, 0.64, 1.5], [14, 1479.98, 0.58, 1.5],
      [16, 987.77, 0.64, 1.5], [18, 1318.51, 0.58, 1.3], [20, 1479.98, 0.70, 1.6], [23, 1760.0, 0.60, 1.4],
      [26, 1318.51, 0.62, 1.6], [28, 1174.66, 0.66, 2.0],
    ],
  },
  {
    tempo: 64, timbre: 'harp', steps: 32,
    notes: [
      [0, 369.99, 0.70, 1.8], [2, 554.37, 0.60, 1.6], [4, 659.25, 0.72, 1.7], [6, 830.61, 0.66, 1.8],
      [9, 739.99, 0.62, 1.6], [12, 659.25, 0.68, 1.8],
      [16, 440.0, 0.70, 1.8], [18, 554.37, 0.60, 1.6], [20, 739.99, 0.74, 1.8], [22, 830.61, 0.68, 1.8],
      [25, 659.25, 0.62, 1.7], [28, 554.37, 0.68, 2.2],
    ],
  },
];

// 48 non-repeating Douyin viral hits (12 per realm × 4 realms, zero duplicate titles or artists across entire catalog)
export const DEFAULT_ECHOES = [
  // ==================== 1. Macro Leaf (暗夜露叶林 · 12 首) ====================
  {
    id: 'echo_leaf_rain', realmId: 'macro_leaf', pos: [0, 4.8, -14], color: 0x38ecff, coverMotif: 'rain_leaf',
    locationHint: '中央巨叶之上', title: '《晴天》', artist: '周杰伦', itunesQuery: '晴天 周杰伦', fallbackQuery: '晴天',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[0],
    copy: [
      '夜雨敲在叶脉上，前奏响起时像回到那年下课后的屋檐下，',
      '每一颗凝结在叶尖的水珠，都在替黑夜保管微光，',
      '悬停在这片露叶上，听完一段被风保存多年的青春。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_dew', realmId: 'macro_leaf', pos: [-25, 8.2, -23], color: 0x9cf7ff, coverMotif: 'dew_orb',
    locationHint: '西侧露珠圣叶', title: '《起风了》', artist: '买辣椒也用券', itunesQuery: '起风了 买辣椒也用券', fallbackQuery: '起风了',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[1],
    copy: [
      '晚风掀开夜色的一角，这一路走走停停也有过许多风景，',
      '风停在露珠表面零点一毫米处，听见时间轻轻微笑，',
      '把从前留在风里，把轻盈还给此刻飞舞的翅膀。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_moon', realmId: 'macro_leaf', pos: [27, 10.6, -21], color: 0x7acbff, coverMotif: 'moon_bough',
    locationHint: '东侧月光林梢', title: '《像晴天像雨天》', artist: '汪苏泷', itunesQuery: '像晴天像雨天 汪苏泷', fallbackQuery: '像晴天像雨天',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[2],
    copy: [
      '心跳加速的时候，连夜色里的微风都跟着变得柔软，',
      '远方树影把心动接住，折成一场恰到好处的好天气，',
      '今晚无论晴天还是雨天，都可以放心在这里多停一会儿。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_04', realmId: 'macro_leaf', pos: [-14, 6.5, -31], color: 0x62f2ff, coverMotif: 'nocturne_vinyl',
    locationHint: '西北荧光蕨叶廊', title: '《如果可以》', artist: '韦礼安', itunesQuery: '如果可以 韦礼安', fallbackQuery: '如果可以',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[3],
    copy: [
      '如果可以我想和你在月光露叶之间多飞一程，',
      '把擦肩而过的遗憾都写成夜风里发光的诗句，',
      '穿过翠绿蕨影的瞬间，所有奔赴都会有回音。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_05', realmId: 'macro_leaf', pos: [15, 7.2, -33], color: 0xa4e8ff, coverMotif: 'dew_orb',
    locationHint: '东北夜露花蕊', title: '《这世界那么多人》', artist: '莫文蔚', itunesQuery: '这世界那么多人 莫文蔚', fallbackQuery: '这世界那么多人',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[4],
    copy: [
      '这世界有那么多人，偏偏这一瞬只有你与星光悬停在此，',
      '叶尖滑落的晨露替漫长岁月留下一声温柔的叹息，',
      '多幸运曾在黑夜的某片叶子旁，听过同一阵晚风。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_06', realmId: 'macro_leaf', pos: [-33, 9.4, -10], color: 0x52e0ff, coverMotif: 'moon_rays',
    locationHint: '西南月影悬藤', title: '《永不失联的爱》', artist: '周兴哲', itunesQuery: '永不失联的爱 周兴哲', fallbackQuery: '永不失联的爱',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[5],
    copy: [
      '夜幕再深也不会迷路，因为微光始终替你亮着归途，',
      '每当翅膀划破湿润夜气，就有思念在林间悄然应答，',
      '有些声音只要听见第一句，心就会立刻安定下来。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_07', realmId: 'macro_leaf', pos: [33, 8.8, -8], color: 0x7ef5d8, coverMotif: 'rain_leaf',
    locationHint: '东南夏风叶缘', title: '《夏天的风》', artist: '温岚', itunesQuery: '夏天的风 温岚', fallbackQuery: '夏天的风',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[6],
    copy: [
      '七月的晚风轻轻吹过林梢，把温热的夏夜气息带进叶海，',
      '萤火绕着微凉水珠转圈，像记忆里再也忘不掉的黄昏，',
      '让这一缕清甜的风，吹散此刻所有未眠的倦意。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_08', realmId: 'macro_leaf', pos: [-8, 11.4, -40], color: 0xc2f0ff, coverMotif: 'star_arch',
    locationHint: '北境极高苍穹叶顶', title: '《小幸运》', artist: '田馥甄', itunesQuery: '小幸运 田馥甄', fallbackQuery: '小幸运',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[7],
    copy: [
      '原来你是我最想留住的幸运，哪怕只是一场短暂的夜飞，',
      '穿过雾气望见整片星林苏醒时，心脏也跟着轻轻震颤，',
      '与这阵微光相遇的夜晚，足够温柔很久很久。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_09', realmId: 'macro_leaf', pos: [10, 5.2, -5], color: 0x62ffd9, coverMotif: 'brook_moss',
    locationHint: '近侧苔叶微风湾', title: '《去有风的地方》', artist: '郁可唯', itunesQuery: '去有风的地方 郁可唯', fallbackQuery: '去有风的地方',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[8],
    copy: [
      '不用急着去任何目的地，先在有风的地方慢慢发会儿呆，',
      '听叶面露珠彼此碰响，连时间也变得松弛而可爱，',
      '晚风正从翅尖经过，把好心情悄悄吹向明天。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_10', realmId: 'macro_leaf', pos: [-19, 4.2, -4], color: 0x8ad8ff, coverMotif: 'mirror_galaxy',
    locationHint: '南侧浅池叶影', title: '《刻在我心底的名字》', artist: '卢广仲', itunesQuery: '刻在我心底的名字 卢广仲', fallbackQuery: '刻在我心底的名字',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[9],
    copy: [
      '刻在夜色与水面里的名字，连涟漪也舍不得将它抹去，',
      '低头掠过安静倒影，像翻开一页折叠多年的旧日记，',
      '哪怕岁月匆匆，真心动过的瞬间永远闪光。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_11', realmId: 'macro_leaf', pos: [20, 4.6, -2], color: 0x9ce2ff, coverMotif: 'crystal_chime',
    locationHint: '南东晶露花台', title: '《好想爱这个世界啊》', artist: '华晨宇', itunesQuery: '好想爱这个世界啊 华晨宇', fallbackQuery: '好想爱这个世界啊',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[10],
    copy: [
      '抱紧自己微弱却真实的心跳吧，黑夜也在悄悄偏向你，',
      '每一颗亮起来的露珠都在说，这个世界还有人温柔懂你，',
      '愿你听完这首歌，继续向着温暖的地方飞行。',
    ].join('\n'),
  },
  {
    id: 'echo_leaf_12', realmId: 'macro_leaf', pos: [2, 12.2, -39], color: 0x5ef8ff, coverMotif: 'moon_bough',
    locationHint: '远方高枝月冠', title: '《追光者》', artist: '岑宁儿', itunesQuery: '追光者 岑宁儿', fallbackQuery: '追光者',
    tag: '暗夜露叶林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[11],
    copy: [
      '我可以跟在你身后，像影子追着光梦游整片夜晚，',
      '越往高处飞越能看见萤火汇聚成河，照亮所有沉默执着，',
      '只要心里还藏着光，黑夜就不会漫长。',
    ].join('\n'),
  },

  // ==================== 2. Deep Forest (幽光古深林 · 12 首) ====================
  {
    id: 'echo_forest_brook', realmId: 'deep_forest', pos: [2, -4.5, -12], color: 0x52ffca, coverMotif: 'brook_moss',
    locationHint: '萤光溪流之上', title: '《跳楼机》', artist: 'LBI利比', itunesQuery: '跳楼机 LBI利比', fallbackQuery: '跳楼机',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[3],
    copy: [
      '情绪像夜空里的失重坠落，又在萤火亮起时被溪水轻轻托住，',
      '副歌与水波同时响起，在古林幽暗交界处轻轻回荡，',
      '让这一整段旋律的呼吸，替你接住所有情绪起伏。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_mush', realmId: 'deep_forest', pos: [-22, 8.0, -19], color: 0x3ef0b4, coverMotif: 'mush_glow',
    locationHint: '翡翠巨蘑菇顶', title: '《离别开出花》', artist: '就是南方凯', itunesQuery: '离别开出花 就是南方凯', fallbackQuery: '离别开出花',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[4],
    copy: [
      '在没人经过的深林里，每一次离别与重逢都在认真发着光，',
      '鼓点落在青苔和菌盖之上，走散的风也终于再次向你奔来，',
      '整片森林都会为你祝福下一程花开。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_canopy', realmId: 'deep_forest', pos: [23, 10.5, -17], color: 0xffc864, coverMotif: 'tree_rings',
    locationHint: '红杉枝桠间', title: '《成都》', artist: '赵雷', itunesQuery: '成都 赵雷', fallbackQuery: '成都',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[5],
    copy: [
      '木吉他拨动森林的年轮，仿佛又走在灯火微湿的夜晚街头，',
      '当你落在这截温热的红杉枝桠旁，风声也变得亲切起来，',
      '把远方的故事和晚安都轻轻挽在翼间。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_04', realmId: 'deep_forest', pos: [-14, 5.2, -31], color: 0x7effb2, coverMotif: 'rain_leaf',
    locationHint: '北方古树藤门', title: '《苹果香》', artist: '狼戈', itunesQuery: '苹果香 狼戈', fallbackQuery: '苹果香',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[0],
    copy: [
      '风里飘着远方牧歌与淡淡的苹果香，穿过古木深处的薄雾，',
      '手风琴般的旋律轻轻铺开，像记忆里永不褪色的傍晚，',
      '就算飞得再远，心里也总有一处温柔的故乡。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_05', realmId: 'deep_forest', pos: [16, 4.8, -32], color: 0x35e6ff, coverMotif: 'whale_wave',
    locationHint: '东北古潭幽谷', title: '《精卫》', artist: '30年前，50年后', itunesQuery: '精卫 30年前', fallbackQuery: '精卫',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[7],
    copy: [
      '鼓点像山林深处的潮汐般翻涌而来，热烈而义无反顾，',
      '哪怕前路幽深莫测，振翅向光的心却一刻也未曾动摇，',
      '在群萤齐飞的夜色里听见那份滚烫的勇气。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_06', realmId: 'deep_forest', pos: [-32, 11.2, -9], color: 0xffd78c, coverMotif: 'moon_bough',
    locationHint: '西侧旧舞厅树洞', title: '《漠河舞厅》', artist: '柳爽', itunesQuery: '漠河舞厅 柳爽', fallbackQuery: '漠河舞厅',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[6],
    copy: [
      '星光像老式舞厅的晚灯，落在一圈又一圈静默的树影上，',
      '思念随着缓慢节拍起舞，跨越了几十个冬天与春天，',
      '若有光落进这片森林，一定有人正温柔地想起过往。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_07', realmId: 'deep_forest', pos: [33, 6.2, -7], color: 0x9bff6e, coverMotif: 'star_arch',
    locationHint: '东侧山风石阶', title: '《奢香夫人》', artist: '凤凰传奇', itunesQuery: '奢香夫人 凤凰传奇', fallbackQuery: '奢香夫人',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[1],
    copy: [
      '落日余晖虽已沉入森林尽头，苍茫山野的旋律却豁然开朗，',
      '乌蒙山风般的壮阔合唱撞散林间夜雾，瞬间点亮整条山谷，',
      '振翅冲上枝头高处，连晚风都跟着豪迈起来。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_08', realmId: 'deep_forest', pos: [-6, 12.6, -39], color: 0x64d2ff, coverMotif: 'nocturne_vinyl',
    locationHint: '古林云冠圣坛', title: '《孤勇者》', artist: '陈奕迅', itunesQuery: '孤勇者 陈奕迅', fallbackQuery: '孤勇者',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[9],
    copy: [
      '谁说站在光里的才算英雄，穿越暗夜独飞的蝶也有自己的锋芒，',
      '每一次迎着林风振翅向上，都是写给自己的坚定誓言，',
      '去吧，整座暗夜森林都将见证你的灿烂。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_09', realmId: 'deep_forest', pos: [11, 2.4, -3], color: 0xffe4b2, coverMotif: 'moon_rays',
    locationHint: '林间初光草甸', title: '《如愿》', artist: '王菲', itunesQuery: '如愿 王菲', fallbackQuery: '如愿',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[2],
    copy: [
      '山河无恙，烟火寻常，林梢投下的月柱如旧日长辈凝望的目光，',
      '歌声干净得像穿林而过的薄霜，把每一份牵挂都温柔安放，',
      '而我们将飞向更亮更远的明日，替他们看遍繁华。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_10', realmId: 'deep_forest', pos: [-18, -1.2, 2], color: 0x74f7d4, coverMotif: 'dew_orb',
    locationHint: '南侧萤火低洼', title: '《可能》', artist: '程响', itunesQuery: '可能 程响', fallbackQuery: '可能',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[8],
    copy: [
      '可能风吹散了疲惫，也可能某座秘境的夜晚正巧为你在发光，',
      '听着这首温柔叙事般的歌，把去过没去过的地方都看一遍，',
      '每一句轻声吟唱，都在悄悄抚平夜路上的风尘。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_11', realmId: 'deep_forest', pos: [19, 1.5, 1], color: 0x8effeb, coverMotif: 'jelly_bubble',
    locationHint: '林溪雾气出口', title: '《向云端》', artist: '小霞', itunesQuery: '向云端 小霞', fallbackQuery: '向云端',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[10],
    copy: [
      '向云端，山那边，风一吹就把古林里的闷热烦恼全部打包带走，',
      '慵懒治愈的嗓音像刚醒来的林间雾气，柔软地包裹着飞行的身影，',
      '哪怕不问归期，此刻也足够自在舒展。',
    ].join('\n'),
  },
  {
    id: 'echo_forest_12', realmId: 'deep_forest', pos: [-2, 13.4, -27], color: 0xb4ffd6, coverMotif: 'tree_rings',
    locationHint: '深林中庭巨木冠', title: '《消愁》', artist: '毛不易', itunesQuery: '消愁 毛不易', fallbackQuery: '消愁',
    tag: '幽光古深林 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[11],
    copy: [
      '一杯敬过往，一杯敬远方，深林的风把心里积攒的故事慢慢摊开，',
      '低沉诚恳的木吉他和弦缓缓流出，不煽情却足以让人鼻酸，',
      '听完这一曲，就把心事交给今晚的虫鸣与星空吧。',
    ].join('\n'),
  },

  // ==================== 3. Bioluminescent Ocean (荧光深海 · 12 首) ====================
  {
    id: 'echo_ocean_coral', realmId: 'biolum_ocean', pos: [0, 4.5, -13], color: 0x2ce8ff, coverMotif: 'whale_wave',
    locationHint: '中央荧光珊瑚台', title: '《大鱼》', artist: '周深', itunesQuery: '大鱼 周深', fallbackQuery: '大鱼',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[6],
    copy: [
      '海浪无声将夜幕深深淹没，漫过天空尽头的角落，',
      '空灵的吟唱顺着荧光珊瑚蔓延，像一条温柔的大鱼游向天际，',
      '连沉默都在这片深海里自带辽阔混响。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_jelly', realmId: 'biolum_ocean', pos: [-23, 7.6, -21], color: 0xd46bff, coverMotif: 'jelly_bubble',
    locationHint: '水母漫游海域', title: '《悬溺》', artist: '葛东琪', itunesQuery: '悬溺 葛东琪', fallbackQuery: '悬溺',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[7],
    copy: [
      '我主张制止不了就放任，像失重般沉入发光的海水里，',
      '透明的水母随着旋律轻轻开合，把世俗噪音滤成柔和呼吸，',
      '穿过这片紫蓝水母海域，什么都可以不赶。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_rays', realmId: 'biolum_ocean', pos: [24, 10.0, -19], color: 0x62d8ff, coverMotif: 'moon_rays',
    locationHint: '月光海柱之下', title: '《大眠》', artist: '王心凌', itunesQuery: '大眠 王心凌', fallbackQuery: '大眠',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[8],
    copy: [
      '海底月光把每一道波光映成温柔的琉璃梦境，',
      '都说爱情像一场不愿醒来的大眠，在深水里轻轻颤动着真心，',
      '顺着这道水下光柱盘旋片刻，让旋律温柔拥抱清醒后的自己。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_04', realmId: 'biolum_ocean', pos: [-14, 5.4, -32], color: 0x3bf2ff, coverMotif: 'whale_wave',
    locationHint: '深蓝海沟边缘', title: '《海底》', artist: '一支榴莲', itunesQuery: '海底 一支榴莲', fallbackQuery: '海底',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[9],
    copy: [
      '散落的蓝光悄悄围过来拥抱，像深海告诉每一颗沉重的心：别怕，',
      '浪潮底下并不冰冷，那里长满了会发光的珊瑚与温柔的安静，',
      '人间其实还有很多人与光，正在默默期待你浮出海面。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_05', realmId: 'biolum_ocean', pos: [15, 6.2, -33], color: 0xc285ff, coverMotif: 'jelly_bubble',
    locationHint: '东北紫晶水母湾', title: '《说散就散》', artist: 'JC陈泳彤', itunesQuery: '说散就散 JC陈泳彤', fallbackQuery: '说散就散',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[3],
    copy: [
      '深海潮汐从来不问归期，该离开的浪花转身就融入远方，',
      '副歌爆发时仿佛掀翻整片蓝色海床，痛快之后只剩清澈，',
      '成长大抵就是学会与过去挥手，然后更轻盈地向前游去。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_06', realmId: 'biolum_ocean', pos: [-32, 9.8, -8], color: 0x52c8ff, coverMotif: 'dew_orb',
    locationHint: '西侧苍海礁石', title: '《蓝莲花》', artist: '许巍', itunesQuery: '蓝莲花 许巍', fallbackQuery: '蓝莲花',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[5],
    copy: [
      '没有什么能够阻挡，你对自由的向往穿破万顷幽蓝深海，',
      '吉他声清亮得像刺穿海面的晨曦，洗净一切迷茫与迟疑，',
      '心中那朵永远凋零不了的蓝莲花，正在黑暗海底静静绽放。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_07', realmId: 'biolum_ocean', pos: [33, 8.6, -7], color: 0xff8fe6, coverMotif: 'nocturne_vinyl',
    locationHint: '东侧珊瑚圣殿', title: '《诀爱》', artist: '詹雯婷', itunesQuery: '诀爱 詹雯婷', fallbackQuery: '诀爱',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[11],
    copy: [
      '宿命的高音在荧光海浪之间炸裂回荡，炽热得仿佛能融化深渊，',
      '哪怕相爱像逆风穿越风暴，也要在星光熄灭前全心燃烧一次，',
      '这股破浪而出的声浪，让整片静谧海底也沸腾了起来。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_08', realmId: 'biolum_ocean', pos: [-4, 12.0, -40], color: 0x70f5ff, coverMotif: 'moon_rays',
    locationHint: '深海穹顶月柱', title: '《海阔天空》', artist: 'Beyond', itunesQuery: '海阔天空 Beyond', fallbackQuery: '海阔天空',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[0],
    copy: [
      '多少次迎着冷眼与海浪，却从未放弃过心中那片辽阔理想，',
      '飞上海面那一道月光光柱时，全世界的风都化成了大合唱，',
      '无论未来多远，海阔天空的信念永远不会老去。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_09', realmId: 'biolum_ocean', pos: [9, 3.8, -2], color: 0x90b8ff, coverMotif: 'mirror_galaxy',
    locationHint: '海面微澜近湾', title: '《体面》', artist: '于文文', itunesQuery: '体面 于文文', fallbackQuery: '体面',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[1],
    copy: [
      '离开也要保留最后的体面，把没说完的句子交给安静海水保管，',
      '钢琴声像沉入海底的珍珠，一颗颗折射出清冷而温柔的光，',
      '谁都不必亏欠谁，学会放手本身就是一种了不起的温柔。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_10', realmId: 'biolum_ocean', pos: [-19, 3.4, 1], color: 0xff9ec4, coverMotif: 'star_arch',
    locationHint: '南西幽光海门', title: '《赤伶》', artist: 'HITA', itunesQuery: '赤伶 HITA', fallbackQuery: '赤伶',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[2],
    copy: [
      '戏腔婉转越过荧光珊瑚拱门，与海底古韵在水波里轻轻交织，',
      '台下人走过不见旧颜色，唯有水中光影仍在演绎那一抹风骨，',
      '一曲国风惊艳整片深蓝夜色，余韵绕梁久久不散。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_11', realmId: 'biolum_ocean', pos: [20, 4.0, 2], color: 0x8ce8ff, coverMotif: 'crystal_chime',
    locationHint: '南东冰蓝海晶', title: '《慢冷》', artist: '梁静茹', itunesQuery: '慢冷 梁静茹', fallbackQuery: '慢冷',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[4],
    copy: [
      '浪漫其实很容易，只是慢冷的心需要深水一般细致的倾听，',
      '清透声线把细碎委屈唱进海水里，每听一遍都像做了一场疗愈，',
      '别责怪自己慢热，真正懂你的人会陪你慢慢暖起来。',
    ].join('\n'),
  },
  {
    id: 'echo_ocean_12', realmId: 'biolum_ocean', pos: [3, 12.8, -28], color: 0xffe0a3, coverMotif: 'mush_glow',
    locationHint: '远海发光珊瑚冠', title: '《人世间》', artist: '雷佳', itunesQuery: '人世间 雷佳', fallbackQuery: '人世间',
    tag: '荧光深海 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[10],
    copy: [
      '草木会发芽，孩子会长大，世间悲欢离合终会在歌声里温和落幕，',
      '温暖大气的旋律掠过发光海面，像为风尘仆仆的旅人递上一盏灯，',
      '祝你踏过千重浪，依然能保留眼里不灭的善意与光。',
    ].join('\n'),
  },

  // ==================== 4. Starlit Crystal Lake (星河水晶谷 · 12 首) ====================
  {
    id: 'echo_star_mirror', realmId: 'starlit_ruins', pos: [0, -3.5, -4], color: 0x9aa8ff, coverMotif: 'mirror_galaxy',
    locationHint: '星河镜湖低空', title: '《若把你》', artist: 'Kirsty刘瑾睿', itunesQuery: '若把你 Kirsty刘瑾睿', fallbackQuery: '若把你',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[9],
    copy: [
      '镜湖把整条银河折叠到你翅尖下方，低空掠过便泛起涟漪，',
      '若把你比作歌，那一定是夜风吹过星湖时最干净的叹息，',
      '漫天银河与熟悉旋律正随你一起起伏。',
    ].join('\n'),
  },
  {
    id: 'echo_star_island', realmId: 'starlit_ruins', pos: [-24, 8.6, -23], color: 0xb8a8ff, coverMotif: 'crystal_chime',
    locationHint: '浮空水晶岛畔', title: '《唯一》', artist: '告五人', itunesQuery: '唯一 告五人', fallbackQuery: '唯一 Accusefive',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[10],
    copy: [
      '那些沉默漂浮的紫蓝晶石，一直以光年的节奏在彼此应答，',
      '棱角折射出微凉夜风与真诚歌声，像一场安静的偏爱，',
      '不必去成为任何人标准里的答案，你本就是星海里的唯一。',
    ].join('\n'),
  },
  {
    id: 'echo_star_arch', realmId: 'starlit_ruins', pos: [25, 11.2, -21], color: 0xffd278, coverMotif: 'star_arch',
    locationHint: '古代石拱与星海', title: '《光年之外》', artist: 'G.E.M. 邓紫棋', itunesQuery: '光年之外 邓紫棋', fallbackQuery: '光年之外',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[11],
    copy: [
      '感受停在我发端的指尖，缘分跨越了星海与光年之外，',
      '有些旋律一旦响起，就像宇宙里有人隔着银河向你挥手，',
      '放慢振翅穿过星海石拱吧，你本身就是夜色里最明亮的回响。',
    ].join('\n'),
  },
  {
    id: 'echo_star_04', realmId: 'starlit_ruins', pos: [-15, 6.2, -33], color: 0x7acbff, coverMotif: 'mirror_galaxy',
    locationHint: '北西水星轨道环', title: '《水星记》', artist: '郭顶', itunesQuery: '水星记 郭顶', fallbackQuery: '水星记',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[6],
    copy: [
      '还要多远才能进入你的心，像水星漫长而克制地围绕着光旋转，',
      '整条星谷都放慢了自转速度，陪你听完这首宇宙级别的告白，',
      '保持恰到好处的轨道飞行，本身就是一种深情而安静的陪伴。',
    ].join('\n'),
  },
  {
    id: 'echo_star_05', realmId: 'starlit_ruins', pos: [16, 7.4, -34], color: 0x62f2ff, coverMotif: 'whale_wave',
    locationHint: '北东星潮结晶湾', title: '《星辰大海》', artist: '黄霄雲', itunesQuery: '星辰大海 黄霄雲', fallbackQuery: '星辰大海',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[1],
    copy: [
      '我向你奔赴而来，你就是星辰大海，歌声响起时银河都为之亮起，',
      '千万颗破碎的水晶同时闪烁，化作指引夜行者的璀璨航标，',
      '无论前路还有多远，星辰大海终会迎接每一个追梦人。',
    ].join('\n'),
  },
  {
    id: 'echo_star_06', realmId: 'starlit_ruins', pos: [-33, 11.4, -10], color: 0xe2ccff, coverMotif: 'dew_orb',
    locationHint: '西侧苍穹遗迹', title: '《夜空中最亮的星》', artist: '逃跑计划', itunesQuery: '夜空中最亮的星 逃跑计划', fallbackQuery: '夜空中最亮的星',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[2],
    copy: [
      '夜空中最亮的星能否听清，那仰望的人心底孤独和叹息，',
      '每当我找不到存在的意义，总有那颗遥远却忠实的星亮在湖心，',
      '给我再去相信的勇气，越过谎言和疲惫拥抱你。',
    ].join('\n'),
  },
  {
    id: 'echo_star_07', realmId: 'starlit_ruins', pos: [34, 9.0, -8], color: 0xffb38a, coverMotif: 'nocturne_vinyl',
    locationHint: '东侧陨石晶柱群', title: '《天外来物》', artist: '薛之谦', itunesQuery: '天外来物 薛之谦', fallbackQuery: '天外来物',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[0],
    copy: [
      '你像天外来物一样突然降落在我平静的世界里，毫无预兆，',
      '偏偏让我甘愿交出全部戒备，穿过整座星空去靠近你的轨道，',
      '哪怕只是短暂交错，这一夜也已经足够耀眼。',
    ].join('\n'),
  },
  {
    id: 'echo_star_08', realmId: 'starlit_ruins', pos: [-6, 13.0, -41], color: 0x9eb8ff, coverMotif: 'moon_rays',
    locationHint: '银河天顶晶桥', title: '《如果呢》', artist: '郑润泽', itunesQuery: '如果呢 郑润泽', fallbackQuery: '如果呢',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[7],
    copy: [
      '如果当初没那么倔强，现在星湖上空的夜风是不是会暖一点，',
      '少年感的伤感旋律绕着水晶柱盘旋，唱尽每个不眠夜的小小遗憾，',
      '好在今夜还有音乐替我们把未完的心事温柔抱紧。',
    ].join('\n'),
  },
  {
    id: 'echo_star_09', realmId: 'starlit_ruins', pos: [11, 1.8, -1], color: 0xffdc9e, coverMotif: 'tree_rings',
    locationHint: '南东镜湖浅滩', title: '《年少有为》', artist: '李荣浩', itunesQuery: '年少有为 李荣浩', fallbackQuery: '年少有为',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[5],
    copy: [
      '假如我年少有为不自卑，或许就不会只在深夜镜湖旁偷偷回忆，',
      '克制的琴键落进水面倒影里，每个人都曾有过来不及的遗憾，',
      '愿此刻正在努力飞行的你，日后也能不负自己、不愧年华。',
    ].join('\n'),
  },
  {
    id: 'echo_star_10', realmId: 'starlit_ruins', pos: [-19, 2.2, 2], color: 0x85f2ff, coverMotif: 'rain_leaf',
    locationHint: '南西星雨长廊', title: '《江南》', artist: '林俊杰', itunesQuery: '江南 林俊杰', fallbackQuery: '江南',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[3],
    copy: [
      '风到这里就是黏，黏住过客的思念，雨到了这里也变成落星碎金，',
      '东方典雅旋律碰撞着悬浮星谷，熟悉前奏响起便是整段青春，',
      '圈圈圆圆圈圈地盘旋过星光湖面，温柔得令人舍不得离开。',
    ].join('\n'),
  },
  {
    id: 'echo_star_11', realmId: 'starlit_ruins', pos: [21, 3.2, 3], color: 0xd9b3ff, coverMotif: 'crystal_chime',
    locationHint: '东南琴音晶簇', title: '《特别的人》', artist: '方大同', itunesQuery: '特别的人 方大同', fallbackQuery: '特别的人',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[4],
    copy: [
      '爱一个人或许要忍受漫长的黑夜，可懂得你的那个特别的人终会存在，',
      'R&B 转音像银河晶簇反射的冷暖光晕，丝滑细腻直抵心底，',
      '请继续好好珍惜自己，因为你在某些人眼里本就是特别的人。',
    ].join('\n'),
  },
  {
    id: 'echo_star_12', realmId: 'starlit_ruins', pos: [2, 13.8, -28], color: 0xffb8e6, coverMotif: 'star_arch',
    locationHint: '星海拱心顶冠', title: '《偏爱》', artist: '张芸京', itunesQuery: '偏爱 张芸京', fallbackQuery: '偏爱',
    tag: '星河水晶谷 · 秘境精选', isPopHit: true, song: FALLBACK_MELODIES[8],
    copy: [
      '把昨天都作废，现在你在我眼前，哪怕星海倒转也挡不住那份偏爱，',
      '吉他强音与漫天流星齐鸣，点亮属于夜晚的一场热烈奔赴，',
      '飞向拱门最中央的光柱吧，去拥抱自己真正偏爱的一切。',
    ].join('\n'),
  },
];

/** Floating 3D audiovisual memory beacons with recognition, local audio attachment & journal persistence. */
export class EchoManager {
  constructor(scene, world, audio, stardust, glowTex, callbacks = {}, lyricScene = null) {
    this.scene = scene;
    this.lyricScene = lyricScene || scene;
    this.world = world;
    this.audio = audio;
    this.stardust = stardust;
    this.glowTex = glowTex;
    this.callbacks = callbacks;

    this.rootGroup = new THREE.Group();
    scene.add(this.rootGroup);
    this.lyricGroup = new THREE.Group();
    this.lyricScene.add(this.lyricGroup);
    this.ambientRootGroup = new THREE.Group();
    this.lyricScene.add(this.ambientRootGroup);
    this.mirageGroup = new THREE.Group();
    this.ambientRootGroup.add(this.mirageGroup);
    this.realmGroups = {};
    this.ambientRealmGroups = {};
    this.builtBeaconRealms = new Set();
    this.builtAmbientRealms = new Set();
    this.beacons = []; // live 3D beacon records
    this.floatingLyrics = []; // active 3D spatial lyric ribbons
    this.ambientLyrics = []; // live permeating ambient verse ribbons
    this.ambientCovers = []; // live permeating 3D album covers
    this.mirageCovers = []; // dynamically spawned outer-zone touchable mirage album covers
    this._mirageSpawnCooldown = 0;
    this._mirageCursor = 0;
    this._mirageSide = 1;
    this._rhythmEmitTimer = 0;
    this._rhythmRingTimer = 0;
    this.localAudioMap = new Map(); // id -> { url, name }
    this.onlineTrackMap = new Map(); // id -> { previewUrl, streamUrl, artworkUrl, thumbUrl, album, duration }
    this.onlineLyricsMap = new Map(); // id -> rawLyrics string
    this._hydratingTrackIds = new Set();
    this._hydratingLyricsIds = new Set();
    this._hydrationQueue = [];
    this._hydrationWorkerActive = false;
    this._uploadedTextures = new WeakSet();
    this._realmHydrateTimer = null;
    this._renderer = null;
    this._camera = null;
    this._lyricWarmupRT = null;
    this._rewarmQueue = [];
    this._rewarmTimer = null;
    this._partialAmbientCursor = new Map();
    this.coverCache = new Map(); // id -> { tex, previewUrl }
    this.localCoverMap = new Map(); // id -> HTMLImageElement (local upload)
    this.remoteCoverImgMap = new Map(); // id -> HTMLImageElement (CORS-safe remote art)
    this.realmSessionTracks = new Map(); // realmId -> Array<def> (local folder / Subsonic full tracks)
    this.realmDisplayPage = {};
    this._savedLrcStreams = new Set();
    let savedAutoLrc = '1';
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(AUTO_SAVE_LRC_KEY);
        if (raw !== null) savedAutoLrc = raw;
      }
    } catch (_) { /* ignore storage errors */ }
    this.autoSaveLrcEnabled = savedAutoLrc !== '0';
    this.subsonicConfig = loadSubsonicConfig();

    this._beaconCoreGeo = new THREE.OctahedronGeometry(0.62, 0);
    this._beaconRing1Geo = new THREE.TorusGeometry(1.15, 0.032, 8, 36);
    this._beaconRing2Geo = new THREE.TorusGeometry(1.48, 0.022, 8, 36);
    this._beaconLightPool = Array.from({ length: 1 }, () => {
      const pl = new THREE.PointLight(0x38ecff, 0, 16, 1.5);
      this.rootGroup.add(pl);
      return pl;
    });

    this.overlayUniforms = {
      tWorldDepth: { value: null },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 0.1 },
      uFar: { value: 320.0 },
    };

    this.ambientRibbonGeo = new THREE.PlaneGeometry(7.8, 1.68, 8, 1);
    const ambPosAttr = this.ambientRibbonGeo.attributes.position;
    for (let i = 0; i < ambPosAttr.count; i++) {
      const x = ambPosAttr.getX(i);
      ambPosAttr.setZ(i, -(x * x) * 0.020);
    }
    ambPosAttr.needsUpdate = true;

    this.ambientCoverGeo = new THREE.PlaneGeometry(3.4, 2.98, 6, 1);
    const covPosAttr = this.ambientCoverGeo.attributes.position;
    for (let i = 0; i < covPosAttr.count; i++) {
      const x = covPosAttr.getX(i);
      covPosAttr.setZ(i, -(x * x) * 0.015);
    }
    covPosAttr.needsUpdate = true;

    // 32-band Circular 3D FFT Spectrum Stage framing the currently active album cover
    this.coverSpectrumGroup = new THREE.Group();
    this.coverSpectrumGroup.visible = false;
    this.rootGroup.add(this.coverSpectrumGroup);

    const specBarGeo = new THREE.BoxGeometry(0.10, 1.0, 0.075);
    specBarGeo.translate(0, 0.5, 0);
    this.coverSpecMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coverSpecBars = new THREE.InstancedMesh(specBarGeo, this.coverSpecMat, 32);
    this.coverSpecBars.frustumCulled = false;
    this._specDummy = new THREE.Object3D();
    this._specBaseCol = new THREE.Color(0x5ceeff);
    this._specPeakCol = new THREE.Color(0xeefcff);
    this._specWorkCol = new THREE.Color();
    this._specOffset = new THREE.Vector3();
    for (let i = 0; i < 32; i++) {
      this._specDummy.position.set(0, 0, 0);
      this._specDummy.rotation.set(0, 0, 0);
      this._specDummy.scale.set(1, 0.2, 1);
      this._specDummy.updateMatrix();
      this.coverSpecBars.setMatrixAt(i, this._specDummy.matrix);
      this.coverSpecBars.setColorAt(i, this._specBaseCol);
    }
    this.coverSpecBars.instanceMatrix.needsUpdate = true;
    if (this.coverSpecBars.instanceColor) this.coverSpecBars.instanceColor.needsUpdate = true;

    this.coverSpecRingMat = new THREE.MeshBasicMaterial({
      color: 0x5ceeff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coverSpecRing = new THREE.Mesh(new THREE.TorusGeometry(2.04, 0.022, 6, 48), this.coverSpecRingMat);
    this.coverSpectrumGroup.add(this.coverSpecBars, this.coverSpecRing);

    this.activeEchoId = null;
    this.pinnedEchoId = null;
    this.isPaused = false;
    this.playbackSource = 'none'; // 'none' | 'lyric' | 'beacon' | 'pin' | 'cover'
    this.lyrics3DEnabled = true;
    this._parsedActive = null;
    this._activeEchoObj = null;
    this._activeLineIdx = -1;
    this._lyricPlayClock = 0;
    this._autoPreviewOffset = 0;
    this._lastProgressEmit = -1;
    this._touchSwitchDebounce = 0;
    this._beaconSuppressTimer = 0;
    this._tmpLocal = new THREE.Vector3();
    this._ribbonSide = 1;
    this._lastPlayerPos = new THREE.Vector3(0, 4, 8);
    this._lastFwdVec = new THREE.Vector3(0, 0, -1);
    this._lastRightVec = new THREE.Vector3(1, 0, 0);
    this._lastCameraPos = new THREE.Vector3(0, 6, 10);
    this._whisperTimer = 2.0;
    this.externalPlayerActive = false;

    this.state = this._loadState();
    const savedFav = loadSavedLxFavorites();
    if (savedFav && savedFav.tracks && savedFav.tracks.length > 0) {
      this.importLxFavoritesToRealms(
        this.world.activeRealmId || 'macro_leaf',
        savedFav.tracks,
        { listName: savedFav.listName || '洛雪收藏', persist: false, autoPlay: false, notify: false },
      );
    } else {
      this.onRealmChanged(this.world.activeRealmId || 'macro_leaf');
    }
  }

  _loadState() {
    try {
      const raw = localStorage.getItem(ECHO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            discovered: parsed.discovered || {},
            overrides: parsed.overrides || {},
            songOffsets: (parsed.songOffsets && typeof parsed.songOffsets === 'object') ? parsed.songOffsets : {},
            customEchoes: Array.isArray(parsed.customEchoes) ? parsed.customEchoes : [],
          };
        }
      }
    } catch (_) { /* ignore storage errors */ }
    return { discovered: {}, overrides: {}, songOffsets: {}, customEchoes: [] };
  }

  _saveState() {
    try {
      localStorage.setItem(ECHO_STORAGE_KEY, JSON.stringify(this.state));
    } catch (_) { /* ignore */ }
  }

  _getSongOffsetKey(title, artist, isFullTrack = false) {
    const cleanT = String(title || '').replace(/[《》〈〉「」()\s]/g, '').toLowerCase();
    const cleanA = String(artist || '').replace(/[\s·]/g, '').toLowerCase();
    const base = `${cleanT}__${cleanA}`;
    return isFullTrack ? `full::${base}` : base;
  }

  isAutoSaveLrcEnabled() {
    return Boolean(this.autoSaveLrcEnabled);
  }

  setAutoSaveLrcEnabled(flag) {
    this.autoSaveLrcEnabled = Boolean(flag);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AUTO_SAVE_LRC_KEY, this.autoSaveLrcEnabled ? '1' : '0');
      }
    } catch (_) { /* ignore storage errors */ }
  }

  async saveLyricsToLocalBridge(echoId, { overwrite = false } = {}) {
    if (!echoId) return { ok: false, error: '当前没有正在播放的曲目' };
    const echo = this.getEchoById(echoId);
    if (!echo) return { ok: false, error: '未找到曲目信息' };
    if (echo.sourceType !== 'local' || !echo.streamUrl || !echo.streamUrl.startsWith('/local-music/')) {
      return { ok: false, error: '仅来自 music/ 目录的本地歌曲支持保存为同名 .lrc' };
    }
    const lyricsText = String(echo.lyrics || '').replace(/\r\n/g, '\n').trim();
    if (!lyricsText) {
      return { ok: false, error: '当前曲目暂无可保存的歌词' };
    }
    try {
      const resp = await fetch('/local-music-save-lrc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          streamUrl: echo.streamUrl,
          lyricsText,
          overwrite: Boolean(overwrite),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data || !data.ok) {
        return { ok: false, error: (data && data.error) || '保存 .lrc 失败' };
      }
      this._savedLrcStreams.add(echo.streamUrl);
      const list = this.realmSessionTracks.get(echo.realmId) || [];
      const sessDef = list.find((d) => d && d.id === echoId);
      if (sessDef) sessDef.lyrics = lyricsText;
      return {
        ok: true,
        saved: Boolean(data.saved),
        skipped: Boolean(data.skipped),
        fileName: data.fileName || '',
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '无法连接本地桥接' };
    }
  }

  _getVisible3DDefsForRealm(realmId) {
    const defs = this._getAllDefs().filter((d) => d.realmId === realmId);
    if (defs.length <= MAX_3D_DISPLAY_PER_REALM) return defs;
    const totalPages = Math.ceil(defs.length / MAX_3D_DISPLAY_PER_REALM);
    const cur = Number(this.realmDisplayPage[realmId] || 0);
    const page = ((cur % totalPages) + totalPages) % totalPages;
    const start = page * MAX_3D_DISPLAY_PER_REALM;
    return defs.slice(start, start + MAX_3D_DISPLAY_PER_REALM);
  }

  getRealmPageInfo(realmId = this.world.activeRealmId) {
    const rid = realmId || 'macro_leaf';
    const defs = this._getAllDefs().filter((d) => d.realmId === rid);
    const totalCount = defs.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / MAX_3D_DISPLAY_PER_REALM));
    const cur = Number(this.realmDisplayPage[rid] || 0);
    const pageIdx = ((cur % totalPages) + totalPages) % totalPages;
    const visibleCount = Math.min(MAX_3D_DISPLAY_PER_REALM, Math.max(0, totalCount - pageIdx * MAX_3D_DISPLAY_PER_REALM));
    return { page: pageIdx + 1, totalPages, visibleCount, totalCount };
  }

  rotateRealm3DPage(realmId = this.world.activeRealmId) {
    const rid = realmId || 'macro_leaf';
    const infoBefore = this.getRealmPageInfo(rid);
    if (infoBefore.totalPages <= 1) return infoBefore;
    this.realmDisplayPage[rid] = (Number(this.realmDisplayPage[rid] || 0) + 1) % infoBefore.totalPages;
    this._rebuildRealmVisuals(rid);
    const visibleDefs = this._getVisible3DDefsForRealm(rid);
    for (const def of visibleDefs) {
      const echo = this._resolveEcho(def);
      if (echo.remoteArtworkUrl && !this.remoteCoverImgMap.has(echo.id) && !this.localCoverMap.has(echo.id)) {
        this._tryLoadRemoteCoverFor3D(echo.id, echo.remoteArtworkUrl);
      }
    }
    return this.getRealmPageInfo(rid);
  }

  hasSessionTracks(realmId) {
    const list = this.realmSessionTracks.get(realmId);
    return Array.isArray(list) && list.length > 0;
  }

  hasAnySessionTracks() {
    return ALL_REALM_IDS.some((rId) => this.hasSessionTracks(rId));
  }

  hasLocalSessionTracks() {
    return ALL_REALM_IDS.some((rId) =>
      (this.realmSessionTracks.get(rId) || []).some((d) => d.sourceType === 'local'),
    );
  }

  swapLocalTrackTitlesAndArtists() {
    let swappedCount = 0;
    const dirtyRealms = new Set();
    let stateModified = false;

    for (const rId of ALL_REALM_IDS) {
      const list = this.realmSessionTracks.get(rId) || [];
      for (const def of list) {
        if (!def || def.sourceType !== 'local') continue;
        const oldTitle = String(def.title || '').replace(/^[《〈]+|[》〉]+$/g, '').trim() || '未命名曲目';
        const oldArtist = String(def.artist || '').trim() || '本地原声';
        def.title = `《${oldArtist}》`;
        def.artist = oldTitle;
        def.copy = `${def.title} · ${def.artist}\n完整本地原曲正随夜蝶光翼实时共鸣。`;
        if (this.state.overrides[def.id]) {
          delete this.state.overrides[def.id].title;
          delete this.state.overrides[def.id].artist;
          stateModified = true;
        }
        const cached = this.coverCache.get(def.id);
        if (cached && cached.tex) cached.tex.dispose();
        this.coverCache.delete(def.id);
        if (!def.lyrics) {
          this.onlineLyricsMap.delete(def.id);
          this._hydratingLyricsIds.delete(def.id);
        }
        dirtyRealms.add(rId);
        swappedCount++;
      }
    }

    if (swappedCount === 0) return { count: 0 };
    if (stateModified) this._saveState();

    for (const rId of dirtyRealms) {
      this._rebuildRealmVisuals(rId);
    }
    if (this.activeEchoId) {
      this._activeEchoObj = this.getEchoById(this.activeEchoId);
      if (this._activeEchoObj) {
        if (!this._activeEchoObj.lyrics) {
          this._parsedActive = null;
          this._activeLineIdx = -99;
          this._lastProgressEmit = -1;
          if (this.callbacks.onLyricLineChanged) {
            this.callbacks.onLyricLineChanged({
              prev: '',
              curr: '♪ 正在匹配同步歌词…',
              next: `${this._activeEchoObj.title} · ${this._activeEchoObj.artist}`,
              idx: -1,
              total: 0,
              status: 'loading',
              syncStatus: 'loading',
              echo: this._activeEchoObj,
            });
          }
          this._hydrateSingleLyrics(this._activeEchoObj);
        }
        if (this.callbacks.onActiveEchoChanged) {
          this.callbacks.onActiveEchoChanged(
            this._activeEchoObj,
            false,
            this.pinnedEchoId === this.activeEchoId,
            this.playbackSource,
          );
        }
      }
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return { count: swappedCount };
  }

  attachBatchLyricsToLocalTracks(lyricItems) {
    const items = Array.isArray(lyricItems) ? lyricItems : [];
    const byKey = new Map();
    for (const item of items) {
      if (!item || !item.lyricsText) continue;
      for (const k of (item.keys || [])) {
        if (k && !byKey.has(k)) byKey.set(k, item);
      }
      const normT = toSimplifiedChinese(stripTitleDecorations(item.title || '')).replace(/[《》〈〉「」\s·]/g, '').toLowerCase();
      if (normT && !byKey.has(normT)) byKey.set(normT, item);
    }

    let totalLocal = 0;
    let matchedCount = 0;
    const updates = [];
    let activeMatched = false;

    for (const rId of ALL_REALM_IDS) {
      const list = this.realmSessionTracks.get(rId) || [];
      for (const def of list) {
        if (!def || def.sourceType !== 'local') continue;
        totalLocal++;
        const loc = this.localAudioMap.get(def.id);
        const fName = def.fileName || (loc && loc.name) || '';
        const cleanTitle = toSimplifiedChinese(String(def.title || '').replace(/[《》〈〉「」]/g, '').trim());
        const candidates = buildFuzzyLyricLookupKeys(fName, cleanTitle);
        const strippedTitleKey = toSimplifiedChinese(stripTitleDecorations(cleanTitle)).replace(/[《》〈〉「」\s·]/g, '').toLowerCase();
        if (strippedTitleKey && !candidates.includes(strippedTitleKey)) {
          candidates.push(strippedTitleKey);
        }

        let hit = null;
        for (const k of candidates) {
          if (byKey.has(k)) {
            hit = byKey.get(k);
            break;
          }
        }
        if (!hit) continue;

        def.lyrics = hit.lyricsText;
        this.onlineLyricsMap.delete(def.id);
        this._hydratingLyricsIds.delete(def.id);
        matchedCount++;
        updates.push({
          fileName: fName,
          title: cleanTitle,
          lyricsText: hit.lyricsText,
        });
        if (this.activeEchoId === def.id) {
          activeMatched = true;
        }
      }
    }

    if (activeMatched && this.activeEchoId) {
      const updated = this.getEchoById(this.activeEchoId);
      this._activeEchoObj = updated;
      this._parsedActive = updated && updated.lyrics ? parseLyrics(updated.lyrics) : null;
      this._activeLineIdx = -99;
      this._lastProgressEmit = -1;
      if (this._parsedActive) {
        this._syncAndEmitCurrentLyric();
      }
    }
    if (matchedCount > 0 && this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return { matchedCount, totalLocal, updates };
  }

  _getAllDefs() {
    const builtIns = DEFAULT_ECHOES
      .filter((e) => !this.hasSessionTracks(e.realmId))
      .map((e) => ({ ...e, isCustom: false }));
    const sessionDefs = [];
    for (const list of this.realmSessionTracks.values()) {
      for (const s of list) {
        sessionDefs.push({
          ...s,
          isCustom: false,
          isSessionTrack: true,
          song: s.song || DEFAULT_ECHOES[0].song,
        });
      }
    }
    const customs = this.state.customEchoes.map((c) => ({
      ...c,
      isCustom: true,
      song: c.song || DEFAULT_ECHOES[0].song,
    }));
    return [...builtIns, ...sessionDefs, ...customs];
  }

  _resolveEcho(def) {
    const ov = this.state.overrides[def.id] || {};
    const loc = this.localAudioMap.get(def.id);
    const online = this.onlineTrackMap.get(def.id);
    const hasTimedCopyOverride = Boolean(ov.copy && /\[\d{1,3}:\d{2}/.test(ov.copy));
    const explicitLyrics = ov.lyrics || def.lyrics || this.onlineLyricsMap.get(def.id) || (hasTimedCopyOverride ? ov.copy : '');
    const previewUrl = (online && (online.previewUrl || online.streamUrl)) || def.previewUrl || def.streamUrl || null;
    const isFullTrack = Boolean(
      loc || def.isFullTrack || def.sourceType === 'subsonic' || def.sourceType === 'audius' || def.sourceType === 'musicdl' || (online && online.isFullTrack),
    );
    const sourceType = loc ? 'local' : ((online && online.sourceType) || def.sourceType || (previewUrl ? 'itunes' : 'synth'));
    const duration = loc ? 0 : ((online && online.duration) || def.duration || (previewUrl ? 30 : 0));
    const resolvedTitle = ov.title || def.title;
    const resolvedArtist = ov.artist || def.artist;
    const songKey = this._getSongOffsetKey(resolvedTitle, resolvedArtist, isFullTrack);
    const rawSavedOffset = (this.state.songOffsets && typeof this.state.songOffsets[songKey] === 'number')
      ? this.state.songOffsets[songKey]
      : null;
    const savedSongOffset = rawSavedOffset !== null
      ? (isFullTrack ? Math.max(-30, Math.min(30, rawSavedOffset)) : rawSavedOffset)
      : null;
    return {
      ...def,
      title: resolvedTitle,
      artist: resolvedArtist,
      copy: ov.copy || def.copy,
      lyrics: explicitLyrics,
      album: (online && online.album) || def.album || '',
      duration,
      coverDataUrl: ov.coverDataUrl || def.coverDataUrl || null,
      streamUrl: previewUrl,
      previewUrl,
      fullDuration: (online && online.fullDuration) || def.fullDuration || 0,
      itunesTitle: (online && online.itunesTitle) || def.itunesTitle || '',
      itunesArtist: (online && online.itunesArtist) || def.itunesArtist || '',
      lyricOffset: typeof ov.lyricOffset === 'number' ? ov.lyricOffset : savedSongOffset,
      remoteArtworkUrl: (online && online.artworkUrl) || def.remoteArtworkUrl || null,
      remoteThumbUrl: (online && online.thumbUrl) || def.remoteThumbUrl || null,
      isFullTrack,
      sourceType,
      subsonicId: def.subsonicId || null,
      discovered: Boolean(this.state.discovered[def.id]),
      localAudioUrl: loc ? loc.url : null,
      localAudioName: loc ? loc.name : null,
    };
  }

  _createBeaconVisual(def) {
    if (!this.realmGroups[def.realmId]) {
      const rg = new THREE.Group();
      this.rootGroup.add(rg);
      this.realmGroups[def.realmId] = rg;
    }
    const parent = this.realmGroups[def.realmId];
    const g = new THREE.Group();
    g.position.set(def.pos[0], def.pos[1], def.pos[2]);
    parent.add(g);

    const colHex = def.color || 0x45eeff;
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: colHex,
      emissiveIntensity: 0.92,
      roughness: 0.12,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    const core = new THREE.Mesh(this._beaconCoreGeo, coreMat);
    g.add(core);

    const ringMat = new THREE.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring1 = new THREE.Mesh(this._beaconRing1Geo, ringMat);
    const ring2 = new THREE.Mesh(this._beaconRing2Geo, ringMat);
    ring1.rotation.x = 0.72;
    ring2.rotation.y = 0.85;
    g.add(ring1, ring2);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: colHex,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.scale.setScalar(5.8);
    g.add(halo);

    const parsed = parseLyrics(this._resolveEcho(def).copy);
    const wispText = parsed.lines.length > 0 ? parsed.lines[0].text : def.title;
    const wispTex = makeLyricTexture(wispText, colHex, 'wisp');
    const wisp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: wispTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        fog: false,
        blending: THREE.NormalBlending,
      }),
    );
    wisp.scale.set(4.1, 0.9, 1);
    wisp.position.set(0, 2.05, 0);
    g.add(wisp);

    const rec = {
      id: def.id,
      realmId: def.realmId,
      basePos: new THREE.Vector3(def.pos[0], def.pos[1], def.pos[2]),
      pos: g.position,
      color: colHex,
      group: g,
      core,
      ring1,
      ring2,
      halo,
      wisp,
      wispText,
      phase: Math.random() * Math.PI * 2,
    };
    this.beacons.push(rec);
    return rec;
  }

  _refreshBeaconWisp(id) {
    const rec = this.beacons.find((b) => b.id === id);
    const echo = this.getEchoById(id);
    if (!rec || !rec.wisp || !echo) return;
    const parsed = parseLyrics(echo.copy);
    const nextText = parsed.lines.length > 0 ? parsed.lines[0].text : echo.title;
    if (nextText === rec.wispText) return;
    rec.wispText = nextText;
    if (rec.wisp.material.map) rec.wisp.material.map.dispose();
    rec.wisp.material.map = makeLyricTexture(nextText, rec.color, 'wisp');
    rec.wisp.material.needsUpdate = true;
  }

  setLyrics3DEnabled(enabled) {
    this.lyrics3DEnabled = Boolean(enabled);
    const activeRealm = this.world.activeRealmId || 'macro_leaf';
    for (const [rId, rg] of Object.entries(this.ambientRealmGroups)) {
      rg.visible = (rId === activeRealm) && this.lyrics3DEnabled;
    }
    if (this.mirageGroup) {
      this.mirageGroup.visible = this.lyrics3DEnabled;
    }
    if (!this.lyrics3DEnabled) {
      this._clearFloatingLyrics();
      this._clearMirageCovers();
    }
  }

  _clearMirageCovers() {
    while (this.mirageCovers.length > 0) {
      const m = this.mirageCovers.pop();
      if (m.mesh && m.mesh.parent) m.mesh.parent.remove(m.mesh);
      if (m.mat) m.mat.dispose();
    }
  }

  _disposeFloatingLyric(item) {
    if (!item) return;
    if (item.mesh && item.mesh.parent) item.mesh.parent.remove(item.mesh);
    if (item.tex) item.tex.dispose();
    if (item.mat) item.mat.dispose();
    if (item.geo) item.geo.dispose();
  }

  _clearFloatingLyrics() {
    while (this.floatingLyrics.length > 0) {
      this._disposeFloatingLyric(this.floatingLyrics.pop());
    }
  }

  syncOverlayUniforms(depthTex, renderer, camera) {
    this.overlayUniforms.tWorldDepth.value = depthTex || null;
    if (renderer) {
      renderer.getDrawingBufferSize(this.overlayUniforms.uResolution.value);
    }
    if (camera) {
      this.overlayUniforms.uNear.value = camera.near;
      this.overlayUniforms.uFar.value = camera.far;
    }
  }

  _createCrispLyricMaterial(tex, initialOpacity = 0.9) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      fog: false,
      uniforms: {
        uMap: { value: tex },
        uOpacity: { value: initialOpacity },
        tWorldDepth: this.overlayUniforms.tWorldDepth,
        uResolution: this.overlayUniforms.uResolution,
        uNear: this.overlayUniforms.uNear,
        uFar: this.overlayUniforms.uFar,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vViewDist;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDist = -mvPos.z;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D uMap;
        uniform sampler2D tWorldDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uOpacity;
        varying vec2 vUv;
        varying float vViewDist;
        void main() {
          vec4 texel = texture2D(uMap, vUv);
          float alpha = texel.a * uOpacity;
          if (alpha < 0.004) discard;
          vec2 screenUv = clamp(gl_FragCoord.xy / max(vec2(1.0), uResolution), 0.001, 0.999);
          float rawD = texture2D(tWorldDepth, screenUv).x;
          float sceneDist = rawD >= 0.9999 ? 300.0 : clamp(-perspectiveDepthToViewZ(rawD, uNear, uFar), uNear, uFar);
          float occ = smoothstep(vViewDist - 1.1, vViewDist + 0.35, sceneDist);
          float vis = mix(0.08, 1.0, occ);
          gl_FragColor = vec4(texel.rgb, alpha * vis);
        }
      `,
    });
  }

  _spawn3DLyricRibbon(text, colorHex, playerPos, fwdVec, rightVec, cameraPos) {
    if (!text || !playerPos || !fwdVec || !rightVec) return;
    if (this.floatingLyrics.length >= 4) {
      this._disposeFloatingLyric(this.floatingLyrics.shift());
    }

    const geo = new THREE.PlaneGeometry(9.2, 1.75, 10, 1);
    const posAttr = geo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      // Gentle panoramic curve wrapping slightly around the butterfly's horizon
      posAttr.setZ(i, -(x * x) * 0.020);
    }
    posAttr.needsUpdate = true;

    const tex = makeLyricTexture(text, colorHex, 'hero');
    const mat = this._createCrispLyricMaterial(tex, 0.0);
    const mesh = new THREE.Mesh(geo, mat);

    const flatFwd = new THREE.Vector3(fwdVec.x, fwdVec.y * 0.35, fwdVec.z);
    if (flatFwd.lengthSq() < 1e-4) flatFwd.set(0, 0, -1);
    flatFwd.normalize();

    const flatRight = new THREE.Vector3(rightVec.x, 0, rightVec.z);
    if (flatRight.lengthSq() < 1e-4) flatRight.set(1, 0, 0);
    flatRight.normalize();

    this._ribbonSide *= -1;
    const distAhead = 8.4 + Math.random() * 2.4;
    const lateral = this._ribbonSide * (2.2 + Math.random() * 1.8);
    const height = 0.7 + Math.random() * 1.65;

    mesh.position
      .copy(playerPos)
      .addScaledVector(flatFwd, distAhead)
      .addScaledVector(flatRight, lateral);
    mesh.position.y += height;

    if (cameraPos) {
      mesh.lookAt(cameraPos);
    }
    this.lyricGroup.add(mesh);

    this.floatingLyrics.push({
      mesh,
      mat,
      geo,
      tex,
      color: colorHex || 0x38ecff,
      age: 0,
      life: 9.2,
      scattered: false,
      driftVel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.28,
        0.24 + Math.random() * 0.14,
        (Math.random() - 0.5) * 0.28,
      ),
    });
  }

  _getOrCreateCoverAsset(id) {
    if (this.coverCache.has(id)) return this.coverCache.get(id);
    const echo = this.getEchoById(id);
    if (!echo) return null;
    const customImg = this.localCoverMap.get(id) || this.remoteCoverImgMap.get(id) || null;
    const asset = makeCoverTexture(echo, customImg);
    this.coverCache.set(id, asset);

    if (echo.coverDataUrl && !this.localCoverMap.has(id)) {
      const img = new Image();
      img.onload = () => {
        this.localCoverMap.set(id, img);
        this._refreshCoverTexture(id);
      };
      img.src = echo.coverDataUrl;
    }
    return asset;
  }

  setRenderContext(renderer, camera) {
    this._renderer = renderer || null;
    this._camera = camera || null;
  }

  _ensureAssetPreview(asset) {
    if (!asset) return '';
    if (!asset.previewUrl && asset._canvas && asset._crop) {
      try {
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = 128;
        thumbCanvas.height = 128;
        const tctx = thumbCanvas.getContext('2d');
        const { sx, sy, ssize } = asset._crop;
        tctx.drawImage(asset._canvas, sx, sy, ssize, ssize, 0, 0, 128, 128);
        asset.previewUrl = thumbCanvas.toDataURL('image/jpeg', 0.86);
      } catch (_) {
        asset.previewUrl = asset.previewUrl || '';
      }
      asset._canvas = null;
      asset._crop = null;
    }
    return asset.previewUrl || '';
  }

  getCoverPreviewUrl(id) {
    const echo = this.getEchoById(id);
    if (echo && !echo.coverDataUrl && !this.localCoverMap.has(id) && echo.remoteThumbUrl) {
      return echo.remoteThumbUrl;
    }
    const asset = this._getOrCreateCoverAsset(id);
    return this._ensureAssetPreview(asset);
  }

  getSafeCoverDataUrl(id) {
    if (!id) return '';
    const asset = this._getOrCreateCoverAsset(id);
    return this._ensureAssetPreview(asset);
  }

  getDominantColor(id) {
    if (!id) return 0x5ceeff;
    const echo = this.getEchoById(id);
    const asset = this._getOrCreateCoverAsset(id);
    if (asset && typeof asset.dominantColor === 'number') return asset.dominantColor;
    return (echo && typeof echo.color === 'number') ? echo.color : 0x5ceeff;
  }

  getCoverPositionById(echoId) {
    if (!echoId) return null;
    const realmId = this.world.activeRealmId || 'macro_leaf';
    const cov = this.ambientCovers.find((c) => c.realmId === realmId && c.echoId === echoId && c.mesh);
    if (cov) return cov.mesh.position;
    const b = this.beacons.find((x) => x.realmId === realmId && x.id === echoId);
    return b ? b.pos : null;
  }

  getScenicTargets(realmId = null) {
    const rid = realmId || this.world.activeRealmId || 'macro_leaf';
    const covers = [];
    if (this.activeEchoId) {
      const activeCov = this.ambientCovers.find((c) => c.realmId === rid && c.echoId === this.activeEchoId && c.mesh);
      if (activeCov) covers.push(activeCov.mesh.position);
    }
    for (const c of this.ambientCovers) {
      if (c.realmId === rid && c.mesh && c.echoId !== this.activeEchoId) {
        covers.push(c.mesh.position);
      }
    }
    const lyrics = [];
    for (const fl of this.floatingLyrics) {
      if (fl && fl.mesh) lyrics.push(fl.mesh.position);
    }
    for (const al of this.ambientLyrics) {
      if (al.realmId === rid && al.mesh) lyrics.push(al.mesh.position);
    }
    return { covers, lyrics };
  }

  _refreshCoverTexture(id) {
    const echo = this.getEchoById(id);
    if (!echo) return;
    const prev = this.coverCache.get(id);
    const customImg = this.localCoverMap.get(id) || this.remoteCoverImgMap.get(id) || null;
    const nextAsset = makeCoverTexture(echo, customImg);
    this.coverCache.set(id, nextAsset);

    for (const c of this.ambientCovers) {
      if (c.echoId === id && c.mat && c.mat.uniforms && c.mat.uniforms.uMap) {
        c.mat.uniforms.uMap.value = nextAsset.tex;
      }
    }
    if (prev && prev.tex) prev.tex.dispose();

    if (this.activeEchoId === id && this.callbacks.onActiveEchoChanged) {
      this.callbacks.onActiveEchoChanged(echo, false, this.pinnedEchoId === id, this.playbackSource);
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
  }

  _tryLoadRemoteCoverFor3D(id, artworkUrl) {
    if (!id || !artworkUrl || this.localCoverMap.has(id) || this.remoteCoverImgMap.has(id)) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!this.localCoverMap.has(id)) {
        this.remoteCoverImgMap.set(id, img);
        this._refreshCoverTexture(id);
      }
    };
    img.onerror = () => { /* CORS unavailable: keep crisp procedural 3D vinyl cover */ };
    img.src = artworkUrl;
  }

  async _hydrateSingleLyrics(echo) {
    if (!echo || echo.lyrics || this.onlineLyricsMap.has(echo.id) || this._hydratingLyricsIds.has(echo.id)) return;
    this._hydratingLyricsIds.add(echo.id);
    try {
      let res = null;
      const liveDur = (this.activeEchoId === echo.id ? this.audio.getEchoDuration() : 0) || echo.fullDuration || echo.duration || 0;
      if (echo.sourceType === 'subsonic' && echo.subsonicId && this.subsonicConfig) {
        res = await fetchSubsonicLyrics(this.subsonicConfig, echo.subsonicId, echo.artist, echo.title);
      }
      if (!res || !res.isSynced) {
        const lrclibRes = await fetchOnlineLyrics(echo.title, echo.artist, {
          altTitle: echo.itunesTitle || '',
          altArtist: echo.itunesArtist || '',
          fullDuration: liveDur,
        });
        if (lrclibRes && lrclibRes.rawLyrics && (lrclibRes.isSynced || !res)) {
          res = lrclibRes;
        }
      }
      if ((!res || !res.isSynced) && !echo.itunesTitle && echo.sourceType === 'local') {
        try {
          const cleanT = toSimplifiedChinese(stripTitleDecorations(echo.title || ''));
          const cleanA = toSimplifiedChinese(String(echo.artist || '').trim());
          const ignoreA = !cleanA || /^(本地原声|未知歌手|未知艺术家|unknown)$/i.test(cleanA);
          const q = ignoreA ? cleanT : `${cleanT} ${cleanA}`.trim();
          const itunesList = q ? await searchOnlinePopSongs(q, { limit: 6 }) : [];
          if (Array.isArray(itunesList) && itunesList.length > 0) {
            const normT = cleanT.replace(/\s+/g, '').toLowerCase();
            const scoredItunes = [...itunesList].sort((a, b) => {
              const scoreFn = (item) => {
                const it = toSimplifiedChinese(stripTitleDecorations(item.title || '')).replace(/\s+/g, '').toLowerCase();
                let sc = it === normT ? 12 : (it.includes(normT) || normT.includes(it) ? 6 : 0);
                if (!/live|现场|dj|remix|伴奏|纯音乐/i.test(item.title || '')) sc += 4;
                return sc;
              };
              return scoreFn(b) - scoreFn(a);
            });
            const best = scoredItunes[0];
            if (best && best.itunesTitle) {
              if (!this.localCoverMap.has(echo.id) && !echo.remoteArtworkUrl && best.artworkUrl) {
                this._tryLoadRemoteCoverFor3D(echo.id, best.artworkUrl);
              }
              const bridgeRes = await fetchOnlineLyrics(echo.title, echo.artist, {
                altTitle: best.itunesTitle,
                altArtist: best.itunesArtist || '',
                fullDuration: liveDur || best.fullDuration || 0,
              });
              if (bridgeRes && bridgeRes.rawLyrics && (bridgeRes.isSynced || !res)) {
                res = bridgeRes;
              }
            }
          }
        } catch (_) { /* ignore iTunes bridge errors */ }
      }
      if (res && res.rawLyrics) {
        this.onlineLyricsMap.set(echo.id, res.rawLyrics);
        if (
          this.autoSaveLrcEnabled &&
          res.isSynced &&
          echo.sourceType === 'local' &&
          echo.streamUrl &&
          echo.streamUrl.startsWith('/local-music/') &&
          !this._savedLrcStreams.has(echo.streamUrl)
        ) {
          this._savedLrcStreams.add(echo.streamUrl);
          this.saveLyricsToLocalBridge(echo.id, { overwrite: false }).then((saveRes) => {
            if (saveRes && saveRes.ok && saveRes.saved && this.callbacks.onLrcAutoSaved) {
              this.callbacks.onLrcAutoSaved(echo, saveRes);
            }
          });
        }
        if (this.activeEchoId === echo.id) {
          const updated = this.getEchoById(echo.id);
          this._activeEchoObj = updated;
          this._parsedActive = parseLyrics(res.rawLyrics);
          this._autoPreviewOffset = updated.isFullTrack
            ? 0
            : estimatePreviewStartOffset(this._parsedActive, updated.fullDuration);
          this._activeLineIdx = -99;
          this._lastProgressEmit = -1;
          this._syncAndEmitCurrentLyric();
        }
        if (this.callbacks.onJournalUpdated) {
          this.callbacks.onJournalUpdated(this.getSnapshot());
        }
      } else if (this.activeEchoId === echo.id && (!this._parsedActive || this._parsedActive.lines.length === 0)) {
        if (this.callbacks.onLyricLineChanged) {
          this.callbacks.onLyricLineChanged({
            prev: '',
            curr: `♪ ${echo.title} · ${echo.artist}`,
            next: '暂未匹配到在线歌词 · 按 L 打开声文手账可导入 .lrc',
            idx: -1,
            total: 0,
            status: 'empty',
            syncStatus: 'empty',
            echo,
          });
        }
      }
    } catch (_) {
      if (this.activeEchoId === echo.id && (!this._parsedActive || this._parsedActive.lines.length === 0)) {
        if (this.callbacks.onLyricLineChanged) {
          this.callbacks.onLyricLineChanged({
            prev: '',
            curr: `♪ ${echo.title} · ${echo.artist}`,
            next: '暂未匹配到在线歌词 · 按 L 打开声文手账可导入 .lrc',
            idx: -1,
            total: 0,
            status: 'empty',
            syncStatus: 'empty',
            echo,
          });
        }
      }
    } finally {
      this._hydratingLyricsIds.delete(echo.id);
    }
  }

  async _hydrateSingleOnlineTrack(def) {
    if (!def || !def.itunesQuery || this.onlineTrackMap.has(def.id) || this._hydratingTrackIds.has(def.id)) {
      return null;
    }
    this._hydratingTrackIds.add(def.id);
    try {
      const resolved = this._resolveEcho(def) || def;
      const metaChanged = resolved.title !== def.title || resolved.artist !== def.artist;
      const cleanTitle = String(resolved.title || '').replace(/[《》〈〉「」]/g, '').trim();
      const cleanArtist = String(resolved.artist || '').trim();
      const lookupDef = metaChanged
        ? {
          ...def,
          title: resolved.title,
          artist: resolved.artist,
          itunesQuery: `${cleanTitle} ${cleanArtist}`.trim(),
          fallbackQuery: cleanTitle,
        }
        : def;
      const res = await hydrateEchoOnlinePreview(lookupDef);
      if (res && res.previewUrl) {
        this.onlineTrackMap.set(def.id, res);
        if (res.artworkUrl) {
          this._tryLoadRemoteCoverFor3D(def.id, res.artworkUrl);
        }
        this._refreshCoverTexture(def.id);
        const updated = this.getEchoById(def.id);
        if (updated && !updated.lyrics) {
          this._hydrateSingleLyrics(updated);
        }
        if (this.activeEchoId === def.id && updated && !updated.localAudioUrl) {
          this._activeEchoObj = updated;
          if (this._parsedActive) {
            this._autoPreviewOffset = estimatePreviewStartOffset(this._parsedActive, updated.fullDuration);
            this._lyricPlayClock = 0;
            this._activeLineIdx = -99;
            this._lastProgressEmit = -1;
          }
          if (!this.isPaused) {
            this._startPlaybackForEcho(updated);
          }
          if (this._parsedActive) {
            this._syncAndEmitCurrentLyric(0);
          }
          if (this.callbacks.onActiveEchoChanged) {
            this.callbacks.onActiveEchoChanged(updated, false, this.pinnedEchoId === def.id, this.playbackSource);
          }
        }
        if (this.callbacks.onJournalUpdated) {
          this.callbacks.onJournalUpdated(this.getSnapshot());
        }
        return res;
      }
      if (this.activeEchoId === def.id) {
        const curEcho = this.getEchoById(def.id);
        if (curEcho && !curEcho.lyrics) {
          this._hydrateSingleLyrics(curEcho);
        }
      }
    } catch (_) {
      if (this.activeEchoId === def.id) {
        const curEcho = this.getEchoById(def.id);
        if (curEcho && !curEcho.lyrics) {
          this._hydrateSingleLyrics(curEcho);
        }
      }
    }
    finally {
      this._hydratingTrackIds.delete(def.id);
    }
    return null;
  }

  _enqueueRealmHydration(realmId) {
    const defs = this._getAllDefs().filter(
      (d) => d.realmId === realmId && d.itunesQuery && !this.onlineTrackMap.has(d.id),
    );
    this._hydrationQueue = defs.map((d) => ({ id: d.id, realmId }));
    if (!this._hydrationWorkerActive && this._hydrationQueue.length > 0) {
      this._drainHydrationQueue();
    }
  }

  async _drainHydrationQueue() {
    if (this._hydrationWorkerActive) return;
    this._hydrationWorkerActive = true;
    let processed = 0;
    try {
      while (this._hydrationQueue.length > 0) {
        const next = this._hydrationQueue.shift();
        if (!next || next.realmId !== (this.world.activeRealmId || 'macro_leaf')) continue;
        if (this.onlineTrackMap.has(next.id)) continue;
        const def = this._getAllDefs().find((d) => d.id === next.id);
        if (!def) continue;
        await this._hydrateSingleOnlineTrack(def);
        processed++;
        if (this._hydrationQueue.length > 0) {
          await new Promise((r) => setTimeout(r, processed < 3 ? 160 : 480));
        }
      }
    } finally {
      this._hydrationWorkerActive = false;
    }
  }

  _hydrateRealmOnlineTracks(realmId) {
    const allDefs = this._getVisible3DDefsForRealm(realmId);
    for (const def of allDefs) {
      const echo = this._resolveEcho(def);
      if (echo.remoteArtworkUrl && !this.remoteCoverImgMap.has(echo.id) && !this.localCoverMap.has(echo.id)) {
        this._tryLoadRemoteCoverFor3D(echo.id, echo.remoteArtworkUrl);
      }
    }
    this._enqueueRealmHydration(realmId);
  }

  attachLocalCover(id, file) {
    if (!id || !file) return Promise.resolve(null);
    return new Promise((resolve) => {
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 320;
          const ctx = canvas.getContext('2d');
          const iw = img.naturalWidth || img.width || 320;
          const ih = img.naturalHeight || img.height || 320;
          const scale = Math.max(320 / iw, 320 / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          ctx.drawImage(img, (320 - dw) * 0.5, (320 - dh) * 0.5, dw, dh);
          const coverDataUrl = canvas.toDataURL('image/jpeg', 0.84);
          if (!this.state.overrides[id]) this.state.overrides[id] = {};
          this.state.overrides[id].coverDataUrl = coverDataUrl;
          this._saveState();
        } catch (_) { /* ignore storage or canvas errors */ }
        this.localCoverMap.set(id, img);
        this._refreshCoverTexture(id);
        URL.revokeObjectURL(objUrl);
        resolve(this.getEchoById(id));
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    });
  }

  _ensureRealmAmbientLyrics(realmId) {
    if (this.builtAmbientRealms.has(realmId)) return;
    this.builtAmbientRealms.add(realmId);
    this._partialAmbientCursor.delete(realmId);
    if (!this.ambientRealmGroups[realmId]) {
      const rg = new THREE.Group();
      this.ambientRootGroup.add(rg);
      this.ambientRealmGroups[realmId] = rg;
    }

    const builtLyrics = new Set(this.ambientLyrics.filter((v) => v.realmId === realmId).map((v) => v.echoId));
    const builtCovers = new Set(this.ambientCovers.filter((c) => c.realmId === realmId).map((c) => c.echoId));
    const defs = this._getVisible3DDefsForRealm(realmId);
    defs.forEach((def, echoIdx) => {
      if (!builtLyrics.has(def.id)) this._populateAmbientForEcho(def, echoIdx);
      if (!builtCovers.has(def.id)) this._populateAmbientCoversForEcho(def, echoIdx);
    });
  }

  _populateAmbientCoversForEcho(def, echoIdx = 0) {
    const realmId = def.realmId;
    if (!this.ambientRealmGroups[realmId]) {
      const rg = new THREE.Group();
      this.ambientRootGroup.add(rg);
      this.ambientRealmGroups[realmId] = rg;
    }
    const rg = this.ambientRealmGroups[realmId];
    const echo = this._resolveEcho(def);
    const cfg = REALM_SPATIAL_CONFIG[realmId] || { spawn: [0, 6.5, 12], minY: 1.5, maxY: 13.5 };
    // Zero in-scene duplication: strictly 1 unique floating 3D album cover per song
    const slots = 1;
    const goldenAngle = 2.399963229728653;
    const asset = this._getOrCreateCoverAsset(def.id);
    if (!asset) return;

    for (let slot = 0; slot < slots; slot++) {
      const basePos = new THREE.Vector3();
      if ((!def.isCustom || def.isSessionTrack) && echoIdx < 3) {
        if (echoIdx === 0) {
          basePos.set(cfg.spawn[0] + 4.8, cfg.spawn[1] + 0.8, cfg.spawn[2] - 13.5);
        } else if (echoIdx === 1) {
          basePos.set(cfg.spawn[0] - 14.5, cfg.spawn[1] + 2.1, cfg.spawn[2] - 19.0);
        } else {
          basePos.set(cfg.spawn[0] + 15.0, cfg.spawn[1] + 2.3, cfg.spawn[2] - 17.5);
        }
      } else {
        const ang = (echoIdx * 2.7 + 0.9) * goldenAngle;
        const rad = def.isCustom ? 5.2 : 3.8;
        basePos.set(
          def.pos[0] + Math.cos(ang) * rad,
          def.pos[1] + 1.3 + Math.sin(echoIdx * 1.4) * 0.8,
          def.pos[2] + Math.sin(ang) * rad,
        );
      }

      basePos.y = Math.max(cfg.minY + 0.5, Math.min(cfg.maxY, basePos.y));

      // Keep minimum 7.6m distance from existing covers, floating lyrics, and other songs' beacons
      const otherBeacons = this.beacons.filter((b) => b.realmId === realmId && b.id !== def.id);
      const neighbors = [...this.ambientCovers, ...this.ambientLyrics, ...otherBeacons];
      for (let pass = 0; pass < 8; pass++) {
        let pushed = false;
        for (const other of neighbors) {
          if (other.realmId !== realmId) continue;
          const oPos = other.basePos || other.pos;
          if (!oPos) continue;
          const minSep = other.mesh ? 7.2 : 7.6;
          const dx = basePos.x - oPos.x;
          const dy = basePos.y - oPos.y;
          const dz = basePos.z - oPos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < minSep * minSep) {
            const d = Math.sqrt(Math.max(0.01, dSq));
            const push = (minSep + 0.2 - d) * 0.68;
            if (dSq < 0.05) {
              const fallbackAng = pass * 1.3 + echoIdx * 2.1;
              basePos.x += Math.cos(fallbackAng) * 4.8;
              basePos.z += Math.sin(fallbackAng) * 4.8;
            } else {
              basePos.x += (dx / d) * push;
              basePos.y += (dy / d) * push * 0.4;
              basePos.z += (dz / d) * push;
            }
            basePos.y = Math.max(cfg.minY + 0.5, Math.min(cfg.maxY, basePos.y));
            pushed = true;
          }
        }
        if (!pushed) break;
      }

      const mat = this._createCrispLyricMaterial(asset.tex, 0.92);
      const mesh = new THREE.Mesh(this.ambientCoverGeo, mat);
      mesh.position.copy(basePos);
      rg.add(mesh);

      this.ambientCovers.push({
        echoId: def.id,
        realmId,
        slot,
        color: echo.color || 0x38ecff,
        basePos,
        mesh,
        mat,
        phase: echoIdx * 2.7 + slot * 1.93,
        cooldown: 0,
      });
    }
  }

  _disposeAmbientCoversForEcho(echoId, removeCache = false) {
    for (let i = this.ambientCovers.length - 1; i >= 0; i--) {
      const c = this.ambientCovers[i];
      if (c.echoId !== echoId) continue;
      if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
      if (c.mat) c.mat.dispose();
      this.ambientCovers.splice(i, 1);
    }
    if (removeCache) {
      const cached = this.coverCache.get(echoId);
      if (cached && cached.tex) cached.tex.dispose();
      this.coverCache.delete(echoId);
      this.localCoverMap.delete(echoId);
      this.remoteCoverImgMap.delete(echoId);
    }
  }

  _populateAmbientForEcho(def, echoIdx = 0) {
    const realmId = def.realmId;
    if (!this.ambientRealmGroups[realmId]) {
      const rg = new THREE.Group();
      this.ambientRootGroup.add(rg);
      this.ambientRealmGroups[realmId] = rg;
    }
    const rg = this.ambientRealmGroups[realmId];
    const echo = this._resolveEcho(def);
    const parsed = parseLyrics(echo.copy);
    // Zero in-scene duplication: strictly 1 unique floating 3D lyric/copy ribbon per song
    const verses = parsed.lines.length > 0 ? parsed.lines.slice(0, 1) : [{ time: 0, text: echo.title }];
    const cfg = REALM_SPATIAL_CONFIG[realmId] || { spawn: [0, 6.5, 12], minY: 1.5, maxY: 13.5 };
    const goldenAngle = 2.399963229728653;

    verses.forEach((line, lineIdx) => {
      if (!line.text) return;
      const basePos = new THREE.Vector3();

      if ((!def.isCustom || def.isSessionTrack) && echoIdx < 3) {
        if (echoIdx === 0) {
          basePos.set(cfg.spawn[0] - 1.2, cfg.spawn[1] - 0.1, cfg.spawn[2] - 11.0);
        } else if (echoIdx === 1) {
          basePos.set(cfg.spawn[0] - 11.5, cfg.spawn[1] + 1.2, cfg.spawn[2] - 16.5);
        } else {
          basePos.set(cfg.spawn[0] + 11.5, cfg.spawn[1] + 1.5, cfg.spawn[2] - 15.5);
        }
      } else {
        const ang = (echoIdx * 1.9 + 0.5) * goldenAngle;
        const rad = def.isCustom ? 4.8 : 4.2;
        basePos.set(
          def.pos[0] + Math.cos(ang) * rad,
          def.pos[1] + Math.sin(echoIdx * 1.5) * 1.6,
          def.pos[2] + Math.sin(ang) * rad,
        );
      }

      basePos.y = Math.max(cfg.minY, Math.min(cfg.maxY, basePos.y));

      // Minimum spatial separation so ribbons never overlap other ribbons, covers, or other beacons
      const otherBeacons = this.beacons.filter((b) => b.realmId === realmId && b.id !== def.id);
      const neighbors = [...this.ambientLyrics, ...this.ambientCovers, ...otherBeacons];
      for (let pass = 0; pass < 8; pass++) {
        let pushed = false;
        for (const other of neighbors) {
          if (other.realmId !== realmId) continue;
          const oPos = other.basePos || other.pos;
          if (!oPos) continue;
          const minSep = other.mesh ? 6.8 : 7.2;
          const dx = basePos.x - oPos.x;
          const dy = basePos.y - oPos.y;
          const dz = basePos.z - oPos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < minSep * minSep) {
            const d = Math.sqrt(Math.max(0.01, dSq));
            const push = (minSep + 0.2 - d) * 0.65;
            if (dSq < 0.05) {
              const fallbackAng = pass * 1.1 + echoIdx * 2.3;
              basePos.x += Math.cos(fallbackAng) * 4.2;
              basePos.z += Math.sin(fallbackAng) * 4.2;
            } else {
              basePos.x += (dx / d) * push;
              basePos.y += (dy / d) * push * 0.4;
              basePos.z += (dz / d) * push;
            }
            basePos.y = Math.max(cfg.minY, Math.min(cfg.maxY, basePos.y));
            pushed = true;
          }
        }
        if (!pushed) break;
      }

      const subLabel = `♪ ${echo.title}${echo.artist ? ` · ${echo.artist}` : ''}`;
      const tex = makeLyricTexture(line.text, echo.color || 0x38ecff, 'ambient', subLabel);
      const mat = this._createCrispLyricMaterial(tex, 0.90);
      const mesh = new THREE.Mesh(this.ambientRibbonGeo, mat);
      mesh.position.copy(basePos);
      rg.add(mesh);

      this.ambientLyrics.push({
        echoId: def.id,
        realmId,
        lineIdx,
        text: line.text,
        color: echo.color || 0x38ecff,
        basePos,
        mesh,
        mat,
        tex,
        phase: echoIdx * 2.1 + lineIdx * 1.37,
        cooldown: 0,
      });
    });
  }

  _disposeAmbientForEcho(echoId) {
    for (let i = this.ambientLyrics.length - 1; i >= 0; i--) {
      const v = this.ambientLyrics[i];
      if (v.echoId !== echoId) continue;
      if (v.mesh && v.mesh.parent) v.mesh.parent.remove(v.mesh);
      if (v.tex) v.tex.dispose();
      if (v.mat) v.mat.dispose();
      this.ambientLyrics.splice(i, 1);
    }
  }

  _ensureRealmBeacons(realmId) {
    if (this.builtBeaconRealms.has(realmId)) return;
    this.builtBeaconRealms.add(realmId);
    const builtIds = new Set(this.beacons.filter((b) => b.realmId === realmId).map((b) => b.id));
    const defs = this._getVisible3DDefsForRealm(realmId);
    for (const def of defs) {
      if (!builtIds.has(def.id)) this._createBeaconVisual(def);
    }
  }

  _uploadGroupTextures(root, renderer) {
    if (!root || !renderer || typeof renderer.initTexture !== 'function') return;
    root.traverse((obj) => {
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      for (const m of mats) {
        if (!m) continue;
        const mapTex = m.map || (m.uniforms && m.uniforms.uMap ? m.uniforms.uMap.value : null);
        if (mapTex && !this._uploadedTextures.has(mapTex)) {
          this._uploadedTextures.add(mapTex);
          try {
            renderer.initTexture(mapTex);
          } catch (_) { /* ignore texture pre-upload errors */ }
        }
      }
    });
  }

  _warmLyricSceneOffscreen(realmId, renderer = null, camera = null) {
    const r = renderer || this._renderer;
    const c = camera || this._camera;
    if (!r) return;
    const activeRealm = this.world.activeRealmId || 'macro_leaf';
    const rg = this.realmGroups[realmId];
    const ambGroup = this.ambientRealmGroups[realmId];
    this._uploadGroupTextures(rg, r);
    this._uploadGroupTextures(ambGroup, r);
    if (!c || !ambGroup) return;

    const savedVis = new Map();
    for (const [id, grp] of Object.entries(this.ambientRealmGroups)) {
      savedVis.set(id, grp.visible);
      grp.visible = id === realmId;
    }
    const canOffscreen = typeof r.setRenderTarget === 'function'
      && typeof r.getRenderTarget === 'function'
      && typeof r.render === 'function';
    const prevRT = canOffscreen ? r.getRenderTarget() : null;
    try {
      if (typeof r.compile === 'function') {
        r.compile(this.lyricScene, c);
      }
      if (canOffscreen) {
        if (!this._lyricWarmupRT) {
          this._lyricWarmupRT = new THREE.WebGLRenderTarget(16, 16);
        }
        r.setRenderTarget(this._lyricWarmupRT);
        r.render(this.lyricScene, c);
      }
    } catch (_) { /* ignore lyric warmup errors */ } finally {
      if (canOffscreen) {
        try { r.setRenderTarget(prevRT); } catch (_) { /* ignore */ }
      }
      for (const [id, vis] of savedVis.entries()) {
        if (this.ambientRealmGroups[id]) {
          this.ambientRealmGroups[id].visible = id === activeRealm ? (this.lyrics3DEnabled && vis) : vis;
        }
      }
      if (rg) rg.visible = realmId === (this.world.activeRealmId || 'macro_leaf');
      ambGroup.visible = (realmId === (this.world.activeRealmId || 'macro_leaf')) && this.lyrics3DEnabled;
    }
  }

  _buildRealmAmbientBatch(realmId, maxPerCall = 4) {
    const activeRealm = this.world.activeRealmId || 'macro_leaf';
    if (!this.ambientRealmGroups[realmId]) {
      const rg = new THREE.Group();
      rg.visible = (realmId === activeRealm) && this.lyrics3DEnabled;
      this.ambientRootGroup.add(rg);
      this.ambientRealmGroups[realmId] = rg;
    }
    const defs = this._getVisible3DDefsForRealm(realmId);
    const startIdx = this._partialAmbientCursor.get(realmId) || 0;
    const endIdx = Math.min(defs.length, startIdx + maxPerCall);
    const builtBeacons = new Set(this.beacons.filter((b) => b.realmId === realmId).map((b) => b.id));
    const builtLyrics = new Set(this.ambientLyrics.filter((v) => v.realmId === realmId).map((v) => v.echoId));
    const builtCovers = new Set(this.ambientCovers.filter((c) => c.realmId === realmId).map((c) => c.echoId));

    for (let i = startIdx; i < endIdx; i++) {
      const def = defs[i];
      if (!builtBeacons.has(def.id)) {
        this._createBeaconVisual(def);
        builtBeacons.add(def.id);
      }
      if (!builtLyrics.has(def.id)) {
        this._populateAmbientForEcho(def, i);
        builtLyrics.add(def.id);
      }
      if (!builtCovers.has(def.id)) {
        this._populateAmbientCoversForEcho(def, i);
        builtCovers.add(def.id);
      }
    }

    if (this.realmGroups[realmId]) {
      this.realmGroups[realmId].visible = realmId === (this.world.activeRealmId || 'macro_leaf');
    }
    if (this.ambientRealmGroups[realmId]) {
      this.ambientRealmGroups[realmId].visible = (realmId === (this.world.activeRealmId || 'macro_leaf')) && this.lyrics3DEnabled;
    }

    if (endIdx >= defs.length) {
      this.builtBeaconRealms.add(realmId);
      this.builtAmbientRealms.add(realmId);
      this._partialAmbientCursor.delete(realmId);
      return true;
    }
    this._partialAmbientCursor.set(realmId, endIdx);
    return false;
  }

  _enqueueRealmRewarm(realmId) {
    if (!realmId || realmId === (this.world.activeRealmId || 'macro_leaf')) return;
    if (!this._rewarmQueue.includes(realmId)) {
      this._rewarmQueue.push(realmId);
    }
    if (!this._rewarmTimer) {
      this._rewarmTimer = setTimeout(() => this._pumpRealmRewarm(), 60);
    }
  }

  _pumpRealmRewarm() {
    this._rewarmTimer = null;
    while (this._rewarmQueue.length > 0) {
      const rId = this._rewarmQueue[0];
      if (this.builtBeaconRealms.has(rId) && this.builtAmbientRealms.has(rId)) {
        this._warmLyricSceneOffscreen(rId);
        this._rewarmQueue.shift();
        continue;
      }
      const done = this._buildRealmAmbientBatch(rId, 4);
      if (done) {
        this._warmLyricSceneOffscreen(rId);
        this._rewarmQueue.shift();
      }
      break;
    }
    if (this._rewarmQueue.length > 0) {
      this._rewarmTimer = setTimeout(() => this._pumpRealmRewarm(), 45);
    }
  }

  prewarmRealm(realmId, renderer = null, camera = null) {
    if (renderer) this._renderer = renderer;
    if (camera) this._camera = camera;
    const activeRealm = this.world.activeRealmId || 'macro_leaf';
    this._ensureRealmBeacons(realmId);
    this._ensureRealmAmbientLyrics(realmId);
    if (this.realmGroups[realmId]) {
      this.realmGroups[realmId].visible = realmId === activeRealm;
    }
    const ambGroup = this.ambientRealmGroups[realmId];
    if (ambGroup) {
      ambGroup.visible = (realmId === activeRealm) && this.lyrics3DEnabled;
    }
    this._warmLyricSceneOffscreen(realmId, this._renderer, this._camera);
  }

  onRealmChanged(realmId) {
    this._clearFloatingLyrics();
    this._clearMirageCovers();
    this._ensureRealmBeacons(realmId);
    this._ensureRealmAmbientLyrics(realmId);
    for (const [rId, rg] of Object.entries(this.realmGroups)) {
      rg.visible = rId === realmId;
    }
    for (const [rId, rg] of Object.entries(this.ambientRealmGroups)) {
      rg.visible = (rId === realmId) && this.lyrics3DEnabled;
    }
    if (this.activeEchoId && !this.pinnedEchoId) {
      const cur = this.getEchoById(this.activeEchoId);
      if (!cur || cur.realmId !== realmId) {
        this._deactivateEcho();
      }
    }
    if (this._realmHydrateTimer) {
      clearTimeout(this._realmHydrateTimer);
      this._realmHydrateTimer = null;
    }
    this._realmHydrateTimer = setTimeout(() => {
      this._realmHydrateTimer = null;
      if (this.world.activeRealmId === realmId) {
        this._hydrateRealmOnlineTracks(realmId);
      }
    }, 380);
  }

  getEchoById(id) {
    const def = this._getAllDefs().find((e) => e.id === id);
    return def ? this._resolveEcho(def) : null;
  }

  getSnapshot() {
    return this._getAllDefs().map((d) => this._resolveEcho(d));
  }

  getDiscoveredCount() {
    const defs = this._getAllDefs();
    return defs.reduce((acc, d) => acc + (this.state.discovered[d.id] ? 1 : 0), 0);
  }

  _startPlaybackForEcho(echo) {
    const audioSrc = echo.localAudioUrl || echo.streamUrl;
    if (audioSrc) {
      const corsSafe = Boolean(
        echo.sourceType === 'local' ||
        echo.sourceType === 'subsonic' ||
        echo.sourceType === 'audius' ||
        echo.sourceType === 'musicdl' ||
        /^https?:\/\/[^/]+\.(?:itunes\.apple\.com|mzstatic\.com)\//i.test(audioSrc),
      );
      this.audio.playLocalAudio(echo.id, audioSrc, () => {
        if (this.activeEchoId === echo.id) {
          this.audio.startEchoSong(echo.id, echo.song);
        }
      }, { corsSafe });
    } else {
      this.audio.stopLocalAudio();
      this.audio.startEchoSong(echo.id, echo.song);
    }
  }

  _activateEcho(id, isPinned = false, opts = {}) {
    const echo = this.getEchoById(id);
    if (!echo) return;
    const triggerSource = opts.triggerSource || (isPinned ? 'pin' : 'beacon');
    const startLineIdx = opts.startLineIdx || 0;

    const isNew = !this.state.discovered[id];
    if (isNew) {
      this.state.discovered[id] = { firstSeen: Date.now() };
      this._saveState();
      const rec = this.beacons.find((b) => b.id === id);
      if (rec) {
        this.stardust.burst(rec.pos, 26, 5.0);
        this.world.spawnCausticRing(rec.pos, new THREE.Vector3(0, 1, 0), 4.2, echo.color || 0x45eeff);
      }
    }
    this.activeEchoId = id;
    this.isPaused = false;
    this.playbackSource = triggerSource;
    this._activeEchoObj = echo;
    this._parsedActive = echo.lyrics ? parseLyrics(echo.lyrics) : null;
    this._autoPreviewOffset = (this._parsedActive && !echo.isFullTrack)
      ? estimatePreviewStartOffset(this._parsedActive, echo.fullDuration)
      : 0;
    this._activeLineIdx = -99;
    this._lastProgressEmit = -1;
    this._lyricPlayClock = (this._parsedActive && !this._parsedActive.isTimed && startLineIdx > 0)
      ? startLineIdx * 3.4 + 0.05
      : 0;
    const def = this._getAllDefs().find((e) => e.id === id);
    this._startPlaybackForEcho(echo);
    const awaitingTrackMeta = !echo.localAudioUrl && !echo.previewUrl && def && def.itunesQuery;
    if (awaitingTrackMeta) {
      this._hydrateSingleOnlineTrack(def);
    }
    if (!this._parsedActive || this._parsedActive.lines.length === 0) {
      if (this.callbacks.onLyricLineChanged) {
        this.callbacks.onLyricLineChanged({
          prev: '',
          curr: '♪ 正在匹配同步歌词…',
          next: `${echo.title} · ${echo.artist}`,
          idx: -1,
          total: 0,
          status: 'loading',
          syncStatus: 'loading',
          echo,
        });
      }
      if (!awaitingTrackMeta) {
        this._hydrateSingleLyrics(echo);
      }
    } else {
      this._syncAndEmitCurrentLyric();
    }
    if (this.callbacks.onPauseStateChanged) {
      this.callbacks.onPauseStateChanged(false);
    }
    if (this.callbacks.onActiveEchoChanged) {
      this.callbacks.onActiveEchoChanged(echo, isNew, isPinned, triggerSource);
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
  }

  _deactivateEcho() {
    if (!this.activeEchoId) return;
    this.activeEchoId = null;
    this.isPaused = false;
    this.playbackSource = 'none';
    this._activeEchoObj = null;
    this._parsedActive = null;
    this._activeLineIdx = -1;
    this._lyricPlayClock = 0;
    this.audio.stopEchoSong(true);
    this.audio.stopLocalAudio();
    if (this.callbacks.onPauseStateChanged) {
      this.callbacks.onPauseStateChanged(false);
    }
    if (this.callbacks.onActiveEchoChanged) {
      this.callbacks.onActiveEchoChanged(null, false, false, 'none');
    }
    if (this.callbacks.onLyricLineChanged) {
      this.callbacks.onLyricLineChanged(null);
    }
  }

  togglePause() {
    if (!this.activeEchoId) return false;
    this.isPaused = !this.isPaused;
    if (this.isPaused) {
      this.audio.pauseEchoPlayback();
    } else {
      this.audio.resumeEchoPlayback();
    }
    if (this.callbacks.onPauseStateChanged) {
      this.callbacks.onPauseStateChanged(this.isPaused);
    }
    return this.isPaused;
  }

  switchTrack(delta = 1) {
    const realmId = this.world.activeRealmId || 'macro_leaf';
    let list = this._getAllDefs().filter((d) => d.realmId === realmId);
    if (list.length === 0) list = this._getAllDefs();
    if (list.length === 0) return null;
    const curIdx = list.findIndex((d) => d.id === this.activeEchoId);
    const nextIdx = curIdx === -1 ? 0 : (curIdx + delta + list.length) % list.length;
    const nextDef = list[nextIdx];
    const nextSource = this.playbackSource === 'none' ? 'cover' : this.playbackSource;
    const wasPinned = Boolean(this.pinnedEchoId);
    if (wasPinned) {
      this.pinnedEchoId = nextDef.id;
    }
    this._activateEcho(nextDef.id, wasPinned, {
      triggerSource: nextSource,
      startLineIdx: 0,
    });
    return this.getEchoById(nextDef.id);
  }

  seekProgress(ratio) {
    if (!this.activeEchoId) return;
    const r = Math.max(0, Math.min(1, ratio));
    const seekedAudio = this.audio.seekEchoPlayback(r);
    if (seekedAudio && this.audio._localAudio) {
      this._lyricPlayClock = this.audio._localAudio.currentTime || 0;
    } else if (this._parsedActive && this._parsedActive.lines.length > 0) {
      this._lyricPlayClock = r * (this._parsedActive.lines.length * 3.4);
    }
    this._activeLineIdx = -99;
    this._lastProgressEmit = -1;
    this._syncAndEmitCurrentLyric();
  }

  _getEffectiveLyricOffset(echo = this._activeEchoObj, parsed = this._parsedActive) {
    if (!echo || !parsed) return 0;
    if (typeof echo.lyricOffset === 'number') {
      return echo.lyricOffset;
    }
    const isFull = Boolean(echo.isFullTrack);
    const lines = parsed.lines || [];
    const maxTime = lines.length > 0 ? lines[lines.length - 1].time : 0;
    const audioDur = this.audio.getEchoDuration() || echo.duration || 30;
    const isPreviewMode = Boolean(!isFull && parsed.isTimed && maxTime > audioDur + 12);
    const baseOffset = isPreviewMode ? this._autoPreviewOffset : 0;
    return baseOffset + (parsed.offsetSec || 0);
  }

  getEffectiveLyricOffset() {
    return Math.round(this._getEffectiveLyricOffset() * 10) / 10;
  }

  nudgeLyricOffset(deltaSec) {
    if (!this.activeEchoId || !this._activeEchoObj) return 0;
    const id = this.activeEchoId;
    const cur = this._getEffectiveLyricOffset();
    const lines = (this._parsedActive && this._parsedActive.lines) || [];
    const maxTime = lines.length > 0 ? lines[lines.length - 1].time : 180;
    const isFull = Boolean(this._activeEchoObj.isFullTrack);
    const minVal = isFull ? -30 : 0;
    const maxVal = isFull ? 30 : Math.max(30, Math.round(maxTime) - 4);
    const nextVal = Math.max(minVal, Math.min(maxVal, Math.round((cur + deltaSec) * 10) / 10));
    if (!this.state.overrides[id]) this.state.overrides[id] = {};
    this.state.overrides[id].lyricOffset = nextVal;
    if (!this.state.songOffsets) this.state.songOffsets = {};
    this.state.songOffsets[this._getSongOffsetKey(this._activeEchoObj.title, this._activeEchoObj.artist, isFull)] = nextVal;
    this._saveState();
    this._activeEchoObj = this.getEchoById(id);
    this._activeLineIdx = -99;
    this._lastProgressEmit = -1;
    this._syncAndEmitCurrentLyric();
    return nextVal;
  }

  snapToLyricDelta(lineDelta = 1) {
    if (!this.activeEchoId || !this._activeEchoObj || !this._parsedActive) return null;
    const { isTimed, lines } = this._parsedActive;
    if (!lines || lines.length === 0) return null;
    const curIdx = this._activeLineIdx >= 0 ? this._activeLineIdx : 0;
    const targetIdx = Math.max(0, Math.min(lines.length - 1, curIdx + lineDelta));

    const audioTime = this.audio.getSyncedPlaybackTime();
    const elapsed = audioTime !== null ? audioTime : (this._lyricPlayClock || 0);

    const id = this.activeEchoId;
    const isFull = Boolean(this._activeEchoObj.isFullTrack);
    const minVal = isFull ? -30 : 0;
    const maxTime = lines[lines.length - 1].time || 180;
    const maxVal = isFull ? 30 : Math.max(30, Math.round(maxTime) - 4);

    let nextOffset = 0;
    if (isTimed) {
      nextOffset = Math.round((lines[targetIdx].time - elapsed - 0.15) * 10) / 10;
    } else {
      nextOffset = Math.round((targetIdx * 3.4 - elapsed + 0.1) * 10) / 10;
    }
    nextOffset = Math.max(minVal, Math.min(maxVal, nextOffset));
    if (!this.state.overrides[id]) this.state.overrides[id] = {};
    this.state.overrides[id].lyricOffset = nextOffset;
    if (!this.state.songOffsets) this.state.songOffsets = {};
    this.state.songOffsets[this._getSongOffsetKey(this._activeEchoObj.title, this._activeEchoObj.artist, isFull)] = nextOffset;
    this._saveState();
    this._activeEchoObj = this.getEchoById(id);
    this._activeLineIdx = -99;
    this._lastProgressEmit = -1;
    this._syncAndEmitCurrentLyric(elapsed);
    return { line: lines[targetIdx].text, offset: nextOffset };
  }

  cycleLyricLandmark() {
    if (!this.activeEchoId || !this._activeEchoObj || !this._parsedActive) {
      return { offset: 0, label: '从头 00:00' };
    }
    const id = this.activeEchoId;
    const cur = this._getEffectiveLyricOffset();
    const chorus = detectChorusStartOffset(this._parsedActive);
    const isFull = Boolean(this._activeEchoObj.isFullTrack);

    if (isFull) {
      return { offset: this.resetLyricOffset(), label: '原轴 0s' };
    }

    const candidates = [{ offset: 0, label: '从头' }, { offset: 30, label: '30秒' }];
    if (chorus !== null && chorus > 0 && Math.abs(chorus - 30) >= 3) {
      candidates.push({ offset: chorus, label: '副歌' });
    }
    candidates.sort((a, b) => a.offset - b.offset);

    let pickIdx = candidates.findIndex((c) => c.offset > cur + 1.5);
    if (pickIdx === -1) pickIdx = 0;
    const picked = candidates[pickIdx];

    if (!this.state.overrides[id]) this.state.overrides[id] = {};
    this.state.overrides[id].lyricOffset = picked.offset;
    if (!this.state.songOffsets) this.state.songOffsets = {};
    this.state.songOffsets[this._getSongOffsetKey(this._activeEchoObj.title, this._activeEchoObj.artist, isFull)] = picked.offset;
    this._saveState();
    this._activeEchoObj = this.getEchoById(id);
    this._activeLineIdx = -99;
    this._syncAndEmitCurrentLyric();
    return picked;
  }

  getActiveLyricPickerData() {
    if (!this.activeEchoId || !this._activeEchoObj || !this._parsedActive) return null;
    const lines = this._parsedActive.lines || [];
    if (lines.length === 0) return null;
    return {
      echoId: this.activeEchoId,
      title: this._activeEchoObj.title,
      artist: this._activeEchoObj.artist,
      isFullTrack: Boolean(this._activeEchoObj.isFullTrack),
      isTimed: Boolean(this._parsedActive.isTimed),
      activeIdx: this._activeLineIdx,
      currentOffset: this.getEffectiveLyricOffset(),
      chorusOffset: detectChorusStartOffset(this._parsedActive),
      lines: lines.map((l, idx) => ({ idx, time: l.time, text: l.text })),
    };
  }

  alignToLyricIndex(lineIdx) {
    if (!this.activeEchoId || !this._activeEchoObj || !this._parsedActive) return null;
    const { isTimed, lines } = this._parsedActive;
    if (!lines || lines.length === 0) return null;
    const targetIdx = Math.max(0, Math.min(lines.length - 1, Math.floor(Number(lineIdx) || 0)));

    const audioTime = this.audio.getSyncedPlaybackTime();
    const elapsed = audioTime !== null ? audioTime : (this._lyricPlayClock || 0);

    const id = this.activeEchoId;
    const isFull = Boolean(this._activeEchoObj.isFullTrack);
    const minVal = isFull ? -30 : 0;
    const maxTime = lines[lines.length - 1].time || 180;
    const maxVal = isFull ? 30 : Math.max(30, Math.round(maxTime) - 4);

    let nextOffset = isTimed
      ? Math.round((lines[targetIdx].time - elapsed) * 10) / 10
      : Math.round((targetIdx * 3.4 - elapsed) * 10) / 10;
    nextOffset = Math.max(minVal, Math.min(maxVal, nextOffset));

    if (!this.state.overrides[id]) this.state.overrides[id] = {};
    this.state.overrides[id].lyricOffset = nextOffset;
    if (!this.state.songOffsets) this.state.songOffsets = {};
    this.state.songOffsets[this._getSongOffsetKey(this._activeEchoObj.title, this._activeEchoObj.artist, isFull)] = nextOffset;
    this._saveState();
    this._activeEchoObj = this.getEchoById(id);
    this._activeLineIdx = -99;
    this._lastProgressEmit = -1;
    this._syncAndEmitCurrentLyric(elapsed);
    return { line: lines[targetIdx].text, offset: nextOffset, idx: targetIdx };
  }

  setLyricOffsetAbsolute(offsetSec) {
    if (!this.activeEchoId || !this._activeEchoObj || !this._parsedActive) return 0;
    const id = this.activeEchoId;
    const lines = (this._parsedActive && this._parsedActive.lines) || [];
    const maxTime = lines.length > 0 ? lines[lines.length - 1].time : 180;
    const isFull = Boolean(this._activeEchoObj.isFullTrack);
    const minVal = isFull ? -30 : 0;
    const maxVal = isFull ? 30 : Math.max(30, Math.round(maxTime) - 4);
    const nextVal = Math.max(minVal, Math.min(maxVal, Math.round(Number(offsetSec || 0) * 10) / 10));

    if (!this.state.overrides[id]) this.state.overrides[id] = {};
    this.state.overrides[id].lyricOffset = nextVal;
    if (!this.state.songOffsets) this.state.songOffsets = {};
    this.state.songOffsets[this._getSongOffsetKey(this._activeEchoObj.title, this._activeEchoObj.artist, isFull)] = nextVal;
    this._saveState();
    this._activeEchoObj = this.getEchoById(id);
    this._activeLineIdx = -99;
    this._lastProgressEmit = -1;
    this._syncAndEmitCurrentLyric();
    return nextVal;
  }

  resetLyricOffset() {
    if (!this.activeEchoId) return 0;
    const id = this.activeEchoId;
    const curObj = this._activeEchoObj || this.getEchoById(id);
    if (this.state.overrides[id]) {
      delete this.state.overrides[id].lyricOffset;
    }
    if (curObj && this.state.songOffsets) {
      delete this.state.songOffsets[this._getSongOffsetKey(curObj.title, curObj.artist, Boolean(curObj.isFullTrack))];
    }
    this._saveState();
    this._activeEchoObj = this.getEchoById(id);
    this._activeLineIdx = -99;
    this._syncAndEmitCurrentLyric();
    return this.getEffectiveLyricOffset();
  }

  getPlaybackProgress() {
    if (!this.activeEchoId) {
      return { current: 0, duration: 0, ratio: 0, paused: false };
    }
    const audioTime = this.audio.getSyncedPlaybackTime();
    if (audioTime !== null) {
      const readyDur = this.audio.getEchoDuration();
      const fallbackDur = (this._activeEchoObj && this._activeEchoObj.isFullTrack) ? 180 : 30;
      const metaDur = readyDur > 0
        ? readyDur
        : ((this._activeEchoObj && this._activeEchoObj.duration) ? this._activeEchoObj.duration : fallbackDur);
      const cur = Math.min(metaDur, audioTime);
      return {
        current: cur,
        duration: metaDur,
        ratio: metaDur > 0 ? Math.max(0, Math.min(1, cur / metaDur)) : 0,
        paused: this.isPaused,
      };
    }
    const lineCount = (this._parsedActive && this._parsedActive.lines.length) ? this._parsedActive.lines.length : 6;
    const dur = lineCount * 3.4;
    const cur = this._lyricPlayClock % dur;
    return {
      current: cur,
      duration: dur,
      ratio: dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0,
      paused: this.isPaused,
    };
  }

  pinEcho(id) {
    if (!id || this.pinnedEchoId === id) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
      return null;
    }
    this.pinnedEchoId = id;
    this._activateEcho(id, true, { triggerSource: 'pin' });
    return this.getEchoById(id);
  }

  clearPin() {
    this.pinnedEchoId = null;
    this.playbackSource = 'none';
    this._deactivateEcho();
  }

  updateEchoMeta(id, { title, artist, copy, lyrics }) {
    const prevEcho = this.getEchoById(id);
    const prevOv = this.state.overrides[id] || {};
    this.state.overrides[id] = {
      ...prevOv,
      title: (title || '').trim() || undefined,
      artist: (artist || '').trim() || undefined,
      copy: (copy || '').trim() || undefined,
      lyrics: (lyrics !== undefined ? (lyrics || '').trim() : prevOv.lyrics) || undefined,
    };
    const nextTitle = (this.state.overrides[id].title || (prevEcho && prevEcho.title) || '').trim();
    const nextArtist = (this.state.overrides[id].artist || (prevEcho && prevEcho.artist) || '').trim();
    const identityChanged = Boolean(
      prevEcho && (nextTitle !== String(prevEcho.title || '').trim() || nextArtist !== String(prevEcho.artist || '').trim()),
    );
    if (identityChanged && !this.localAudioMap.has(id)) {
      this.onlineTrackMap.delete(id);
      this._hydratingTrackIds.delete(id);
      this.remoteCoverImgMap.delete(id);
      this.onlineLyricsMap.delete(id);
      this._hydratingLyricsIds.delete(id);
    }
    if (!this.state.overrides[id].lyrics) {
      this.onlineLyricsMap.delete(id);
      this._hydratingLyricsIds.delete(id);
    }
    this._saveState();
    this._refreshBeaconWisp(id);
    const updated = this.getEchoById(id);
    if (updated) {
      this._disposeAmbientForEcho(id);
      if (this.builtAmbientRealms.has(updated.realmId)) {
        const defsInRealm = this._getAllDefs().filter((d) => d.realmId === updated.realmId);
        const idxInRealm = defsInRealm.findIndex((d) => d.id === id);
        if (idxInRealm !== -1) {
          this._populateAmbientForEcho(defsInRealm[idxInRealm], idxInRealm);
        }
      }
      this._refreshCoverTexture(id);
    }
    if (this.activeEchoId === id) {
      this._activeEchoObj = updated;
      this._parsedActive = updated && updated.lyrics ? parseLyrics(updated.lyrics) : null;
      this._activeLineIdx = -99;
      this._lastProgressEmit = -1;
      this._lyricPlayClock = 0;
      if (identityChanged && !this.localAudioMap.has(id)) {
        const def = this._getAllDefs().find((e) => e.id === id);
        this._startPlaybackForEcho(updated);
        if (!updated.previewUrl && def && def.itunesQuery) {
          this._hydrateSingleOnlineTrack(def);
        }
      }
      if (!this._parsedActive || this._parsedActive.lines.length === 0) {
        if (this.callbacks.onLyricLineChanged) {
          this.callbacks.onLyricLineChanged({
            prev: '',
            curr: '♪ 正在匹配同步歌词…',
            next: `${updated.title} · ${updated.artist}`,
            idx: -1,
            total: 0,
            status: 'loading',
            syncStatus: 'loading',
            echo: updated,
          });
        }
        this._hydrateSingleLyrics(updated);
      } else {
        this._syncAndEmitCurrentLyric();
      }
      if (this.callbacks.onActiveEchoChanged) {
        this.callbacks.onActiveEchoChanged(updated, false, this.pinnedEchoId === id, this.playbackSource);
      }
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return updated;
  }

  attachLocalAudio(id, file) {
    if (!file) return null;
    const prev = this.localAudioMap.get(id);
    if (prev && prev.url) {
      try { URL.revokeObjectURL(prev.url); } catch (_) { /* ignore */ }
    }
    const url = URL.createObjectURL(file);
    this.localAudioMap.set(id, { url, name: file.name });
    if (this.state.overrides[id] && typeof this.state.overrides[id].lyricOffset === 'number') {
      delete this.state.overrides[id].lyricOffset;
      this._saveState();
    }
    const updated = this.getEchoById(id);
    if (this.activeEchoId === id || this.pinnedEchoId === id) {
      this._activeEchoObj = updated;
      this._autoPreviewOffset = 0;
      this._lyricPlayClock = 0;
      this._activeLineIdx = -99;
      this._lastProgressEmit = -1;
      this._startPlaybackForEcho(updated);
      if (this._parsedActive) {
        this._syncAndEmitCurrentLyric(0);
      }
      if (this.callbacks.onActiveEchoChanged) {
        this.callbacks.onActiveEchoChanged(updated, false, this.pinnedEchoId === id, this.playbackSource);
      }
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return updated;
  }

  plantEchoAt(realmId, posVec, { title, artist, copy, lyrics, color = 0x52ffca }) {
    const id = `echo_custom_${Date.now()}`;
    const timbreList = ['piano', 'musicbox', 'harp', 'rhodes', 'bell'];
    const baseEcho = DEFAULT_ECHOES[this.state.customEchoes.length % DEFAULT_ECHOES.length];
    const customDef = {
      id,
      realmId,
      pos: [Number(posVec.x.toFixed(2)), Number(posVec.y.toFixed(2)), Number(posVec.z.toFixed(2))],
      color,
      locationHint: '旅途停驻之处',
      title: (title || '《夜航随笔》').trim(),
      artist: (artist || '我的私人回响').trim(),
      tag: `自建声文 · ${timbreList[this.state.customEchoes.length % timbreList.length]}`,
      copy: (copy || '在此刻的夜色与微风之间，留下一段只属于自己的旋律与文字。').trim(),
      lyrics: (lyrics || '').trim() || undefined,
      song: baseEcho.song,
      isCustom: true,
    };
    this.state.customEchoes.push(customDef);
    this.state.discovered[id] = { firstSeen: Date.now() };
    this._saveState();
    if (this.builtBeaconRealms.has(realmId)) {
      this._createBeaconVisual(customDef);
    }
    if (this.builtAmbientRealms.has(realmId)) {
      const realmCnt = this._getAllDefs().filter((d) => d.realmId === realmId).length - 1;
      this._populateAmbientForEcho(customDef, realmCnt);
      this._populateAmbientCoversForEcho(customDef, realmCnt);
    }
    this.onRealmChanged(this.world.activeRealmId || realmId);
    this._activateEcho(id, false, { triggerSource: 'beacon' });
    return this.getEchoById(id);
  }

  addOnlinePopSongToRealm(realmId, posVec, track, color = 0x52ffca) {
    if (!track) return null;
    const normStr = (s) => String(s || '').replace(/[《》〈〉「」()\s]/g, '').toLowerCase();
    const incomingTitle = normStr(track.title);
    const incomingArtist = normStr(track.artist);
    const existingDefs = this._getAllDefs().filter((d) => d.realmId === realmId);
    const dup = existingDefs.find((d) => {
      if (track.trackId && d.trackId && String(d.trackId) === String(track.trackId)) return true;
      const dt = normStr(d.title);
      const da = normStr(d.artist);
      return incomingTitle && dt === incomingTitle && (!incomingArtist || !da || da.includes(incomingArtist) || incomingArtist.includes(da));
    });
    if (dup) {
      this.pinnedEchoId = null;
      this._activateEcho(dup.id, false, { triggerSource: 'cover' });
      return { echo: this.getEchoById(dup.id), duplicate: true };
    }

    const id = `echo_pop_${Date.now()}`;
    const cleanTitle = String(track.title || '夜曲').replace(/^[《〈]+|[》〉]+$/g, '').trim();
    const displayTitle = `《${cleanTitle}》`;
    const artistName = String(track.artist || '流行原声').trim();
    const albumName = String(track.album || '').trim();
    const baseEcho = DEFAULT_ECHOES[this.state.customEchoes.length % DEFAULT_ECHOES.length];

    const customDef = {
      id,
      trackId: track.trackId ? String(track.trackId) : undefined,
      realmId,
      pos: [Number(posVec.x.toFixed(2)), Number(posVec.y.toFixed(2)), Number(posVec.z.toFixed(2))],
      color,
      coverMotif: 'nocturne_vinyl',
      locationHint: '全网热歌点亮之处',
      title: displayTitle,
      artist: artistName,
      album: albumName,
      duration: track.duration || 30,
      fullDuration: track.fullDuration || 0,
      itunesTitle: track.itunesTitle || track.title || '',
      itunesArtist: track.itunesArtist || track.artist || '',
      tag: `抖音热歌 · ${track.genre || '原声试听'}`,
      previewUrl: track.previewUrl || track.streamUrl || null,
      streamUrl: track.previewUrl || track.streamUrl || null,
      remoteArtworkUrl: track.artworkUrl || null,
      remoteThumbUrl: track.thumbUrl || null,
      isPopHit: true,
      isCustom: true,
      copy: [
        `${displayTitle} 在夜风里亮起，熟悉的前奏一秒点亮整片秘境，`,
        `${artistName} 的旋律顺着月光与星尘，悄悄绕过每一片飞舞的翼尖。`,
        albumName ? `来自专辑《${albumName}》的这首热门旋律，此刻正悬停在你触手可及的半空，` : '这首来自热歌榜的人气旋律，此刻正悬停在你触手可及的半空，',
      ].join('\n'),
      song: baseEcho.song,
    };

    this.state.customEchoes.push(customDef);
    this.state.discovered[id] = { firstSeen: Date.now() };
    this._saveState();
    if (this.builtBeaconRealms.has(realmId)) {
      this._createBeaconVisual(customDef);
    }
    if (this.builtAmbientRealms.has(realmId)) {
      const realmCnt = this._getAllDefs().filter((d) => d.realmId === realmId).length - 1;
      this._populateAmbientForEcho(customDef, realmCnt);
      this._populateAmbientCoversForEcho(customDef, realmCnt);
    }
    if (customDef.remoteArtworkUrl) {
      this._tryLoadRemoteCoverFor3D(id, customDef.remoteArtworkUrl);
    }
    this.onRealmChanged(this.world.activeRealmId || realmId);
    this._activateEcho(id, false, { triggerSource: 'cover' });
    return { echo: this.getEchoById(id), duplicate: false };
  }

  _clearSessionTracksForRealm(realmId) {
    const prevList = this.realmSessionTracks.get(realmId) || [];
    for (const def of prevList) {
      const id = def.id;
      const loc = this.localAudioMap.get(id);
      if (loc && loc.url) {
        try { URL.revokeObjectURL(loc.url); } catch (_) { /* ignore */ }
      }
      this.localAudioMap.delete(id);
      this.localCoverMap.delete(id);
      this.remoteCoverImgMap.delete(id);
      this.onlineLyricsMap.delete(id);
      this.onlineTrackMap.delete(id);
      const cached = this.coverCache.get(id);
      if (cached && cached.tex) cached.tex.dispose();
      this.coverCache.delete(id);
    }
    this.realmSessionTracks.delete(realmId);
  }

  _rebuildRealmVisuals(realmId) {
    for (let i = this.beacons.length - 1; i >= 0; i--) {
      const b = this.beacons[i];
      if (b.realmId !== realmId) continue;
      if (b.wisp && b.wisp.material) {
        if (b.wisp.material.map) b.wisp.material.map.dispose();
        b.wisp.material.dispose();
      }
      if (b.group && b.group.parent) b.group.parent.remove(b.group);
      this.beacons.splice(i, 1);
    }
    for (let i = this.ambientLyrics.length - 1; i >= 0; i--) {
      const v = this.ambientLyrics[i];
      if (v.realmId !== realmId) continue;
      if (v.mesh && v.mesh.parent) v.mesh.parent.remove(v.mesh);
      if (v.tex) v.tex.dispose();
      if (v.mat) v.mat.dispose();
      this.ambientLyrics.splice(i, 1);
    }
    for (let i = this.ambientCovers.length - 1; i >= 0; i--) {
      const c = this.ambientCovers[i];
      if (c.realmId !== realmId) continue;
      if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
      if (c.mat) c.mat.dispose();
      this.ambientCovers.splice(i, 1);
    }
    this.builtBeaconRealms.delete(realmId);
    this.builtAmbientRealms.delete(realmId);
    this._partialAmbientCursor.delete(realmId);
    if (this.realmGroups[realmId]) {
      this.rootGroup.remove(this.realmGroups[realmId]);
      delete this.realmGroups[realmId];
    }
    if (this.ambientRealmGroups[realmId]) {
      this.ambientRootGroup.remove(this.ambientRealmGroups[realmId]);
      delete this.ambientRealmGroups[realmId];
    }
    if ((this.world.activeRealmId || realmId) === realmId) {
      this._clearMirageCovers();
    }
    const activeRealm = this.world.activeRealmId || realmId;
    if (activeRealm === realmId) {
      this.onRealmChanged(realmId);
    } else {
      this._enqueueRealmRewarm(realmId);
    }
  }

  _getRealmAnchorPositions(realmId, count) {
    const anchors = DEFAULT_ECHOES.filter((e) => e.realmId === realmId).map((e) => [...e.pos]);
    const cfg = REALM_SPATIAL_CONFIG[realmId] || { spawn: [0, 6.5, 12], minY: 1.5, maxY: 13.5 };
    const goldenAngle = 2.399963229728653;
    while (anchors.length < count) {
      const idx = anchors.length;
      const ang = idx * goldenAngle;
      const rad = 16 + (idx - 12) * 2.1;
      const y = Math.max(cfg.minY + 1.0, Math.min(cfg.maxY - 0.5, cfg.spawn[1] + Math.sin(idx * 1.3) * 3.0));
      anchors.push([
        Number((cfg.spawn[0] + Math.cos(ang) * rad).toFixed(2)),
        Number(y.toFixed(2)),
        Number((cfg.spawn[2] - 10 + Math.sin(ang) * rad).toFixed(2)),
      ]);
    }
    return anchors;
  }

  _distributeTracksAcrossRealms(tracks, targetRealmId, allRealms = true) {
    const list = Array.isArray(tracks) ? tracks : [];
    if (list.length === 0) return new Map();
    const startIdx = Math.max(0, ALL_REALM_IDS.indexOf(targetRealmId));
    const orderedRealms = ALL_REALM_IDS.map((_, i) => ALL_REALM_IDS[(startIdx + i) % ALL_REALM_IDS.length]);
    const buckets = new Map();

    if (!allRealms || list.length < 4) {
      buckets.set(orderedRealms[0], list.slice(0, 128));
      return buckets;
    }

    for (const rId of orderedRealms) buckets.set(rId, []);
    for (let i = 0; i < list.length && i < MAX_LOCAL_SESSION_TRACKS; i++) {
      const rId = orderedRealms[i % orderedRealms.length];
      buckets.get(rId).push(list[i]);
    }
    for (const [rId, arr] of buckets.entries()) {
      if (arr.length === 0) buckets.delete(rId);
    }
    return buckets;
  }

  importLocalTracksToRealm(realmId, parsedTracks, { allRealms = true, autoPlay = true, notify = true, persistDb = true, clearLxFavorites = true } = {}) {
    const tracks = Array.isArray(parsedTracks) ? parsedTracks.slice(0, MAX_LOCAL_SESSION_TRACKS) : [];
    if (tracks.length === 0) return { count: 0, realmCount: 0, firstTitle: '' };
    this.realmDisplayPage = {};

    if (clearLxFavorites) {
      clearSavedLxFavorites();
    }
    if (persistDb && tracks.some((t) => t && t.audioFile)) {
      saveLocalTracksToDb(tracks).catch(() => {});
    }

    const buckets = this._distributeTracksAcrossRealms(tracks, realmId, allRealms);
    const affectedRealms = [...buckets.keys()];

    const activeCur = this.activeEchoId ? this.getEchoById(this.activeEchoId) : null;
    if (activeCur && (activeCur.isSessionTrack || affectedRealms.includes(activeCur.realmId))) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
    }
    for (const rId of ALL_REALM_IDS) {
      this._clearSessionTracksForRealm(rId);
      if (!buckets.has(rId)) {
        this._rebuildRealmVisuals(rId);
      }
    }

    const paletteColors = [0x45eeff, 0x52ffca, 0xb88cff, 0xff9ec4, 0xffd166, 0x6ef2ff];
    const ts = Date.now();
    let totalLoaded = 0;
    let firstId = null;
    let firstTitle = '';
    let fallbackFirstId = null;
    let fallbackFirstTitle = '';

    for (const rId of affectedRealms) {
      const list = buckets.get(rId) || [];
      const anchors = this._getRealmAnchorPositions(rId, list.length);
      const defaultRealmDefs = DEFAULT_ECHOES.filter((e) => e.realmId === rId);
      const defs = [];

      list.forEach((t, i) => {
        const id = `session_${rId}_loc_${ts}_${i}`;
        const baseSong = (defaultRealmDefs[i % Math.max(1, defaultRealmDefs.length)] || DEFAULT_ECHOES[0]).song;
        const cleanTitle = String(t.title || '未命名曲目').replace(/^[《〈]+|[》〉]+$/g, '').trim();
        const displayTitle = `《${cleanTitle}》`;
        const artist = String(t.artist || '本地原声').trim();
        const col = paletteColors[i % paletteColors.length];

        if (t.audioFile) {
          const url = URL.createObjectURL(t.audioFile);
          this.localAudioMap.set(id, { url, name: t.fileName || cleanTitle });
        }
        if (t.coverFile) {
          const coverUrl = URL.createObjectURL(t.coverFile);
          const img = new Image();
          img.onload = () => {
            this.localCoverMap.set(id, img);
            this._refreshCoverTexture(id);
            URL.revokeObjectURL(coverUrl);
          };
          img.onerror = () => { URL.revokeObjectURL(coverUrl); };
          img.src = coverUrl;
        }

        defs.push({
          id,
          realmId: rId,
          pos: anchors[i],
          color: col,
          coverMotif: 'nocturne_vinyl',
          locationHint: '本地完整原版曲库',
          fileName: t.fileName || '',
          title: displayTitle,
          artist,
          tag: '本地原曲 · 00:00 精准同步',
          lyrics: t.lyricsText || undefined,
          streamUrl: t.streamUrl || null,
          previewUrl: t.streamUrl || null,
          remoteArtworkUrl: t.coverUrl || null,
          remoteThumbUrl: t.coverUrl || null,
          copy: `${displayTitle} · ${artist}\n完整本地原曲正随夜蝶光翼实时共鸣。`,
          song: baseSong,
          isFullTrack: true,
          sourceType: 'local',
          isSessionTrack: true,
        });
        totalLoaded++;
        if (!fallbackFirstId) {
          fallbackFirstId = id;
          fallbackFirstTitle = displayTitle;
        }
        if (rId === realmId && i === 0) {
          firstId = id;
          firstTitle = displayTitle;
        }
      });

      this.realmSessionTracks.set(rId, defs);
      this._rebuildRealmVisuals(rId);
      const visibleDefs = this._getVisible3DDefsForRealm(rId);
      for (const d of visibleDefs) {
        if (d.remoteArtworkUrl) {
          this._tryLoadRemoteCoverFor3D(d.id, d.remoteArtworkUrl);
        }
      }
    }

    const pickId = firstId || fallbackFirstId;
    const pickTitle = firstTitle || fallbackFirstTitle;
    if (autoPlay && pickId && !this.externalPlayerActive) {
      this._activateEcho(pickId, false, { triggerSource: 'cover' });
    }
    if (notify && this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return { count: totalLoaded, realmCount: affectedRealms.length, firstTitle: pickTitle };
  }

  importLxFavoritesToRealms(activeRealmId, tracks, { listName = '洛雪收藏', persist = true, autoPlay = true, notify = true } = {}) {
    const list = Array.isArray(tracks) ? tracks.slice(0, 64) : [];
    const safeListName = normalizeLxListName(listName, '洛雪收藏');
    if (list.length === 0) return { count: 0, realmCount: 0, firstTitle: '', listName: safeListName };

    if (persist) {
      clearLocalTracksDb().catch(() => {});
      saveLxFavorites({ listName: safeListName, tracks: list });
    }

    const buckets = this._distributeTracksAcrossRealms(list, activeRealmId || 'macro_leaf', true);
    const affectedRealms = [...buckets.keys()];

    const activeCur = this.activeEchoId ? this.getEchoById(this.activeEchoId) : null;
    if (activeCur && affectedRealms.includes(activeCur.realmId)) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
    }
    for (const rId of ALL_REALM_IDS) {
      this._clearSessionTracksForRealm(rId);
      if (!buckets.has(rId)) {
        this._rebuildRealmVisuals(rId);
      }
    }

    const paletteColors = [0xff88b8, 0x45eeff, 0x52ffca, 0xb88cff, 0xffd166, 0x6ef2ff];
    let totalLoaded = 0;
    let firstId = null;
    let firstTitle = '';

    for (const rId of affectedRealms) {
      const rTracks = buckets.get(rId) || [];
      const anchors = this._getRealmAnchorPositions(rId, rTracks.length);
      const defaultRealmDefs = DEFAULT_ECHOES.filter((e) => e.realmId === rId);
      const defs = [];

      rTracks.forEach((t, i) => {
        const id = `session_${rId}_lxfav_${i}`;
        const baseSong = (defaultRealmDefs[i % Math.max(1, defaultRealmDefs.length)] || DEFAULT_ECHOES[0]).song;
        const cleanTitle = String(t.title || '未命名曲目').replace(/^[《〈]+|[》〉]+$/g, '').trim();
        const displayTitle = `《${cleanTitle}》`;
        const artist = String(t.artist || '华语流行').trim();
        const col = paletteColors[i % paletteColors.length];

        defs.push({
          id,
          realmId: rId,
          pos: anchors[i],
          color: col,
          coverMotif: 'nocturne_vinyl',
          locationHint: safeListName,
          title: displayTitle,
          artist,
          album: t.album || '',
          duration: 30,
          fullDuration: t.duration || 0,
          itunesTitle: cleanTitle,
          itunesArtist: artist,
          itunesQuery: t.itunesQuery || `${cleanTitle} ${artist}`.trim(),
          remoteArtworkUrl: t.picUrl || null,
          remoteThumbUrl: t.picUrl || null,
          tag: `洛雪歌单 · ${safeListName}`,
          copy: `${displayTitle} · ${artist}\n来自你洛雪「${safeListName}」的珍藏旋律，悬停在你的暗夜秘境中。`,
          song: baseSong,
          isSessionTrack: true,
        });
        totalLoaded++;
        if (rId === activeRealmId && i === 0) {
          firstId = id;
          firstTitle = displayTitle;
        }
      });

      this.realmSessionTracks.set(rId, defs);
      this._rebuildRealmVisuals(rId);
      const visibleDefs = this._getVisible3DDefsForRealm(rId);
      for (const d of visibleDefs) {
        if (d.remoteArtworkUrl) {
          this._tryLoadRemoteCoverFor3D(d.id, d.remoteArtworkUrl);
        }
      }
    }

    if (autoPlay && firstId && !this.externalPlayerActive) {
      this._activateEcho(firstId, false, { triggerSource: 'cover' });
    }
    if (notify && this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return { count: totalLoaded, realmCount: affectedRealms.length, firstTitle, listName: safeListName };
  }

  importSubsonicTracksToRealm(realmId, tracks, cfg) {
    const list = Array.isArray(tracks) ? tracks.slice(0, 24) : [];
    if (list.length === 0) return { count: 0, firstTitle: '' };
    if (cfg) {
      this.subsonicConfig = saveSubsonicConfig(cfg);
    }

    const activeCur = this.activeEchoId ? this.getEchoById(this.activeEchoId) : null;
    if (activeCur && activeCur.realmId === realmId) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
    }
    this._clearSessionTracksForRealm(realmId);

    const anchors = this._getRealmAnchorPositions(realmId, list.length);
    const defaultRealmDefs = DEFAULT_ECHOES.filter((e) => e.realmId === realmId);
    const paletteColors = [0x45eeff, 0x52ffca, 0xb88cff, 0xff9ec4, 0xffd166, 0x6ef2ff];
    const ts = Date.now();
    const defs = [];

    list.forEach((t, i) => {
      const id = `session_${realmId}_sub_${ts}_${i}`;
      const baseSong = (defaultRealmDefs[i % Math.max(1, defaultRealmDefs.length)] || DEFAULT_ECHOES[0]).song;
      const cleanTitle = String(t.title || '未命名曲目').replace(/^[《〈]+|[》〉]+$/g, '').trim();
      const displayTitle = `《${cleanTitle}》`;
      const artist = String(t.artist || '未知歌手').trim();
      const col = paletteColors[i % paletteColors.length];
      defs.push({
        id,
        subsonicId: t.subsonicId ? String(t.subsonicId) : null,
        realmId,
        pos: anchors[i],
        color: col,
        coverMotif: 'nocturne_vinyl',
        locationHint: 'Navidrome 私有曲库',
        title: displayTitle,
        artist,
        album: t.album || '',
        duration: t.duration || 0,
        fullDuration: t.fullDuration || t.duration || 0,
        streamUrl: t.streamUrl || null,
        previewUrl: t.streamUrl || null,
        remoteArtworkUrl: t.artworkUrl || null,
        remoteThumbUrl: t.thumbUrl || null,
        tag: 'Navidrome 完整原版',
        copy: `${displayTitle} · ${artist}\n来自私有云端曲库的完整无损原声。`,
        song: baseSong,
        isFullTrack: true,
        sourceType: 'subsonic',
        isSessionTrack: true,
      });
    });

    this.realmSessionTracks.set(realmId, defs);
    this._rebuildRealmVisuals(realmId);
    for (const d of defs) {
      if (d.remoteArtworkUrl) {
        this._tryLoadRemoteCoverFor3D(d.id, d.remoteArtworkUrl);
      }
    }
    if (defs[0]) {
      this._activateEcho(defs[0].id, false, { triggerSource: 'cover' });
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return { count: defs.length, firstTitle: defs[0] ? defs[0].title : '' };
  }

  importAudiusTracksToRealm(realmId, tracks) {
    const list = Array.isArray(tracks) ? tracks.slice(0, 24) : [];
    if (list.length === 0) return { count: 0, firstTitle: '' };

    const activeCur = this.activeEchoId ? this.getEchoById(this.activeEchoId) : null;
    if (activeCur && activeCur.realmId === realmId) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
    }
    this._clearSessionTracksForRealm(realmId);

    const anchors = this._getRealmAnchorPositions(realmId, list.length);
    const defaultRealmDefs = DEFAULT_ECHOES.filter((e) => e.realmId === realmId);
    const paletteColors = [0x45eeff, 0x52ffca, 0xb88cff, 0xff9ec4, 0xffd166, 0x6ef2ff];
    const ts = Date.now();
    const defs = [];

    list.forEach((t, i) => {
      const id = `session_${realmId}_aud_${ts}_${i}`;
      const baseSong = (defaultRealmDefs[i % Math.max(1, defaultRealmDefs.length)] || DEFAULT_ECHOES[0]).song;
      const cleanTitle = String(t.title || 'Untitled').replace(/^[《〈]+|[》〉]+$/g, '').trim();
      const displayTitle = `《${cleanTitle}》`;
      const artist = String(t.artist || 'Audius Artist').trim();
      const col = paletteColors[i % paletteColors.length];
      defs.push({
        id,
        audiusId: t.audiusId ? String(t.audiusId) : null,
        realmId,
        pos: anchors[i],
        color: col,
        coverMotif: 'nocturne_vinyl',
        locationHint: `Audius · ${t.genre || '开源原声'}`,
        title: displayTitle,
        artist,
        album: t.genre || '',
        duration: t.duration || 0,
        fullDuration: t.fullDuration || t.duration || 0,
        streamUrl: t.streamUrl || null,
        previewUrl: t.streamUrl || null,
        remoteArtworkUrl: t.artworkUrl || null,
        remoteThumbUrl: t.thumbUrl || null,
        tag: `Audius 开源完整原版 · ${t.genre || 'Independent'}`,
        copy: `${displayTitle} · ${artist}\n来自 Audius 开源曲库的免费完整原声，随夜蝶光翼实时共鸣。`,
        song: baseSong,
        isFullTrack: true,
        sourceType: 'audius',
        isSessionTrack: true,
      });
    });

    this.realmSessionTracks.set(realmId, defs);
    this._rebuildRealmVisuals(realmId);
    for (const d of defs) {
      if (d.remoteArtworkUrl) {
        this._tryLoadRemoteCoverFor3D(d.id, d.remoteArtworkUrl);
      }
    }
    if (defs[0]) {
      this._activateEcho(defs[0].id, false, { triggerSource: 'cover' });
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return { count: defs.length, firstTitle: defs[0] ? defs[0].title : '' };
  }

  addAudiusTrackToRealm(realmId, posVec, track, color = 0x52ffca) {
    if (!track || !track.streamUrl) return null;
    const normStr = (s) => String(s || '').replace(/[《》〈〉「」()\s]/g, '').toLowerCase();
    const incomingTitle = normStr(track.title);
    const incomingArtist = normStr(track.artist);
    const existingDefs = this._getAllDefs().filter((d) => d.realmId === realmId);
    const dup = existingDefs.find((d) => {
      if (track.audiusId && d.audiusId && String(d.audiusId) === String(track.audiusId)) return true;
      const dt = normStr(d.title);
      const da = normStr(d.artist);
      return incomingTitle && dt === incomingTitle && (!incomingArtist || !da || da.includes(incomingArtist) || incomingArtist.includes(da));
    });
    if (dup) {
      this.pinnedEchoId = null;
      this._activateEcho(dup.id, false, { triggerSource: 'cover' });
      return { echo: this.getEchoById(dup.id), duplicate: true };
    }

    const id = `echo_audius_${Date.now()}`;
    const cleanTitle = String(track.title || 'Untitled').replace(/^[《〈]+|[》〉]+$/g, '').trim();
    const displayTitle = `《${cleanTitle}》`;
    const artistName = String(track.artist || 'Audius Artist').trim();
    const genreName = String(track.genre || 'Independent').trim();
    const baseEcho = DEFAULT_ECHOES[this.state.customEchoes.length % DEFAULT_ECHOES.length];

    const customDef = {
      id,
      audiusId: track.audiusId ? String(track.audiusId) : undefined,
      realmId,
      pos: [Number(posVec.x.toFixed(2)), Number(posVec.y.toFixed(2)), Number(posVec.z.toFixed(2))],
      color,
      coverMotif: 'nocturne_vinyl',
      locationHint: `Audius · ${genreName}`,
      title: displayTitle,
      artist: artistName,
      album: genreName,
      duration: track.duration || 0,
      fullDuration: track.fullDuration || track.duration || 0,
      tag: `Audius 开源完整原版 · ${genreName}`,
      previewUrl: track.streamUrl,
      streamUrl: track.streamUrl,
      remoteArtworkUrl: track.artworkUrl || null,
      remoteThumbUrl: track.thumbUrl || null,
      isFullTrack: true,
      sourceType: 'audius',
      isCustom: true,
      copy: `${displayTitle} · ${artistName}\n来自 Audius 开源曲库的免费完整原声，正悬停在你的夜翼前方。`,
      song: baseEcho.song,
    };

    this.state.customEchoes.push(customDef);
    this.state.discovered[id] = { firstSeen: Date.now() };
    this._saveState();
    if (this.builtBeaconRealms.has(realmId)) {
      this._createBeaconVisual(customDef);
    }
    if (this.builtAmbientRealms.has(realmId)) {
      const realmCnt = this._getAllDefs().filter((d) => d.realmId === realmId).length - 1;
      this._populateAmbientForEcho(customDef, realmCnt);
      this._populateAmbientCoversForEcho(customDef, realmCnt);
    }
    if (customDef.remoteArtworkUrl) {
      this._tryLoadRemoteCoverFor3D(id, customDef.remoteArtworkUrl);
    }
    this.onRealmChanged(this.world.activeRealmId || realmId);
    this._activateEcho(id, false, { triggerSource: 'cover' });
    return { echo: this.getEchoById(id), duplicate: false };
  }

  importMusicDlTracksToRealm(realmId, tracks) {
    const list = Array.isArray(tracks) ? tracks.slice(0, 24) : [];
    if (list.length === 0) return { count: 0, firstTitle: '' };

    const activeCur = this.activeEchoId ? this.getEchoById(this.activeEchoId) : null;
    if (activeCur && activeCur.realmId === realmId) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
    }
    this._clearSessionTracksForRealm(realmId);

    const anchors = this._getRealmAnchorPositions(realmId, list.length);
    const defaultRealmDefs = DEFAULT_ECHOES.filter((e) => e.realmId === realmId);
    const paletteColors = [0x45eeff, 0x52ffca, 0xb88cff, 0xff9ec4, 0xffd166, 0x6ef2ff];
    const ts = Date.now();
    const defs = [];

    list.forEach((t, i) => {
      const id = `session_${realmId}_mdl_${ts}_${i}`;
      const baseSong = (defaultRealmDefs[i % Math.max(1, defaultRealmDefs.length)] || DEFAULT_ECHOES[0]).song;
      const cleanTitle = String(t.title || '未知曲目').replace(/^[《〈]+|[》〉]+$/g, '').trim();
      const displayTitle = `《${cleanTitle}》`;
      const artist = String(t.artist || '未知歌手').trim();
      const col = paletteColors[i % paletteColors.length];
      const srcLabel = t.sourceLabel || t.source || 'musicdl';
      defs.push({
        id,
        musicdlId: t.musicdlId ? String(t.musicdlId) : null,
        realmId,
        pos: anchors[i],
        color: col,
        coverMotif: 'nocturne_vinyl',
        locationHint: `全网搜歌 · ${srcLabel}`,
        title: displayTitle,
        artist,
        album: t.album || srcLabel,
        duration: t.duration || 0,
        fullDuration: t.duration || 0,
        streamUrl: t.streamUrl || null,
        previewUrl: t.streamUrl || null,
        remoteArtworkUrl: t.artworkUrl || null,
        remoteThumbUrl: t.thumbUrl || null,
        lyrics: t.lyricsText || undefined,
        tag: `全网直听 · ${srcLabel}`,
        copy: `${displayTitle} · ${artist}\n由 ${srcLabel} 即时搜得，随夜蝶光翼实时共鸣。`,
        song: baseSong,
        isFullTrack: true,
        sourceType: 'musicdl',
        isSessionTrack: true,
      });
    });

    this.realmSessionTracks.set(realmId, defs);
    this._rebuildRealmVisuals(realmId);
    for (const d of defs) {
      if (d.remoteArtworkUrl) {
        this._tryLoadRemoteCoverFor3D(d.id, d.remoteArtworkUrl);
      }
    }
    if (defs[0]) {
      this._activateEcho(defs[0].id, false, { triggerSource: 'cover' });
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return { count: defs.length, firstTitle: defs[0] ? defs[0].title : '' };
  }

  addMusicDlTrackToRealm(realmId, posVec, track, color = 0x52ffca) {
    if (!track || !track.streamUrl) return null;
    const normStr = (s) => String(s || '').replace(/[《》〈〉「」()\s]/g, '').toLowerCase();
    const incomingTitle = normStr(track.title);
    const incomingArtist = normStr(track.artist);
    const existingDefs = this._getAllDefs().filter((d) => d.realmId === realmId);
    const dup = existingDefs.find((d) => {
      if (track.musicdlId && d.musicdlId && String(d.musicdlId) === String(track.musicdlId)) return true;
      const dt = normStr(d.title);
      const da = normStr(d.artist);
      return incomingTitle && dt === incomingTitle && (!incomingArtist || !da || da.includes(incomingArtist) || incomingArtist.includes(da));
    });
    if (dup) {
      const sameReady = Boolean(dup.sourceType === 'musicdl' && dup.musicdlId && track.musicdlId && String(dup.musicdlId) === String(track.musicdlId));
      if (!sameReady) {
        const srcLabel = String(track.sourceLabel || track.source || 'musicdl').trim();
        this.onlineTrackMap.set(dup.id, {
          previewUrl: track.streamUrl,
          streamUrl: track.streamUrl,
          duration: track.duration || 0,
          fullDuration: track.duration || 0,
          album: track.album || srcLabel,
          artworkUrl: track.artworkUrl || null,
          thumbUrl: track.thumbUrl || null,
          sourceType: 'musicdl',
          isFullTrack: true,
          musicdlId: track.musicdlId ? String(track.musicdlId) : null,
        });
        if (track.lyricsText) {
          this.onlineLyricsMap.set(dup.id, track.lyricsText);
        }
        if (track.artworkUrl) {
          this._tryLoadRemoteCoverFor3D(dup.id, track.artworkUrl);
        }
      }
      this.pinnedEchoId = null;
      this._activateEcho(dup.id, false, { triggerSource: 'cover' });
      return { echo: this.getEchoById(dup.id), duplicate: true };
    }

    const id = `echo_musicdl_${Date.now()}`;
    const cleanTitle = String(track.title || '未知曲目').replace(/^[《〈]+|[》〉]+$/g, '').trim();
    const displayTitle = `《${cleanTitle}》`;
    const artistName = String(track.artist || '未知歌手').trim();
    const srcLabel = String(track.sourceLabel || track.source || 'musicdl').trim();
    const baseEcho = DEFAULT_ECHOES[this.state.customEchoes.length % DEFAULT_ECHOES.length];

    const customDef = {
      id,
      musicdlId: track.musicdlId ? String(track.musicdlId) : undefined,
      realmId,
      pos: [Number(posVec.x.toFixed(2)), Number(posVec.y.toFixed(2)), Number(posVec.z.toFixed(2))],
      color,
      coverMotif: 'nocturne_vinyl',
      locationHint: `全网搜歌 · ${srcLabel}`,
      title: displayTitle,
      artist: artistName,
      album: track.album || srcLabel,
      duration: track.duration || 0,
      fullDuration: track.duration || 0,
      tag: `全网直听 · ${srcLabel}`,
      previewUrl: track.streamUrl,
      streamUrl: track.streamUrl,
      remoteArtworkUrl: track.artworkUrl || null,
      remoteThumbUrl: track.thumbUrl || null,
      lyrics: track.lyricsText || undefined,
      isFullTrack: true,
      sourceType: 'musicdl',
      isCustom: true,
      copy: `${displayTitle} · ${artistName}\n由 ${srcLabel} 即时搜得，正悬停在你的夜翼前方。`,
      song: baseEcho.song,
    };

    this.state.customEchoes.push(customDef);
    this.state.discovered[id] = { firstSeen: Date.now() };
    this._saveState();
    if (this.builtBeaconRealms.has(realmId)) {
      this._createBeaconVisual(customDef);
    }
    if (this.builtAmbientRealms.has(realmId)) {
      const realmCnt = this._getAllDefs().filter((d) => d.realmId === realmId).length - 1;
      this._populateAmbientForEcho(customDef, realmCnt);
      this._populateAmbientCoversForEcho(customDef, realmCnt);
    }
    if (customDef.remoteArtworkUrl) {
      this._tryLoadRemoteCoverFor3D(id, customDef.remoteArtworkUrl);
    }
    this.onRealmChanged(this.world.activeRealmId || realmId);
    this._activateEcho(id, false, { triggerSource: 'cover' });
    return { echo: this.getEchoById(id), duplicate: false };
  }

  restoreDefaultRealmTracks(realmId, allRealms = true) {
    clearSavedLxFavorites();
    clearLocalTracksDb().catch(() => {});
    const targetRealms = allRealms ? ALL_REALM_IDS : [realmId];
    const activeCur = this.activeEchoId ? this.getEchoById(this.activeEchoId) : null;
    if (activeCur && targetRealms.includes(activeCur.realmId) && activeCur.isSessionTrack) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
    }
    for (const rId of targetRealms) {
      if (this.hasSessionTracks(rId)) {
        this._clearSessionTracksForRealm(rId);
        this._rebuildRealmVisuals(rId);
      }
    }
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
  }

  deleteCustomEcho(id) {
    const idx = this.state.customEchoes.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    this.state.customEchoes.splice(idx, 1);
    delete this.state.discovered[id];
    delete this.state.overrides[id];
    this.onlineLyricsMap.delete(id);
    this._saveState();
    this._disposeAmbientForEcho(id);
    this._disposeAmbientCoversForEcho(id, true);

    const bIdx = this.beacons.findIndex((b) => b.id === id);
    if (bIdx !== -1) {
      const rec = this.beacons[bIdx];
      if (rec.wisp && rec.wisp.material) {
        if (rec.wisp.material.map) rec.wisp.material.map.dispose();
        rec.wisp.material.dispose();
      }
      if (rec.group.parent) rec.group.parent.remove(rec.group);
      this.beacons.splice(bIdx, 1);
    }
    if (this.pinnedEchoId === id) this.pinnedEchoId = null;
    if (this.activeEchoId === id) this._deactivateEcho();
    if (this.callbacks.onJournalUpdated) {
      this.callbacks.onJournalUpdated(this.getSnapshot());
    }
    return true;
  }

  _stepLyrics(dt, t, playerPos, cameraPos, fwdVec, rightVec, spectrum = null) {
    const midAmp = spectrum ? spectrum.mid : 0;
    // 1. Update live 3D floating lyric ribbons (fade, face camera, fly-through stardust scatter)
    for (let i = this.floatingLyrics.length - 1; i >= 0; i--) {
      const item = this.floatingLyrics[i];
      item.age += dt;
      item.mesh.position.addScaledVector(item.driftVel, dt);
      item.mesh.position.y += Math.sin(t * 1.4 + i) * 0.12 * dt;
      if (cameraPos) {
        item.mesh.lookAt(cameraPos);
      }
      if (!item.scattered) {
        item.mesh.scale.setScalar(1.0 + midAmp * 0.06);
      }

      if (!item.scattered && playerPos && playerPos.distanceTo(item.mesh.position) < 2.35) {
        item.scattered = true;
        item.driftVel.y += 1.45;
        item.age = Math.max(item.age, item.life - 1.15);
        for (let p = 0; p < 18; p++) {
          const scatterOrigin = item.mesh.position.clone().add(
            new THREE.Vector3((Math.random() - 0.5) * 3.8, (Math.random() - 0.5) * 0.65, (Math.random() - 0.5) * 1.2),
          );
          this.stardust.emit(
            scatterOrigin,
            new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.9 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
            item.color,
            1.4,
            1,
          );
        }
        const sc = this.audio.scale;
        this.audio.chime(item.mesh.position, sc[Math.floor(Math.random() * sc.length)], 0.34, { decay: 1.4, send: 0.9 });
      }

      const fadeIn = Math.min(1, item.age / 0.60);
      const remain = item.life - item.age;
      const fadeOut = Math.max(0, Math.min(1, remain / (item.scattered ? 1.15 : 2.4)));
      const nextOpacity = Math.max(0, Math.min(0.98, fadeIn * fadeOut * 0.98));
      item.mat.uniforms.uOpacity.value = nextOpacity;

      if (item.age >= item.life || nextOpacity <= 0.004) {
        this._disposeFloatingLyric(item);
        this.floatingLyrics.splice(i, 1);
      }
    }

    // 2. Sync lyric line clock for active echo (locked strictly to ready HTMLAudio currentTime)
    if (!this.activeEchoId || !this._parsedActive || !this._activeEchoObj) return;
    if (this.isPaused && this._activeLineIdx !== -99) return;
    const stepDt = this.isPaused ? 0 : dt;
    const audioTime = this.audio.getSyncedPlaybackTime();
    let elapsed = 0;
    if (audioTime !== null) {
      elapsed = audioTime;
      this._lyricPlayClock = elapsed;
    } else {
      this._lyricPlayClock += stepDt;
      elapsed = this._lyricPlayClock;
    }
    this._syncAndEmitCurrentLyric(elapsed, playerPos, cameraPos, fwdVec, rightVec);
  }

  _syncAndEmitCurrentLyric(elapsedOverride = null, playerPos = null, cameraPos = null, fwdVec = null, rightVec = null) {
    if (!this.activeEchoId || !this._parsedActive || !this._activeEchoObj) return;
    const { isTimed, lines } = this._parsedActive;
    if (!lines || lines.length === 0) return;

    let elapsed = elapsedOverride;
    if (elapsed === null) {
      const audioTime = this.audio.getSyncedPlaybackTime();
      elapsed = audioTime !== null ? audioTime : (this._lyricPlayClock || 0);
    }

    const baseOffset = this._getEffectiveLyricOffset(this._activeEchoObj, this._parsedActive);
    const syncTime = Math.max(0, elapsed + baseOffset);

    const st = findLyricState(this._parsedActive, syncTime);
    const idx = st.idx;
    const syncStatus = !st.isTimed
      ? 'untimed'
      : (this._activeEchoObj.isFullTrack
        ? 'exact'
        : (typeof this._activeEchoObj.lyricOffset === 'number' ? 'calibrated' : 'estimated'));

    if (idx !== this._activeLineIdx) {
      this._activeLineIdx = idx;
      this._lastProgressEmit = st.lineProgress;
      const curr = idx >= 0 ? st.curr : `♪ ${this._activeEchoObj.title}`;

      if (this.callbacks.onLyricLineChanged) {
        this.callbacks.onLyricLineChanged({
          prev: st.prev,
          curr,
          next: st.next,
          idx,
          total: st.total,
          offsetSec: Math.round(baseOffset * 10) / 10,
          isTimed: st.isTimed,
          isEnhanced: st.isEnhanced,
          lineProgress: st.lineProgress,
          syncStatus,
          echo: this._activeEchoObj,
        });
      }
      if (this.lyrics3DEnabled && idx >= 0 && lines[idx] && lines[idx].text) {
        this._spawn3DLyricRibbon(
          lines[idx].text,
          this._activeEchoObj.color || 0x38ecff,
          playerPos || this._lastPlayerPos,
          fwdVec || this._lastFwdVec,
          rightVec || this._lastRightVec,
          cameraPos,
        );
      }
    } else if (
      st.isTimed &&
      idx >= 0 &&
      this.callbacks.onLyricProgress &&
      Math.abs(st.lineProgress - this._lastProgressEmit) >= 0.003
    ) {
      this._lastProgressEmit = st.lineProgress;
      this.callbacks.onLyricProgress(st.lineProgress, true);
    }
  }

  setExternalPlayerActive(active) {
    this.externalPlayerActive = Boolean(active);
    if (this.externalPlayerActive) {
      this.pinnedEchoId = null;
      this._deactivateEcho();
    }
  }

  spawnExternalLyricRibbon(text, colorHex = 0x52f2ff) {
    if (!this.lyrics3DEnabled || !text || !String(text).trim()) return;
    this._spawn3DLyricRibbon(
      String(text).trim(),
      colorHex,
      this._lastPlayerPos,
      this._lastFwdVec,
      this._lastRightVec,
      this._lastCameraPos,
    );
  }

  _onTouchAmbientLyric(v) {
    const switched = this.activeEchoId !== v.echoId;
    if (!this.externalPlayerActive && switched && this._touchSwitchDebounce > 0) {
      return;
    }
    v.cooldown = 7.5;
    v.mat.uniforms.uOpacity.value = 0;

    for (let p = 0; p < 22; p++) {
      const origin = v.mesh.position.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 4.4, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 1.4),
      );
      this.stardust.emit(
        origin,
        new THREE.Vector3((Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 1.5, (Math.random() - 0.5) * 2.4),
        v.color,
        1.5,
        1,
      );
    }
    this.world.spawnCausticRing(v.mesh.position, new THREE.Vector3(0, 1, 0), 3.6, v.color);
    const sc = this.audio.scale;
    this.audio.chime(v.mesh.position, sc[Math.floor(Math.random() * sc.length)], 0.40, { decay: 1.5, send: 0.92 });

    if (this.externalPlayerActive) return;

    if (switched) {
      this._touchSwitchDebounce = 0.35;
      this._beaconSuppressTimer = 2.8;
      this.pinnedEchoId = null;
      this._activateEcho(v.echoId, false, { triggerSource: 'lyric', startLineIdx: v.lineIdx });
      if (this.callbacks.onLyricTouched) {
        this.callbacks.onLyricTouched(this.getEchoById(v.echoId), v.text, true);
      }
    } else if (this.callbacks.onLyricTouched) {
      this.callbacks.onLyricTouched(this.getEchoById(v.echoId), v.text, false);
    }
  }

  _stepAmbientLyrics(dt, t, playerPos, cameraPos, lockActiveSong = false) {
    if (!this.lyrics3DEnabled) return;

    const realmId = this.world.activeRealmId || 'macro_leaf';
    for (const v of this.ambientLyrics) {
      if (v.realmId !== realmId) continue;

      v.mesh.position.set(
        v.basePos.x + Math.cos(t * 0.24 + v.phase) * 1.1,
        v.basePos.y + Math.sin(t * 0.58 + v.phase) * 0.52,
        v.basePos.z + Math.sin(t * 0.21 + v.phase * 1.3) * 1.1,
      );
      if (cameraPos) {
        v.mesh.lookAt(cameraPos);
      }

      if (v.cooldown > 0) {
        v.cooldown = Math.max(0, v.cooldown - dt);
        v.mat.uniforms.uOpacity.value = v.cooldown > 2.4 ? 0 : (1 - v.cooldown / 2.4) * 0.94;
        v.mesh.scale.setScalar(1.0);
        continue;
      }

      const d = v.mesh.position.distanceTo(playerPos);
      let baseAlpha = 0.46;
      if (d <= 10.0) baseAlpha = 1.0;
      else if (d <= 22.0) baseAlpha = 0.92 + (22.0 - d) / 12.0 * 0.08;
      else if (d < 76.0) baseAlpha = 0.46 + (76.0 - d) / 54.0 * 0.46;

      if (this.activeEchoId === v.echoId) {
        v.mesh.scale.setScalar(1.04 + 0.04 * Math.sin(t * 2.2 + v.phase));
        v.mat.uniforms.uOpacity.value = baseAlpha;
      } else if (this.activeEchoId) {
        v.mesh.scale.setScalar(1.0);
        v.mat.uniforms.uOpacity.value = baseAlpha * 0.84;
      } else {
        v.mesh.scale.setScalar(1.0);
        v.mat.uniforms.uOpacity.value = baseAlpha;
      }

      if (!lockActiveSong && d < 4.5) {
        v.mesh.worldToLocal(this._tmpLocal.copy(playerPos));
        if (
          Math.abs(this._tmpLocal.x) <= 3.1 &&
          Math.abs(this._tmpLocal.y) <= 1.25 &&
          Math.abs(this._tmpLocal.z) <= 1.45
        ) {
          this._onTouchAmbientLyric(v);
        }
      }
    }
  }

  _onTouchAmbientCover(c) {
    c.cooldown = 7.5;
    c.mat.uniforms.uOpacity.value = 0;

    for (let p = 0; p < 24; p++) {
      const origin = c.mesh.position.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 3.0, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 1.4),
      );
      this.stardust.emit(
        origin,
        new THREE.Vector3((Math.random() - 0.5) * 2.6, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 2.6),
        c.color,
        1.6,
        1,
      );
    }
    this.world.spawnCausticRing(c.mesh.position, new THREE.Vector3(0, 1, 0), 4.0, c.color);
    const sc = this.audio.scale;
    this.audio.chime(c.mesh.position, sc[Math.floor(Math.random() * sc.length)], 0.44, { decay: 1.6, send: 0.94 });

    if (this.externalPlayerActive) return;

    const switched = this.activeEchoId !== c.echoId;
    if (switched) {
      this._touchSwitchDebounce = 0.45;
      this._beaconSuppressTimer = 3.2;
      this.pinnedEchoId = null;
      this._activateEcho(c.echoId, false, { triggerSource: 'cover', startLineIdx: 0 });
      if (this.callbacks.onCoverTouched) {
        this.callbacks.onCoverTouched(this.getEchoById(c.echoId), true);
      }
    } else {
      this._beaconSuppressTimer = Math.max(this._beaconSuppressTimer, 1.5);
      if (this.callbacks.onCoverTouched) {
        this.callbacks.onCoverTouched(this.getEchoById(c.echoId), false);
      }
    }
  }

  _stepAmbientCovers(dt, t, playerPos, cameraPos, lockActiveSong = false) {
    if (!this.lyrics3DEnabled) return;

    const realmId = this.world.activeRealmId || 'macro_leaf';
    for (const c of this.ambientCovers) {
      if (c.realmId !== realmId) continue;

      c.mesh.position.set(
        c.basePos.x + Math.cos(t * 0.20 + c.phase) * 1.25,
        c.basePos.y + Math.sin(t * 0.52 + c.phase) * 0.65,
        c.basePos.z + Math.sin(t * 0.18 + c.phase * 1.2) * 1.25,
      );
      if (cameraPos) {
        c.mesh.lookAt(cameraPos);
        c.mesh.rotateZ(Math.sin(t * 0.45 + c.phase) * 0.065);
      }

      if (c.cooldown > 0) {
        c.cooldown = Math.max(0, c.cooldown - dt);
        c.mat.uniforms.uOpacity.value = c.cooldown > 2.4 ? 0 : (1 - c.cooldown / 2.4) * 0.94;
        c.mesh.scale.setScalar(1.0);
        continue;
      }

      const d = c.mesh.position.distanceTo(playerPos);
      let baseAlpha = 0.46;
      if (d <= 12.0) baseAlpha = 1.0;
      else if (d <= 26.0) baseAlpha = 0.92 + (26.0 - d) / 14.0 * 0.08;
      else if (d < 76.0) baseAlpha = 0.46 + (76.0 - d) / 50.0 * 0.46;

      if (this.activeEchoId === c.echoId) {
        c.mesh.scale.setScalar(1.10 + 0.045 * Math.sin(t * 2.4 + c.phase));
        c.mat.uniforms.uOpacity.value = baseAlpha;
      } else if (this.activeEchoId) {
        c.mesh.scale.setScalar(1.0);
        c.mat.uniforms.uOpacity.value = baseAlpha * 0.84;
      } else {
        c.mesh.scale.setScalar(1.0);
        c.mat.uniforms.uOpacity.value = baseAlpha;
      }

      if (!lockActiveSong && d < 4.8) {
        c.mesh.worldToLocal(this._tmpLocal.copy(playerPos));
        if (
          Math.abs(this._tmpLocal.x) <= 2.25 &&
          Math.abs(this._tmpLocal.y) <= 2.05 &&
          Math.abs(this._tmpLocal.z) <= 2.0
        ) {
          this._onTouchAmbientCover(c);
        }
      }
    }
  }

  /** Return nearest fixed ambient cover in active realm (used by Mirage Gallery & Wayfinder HUD). */
  getNearestFixedCoverInfo(playerPos) {
    if (!playerPos) return null;
    const realmId = this.world.activeRealmId || 'macro_leaf';
    let bestReady = null;
    let bestReadyDist = Infinity;
    let bestAny = null;
    let bestAnyDist = Infinity;

    for (const c of this.ambientCovers) {
      if (c.realmId !== realmId || !c.mesh) continue;
      const d = c.mesh.position.distanceTo(playerPos);
      if (d < bestAnyDist) {
        bestAnyDist = d;
        bestAny = c;
      }
      if (c.cooldown <= 0 && d < bestReadyDist) {
        bestReadyDist = d;
        bestReady = c;
      }
    }

    const chosen = bestReady || bestAny;
    if (!chosen) return null;
    const chosenDist = bestReady ? bestReadyDist : bestAnyDist;
    const def = this._getAllDefs().find((d) => d.id === chosen.echoId);
    return {
      dist: chosenDist,
      pos: chosen.mesh.position,
      echoId: chosen.echoId,
      title: def ? def.title : '',
    };
  }

  _stepMirageCovers(dt, t, playerPos, cameraPos, fwdVec, rightVec, lockActiveSong = false) {
    if (this._mirageSpawnCooldown > 0) this._mirageSpawnCooldown -= dt;
    if (!this.lyrics3DEnabled || !playerPos || !fwdVec || !rightVec) return;

    const realmId = this.world.activeRealmId || 'macro_leaf';
    const nearestFixed = this.getNearestFixedCoverInfo(playerPos);
    const isAwayFromFixed = !nearestFixed || nearestFixed.dist > 26.0;

    // Update existing pooled mirage covers
    for (let i = this.mirageCovers.length - 1; i >= 0; i--) {
      const m = this.mirageCovers[i];
      if (m.realmId !== realmId) {
        if (m.mesh && m.mesh.parent) m.mesh.parent.remove(m.mesh);
        if (m.mat) m.mat.dispose();
        this.mirageCovers.splice(i, 1);
        continue;
      }

      m.age += dt;
      m.mesh.position.set(
        m.basePos.x + Math.cos(t * 0.24 + m.phase) * 0.9,
        m.basePos.y + Math.sin(t * 0.56 + m.phase) * 0.55,
        m.basePos.z + Math.sin(t * 0.22 + m.phase * 1.2) * 0.9,
      );
      if (cameraPos) {
        m.mesh.lookAt(cameraPos);
        m.mesh.rotateZ(Math.sin(t * 0.42 + m.phase) * 0.055);
      }

      const d = m.mesh.position.distanceTo(playerPos);
      if (!m.leaving && (m.age >= m.life || d > 44.0 || (nearestFixed && nearestFixed.dist < 17.0))) {
        m.leaving = true;
        m.leaveTime = 0;
      }

      let alpha = 0.86;
      if (m.leaving) {
        m.leaveTime += dt;
        alpha = Math.max(0, (1 - m.leaveTime / 1.1) * 0.86);
      } else if (m.age < 1.2) {
        alpha = (m.age / 1.2) * 0.86;
      }
      m.mat.uniforms.uOpacity.value = alpha;

      if (!lockActiveSong && !m.touched && !m.leaving && d < 4.8) {
        m.mesh.worldToLocal(this._tmpLocal.copy(playerPos));
        if (
          Math.abs(this._tmpLocal.x) <= 2.25 &&
          Math.abs(this._tmpLocal.y) <= 2.05 &&
          Math.abs(this._tmpLocal.z) <= 2.0
        ) {
          m.touched = true;
          m.leaving = true;
          m.leaveTime = 0;
          for (let p = 0; p < 24; p++) {
            const origin = m.mesh.position.clone().add(
              new THREE.Vector3((Math.random() - 0.5) * 3.0, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 1.4),
            );
            this.stardust.emit(
              origin,
              new THREE.Vector3((Math.random() - 0.5) * 2.6, 0.8 + Math.random() * 1.6, (Math.random() - 0.5) * 2.6),
              m.color,
              1.6,
              1,
            );
          }
          this.world.spawnCausticRing(m.mesh.position, new THREE.Vector3(0, 1, 0), 4.0, m.color);
          const sc = this.audio.scale;
          this.audio.chime(m.mesh.position, sc[Math.floor(Math.random() * sc.length)], 0.44, { decay: 1.6, send: 0.94 });

          if (!this.externalPlayerActive) {
            const switched = this.activeEchoId !== m.echoId;
            if (switched) {
              this._touchSwitchDebounce = 0.45;
              this._beaconSuppressTimer = 3.2;
              this.pinnedEchoId = null;
              this._activateEcho(m.echoId, false, { triggerSource: 'cover', startLineIdx: 0 });
            } else {
              this._beaconSuppressTimer = Math.max(this._beaconSuppressTimer, 1.5);
            }
            if (this.callbacks.onCoverTouched) {
              this.callbacks.onCoverTouched(this.getEchoById(m.echoId), switched);
            }
          }
        }
      }

      if (m.leaving && alpha <= 0.004) {
        if (m.mesh && m.mesh.parent) m.mesh.parent.remove(m.mesh);
        if (m.mat) m.mat.dispose();
        this.mirageCovers.splice(i, 1);
      }
    }

    // Spawn mirage cover ahead when player wanders far from fixed gallery covers
    if (!lockActiveSong && isAwayFromFixed && this.mirageCovers.length < 2 && this._mirageSpawnCooldown <= 0) {
      const realmDefs = this._getAllDefs().filter((d) => d.realmId === realmId);
      if (realmDefs.length === 0) return;

      let picked = null;
      for (let attempt = 0; attempt < realmDefs.length; attempt++) {
        const candidate = realmDefs[(this._mirageCursor++) % realmDefs.length];
        const inUse = this.mirageCovers.some((mc) => mc.echoId === candidate.id);
        if (realmDefs.length > 1 && (candidate.id === this.activeEchoId || inUse)) continue;
        picked = candidate;
        break;
      }
      if (!picked) picked = realmDefs[this._mirageCursor % realmDefs.length];
      const asset = this._getOrCreateCoverAsset(picked.id);
      if (!asset) return;

      const flatFwd = new THREE.Vector3(fwdVec.x, 0, fwdVec.z);
      if (flatFwd.lengthSq() < 1e-4) flatFwd.set(0, 0, -1);
      flatFwd.normalize();
      const flatRight = new THREE.Vector3(rightVec.x, 0, rightVec.z);
      if (flatRight.lengthSq() < 1e-4) flatRight.set(1, 0, 0);
      flatRight.normalize();

      this._mirageSide *= -1;
      const distAhead = 16 + Math.random() * 6;
      const lat = this._mirageSide * (2.8 + Math.random() * 2.7);
      const cfg = REALM_SPATIAL_CONFIG[realmId] || { spawn: [0, 6.5, 12], minY: 1.5, maxY: 13.5 };
      const spawnPos = new THREE.Vector3()
        .copy(playerPos)
        .addScaledVector(flatFwd, distAhead)
        .addScaledVector(flatRight, lat);
      spawnPos.y = Math.max(cfg.minY + 1.5, Math.min(cfg.maxY + 4, playerPos.y + (Math.random() - 0.35) * 3.0));
      const rHoriz = Math.hypot(spawnPos.x, spawnPos.z);
      if (rHoriz > 62) {
        const s = 62 / rHoriz;
        spawnPos.x *= s;
        spawnPos.z *= s;
      }

      const mat = this._createCrispLyricMaterial(asset.tex, 0.0);
      const mesh = new THREE.Mesh(this.ambientCoverGeo, mat);
      mesh.position.copy(spawnPos);
      if (cameraPos) mesh.lookAt(cameraPos);
      this.mirageGroup.add(mesh);

      this.mirageCovers.push({
        echoId: picked.id,
        realmId,
        color: picked.color || 0x38ecff,
        basePos: spawnPos,
        mesh,
        mat,
        phase: Math.random() * Math.PI * 2,
        age: 0,
        life: 16.0,
        leaving: false,
        leaveTime: 0,
        touched: false,
      });
      this._mirageSpawnCooldown = 3.2;
    }
  }

  _stepCoverSpectrumRing(_dt, t, spectrum = null) {
    if (!this.lyrics3DEnabled || !this.activeEchoId || this.isPaused || this.externalPlayerActive) {
      this.coverSpectrumGroup.visible = false;
      return;
    }
    const realmId = this.world.activeRealmId || 'macro_leaf';
    let targetCover = this.ambientCovers.find(
      (c) => c.realmId === realmId && c.echoId === this.activeEchoId && c.cooldown <= 0 && c.mesh,
    );
    if (!targetCover) {
      targetCover = this.mirageCovers.find(
        (m) => m.realmId === realmId && m.echoId === this.activeEchoId && !m.leaving && m.mesh,
      );
    }
    if (!targetCover) {
      this.coverSpectrumGroup.visible = false;
      return;
    }

    this.coverSpectrumGroup.visible = true;
    this.coverSpectrumGroup.position.copy(targetCover.mesh.position);
    this.coverSpectrumGroup.quaternion.copy(targetCover.mesh.quaternion);
    this._specOffset.set(0, 0, -0.14).applyQuaternion(this.coverSpectrumGroup.quaternion);
    this.coverSpectrumGroup.position.add(this._specOffset);

    const domCol = this.getDominantColor(this.activeEchoId);
    this._specBaseCol.setHex(domCol);
    this.coverSpecRingMat.color.copy(this._specBaseCol);

    const bass = spectrum ? spectrum.bass : 0;
    const beat = spectrum ? spectrum.beatPulse : 0;
    const bands = spectrum && spectrum.bands ? spectrum.bands : null;

    const ringScale = 1.0 + bass * 0.07 + beat * 0.05;
    this.coverSpecRing.scale.setScalar(ringScale);
    this.coverSpecRingMat.opacity = Math.min(0.85, 0.34 + bass * 0.34 + beat * 0.22);

    const radius = 2.06 * ringScale;
    const rotOffset = t * 0.14;
    for (let i = 0; i < 32; i++) {
      const bandIdx = i < 16 ? i * 2 : (31 - i) * 2;
      const amp = bands ? (bands[Math.min(31, bandIdx)] || 0) : (0.18 + 0.14 * Math.sin(t * 4.0 + i * 0.5));
      const h = 0.16 + amp * 1.68 + beat * 0.30;
      const ang = (i / 32) * Math.PI * 2 + rotOffset;
      this._specDummy.position.set(Math.cos(ang) * radius, Math.sin(ang) * radius, 0);
      this._specDummy.rotation.set(0, 0, ang - Math.PI * 0.5);
      this._specDummy.scale.set(1.0 + beat * 0.18, h, 1.0);
      this._specDummy.updateMatrix();
      this.coverSpecBars.setMatrixAt(i, this._specDummy.matrix);

      this._specWorkCol.copy(this._specBaseCol).lerp(this._specPeakCol, Math.min(1, amp * 0.85 + beat * 0.25));
      this.coverSpecBars.setColorAt(i, this._specWorkCol);
    }
    this.coverSpecBars.instanceMatrix.needsUpdate = true;
    if (this.coverSpecBars.instanceColor) this.coverSpecBars.instanceColor.needsUpdate = true;
  }

  _stepMusicCompanionAura(dt, t, playerPos, fwdVec, rightVec, spectrum = null) {
    const musicPlaying = (this.activeEchoId && !this.isPaused) || this.externalPlayerActive;
    if (!musicPlaying || !playerPos || !fwdVec || !rightVec) return;

    this._rhythmEmitTimer -= dt;
    this._rhythmRingTimer -= dt;
    const beatPulse = spectrum ? spectrum.beatPulse : 0;
    const bass = spectrum ? spectrum.bass : 0;
    const auraColor = (this._activeEchoObj && this._activeEchoObj.color) || 0x45eeff;

    if (this._rhythmEmitTimer <= 0) {
      this._rhythmEmitTimer = beatPulse > 0.72 ? 0.14 : 0.24;
      const emitCount = beatPulse > 0.78 ? 3 : 2;
      for (let k = 0; k < emitCount; k++) {
        const ahead = 4 + Math.random() * 6;
        const side = (k % 2 === 0 ? -1 : 1) * (1.2 + Math.random() * 2.3);
        const origin = playerPos.clone()
          .addScaledVector(fwdVec, ahead)
          .addScaledVector(rightVec, side);
        origin.y += (Math.random() - 0.3) * 2.2;
        this.stardust.emit(
          origin,
          new THREE.Vector3((Math.random() - 0.5) * (0.7 + bass), 0.45 + Math.random() * 0.55 + bass * 0.45, (Math.random() - 0.5) * (0.7 + bass)),
          auraColor,
          1.35,
          1,
        );
      }
    }

    if (this._rhythmRingTimer <= 0 || (beatPulse > 0.86 && this._rhythmRingTimer < 2.2)) {
      this._rhythmRingTimer = beatPulse > 0.86 ? 2.8 : 3.4;
      const ringPos = playerPos.clone().addScaledVector(fwdVec, 6.5);
      ringPos.y += Math.sin(t * 1.4) * 0.6 - 0.8;
      this.world.spawnCausticRing(ringPos, new THREE.Vector3(0, 1, 0), 3.2 + beatPulse * 1.4, auraColor);
    }
  }

  update(dt, t, playerPos, cameraPos = null, fwdVec = null, rightVec = null, spectrum = null, opts = {}) {
    const lockActiveSong = Boolean(opts && opts.lockActiveSong && (this.activeEchoId || this.externalPlayerActive));
    if (this._touchSwitchDebounce > 0) this._touchSwitchDebounce = Math.max(0, this._touchSwitchDebounce - dt);
    if (this._beaconSuppressTimer > 0) this._beaconSuppressTimer = Math.max(0, this._beaconSuppressTimer - dt);
    if (playerPos) this._lastPlayerPos.copy(playerPos);
    if (fwdVec) this._lastFwdVec.copy(fwdVec);
    if (rightVec) this._lastRightVec.copy(rightVec);
    if (cameraPos) this._lastCameraPos.copy(cameraPos);

    const realmId = this.world.activeRealmId || 'macro_leaf';
    let nearest = null;
    let nearestDist = Infinity;
    const closestList = [];

    for (const b of this.beacons) {
      if (b.realmId !== realmId) continue;
      b.pos.y = b.basePos.y + Math.sin(t * 1.15 + b.phase) * 0.28;
      b.core.rotation.y = t * 0.65 + b.phase;
      b.core.rotation.x = Math.sin(t * 0.45 + b.phase) * 0.25;
      b.ring1.rotation.z = t * 0.55 + b.phase;
      b.ring2.rotation.x = -t * 0.42 + b.phase;
      if (b.wisp) {
        const ang = t * 0.46 + b.phase;
        b.wisp.position.set(
          Math.cos(ang) * 1.35,
          2.02 + Math.sin(t * 0.9 + b.phase) * 0.22,
          Math.sin(ang) * 1.35,
        );
      }

      const d = b.pos.distanceTo(playerPos);
      if (d < nearestDist) {
        nearestDist = d;
        nearest = b;
      }
      closestList.push({ b, d });
      if (d < 14.0 && Math.random() < 0.22) {
        this.stardust.emit(
          b.pos,
          new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.7 + Math.random() * 0.8, (Math.random() - 0.5) * 0.9),
          b.color,
          1.1,
          1,
        );
      }
    }

    closestList.sort((a, x) => a.d - x.d);
    for (let i = 0; i < this._beaconLightPool.length; i++) {
      const pl = this._beaconLightPool[i];
      const item = closestList[i];
      if (item && item.d < 34.0) {
        pl.position.copy(item.b.pos);
        pl.color.setHex(item.b.color);
        pl.intensity = 1.35;
      } else {
        pl.intensity = 0;
      }
    }

    // Explicit album covers always take priority over floating lyrics on overlapping frames
    this._stepAmbientCovers(dt, t, playerPos, cameraPos, lockActiveSong);
    this._stepMirageCovers(dt, t, playerPos, cameraPos, fwdVec, rightVec, lockActiveSong);
    this._stepAmbientLyrics(dt, t, playerPos, cameraPos, lockActiveSong);
    this._stepCoverSpectrumRing(dt, t, spectrum);
    this._stepLyrics(dt, t, playerPos, cameraPos, fwdVec, rightVec, spectrum);
    this._stepMusicCompanionAura(dt, t, playerPos, fwdVec, rightVec, spectrum);

    // Spatial acoustic hint when approaching an unrecognized beacon (11m..25m)
    if (!this.pinnedEchoId && !this.activeEchoId && nearest && nearestDist >= 10.0 && nearestDist < 26.0) {
      this._whisperTimer -= dt;
      if (this._whisperTimer <= 0) {
        this._whisperTimer = 3.8;
        const sc = this.audio.scale;
        this.audio.chime(nearest.pos, sc[Math.floor(nearest.phase * 10) % sc.length], 0.28, { decay: 1.5, send: 0.92 });
      }
    }

    // Proximity Song & Copy Recognition with hysteresis (suppressed right after touching a cover/lyric or while surfing)
    if (this.externalPlayerActive || this.pinnedEchoId || lockActiveSong) return;

    if (!this.activeEchoId) {
      if (this._beaconSuppressTimer <= 0 && this._touchSwitchDebounce <= 0 && nearest && nearestDist <= 6.5) {
        this._activateEcho(nearest.id, false, { triggerSource: 'beacon' });
      }
    } else {
      const cur = this.beacons.find((b) => b.id === this.activeEchoId && b.realmId === realmId);
      if (!cur && this.playbackSource === 'beacon') {
        this._deactivateEcho();
      } else if (
        this._beaconSuppressTimer <= 0 &&
        this._touchSwitchDebounce <= 0 &&
        nearest &&
        nearest.id !== this.activeEchoId &&
        nearestDist <= 3.6
      ) {
        this._beaconSuppressTimer = 1.2;
        this._activateEcho(nearest.id, false, { triggerSource: 'beacon' });
      }
    }
  }
}
