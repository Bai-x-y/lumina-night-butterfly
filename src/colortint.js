export const ALBUM_TINT_KEY = 'lumina_album_tint_v1';

let _sampleCanvas = null;
let _sampleCtx = null;

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function rgbToHsl(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hue2rgb(p, q, t) {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

/**
 * Extract a vivid nocturnal bioluminescent dominant hex color from an RGBA pixel buffer.
 * Uses 12 hue buckets weighted by saturation and mid-luminance so complementary colors never mud.
 */
export function extractDominantColorFromPixels(rgba, fallbackHex = 0x5ceeff) {
  if (!rgba || rgba.length < 4) return fallbackHex;

  const BUCKETS = 12;
  const weightSum = new Float64Array(BUCKETS);
  const rSum = new Float64Array(BUCKETS);
  const gSum = new Float64Array(BUCKETS);
  const bSum = new Float64Array(BUCKETS);

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 64) continue;
    const r = rgba[i] / 255;
    const g = rgba[i + 1] / 255;
    const b = rgba[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = max > 0.0001 ? (max - min) / max : 0;

    if (lum < 0.14 || lum > 0.90 || sat < 0.18) continue;

    const [h] = rgbToHsl(r, g, b);
    const bucket = Math.min(BUCKETS - 1, Math.floor(h * BUCKETS));
    const lumWeight = Math.max(0.15, 1.0 - Math.abs(lum - 0.52) * 1.1);
    const w = sat * sat * lumWeight;

    weightSum[bucket] += w;
    rSum[bucket] += r * w;
    gSum[bucket] += g * w;
    bSum[bucket] += b * w;
  }

  let bestBucket = -1;
  let bestWeight = 0;
  for (let b = 0; b < BUCKETS; b++) {
    if (weightSum[b] > bestWeight) {
      bestWeight = weightSum[b];
      bestBucket = b;
    }
  }
  if (bestBucket === -1 || bestWeight <= 0.001) {
    return fallbackHex;
  }

  const avgR = clamp01(rSum[bestBucket] / bestWeight);
  const avgG = clamp01(gSum[bestBucket] / bestWeight);
  const avgB = clamp01(bSum[bestBucket] / bestWeight);
  const [h, s, l] = rgbToHsl(avgR, avgG, avgB);
  const outS = Math.max(0.52, Math.min(0.95, s));
  const outL = Math.max(0.42, Math.min(0.72, l));
  const [nr, ng, nb] = hslToRgb(h, outS, outL);

  const ri = Math.round(clamp01(nr) * 255);
  const gi = Math.round(clamp01(ng) * 255);
  const bi = Math.round(clamp01(nb) * 255);
  return (ri << 16) | (gi << 8) | bi;
}

/** Draw an Image or Canvas into a 16x16 offscreen canvas and extract dominant hex color (CORS-safe). */
export function extractDominantColorFromImage(source, fallbackHex = 0x5ceeff) {
  if (!source) return fallbackHex;
  try {
    if (typeof document === 'undefined') return fallbackHex;
    if (!_sampleCanvas) {
      _sampleCanvas = document.createElement('canvas');
      _sampleCanvas.width = 16;
      _sampleCanvas.height = 16;
      _sampleCtx = _sampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!_sampleCtx) return fallbackHex;
    _sampleCtx.clearRect(0, 0, 16, 16);
    _sampleCtx.drawImage(source, 0, 0, 16, 16);
    const imgData = _sampleCtx.getImageData(0, 0, 16, 16);
    if (!imgData || !imgData.data) return fallbackHex;
    return extractDominantColorFromPixels(imgData.data, fallbackHex);
  } catch (_) {
    return fallbackHex;
  }
}
