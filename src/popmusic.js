// Douyin viral pop music catalog & live preview lookup via zero-CORS Apple iTunes Search JSONP + LRCLIB synced lyrics.
// Zero API key, works cleanly on file:// with automatic graceful offline synth fallback.
import { toSimplifiedChinese, toTraditionalChinese } from './zhconv.js';

const PREVIEW_CACHE_KEY = 'lumina_douyin_preview_cache_v4';
const LYRICS_CACHE_KEY = 'lumina_pop_lyrics_cache_v7';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const previewCache = new Map();
const lyricsCache = new Map();
let jsonpSeq = 0;

export const POP_HOT_PRESETS = [
  '跳楼机',
  '悬溺',
  '起风了',
  '像晴天像雨天',
  '离别开出花',
  '晴天',
  '大鱼',
  '若把你',
  '苹果香',
  '如果呢',
  '星辰大海',
  '水星记',
];

function jsonpItunes(term, country = 'cn', limit = 8, timeoutMs = 6000) {
  if (typeof document === 'undefined' || !term) return Promise.resolve([]);
  return new Promise((resolve) => {
    const cbName = `__lumina_itunes_cb_${Date.now()}_${++jsonpSeq}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve([]);
    }, timeoutMs);

    window[cbName] = (data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(data && Array.isArray(data.results) ? data.results : []);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve([]);
    };

    const url =
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}` +
      `&country=${encodeURIComponent(country)}` +
      `&media=music&entity=song&limit=${limit}&callback=${cbName}`;
    script.async = true;
    script.src = url;
    (document.head || document.body || document.documentElement).appendChild(script);
  });
}

function normalizeItunesResults(results) {
  if (!Array.isArray(results)) return [];
  const out = [];
  const seen = new Set();

  for (const r of results) {
    if (!r || r.kind !== 'song' || !r.previewUrl || !/^https?:\/\//.test(r.previewUrl) || !r.trackName) continue;
    const tid = String(r.trackId || `${r.trackName}_${r.artistName || ''}`);
    if (seen.has(tid)) continue;
    seen.add(tid);

    const rawArt = String(r.artworkUrl100 || r.artworkUrl60 || '').trim();
    const artworkUrl = rawArt ? rawArt.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
    const thumbUrl = rawArt || artworkUrl;

    const title = String(r.trackName || '').trim();
    const artist = String(r.artistName || '抖音热歌').trim();
    const fullDuration = r.trackTimeMillis ? Math.round(Number(r.trackTimeMillis) / 1000) : 0;

    out.push({
      trackId: tid,
      title,
      artist,
      itunesTitle: title,
      itunesArtist: artist,
      album: String(r.collectionName || '').trim(),
      genre: String(r.primaryGenreName || '抖音热歌').trim(),
      duration: 30,
      fullDuration,
      previewUrl: r.previewUrl,
      streamUrl: r.previewUrl,
      artworkUrl,
      thumbUrl,
    });
  }
  return out;
}

/** Search Douyin/pop songs via zero-CORS Apple iTunes JSONP (`cn` -> `tw` -> `us`). Never throws offline. */
export async function searchOnlinePopSongs(query, { limit = 10 } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];
  try {
    const fetchLimit = Math.max(8, Math.min(20, limit + 4));
    for (const country of ['cn', 'tw', 'us']) {
      const raw = await jsonpItunes(q, country, fetchLimit, 6000);
      const normalized = normalizeItunesResults(raw);
      if (normalized.length > 0) {
        return normalized.slice(0, limit);
      }
    }
    return [];
  } catch (_) {
    return [];
  }
}

function getCacheStorage() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch (_) { /* ignore */ }
  try {
    if (typeof sessionStorage !== 'undefined') return sessionStorage;
  } catch (_) { /* ignore */ }
  return null;
}

function loadPreviewCache() {
  if (previewCache.size > 0) return;
  const store = getCacheStorage();
  if (!store) return;
  try {
    const raw = store.getItem(PREVIEW_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const now = Date.now();
      if (parsed && typeof parsed === 'object') {
        for (const [k, entry] of Object.entries(parsed)) {
          if (entry && entry.data && entry.data.previewUrl && (!entry.ts || now - entry.ts <= CACHE_TTL_MS)) {
            previewCache.set(k, entry);
          } else if (entry && entry.previewUrl) {
            previewCache.set(k, { data: entry, ts: now });
          }
        }
      }
    }
  } catch (_) { /* ignore */ }
}

function savePreviewCache() {
  const store = getCacheStorage();
  if (!store) return;
  try {
    const obj = {};
    const now = Date.now();
    for (const [k, entry] of previewCache.entries()) {
      if (entry && entry.data && entry.data.previewUrl && (!entry.ts || now - entry.ts <= CACHE_TTL_MS)) {
        obj[k] = entry;
      }
    }
    store.setItem(PREVIEW_CACHE_KEY, JSON.stringify(obj));
  } catch (_) { /* ignore */ }
}

function scoreTrackForEcho(track, cleanTitle, cleanArtist) {
  const t = String(track.title || '').toLowerCase();
  const a = String(track.artist || '').toLowerCase();
  const normTitle = cleanTitle.toLowerCase();
  const normArtist = cleanArtist.toLowerCase();

  let score = 0;
  if (normTitle && (t === normTitle || t.startsWith(`${normTitle} `) || t.startsWith(`${normTitle}(`) || t.startsWith(`${normTitle}（`))) {
    score += 12;
  } else if (normTitle && t.includes(normTitle)) {
    score += 7;
  }

  if (normArtist) {
    const artistTokens = normArtist.split(/[·\s/&,]+/).filter((x) => x.length >= 2);
    for (const tok of artistTokens) {
      if (a.includes(tok)) {
        score += 9;
        break;
      }
    }
  }

  if (/伴奏|instrumental|karaoke|纯音乐|\bdj\b|dj版|remix|翻唱|live|现场|铃声|ringtone/.test(t)) {
    score -= 15;
  }
  if (track.artworkUrl) score += 2;
  return score;
}

/** Hydrate a curated Douyin echo slot with official Apple iTunes previewUrl + artworkUrl. Never caches failures. */
export async function hydrateEchoOnlinePreview(echo) {
  if (!echo) return null;
  const cleanTitle = String(echo.title || '').replace(/[《》〈〉「」]/g, '').trim();
  const cleanArtist = String(echo.artist || '').trim();
  const cacheKey = `${cleanTitle.toLowerCase()}__${cleanArtist.toLowerCase()}`;
  if (!cacheKey || cacheKey === '__') return null;

  loadPreviewCache();
  if (previewCache.has(cacheKey)) {
    const cached = previewCache.get(cacheKey);
    if (cached && cached.data && cached.data.previewUrl && (!cached.ts || Date.now() - cached.ts <= CACHE_TTL_MS)) {
      return cached.data;
    }
    previewCache.delete(cacheKey);
  }

  const primaryQuery = String(echo.itunesQuery || `${cleanTitle} ${cleanArtist}`).trim();
  const fallbackQuery = String(echo.fallbackQuery || cleanTitle).trim();

  let candidates = await searchOnlinePopSongs(primaryQuery, { limit: 8 });
  if (candidates.length === 0 && fallbackQuery && fallbackQuery !== primaryQuery) {
    candidates = await searchOnlinePopSongs(fallbackQuery, { limit: 8 });
  }
  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => scoreTrackForEcho(b, cleanTitle, cleanArtist) - scoreTrackForEcho(a, cleanTitle, cleanArtist));
  const best = candidates[0];
  if (!best || !best.previewUrl) return null;

  const result = {
    trackId: best.trackId,
    previewUrl: best.previewUrl,
    streamUrl: best.previewUrl,
    artworkUrl: best.artworkUrl || '',
    thumbUrl: best.thumbUrl || best.artworkUrl || '',
    album: best.album || '',
    duration: 30,
    fullDuration: best.fullDuration || 0,
    itunesTitle: best.itunesTitle || best.title || '',
    itunesArtist: best.itunesArtist || best.artist || '',
  };
  previewCache.set(cacheKey, { data: result, ts: Date.now() });
  savePreviewCache();
  return result;
}

async function fetchJson(url, timeoutMs = 5500) {
  if (typeof fetch !== 'function') return null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function loadLyricsCache() {
  if (lyricsCache.size > 0) return;
  const store = getCacheStorage();
  if (!store) return;
  try {
    const raw = store.getItem(LYRICS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const now = Date.now();
      if (parsed && typeof parsed === 'object') {
        for (const [k, entry] of Object.entries(parsed)) {
          const val = entry && Object.prototype.hasOwnProperty.call(entry, 'data') ? entry.data : entry;
          const ts = entry && entry.ts ? entry.ts : 0;
          if (val && val.rawLyrics && (!ts || now - ts <= CACHE_TTL_MS)) {
            lyricsCache.set(k, val);
          }
        }
      }
    }
  } catch (_) { /* ignore */ }
}

function saveLyricsCache() {
  const store = getCacheStorage();
  if (!store) return;
  try {
    const obj = {};
    const now = Date.now();
    for (const [k, v] of lyricsCache.entries()) {
      if (v && v.rawLyrics) {
        obj[k] = { data: v, ts: now };
      }
    }
    store.setItem(LYRICS_CACHE_KEY, JSON.stringify(obj));
  } catch (_) { /* ignore */ }
}

function stripOnlineCredits(rawLyrics) {
  const creditRe = /^(作词|作曲|编曲|制作人|词|曲|演唱|吉他|贝斯|鼓|键盘|和声|混音|母带|录音|监制|出品|制作|原唱|弦乐)\s*[:：]/;
  const tagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const lines = String(rawLyrics || '').replace(/\r\n/g, '\n').split('\n');
  const kept = [];
  let inIntroCredits = true;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const textPart = trimmed.replace(tagRe, '').trim();
    if (inIntroCredits && (!textPart || creditRe.test(textPart))) {
      continue;
    }
    if (textPart) {
      inIntroCredits = false;
      kept.push(trimmed);
    }
  }
  return kept.join('\n');
}

const PLACEHOLDER_ARTISTS = new Set([
  '本地原声', '未知歌手', '未知艺术家', '未知', '华语流行', '抖音热歌',
  'unknown', 'unknown artist', 'various artists',
]);

const ARTIST_ALIAS_GROUPS = [
  ['周杰伦', 'Jay Chou'],
  ['邓紫棋', 'G.E.M.'],
  ['林俊杰', 'JJ Lin'],
  ['陈奕迅', 'Eason Chan'],
  ['五月天', 'Mayday'],
  ['王菲', 'Faye Wong'],
  ['孙燕姿', 'Stefanie Sun'],
  ['蔡依林', 'Jolin Tsai'],
  ['薛之谦', 'Joker Xue'],
  ['汪苏泷', 'Silence Wang'],
  ['李荣浩', 'Ronghao Li'],
  ['周兴哲', 'Eric Chou'],
  ['毛不易', 'Mao Buyi'],
  ['陶喆', 'David Tao'],
  ['王力宏', 'Wang Leehom'],
  ['张学友', 'Jacky Cheung'],
  ['林宥嘉', 'Yoga Lin'],
  ['田馥甄', 'Hebe Tien'],
  ['张杰', 'Jason Zhang'],
  ['周深', 'Zhou Shen'],
  ['告五人', 'Accusefive'],
  ['许嵩', 'Vae'],
  ['张韶涵', 'Angela Zhang'],
  ['梁静茹', 'Fish Leong'],
  ['莫文蔚', 'Karen Mok'],
  ['陈粒', 'Chen Li'],
  ['赵雷', 'Zhao Lei'],
  ['李健', 'Li Jian'],
  ['朴树', 'Pu Shu'],
  ['华晨宇', 'Hua Chenyu'],
  ['蔡健雅', 'Tanya Chua'],
  ['张惠妹', 'aMEI'],
  ['容祖儿', 'Joey Yung'],
  ['杨千嬅', 'Miriam Yeung'],
  ['方大同', 'Khalil Fong'],
  ['卢广仲', 'Crowd Lu'],
  ['伍佰', 'Wu Bai'],
  ['陈楚生', 'Chen Chusheng'],
  ['张信哲', 'Jeff Chang'],
  ['刘德华', 'Andy Lau'],
  ['张国荣', 'Leslie Cheung'],
  ['任贤齐', 'Richie Jen'],
  ['梁博', 'Liang Bo'],
  ['李宗盛', 'Jonathan Lee'],
  ['罗大佑', 'Lo Ta-Yu'],
  ['凤凰传奇', 'Phoenix Legend'],
  ['那英', 'Na Ying'],
  ['张靓颖', 'Jane Zhang'],
  ['胡彦斌', 'Tiger Hu'],
  ['苏打绿', 'Sodagreen'],
  ['逃跑计划', 'Escape Plan'],
  ['万能青年旅店', 'Omnipotent Youth Society'],
];

const ARTIST_ALIAS_MAP = new Map();
for (const [cnName, enName] of ARTIST_ALIAS_GROUPS) {
  ARTIST_ALIAS_MAP.set(cnName.toLowerCase(), enName);
  ARTIST_ALIAS_MAP.set(enName.toLowerCase(), cnName);
}

/**
 * Strip file-tag brackets, version decorations, and feat. suffixes from a song title.
 */
export function stripTitleDecorations(rawTitle) {
  const cleaned = String(rawTitle || '').replace(/[《》〈〉「」]/g, '').trim();
  if (!cleaned) return '';
  const stripped = cleaned
    .replace(/\s*[\[【(（][^\]】)）]*(?:live|dj|remix|flac|mp3|wav|hires|hi-res|sq|hq|aac|ogg|无损|高音质|完整版|正式版|原唱|伴奏|纯音乐|消音|现场|演唱会|cover|acoustic|inst|ver\.?|版)[^\]】)）]*[\]】)）]\s*/gi, ' ')
    .replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, '')
    .replace(/\s*[-–—]\s*(?:伴奏|完整版|纯音乐|高音质|无损|flac|mp3)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || cleaned;
}

function normalizeCleanArtist(rawArtist) {
  const s = toSimplifiedChinese(String(rawArtist || '').trim());
  if (!s || PLACEHOLDER_ARTISTS.has(s.toLowerCase())) return '';
  return s;
}

function extractPrimaryArtist(cleanArtist) {
  if (!cleanArtist) return '';
  const noParens = cleanArtist.replace(/[\[(（][^\]\)）]*[\])）]/g, '').trim() || cleanArtist;
  const parts = noParens.split(/\s*(?:\/|、|&|,|_|feat\.?|ft\.?)\s*/i).map((p) => p.trim()).filter(Boolean);
  return parts[0] || noParens;
}

function resolveArtistAlias(artist) {
  if (!artist) return '';
  return ARTIST_ALIAS_MAP.get(toSimplifiedChinese(artist).trim().toLowerCase()) || '';
}

function normMatchStr(str) {
  return toSimplifiedChinese(String(str || '')).replace(/[《》〈〉「」()（）\[\]【】\s·]/g, '').toLowerCase();
}

/**
 * Build ordered, deduplicated LRCLIB search attempts for a given song.
 */
export function buildLyricQueryPlan(title, artist = '', opts = {}) {
  const cleanTitle = toSimplifiedChinese(String(title || '').replace(/[《》〈〉「」]/g, '').trim());
  const baseTitle = stripTitleDecorations(cleanTitle);
  const cleanArtist = normalizeCleanArtist(artist);
  const primaryArtist = extractPrimaryArtist(cleanArtist);
  const aliasArtist = resolveArtistAlias(primaryArtist) || resolveArtistAlias(cleanArtist);
  const tradBase = toTraditionalChinese(baseTitle);
  const tradArtist = toTraditionalChinese(primaryArtist);
  const altTitle = toSimplifiedChinese(String((opts && opts.altTitle) || '').replace(/[《》〈〉「」]/g, '').trim());
  const altBaseTitle = stripTitleDecorations(altTitle);
  const altArtist = normalizeCleanArtist((opts && opts.altArtist) || '');

  const rawAttempts = [];
  if (baseTitle && primaryArtist) {
    rawAttempts.push({ track_name: baseTitle, artist_name: primaryArtist });
  }
  if (baseTitle && aliasArtist) {
    rawAttempts.push({ track_name: baseTitle, artist_name: aliasArtist });
  }
  if (tradBase && tradBase !== baseTitle && aliasArtist) {
    rawAttempts.push({ track_name: tradBase, artist_name: aliasArtist });
  }
  if (tradBase && tradBase !== baseTitle && tradArtist) {
    rawAttempts.push({ track_name: tradBase, artist_name: tradArtist });
  }
  if (altBaseTitle && (altBaseTitle !== baseTitle || (altArtist && altArtist !== primaryArtist))) {
    rawAttempts.push({ track_name: altBaseTitle, artist_name: altArtist || aliasArtist || primaryArtist || undefined });
  }
  if (baseTitle && primaryArtist) {
    rawAttempts.push({ q: `${baseTitle} ${primaryArtist}` });
  }
  if (baseTitle) {
    rawAttempts.push({ track_name: baseTitle });
    rawAttempts.push({ q: baseTitle });
  }
  if (tradBase && tradBase !== baseTitle) {
    rawAttempts.push({ track_name: tradBase });
    rawAttempts.push({ q: tradBase });
  }
  if (baseTitle && aliasArtist) {
    rawAttempts.push({ q: `${baseTitle} ${aliasArtist}` });
  }

  const seen = new Set();
  const attempts = [];
  for (const params of rawAttempts) {
    const cleanParams = {};
    for (const [k, v] of Object.entries(params)) {
      if (v) cleanParams[k] = v;
    }
    const key = `${cleanParams.track_name || ''}|${cleanParams.artist_name || ''}|${cleanParams.q || ''}`;
    if (!key || key === '||' || seen.has(key)) continue;
    seen.add(key);
    attempts.push(cleanParams);
  }
  return {
    attempts,
    cleanTitle,
    baseTitle,
    cleanArtist,
    primaryArtist,
    aliasArtist,
    tradBase,
    tradArtist,
    altTitle,
    altBaseTitle,
    altArtist,
  };
}

async function queryLrclibParams(params) {
  const qs = Object.entries(params)
    .filter(([, v]) => v)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  if (!qs) return [];
  const data = await fetchJson(`https://lrclib.net/api/search?${qs}`, 9000);
  return Array.isArray(data) ? data : [];
}

/** Fetch synced/plain song lyrics from CORS-enabled LRCLIB (with Traditional Chinese & exact studio match). Never caches null. */
export async function fetchOnlineLyrics(title, artist = '', opts = {}) {
  const plan = buildLyricQueryPlan(title, artist, opts);
  const fullDuration = Number((opts && opts.fullDuration) || 0);
  if (!plan.cleanTitle) return null;

  const durBucket = fullDuration > 0 ? Math.round(fullDuration / 5) * 5 : 0;
  const cacheKey = `${plan.baseTitle}__${plan.primaryArtist}__${durBucket}`;
  loadLyricsCache();
  if (lyricsCache.has(cacheKey)) {
    const cached = lyricsCache.get(cacheKey);
    if (cached && cached.rawLyrics) return cached;
    lyricsCache.delete(cacheKey);
  }

  const targetTitles = [...new Set([
    normMatchStr(plan.cleanTitle),
    normMatchStr(plan.baseTitle),
    normMatchStr(plan.altTitle),
    normMatchStr(plan.altBaseTitle),
  ].filter(Boolean))];

  const rawArtistInputs = [plan.cleanArtist, plan.primaryArtist, plan.tradArtist, plan.altArtist, plan.aliasArtist]
    .filter(Boolean)
    .join(' ');
  const artistTokens = [...new Set(
    rawArtistInputs
      .split(/[·/&,]|\s{2,}/)
      .flatMap((chunk) => [chunk, ...chunk.split(/\s+/)])
      .map((tok) => normMatchStr(tok))
      .filter((tok) => tok.length >= 2),
  )];
  // Also preserve multi-word alias like "jay chou" (normalized to "jaychou")
  for (const whole of [plan.primaryArtist, plan.aliasArtist, plan.altArtist]) {
    const nw = normMatchStr(whole);
    if (nw.length >= 2 && !artistTokens.includes(nw)) artistTokens.push(nw);
  }

  const wantLiveOrRemix = /live|现场|演唱会|dj|remix|加速|伴奏|翻唱/i.test(`${plan.cleanTitle} ${plan.altTitle}`);

  const seenKeys = new Set();
  const valid = [];
  for (const params of plan.attempts) {
    const list = await queryLrclibParams(params);
    for (const it of list) {
      if (!it || it.instrumental || (!it.syncedLyrics && !it.plainLyrics)) continue;
      const itemKey = it.id != null
        ? String(it.id)
        : `${it.trackName || it.name || ''}__${it.artistName || ''}__${Math.round(Number(it.duration || 0))}`;
      if (seenKeys.has(itemKey)) continue;
      seenKeys.add(itemKey);
      valid.push(it);
    }

    const hasConfidentStudioSync = valid.some((it) => {
      if (!it.syncedLyrics) return false;
      const itemNameSimp = normMatchStr(it.name || it.trackName || '');
      const itemBaseSimp = normMatchStr(stripTitleDecorations(toSimplifiedChinese(it.name || it.trackName || '')));
      const titleOk = targetTitles.some((t) => itemNameSimp === t || itemBaseSimp === t);
      if (!titleOk) return false;
      const itemAlbum = String(it.albumName || '').toLowerCase();
      const itemArtistSimp = normMatchStr(it.artistName || '');
      const artistOk = artistTokens.length === 0 || artistTokens.some((tok) => itemArtistSimp.includes(tok));
      const itDur = Number(it.duration || 0);
      const durOk = fullDuration <= 0 || itDur <= 0 || Math.abs(itDur - fullDuration) <= 8;
      const liveRemix = /live|现场|演唱會|演唱会|伴奏|instrumental|karaoke|\bdj\b|remix|speed|加速|翻唱/.test(`${itemNameSimp} ${itemAlbum}`);
      return artistOk && durOk && (wantLiveOrRemix || !liveRemix);
    });
    if (hasConfidentStudioSync) break;
  }

  if (valid.length === 0 && (plan.primaryArtist || plan.aliasArtist)) {
    const ovhArtist = plan.aliasArtist || plan.primaryArtist;
    const ovh = await fetchJson(
      `https://api.lyrics.ovh/v1/${encodeURIComponent(ovhArtist)}/${encodeURIComponent(plan.baseTitle)}`,
      5500,
    );
    if (ovh && typeof ovh.lyrics === 'string' && ovh.lyrics.trim()) {
      const cleanedOvh = toSimplifiedChinese(stripOnlineCredits(ovh.lyrics));
      if (cleanedOvh) {
        const resOvh = { rawLyrics: cleanedOvh, isSynced: false };
        lyricsCache.set(cacheKey, resOvh);
        saveLyricsCache();
        return resOvh;
      }
    }
    return null;
  }

  if (valid.length === 0) {
    return null;
  }

  const scored = valid.map((it) => {
    const rawName = String(it.name || it.trackName || '');
    const itemNameSimp = normMatchStr(rawName);
    const itemBaseSimp = normMatchStr(stripTitleDecorations(toSimplifiedChinese(rawName)));
    const itemAlbum = toSimplifiedChinese(String(it.albumName || '')).toLowerCase();
    const itemArtistSimp = normMatchStr(it.artistName || '');

    let titleScore = 0;
    if (targetTitles.some((t) => itemNameSimp === t || itemBaseSimp === t)) {
      titleScore = 14;
    } else if (targetTitles.some((t) => itemBaseSimp && (itemBaseSimp.includes(t) || t.includes(itemBaseSimp)))) {
      titleScore = 6;
    }

    let score = (it.syncedLyrics ? 28 : 0) + titleScore;

    if (artistTokens.some((tok) => itemArtistSimp.includes(tok))) {
      score += 16;
    }

    const itDur = Number(it.duration || 0);
    if (fullDuration > 0 && itDur > 0) {
      const diff = Math.abs(itDur - fullDuration);
      if (diff <= 4) score += 16;
      else if (diff <= 10) score += 8;
      else if (diff > 20) score -= 16;
    }

    if (!wantLiveOrRemix && /live|现场|演唱会|伴奏|instrumental|karaoke|\bdj\b|remix|speed|加速|翻唱/.test(`${itemNameSimp} ${itemAlbum}`)) {
      score -= 18;
    }
    const rawPreviewText = String(it.syncedLyrics || it.plainLyrics || '');
    if (rawPreviewText && toSimplifiedChinese(rawPreviewText) === rawPreviewText) {
      score += 1;
    }
    return { it, score, titleScore };
  }).filter((row) => row.titleScore > 0);

  if (scored.length === 0) {
    return null;
  }
  scored.sort((a, b) => b.score - a.score);

  const chosen = scored[0].it;
  const isSynced = Boolean(chosen.syncedLyrics);
  let rawCleaned = stripOnlineCredits(chosen.syncedLyrics || chosen.plainLyrics);
  if (!rawCleaned && chosen.syncedLyrics && chosen.plainLyrics) {
    rawCleaned = stripOnlineCredits(chosen.plainLyrics);
  }
  rawCleaned = toSimplifiedChinese(rawCleaned);
  if (!rawCleaned) {
    return null;
  }

  const result = { rawLyrics: rawCleaned, isSynced };
  lyricsCache.set(cacheKey, result);
  saveLyricsCache();
  return result;
}
