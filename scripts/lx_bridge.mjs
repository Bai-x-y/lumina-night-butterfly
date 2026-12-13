import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { parseAudioTagsFromBuffers, getTagHeaderReadTarget } from '../src/audiotags.js';
import { parseTrackFilename, inferBatchFilenameOrder, buildFuzzyLyricLookupKeys } from '../src/subsonic.js';

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
  '.webm': 'audio/webm',
};

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.aac', '.opus', '.webm']);
const LYRIC_EXTS = new Set(['.lrc', '.txt']);
const COVER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const LOCAL_TARGET_RE = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{2,5})?$/i;

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
}

function sendJson(res, statusCode, data) {
  setCorsHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function decodeBufferAuto(buf) {
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (!utf8.includes('\uFFFD')) return utf8;
  try {
    return new TextDecoder('gb18030').decode(buf);
  } catch (_) {
    return utf8;
  }
}

function extractLrcTags(rawText) {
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

const MAX_TAG_CACHE_ENTRIES = 600;
const tagMetaCache = new Map();
const MAX_COVER_CACHE_ENTRIES = 96;
const coverBytesCache = new Map();

function readNodeAudioFileTags(filePath, { includeCover = false } = {}) {
  const empty = { title: '', artist: '', album: '', lyrics: '', hasCover: false, coverBytes: null, coverMime: '' };
  let fd = null;
  try {
    const stat = fs.statSync(filePath);
    const size = stat.size;
    if (!size || size <= 0) return empty;

    const cacheKey = `${filePath}::${size}::${stat.mtimeMs}`;
    if (!includeCover && tagMetaCache.has(cacheKey)) {
      return tagMetaCache.get(cacheKey);
    }
    if (includeCover && coverBytesCache.has(cacheKey)) {
      const hit = coverBytesCache.get(cacheKey);
      return { ...empty, hasCover: true, coverBytes: hit.bytes, coverMime: hit.mime };
    }

    fd = fs.openSync(filePath, 'r');

    const initLen = Math.min(size, 256 * 1024);
    let head = Buffer.allocUnsafe(initLen);
    fs.readSync(fd, head, 0, initLen, 0);

    const targetLen = getTagHeaderReadTarget(head, size);
    if (targetLen > head.length) {
      head = Buffer.allocUnsafe(targetLen);
      fs.readSync(fd, head, 0, targetLen, 0);
    }

    let tail = null;
    if (size >= 128) {
      tail = Buffer.allocUnsafe(128);
      fs.readSync(fd, tail, 0, 128, size - 128);
    }
    const parsed = parseAudioTagsFromBuffers(head, tail);
    const hasCover = Boolean(parsed.coverBytes && parsed.coverBytes.length > 32);

    const lightMeta = {
      title: parsed.title || '',
      artist: parsed.artist || '',
      album: parsed.album || '',
      lyrics: parsed.lyrics || '',
      hasCover,
      coverMime: parsed.coverMime || '',
      coverBytes: null,
    };
    if (tagMetaCache.size >= MAX_TAG_CACHE_ENTRIES) {
      const oldest = tagMetaCache.keys().next().value;
      if (oldest) tagMetaCache.delete(oldest);
    }
    tagMetaCache.set(cacheKey, lightMeta);

    if (hasCover) {
      const imgBuf = Buffer.from(parsed.coverBytes);
      if (coverBytesCache.size >= MAX_COVER_CACHE_ENTRIES) {
        const oldestCov = coverBytesCache.keys().next().value;
        if (oldestCov) coverBytesCache.delete(oldestCov);
      }
      coverBytesCache.set(cacheKey, { bytes: imgBuf, mime: parsed.coverMime || 'image/jpeg' });
      if (includeCover) {
        return { ...lightMeta, coverBytes: imgBuf };
      }
    }

    return includeCover ? parsed : lightMeta;
  } catch (_) {
    return empty;
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_) { /* ignore */ }
    }
  }
}

function walkFilesShallow(dir, depth = 0, out = []) {
  if (depth > 3 || !fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkFilesShallow(full, depth + 1, out);
    } else if (ent.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function encodeRelUrl(basePrefix, absRoot, absFile) {
  const rel = path.relative(absRoot, absFile).split(path.sep).map((seg) => encodeURIComponent(seg)).join('/');
  return `${basePrefix}/${rel}`;
}

export function scanLocalMusicFolder(musicDir) {
  if (!musicDir || !fs.existsSync(musicDir)) return [];
  const allFiles = walkFilesShallow(musicDir, 0, []);
  const audioFiles = [];
  const lyricByDirStem = new Map();
  const lyricByStem = new Map();
  const lyricByFuzzy = new Map();
  const coverByDirStem = new Map();
  const coverByStem = new Map();
  const folderDefaultCover = new Map();

  for (const f of allFiles) {
    const ext = path.extname(f).toLowerCase();
    const dir = path.dirname(f).toLowerCase();
    const stem = path.basename(f, ext).trim().toLowerCase();
    const dirStem = `${dir}::${stem}`;

    if (AUDIO_EXTS.has(ext)) {
      audioFiles.push(f);
    } else if (LYRIC_EXTS.has(ext)) {
      const prev = lyricByDirStem.get(dirStem);
      if (!prev || ext === '.lrc') lyricByDirStem.set(dirStem, f);
      if (!lyricByStem.has(stem) || ext === '.lrc') lyricByStem.set(stem, f);
      for (const fk of buildFuzzyLyricLookupKeys(path.basename(f))) {
        if (!lyricByFuzzy.has(fk) || ext === '.lrc') lyricByFuzzy.set(fk, f);
      }
    } else if (COVER_EXTS.has(ext)) {
      if (!coverByDirStem.has(dirStem)) coverByDirStem.set(dirStem, f);
      if (!coverByStem.has(stem)) coverByStem.set(stem, f);
      if ((stem === 'cover' || stem === 'folder' || stem === 'front' || stem === 'album') && !folderDefaultCover.has(dir)) {
        folderDefaultCover.set(dir, f);
      }
    }
  }

  audioFiles.sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
  const selected = audioFiles.slice(0, 500);
  const drafts = [];

  for (const af of selected) {
    const ext = path.extname(af).toLowerCase();
    const dir = path.dirname(af).toLowerCase();
    const stem = path.basename(af, ext).trim().toLowerCase();
    const dirStem = `${dir}::${stem}`;
    const emb = readNodeAudioFileTags(af);

    let lrcFile = lyricByDirStem.get(dirStem) || lyricByStem.get(stem) || null;
    if (!lrcFile) {
      for (const fk of buildFuzzyLyricLookupKeys(path.basename(af), emb.title || '')) {
        if (lyricByFuzzy.has(fk)) {
          lrcFile = lyricByFuzzy.get(fk);
          break;
        }
      }
    }
    const coverFile = coverByDirStem.get(dirStem) || coverByStem.get(stem) || folderDefaultCover.get(dir) || null;
    const coverUrl = coverFile
      ? encodeRelUrl('/local-music', musicDir, coverFile)
      : (emb.hasCover ? encodeRelUrl('/local-music-cover', musicDir, af) : '');

    let lyricsText = '';
    let tags = { ti: '', ar: '' };
    if (lrcFile) {
      try {
        const rawBuf = fs.readFileSync(lrcFile);
        lyricsText = decodeBufferAuto(rawBuf).replace(/\r\n/g, '\n').trim();
        tags = extractLrcTags(lyricsText);
      } catch (_) { /* ignore unreadable lyrics */ }
    }

    if (!lyricsText && emb.lyrics) {
      lyricsText = emb.lyrics;
    }

    const fileName = path.basename(af);
    drafts.push({
      fileName,
      tagTitle: (emb.title || tags.ti || '').replace(/^[《〈]+|[》〉]+$/g, '').trim(),
      tagArtist: (emb.artist || tags.ar || '').trim(),
      lyricsText,
      streamUrl: encodeRelUrl('/local-music', musicDir, af),
      coverUrl,
    });
  }

  const batchOrder = inferBatchFilenameOrder(drafts);
  return drafts.map((d) => {
    const guessed = parseTrackFilename(d.fileName, { order: batchOrder });
    const title = (d.tagTitle || guessed.title).replace(/^[《〈]+|[》〉]+$/g, '').trim();
    const artist = (d.tagArtist || guessed.artist).trim() || '本地原声';
    return {
      fileName: d.fileName,
      title: title || guessed.title,
      artist,
      lyricsText: d.lyricsText,
      streamUrl: d.streamUrl,
      coverUrl: d.coverUrl,
    };
  });
}

function serveFileWithRange(req, res, resolved) {
  setCorsHeaders(res);
  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_MAP[ext] || 'application/octet-stream';
    const total = stat.size;
    if (req.method === 'HEAD') {
      res.writeHead(200, {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Content-Length': total,
        'Cache-Control': 'no-cache',
      });
      res.end();
      return;
    }
    const rangeHeader = req.headers.range;

    if (rangeHeader && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
      const m = rangeHeader.replace('bytes=', '').match(/^(\d*)-(\d*)$/);
      if (!m) {
        res.writeHead(416, { 'Content-Range': `bytes */${total}` });
        res.end();
        return;
      }
      const start = m[1] ? parseInt(m[1], 10) : Math.max(0, total - (parseInt(m[2], 10) || 0));
      const end = m[2] && m[1] ? Math.min(total - 1, parseInt(m[2], 10)) : total - 1;
      if (start >= total || end < start || start < 0) {
        res.writeHead(416, { 'Content-Range': `bytes */${total}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Type': mime,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(resolved, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      'Content-Length': total,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

const MUSICDL_MAX_CACHE = 500;
const musicdlTrackCache = new Map();

function registerMusicDlTrack(track) {
  const token = `mdl_${crypto.randomBytes(6).toString('hex')}`;
  musicdlTrackCache.set(token, track);
  if (musicdlTrackCache.size > MUSICDL_MAX_CACHE) {
    const oldestKey = musicdlTrackCache.keys().next().value;
    if (oldestKey) musicdlTrackCache.delete(oldestKey);
  }
  return token;
}

function sanitizeFilenamePart(raw, fallback = 'Unknown') {
  const cleaned = String(raw || '')
    .replace(/[《》<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 64)
    .trim();
  return cleaned || fallback;
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function runMusicDlWorker(absRoot, args, timeoutMs = 26000) {
  return new Promise((resolve) => {
    const workerPath = path.join(absRoot, 'scripts', 'musicdl_worker.py');
    if (!fs.existsSync(workerPath)) {
      resolve({ ok: false, error: 'Missing scripts/musicdl_worker.py', tracks: [] });
      return;
    }
    const child = spawn('python', [workerPath, ...args], {
      cwd: absRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const outChunks = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch (_) { /* ignore */ }
      resolve({ ok: false, error: 'musicdl 搜索超时，请减少音源或稍后重试', tracks: [] });
    }, timeoutMs);

    child.stdout.on('data', (c) => outChunks.push(c));
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, error: `无法启动 Python: ${err.message}`, tracks: [] });
    });
    child.on('close', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const raw = Buffer.concat(outChunks).toString('utf-8').trim();
      const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].startsWith('{')) continue;
        try {
          resolve(JSON.parse(lines[i]));
          return;
        } catch (_) { /* try previous line */ }
      }
      resolve({ ok: false, error: 'musicdl 返回格式异常（请确认已安装 python 与 musicdl）', tracks: [] });
    });
  });
}

function proxyRemoteWithRedirects(targetUrl, req, res, extraHeaders = {}, opts = {}, depth = 0) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch (_) {
    if (!res.headersSent) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Invalid upstream URL');
    }
    return;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    if (!res.headersSent) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Unsupported protocol');
    }
    return;
  }

  const mod = parsed.protocol === 'https:' ? https : http;
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: req.headers.accept || '*/*',
  };
  if (extraHeaders && typeof extraHeaders === 'object') {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (k && v !== undefined && v !== null) headers[k] = String(v);
    }
  }
  if (req.headers.range) {
    headers.Range = req.headers.range;
  }

  const upstreamReq = mod.request(
    parsed,
    { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers },
    (upstreamRes) => {
      const code = upstreamRes.statusCode || 200;
      if ([301, 302, 303, 307, 308].includes(code) && upstreamRes.headers.location && depth < (opts.maxRedirects || 5)) {
        upstreamRes.resume();
        const nextUrl = new URL(upstreamRes.headers.location, parsed).toString();
        proxyRemoteWithRedirects(nextUrl, req, res, extraHeaders, opts, depth + 1);
        return;
      }

      const outHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
        'Content-Type': upstreamRes.headers['content-type'] || opts.contentTypeFallback || 'application/octet-stream',
        'Cache-Control': opts.cacheControl || 'no-store',
      };
      if (upstreamRes.headers['content-length']) outHeaders['Content-Length'] = upstreamRes.headers['content-length'];
      if (upstreamRes.headers['content-range']) outHeaders['Content-Range'] = upstreamRes.headers['content-range'];
      if (upstreamRes.headers['accept-ranges']) outHeaders['Accept-Ranges'] = upstreamRes.headers['accept-ranges'];
      else outHeaders['Accept-Ranges'] = 'bytes';

      res.writeHead(code, outHeaders);
      upstreamRes.pipe(res);
    },
  );

  upstreamReq.setTimeout(25000, () => {
    upstreamReq.destroy(new Error('Upstream timeout'));
  });
  upstreamReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end('Upstream stream unavailable');
    } else {
      res.end();
    }
  });
  const cleanup = () => {
    if (!upstreamReq.destroyed) upstreamReq.destroy();
  };
  req.on('close', cleanup);
  res.on('close', cleanup);
  upstreamReq.end();
}

function downloadRemoteToFile(targetUrl, destPath, extraHeaders = {}, depth = 0) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch (err) {
      reject(err);
      return;
    }
    const mod = parsed.protocol === 'https:' ? https : http;
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    };
    if (extraHeaders && typeof extraHeaders === 'object') {
      for (const [k, v] of Object.entries(extraHeaders)) {
        if (k && v !== undefined && v !== null) headers[k] = String(v);
      }
    }

    const req = mod.get(parsed, { headers }, (res) => {
      const code = res.statusCode || 200;
      if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && depth < 5) {
        res.resume();
        const nextUrl = new URL(res.headers.location, parsed).toString();
        downloadRemoteToFile(nextUrl, destPath, extraHeaders, depth + 1).then(resolve, reject);
        return;
      }
      if (code < 200 || code >= 300) {
        res.resume();
        reject(new Error(`HTTP ${code}`));
        return;
      }
      const tmpPath = `${destPath}.part_${Date.now()}`;
      const ws = fs.createWriteStream(tmpPath);
      res.pipe(ws);
      ws.on('finish', () => {
        ws.close(() => {
          try {
            if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
            fs.renameSync(tmpPath, destPath);
            resolve(destPath);
          } catch (err) {
            reject(err);
          }
        });
      });
      ws.on('error', (err) => {
        try { fs.unlinkSync(tmpPath); } catch (_) { /* ignore */ }
        reject(err);
      });
    });
    req.setTimeout(35000, () => req.destroy(new Error('Download timeout')));
    req.on('error', reject);
  });
}

export function createBridgeServer({ rootDir, musicDir = null, defaultTarget = 'http://127.0.0.1:23330' } = {}) {
  const absRoot = path.resolve(rootDir || process.cwd());
  const absMusicDir = path.resolve(musicDir || path.join(absRoot, 'music'));
  const cleanDefaultTarget = String(defaultTarget || 'http://127.0.0.1:23330').replace(/\/+$/, '');
  let cachedMusicDlHealth = null;

  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname || '/';

    if (pathname === '/lx-bridge-health') {
      sendJson(res, 200, { ok: true, bridge: true, musicdl: true, defaultTarget: cleanDefaultTarget });
      return;
    }

    if (pathname === '/musicdl/health') {
      const now = Date.now();
      if (!cachedMusicDlHealth || now - cachedMusicDlHealth.ts > 60000) {
        const resHealth = await runMusicDlWorker(absRoot, ['health'], 15000);
        cachedMusicDlHealth = {
          ts: now,
          data: {
            ok: Boolean(resHealth.ok),
            available: Boolean(resHealth.ok),
            version: resHealth.version || null,
            sources: resHealth.sources || [],
            error: resHealth.error || null,
          },
        };
      }
      sendJson(res, 200, cachedMusicDlHealth.data);
      return;
    }

    if (pathname === '/musicdl/search') {
      const kw = (reqUrl.searchParams.get('q') || '').trim();
      if (!kw) {
        sendJson(res, 200, { ok: false, error: '请输入歌名或歌手关键词', tracks: [] });
        return;
      }
      const sources = (reqUrl.searchParams.get('sources') || '').trim();
      const limitRaw = parseInt(reqUrl.searchParams.get('limit') || '18', 10);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(36, limitRaw)) : 18;

      const args = ['search', '--keyword', kw, '--limit', String(limit)];
      if (sources) args.push('--sources', sources);
      const workerRes = await runMusicDlWorker(absRoot, args, 28000);
      const rawTracks = Array.isArray(workerRes.tracks) ? workerRes.tracks : [];

      const safeTracks = rawTracks.map((t) => {
        const token = registerMusicDlTrack(t);
        const hasCover = Boolean(t.coverUrl);
        return {
          musicdlId: token,
          title: t.title || '未知曲目',
          artist: t.artist || '未知歌手',
          album: t.album || '',
          duration: Number(t.duration || 0),
          source: t.source || '',
          sourceLabel: t.sourceLabel || t.source || '',
          fileSize: t.fileSize || '',
          ext: t.ext || 'mp3',
          streamUrl: `/musicdl/stream?id=${token}`,
          artworkUrl: hasCover ? `/musicdl/cover?id=${token}` : null,
          thumbUrl: hasCover ? `/musicdl/cover?id=${token}` : null,
          lyricsText: t.lyrics || '',
        };
      });

      sendJson(res, 200, {
        ok: Boolean(workerRes.ok),
        error: workerRes.error || null,
        keyword: kw,
        tracks: safeTracks,
      });
      return;
    }

    if (pathname === '/musicdl/stream') {
      const id = reqUrl.searchParams.get('id') || '';
      const entry = musicdlTrackCache.get(id);
      if (!entry || !entry.downloadUrl) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end('Track expired or not found');
        return;
      }
      const extMime = MIME_MAP[`.${String(entry.ext || 'mp3').toLowerCase()}`] || 'audio/mpeg';
      proxyRemoteWithRedirects(entry.downloadUrl, req, res, entry.headers || {}, {
        contentTypeFallback: extMime,
        cacheControl: 'no-store',
      });
      return;
    }

    if (pathname === '/musicdl/cover') {
      const id = reqUrl.searchParams.get('id') || '';
      const entry = musicdlTrackCache.get(id);
      if (!entry || !entry.coverUrl) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end('Cover not found');
        return;
      }
      proxyRemoteWithRedirects(entry.coverUrl, req, res, entry.headers || {}, {
        contentTypeFallback: 'image/jpeg',
        cacheControl: 'public, max-age=3600',
      });
      return;
    }

    if (pathname === '/musicdl/save') {
      if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
        return;
      }
      try {
        const body = await readJsonBody(req);
        const id = String(body.id || '');
        const entry = musicdlTrackCache.get(id);
        if (!entry || !entry.downloadUrl) {
          sendJson(res, 404, { ok: false, error: '歌曲缓存已失效，请重新搜索' });
          return;
        }
        fs.mkdirSync(absMusicDir, { recursive: true });
        const safeArtist = sanitizeFilenamePart(entry.artist, '未知歌手');
        const safeTitle = sanitizeFilenamePart(entry.title, '未知曲目');
        const ext = (String(entry.ext || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3');
        let baseName = `${safeArtist} - ${safeTitle}`;
        if (fs.existsSync(path.join(absMusicDir, `${baseName}.${ext}`))) {
          const srcTag = sanitizeFilenamePart(entry.sourceLabel || entry.source, 'musicdl');
          baseName = `${baseName} [${srcTag}]`;
        }
        const audioDest = path.join(absMusicDir, `${baseName}.${ext}`);
        await downloadRemoteToFile(entry.downloadUrl, audioDest, entry.headers || {});
        if (entry.lyrics && String(entry.lyrics).trim()) {
          fs.writeFileSync(path.join(absMusicDir, `${baseName}.lrc`), String(entry.lyrics), 'utf-8');
        }
        if (entry.coverUrl) {
          try {
            await downloadRemoteToFile(entry.coverUrl, path.join(absMusicDir, `${baseName}.jpg`), entry.headers || {});
          } catch (_) { /* cover save is best-effort */ }
        }
        const tracks = scanLocalMusicFolder(absMusicDir);
        sendJson(res, 200, { ok: true, filename: path.basename(audioDest), tracks });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: `保存失败：${err.message}` });
      }
      return;
    }

    if (pathname === '/local-music-list') {
      try {
        const tracks = scanLocalMusicFolder(absMusicDir);
        sendJson(res, 200, { ok: true, tracks });
      } catch (_) {
        sendJson(res, 200, { ok: true, tracks: [] });
      }
      return;
    }

    if (pathname.startsWith('/local-music-cover/')) {
      setCorsHeaders(res);
      let relMusic = pathname.slice('/local-music-cover/'.length);
      try {
        relMusic = decodeURIComponent(relMusic);
      } catch (_) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }
      const strippedMusic = relMusic.replace(/^[/\\]+/, '');
      const resolvedMusic = path.resolve(absMusicDir, strippedMusic);
      if (resolvedMusic !== absMusicDir && !resolvedMusic.startsWith(absMusicDir + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      try {
        const st = fs.statSync(resolvedMusic);
        if (!st.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
      } catch (_) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      const tags = readNodeAudioFileTags(resolvedMusic, { includeCover: true });
      if (!tags || !tags.coverBytes || tags.coverBytes.length <= 32) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No Embedded Cover');
        return;
      }
      const buf = Buffer.isBuffer(tags.coverBytes) ? tags.coverBytes : Buffer.from(tags.coverBytes);
      res.writeHead(200, {
        'Content-Type': tags.coverMime || 'image/jpeg',
        'Content-Length': buf.length,
        'Cache-Control': 'public, max-age=86400',
      });
      if (req.method === 'HEAD') {
        res.end();
      } else {
        res.end(buf);
      }
      return;
    }

    if (pathname === '/local-music-save-lrc') {
      if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
        return;
      }
      try {
        const body = await readJsonBody(req, 512 * 1024);
        const rawStreamUrl = String(body.streamUrl || '').trim();
        if (!rawStreamUrl.startsWith('/local-music/')) {
          sendJson(res, 400, { ok: false, error: 'Invalid local streamUrl' });
          return;
        }
        let relAudio = rawStreamUrl.slice('/local-music/'.length);
        try {
          relAudio = decodeURIComponent(relAudio);
        } catch (_) {
          sendJson(res, 400, { ok: false, error: 'Invalid path encoding' });
          return;
        }
        const strippedAudio = relAudio.replace(/^[/\\]+/, '');
        const resolvedAudio = path.resolve(absMusicDir, strippedAudio);
        if (resolvedAudio !== absMusicDir && !resolvedAudio.startsWith(absMusicDir + path.sep)) {
          sendJson(res, 403, { ok: false, error: 'Forbidden' });
          return;
        }
        if (!fs.existsSync(resolvedAudio) || !fs.statSync(resolvedAudio).isFile()) {
          sendJson(res, 404, { ok: false, error: 'Audio file not found' });
          return;
        }
        const lyricsText = String(body.lyricsText || '').replace(/\r\n/g, '\n').trim();
        if (!lyricsText) {
          sendJson(res, 400, { ok: false, error: 'Empty lyricsText' });
          return;
        }
        const ext = path.extname(resolvedAudio);
        const lrcPath = path.join(path.dirname(resolvedAudio), `${path.basename(resolvedAudio, ext)}.lrc`);
        if (fs.existsSync(lrcPath) && !body.overwrite) {
          sendJson(res, 200, { ok: true, saved: false, skipped: true, fileName: path.basename(lrcPath) });
          return;
        }
        fs.writeFileSync(lrcPath, `${lyricsText}\n`, 'utf-8');
        tagMetaCache.clear();
        sendJson(res, 200, { ok: true, saved: true, fileName: path.basename(lrcPath) });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err && err.message ? err.message : 'Save failed' });
      }
      return;
    }

    if (pathname.startsWith('/local-music/')) {
      let relMusic = pathname.slice('/local-music/'.length);
      try {
        relMusic = decodeURIComponent(relMusic);
      } catch (_) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }
      const strippedMusic = relMusic.replace(/^[/\\]+/, '');
      const resolvedMusic = path.resolve(absMusicDir, strippedMusic);
      if (resolvedMusic !== absMusicDir && !resolvedMusic.startsWith(absMusicDir + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      serveFileWithRange(req, res, resolvedMusic);
      return;
    }

    if (pathname.startsWith('/lx-api/')) {
      if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }

      const rawTarget = reqUrl.searchParams.get('__target');
      const targetOrigin = (rawTarget ? rawTarget.trim().replace(/\/+$/, '') : cleanDefaultTarget);
      if (!LOCAL_TARGET_RE.test(targetOrigin)) {
        sendJson(res, 403, { ok: false, error: 'Only localhost targets allowed' });
        return;
      }

      const forwardParams = new URLSearchParams(reqUrl.searchParams);
      forwardParams.delete('__target');
      const upstreamPath = pathname.slice('/lx-api'.length) || '/';
      const qs = forwardParams.toString();
      const targetUrl = new URL(`${upstreamPath}${qs ? `?${qs}` : ''}`, targetOrigin);

      const proxyReq = http.request(
        {
          hostname: targetUrl.hostname,
          port: Number(targetUrl.port || 80),
          path: `${targetUrl.pathname}${targetUrl.search}`,
          method: req.method || 'GET',
          headers: {
            Accept: req.headers.accept || '*/*',
          },
        },
        (proxyRes) => {
          const headers = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': '*',
          };
          const ct = proxyRes.headers['content-type'];
          if (ct) headers['Content-Type'] = ct;
          if (proxyRes.headers['cache-control']) headers['Cache-Control'] = proxyRes.headers['cache-control'];
          if (ct && String(ct).includes('text/event-stream')) {
            headers['Cache-Control'] = 'no-cache';
            headers.Connection = 'keep-alive';
            headers['X-Accel-Buffering'] = 'no';
          }
          res.writeHead(proxyRes.statusCode || 200, headers);
          if (typeof res.flushHeaders === 'function') res.flushHeaders();
          proxyRes.pipe(res);
        },
      );

      proxyReq.on('error', () => {
        if (!res.headersSent) {
          sendJson(res, 502, { ok: false, error: '无法连接本地洛雪音乐开放 API' });
        } else {
          res.end();
        }
      });

      const cleanupUpstream = () => {
        if (!proxyReq.destroyed) {
          proxyReq.destroy();
        }
      };
      req.on('close', cleanupUpstream);
      res.on('close', cleanupUpstream);
      proxyReq.end();
      return;
    }

    // Static file hosting inside absRoot
    let relPath = pathname === '/' ? '/index.html' : pathname;
    try {
      relPath = decodeURIComponent(relPath);
    } catch (_) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const stripped = relPath.replace(/^[/\\]+/, '');
    const resolved = path.resolve(absRoot, stripped);
    if (resolved !== absRoot && !resolved.startsWith(absRoot + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    serveFileWithRange(req, res, resolved);
  });
}

export function startBridgeServer({
  rootDir,
  musicDir = null,
  defaultTarget = 'http://127.0.0.1:23330',
  port = 38230,
  host = '127.0.0.1',
  fallbackRandomPort = true,
} = {}) {
  const server = createBridgeServer({ rootDir, musicDir, defaultTarget });
  return new Promise((resolve, reject) => {
    let triedRandom = false;
    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE' && fallbackRandomPort && !triedRandom && port !== 0) {
        triedRandom = true;
        server.listen(0, host);
        return;
      }
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      const addr = server.address();
      const actualPort = addr && typeof addr === 'object' ? addr.port : port;
      resolve({
        server,
        port: actualPort,
        host,
        url: `http://${host}:${actualPort}/`,
      });
    };
    server.on('error', onError);
    server.on('listening', onListening);
    server.listen(port, host);
  });
}

const isMainEntry = Boolean(
  typeof import.meta !== 'undefined' &&
  import.meta.url &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url)),
);

if (isMainEntry) {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = path.resolve(__dirname, '..');
  const port = Number(process.env.PORT || 38230);
  const server = createBridgeServer({ rootDir });

  server.listen(port, '127.0.0.1', () => {
    const gameUrl = `http://127.0.0.1:${port}/`;
    console.log('====================================================');
    console.log('  LUMINA 3D × 全网搜歌 (musicdl) & 洛雪联动本地服务已启动');
    console.log(`  游戏访问地址: ${gameUrl}`);
    console.log('  游玩期间请保持此窗口开启，可在游戏内直接使用「全网搜歌」与洛雪联动');
    console.log('====================================================');

    if (process.argv.includes('--open')) {
      if (process.platform === 'win32') {
        execFile('cmd.exe', ['/c', 'start', '', gameUrl], () => { /* ignore launch errors */ });
      }
    }
  });
}
