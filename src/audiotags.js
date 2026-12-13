import { toSimplifiedChinese } from './zhconv.js';

const MAX_TAG_READ_BYTES = 4 * 1024 * 1024;
const INITIAL_HEAD_BYTES = 256 * 1024;

function toUint8(input) {
  if (!input) return new Uint8Array(0);
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return new Uint8Array(0);
}

function readUint32BE(b, off) {
  return (
    ((b[off] << 24) >>> 0) |
    (b[off + 1] << 16) |
    (b[off + 2] << 8) |
    b[off + 3]
  ) >>> 0;
}

function readUint24BE(b, off) {
  return (b[off] << 16) | (b[off + 1] << 8) | b[off + 2];
}

function readUint32LE(b, off) {
  return (
    b[off] |
    (b[off + 1] << 8) |
    (b[off + 2] << 16) |
    ((b[off + 3] << 24) >>> 0)
  ) >>> 0;
}

function readSynchsafe32(b, off) {
  return (
    ((b[off] & 0x7f) << 21) |
    ((b[off + 1] & 0x7f) << 14) |
    ((b[off + 2] & 0x7f) << 7) |
    (b[off + 3] & 0x7f)
  );
}

function isSynchsafeBytes(b, off) {
  return (b[off] & 0x80) === 0 && (b[off + 1] & 0x80) === 0 && (b[off + 2] & 0x80) === 0 && (b[off + 3] & 0x80) === 0;
}

function asciiAt(b, off, len) {
  if (off < 0 || off + len > b.length) return '';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(b[off + i]);
  }
  return out;
}

function trimTrailingNulls(bytes) {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  return bytes.subarray(0, end);
}

function tryDecode(encoding, bytes, opts = undefined) {
  try {
    return new TextDecoder(encoding, opts).decode(bytes);
  } catch (_) {
    return null;
  }
}

/**
 * Decode tag text robustly across UTF-8, UTF-16 LE/BE, GBK/GB18030, and ISO-8859-1.
 */
export function decodeSmartText(rawBytes, mode = 'auto') {
  const bytes = toUint8(rawBytes);
  if (bytes.length === 0) return '';

  if (mode === 'utf8') {
    const t = tryDecode('utf-8', trimTrailingNulls(bytes));
    return (t || '').replace(/\0/g, '').trim();
  }

  if (mode === 'utf16be') {
    const trimmed = bytes.length % 2 === 1 ? bytes.subarray(0, bytes.length - 1) : bytes;
    const t = tryDecode('utf-16be', trimmed);
    if (t !== null) return t.replace(/^\uFEFF/, '').replace(/\0/g, '').trim();
    return '';
  }

  if (mode === 'utf16') {
    let sub = bytes;
    let enc = 'utf-16le';
    if (sub.length >= 2) {
      if (sub[0] === 0xfe && sub[1] === 0xff) {
        enc = 'utf-16be';
        sub = sub.subarray(2);
      } else if (sub[0] === 0xff && sub[1] === 0xfe) {
        enc = 'utf-16le';
        sub = sub.subarray(2);
      }
    }
    if (sub.length % 2 === 1) sub = sub.subarray(0, sub.length - 1);
    const t = tryDecode(enc, sub);
    if (t !== null) return t.replace(/^\uFEFF/, '').replace(/\0/g, '').trim();
    return '';
  }

  const trimmed = trimTrailingNulls(bytes);
  if (trimmed.length === 0) return '';

  let pureAscii = true;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] >= 0x80) {
      pureAscii = false;
      break;
    }
  }
  if (pureAscii) {
    return (tryDecode('utf-8', trimmed) || '').replace(/\0/g, '').trim();
  }

  const utf8Fatal = tryDecode('utf-8', trimmed, { fatal: true });
  if (utf8Fatal !== null) {
    return utf8Fatal.replace(/\0/g, '').trim();
  }

  const gb = tryDecode('gb18030', trimmed);
  if (gb !== null && !gb.includes('\uFFFD')) {
    return gb.replace(/\0/g, '').trim();
  }

  const latin = tryDecode('iso-8859-1', trimmed) || tryDecode('utf-8', trimmed) || '';
  return latin.replace(/\0/g, '').trim();
}

function encByteToMode(encByte) {
  if (encByte === 1) return 'utf16';
  if (encByte === 2) return 'utf16be';
  if (encByte === 3) return 'utf8';
  return 'auto';
}

function splitEncodedSegments(bytes, mode) {
  if (mode === 'utf16' || mode === 'utf16be') {
    const parts = [];
    let start = 0;
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) {
        const s = decodeSmartText(bytes.subarray(start, i), mode);
        if (s) parts.push(s);
        start = i + 2;
      }
    }
    if (start < bytes.length) {
      const s = decodeSmartText(bytes.subarray(start), mode);
      if (s) parts.push(s);
    }
    return parts;
  }

  const parts = [];
  let start = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0) {
      const s = decodeSmartText(bytes.subarray(start, i), mode);
      if (s) parts.push(s);
      start = i + 1;
    }
  }
  if (start < bytes.length) {
    const s = decodeSmartText(bytes.subarray(start), mode);
    if (s) parts.push(s);
  }
  return parts;
}

function findNullTerminator(bytes, start, isTwoByte) {
  if (isTwoByte) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) return { end: i, next: i + 2 };
    }
    return { end: bytes.length, next: bytes.length };
  }
  for (let i = start; i < bytes.length; i++) {
    if (bytes[i] === 0) return { end: i, next: i + 1 };
  }
  return { end: bytes.length, next: bytes.length };
}

function removeId3Unsync(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i++;
    }
  }
  return new Uint8Array(out);
}

function isValidFrameId(bytes, off) {
  if (off + 4 > bytes.length) return false;
  if (bytes[off] === 0 && bytes[off + 1] === 0 && bytes[off + 2] === 0 && bytes[off + 3] === 0) return true;
  for (let i = 0; i < 4; i++) {
    const c = bytes[off + i];
    const isUpper = c >= 65 && c <= 90;
    const isDigit = c >= 48 && c <= 57;
    if (!isUpper && !isDigit) return false;
  }
  return true;
}

function formatMsToLrc(ms) {
  const safe = Math.max(0, Math.round(Number(ms || 0)));
  const totalSec = Math.floor(safe / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const cs = Math.floor((safe % 1000) / 10);
  return `[${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}

function pickPreferredLyrics(current, candidate) {
  const cand = String(candidate || '').trim();
  if (!cand) return current || '';
  const cur = String(current || '').trim();
  if (!cur) return cand;
  const curSynced = /\[\d{1,3}:\d{2}/.test(cur);
  const candSynced = /\[\d{1,3}:\d{2}/.test(cand);
  if (!curSynced && candSynced) return cand;
  return cur;
}

function parseId3v2(bytes) {
  const res = { title: '', artist: '', album: '', lyrics: '', coverBytes: null, coverMime: '', coverPriority: 99 };
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return res;
  }

  const verMajor = bytes[3];
  const flags = bytes[5];
  if (verMajor < 2 || verMajor > 4) return res;

  const tagSize = readSynchsafe32(bytes, 6);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);
  let pos = 10;

  if (verMajor >= 3 && (flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
    const extSize = verMajor === 4 ? readSynchsafe32(bytes, pos) : (readUint32BE(bytes, pos) + 4);
    if (extSize > 0 && pos + extSize <= tagEnd) {
      pos += extSize;
    }
  }

  const headerLen = verMajor === 2 ? 6 : 10;
  let guard = 0;

  while (pos + headerLen <= tagEnd && guard < 2048) {
    guard++;
    if (bytes[pos] === 0) break;

    let frameId = '';
    let frameSize = 0;
    let frameFlags = 0;

    if (verMajor === 2) {
      frameId = asciiAt(bytes, pos, 3);
      if (!/^[A-Z0-9]{3}$/.test(frameId)) break;
      frameSize = readUint24BE(bytes, pos + 3);
    } else {
      frameId = asciiAt(bytes, pos, 4);
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
      if (verMajor === 4) {
        const ssSize = readSynchsafe32(bytes, pos + 4);
        const u32Size = readUint32BE(bytes, pos + 4);
        if (!isSynchsafeBytes(bytes, pos + 4)) {
          frameSize = u32Size;
        } else if (
          ssSize !== u32Size &&
          pos + 10 + ssSize < tagEnd &&
          !isValidFrameId(bytes, pos + 10 + ssSize) &&
          (pos + 10 + u32Size === tagEnd || isValidFrameId(bytes, pos + 10 + u32Size))
        ) {
          frameSize = u32Size;
        } else {
          frameSize = ssSize;
        }
      } else {
        frameSize = readUint32BE(bytes, pos + 4);
      }
      frameFlags = (bytes[pos + 8] << 8) | bytes[pos + 9];
    }

    if (frameSize <= 0) break;
    const dataStart = pos + headerLen;
    const dataEnd = Math.min(tagEnd, dataStart + frameSize);
    pos += headerLen + frameSize;
    if (dataStart >= dataEnd) continue;

    let payload = bytes.subarray(dataStart, dataEnd);
    if (verMajor === 4) {
      if ((frameFlags & 0x02) !== 0) {
        payload = removeId3Unsync(payload);
      }
      if ((frameFlags & 0x01) !== 0 && payload.length > 4) {
        payload = payload.subarray(4);
      }
    }
    if (payload.length === 0) continue;

    if (frameId === 'TIT2' || frameId === 'TT2') {
      const mode = encByteToMode(payload[0]);
      const parts = splitEncodedSegments(payload.subarray(1), mode);
      if (parts.length > 0 && !res.title) res.title = parts[0];
    } else if (frameId === 'TPE1' || frameId === 'TP1') {
      const mode = encByteToMode(payload[0]);
      const parts = splitEncodedSegments(payload.subarray(1), mode);
      if (parts.length > 0 && !res.artist) res.artist = parts.join(' / ');
    } else if (frameId === 'TPE2' || frameId === 'TP2') {
      if (!res.artist) {
        const mode = encByteToMode(payload[0]);
        const parts = splitEncodedSegments(payload.subarray(1), mode);
        if (parts.length > 0) res.artist = parts.join(' / ');
      }
    } else if (frameId === 'TALB' || frameId === 'TAL') {
      const mode = encByteToMode(payload[0]);
      const parts = splitEncodedSegments(payload.subarray(1), mode);
      if (parts.length > 0 && !res.album) res.album = parts[0];
    } else if ((frameId === 'USLT' || frameId === 'ULT') && payload.length > 4) {
      const mode = encByteToMode(payload[0]);
      const twoByte = mode === 'utf16' || mode === 'utf16be';
      const descTerm = findNullTerminator(payload, 4, twoByte);
      const lyr = decodeSmartText(payload.subarray(descTerm.next), mode);
      res.lyrics = pickPreferredLyrics(res.lyrics, lyr);
    } else if (frameId === 'TXXX' && payload.length > 2) {
      const mode = encByteToMode(payload[0]);
      const twoByte = mode === 'utf16' || mode === 'utf16be';
      const descTerm = findNullTerminator(payload, 1, twoByte);
      const desc = decodeSmartText(payload.subarray(1, descTerm.end), mode).toUpperCase().replace(/\s+/g, '');
      if (desc === 'LYRICS' || desc === 'LYRIC' || desc === 'UNSYNCEDLYRICS' || desc === 'SYNCEDLYRICS') {
        const val = decodeSmartText(payload.subarray(descTerm.next), mode);
        res.lyrics = pickPreferredLyrics(res.lyrics, val);
      }
    } else if (frameId === 'SYLT' && payload.length > 7) {
      const mode = encByteToMode(payload[0]);
      const twoByte = mode === 'utf16' || mode === 'utf16be';
      const tsFormat = payload[4];
      const descTerm = findNullTerminator(payload, 6, twoByte);
      let sPos = descTerm.next;
      const lines = [];
      let sGuard = 0;
      while (sPos < payload.length && sGuard < 2000) {
        sGuard++;
        const txtTerm = findNullTerminator(payload, sPos, twoByte);
        if (txtTerm.next + 4 > payload.length) break;
        const txt = decodeSmartText(payload.subarray(sPos, txtTerm.end), mode).replace(/\r?\n/g, ' ').trim();
        const tsVal = readUint32BE(payload, txtTerm.next);
        sPos = txtTerm.next + 4;
        if (txt) {
          lines.push(tsFormat === 2 ? `${formatMsToLrc(tsVal)}${txt}` : txt);
        }
      }
      if (lines.length > 0) {
        res.lyrics = pickPreferredLyrics(res.lyrics, lines.join('\n'));
      }
    } else if ((frameId === 'APIC' || frameId === 'PIC') && payload.length > 6) {
      const mode = encByteToMode(payload[0]);
      const twoByte = mode === 'utf16' || mode === 'utf16be';
      let mime = 'image/jpeg';
      let picType = 0;
      let cursor = 1;
      if (frameId === 'PIC') {
        const fmt = asciiAt(payload, 1, 3).toUpperCase();
        mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
        cursor = 4;
      } else {
        const mimeTerm = findNullTerminator(payload, 1, false);
        const rawMime = decodeSmartText(payload.subarray(1, mimeTerm.end), 'utf8').toLowerCase();
        if (rawMime.includes('png')) mime = 'image/png';
        else if (rawMime.includes('webp')) mime = 'image/webp';
        cursor = mimeTerm.next;
      }
      if (cursor < payload.length) {
        picType = payload[cursor];
        cursor++;
        const descTerm = findNullTerminator(payload, cursor, twoByte);
        const imgSlice = payload.subarray(descTerm.next);
        const pri = picType === 3 ? 0 : 1;
        if (imgSlice.length > 32 && pri < res.coverPriority) {
          res.coverBytes = imgSlice;
          res.coverMime = mime;
          res.coverPriority = pri;
        }
      }
    }
  }

  return res;
}

function parseId3v1(tailBytes) {
  const res = { title: '', artist: '', album: '' };
  if (!tailBytes || tailBytes.length < 128) return res;
  const tag = tailBytes.subarray(tailBytes.length - 128);
  if (tag[0] !== 0x54 || tag[1] !== 0x41 || tag[2] !== 0x47) return res;
  res.title = decodeSmartText(tag.subarray(3, 33), 'auto');
  res.artist = decodeSmartText(tag.subarray(33, 63), 'auto');
  res.album = decodeSmartText(tag.subarray(63, 93), 'auto');
  return res;
}

function parseVorbisCommentBlock(bytes, out) {
  if (bytes.length < 8) return;
  let pos = 0;
  const vendorLen = readUint32LE(bytes, pos);
  pos += 4;
  if (vendorLen > bytes.length - pos) return;
  pos += vendorLen;
  if (pos + 4 > bytes.length) return;
  const commentCount = Math.min(256, readUint32LE(bytes, pos));
  pos += 4;

  const artists = [];
  let albumArtist = '';

  for (let i = 0; i < commentCount && pos + 4 <= bytes.length; i++) {
    const len = readUint32LE(bytes, pos);
    pos += 4;
    if (len === 0) continue;
    if (len > bytes.length - pos) break;
    const entry = decodeSmartText(bytes.subarray(pos, pos + len), 'utf8');
    pos += len;
    const eq = entry.indexOf('=');
    if (eq <= 0) continue;
    const key = entry.slice(0, eq).trim().toUpperCase();
    const val = entry.slice(eq + 1).trim();
    if (!val) continue;

    if (key === 'TITLE' && !out.title) out.title = val;
    else if (key === 'ARTIST') artists.push(val);
    else if (key === 'ALBUMARTIST' && !albumArtist) albumArtist = val;
    else if (key === 'ALBUM' && !out.album) out.album = val;
    else if (key === 'SYNCEDLYRICS' || key === 'LYRICS' || key === 'UNSYNCEDLYRICS' || key === 'LYRIC') {
      out.lyrics = pickPreferredLyrics(out.lyrics, val);
    }
  }

  if (!out.artist) {
    if (artists.length > 0) out.artist = artists.join(' / ');
    else if (albumArtist) out.artist = albumArtist;
  }
}

function parseFlac(bytes) {
  const res = { title: '', artist: '', album: '', lyrics: '', coverBytes: null, coverMime: '', coverPriority: 99 };
  if (bytes.length < 8 || asciiAt(bytes, 0, 4) !== 'fLaC') return res;

  let pos = 4;
  let guard = 0;
  while (pos + 4 <= bytes.length && guard < 128) {
    guard++;
    const headerByte = bytes[pos];
    const isLast = (headerByte & 0x80) !== 0;
    const blockType = headerByte & 0x7f;
    const blockLen = readUint24BE(bytes, pos + 1);
    pos += 4;
    if (blockLen < 0 || pos + blockLen > bytes.length) break;

    const block = bytes.subarray(pos, pos + blockLen);
    pos += blockLen;

    if (blockType === 4) {
      parseVorbisCommentBlock(block, res);
    } else if (blockType === 6 && block.length > 32) {
      let cPos = 0;
      const picType = readUint32BE(block, cPos);
      cPos += 4;
      const mimeLen = readUint32BE(block, cPos);
      cPos += 4;
      if (cPos + mimeLen + 4 <= block.length) {
        const mime = decodeSmartText(block.subarray(cPos, cPos + mimeLen), 'utf8').toLowerCase() || 'image/jpeg';
        cPos += mimeLen;
        const descLen = readUint32BE(block, cPos);
        cPos += 4 + descLen + 16;
        if (cPos + 4 <= block.length) {
          const dataLen = readUint32BE(block, cPos);
          cPos += 4;
          if (dataLen > 32 && cPos + dataLen <= block.length) {
            const pri = picType === 3 ? 0 : 1;
            if (pri < res.coverPriority) {
              res.coverBytes = block.subarray(cPos, cPos + dataLen);
              res.coverMime = mime;
              res.coverPriority = pri;
            }
          }
        }
      }
    }

    if (isLast) break;
  }
  return res;
}

function readMp4BoxHeader(bytes, pos, end) {
  if (pos + 8 > end) return null;
  let size = readUint32BE(bytes, pos);
  const type = asciiAt(bytes, pos + 4, 4);
  let hdrLen = 8;
  if (size === 1 && pos + 16 <= end) {
    const hi = readUint32BE(bytes, pos + 8);
    const lo = readUint32BE(bytes, pos + 12);
    size = hi * 0x100000000 + lo;
    hdrLen = 16;
  } else if (size === 0) {
    size = end - pos;
  }
  if (!Number.isFinite(size) || size < hdrLen) return null;
  const boxEnd = Math.min(end, pos + size);
  return { type, start: pos + hdrLen, end: boxEnd, next: pos + size };
}

function parseMp4Ilst(bytes, ilstStart, ilstEnd, res) {
  let pos = ilstStart;
  let guard = 0;
  while (pos + 8 <= ilstEnd && guard < 256) {
    guard++;
    const item = readMp4BoxHeader(bytes, pos, ilstEnd);
    if (!item) break;
    pos = item.next;

    let dPos = item.start;
    let dGuard = 0;
    while (dPos + 8 <= item.end && dGuard < 16) {
      dGuard++;
      const child = readMp4BoxHeader(bytes, dPos, item.end);
      if (!child) break;
      dPos = child.next;
      if (child.type !== 'data' || child.start + 8 > child.end) continue;

      const dataType = readUint32BE(bytes, child.start);
      const valBytes = bytes.subarray(child.start + 8, child.end);
      if (valBytes.length === 0) continue;

      if (item.type === 'covr') {
        const mime = dataType === 14 ? 'image/png' : 'image/jpeg';
        if (valBytes.length > 32 && !res.coverBytes) {
          res.coverBytes = valBytes;
          res.coverMime = mime;
        }
        continue;
      }

      const mode = dataType === 2 ? 'utf16be' : 'utf8';
      const txt = decodeSmartText(valBytes, mode);
      if (!txt) continue;

      if (item.type === '\xA9nam' && !res.title) res.title = txt;
      else if (item.type === '\xA9ART' && !res.artist) res.artist = txt;
      else if (item.type === 'aART' && !res.artist) res.artist = txt;
      else if (item.type === '\xA9alb' && !res.album) res.album = txt;
      else if (item.type === '\xA9lyr' && !res.lyrics) res.lyrics = txt;
    }
  }
}

function scanMp4Container(bytes, start, end, res, depth = 0) {
  if (depth > 5) return;
  let pos = start;
  let guard = 0;
  while (pos + 8 <= end && guard < 256) {
    guard++;
    const box = readMp4BoxHeader(bytes, pos, end);
    if (!box) break;
    pos = box.next;

    if (box.type === 'moov' || box.type === 'udta') {
      scanMp4Container(bytes, box.start, box.end, res, depth + 1);
    } else if (box.type === 'meta') {
      // ISO BMFF meta box starts with 4-byte fullbox version/flags before children
      if (box.start + 12 <= box.end) {
        scanMp4Container(bytes, box.start + 4, box.end, res, depth + 1);
      }
    } else if (box.type === 'ilst') {
      parseMp4Ilst(bytes, box.start, box.end, res);
    }
  }
}

function parseMp4(bytes) {
  const res = { title: '', artist: '', album: '', lyrics: '', coverBytes: null, coverMime: '' };
  if (bytes.length < 16 || asciiAt(bytes, 4, 4) !== 'ftyp') return res;
  scanMp4Container(bytes, 0, bytes.length, res, 0);
  return res;
}

function parseOggVorbisComment(bytes) {
  const res = { title: '', artist: '', album: '', lyrics: '', coverBytes: null, coverMime: '' };
  if (bytes.length < 36 || asciiAt(bytes, 0, 4) !== 'OggS') return res;
  const limit = Math.min(bytes.length, 65536);

  for (let i = 0; i + 8 < limit; i++) {
    if (
      bytes[i] === 0x03 &&
      bytes[i + 1] === 0x76 &&
      bytes[i + 2] === 0x6f &&
      bytes[i + 3] === 0x72 &&
      bytes[i + 4] === 0x62 &&
      bytes[i + 5] === 0x69 &&
      bytes[i + 6] === 0x73
    ) {
      parseVorbisCommentBlock(bytes.subarray(i + 7), res);
      return res;
    }
    if (
      bytes[i] === 0x4f &&
      bytes[i + 1] === 0x70 &&
      bytes[i + 2] === 0x75 &&
      bytes[i + 3] === 0x73 &&
      bytes[i + 4] === 0x54 &&
      bytes[i + 5] === 0x61 &&
      bytes[i + 6] === 0x67 &&
      bytes[i + 7] === 0x73
    ) {
      parseVorbisCommentBlock(bytes.subarray(i + 8), res);
      return res;
    }
  }
  return res;
}

/**
 * Parse embedded metadata tags from header and optional tail byte buffers.
 */
export function parseAudioTagsFromBuffers(headInput, tailInput = null) {
  const head = toUint8(headInput);
  const tail = tailInput ? toUint8(tailInput) : null;
  let res = { title: '', artist: '', album: '', lyrics: '', coverBytes: null, coverMime: '' };

  if (head.length >= 10 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    res = parseId3v2(head);
  } else if (head.length >= 8 && asciiAt(head, 0, 4) === 'fLaC') {
    res = parseFlac(head);
  } else if (head.length >= 16 && asciiAt(head, 4, 4) === 'ftyp') {
    res = parseMp4(head);
  } else if (head.length >= 36 && asciiAt(head, 0, 4) === 'OggS') {
    res = parseOggVorbisComment(head);
  }

  if (!res.title || !res.artist) {
    const v1 = parseId3v1(tail && tail.length >= 128 ? tail : head);
    if (!res.title && v1.title) res.title = v1.title;
    if (!res.artist && v1.artist) res.artist = v1.artist;
    if (!res.album && v1.album) res.album = v1.album;
  }

  return {
    title: toSimplifiedChinese(String(res.title || '').replace(/^[《〈]+|[》〉]+$/g, '').trim()),
    artist: toSimplifiedChinese(String(res.artist || '').trim()),
    album: toSimplifiedChinese(String(res.album || '').trim()),
    lyrics: res.lyrics ? toSimplifiedChinese(String(res.lyrics).replace(/\r\n/g, '\n').trim()) : '',
    coverBytes: res.coverBytes || null,
    coverMime: res.coverMime || '',
  };
}

function hasFlacEndMarker(bytes) {
  if (bytes.length < 8 || asciiAt(bytes, 0, 4) !== 'fLaC') return true;
  let pos = 4;
  let guard = 0;
  while (pos + 4 <= bytes.length && guard < 128) {
    guard++;
    const isLast = (bytes[pos] & 0x80) !== 0;
    const len = readUint24BE(bytes, pos + 1);
    pos += 4 + len;
    if (isLast) return pos <= bytes.length;
  }
  return false;
}

async function readBlobRange(file, start, end) {
  const ab = await file.slice(start, end).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Compute how many header bytes to inspect given an initial ID3/FLAC prefix.
 */
export function getTagHeaderReadTarget(headBytes, fileSize) {
  const head = toUint8(headBytes);
  const total = Math.max(0, Number(fileSize || 0));
  if (head.length >= 10 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    const needed = 10 + readSynchsafe32(head, 6);
    if (needed > head.length) {
      return Math.min(total, Math.min(needed, MAX_TAG_READ_BYTES));
    }
  } else if (head.length >= 8 && asciiAt(head, 0, 4) === 'fLaC' && !hasFlacEndMarker(head)) {
    return Math.min(total, MAX_TAG_READ_BYTES);
  }
  return head.length;
}

/**
 * Safely read embedded metadata tags (title, artist, lyrics, coverBlob) from a browser File/Blob.
 */
export async function readAudioFileTags(file) {
  const empty = { title: '', artist: '', album: '', lyrics: '', coverBlob: null };
  if (!file || typeof file.slice !== 'function' || !file.size) {
    return empty;
  }

  try {
    let head = await readBlobRange(file, 0, Math.min(file.size, INITIAL_HEAD_BYTES));
    const targetLen = getTagHeaderReadTarget(head, file.size);
    if (targetLen > head.length) {
      head = await readBlobRange(file, 0, targetLen);
    }

    // For MP4/M4A where moov box is located at the end of the file after mdat
    let moovHead = null;
    if (head.length >= 16 && asciiAt(head, 4, 4) === 'ftyp') {
      const quickMp4 = parseMp4(head);
      if (!quickMp4.title && !quickMp4.artist && file.size > head.length) {
        let off = 0;
        let hops = 0;
        while (off + 8 <= file.size && hops < 32) {
          hops++;
          const hdr = await readBlobRange(file, off, Math.min(file.size, off + 16));
          if (hdr.length < 8) break;
          let size = readUint32BE(hdr, 0);
          const type = asciiAt(hdr, 4, 4);
          let hdrLen = 8;
          if (size === 1 && hdr.length >= 16) {
            size = readUint32BE(hdr, 8) * 0x100000000 + readUint32BE(hdr, 12);
            hdrLen = 16;
          } else if (size === 0) {
            size = file.size - off;
          }
          if (!Number.isFinite(size) || size < hdrLen) break;
          if (type === 'moov') {
            moovHead = await readBlobRange(file, off, Math.min(file.size, off + Math.min(size, MAX_TAG_READ_BYTES)));
            break;
          }
          off += size;
        }
      }
    }

    let parsed = parseAudioTagsFromBuffers(head, null);
    if (moovHead) {
      const mp4Res = parseMp4(moovHead);
      if (!parsed.title && mp4Res.title) parsed.title = toSimplifiedChinese(mp4Res.title.replace(/^[《〈]+|[》〉]+$/g, '').trim());
      if (!parsed.artist && mp4Res.artist) parsed.artist = toSimplifiedChinese(mp4Res.artist.trim());
      if (!parsed.album && mp4Res.album) parsed.album = toSimplifiedChinese(mp4Res.album.trim());
      if (!parsed.lyrics && mp4Res.lyrics) parsed.lyrics = toSimplifiedChinese(mp4Res.lyrics.replace(/\r\n/g, '\n').trim());
      if (!parsed.coverBytes && mp4Res.coverBytes) {
        parsed.coverBytes = mp4Res.coverBytes;
        parsed.coverMime = mp4Res.coverMime || 'image/jpeg';
      }
    }

    if ((!parsed.title || !parsed.artist) && file.size >= 128) {
      const tail = await readBlobRange(file, file.size - 128, file.size);
      const tailParsed = parseAudioTagsFromBuffers(new Uint8Array(0), tail);
      if (!parsed.title && tailParsed.title) parsed.title = tailParsed.title;
      if (!parsed.artist && tailParsed.artist) parsed.artist = tailParsed.artist;
      if (!parsed.album && tailParsed.album) parsed.album = tailParsed.album;
    }

    const coverBlob = parsed.coverBytes && parsed.coverBytes.length > 32 && typeof Blob === 'function'
      ? new Blob([parsed.coverBytes], { type: parsed.coverMime || 'image/jpeg' })
      : null;

    return {
      title: parsed.title || '',
      artist: parsed.artist || '',
      album: parsed.album || '',
      lyrics: parsed.lyrics || '',
      coverBlob,
    };
  } catch (_) {
    return empty;
  }
}
