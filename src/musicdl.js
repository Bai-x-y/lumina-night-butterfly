/**
 * Frontend client for local bridge musicdl integration (/musicdl/*).
 * When served via scripts/lx_bridge.mjs (HTTP), enables multi-platform song
 * search, proxied streaming with Range & CORS support, and saving to music/.
 * On file:// or static hosting without the bridge, fails safely with zero errors.
 */

export const MUSICDL_SOURCE_OPTIONS = [
  { id: 'KuwoMusicClient', label: '酷我', defaultOn: true },
  { id: 'MiguMusicClient', label: '咪咕', defaultOn: true },
  { id: 'BilibiliMusicClient', label: 'B站', defaultOn: true },
  { id: 'QianqianMusicClient', label: '千千', defaultOn: true },
  { id: 'NeteaseMusicClient', label: '网易云', defaultOn: false },
  { id: 'KugouMusicClient', label: '酷狗', defaultOn: false },
];

export const MUSICDL_PRESETS = [
  '周杰伦',
  '林俊杰',
  '纯音乐 夜晚',
  '久石让 钢琴',
  '陈奕迅',
  '动漫 治愈',
];

function isHttpOrigin() {
  return typeof window !== 'undefined' && Boolean(window.location) && /^https?:$/i.test(window.location.protocol);
}

async function fetchJsonSafe(url, opts = {}, timeoutMs = 10000) {
  if (!isHttpOrigin()) {
    return { ok: false, offline: true, error: '当前为离线 file:// 模式' };
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const resp = await fetch(url, {
      cache: 'no-store',
      ...opts,
      signal: ctrl ? ctrl.signal : undefined,
    });
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    return await resp.json();
  } catch (err) {
    const msg = err && err.name === 'AbortError' ? '请求超时，请减少音源或稍后重试' : '无法连接本地桥接服务';
    return { ok: false, error: msg };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function checkMusicDlHealth(timeoutMs = 12000) {
  return fetchJsonSafe('/musicdl/health', {}, timeoutMs);
}

export async function searchMusicDlTracks(query, { sources = [], limit = 18, timeoutMs = 30000 } = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, error: '请输入歌名或歌手关键词', tracks: [] };
  const params = new URLSearchParams({
    q,
    limit: String(limit),
  });
  if (Array.isArray(sources) && sources.length > 0) {
    params.set('sources', sources.join(','));
  }
  return fetchJsonSafe(`/musicdl/search?${params.toString()}`, {}, timeoutMs);
}

export async function saveMusicDlTrack(musicdlId, timeoutMs = 40000) {
  if (!musicdlId) return { ok: false, error: '缺少歌曲 ID' };
  return fetchJsonSafe(
    '/musicdl/save',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: musicdlId }),
    },
    timeoutMs,
  );
}
