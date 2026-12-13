const DB_NAME = 'lumina_local_music_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';
const MAX_STORED_TRACKS = 64;

function openLocalDb() {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'idx' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
    } catch (err) {
      reject(err);
    }
  });
}

function runStoreTx(mode, executor) {
  return openLocalDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        let settled = false;
        const finishOk = (val) => {
          if (settled) return;
          settled = true;
          try { db.close(); } catch (_) { /* ignore */ }
          resolve(val);
        };
        const finishErr = (err) => {
          if (settled) return;
          settled = true;
          try { db.close(); } catch (_) { /* ignore */ }
          reject(err);
        };

        try {
          const tx = db.transaction(STORE_NAME, mode);
          const store = tx.objectStore(STORE_NAME);
          const resultHolder = { value: undefined };
          executor(store, (v) => { resultHolder.value = v; });
          tx.oncomplete = () => finishOk(resultHolder.value);
          tx.onerror = () => finishErr(tx.error || new Error('Transaction error'));
          tx.onabort = () => finishErr(tx.error || new Error('Transaction aborted'));
        } catch (err) {
          finishErr(err);
        }
      }),
  );
}

/**
 * Persist imported local audio files, paired LRC text, and covers in IndexedDB.
 */
export async function saveLocalTracksToDb(tracks) {
  const list = Array.isArray(tracks) ? tracks.slice(0, MAX_STORED_TRACKS) : [];
  const valid = list.filter((t) => t && t.audioFile);
  if (valid.length === 0) {
    return { ok: false, count: 0 };
  }

  try {
    const savedCount = await runStoreTx('readwrite', (store, setResult) => {
      store.clear();
      let idx = 0;
      for (const t of valid) {
        store.put({
          idx,
          title: String(t.title || '未命名曲目').trim(),
          artist: String(t.artist || '本地原声').trim(),
          fileName: String(t.fileName || (t.audioFile && t.audioFile.name) || 'local_audio').trim(),
          lyricsText: String(t.lyricsText || ''),
          audioBlob: t.audioFile,
          coverBlob: t.coverFile || null,
          metaVersion: 2,
        });
        idx++;
      }
      setResult(idx);
    });
    return { ok: true, count: Number(savedCount || valid.length) };
  } catch (_) {
    return { ok: false, count: 0 };
  }
}

/**
 * Restore persisted local audio tracks from IndexedDB on startup.
 */
export async function loadLocalTracksFromDb() {
  try {
    const rows = await runStoreTx('readonly', (store, setResult) => {
      const req = store.getAll();
      req.onsuccess = () => setResult(Array.isArray(req.result) ? req.result : []);
    });
    if (!Array.isArray(rows) || rows.length === 0) return [];
    rows.sort((a, b) => (Number(a.idx) || 0) - (Number(b.idx) || 0));
    return rows
      .filter((rec) => rec && rec.audioBlob)
      .slice(0, MAX_STORED_TRACKS)
      .map((rec) => ({
        audioFile: rec.audioBlob,
        coverFile: rec.coverBlob || null,
        title: String(rec.title || '未命名曲目').trim(),
        artist: String(rec.artist || '本地原声').trim(),
        fileName: String(rec.fileName || 'local_audio').trim(),
        lyricsText: String(rec.lyricsText || ''),
        metaVersion: Number(rec.metaVersion || 1),
      }));
  } catch (_) {
    return [];
  }
}

/**
 * Swap title and artist on all persisted local tracks inside IndexedDB.
 */
export async function swapLocalTracksMetaInDb() {
  try {
    await runStoreTx('readwrite', (store, setResult) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        for (const rec of rows) {
          if (!rec) continue;
          const oldTitle = String(rec.title || '').replace(/^[《〈]+|[》〉]+$/g, '').trim() || '未命名曲目';
          const oldArtist = String(rec.artist || '').trim() || '本地原声';
          rec.title = oldArtist;
          rec.artist = oldTitle;
          rec.metaVersion = 2;
          store.put(rec);
        }
        setResult(true);
      };
    });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Update lyricsText on persisted local tracks in IndexedDB after batch .lrc import.
 */
export async function updateLocalTracksLyricsInDb(updates) {
  const list = updates instanceof Map
    ? [...updates.values()]
    : (Array.isArray(updates) ? updates : []);
  if (list.length === 0) return false;

  const byFile = new Map();
  const byTitle = new Map();
  for (const u of list) {
    if (!u || !u.lyricsText) continue;
    if (u.fileName) byFile.set(String(u.fileName).trim().toLowerCase(), u.lyricsText);
    if (u.title) byTitle.set(String(u.title).replace(/^[《〈]+|[》〉]+$/g, '').trim().toLowerCase(), u.lyricsText);
  }

  try {
    await runStoreTx('readwrite', (store, setResult) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        for (const rec of rows) {
          if (!rec) continue;
          const fnKey = String(rec.fileName || '').trim().toLowerCase();
          const tKey = String(rec.title || '').replace(/^[《〈]+|[》〉]+$/g, '').trim().toLowerCase();
          const nextLyrics = byFile.get(fnKey) || byTitle.get(tKey);
          if (nextLyrics) {
            rec.lyricsText = nextLyrics;
            store.put(rec);
          }
        }
        setResult(true);
      };
    });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Clear persisted local audio tracks from IndexedDB.
 */
export async function clearLocalTracksDb() {
  try {
    await runStoreTx('readwrite', (store, setResult) => {
      store.clear();
      setResult(true);
    });
    return true;
  } catch (_) {
    return false;
  }
}
