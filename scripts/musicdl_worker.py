"""Lightweight CLI worker wrapping CharlesPikachu/musicdl for lumina_game.

Outputs strictly UTF-8 JSON to stdout so scripts/lx_bridge.mjs can invoke it safely.
All third-party logger / progress noise is suppressed and musicdl's work_dir is
redirected to the OS temp directory to keep the repository workspace clean.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, wait
import contextlib
import io
import json
import logging
import os
import re
import sys
import tempfile

# Preserve real stdout fd for guaranteed clean JSON output, and silence library noise across all threads
_REAL_STDOUT_FD = os.dup(1)
_DEVNULL = open(os.devnull, "w", encoding="utf-8")
sys.stdout = _DEVNULL
sys.stderr = _DEVNULL
logging.disable(logging.CRITICAL)

SOURCE_META = {
    "KuwoMusicClient": "酷我音乐",
    "MiguMusicClient": "咪咕音乐",
    "BilibiliMusicClient": "Bilibili",
    "QianqianMusicClient": "千千音乐",
    "NeteaseMusicClient": "网易云音乐",
    "KugouMusicClient": "酷狗音乐",
}

DEFAULT_FAST_SOURCES = [
    "KuwoMusicClient",
    "MiguMusicClient",
    "BilibiliMusicClient",
    "QianqianMusicClient",
]

EXT_RANK = {"flac": 4, "wav": 3, "m4a": 2, "aac": 2, "ogg": 1, "mp3": 1}


def _clean_text(val, fallback=""):
    if val is None:
        return fallback
    s = str(val).strip()
    if not s or s.upper() in ("NULL", "NONE", "N/A", "-"):
        return fallback
    return s


def _parse_duration_seconds(duration_s, duration_str):
    try:
        if duration_s is not None and float(duration_s) > 0:
            return int(round(float(duration_s)))
    except Exception:
        pass
    s = _clean_text(duration_str)
    if not s:
        return 0
    if re.fullmatch(r"\d+(\.\d+)?", s):
        return int(round(float(s)))
    parts = s.split(":")
    try:
        if len(parts) == 2:
            return int(parts[0]) * 60 + int(float(parts[1]))
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(float(parts[2]))
    except Exception:
        return 0
    return 0


def _sanitize_ext(raw_ext, download_url):
    ext = _clean_text(raw_ext, "").lower().lstrip(".")
    if ext in ("mp3", "flac", "m4a", "aac", "ogg", "opus", "wav", "webm"):
        return ext
    m = re.search(r"\.(mp3|flac|m4a|aac|ogg|opus|wav|webm)(?:[?#]|$)", download_url, re.I)
    return m.group(1).lower() if m else "mp3"


def _build_headers(item):
    headers = {}
    raw_h = getattr(item, "default_download_headers", None)
    if isinstance(raw_h, dict):
        for k, v in raw_h.items():
            if k and v is not None:
                headers[str(k)] = str(v)
    raw_c = getattr(item, "default_download_cookies", None)
    if isinstance(raw_c, dict) and raw_c and "Cookie" not in headers and "cookie" not in headers:
        cookie_str = "; ".join(f"{k}={v}" for k, v in raw_c.items() if v is not None)
        if cookie_str:
            headers["Cookie"] = cookie_str
    return headers


def _search_single_source(source_name, keyword, per_source, tmp_dir):
    from musicdl.musicdl import MusicClient

    cfg = {
        source_name: {
            "search_size_per_source": per_source,
            "disable_print": True,
            "work_dir": tmp_dir,
            "max_retries": 1,
        }
    }
    overrides = {source_name: {"timeout": 6}}
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        client = MusicClient(
            music_sources=[source_name],
            init_music_clients_cfg=cfg,
            requests_overrides=overrides,
        )
        res = client.search(keyword)
    return res.get(source_name, []) or []


def cmd_health():
    import musicdl

    return {
        "ok": True,
        "version": getattr(musicdl, "__version__", "unknown"),
        "sources": [{"id": s, "label": label} for s, label in SOURCE_META.items()],
    }


def cmd_search(keyword, sources_csv, limit, per_source):
    kw = _clean_text(keyword)
    if not kw:
        return {"ok": False, "error": "Missing search keyword", "tracks": []}

    requested = [s.strip() for s in (sources_csv or "").split(",") if s.strip() in SOURCE_META]
    if not requested:
        requested = list(DEFAULT_FAST_SOURCES)

    tmp_dir = tempfile.gettempdir()
    tracks = []
    seen = set()

    # Give slow optional sources slightly more headroom, while fast defaults return < 9s
    has_slow = any(s in ("NeteaseMusicClient", "KugouMusicClient") for s in requested)
    deadline_sec = 18.0 if has_slow else 12.0

    pool = ThreadPoolExecutor(max_workers=len(requested))
    futures = {
        pool.submit(_search_single_source, src, kw, per_source, tmp_dir): src
        for src in requested
    }
    done, not_done = wait(futures.keys(), timeout=deadline_sec)
    for f in not_done:
        f.cancel()
    pool.shutdown(wait=False, cancel_futures=True)

    raw_rows = []
    for f in done:
        src = futures[f]
        try:
            items = f.result() or []
        except Exception:
            continue
        for item in items:
            dl_url = _clean_text(getattr(item, "download_url", None))
            if not (dl_url.startswith("http://") or dl_url.startswith("https://")):
                continue
            # Skip unplayable torrent/quark/baidu or HLS m3u8 playlists unless direct audio
            proto = _clean_text(getattr(item, "protocol", "")).lower()
            if proto in ("m3u8", "hls", "dash") or ".m3u8" in dl_url.lower():
                continue

            title = _clean_text(getattr(item, "song_name", None), "未知曲目")
            artist = _clean_text(getattr(item, "singers", None), "未知歌手")
            album = _clean_text(getattr(item, "album", None), "")
            cover_url = _clean_text(getattr(item, "cover_url", None), "")
            if cover_url and not (cover_url.startswith("http://") or cover_url.startswith("https://")):
                cover_url = ""
            ext = _sanitize_ext(getattr(item, "ext", None), dl_url)
            dur = _parse_duration_seconds(getattr(item, "duration_s", None), getattr(item, "duration", None))
            lyric = _clean_text(getattr(item, "lyric", None), "")
            file_size = _clean_text(getattr(item, "file_size", None), "")
            headers = _build_headers(item)

            dedup_key = (
                re.sub(r"\s+", "", title.lower()),
                re.sub(r"\s+", "", artist.lower()),
                src,
            )
            if dedup_key in seen:
                continue
            seen.add(dedup_key)

            raw_rows.append({
                "rank": EXT_RANK.get(ext, 0) + (1 if lyric else 0) + (1 if cover_url else 0),
                "title": title,
                "artist": artist,
                "album": album,
                "duration": dur,
                "source": src,
                "sourceLabel": SOURCE_META.get(src, src),
                "fileSize": file_size,
                "ext": ext,
                "downloadUrl": dl_url,
                "coverUrl": cover_url,
                "lyrics": lyric,
                "headers": headers,
            })

    # Interleave across sources so results stay diverse rather than grouped by one source
    by_source = {}
    for row in raw_rows:
        by_source.setdefault(row["source"], []).append(row)
    for lst in by_source.values():
        lst.sort(key=lambda r: r["rank"], reverse=True)

    ordered_sources = [s for s in requested if s in by_source]
    idx = 0
    while len(tracks) < limit and ordered_sources:
        progressed = False
        for src in ordered_sources:
            lst = by_source[src]
            if idx < len(lst):
                item = dict(lst[idx])
                item.pop("rank", None)
                tracks.append(item)
                progressed = True
                if len(tracks) >= limit:
                    break
        if not progressed:
            break
        idx += 1

    return {
        "ok": True,
        "keyword": kw,
        "sourcesUsed": requested,
        "tracks": tracks,
    }


def main():
    if hasattr(sys.__stdout__, "reconfigure"):
        sys.__stdout__.reconfigure(encoding="utf-8")
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="LUMINA musicdl search worker")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("health")
    sp_search = sub.add_parser("search")
    sp_search.add_argument("--keyword", required=True)
    sp_search.add_argument("--sources", default=",".join(DEFAULT_FAST_SOURCES))
    sp_search.add_argument("--limit", type=int, default=18)
    sp_search.add_argument("--per-source", type=int, default=5)

    args = parser.parse_args()
    try:
        if args.cmd == "health":
            out = cmd_health()
        else:
            out = cmd_search(args.keyword, args.sources, max(1, min(36, args.limit)), max(1, min(10, args.per_source)))
    except Exception as exc:
        out = {"ok": False, "error": str(exc), "tracks": []}

    real_out = os.fdopen(_REAL_STDOUT_FD, "w", encoding="utf-8")
    real_out.write(json.dumps(out, ensure_ascii=False))
    real_out.write("\n")
    real_out.flush()
    os._exit(0)


if __name__ == "__main__":
    main()
