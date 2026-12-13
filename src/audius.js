// Audius REST API v1 client for free, CORS-enabled full-length streaming tracks.
// Zero API key or login required, works on file:// with automatic discovery-node fallback.

export const AUDIUS_APP_NAME = 'Lumina3D';
export const DEFAULT_AUDIUS_HOST = 'https://api.audius.co';
const CACHE_TTL_MS = 10 * 60 * 1000;

export const AUDIUS_PRESETS = [
  { id: 'trending', label: '🔥 全站热门', mode: 'trending', genre: '' },
  { id: 'ambient', label: '🌌 氛围 Ambient', mode: 'trending', genre: 'Ambient' },
  { id: 'electronic', label: '🎧 电子 Electronic', mode: 'trending', genre: 'Electronic' },
  { id: 'lofi', label: '🌙 Lo-Fi 夜景', mode: 'search', query: 'lofi' },
  { id: 'piano', label: '🎹 钢琴轻音乐', mode: 'search', query: 'piano night' },
  { id: 'pop', label: '🎤 流行 Pop', mode: 'trending', genre: 'Pop' },
  { id: 'acoustic', label: '🎸 民谣 Acoustic', mode: 'trending', genre: 'Acoustic' },
  { id: 'soundtrack', label: '🎬 电影原声', mode: 'trending', genre: 'Soundtrack' },
];

const REALM_AUDIUS_QUERY = {
  macro_leaf: { mode: 'trending', genre: 'Ambient' },
  deep_forest: { mode: 'search', query: 'lofi acoustic' },
  biolum_ocean: { mode: 'trending', genre: 'Electronic' },
  starlit_ruins: { mode: 'trending', genre: 'Soundtrack' },
};

let activeHost = DEFAULT_AUDIUS_HOST;
const queryCache = new Map();

function cleanHostUrl(host) {
  return String(host || DEFAULT_AUDIUS_HOST).trim().replace(/\/+$/, '') || DEFAULT_AUDIUS_HOST;
}

export function normalizeAudiusTrack(raw, host = DEFAULT_AUDIUS_HOST) {
  if (!raw || !raw.id) return null;
  if (raw.is_streamable === false || raw.is_unlisted || raw.is_stream_gated || raw.stream_conditions) {
    return null;
  }
  const cleanHost = cleanHostUrl(host);
  const idStr = String(raw.id).trim();
  if (!idStr) return null;

  const art = raw.artwork && typeof raw.artwork === 'object' ? raw.artwork : {};
  const artworkUrl = art['480x480'] || art['1000x1000'] || art['150x150'] || '';
  const thumbUrl = art['150x150'] || art['480x480'] || artworkUrl;
  const duration = Math.max(0, Number(raw.duration || 0));

  return {
    audiusId: idStr,
    title: String(raw.title || 'Untitled').trim(),
    artist: String((raw.user && (raw.user.name || raw.user.handle)) || 'Audius Artist').trim(),
    genre: String(raw.genre || 'Independent').trim(),
    mood: String(raw.mood || '').trim(),
    duration,
    fullDuration: duration,
    artworkUrl,
    thumbUrl,
    streamUrl: `${cleanHost}/v1/tracks/${encodeURIComponent(idStr)}/stream?app_name=${AUDIUS_APP_NAME}`,
    isFullTrack: true,
    sourceType: 'audius',
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctrl.signal });
    if (!resp.ok) return null;
    return await resp.json();
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveDiscoveryHost() {
  const data = await fetchJsonWithTimeout(DEFAULT_AUDIUS_HOST, 5000);
  const hosts = data && Array.isArray(data.data) ? data.data : [];
  const candidate = hosts.find((h) => typeof h === 'string' && h.startsWith('https://'));
  if (candidate) {
    activeHost = cleanHostUrl(candidate);
    return activeHost;
  }
  return null;
}

export async function fetchAudiusJson(pathAndQuery, timeoutMs = 8000) {
  const cleanPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  const firstHost = cleanHostUrl(activeHost);
  const firstRes = await fetchJsonWithTimeout(`${firstHost}${cleanPath}`, timeoutMs);
  if (firstRes && Array.isArray(firstRes.data)) {
    return { data: firstRes.data, host: firstHost };
  }

  const discoveredHost = await resolveDiscoveryHost();
  if (discoveredHost && discoveredHost !== firstHost) {
    const retryRes = await fetchJsonWithTimeout(`${discoveredHost}${cleanPath}`, timeoutMs);
    if (retryRes && Array.isArray(retryRes.data)) {
      return { data: retryRes.data, host: discoveredHost };
    }
  }
  return { data: [], host: firstHost };
}

function normalizeDedupedList(rawList, host, limit = 16) {
  const seen = new Set();
  const out = [];
  for (const item of rawList || []) {
    const norm = normalizeAudiusTrack(item, host);
    if (!norm || seen.has(norm.audiusId)) continue;
    seen.add(norm.audiusId);
    out.push(norm);
    if (out.length >= limit) break;
  }
  return out;
}

export async function fetchAudiusTrending({ genre = '', time = 'week', limit = 16 } = {}) {
  const cleanGenre = String(genre || '').trim();
  const cacheKey = `trending__${cleanGenre}__${time}__${limit}`;
  const cached = queryCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.tracks;
  }

  const params = new URLSearchParams({
    app_name: AUDIUS_APP_NAME,
    time: time || 'week',
    limit: String(Math.min(32, Math.max(limit * 2, 16))),
  });
  if (cleanGenre) params.set('genre', cleanGenre);

  const { data, host } = await fetchAudiusJson(`/v1/tracks/trending?${params.toString()}`);
  const tracks = normalizeDedupedList(data, host, limit);
  if (tracks.length > 0) {
    queryCache.set(cacheKey, { ts: Date.now(), tracks });
  }
  return tracks;
}

export async function searchAudiusTracks(query, { limit = 16 } = {}) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return fetchAudiusTrending({ limit });

  const cacheKey = `search__${trimmed.toLowerCase()}__${limit}`;
  const cached = queryCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.tracks;
  }

  const params = new URLSearchParams({
    app_name: AUDIUS_APP_NAME,
    query: trimmed,
    limit: String(Math.min(32, Math.max(limit * 2, 16))),
  });
  const { data, host } = await fetchAudiusJson(`/v1/tracks/search?${params.toString()}`);
  const tracks = normalizeDedupedList(data, host, limit);
  if (tracks.length > 0) {
    queryCache.set(cacheKey, { ts: Date.now(), tracks });
  }
  return tracks;
}

export async function fetchAudiusTracksForRealm(realmId, limit = 12) {
  const cfg = REALM_AUDIUS_QUERY[realmId] || { mode: 'trending', genre: '' };
  let tracks = cfg.mode === 'search'
    ? await searchAudiusTracks(cfg.query, { limit })
    : await fetchAudiusTrending({ genre: cfg.genre || '', limit });

  if (tracks.length < 4) {
    const fallback = await fetchAudiusTrending({ limit });
    const seen = new Set(tracks.map((t) => t.audiusId));
    for (const f of fallback) {
      if (!seen.has(f.audiusId)) {
        seen.add(f.audiusId);
        tracks.push(f);
        if (tracks.length >= limit) break;
      }
    }
  }
  return tracks.slice(0, limit);
}
