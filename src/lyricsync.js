import { toSimplifiedChinese } from './zhconv.js';

function parseTimestampMatch(m) {
  const min = parseInt(m[1], 10) || 0;
  const sec = parseInt(m[2], 10) || 0;
  const fracStr = m[3] || '0';
  const denom = fracStr.length === 3 ? 1000 : (fracStr.length === 1 ? 10 : 100);
  const frac = (parseInt(fracStr, 10) || 0) / denom;
  return min * 60 + sec + frac;
}

/**
 * Parse standard LRC ([mm:ss] / [mm:ss.xx]), enhanced word-timed LRC (<mm:ss.xx>),
 * [offset:ms], or untimed multi-line lyrics, normalizing all text to Simplified Chinese.
 */
export function parseLyrics(rawText) {
  const linesRaw = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const timed = [];
  const untimed = [];
  const lineTagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const wordTagRe = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
  const offsetRe = /^\[offset:\s*([+-]?\d+)\]/i;
  const metaRe = /^\[(ti|ar|al|by|offset|re|ve|length):/i;
  let offsetSec = 0;
  let isEnhanced = false;

  for (const raw of linesRaw) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const offMatch = trimmed.match(offsetRe);
    if (offMatch) {
      offsetSec = (parseInt(offMatch[1], 10) || 0) / 1000;
      continue;
    }
    if (metaRe.test(trimmed)) continue;

    lineTagRe.lastIndex = 0;
    const matches = [...trimmed.matchAll(lineTagRe)];
    if (matches.length > 0) {
      const bodyRaw = trimmed.replace(lineTagRe, '').trim();
      if (!bodyRaw) continue;

      wordTagRe.lastIndex = 0;
      const wordMatches = [...bodyRaw.matchAll(wordTagRe)];
      const cleanText = toSimplifiedChinese(bodyRaw.replace(wordTagRe, '').trim());
      if (!cleanText) continue;

      let wordsTemplate = null;
      if (wordMatches.length > 0 && matches.length === 1) {
        isEnhanced = true;
        wordsTemplate = [];
        for (let i = 0; i < wordMatches.length; i++) {
          const wm = wordMatches[i];
          const wStart = parseTimestampMatch(wm);
          const sliceStart = wm.index + wm[0].length;
          const sliceEnd = i + 1 < wordMatches.length ? wordMatches[i + 1].index : bodyRaw.length;
          const segText = toSimplifiedChinese(bodyRaw.slice(sliceStart, sliceEnd));
          if (segText) {
            wordsTemplate.push({ time: wStart, endTime: wStart + 0.35, text: segText });
          }
        }
        if (wordsTemplate.length === 0) wordsTemplate = null;
      }

      for (const m of matches) {
        const lineTime = parseTimestampMatch(m);
        const entry = { time: lineTime, endTime: lineTime + 4.5, text: cleanText };
        if (wordsTemplate) {
          entry.words = wordsTemplate.map((w) => ({ ...w }));
        }
        timed.push(entry);
      }
    } else {
      const plain = toSimplifiedChinese(trimmed.replace(wordTagRe, '').trim());
      if (plain) untimed.push(plain);
    }
  }

  if (timed.length > 0) {
    timed.sort((a, b) => a.time - b.time);
    const deduped = [];
    for (const item of timed) {
      const prev = deduped[deduped.length - 1];
      if (prev && Math.abs(prev.time - item.time) < 0.01 && prev.text === item.text) {
        if (!prev.words && item.words) prev.words = item.words;
        continue;
      }
      deduped.push(item);
    }
    for (let i = 0; i < deduped.length; i++) {
      const cur = deduped[i];
      const next = deduped[i + 1];
      const nextTime = next && next.time > cur.time + 0.15 ? next.time : cur.time + 4.5;
      cur.endTime = Math.min(cur.time + 12.0, nextTime);
      if (cur.words && cur.words.length > 0) {
        for (let j = 0; j < cur.words.length; j++) {
          const nw = cur.words[j + 1];
          const wEnd = nw && nw.time > cur.words[j].time ? nw.time : cur.endTime;
          cur.words[j].endTime = Math.max(cur.words[j].time + 0.08, wEnd);
        }
      }
    }
    return { isTimed: true, isEnhanced, lines: deduped, offsetSec };
  }

  return {
    isTimed: false,
    isEnhanced: false,
    lines: untimed.map((text, i) => ({ time: i * 3.4, endTime: (i + 1) * 3.4, text })),
    offsetSec: 0,
  };
}

/**
 * Binary-search synced lyric line index and compute smooth line/word progress [0..1].
 */
export function findLyricState(parsed, syncTime) {
  if (!parsed || !parsed.lines || parsed.lines.length === 0) {
    return {
      idx: -1,
      prev: '',
      curr: '',
      next: '',
      lineProgress: 0,
      isTimed: false,
      isEnhanced: false,
      total: 0,
    };
  }

  const lines = parsed.lines;
  const total = lines.length;
  const safeSync = Math.max(0, Number(syncTime) || 0);

  let idx = -1;
  let lineProgress = 0;

  if (parsed.isTimed) {
    let lo = 0;
    let hi = total - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].time <= safeSync) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (idx >= 0) {
      const line = lines[idx];
      if (line.words && line.words.length > 0) {
        const totalChars = line.words.reduce((acc, w) => acc + Math.max(1, w.text.length), 0);
        let doneChars = 0;
        for (const w of line.words) {
          const wLen = Math.max(1, w.text.length);
          if (safeSync >= w.endTime) {
            doneChars += wLen;
          } else if (safeSync > w.time) {
            const frac = (safeSync - w.time) / Math.max(0.08, w.endTime - w.time);
            doneChars += wLen * Math.max(0, Math.min(1, frac));
            break;
          } else {
            break;
          }
        }
        lineProgress = totalChars > 0 ? Math.max(0, Math.min(1, doneChars / totalChars)) : 0;
      } else {
        const dur = Math.max(0.35, (line.endTime || line.time + 4.5) - line.time);
        lineProgress = Math.max(0, Math.min(1, (safeSync - line.time) / dur));
      }
    }
  } else {
    const lineDur = 3.4;
    const cycle = total * lineDur;
    idx = Math.floor((safeSync % cycle) / lineDur);
    lineProgress = 0;
  }

  const prev = idx > 0 ? lines[idx - 1].text : '';
  const curr = idx >= 0 ? lines[idx].text : '';
  const next = idx + 1 < total ? lines[idx + 1].text : (idx === -1 && lines[0] ? lines[0].text : '');

  return {
    idx,
    prev,
    curr,
    next,
    lineProgress,
    isTimed: Boolean(parsed.isTimed),
    isEnhanced: Boolean(parsed.isEnhanced),
    total,
  };
}

/** Detect earliest repeated chorus start time (in seconds) within [22s..115s], or null. */
export function detectChorusStartOffset(parsed) {
  if (!parsed || !parsed.isTimed || !parsed.lines || parsed.lines.length < 4) return null;
  const lines = parsed.lines;
  const maxTime = lines[lines.length - 1].time;
  if (maxTime <= 42) return null;

  const normLine = (s) => String(s || '').replace(/[\s,.!?;:'"()（）《》〈〉「」\-~·，。！？、：；…]/g, '').toLowerCase();
  const norms = lines.map((l) => normLine(l.text));

  let bestIdx = -1;
  let bestScore = -1;
  for (let i = 0; i < lines.length - 1; i++) {
    const t = lines[i].time;
    if (t < 22 || t > 115) continue;
    if (norms[i].length < 5) continue;
    for (let j = i + 2; j < lines.length; j++) {
      if (lines[j].time - t < 24) continue;
      if (norms[j] === norms[i]) {
        const nextMatch = i + 1 < lines.length && j + 1 < lines.length && norms[i + 1].length >= 4 && norms[i + 1] === norms[j + 1];
        const score = (nextMatch ? 20 : 10) - t * 0.05;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
        break;
      }
    }
  }
  return bestIdx !== -1 ? Math.max(0, Math.round(lines[bestIdx].time - 0.5)) : null;
}

/** Estimate where an Apple 30s preview starts inside full-song LRC timestamps. */
export function estimatePreviewStartOffset(parsed, fullDuration = 0) {
  if (!parsed || !parsed.isTimed || !parsed.lines || parsed.lines.length < 4) return 0;
  const lines = parsed.lines;
  const maxTime = lines[lines.length - 1].time;
  if (maxTime <= 42) return 0;

  const chorusStart = detectChorusStartOffset(parsed);
  if (chorusStart !== null && chorusStart >= 24 && chorusStart <= 65) {
    return chorusStart;
  }
  return (fullDuration || maxTime) >= 85 ? 30 : 0;
}
