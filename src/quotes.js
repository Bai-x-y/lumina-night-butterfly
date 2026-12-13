import { toSimplifiedChinese } from './zhconv.js';

export const QUOTES_STORAGE_KEY = 'lumina_saved_quotes_v1';
export const MAX_SAVED_QUOTES = 80;

const PLACEHOLDER_RE = /^(?:正在匹配|未匹配到|歌词加载中|暂无歌词|纯音乐|等待洛雪|欢迎来到)/;

/** Normalize a lyric line to crisp Simplified Chinese and reject non-lyric placeholder strings. */
export function normalizeQuoteText(raw) {
  const s = toSimplifiedChinese(String(raw || ''))
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  if (PLACEHOLDER_RE.test(s)) return '';
  return s;
}

function cleanSongTitle(rawTitle) {
  return toSimplifiedChinese(String(rawTitle || ''))
    .replace(/^《+|》+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadSavedQuotes() {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(QUOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((q) => q && typeof q.text === 'string' && q.text.trim()) : [];
  } catch (_) {
    return [];
  }
}

function writeSavedQuotes(list) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(QUOTES_STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch (_) {
    return false;
  }
}

export function saveQuote({
  text,
  title = '',
  artist = '',
  realmId = 'macro_leaf',
  realmName = '暗夜露叶林',
  colorHex = 0x5ceeff,
  echoId = null,
  thumbUrl = '',
} = {}) {
  const normText = normalizeQuoteText(text);
  if (!normText) {
    return { saved: false, reason: 'empty', list: loadSavedQuotes() };
  }
  const cleanTitle = cleanSongTitle(title) || '未名夜曲';
  const cleanArtist = toSimplifiedChinese(String(artist || '')).replace(/\s+/g, ' ').trim() || '夜境行吟';
  const dedupKey = `${normText.toLowerCase()}||${cleanTitle.toLowerCase()}`;

  const list = loadSavedQuotes();
  const existingIdx = list.findIndex((q) => {
    const kt = `${String(q.text || '').toLowerCase()}||${cleanSongTitle(q.title).toLowerCase()}`;
    return kt === dedupKey;
  });

  if (existingIdx !== -1) {
    const existing = {
      ...list[existingIdx],
      artist: cleanArtist || list[existingIdx].artist,
      realmId: realmId || list[existingIdx].realmId,
      realmName: realmName || list[existingIdx].realmName,
      colorHex: typeof colorHex === 'number' ? colorHex : (list[existingIdx].colorHex || 0x5ceeff),
      echoId: echoId || list[existingIdx].echoId || null,
      thumbUrl: thumbUrl && !String(thumbUrl).startsWith('data:image/')
        ? thumbUrl
        : (list[existingIdx].thumbUrl || ''),
      savedAt: Date.now(),
    };
    list.splice(existingIdx, 1);
    list.unshift(existing);
    writeSavedQuotes(list);
    return { saved: true, duplicate: true, quote: existing, total: list.length, list };
  }

  const safeThumb = thumbUrl && String(thumbUrl).startsWith('http') ? thumbUrl : '';
  const entry = {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    text: normText,
    title: cleanTitle,
    artist: cleanArtist,
    realmId,
    realmName,
    colorHex: typeof colorHex === 'number' ? colorHex : 0x5ceeff,
    echoId: echoId || null,
    thumbUrl: safeThumb,
    savedAt: Date.now(),
  };

  list.unshift(entry);
  if (list.length > MAX_SAVED_QUOTES) {
    list.length = MAX_SAVED_QUOTES;
  }
  writeSavedQuotes(list);
  return { saved: true, duplicate: false, quote: entry, total: list.length, list };
}

export function deleteSavedQuote(id) {
  const next = loadSavedQuotes().filter((q) => q.id !== id);
  writeSavedQuotes(next);
  return next;
}

export function clearSavedQuotes() {
  writeSavedQuotes([]);
  return [];
}

/** Measure & wrap mixed CJK / English text cleanly within maxWidth and maxLines. */
export function wrapCanvasText(ctx, text, maxWidth, maxLines = 3) {
  const s = String(text || '').trim();
  if (!s) return [];
  const measure = (str) => (ctx && typeof ctx.measureText === 'function' ? ctx.measureText(str).width : str.length * 24);

  const lines = [];
  let current = '';
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    // Keep ASCII word tokens intact so English words don't split awkwardly
    let token = ch;
    if (/[A-Za-z0-9']/.test(ch)) {
      let j = i + 1;
      while (j < s.length && /[A-Za-z0-9'\-]/.test(s[j])) j += 1;
      token = s.slice(i, j);
      i = j;
    } else {
      i += 1;
    }

    const candidate = current ? (current + token) : token.trimStart();
    if (current && measure(candidate) > maxWidth) {
      lines.push(current.trimEnd());
      if (lines.length >= maxLines) {
        const lastIdx = lines.length - 1;
        let last = lines[lastIdx];
        while (last.length > 1 && measure(`${last}…`) > maxWidth) {
          last = last.slice(0, -1);
        }
        lines[lastIdx] = `${last}…`;
        return lines;
      }
      current = token.trimStart();
    } else {
      current = candidate;
    }
  }

  if (current.trim()) {
    lines.push(current.trim());
  }
  if (lines.length > maxLines) {
    lines.length = maxLines;
  }
  return lines;
}

/** Load an image guaranteed not to taint a 2D canvas on file:// or cross-origin. */
export function loadCorsSafeImage(url) {
  return new Promise((resolve) => {
    if (!url || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const raw = String(url);
    const isLocalUri = raw.startsWith('data:') || raw.startsWith('blob:');
    const img = new Image();
    if (!isLocalUri) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (isLocalUri) {
        resolve(img);
        return;
      }
      try {
        if (typeof document !== 'undefined') {
          const probe = document.createElement('canvas');
          probe.width = 2;
          probe.height = 2;
          const pctx = probe.getContext('2d');
          if (pctx) {
            pctx.drawImage(img, 0, 0, 2, 2);
            probe.toDataURL('image/png');
          }
        }
        resolve(img);
      } catch (_) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = raw;
  });
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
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

function formatDateDot(ts) {
  const d = ts ? new Date(ts) : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

/**
 * Composite a Cinema "Lyric Postcard" PNG onto an offscreen 2D canvas.
 * Immune to Canvas CORS taint when provided a canvas-generated cover or null fallback.
 */
export function renderLyricPostcard(sourceCanvas, data = {}, coverImg = null, createCanvasFn = null) {
  const factory = createCanvasFn || ((w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  });

  const w = Math.max(640, Number((sourceCanvas && sourceCanvas.width) || 1280));
  const h = Math.max(360, Number((sourceCanvas && sourceCanvas.height) || 720));
  const out = factory(w, h);
  const ctx = out.getContext('2d');
  if (!ctx) {
    return out.toDataURL('image/png');
  }

  if (sourceCanvas) {
    ctx.drawImage(sourceCanvas, 0, 0, w, h);
  } else {
    ctx.fillStyle = '#04101d';
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle top vignette + rich cinema bottom gradient scrim
  const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.18);
  topGrad.addColorStop(0, 'rgba(2, 8, 18, 0.36)');
  topGrad.addColorStop(1, 'rgba(2, 8, 18, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, h * 0.18);

  const botGrad = ctx.createLinearGradient(0, h * 0.56, 0, h);
  botGrad.addColorStop(0, 'rgba(3, 10, 20, 0)');
  botGrad.addColorStop(0.55, 'rgba(3, 10, 20, 0.56)');
  botGrad.addColorStop(1, 'rgba(2, 7, 16, 0.88)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);

  // Delicate luminous editorial inner border
  const inset = Math.round(Math.min(w, h) * 0.026);
  ctx.save();
  ctx.strokeStyle = 'rgba(138, 240, 255, 0.24)';
  ctx.lineWidth = Math.max(1, Math.round(h / 720));
  drawRoundedRectPath(ctx, inset, inset, w - inset * 2, h - inset * 2, Math.round(inset * 0.7));
  ctx.stroke();
  ctx.restore();

  const scale = h / 720;
  const quoteRaw = normalizeQuoteText(data.text || '');
  const titleClean = cleanSongTitle(data.title || '') || '暗夜声景';
  const artistClean = toSimplifiedChinese(String(data.artist || '')).trim() || 'LUMINA Sanctuary';
  const realmLabel = toSimplifiedChinese(String(data.realmName || '暗夜秘境'));
  const dateStr = formatDateDot(data.savedAt);

  // Center-bottom Lyric Quote block
  const fontFamily = '"PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans SC", "Noto Serif SC", sans-serif';
  if (quoteRaw) {
    const quoteFontPx = Math.round(Math.max(20, Math.min(36, 26 * scale)));
    ctx.save();
    ctx.font = `500 ${quoteFontPx}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxTextW = Math.min(w * 0.74, w - inset * 6);
    const wrapped = wrapCanvasText(ctx, `「${quoteRaw}」`, maxTextW, 2);
    const lineH = quoteFontPx * 1.44;
    const baseY = h - Math.round(136 * scale) - ((wrapped.length - 1) * lineH) * 0.5;
    ctx.fillStyle = '#f5fdff';
    ctx.shadowColor = 'rgba(2, 10, 24, 0.92)';
    ctx.shadowBlur = Math.round(14 * scale);
    ctx.shadowOffsetY = Math.round(2 * scale);
    wrapped.forEach((line, idx) => {
      ctx.fillText(line, w * 0.5, baseY + idx * lineH);
    });
    ctx.restore();
  }

  // Bottom-left Album Cover Thumbnail + Song Title & Artist
  const padX = Math.round(inset * 2.0);
  const padY = Math.round(inset * 1.85);
  const coverSize = Math.round(Math.max(44, Math.min(72, 54 * scale)));
  const coverX = padX;
  const coverY = h - padY - coverSize;

  ctx.save();
  drawRoundedRectPath(ctx, coverX, coverY, coverSize, coverSize, Math.round(coverSize * 0.18));
  ctx.clip();
  let drewCover = false;
  if (coverImg) {
    try {
      ctx.drawImage(coverImg, coverX, coverY, coverSize, coverSize);
      drewCover = true;
    } catch (_) {
      drewCover = false;
    }
  }
  if (!drewCover) {
    const cg = ctx.createLinearGradient(coverX, coverY, coverX + coverSize, coverY + coverSize);
    cg.addColorStop(0, '#0d3452');
    cg.addColorStop(1, '#071b2e');
    ctx.fillStyle = cg;
    ctx.fillRect(coverX, coverY, coverSize, coverSize);
    ctx.strokeStyle = 'rgba(120, 244, 255, 0.55)';
    ctx.lineWidth = Math.max(1.5, 1.8 * scale);
    ctx.beginPath();
    ctx.arc(coverX + coverSize * 0.5, coverY + coverSize * 0.5, coverSize * 0.28, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(130, 242, 255, 0.48)';
  ctx.lineWidth = Math.max(1, 1.2 * scale);
  drawRoundedRectPath(ctx, coverX, coverY, coverSize, coverSize, Math.round(coverSize * 0.18));
  ctx.stroke();
  ctx.restore();

  const metaX = coverX + coverSize + Math.round(14 * scale);
  const titleFontPx = Math.round(Math.max(13, Math.min(20, 15.5 * scale)));
  const artistFontPx = Math.round(Math.max(11, Math.min(16, 12.2 * scale)));

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ebfcff';
  ctx.font = `500 ${titleFontPx}px ${fontFamily}`;
  ctx.fillText(`《${titleClean}》`, metaX, coverY + Math.round(5 * scale));
  ctx.fillStyle = 'rgba(168, 228, 248, 0.84)';
  ctx.font = `400 ${artistFontPx}px ${fontFamily}`;
  ctx.fillText(artistClean, metaX, coverY + Math.round((5 + titleFontPx * 1.28) * scale / Math.max(0.5, scale)));
  ctx.restore();

  // Bottom-right LUMINA signature + Realm + Date
  const brandFontPx = Math.round(Math.max(11, Math.min(17, 13 * scale)));
  const subFontPx = Math.round(Math.max(10, Math.min(14, 11 * scale)));
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = 'rgba(155, 242, 255, 0.88)';
  ctx.font = `500 ${brandFontPx}px ${fontFamily}`;
  ctx.fillText('L U M I N A', w - padX, h - padY - Math.round(subFontPx * 1.45));
  ctx.fillStyle = 'rgba(178, 226, 244, 0.68)';
  ctx.font = `400 ${subFontPx}px ${fontFamily}`;
  ctx.fillText(`${realmLabel} · ${dateStr}`, w - padX, h - padY);
  ctx.restore();

  return out.toDataURL('image/png');
}
