import { parseLyrics, findLyricState } from './lyricsync.js';
import { toSimplifiedChinese } from './zhconv.js';

const LX_STORAGE_KEY = 'lumina_lx_cfg_v1';
const LX_OFFSET_STORAGE_KEY = 'lumina_lx_lyric_offset_v1';
const DEFAULT_LX_URL = 'http://127.0.0.1:23330';
const STATUS_FILTER = 'status,name,singer,albumName,lyricLineText,duration,progress,playbackRate,picUrl';

const LX_KNOWN_KEYS = new Set([
  'status',
  'name',
  'singer',
  'albumName',
  'picUrl',
  'duration',
  'progress',
  'playbackRate',
  'lyricLineText',
  'lyricLineAllText',
  'lyric',
]);

const FALLBACK_COVER_SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
    <defs>
      <radialGradient id="g" cx="50%" cy="50%" r="55%">
        <stop offset="0%" stop-color="#22e6ff" stop-opacity="0.45"/>
        <stop offset="62%" stop-color="#0a2840" stop-opacity="0.96"/>
        <stop offset="100%" stop-color="#030d18" stop-opacity="1"/>
      </radialGradient>
    </defs>
    <rect width="160" height="160" rx="22" fill="url(#g)"/>
    <circle cx="80" cy="80" r="52" fill="none" stroke="#62f2ff" stroke-opacity="0.45" stroke-width="2"/>
    <circle cx="80" cy="80" r="18" fill="#061826" stroke="#8ff8ff" stroke-width="2"/>
    <text x="80" y="86" text-anchor="middle" fill="#a8faff" font-family="sans-serif" font-size="16">❄</text>
  </svg>`,
)}`;

function normalizeLxUrl(url) {
  const trimmed = String(url || '').trim().replace(/\/+$/, '');
  return trimmed || DEFAULT_LX_URL;
}

export function loadLxConfig() {
  try {
    const raw = localStorage.getItem(LX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          url: normalizeLxUrl(parsed.url),
          autoConnect: Boolean(parsed.autoConnect),
        };
      }
    }
  } catch (_) { /* ignore storage errors */ }
  return { url: DEFAULT_LX_URL, autoConnect: false };
}

export function saveLxConfig(cfg) {
  const next = {
    url: normalizeLxUrl(cfg && cfg.url),
    autoConnect: Boolean(cfg && cfg.autoConnect),
  };
  try {
    localStorage.setItem(LX_STORAGE_KEY, JSON.stringify(next));
  } catch (_) { /* ignore quota errors */ }
  return next;
}

export function clearLxConfig() {
  try {
    localStorage.removeItem(LX_STORAGE_KEY);
  } catch (_) { /* ignore */ }
}

/**
 * RFC 8895 SSE incremental frame parser supporting both named-field events
 * and JSON-object status payloads across arbitrarily split TCP chunks.
 */
export function parseSseBuffer(buffer, onFrame) {
  const blocks = String(buffer || '').split(/\r?\n\r?\n/);
  const remainder = blocks.pop() ?? '';

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = 'message';
    const dataLines = [];

    for (const rawLine of block.split(/\r?\n/)) {
      if (!rawLine || rawLine.startsWith(':')) continue;
      const colonIdx = rawLine.indexOf(':');
      const field = colonIdx === -1 ? rawLine : rawLine.slice(0, colonIdx);
      let val = colonIdx === -1 ? '' : rawLine.slice(colonIdx + 1);
      if (val.startsWith(' ')) val = val.slice(1);

      if (field === 'event') {
        eventName = val.trim() || 'message';
      } else if (field === 'data') {
        dataLines.push(val);
      }
    }

    if (dataLines.length === 0) continue;
    const rawData = dataLines.join('\n');
    let parsedData = rawData;
    try {
      parsedData = JSON.parse(rawData);
    } catch (_) { /* keep raw string */ }

    if (onFrame) {
      onFrame(eventName, parsedData);
    }
  }

  return remainder;
}

/**
 * Auto-detect whether the local zero-CORS bridge server (scripts/lx_bridge.mjs) is hosting the page.
 */
export async function detectLxBridge(timeoutMs = 6000) {
  if (typeof window === 'undefined' || !window.location) return false;
  const proto = window.location.protocol;
  if (proto !== 'http:' && proto !== 'https:') return false;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1500, Number(timeoutMs) || 6000));
  try {
    const resp = await fetch('/lx-bridge-health', { signal: ctrl.signal, cache: 'no-store' });
    if (!resp.ok) return false;
    const json = await resp.json();
    return Boolean(json && json.ok === true && json.bridge === true);
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function defaultState() {
  return {
    status: 'stoped',
    name: '',
    singer: '',
    albumName: '',
    picUrl: '',
    duration: 0,
    progress: 0,
    playbackRate: 1,
    lyricLineText: '',
    lyricLineAllText: '',
  };
}

export class LxMusicClient {
  constructor(callbacks = {}) {
    this.baseUrl = DEFAULT_LX_URL;
    this.useBridge = false;
    this.connected = false;
    this.connecting = false;
    this.state = defaultState();
    this.parsedLyrics = null;
    this.lyricOffsetSec = this._loadLyricOffset();
    this._autoLxDrift = 0;
    this._lastTrackKey = '';
    this._lastProgressWallMs = performance.now();
    this._streamAbort = null;
    this._reconnectTimer = null;
    this._connectSeq = 0;
    this._fallbackCoverDataUrl = FALLBACK_COVER_SVG;
    this.callbacks = callbacks;
  }

  getFallbackCover() {
    return this._fallbackCoverDataUrl;
  }

  _loadLyricOffset() {
    try {
      if (typeof localStorage === 'undefined') return 0;
      const v = parseFloat(localStorage.getItem(LX_OFFSET_STORAGE_KEY) || '0');
      return Number.isFinite(v) ? Math.max(-15, Math.min(15, Math.round(v * 10) / 10)) : 0;
    } catch (_) {
      return 0;
    }
  }

  getLyricOffset() {
    return Math.round((this.lyricOffsetSec || 0) * 10) / 10;
  }

  nudgeLyricOffset(deltaSec) {
    const next = Math.max(-15, Math.min(15, Math.round(((this.lyricOffsetSec || 0) + (Number(deltaSec) || 0)) * 10) / 10));
    this.lyricOffsetSec = next;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LX_OFFSET_STORAGE_KEY, String(next));
      }
    } catch (_) { /* ignore */ }
    return next;
  }

  _buildEndpoint(path, queryObj = {}) {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(queryObj || {})) {
      if (v !== undefined && v !== null && String(v) !== '') {
        params.set(k, String(v));
      }
    }
    if (this.useBridge) {
      params.set('__target', this.baseUrl);
      return `/lx-api${cleanPath}?${params.toString()}`;
    }
    const qs = params.toString();
    return `${this.baseUrl}${cleanPath}${qs ? `?${qs}` : ''}`;
  }

  async _fetchWithTimeout(url, timeoutMs = 4500, opts = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await fetch(url, { ...opts, signal: ctrl.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  _extractPort(url) {
    const m = String(url || '').match(/:(\d{2,5})/);
    return m ? m[1] : '23330';
  }

  async connect(url = DEFAULT_LX_URL) {
    const seq = ++this._connectSeq;
    this.disconnect(false);
    this.connecting = true;
    this.baseUrl = normalizeLxUrl(url);

    try {
      this.useBridge = await detectLxBridge();
      if (seq !== this._connectSeq) return { ok: false, error: '连接已取消' };

      const statusUrl = this._buildEndpoint('/status', { filter: STATUS_FILTER });
      const resp = await this._fetchWithTimeout(statusUrl, 4500, { cache: 'no-store' });
      if (!resp.ok) {
        const errMsg = `洛雪开放 API 返回异常状态 ${resp.status}`;
        if (this.callbacks.onError) this.callbacks.onError(errMsg);
        return { ok: false, error: errMsg };
      }

      const initPayload = await resp.json();
      if (seq !== this._connectSeq) return { ok: false, error: '连接已取消' };

      this.state = defaultState();
      this._lastTrackKey = '';
      this.parsedLyrics = null;
      this.connected = true;
      this.connecting = false;

      this._applyPatch('status', initPayload, false);
      await this._refreshTrackLyricIfChanged();
      if (seq !== this._connectSeq) return { ok: false, error: '连接已取消' };

      if (this.callbacks.onConnectionChange) {
        this.callbacks.onConnectionChange(true, { useBridge: this.useBridge, state: this.state });
      }
      this._startSseLoop(seq);
      return { ok: true, useBridge: this.useBridge, state: this.state };
    } catch (_) {
      this.connected = false;
      this.connecting = false;
      const port = this._extractPort(this.baseUrl);
      const errMsg = this.useBridge
        ? `本地桥接已就绪，但未连上洛雪音乐（请确认已打开洛雪桌面版并在「设置 → 开放 API」启用服务，端口为 ${port}）`
        : '无法直连洛雪开放 API（请确认洛雪已开启「设置 → 开放 API」；若被浏览器拦截跨域，请双击游戏目录里的「启动游戏_联动洛雪音乐.bat」打开游戏）';
      if (this.callbacks.onError) this.callbacks.onError(errMsg);
      return { ok: false, error: errMsg };
    } finally {
      if (seq === this._connectSeq) {
        this.connecting = false;
      }
    }
  }

  _applyPatch(eventName, payload, emitUpdate = true) {
    let hasProgressUpdate = false;
    let pushedRawLyric = '';
    let pushedLineUpdated = false;
    const prevStatus = this.state.status;
    const prevRate = this.state.playbackRate;
    const liveEstBefore = this.getInterpolatedProgress();

    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      for (const key of LX_KNOWN_KEYS) {
        if (Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined && payload[key] !== null) {
          if (key === 'lyric') {
            pushedRawLyric = String(payload[key]);
          } else {
            this.state[key] = payload[key];
          }
          if (key === 'progress') hasProgressUpdate = true;
          if (key === 'lyricLineText') pushedLineUpdated = true;
        }
      }
    } else if (LX_KNOWN_KEYS.has(eventName) && payload !== undefined && payload !== null) {
      if (eventName === 'lyric') {
        pushedRawLyric = String(payload);
      } else {
        this.state[eventName] = payload;
      }
      if (eventName === 'progress') hasProgressUpdate = true;
      if (eventName === 'lyricLineText') pushedLineUpdated = true;
    }

    this.state.duration = Math.max(0, Number(this.state.duration) || 0);
    this.state.progress = Math.max(0, Number(this.state.progress) || 0);
    const rate = Number(this.state.playbackRate);
    this.state.playbackRate = Number.isFinite(rate) && rate > 0 ? rate : 1;

    const statusChanged = this.state.status !== prevStatus;
    const rateChanged = this.state.playbackRate !== prevRate;

    if (!hasProgressUpdate && statusChanged && prevStatus === 'playing') {
      // Preserve interpolated clock when pausing/buffering without an explicit progress field
      this.state.progress = liveEstBefore;
      this._lastProgressWallMs = performance.now();
    } else if (hasProgressUpdate || statusChanged || rateChanged) {
      this._lastProgressWallMs = performance.now();
    }
    if (pushedRawLyric.trim()) {
      this.parsedLyrics = parseLyrics(pushedRawLyric);
    }

    if (pushedLineUpdated && this.state.lyricLineText && this.parsedLyrics && this.parsedLyrics.isTimed && this.parsedLyrics.lines.length > 0) {
      const norm = (s) => toSimplifiedChinese(String(s || '')).replace(/[\s,.!?;:'"()（）《》「」，。！？、：；…]/g, '').toLowerCase();
      const target = norm(this.state.lyricLineText);
      if (target.length >= 2) {
        const curEst = this.getInterpolatedProgress() + (this.parsedLyrics.offsetSec || 0) + (this.lyricOffsetSec || 0);
        let bestLine = null;
        let bestDist = 3.0;
        for (const ln of this.parsedLyrics.lines) {
          if (norm(ln.text) === target) {
            const diff = Math.abs(ln.time - curEst);
            if (diff < bestDist) {
              bestDist = diff;
              bestLine = ln;
            }
          }
        }
        if (bestLine) {
          const desiredDrift = Math.max(-2.5, Math.min(2.5, bestLine.time - curEst));
          this._autoLxDrift += (desiredDrift - this._autoLxDrift) * 0.45;
        }
      }
    }

    if (emitUpdate) {
      this._refreshTrackLyricIfChanged();
      if (this.callbacks.onStateUpdate) {
        this.callbacks.onStateUpdate(this.state);
      }
    }
  }

  async _refreshTrackLyricIfChanged() {
    const trackKey = `${this.state.name || ''}__${this.state.singer || ''}`;
    if (trackKey === this._lastTrackKey) return;
    this._lastTrackKey = trackKey;
    this.parsedLyrics = null;
    this._autoLxDrift = 0;

    if (!this.state.name) return;

    if (this.callbacks.onTrackChange) {
      this.callbacks.onTrackChange(this.state);
    }

    try {
      const resp = await this._fetchWithTimeout(this._buildEndpoint('/lyric'), 4000, { cache: 'no-store' });
      if (!resp.ok) return;
      const rawText = await resp.text();
      if (trackKey !== this._lastTrackKey) return;
      if (rawText && rawText.trim()) {
        this.parsedLyrics = parseLyrics(rawText);
        if (this.callbacks.onStateUpdate) {
          this.callbacks.onStateUpdate(this.state);
        }
      }
    } catch (_) { /* keep SSE pushed lyricLineText fallback */ }
  }

  async _startSseLoop(seq) {
    if (!this.connected || seq !== this._connectSeq) return;
    if (this._streamAbort) {
      try { this._streamAbort.abort(); } catch (_) { /* ignore */ }
    }
    const ctrl = new AbortController();
    this._streamAbort = ctrl;

    const sseUrl = this._buildEndpoint('/subscribe-player-status', { filter: STATUS_FILTER });
    try {
      const resp = await fetch(sseUrl, {
        signal: ctrl.signal,
        headers: { Accept: 'text/event-stream' },
        cache: 'no-store',
      });
      if (!resp.ok || !resp.body) {
        throw new Error(`SSE status ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';

      while (this.connected && seq === this._connectSeq) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        buf = parseSseBuffer(buf, (eventName, parsedData) => {
          if (this.connected && seq === this._connectSeq) {
            this._applyPatch(eventName, parsedData, true);
          }
        });
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }

    if (this.connected && seq === this._connectSeq) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = setTimeout(() => {
        if (this.connected && seq === this._connectSeq) {
          this._startSseLoop(seq);
        }
      }, 2500);
    }
  }

  getInterpolatedProgress() {
    const base = Math.max(0, Number(this.state.progress) || 0);
    const dur = Math.max(0, Number(this.state.duration) || 0);
    if (this.state.status !== 'playing') {
      return dur > 0 ? Math.min(dur, base) : base;
    }
    const elapsedWall = Math.max(0, (performance.now() - this._lastProgressWallMs) * 0.001);
    const est = base + elapsedWall * (this.state.playbackRate || 1);
    return dur > 0 ? Math.min(dur, est) : est;
  }

  getLiveLyricView() {
    const elapsed = this.getInterpolatedProgress();
    const simpTitle = toSimplifiedChinese(this.state.name || '');
    const simpSinger = toSimplifiedChinese(this.state.singer || '');
    const simpPush = toSimplifiedChinese(this.state.lyricLineText || '');

    if (this.parsedLyrics && this.parsedLyrics.isTimed && this.parsedLyrics.lines.length > 0) {
      const st = findLyricState(
        this.parsedLyrics,
        elapsed + (this.parsedLyrics.offsetSec || 0) + (this.lyricOffsetSec || 0) + (this._autoLxDrift || 0),
      );
      return {
        idx: st.idx,
        prev: st.prev,
        curr: st.idx >= 0 ? st.curr : (simpPush || (simpTitle ? `♪ ${simpTitle}` : '等待洛雪音乐开始播放…')),
        next: st.next,
        lineProgress: st.lineProgress,
        isTimed: true,
        isEnhanced: st.isEnhanced,
        syncStatus: 'lx',
        total: st.total,
      };
    }

    if (simpPush) {
      return {
        idx: 0,
        prev: '',
        curr: simpPush,
        next: '',
        lineProgress: 0,
        isTimed: false,
        isEnhanced: false,
        syncStatus: 'lx',
        total: 1,
      };
    }

    return {
      idx: -1,
      prev: '',
      curr: simpTitle ? `♪ ${simpTitle}` : '等待洛雪音乐开始播放…',
      next: simpSinger,
      lineProgress: 0,
      isTimed: false,
      isEnhanced: false,
      syncStatus: 'lx',
      total: 0,
    };
  }

  async _sendControl(path, queryObj = {}) {
    if (!this.connected) return false;
    try {
      const resp = await this._fetchWithTimeout(this._buildEndpoint(path, queryObj), 3000, { cache: 'no-store' });
      return resp.ok;
    } catch (_) {
      return false;
    }
  }

  async play() {
    const ok = await this._sendControl('/play');
    if (ok) {
      this.state.status = 'playing';
      this._lastProgressWallMs = performance.now();
      if (this.callbacks.onStateUpdate) this.callbacks.onStateUpdate(this.state);
    }
    return ok;
  }

  async pause() {
    this.state.progress = this.getInterpolatedProgress();
    const ok = await this._sendControl('/pause');
    if (ok) {
      this.state.status = 'paused';
      this._lastProgressWallMs = performance.now();
      if (this.callbacks.onStateUpdate) this.callbacks.onStateUpdate(this.state);
    }
    return ok;
  }

  async togglePlayPause() {
    if (this.state.status === 'playing') {
      await this.pause();
      return true;
    }
    await this.play();
    return false;
  }

  skipNext() {
    return this._sendControl('/skip-next');
  }

  skipPrev() {
    return this._sendControl('/skip-prev');
  }

  async seek(offsetSec) {
    const target = Math.max(0, Number(offsetSec) || 0);
    this.state.progress = target;
    this._lastProgressWallMs = performance.now();
    const ok = await this._sendControl('/seek', { offset: target.toFixed(1) });
    if (this.callbacks.onStateUpdate) this.callbacks.onStateUpdate(this.state);
    return ok;
  }

  disconnect(notify = true) {
    const wasConnected = this.connected;
    this.connected = false;
    this.connecting = false;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this._streamAbort) {
      try { this._streamAbort.abort(); } catch (_) { /* ignore */ }
      this._streamAbort = null;
    }
    this._lastTrackKey = '';
    this.parsedLyrics = null;
    this.state = defaultState();
    if (notify && wasConnected && this.callbacks.onConnectionChange) {
      this.callbacks.onConnectionChange(false, { useBridge: this.useBridge, state: this.state });
    }
  }
}

const LX_FAVORITES_KEY = 'lumina_lx_favorites_v1';

const LX_INTERNAL_LIST_NAMES = {
  list__name_love: '我的收藏',
  list__name_default: '试听列表',
  list__name_temp: '临时列表',
};

/**
 * Normalize LX Music internal i18n list keys (e.g. "list__name_love") to clean Simplified Chinese.
 */
export function normalizeLxListName(rawName, fallback = '洛雪歌单') {
  const s = String(rawName || '').trim();
  if (!s) return fallback;
  const mapped = LX_INTERNAL_LIST_NAMES[s.toLowerCase()];
  if (mapped) return mapped;
  return toSimplifiedChinese(s) || fallback;
}

export function loadSavedLxFavorites() {
  try {
    const raw = localStorage.getItem(LX_FAVORITES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
      return {
        listName: normalizeLxListName(parsed.listName, '洛雪收藏'),
        tracks: parsed.tracks,
      };
    }
  } catch (_) { /* ignore storage errors */ }
  return null;
}

export function saveLxFavorites(payload) {
  if (!payload || !Array.isArray(payload.tracks) || payload.tracks.length === 0) return null;
  const clean = {
    listName: normalizeLxListName(payload.listName, '洛雪收藏'),
    tracks: payload.tracks.slice(0, 64),
  };
  try {
    localStorage.setItem(LX_FAVORITES_KEY, JSON.stringify(clean));
  } catch (_) { /* ignore storage quota */ }
  return clean;
}

export function clearSavedLxFavorites() {
  try {
    localStorage.removeItem(LX_FAVORITES_KEY);
  } catch (_) { /* ignore */ }
}

export function parseIntervalToSec(interval) {
  if (typeof interval === 'number' && Number.isFinite(interval)) {
    return Math.max(0, Math.round(interval));
  }
  const s = String(interval || '').trim();
  const m = s.match(/^(\d{1,3}):(\d{2})$/);
  if (m) {
    return (parseInt(m[1], 10) || 0) * 60 + (parseInt(m[2], 10) || 0);
  }
  const num = Number(s);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

function normalizeRawLxTrack(item) {
  if (!item || typeof item !== 'object') return null;
  const meta = (item.meta && typeof item.meta === 'object') ? item.meta : {};
  const rawTitle = item.name || item.title || meta.name || '';
  const cleanTitle = toSimplifiedChinese(String(rawTitle).replace(/[《》〈〉「」]/g, '').trim());
  if (!cleanTitle) return null;

  const rawArtist = item.singer || item.artist || meta.singer || '';
  const cleanArtist = toSimplifiedChinese(String(rawArtist).trim()) || '华语流行';
  const rawAlbum = item.albumName || meta.albumName || item.album || '';
  const cleanAlbum = toSimplifiedChinese(String(rawAlbum).trim());
  const picUrl = String(meta.picUrl || item.picUrl || item.img || '').trim();
  const dur = parseIntervalToSec(item.interval || meta.interval || item.duration);

  return {
    title: cleanTitle,
    artist: cleanArtist,
    album: cleanAlbum,
    picUrl,
    duration: dur,
    itunesQuery: `${cleanTitle} ${cleanArtist}`.trim(),
  };
}

/**
 * Extract normalized tracks from LX Music (.lxmc / .json) backup/playlist payloads.
 * Prioritizes loveList ("我的收藏") first when present.
 */
export function extractLxTracksFromJson(parsed) {
  if (!parsed) return { listName: '洛雪歌单', tracks: [] };

  let rawCandidates = [];
  let listName = '洛雪歌单';
  const payload = (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data))
    ? parsed.data
    : parsed;

  if (Array.isArray(parsed)) {
    rawCandidates = parsed;
    listName = '洛雪歌单';
  } else if (Array.isArray(payload.loveList) && payload.loveList.length > 0) {
    rawCandidates = payload.loveList;
    listName = '我的收藏';
  } else if (Array.isArray(payload.userList) && payload.userList.length > 0) {
    const firstNonEmpty = payload.userList.find((u) => u && Array.isArray(u.list) && u.list.length > 0);
    if (firstNonEmpty) {
      rawCandidates = firstNonEmpty.list;
      listName = normalizeLxListName(firstNonEmpty.name, '自建歌单');
    }
  } else if (Array.isArray(payload.list)) {
    rawCandidates = payload.list;
    listName = normalizeLxListName(payload.name, '洛雪歌单');
  } else if (Array.isArray(payload.defaultList)) {
    rawCandidates = payload.defaultList;
    listName = '试听列表';
  } else if (Array.isArray(parsed.list)) {
    rawCandidates = parsed.list;
    listName = normalizeLxListName(parsed.name, '洛雪歌单');
  }

  if (rawCandidates.length === 0 && Array.isArray(payload.defaultList) && payload.defaultList.length > 0) {
    rawCandidates = payload.defaultList;
    listName = '试听列表';
  }

  const seen = new Set();
  const tracks = [];
  for (const item of rawCandidates) {
    const norm = normalizeRawLxTrack(item);
    if (!norm) continue;
    const dedupKey = `${norm.title.replace(/\s+/g, '').toLowerCase()}__${norm.artist.replace(/\s+/g, '').toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    tracks.push(norm);
    if (tracks.length >= 64) break;
  }

  return { listName, tracks };
}

async function decompressWithFormat(uint8, format) {
  const ds = new DecompressionStream(format);
  const stream = new Blob([uint8]).stream().pipeThrough(ds);
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Parse raw bytes of a .lxmc (Gzip/Deflate-compressed) or plain .json LX Music playlist file.
 */
export async function parseLxPlaylistBytes(inputBytes) {
  const bytes = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || 0);
  if (bytes.length === 0) {
    return { listName: '洛雪歌单', tracks: [] };
  }

  let outBytes = bytes;
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream === 'function') {
    outBytes = await decompressWithFormat(bytes, 'gzip');
  } else if (bytes.length >= 2 && bytes[0] === 0x78 && typeof DecompressionStream === 'function') {
    outBytes = await decompressWithFormat(bytes, 'deflate');
  }

  let text = new TextDecoder('utf-8').decode(outBytes);
  if (text.includes('\uFFFD')) {
    try {
      text = new TextDecoder('gb18030').decode(outBytes);
    } catch (_) { /* keep utf-8 text */ }
  }

  const parsed = JSON.parse(text.trim());
  return extractLxTracksFromJson(parsed);
}

export async function parseLxPlaylistFile(file) {
  if (!file) return { listName: '洛雪歌单', tracks: [] };
  const ab = await file.arrayBuffer();
  return parseLxPlaylistBytes(new Uint8Array(ab));
}

export function buildLxSearchPlaySchemeUrl(title, artist = '', albumName = '') {
  const cleanTitle = String(title || '').replace(/[《》〈〉「」]/g, '').trim();
  const payload = {
    name: cleanTitle,
    singer: String(artist || '').trim(),
    albumName: String(albumName || '').trim(),
    playLater: false,
  };
  return `lxmusic://music/searchPlay?data=${encodeURIComponent(JSON.stringify(payload))}`;
}


