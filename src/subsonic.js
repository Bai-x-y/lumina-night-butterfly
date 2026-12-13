import { toSimplifiedChinese } from './zhconv.js';
import { readAudioFileTags } from './audiotags.js';
import { stripTitleDecorations } from './popmusic.js';

const SUBSONIC_STORAGE_KEY = 'lumina_subsonic_cfg_v1';

const AUDIO_EXTS = new Set(['mp3', 'flac', 'wav', 'm4a', 'ogg', 'aac', 'opus', 'webm']);
const ENCRYPTED_AUDIO_EXTS = new Set(['ncm', 'qmc0', 'qmc3', 'qmcflac', 'qmcogg', 'mflac', 'mgg', 'kgm', 'kgma', 'kwm', 'vpr', 'tm0', 'tm3']);
const LYRIC_EXTS = new Set(['lrc', 'txt']);
const COVER_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

/**
 * Pure-JS UTF-8 RFC 1321 MD5 digest (works offline on file:// without crypto.subtle).
 */
export function md5Hex(input) {
  const bytes = new TextEncoder().encode(String(input || ''));
  const origBitLen = bytes.length * 8;
  const withOneLen = bytes.length + 1;
  const padZeroLen = (56 - (withOneLen % 64) + 64) % 64;
  const totalLen = withOneLen + padZeroLen + 8;
  const buf = new Uint8Array(totalLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;

  const dv = new DataView(buf.buffer);
  dv.setUint32(totalLen - 8, origBitLen >>> 0, true);
  dv.setUint32(totalLen - 4, Math.floor(origBitLen / 0x100000000) >>> 0, true);

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const M = new Uint32Array(16);

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = dv.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | ((~B) & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | ((~D) & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | (~D));
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const rot = S[i];
      B = (B + ((F << rot) | (F >>> (32 - rot)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const outBytes = new Uint8Array(16);
  const outView = new DataView(outBytes.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += outBytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function normalizeConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return null;
  const url = String(cfg.url || '').trim().replace(/\/+$/, '');
  const username = String(cfg.username || '').trim();
  const password = String(cfg.password || '');
  if (!url || !username) return null;
  return { url, username, password };
}

export function loadSubsonicConfig() {
  try {
    const raw = localStorage.getItem(SUBSONIC_STORAGE_KEY);
    if (!raw) return null;
    return normalizeConfig(JSON.parse(raw));
  } catch (_) {
    return null;
  }
}

export function saveSubsonicConfig(cfg) {
  const norm = normalizeConfig(cfg);
  if (!norm) return null;
  try {
    localStorage.setItem(SUBSONIC_STORAGE_KEY, JSON.stringify(norm));
  } catch (_) { /* ignore storage quota */ }
  return norm;
}

export function clearSubsonicConfig() {
  try {
    localStorage.removeItem(SUBSONIC_STORAGE_KEY);
  } catch (_) { /* ignore */ }
}

function makeSalt() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function buildSubsonicParams(cfg, extra = {}) {
  const norm = normalizeConfig(cfg) || { url: '', username: '', password: '' };
  const salt = makeSalt();
  const token = md5Hex(`${norm.password}${salt}`);
  const params = new URLSearchParams({
    u: norm.username,
    t: token,
    s: salt,
    v: '1.16.1',
    c: 'Lumina3D',
    f: 'json',
  });
  for (const [k, v] of Object.entries(extra || {})) {
    if (v !== undefined && v !== null && String(v) !== '') {
      params.set(k, String(v));
    }
  }
  return params;
}

export function buildSubsonicStreamUrl(cfg, songId) {
  const norm = normalizeConfig(cfg);
  if (!norm || !songId) return '';
  return `${norm.url}/rest/stream.view?${buildSubsonicParams(norm, { id: songId }).toString()}`;
}

export function buildSubsonicCoverUrl(cfg, coverArtId, size = 500) {
  const norm = normalizeConfig(cfg);
  if (!norm || !coverArtId) return '';
  return `${norm.url}/rest/getCoverArt.view?${buildSubsonicParams(norm, { id: coverArtId, size }).toString()}`;
}

async function fetchSubsonicJson(cfg, endpoint, extra = {}, timeoutMs = 6000) {
  const norm = normalizeConfig(cfg);
  if (!norm) {
    return { ok: false, error: '请填写完整的服务器地址与用户名' };
  }
  const url = `${norm.url}/rest/${endpoint}?${buildSubsonicParams(norm, extra).toString()}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctrl.signal });
    if (!resp.ok) {
      return { ok: false, error: `服务器返回状态 ${resp.status}` };
    }
    const json = await resp.json();
    const sr = json && json['subsonic-response'];
    if (!sr) {
      return { ok: false, error: '返回格式不是有效的 Subsonic/Navidrome JSON' };
    }
    if (sr.status !== 'ok') {
      const msg = (sr.error && sr.error.message) || '鉴权或请求失败';
      return { ok: false, error: msg };
    }
    return { ok: true, data: sr };
  } catch (err) {
    const isAbort = err && err.name === 'AbortError';
    return {
      ok: false,
      error: isAbort
        ? '连接超时，请检查服务器地址或网络'
        : '无法连接服务器（请确认地址正确且 Navidrome/Subsonic 服务已启动并允许跨域）',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function pingSubsonic(cfg) {
  const res = await fetchSubsonicJson(cfg, 'ping.view', {}, 6000);
  if (!res.ok) return res;
  return {
    ok: true,
    serverVersion: res.data.serverVersion || res.data.version || '',
    type: res.data.type || 'Subsonic',
  };
}

export async function fetchSubsonicTracks(cfg, { query = '', size = 24 } = {}) {
  const norm = normalizeConfig(cfg);
  if (!norm) return [];
  const trimmedQ = String(query || '').trim();
  let songs = [];
  if (trimmedQ) {
    const res = await fetchSubsonicJson(
      norm,
      'search3.view',
      { query: trimmedQ, songCount: size, albumCount: 0, artistCount: 0 },
      8000,
    );
    songs = (res.ok && res.data.searchResult3 && Array.isArray(res.data.searchResult3.song))
      ? res.data.searchResult3.song
      : [];
  } else {
    const res = await fetchSubsonicJson(norm, 'getRandomSongs.view', { size }, 8000);
    songs = (res.ok && res.data.randomSongs && Array.isArray(res.data.randomSongs.song))
      ? res.data.randomSongs.song
      : [];
  }

  return songs.slice(0, size).map((s) => {
    const songId = String(s.id);
    const coverId = s.coverArt ? String(s.coverArt) : '';
    const dur = Number(s.duration || 0);
    return {
      subsonicId: songId,
      title: String(s.title || '未命名曲目').trim(),
      artist: String(s.artist || '未知歌手').trim(),
      album: String(s.album || '').trim(),
      duration: dur,
      fullDuration: dur,
      streamUrl: buildSubsonicStreamUrl(norm, songId),
      artworkUrl: coverId ? buildSubsonicCoverUrl(norm, coverId, 500) : '',
      thumbUrl: coverId ? buildSubsonicCoverUrl(norm, coverId, 160) : '',
      isFullTrack: true,
      sourceType: 'subsonic',
    };
  });
}

function formatMsToLrcTag(ms) {
  const safeMs = Math.max(0, Math.round(Number(ms || 0)));
  const totalSec = Math.floor(safeMs / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const cs = Math.floor((safeMs % 1000) / 10);
  return `[${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}

/**
 * Convert an OpenSubsonic structuredLyrics entry into standard Simplified Chinese LRC / plain text.
 */
export function structuredLyricsToLrc(structEntry) {
  if (!structEntry || !Array.isArray(structEntry.line) || structEntry.line.length === 0) {
    return null;
  }
  const synced = Boolean(structEntry.synced);
  const offsetLine = typeof structEntry.offset === 'number' && structEntry.offset !== 0
    ? `[offset:${Math.round(structEntry.offset)}]`
    : '';
  const out = [];
  if (offsetLine) out.push(offsetLine);

  for (const item of structEntry.line) {
    const val = toSimplifiedChinese(String((item && item.value) || '').trim());
    if (!val) continue;
    if (synced && typeof item.start === 'number') {
      out.push(`${formatMsToLrcTag(item.start)}${val}`);
    } else {
      out.push(val);
    }
  }
  if (out.length === 0 || (offsetLine && out.length === 1)) return null;
  return { rawLyrics: out.join('\n'), isSynced: synced };
}

export async function fetchSubsonicLyrics(cfg, songId, artist = '', title = '') {
  const norm = normalizeConfig(cfg);
  if (!norm) return null;

  if (songId) {
    const res = await fetchSubsonicJson(norm, 'getLyricsBySongId.view', { id: songId }, 5500);
    const list = res.ok && res.data.lyricsList && Array.isArray(res.data.lyricsList.structuredLyrics)
      ? res.data.lyricsList.structuredLyrics
      : [];
    if (list.length > 0) {
      const syncedEntry = list.find((it) => it && it.synced && Array.isArray(it.line) && it.line.length > 0);
      if (syncedEntry) {
        const converted = structuredLyricsToLrc(syncedEntry);
        if (converted) return converted;
      }
      const plainEntry = list.find((it) => it && Array.isArray(it.line) && it.line.length > 0);
      if (plainEntry) {
        const converted = structuredLyricsToLrc(plainEntry);
        if (converted) return converted;
      }
    }
  }

  if (artist || title) {
    const cleanTitle = String(title || '').replace(/[《》〈〉「」]/g, '').trim();
    const res2 = await fetchSubsonicJson(
      norm,
      'getLyrics.view',
      { artist: String(artist || '').trim(), title: cleanTitle },
      5500,
    );
    const value = res2.ok && res2.data.lyrics && typeof res2.data.lyrics.value === 'string'
      ? res2.data.lyrics.value.trim()
      : '';
    if (value) {
      const simp = toSimplifiedChinese(value);
      const hasTimed = /\[\d{1,3}:\d{2}/.test(simp);
      return { rawLyrics: simp, isSynced: hasTimed };
    }
  }
  return null;
}

function splitFilenameParts(filename) {
  const rawStem = String(filename || '').trim().replace(/\.[^/.]+$/, '').trim();
  const hasTrackNum = /^\d{1,3}[\s._-]+/.test(rawStem);
  const stem = rawStem.replace(/^\d{1,3}[\s._-]+/, '').trim() || '未命名曲目';
  const parts = stem.split(/\s+[-–—]\s+|\s*－\s*/).map((p) => p.trim()).filter(Boolean);
  return { stem, hasTrackNum, parts };
}

const TITLE_CUE_RE = /\(|（|《|》|\blive\b|\bremix\b|\bdj\b|伴奏|纯音乐|完整版|现场|\bcover\b|\bacoustic\b|\binst\b|\bver\.?/i;
const MULTI_ARTIST_RE = /[、,&/]|feat\.?|ft\.?/i;

/**
 * Parse track filename into { title, artist }.
 * Order can be 'auto' | 'title-artist' | 'artist-title'.
 * Unnumbered Chinese downloads (e.g. LX Music "龙卷风 - 周杰伦.mp3") default to "title - artist";
 * track-numbered album rips ("01. 周杰伦 - 晴天.mp3") default to "artist - title".
 */
export function parseTrackFilename(filename, { order = 'auto' } = {}) {
  const { stem, hasTrackNum, parts } = splitFilenameParts(filename);
  if (parts.length >= 2) {
    const left = parts[0];
    const right = parts.slice(1).join(' - ');
    let resolvedOrder = order;

    if (resolvedOrder !== 'title-artist' && resolvedOrder !== 'artist-title') {
      const leftTitleCue = TITLE_CUE_RE.test(left);
      const rightTitleCue = TITLE_CUE_RE.test(right);
      const leftMultiArt = MULTI_ARTIST_RE.test(left);
      const rightMultiArt = MULTI_ARTIST_RE.test(right);

      if (leftTitleCue && !rightTitleCue) resolvedOrder = 'title-artist';
      else if (rightTitleCue && !leftTitleCue) resolvedOrder = 'artist-title';
      else if (rightMultiArt && !leftMultiArt) resolvedOrder = 'title-artist';
      else if (leftMultiArt && !rightMultiArt) resolvedOrder = 'artist-title';
      else if (hasTrackNum) resolvedOrder = 'artist-title';
      else resolvedOrder = 'title-artist';
    }

    if (resolvedOrder === 'artist-title') {
      return { artist: left, title: right };
    }
    return { title: left, artist: right };
  }
  return {
    title: stem,
    artist: '本地原声',
  };
}

function normCompare(str) {
  return toSimplifiedChinese(String(str || '').replace(/[《》〈〉「」\s·]/g, '').toLowerCase());
}

/**
 * Compute fuzzy lookup keys (exact stem, swapped A-B / B-A stem, and stripped song title) for .lrc matching.
 */
export function buildFuzzyLyricLookupKeys(filename, extraTitle = '') {
  const keys = [];
  const { stem, parts } = splitFilenameParts(filename);
  const fullNorm = normCompare(stem);
  if (fullNorm) keys.push(fullNorm);

  if (parts.length >= 2) {
    const left = parts[0];
    const right = parts.slice(1).join(' - ');
    const swapped = normCompare(`${right}-${left}`);
    if (swapped) keys.push(swapped);
    const leftTitle = normCompare(stripTitleDecorations(left));
    const rightTitle = normCompare(stripTitleDecorations(right));
    if (leftTitle) keys.push(leftTitle);
    if (rightTitle) keys.push(rightTitle);
  } else {
    const singleTitle = normCompare(stripTitleDecorations(stem));
    if (singleTitle) keys.push(singleTitle);
  }

  if (extraTitle) {
    const tKey = normCompare(stripTitleDecorations(extraTitle));
    if (tKey) keys.push(tKey);
  }
  return [...new Set(keys)];
}

/**
 * Infer folder-wide naming convention ('title-artist' vs 'artist-title' vs 'auto')
 * using embedded/LRC tags from sibling files and repeated-artist frequency across the batch.
 */
export function inferBatchFilenameOrder(items) {
  const list = Array.isArray(items) ? items : [];
  let titleArtistScore = 0;
  let artistTitleScore = 0;
  const leftCounts = new Map();
  const rightCounts = new Map();

  for (const it of list) {
    const { parts } = splitFilenameParts(it && it.fileName);
    if (parts.length < 2) continue;
    const left = parts[0];
    const right = parts.slice(1).join(' - ');
    const nL = normCompare(left);
    const nR = normCompare(right);
    if (nL) leftCounts.set(nL, (leftCounts.get(nL) || 0) + 1);
    if (nR) rightCounts.set(nR, (rightCounts.get(nR) || 0) + 1);

    const nTagT = normCompare(it && it.tagTitle);
    const nTagA = normCompare(it && it.tagArtist);
    if (nTagT && nTagA && nL && nR) {
      const lIsT = nL === nTagT || nTagT.includes(nL) || nL.includes(nTagT);
      const rIsA = nR === nTagA || nTagA.includes(nR) || nR.includes(nTagA);
      const lIsA = nL === nTagA || nTagA.includes(nL) || nL.includes(nTagA);
      const rIsT = nR === nTagT || nTagT.includes(nR) || nR.includes(nTagT);
      if (lIsT && rIsA && !(lIsA && rIsT)) titleArtistScore += 3;
      else if (lIsA && rIsT && !(lIsT && rIsA)) artistTitleScore += 3;
    }
  }

  for (const cnt of rightCounts.values()) {
    if (cnt > 1) titleArtistScore += (cnt - 1) * 2;
  }
  for (const cnt of leftCounts.values()) {
    if (cnt > 1) artistTitleScore += (cnt - 1) * 2;
  }

  if (titleArtistScore > artistTitleScore) return 'title-artist';
  if (artistTitleScore > titleArtistScore) return 'artist-title';
  return 'auto';
}

export async function decodeTextFileAuto(file) {
  const buf = await file.arrayBuffer();
  const utf8Text = new TextDecoder('utf-8').decode(buf);
  if (!utf8Text.includes('\uFFFD')) {
    return utf8Text;
  }
  try {
    return new TextDecoder('gb18030').decode(buf);
  } catch (_) {
    return utf8Text;
  }
}

function getFileExt(name) {
  const idx = name.lastIndexOf('.');
  return idx !== -1 ? name.slice(idx + 1).toLowerCase() : '';
}

function getNormalizedStem(name) {
  return name.replace(/\.[^/.]+$/, '').trim().toLowerCase();
}

function getFolderKey(file) {
  const rel = String(file.webkitRelativePath || '');
  const idx = rel.lastIndexOf('/');
  return idx !== -1 ? rel.slice(0, idx).toLowerCase() : '';
}

function extractLrcMeta(rawText) {
  let ti = '';
  let ar = '';
  for (const line of String(rawText || '').split(/\r?\n/)) {
    const mTi = line.match(/^\[ti:([^\]]+)\]/i);
    if (mTi && !ti) ti = mTi[1].trim();
    const mAr = line.match(/^\[ar:([^\]]+)\]/i);
    if (mAr && !ar) ar = mAr[1].trim();
    if (ti && ar) break;
  }
  return { ti, ar };
}

/**
 * Pair audio files with same-name .lrc/.txt lyrics (UTF-8 / GB18030 auto-detected)
 * and same-name or folder-level cover images. Capped at 64 tracks across 4 realms.
 */
export async function parseLocalFolderFiles(fileList, maxTracks = 64) {
  const files = Array.from(fileList || []);
  const audioFiles = [];
  const lyricByDirStem = new Map();
  const lyricByStem = new Map();
  const lyricByFuzzy = new Map();
  const coverByDirStem = new Map();
  const coverByStem = new Map();
  const folderDefaultCover = new Map();

  for (const f of files) {
    const ext = getFileExt(f.name);
    const stem = getNormalizedStem(f.name);
    const dir = getFolderKey(f);
    const dirStem = `${dir}::${stem}`;

    if (AUDIO_EXTS.has(ext)) {
      audioFiles.push(f);
    } else if (LYRIC_EXTS.has(ext)) {
      const prev = lyricByDirStem.get(dirStem);
      if (!prev || ext === 'lrc') lyricByDirStem.set(dirStem, f);
      if (!lyricByStem.has(stem) || ext === 'lrc') lyricByStem.set(stem, f);
      for (const fk of buildFuzzyLyricLookupKeys(f.name)) {
        if (!lyricByFuzzy.has(fk) || ext === 'lrc') lyricByFuzzy.set(fk, f);
      }
    } else if (COVER_EXTS.has(ext)) {
      if (!coverByDirStem.has(dirStem)) coverByDirStem.set(dirStem, f);
      if (!coverByStem.has(stem)) coverByStem.set(stem, f);
      if ((stem === 'cover' || stem === 'folder' || stem === 'front' || stem === 'album') && !folderDefaultCover.has(dir)) {
        folderDefaultCover.set(dir, f);
      }
    }
  }

  audioFiles.sort((a, b) =>
    String(a.webkitRelativePath || a.name).localeCompare(String(b.webkitRelativePath || b.name), 'zh-CN', { numeric: true }),
  );

  const selected = audioFiles.slice(0, maxTracks);
  const drafts = [];

  for (const af of selected) {
    const stem = getNormalizedStem(af.name);
    const dir = getFolderKey(af);
    const dirStem = `${dir}::${stem}`;
    const emb = await readAudioFileTags(af);

    let lrcFile = lyricByDirStem.get(dirStem) || lyricByStem.get(stem) || null;
    if (!lrcFile) {
      for (const fk of buildFuzzyLyricLookupKeys(af.name, emb.title || '')) {
        if (lyricByFuzzy.has(fk)) {
          lrcFile = lyricByFuzzy.get(fk);
          break;
        }
      }
    }
    let coverFile = coverByDirStem.get(dirStem) || coverByStem.get(stem) || folderDefaultCover.get(dir) || null;

    let lyricsText = '';
    let meta = { ti: '', ar: '' };
    if (lrcFile) {
      try {
        const decoded = await decodeTextFileAuto(lrcFile);
        lyricsText = toSimplifiedChinese(decoded.replace(/\r\n/g, '\n').trim());
        meta = extractLrcMeta(lyricsText);
      } catch (_) { /* skip unreadable lrc */ }
    }

    if (!lyricsText && emb.lyrics) {
      lyricsText = emb.lyrics;
    }
    if (!coverFile && emb.coverBlob) {
      coverFile = emb.coverBlob;
    }

    drafts.push({
      audioFile: af,
      fileName: af.name,
      tagTitle: toSimplifiedChinese(emb.title || meta.ti || '').replace(/^[《〈]+|[》〉]+$/g, '').trim(),
      tagArtist: toSimplifiedChinese(emb.artist || meta.ar || '').trim(),
      lyricsText,
      coverFile,
    });
  }

  const batchOrder = inferBatchFilenameOrder(drafts);
  return drafts.map((d) => {
    const guessed = parseTrackFilename(d.fileName, { order: batchOrder });
    const title = toSimplifiedChinese(d.tagTitle || guessed.title).replace(/^[《〈]+|[》〉]+$/g, '').trim();
    const artist = toSimplifiedChinese(d.tagArtist || guessed.artist).trim();
    return {
      audioFile: d.audioFile,
      fileName: d.fileName,
      title: title || guessed.title,
      artist: artist || '本地原声',
      lyricsText: d.lyricsText,
      coverFile: d.coverFile,
      metaVersion: 2,
    };
  });
}

/**
 * Re-parse legacy IndexedDB local tracks using embedded tags + folder naming inference.
 */
export async function reparseLegacyLocalTracks(savedTracks) {
  const list = Array.isArray(savedTracks) ? savedTracks : [];
  const drafts = [];

  for (const t of list) {
    if (!t || !t.audioFile) continue;
    const lyricsText = String(t.lyricsText || '');
    const meta = extractLrcMeta(lyricsText);
    const emb = await readAudioFileTags(t.audioFile);
    drafts.push({
      orig: t,
      fileName: t.fileName || 'local_audio',
      tagTitle: toSimplifiedChinese(emb.title || meta.ti || '').replace(/^[《〈]+|[》〉]+$/g, '').trim(),
      tagArtist: toSimplifiedChinese(emb.artist || meta.ar || '').trim(),
      lyricsText: lyricsText || emb.lyrics || '',
      coverFile: t.coverFile || emb.coverBlob || null,
    });
  }

  const batchOrder = inferBatchFilenameOrder(drafts);
  return drafts.map((d) => {
    const guessed = parseTrackFilename(d.fileName, { order: batchOrder });
    const title = toSimplifiedChinese(d.tagTitle || guessed.title).replace(/^[《〈]+|[》〉]+$/g, '').trim();
    const artist = toSimplifiedChinese(d.tagArtist || guessed.artist).trim();
    return {
      audioFile: d.orig.audioFile,
      coverFile: d.coverFile,
      fileName: d.fileName,
      title: title || guessed.title,
      artist: artist || '本地原声',
      lyricsText: d.lyricsText,
      metaVersion: 2,
    };
  });
}

/**
 * Decode standalone .lrc / .txt files for batch pairing onto already-imported local songs.
 */
export async function parseStandaloneLyricFiles(fileList, maxFiles = 128) {
  const files = Array.from(fileList || []).filter((f) => f && f.name && LYRIC_EXTS.has(getFileExt(f.name)));
  files.sort((a, b) => (getFileExt(a.name) === 'lrc' ? 0 : 1) - (getFileExt(b.name) === 'lrc' ? 0 : 1));
  const out = [];
  for (const f of files.slice(0, maxFiles)) {
    try {
      const decoded = await decodeTextFileAuto(f);
      const lyricsText = toSimplifiedChinese(decoded.replace(/\r\n/g, '\n').trim());
      if (!lyricsText) continue;
      const meta = extractLrcMeta(lyricsText);
      const guessed = parseTrackFilename(f.name);
      const title = toSimplifiedChinese(meta.ti || guessed.title || '').replace(/^[《〈]+|[》〉]+$/g, '').trim();
      const artist = toSimplifiedChinese(meta.ar || guessed.artist || '').trim();
      out.push({
        fileName: f.name,
        stem: getNormalizedStem(f.name),
        keys: buildFuzzyLyricLookupKeys(f.name, meta.ti || ''),
        title,
        artist,
        lyricsText,
      });
    } catch (_) { /* ignore unreadable lrc */ }
  }
  return out;
}

/**
 * Inspect selected local files to detect playable audio vs platform-encrypted files or .lxmc playlists.
 */
export function inspectLocalFileList(fileList) {
  const files = Array.from(fileList || []);
  let audioCount = 0;
  let encryptedCount = 0;
  let lxmcCount = 0;
  let lrcCount = 0;
  const encryptedSet = new Set();

  for (const f of files) {
    if (!f || !f.name) continue;
    const ext = getFileExt(f.name);
    if (AUDIO_EXTS.has(ext)) {
      audioCount++;
    } else if (ENCRYPTED_AUDIO_EXTS.has(ext)) {
      encryptedCount++;
      encryptedSet.add(`.${ext}`);
    } else if (ext === 'lxmc') {
      lxmcCount++;
    } else if (LYRIC_EXTS.has(ext)) {
      lrcCount++;
    }
  }

  return {
    totalCount: files.length,
    audioCount,
    encryptedCount,
    encryptedExts: [...encryptedSet].sort(),
    lxmcCount,
    lrcCount,
  };
}
