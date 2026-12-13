"""Create a lightweight, friend-ready portable desktop package for LUMINA."""

from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parent.parent
UNPACKED_SRC = ROOT / "release" / "win-unpacked"
FLAC_SRC_DIR = UNPACKED_SRC / "music" / "lxMusic"
STAGE_DIR = ROOT / "release" / "LUMINA_便携体验版"
ZIP_OUT = ROOT / "release" / "LUMINA_便携体验版.zip"

CURATED_FLACS = [
    "晴天 - 周杰伦.flac",
    "七里香 - 周杰伦.flac",
    "青花瓷 - 周杰伦.flac",
    "花海 - 周杰伦.flac",
    "龙卷风 - G.E.M.邓紫棋.flac",
    "泡沫 - G.E.M.邓紫棋.flac",
    "多远都要在一起 - G.E.M.邓紫棋.flac",
    "如果可以 - 韦礼安.flac",
    "小幸运 - 田馥甄.flac",
    "遇见 - 孙燕姿.flac",
    "那些你很冒险的梦 - 林俊杰.flac",
    "天外来物 - 薛之谦.flac",
    "年少有为 - 李荣浩.flac",
    "永不失联的爱 - Eric周兴哲.flac",
    "就是爱你 - 陶喆.flac",
    "Letting Go - 蔡健雅.flac",
]

README_TEXT = """LUMINA — 暗夜蝶灵 · 便携体验版游玩说明
==================================================

1. 启动游戏
   - 将整个压缩包解压后，直接双击【LUMINA.exe】即可进入。
   - 若 Windows 提示“已保护你的电脑”，点击【更多信息】→【仍要运行】即可。

2. 推荐设置
   - 建议佩戴耳机，按 【F11】（或 Alt+Enter）开启全屏，沉浸感最佳。

3. 核心操作
   - WASD / 方向键：滑翔飞行（松手悬停，点击画面锁定视角后可用鼠标转向）
   - Shift：蝶翼冲刺加速 · Space：共鸣脉冲 · F：滴露
   - G：栖息落叶 / 观景台 · V：切换第一 / 第三人称视角
   - 按住 Tab（或鼠标中键）：呼出 6 格花瓣功能轮盘
   - B：在 4 大暗夜秘境间切换（暗夜露叶林 / 幽光古深林 / 荧光深海 / 星河水晶谷）
   - 撞击空中漂浮的 3D 专辑封面：立即切换该曲目并触发实时声光波动
   - Esc：呼出暂停与音乐/画质控制菜单（L 键直达声文手账）

4. 更换 / 添加自己的歌
   - 本体验版已在旁边的【music】文件夹内置了 16 首精选完整曲目。
   - 你随时可以把自己喜欢的 .mp3 / .flac 音频（以及同名 .lrc 歌词文件）放进同级【music】文件夹，重新进入游戏或刷新本地歌单即可识别播放。
"""


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    fallback = Path(r"C:\ffmpeg-master-latest-win64-gpl-shared\bin\ffmpeg.exe")
    if fallback.exists():
        return str(fallback)
    raise FileNotFoundError("ffmpeg executable not found in PATH or default location")


def transcode_one(ffmpeg_exe: str, src_flac: Path, dst_mp3: Path) -> int:
    # Preserve compact embedded album cover (<=500px JPEG attached_pic) for offline 3D sleeve art
    cmd_with_cover = [
        ffmpeg_exe,
        "-y",
        "-loglevel",
        "error",
        "-i",
        str(src_flac),
        "-map",
        "0:a:0",
        "-map",
        "0:v:0?",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        "-c:v",
        "mjpeg",
        "-vf",
        "scale='min(500,iw)':-2",
        "-q:v",
        "4",
        "-disposition:v:0",
        "attached_pic",
        "-id3v2_version",
        "3",
        "-map_metadata",
        "0",
        str(dst_mp3),
    ]
    res = subprocess.run(cmd_with_cover, capture_output=True, text=True)
    if res.returncode != 0 or not dst_mp3.exists():
        cmd_audio_only = [
            ffmpeg_exe,
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(src_flac),
            "-map",
            "0:a:0",
            "-vn",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            "-id3v2_version",
            "3",
            "-map_metadata",
            "0",
            str(dst_mp3),
        ]
        res = subprocess.run(cmd_audio_only, capture_output=True, text=True)
        if res.returncode != 0 or not dst_mp3.exists():
            raise RuntimeError(f"ffmpeg failed for {src_flac.name}: {res.stderr.strip()}")
    return dst_mp3.stat().st_size


def main():
    if not UNPACKED_SRC.exists():
        raise FileNotFoundError(f"Missing Electron unpacked directory: {UNPACKED_SRC}")

    ffmpeg_exe = find_ffmpeg()

    for name in CURATED_FLACS:
        p = FLAC_SRC_DIR / name
        if not p.exists():
            raise FileNotFoundError(f"Missing curated source track: {p}")

    if STAGE_DIR.exists():
        shutil.rmtree(STAGE_DIR)

    # Copy Electron runtime & app.asar cleanly without the 2.5GB music folder
    shutil.copytree(
        UNPACKED_SRC,
        STAGE_DIR,
        ignore=shutil.ignore_patterns("music"),
    )

    dst_music = STAGE_DIR / "music"
    dst_music.mkdir(parents=True, exist_ok=True)
    note_txt = ROOT / "music" / "放入洛雪下载的收藏歌曲.txt"
    if note_txt.exists():
        shutil.copy2(note_txt, dst_music / note_txt.name)

    # Transcode curated tracks in parallel (keep original FLACs untouched)
    mp3_bytes = 0
    tasks = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for name in CURATED_FLACS:
            src = FLAC_SRC_DIR / name
            dst = dst_music / f"{src.stem}.mp3"
            tasks.append(pool.submit(transcode_one, ffmpeg_exe, src, dst))
        for fut in as_completed(tasks):
            mp3_bytes += fut.result()

    # Friendly readme for friends
    (STAGE_DIR / "游玩说明.txt").write_text(README_TEXT, encoding="utf-8")

    # Package as zip with a clean single top-level folder
    if ZIP_OUT.exists():
        ZIP_OUT.unlink()

    with zipfile.ZipFile(ZIP_OUT, "w") as zf:
        for item in sorted(STAGE_DIR.rglob("*")):
            if item.is_dir():
                continue
            arcname = str(Path(STAGE_DIR.name) / item.relative_to(STAGE_DIR)).replace("\\", "/")
            comp_type = zipfile.ZIP_STORED if item.suffix.lower() == ".mp3" else zipfile.ZIP_DEFLATED
            zf.write(item, arcname=arcname, compress_type=comp_type, compresslevel=6)

    with zipfile.ZipFile(ZIP_OUT, "r") as zf:
        bad = zf.testzip()
        if bad is not None:
            raise RuntimeError(f"Corrupt entry in zip archive: {bad}")

    unpacked_bytes = sum(p.stat().st_size for p in STAGE_DIR.rglob("*") if p.is_file())
    zip_bytes = ZIP_OUT.stat().st_size

    print(f"Transcoded tracks: {len(CURATED_FLACS)}")
    print(f"Total MP3 music size: {mp3_bytes} bytes ({mp3_bytes / (1024 * 1024):.1f} MB)")
    print(f"Portable folder size: {unpacked_bytes} bytes ({unpacked_bytes / (1024 * 1024):.1f} MB) -> {STAGE_DIR}")
    print(f"Portable zip size: {zip_bytes} bytes ({zip_bytes / (1024 * 1024):.1f} MB) -> {ZIP_OUT}")


if __name__ == "__main__":
    main()
