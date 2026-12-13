"""
Process raw AI photogrammetry/cinema textures and synthesize hybrid photorealistic
seamless panoramas + OpenGL tangent-space Normal & Roughness maps for LUMINA Route A.
"""

from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "assets" / "raw"
OUT_DIR = ROOT / "assets" / "processed"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def make_periodic_noise_2d(h, w, py, px, seed):
    """Vectorized bilinear tileable value noise with period (py, px)."""
    rng = np.random.default_rng(seed)
    grid = rng.random((py, px), dtype=np.float32)
    ys = np.linspace(0, py, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, px, w, endpoint=False, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    fy = ys - y0
    fx = xs - x0
    fy = fy * fy * (3.0 - 2.0 * fy)
    fx = fx * fx * (3.0 - 2.0 * fx)
    y1 = (y0 + 1) % py
    x1 = (x0 + 1) % px

    a = grid[y0[:, None], x0[None, :]]
    b = grid[y0[:, None], x1[None, :]]
    c = grid[y1[:, None], x0[None, :]]
    d = grid[y1[:, None], x1[None, :]]
    top = a + (b - a) * fx[None, :]
    bot = c + (d - c) * fx[None, :]
    return top + (bot - top) * fy[:, None]


def fbm_periodic_2d(h, w, base_py, base_px, octaves=5, seed=1):
    """Multi-octave seamlessly wrapping 2D fBm in [0, 1]."""
    out = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for o in range(octaves):
        freq = 1 << o
        n = make_periodic_noise_2d(h, w, base_py * freq, base_px * freq, seed + o * 37)
        out += amp * n
        norm += amp
        amp *= 0.5
    return out / norm


def worley_periodic_2d(h, w, cells_y, cells_x, seed=77):
    """Vectorized periodic Worley F1/F2 cellular distance maps in [0, ~1]."""
    rng = np.random.default_rng(seed)
    pts_y = rng.random((cells_y, cells_x), dtype=np.float32)
    pts_x = rng.random((cells_y, cells_x), dtype=np.float32)

    ys = np.linspace(0, cells_y, h, endpoint=False, dtype=np.float32)[:, None]
    xs = np.linspace(0, cells_x, w, endpoint=False, dtype=np.float32)[None, :]
    cy = np.floor(ys).astype(np.int32)
    cx = np.floor(xs).astype(np.int32)

    d1 = np.full((h, w), 1e9, dtype=np.float32)
    d2 = np.full((h, w), 1e9, dtype=np.float32)
    for dy in (-1, 0, 1):
        ny = cy + dy
        wy = (ny % cells_y)
        for dx in (-1, 0, 1):
            nx = cx + dx
            wx = (nx % cells_x)
            fy = ny + pts_y[wy, wx]
            fx = nx + pts_x[wy, wx]
            dist = np.sqrt((ys - fy) ** 2 + (xs - fx) ** 2)
            smaller1 = dist < d1
            d2 = np.where(smaller1, d1, np.minimum(d2, dist))
            d1 = np.where(smaller1, dist, d1)
    return np.clip(d1, 0.0, 1.4), np.clip(d2 - d1, 0.0, 1.4)


def crossfade_horizontal(img: Image.Image, target_w: int, target_h: int, overlap: int = 96) -> np.ndarray:
    """Resize to (target_w + overlap, target_h) and cosine-crossfade seam horizontally."""
    resized = img.convert("RGB").resize((target_w + overlap, target_h), Image.Resampling.LANCZOS)
    arr = np.asarray(resized, dtype=np.float32)
    t = 0.5 - 0.5 * np.cos(np.pi * np.linspace(0.0, 1.0, overlap, dtype=np.float32))
    t = t[None, :, None]
    arr[:, :overlap, :] = arr[:, :overlap, :] * t + arr[:, target_w : target_w + overlap, :] * (1.0 - t)
    return arr[:, :target_w, :]


def fade_lower_hemisphere(arr: np.ndarray, horizon_rgb, y0_frac: float, y1_frac: float) -> np.ndarray:
    h = arr.shape[0]
    y_norm = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    fade = smoothstep(y0_frac, y1_frac, y_norm)
    fog = np.array(horizon_rgb, dtype=np.float32)[None, None, :]
    out = arr * (1.0 - fade) + fog * fade
    return np.clip(out, 0.0, 235.0)


def save_jpg(arr: np.ndarray, path: Path, quality: int = 83, mode: str = "RGB"):
    arr_u8 = np.clip(np.rint(arr), 0, 255).astype(np.uint8)
    if mode == "L" and arr_u8.ndim == 3:
        arr_u8 = arr_u8[:, :, 0]
    Image.fromarray(arr_u8, mode=mode).save(path, format="JPEG", quality=quality, optimize=True)


def compute_normal_map(height: np.ndarray, strength: float, periodic: bool = True) -> np.ndarray:
    """OpenGL tangent-space normal map: nx = -dH/du * s, ny = +dH/dv * s, nz = 1."""
    # Combine crisp micro-height + gentle 1.5px-smoothed macro relief
    h_img = Image.fromarray(np.clip(height * 255.0, 0, 255).astype(np.uint8), mode="L")
    h_smooth = np.asarray(h_img.filter(ImageFilter.BoxBlur(1.5)), dtype=np.float32) / 255.0
    h = height * 0.55 + h_smooth * 0.45

    if periodic:
        dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
        dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
    else:
        hp = np.pad(h, ((1, 1), (1, 1)), mode="edge")
        dx = (hp[1:-1, 2:] - hp[1:-1, :-2]) * 0.5
        dy = (hp[2:, 1:-1] - hp[:-2, 1:-1]) * 0.5

    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm = np.stack([(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5], axis=-1)
    return np.clip(nrm * 255.0, 0.0, 255.0)


def process_sky_macro():
    img = Image.open(RAW_DIR / "raw_sky_macro.jpg")
    arr = crossfade_horizontal(img, 1024, 512, overlap=96)
    arr = fade_lower_hemisphere(arr, (2, 7, 15), 0.58, 0.90)
    save_jpg(arr, OUT_DIR / "sky_macro.jpg", quality=83)


def process_sky_forest():
    raw = Image.open(RAW_DIR / "raw_sky_forest.jpg").convert("RGB")
    w, h = raw.size
    arr_raw = np.asarray(raw, dtype=np.float32)
    # Clean faint drawn constellation lines inside upper-center sky clearing while leaving trees crisp
    med = np.asarray(raw.filter(ImageFilter.MedianFilter(size=5)), dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    in_box = (
        (xx >= int(0.43 * w)) & (xx <= int(0.67 * w))
        & (yy >= int(0.02 * h)) & (yy <= int(0.30 * h))
    )
    diff = arr_raw - med
    max_diff = np.max(diff, axis=2)
    lum = np.mean(arr_raw, axis=2)
    # Drawn lines are thin bright strokes (12 < max_diff < 120) inside blue-sky clearing (not dark foliage)
    is_line = in_box & (max_diff > 10.0) & (lum < 175.0) & (arr_raw[:, :, 2] > arr_raw[:, :, 1] * 0.95)
    # Dilate mask slightly to catch anti-aliased edges of constellation strokes
    mask_img = Image.fromarray((is_line * 255).astype(np.uint8), mode="L").filter(ImageFilter.MaxFilter(3))
    mask = (np.asarray(mask_img, dtype=np.float32) / 255.0)[:, :, None]
    arr_clean = arr_raw * (1.0 - mask) + med * mask

    cleaned_img = Image.fromarray(np.clip(arr_clean, 0, 255).astype(np.uint8), mode="RGB")
    arr = crossfade_horizontal(cleaned_img, 1024, 512, overlap=96)
    arr = fade_lower_hemisphere(arr, (2, 14, 11), 0.64, 0.92)
    save_jpg(arr, OUT_DIR / "sky_forest.jpg", quality=83)


def periodic_ridge_1d(length: int, octaves: int, base_harmonics: int, seed: int) -> np.ndarray:
    """Crisp sharp-crested periodic alpine mountain ridgeline via multi-octave ridged harmonics."""
    rng = np.random.default_rng(seed)
    theta = np.linspace(0.0, 2.0 * np.pi, length, endpoint=False, dtype=np.float32)
    h = np.zeros(length, dtype=np.float32)
    amp = 0.55
    norm = 0.0
    for o in range(octaves):
        f1 = base_harmonics * (1 << o) + o * 3
        f2 = int(f1 * 1.47) + 1
        ph1 = float(rng.uniform(0, 2.0 * np.pi))
        ph2 = float(rng.uniform(0, 2.0 * np.pi))
        raw = 0.6 * np.sin(theta * f1 + ph1) + 0.4 * np.cos(theta * f2 + ph2)
        ridge = 1.0 - np.abs(raw)
        ridge = ridge * ridge
        h += amp * ridge
        norm += amp
        amp *= 0.52
    return h / norm


def synthesize_sky_starlit():
    """Supersampled 2048x1024 astrophotography panorama -> 1024x512 seamless JPEG."""
    W, H = 2048, 1024
    u = np.linspace(0.0, 1.0, W, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]

    # Deep indigo-navy night sky vertical gradient
    sky_r = 2.0 + 7.0 * smoothstep(0.04, 0.52, v)
    sky_g = 4.0 + 11.0 * smoothstep(0.04, 0.52, v)
    sky_b = 14.0 + 26.0 * smoothstep(0.04, 0.52, v)
    canvas = np.stack([np.broadcast_to(sky_r, (H, W)),
                       np.broadcast_to(sky_g, (H, W)),
                       np.broadcast_to(sky_b, (H, W))], axis=-1).copy()

    # Tilted diagonal Milky Way band broken by irregular galactic clouds & dust rifts
    warp_v = fbm_periodic_2d(H, W, 3, 6, octaves=4, seed=293)
    band_center = 0.24 + 0.14 * np.sin(u * 2.0 * np.pi + 0.4) + (warp_v - 0.5) * 0.06
    band_dist = np.abs(v - band_center)
    mw_env = np.exp(-(band_dist ** 2) / (2.0 * 0.082 ** 2)) * smoothstep(0.56, 0.28, v)

    mw_clouds = fbm_periodic_2d(H, W, 6, 12, octaves=5, seed=311)
    dust_rift = fbm_periodic_2d(H, W, 10, 20, octaves=5, seed=419)
    rift_cut = np.exp(-((band_dist - 0.018 * (dust_rift - 0.5)) ** 2) / (2.0 * 0.020 ** 2)) * (0.4 + 0.7 * dust_rift)
    mw_lum = np.clip(mw_env * (0.25 + 1.35 * mw_clouds) * (1.0 - 0.74 * rift_cut), 0.0, 1.25)

    core = smoothstep(0.28, 0.88, mw_lum)
    canvas[:, :, 0] += mw_lum * 34.0 + core * 34.0
    canvas[:, :, 1] += mw_lum * 42.0 + core * 28.0
    canvas[:, :, 2] += mw_lum * 82.0 + core * 24.0

    # Atmospheric moon aureole + backlit wispy cirrus clouds at (u=0.28, v=0.22)
    du = np.minimum(np.abs(u - 0.28), 1.0 - np.abs(u - 0.28)) * 2.0
    dv = v - 0.22
    mdist = np.sqrt(du * du + dv * dv)
    moon_core = np.exp(-(mdist ** 2) / (2.0 * 0.010 ** 2))
    moon_halo = np.exp(-mdist * 6.8) * 0.52 + np.exp(-mdist * 2.2) * 0.18
    cirrus = fbm_periodic_2d(H, W, 8, 14, octaves=4, seed=509)
    wisp = smoothstep(0.48, 0.80, cirrus) * smoothstep(0.48, 0.15, v)
    canvas[:, :, 0] += moon_core * 175.0 + moon_halo * 72.0 + wisp * (14.0 + moon_halo * 42.0)
    canvas[:, :, 1] += moon_core * 186.0 + moon_halo * 86.0 + wisp * (18.0 + moon_halo * 50.0)
    canvas[:, :, 2] += moon_core * 218.0 + moon_halo * 122.0 + wisp * (30.0 + moon_halo * 66.0)

    # 6,400 realistic pinpoint stars (55% along Milky Way)
    rng = np.random.default_rng(909)
    n_stars = 6400
    su = rng.random(n_stars)
    sv = np.empty(n_stars, dtype=np.float32)
    n_mw = int(n_stars * 0.55)
    sv[:n_mw] = 0.24 + 0.14 * np.sin(su[:n_mw] * 2.0 * np.pi + 0.4) + rng.normal(0.0, 0.070, n_mw)
    sv[n_mw:] = rng.uniform(0.01, 0.55, n_stars - n_mw)
    sv = np.clip(sv, 0.005, 0.54)
    sx = (su * W).astype(np.int32) % W
    sy = (sv * H).astype(np.int32)
    bright = np.power(rng.random(n_stars), 4.5) * 220.0 + 26.0
    star_colors = np.array([[0.82, 0.90, 1.0], [1.0, 0.98, 0.94], [0.94, 0.86, 1.0], [1.0, 0.88, 0.72]], dtype=np.float32)
    sc = star_colors[rng.integers(0, len(star_colors), n_stars)]
    for k in range(3):
        np.add.at(canvas[:, :, k], (sy, sx), bright * sc[:, k])
    top_idx = np.argsort(bright)[-160:]
    for i in top_idx:
        x0, y0 = int(sx[i]), int(sy[i])
        b = bright[i] * 0.34
        for oy, ox in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            canvas[(y0 + oy) % H, (x0 + ox) % W] += b * sc[i]

    # 3 parallax layers of sharp asymmetric ridged alpine peaks + valley mist
    layers = [
        (0.495, 0.115, 3, (12, 18, 42), 0.32, 613),
        (0.515, 0.092, 4, (8, 12, 30), 0.22, 647),
        (0.540, 0.068, 5, (5, 7, 22), 0.12, 683),
    ]
    for base_v, amp, bh, col, mist_amt, seed in layers:
        prof = (base_v - amp * periodic_ridge_1d(W, octaves=6, base_harmonics=bh, seed=seed))[None, :]
        m_mask = smoothstep(prof - 0.0018, prof + 0.0018, v)
        mist = smoothstep(prof + 0.004, prof + 0.075, v) * mist_amt
        # Subtle moonlit snow rim right along top ridge edge
        rim = smoothstep(prof - 0.001, prof + 0.003, v) * smoothstep(prof + 0.011, prof + 0.003, v) * 0.24
        m_col = (
            np.array(col, dtype=np.float32)[None, None, :]
            + mist[:, :, None] * np.array([22.0, 30.0, 62.0])
            + rim[:, :, None] * np.array([48.0, 62.0, 108.0])
        )
        canvas = canvas * (1.0 - m_mask[:, :, None]) + m_col * m_mask[:, :, None]

    canvas = fade_lower_hemisphere(canvas, (5, 5, 22), 0.56, 0.78)
    down = Image.fromarray(np.clip(canvas, 0, 235).astype(np.uint8)).resize((1024, 512), Image.Resampling.LANCZOS)
    down.save(OUT_DIR / "sky_starlit.jpg", format="JPEG", quality=83, optimize=True)


def synthesize_sky_ocean():
    """Supersampled 2048x1024 BBC Blue Planet nocturnal underwater ocean panorama -> 1024x512."""
    W, H = 2048, 1024
    u = np.linspace(0.0, 1.0, W, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]

    # Beer-Lambert underwater depth light attenuation
    zenith_t = smoothstep(0.62, 0.01, v)
    col_r = 1.0 + 18.0 * np.power(zenith_t, 2.3)
    col_g = 10.0 + 76.0 * np.power(zenith_t, 1.65)
    col_b = 26.0 + 116.0 * np.power(zenith_t, 1.25)
    canvas = np.stack([np.broadcast_to(col_r, (H, W)),
                       np.broadcast_to(col_g, (H, W)),
                       np.broadcast_to(col_b, (H, W))], axis=-1).copy()

    # Soft realistic Snell's window & diffused moonlight ocean surface shimmer (no harsh electric lines!)
    theta = u * 2.0 * np.pi
    swell1 = fbm_periodic_2d(H, W, 8, 16, octaves=4, seed=719)
    swell2 = fbm_periodic_2d(H, W, 12, 24, octaves=4, seed=823)
    surface_glint = np.power(np.clip(swell1 * swell2 * 2.4, 0.0, 1.0), 2.4) * smoothstep(0.28, 0.01, v)
    snell_dir = 0.58 + 0.42 * np.cos(theta - 1.75)
    snell_glow = np.exp(-((v - 0.02) ** 2) / (2.0 * 0.11 ** 2)) * snell_dir

    canvas[:, :, 0] += snell_glow * 42.0 + surface_glint * 32.0
    canvas[:, :, 1] += snell_glow * 102.0 + surface_glint * 76.0
    canvas[:, :, 2] += snell_glow * 132.0 + surface_glint * 96.0

    # Broad & narrow layered volumetric diagonal god rays piercing downward
    ray_noise = fbm_periodic_2d(1, W, 1, 20, octaves=4, seed=911)[0]
    ray_fine = fbm_periodic_2d(1, W, 1, 44, octaves=3, seed=937)[0]
    ray_u = (u + v * 0.14) % 1.0
    sx = (ray_u * W).astype(np.int32) % W
    shafts = (
        np.power(np.clip(0.35 + 0.65 * ray_noise[sx], 0.0, 1.0), 2.2) * 0.65
        + np.power(np.clip(0.3 + 0.7 * ray_fine[sx], 0.0, 1.0), 3.4) * 0.45
    ) * (0.45 + 0.55 * np.cos(ray_u * 2.0 * np.pi * 2.0 + 0.8))
    shaft_env = smoothstep(0.01, 0.14, v) * smoothstep(0.68, 0.16, v)
    rays = shafts * shaft_env * 0.78
    canvas[:, :, 0] += rays * 22.0
    canvas[:, :, 1] += rays * 76.0
    canvas[:, :, 2] += rays * 98.0

    # Distant jagged abyssal seamount silhouettes along horizon
    reef_prof = (0.545 - 0.075 * periodic_ridge_1d(W, octaves=5, base_harmonics=3, seed=977))[None, :]
    r_mask = smoothstep(reef_prof - 0.004, reef_prof + 0.004, v)
    canvas = canvas * (1.0 - r_mask[:, :, None]) + np.array([2.0, 11.0, 28.0])[None, None, :] * r_mask[:, :, None]

    # Subtle drifting bioluminescent plankton haze
    rng = np.random.default_rng(1021)
    n_plank = 850
    px = rng.integers(0, W, n_plank)
    py = rng.integers(int(0.14 * H), int(0.68 * H), n_plank)
    pb = rng.uniform(16.0, 68.0, n_plank)
    np.add.at(canvas[:, :, 1], (py, px), pb * 0.85)
    np.add.at(canvas[:, :, 2], (py, px), pb)

    canvas = fade_lower_hemisphere(canvas, (1, 10, 26), 0.58, 0.84)
    down = Image.fromarray(np.clip(canvas, 0, 235).astype(np.uint8)).resize((1024, 512), Image.Resampling.LANCZOS)
    down.save(OUT_DIR / "sky_ocean.jpg", format="JPEG", quality=83, optimize=True)


def process_sky_starlit():
    raw_path = RAW_DIR / "raw_sky_starlit.jpg"
    if not raw_path.exists():
        synthesize_sky_starlit()
        return
    img = Image.open(raw_path)
    arr = crossfade_horizontal(img, 1024, 512, overlap=96)
    arr = fade_lower_hemisphere(arr, (5, 5, 22), 0.62, 0.90)
    save_jpg(arr, OUT_DIR / "sky_starlit.jpg", quality=83)


def process_sky_ocean():
    raw_path = RAW_DIR / "raw_sky_ocean.jpg"
    if not raw_path.exists():
        synthesize_sky_ocean()
        return
    img = Image.open(raw_path)
    arr = crossfade_horizontal(img, 1024, 512, overlap=96)
    arr = fade_lower_hemisphere(arr, (1, 10, 26), 0.64, 0.92)
    save_jpg(arr, OUT_DIR / "sky_ocean.jpg", quality=83)


def make_seamless_square(img: Image.Image, size: int = 512, border: int = 64) -> np.ndarray:
    """Center-crop square, resize to size+border, crossfade X and Y seams smoothly."""
    w, h = img.size
    m = min(w, h)
    crop = img.convert("RGB").crop(((w - m) // 2, (h - m) // 2, (w + m) // 2, (h + m) // 2))
    resized = crop.resize((size + border, size + border), Image.Resampling.LANCZOS)
    arr = np.asarray(resized, dtype=np.float32)

    t = 0.5 - 0.5 * np.cos(np.pi * np.linspace(0.0, 1.0, border, dtype=np.float32))
    arr[:, :border, :] = arr[:, :border, :] * t[None, :, None] + arr[:, size : size + border, :] * (1.0 - t[None, :, None])
    arr = arr[:, :size, :]
    arr[:border, :, :] = arr[:border, :, :] * t[:, None, None] + arr[size : size + border, :, :] * (1.0 - t[:, None, None])
    return arr[:size, :size, :]


def process_bark_and_ground():
    raw_bark = Image.open(RAW_DIR / "raw_tex_bark.jpg")
    bark = make_seamless_square(raw_bark, 512, 64)
    lum = (0.299 * bark[:, :, 0] + 0.587 * bark[:, :, 1] + 0.114 * bark[:, :, 2]) / 255.0
    bark_nrm = compute_normal_map(lum, strength=3.4, periodic=True)
    # Wet dark crevices -> smoother (0.34), raised dry ridges -> rougher (0.88)
    bark_rgh = np.clip(90.0 + lum * 150.0, 75.0, 235.0)
    save_jpg(bark, OUT_DIR / "bark_col.jpg", quality=82)
    save_jpg(bark_nrm, OUT_DIR / "bark_nrm.jpg", quality=86)
    save_jpg(bark_rgh, OUT_DIR / "bark_rgh.jpg", quality=78, mode="L")

    # Ground moss & rich damp humus derived from photographic micro-detail of bark
    bark_rot90 = np.rot90(bark, 1)
    bark_shift = np.roll(np.roll(bark, 173, axis=0), 241, axis=1)
    patch = fbm_periodic_2d(512, 512, 4, 4, octaves=4, seed=211)
    moss_mask = smoothstep(0.38, 0.68, patch)[:, :, None]
    base_mix = bark * 0.42 + bark_rot90 * 0.34 + bark_shift * 0.24
    # Grade toward lush dark emerald woodland moss + deep soil crevices
    g_col = np.empty_like(base_mix)
    g_col[:, :, 0] = base_mix[:, :, 0] * 0.56 + moss_mask[:, :, 0] * 8.0
    g_col[:, :, 1] = base_mix[:, :, 1] * 0.92 + moss_mask[:, :, 0] * 26.0
    g_col[:, :, 2] = base_mix[:, :, 2] * 0.64 + moss_mask[:, :, 0] * 14.0
    g_lum = (0.299 * g_col[:, :, 0] + 0.587 * g_col[:, :, 1] + 0.114 * g_col[:, :, 2]) / 255.0
    g_nrm = compute_normal_map(g_lum, strength=2.7, periodic=True)
    save_jpg(g_col, OUT_DIR / "ground_col.jpg", quality=82)
    save_jpg(g_nrm, OUT_DIR / "ground_nrm.jpg", quality=86)
    return bark


def process_rock(bark_seamless: np.ndarray):
    """Real photogrammetry volcanic basalt/coral rock when available, else hybrid rock."""
    raw_path = RAW_DIR / "raw_tex_rock.jpg"
    if raw_path.exists():
        raw_rock = Image.open(raw_path)
        rock = make_seamless_square(raw_rock, 512, 64)
        lum = (0.299 * rock[:, :, 0] + 0.587 * rock[:, :, 1] + 0.114 * rock[:, :, 2]) / 255.0
        # Balance bright reef highlights softly for moody moonlight scenes
        rock_col = np.clip(rock * 0.62, 0.0, 210.0)
        rock_nrm = compute_normal_map(lum, strength=3.6, periodic=True)
        # Damp basalt darks glossier (0.34), weathered porous ridges rougher (0.88)
        rock_rgh = np.clip(88.0 + lum * 145.0, 76.0, 234.0)
        save_jpg(rock_col, OUT_DIR / "rock_col.jpg", quality=82)
        save_jpg(rock_nrm, OUT_DIR / "rock_nrm.jpg", quality=86)
        save_jpg(rock_rgh, OUT_DIR / "rock_rgh.jpg", quality=78, mode="L")
        return

    S = 512
    # Strong multi-scale domain-warped fBm + multi-angle photographic mineral grit from real bark scan
    warp_y = fbm_periodic_2d(S, S, 4, 4, octaves=4, seed=307)
    warp_x = fbm_periodic_2d(S, S, 4, 4, octaves=4, seed=313)
    macro = fbm_periodic_2d(S, S, 5, 5, octaves=5, seed=353)
    strata_raw = fbm_periodic_2d(S, S, 3, 7, octaves=5, seed=379)
    cracks_raw = fbm_periodic_2d(S, S, 7, 7, octaves=5, seed=397)

    # Sample photographic grain at shifted + 90deg rotated coordinates so cracks warp organically
    ys = (np.arange(S)[:, None] + (warp_y * 92.0).astype(np.int32)) % S
    xs = (np.arange(S)[None, :] + (warp_x * 92.0).astype(np.int32)) % S
    b0 = (0.299 * bark_seamless[:, :, 0] + 0.587 * bark_seamless[:, :, 1] + 0.114 * bark_seamless[:, :, 2]) / 255.0
    b90 = np.rot90(b0, 1)
    b180 = np.rot90(np.roll(b0, 180, axis=0), 2)
    stone_photo = b0[ys, xs] * 0.45 + b90 * 0.35 + b180 * 0.20

    # Organic ridged rock fissures + porous pitting
    fissures = 1.0 - np.abs(strata_raw * 2.0 - 1.0)
    fissures = np.power(fissures, 2.2)
    fine_cracks = np.power(1.0 - np.abs(cracks_raw * 2.0 - 1.0), 3.0)
    pits = smoothstep(0.62, 0.88, fbm_periodic_2d(S, S, 18, 18, octaves=3, seed=409))

    height = np.clip(
        macro * 0.38 + stone_photo * 0.42 + (1.0 - fissures) * 0.16 - fine_cracks * 0.14 - pits * 0.10,
        0.0,
        1.0,
    )

    lum = 22.0 + height * 62.0 - pits * 10.0
    rock_col = np.stack([lum * 0.80, lum * 0.94, lum * 1.15], axis=-1)
    rock_nrm = compute_normal_map(height, strength=3.6, periodic=True)
    rock_rgh = np.clip(90.0 + (1.0 - height) * 115.0 + pits * 38.0, 78.0, 236.0)

    save_jpg(rock_col, OUT_DIR / "rock_col.jpg", quality=82)
    save_jpg(rock_nrm, OUT_DIR / "rock_nrm.jpg", quality=86)
    save_jpg(rock_rgh, OUT_DIR / "rock_rgh.jpg", quality=78, mode="L")


def process_leaf(bark_seamless: np.ndarray):
    """High-res supersampled (1024x1536 -> 512x768) botanical velvet leaf albedo + normal + roughness."""
    W, H = 1024, 1536
    u = np.linspace(-1.0, 1.0, W, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]

    # Velvet organic cellular micro-relief from photographic micro-detail + fine cellular cushion
    bark_tile = np.tile(bark_seamless, (3, 2, 1))[:H, :W, :]
    b_lum = (0.299 * bark_tile[:, :, 0] + 0.587 * bark_tile[:, :, 1] + 0.114 * bark_tile[:, :, 2]) / 255.0
    fine = fbm_periodic_2d(H, W, 28, 18, octaves=4, seed=601)
    mottle = fbm_periodic_2d(H, W, 8, 6, octaves=4, seed=607)
    lamina_h = 0.44 + (b_lum - 0.25) * 0.22 + (fine - 0.5) * 0.12

    # Sculpt organic curved midrib & gracefully arching primary + anastomosing secondary veins
    vein_img = Image.new("L", (W, H), 0)
    draw = ImageDraw.Draw(vein_img)

    rng = np.random.default_rng(777)
    n_veins = 16
    for i in range(1, n_veins):
        y0 = H * (1.0 - i / n_veins)
        k = 1.0 - i / (n_veins + 4.5)
        for side in (-1, 1):
            pts = []
            jitter = float(rng.uniform(-14.0, 14.0))
            for s in range(17):
                t = s / 16.0
                px = W * 0.5 + side * (W * 0.51) * t
                # S-curved natural botanical arc sweeping upward near leaf margin
                py = y0 - H * 0.095 * (t ** 1.55) + jitter * np.sin(t * np.pi)
                pts.append((px, py))
            width = max(2, int(round(10 * k)))
            draw.line(pts, fill=int(172 * k + 38), width=width, joint="curve")

            # Curved branching secondary veinlets that arc smoothly toward the next lateral vein
            for q in (0.30, 0.56, 0.78):
                sx = W * 0.5 + side * (W * 0.50) * q
                sy = y0 - H * 0.095 * (q ** 1.55) + jitter * np.sin(q * np.pi)
                sub_pts = []
                for ss in range(7):
                    st = ss / 6.0
                    ax = sx + side * (58.0 * st + 16.0 * np.sin(st * np.pi))
                    ay = sy - 76.0 * (st ** 1.3)
                    sub_pts.append((ax, ay))
                draw.line(sub_pts, fill=int(102 * k), width=max(1, int(round(3.0 * k))), joint="curve")

    # Subtle central midrib tapering smoothly from stem to tip
    for s in range(48):
        t0, t1 = s / 48.0, (s + 1) / 48.0
        y1 = H * (1.0 - t0)
        y2 = H * (1.0 - t1)
        mw = max(3, int(round(22 * (1.0 - t0 * 0.86))))
        draw.line([(W * 0.5, y1), (W * 0.5, y2)], fill=236, width=mw)

    vein_soft = np.asarray(vein_img.filter(ImageFilter.GaussianBlur(1.5)), dtype=np.float32) / 255.0
    lobe_cushion = np.asarray(vein_img.filter(ImageFilter.GaussianBlur(14.0)), dtype=np.float32) / 255.0

    # Deep charcoal-emerald velvet leaf albedo with natural organic variegation
    edge_shade = np.clip(1.0 - 0.50 * (np.abs(u) ** 1.75), 0.34, 1.0)
    micro_tex = 0.78 + 0.34 * b_lum + 0.22 * (mottle - 0.5) + 0.14 * (fine - 0.5)
    base_r = 21.0 * edge_shade * micro_tex
    base_g = 38.0 * edge_shade * micro_tex
    base_b = 35.0 * edge_shade * micro_tex

    vein_col = np.stack([
        np.full((H, W), 82.0, dtype=np.float32),
        np.full((H, W), 108.0, dtype=np.float32),
        np.full((H, W), 102.0, dtype=np.float32),
    ], axis=-1)
    base_col = np.stack([base_r, base_g, base_b], axis=-1)
    v_blend = np.clip(vein_soft * 0.65, 0.0, 0.82)[:, :, None]
    leaf_col = base_col * (1.0 - v_blend) + vein_col * v_blend

    height = np.clip(lamina_h + vein_soft * 0.38 - lobe_cushion * 0.10, 0.0, 1.0)

    leaf_col_512 = np.asarray(
        Image.fromarray(np.clip(leaf_col, 0, 255).astype(np.uint8), mode="RGB").resize((512, 768), Image.Resampling.LANCZOS),
        dtype=np.float32,
    )
    height_512 = np.asarray(
        Image.fromarray(np.clip(height * 255.0, 0, 255).astype(np.uint8), mode="L").resize((512, 768), Image.Resampling.LANCZOS),
        dtype=np.float32,
    ) / 255.0
    vein_512 = np.asarray(
        vein_img.filter(ImageFilter.GaussianBlur(1.5)).resize((512, 768), Image.Resampling.LANCZOS),
        dtype=np.float32,
    ) / 255.0

    leaf_nrm = compute_normal_map(height_512, strength=3.0, periodic=False)
    leaf_rgh = np.clip(160.0 - vein_512 * 76.0 - (height_512 - 0.45) * 28.0, 76.0, 185.0)

    save_jpg(leaf_col_512, OUT_DIR / "leaf_col.jpg", quality=84)
    save_jpg(leaf_nrm, OUT_DIR / "leaf_nrm.jpg", quality=86)
    save_jpg(leaf_rgh, OUT_DIR / "leaf_rgh.jpg", quality=78, mode="L")


def main():
    process_sky_macro()
    process_sky_forest()
    process_sky_starlit()
    process_sky_ocean()
    bark = process_bark_and_ground()
    process_rock(bark)
    process_leaf(bark)

    total = 0
    for p in sorted(OUT_DIR.glob("*.jpg")):
        with Image.open(p) as im:
            sz = p.stat().st_size
            total += sz
            print(f"{p.name:16s} {im.size[0]:4d}x{im.size[1]:<4d} {im.mode:3s} {sz/1024:6.1f} KB")
    print(f"Total processed assets: {total/1024:.1f} KB ({total/(1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
