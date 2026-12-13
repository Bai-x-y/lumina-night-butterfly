"""Generate LUMINA Morpho butterfly desktop icon (.png and multi-size .ico)."""

from pathlib import Path
import math
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BUILD_DIR = ROOT / "build"
BUILD_DIR.mkdir(parents=True, exist_ok=True)


def draw_butterfly_icon(size: int = 512) -> Image.Image:
    base = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pad = int(size * 0.05)
    rad = int(size * 0.22)

    # Rounded midnight-sapphire medallion background
    bg_mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(bg_mask).rounded_rectangle(
        [pad, pad, size - pad, size - pad], radius=rad, fill=255
    )

    bg_grad = Image.new("RGBA", (size, size), (2, 7, 16, 255))
    bg_draw = ImageDraw.Draw(bg_grad)
    cx, cy = size * 0.5, size * 0.5
    max_r = size * 0.52
    for i in range(60, 0, -1):
        frac = i / 60.0
        r_px = max_r * frac
        glow = max(0.0, 1.0 - frac)
        col = (
            int(4 + 14 * (glow ** 1.4)),
            int(12 + 48 * (glow ** 1.3)),
            int(28 + 82 * (glow ** 1.2)),
            255,
        )
        bg_draw.ellipse([cx - r_px, cy - r_px, cx + r_px, cy + r_px], fill=col)

    # Soft cyan aura behind wings
    aura = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    aura_draw = ImageDraw.Draw(aura)
    aura_draw.ellipse(
        [cx - size * 0.30, cy - size * 0.28, cx + size * 0.30, cy + size * 0.28],
        fill=(32, 224, 255, 110),
    )
    aura = aura.filter(ImageFilter.GaussianBlur(size * 0.09))
    bg_grad = Image.alpha_composite(bg_grad, aura)
    bg_grad.putalpha(bg_mask)
    base = Image.alpha_composite(base, bg_grad)

    # Luminous rim border
    rim = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle(
        [pad + 2, pad + 2, size - pad - 2, size - pad - 2],
        radius=max(8, rad - 2),
        outline=(92, 238, 255, 150),
        width=max(2, size // 128),
    )
    base = Image.alpha_composite(base, rim)

    # Morpho wings layer
    wings = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wings)

    def wing_poly(side: int, is_upper: bool):
        if is_upper:
            pts = [
                (0.02, -0.02),
                (0.16, -0.22),
                (0.35, -0.29),
                (0.41, -0.17),
                (0.36, -0.01),
                (0.18, 0.05),
                (0.02, 0.03),
            ]
        else:
            pts = [
                (0.02, 0.02),
                (0.22, 0.05),
                (0.32, 0.16),
                (0.25, 0.30),
                (0.11, 0.28),
                (0.03, 0.14),
            ]
        return [(cx + side * px * size, cy + py * size) for px, py in pts]

    # Outer glow silhouette
    wing_glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    wgd = ImageDraw.Draw(wing_glow)
    for side in (-1, 1):
        wgd.polygon(wing_poly(side, True), fill=(48, 236, 255, 180))
        wgd.polygon(wing_poly(side, False), fill=(72, 168, 255, 160))
    wing_glow = wing_glow.filter(ImageFilter.GaussianBlur(size * 0.032))
    base = Image.alpha_composite(base, wing_glow)

    # Wing bodies & iridescent veins
    for side in (-1, 1):
        wd.polygon(wing_poly(side, True), fill=(18, 178, 236, 242), outline=(170, 250, 255, 255))
        wd.polygon(wing_poly(side, False), fill=(26, 134, 224, 236), outline=(140, 232, 255, 245))

        # Inner electric-cyan shimmer patch
        inner_up = [
            (cx + side * 0.04 * size, cy - 0.02 * size),
            (cx + side * 0.16 * size, cy - 0.18 * size),
            (cx + side * 0.31 * size, cy - 0.22 * size),
            (cx + side * 0.29 * size, cy - 0.05 * size),
            (cx + side * 0.14 * size, cy + 0.02 * size),
        ]
        wd.polygon(inner_up, fill=(98, 244, 255, 195))

        inner_lo = [
            (cx + side * 0.04 * size, cy + 0.04 * size),
            (cx + side * 0.19 * size, cy + 0.08 * size),
            (cx + side * 0.22 * size, cy + 0.21 * size),
            (cx + side * 0.09 * size, cy + 0.21 * size),
        ]
        wd.polygon(inner_lo, fill=(138, 196, 255, 175))

        # Subtle wing veins
        veins = [
            ((0.03, -0.02), (0.35, -0.23)),
            ((0.03, -0.01), (0.37, -0.10)),
            ((0.03, 0.01), (0.28, 0.18)),
            ((0.03, 0.03), (0.17, 0.27)),
        ]
        for (x0, y0), (x1, y1) in veins:
            wd.line(
                [(cx + side * x0 * size, cy + y0 * size), (cx + side * x1 * size, cy + y1 * size)],
                fill=(10, 42, 76, 175),
                width=max(2, size // 140),
            )

        # Antennae
        wd.line(
            [
                (cx + side * 0.012 * size, cy - 0.09 * size),
                (cx + side * 0.055 * size, cy - 0.20 * size),
                (cx + side * 0.10 * size, cy - 0.25 * size),
            ],
            fill=(178, 248, 255, 240),
            width=max(2, size // 128),
        )

    # Central thorax + luminous head orb
    bw = size * 0.022
    wd.ellipse([cx - bw, cy - size * 0.11, cx + bw, cy + size * 0.14], fill=(8, 24, 48, 255), outline=(146, 244, 255, 220))
    wd.ellipse([cx - bw * 0.85, cy - size * 0.135, cx + bw * 0.85, cy - size * 0.085], fill=(168, 250, 255, 255))

    # Dew-drop accent stars
    for px, py, r_frac in [(-0.28, -0.32, 0.011), (0.30, 0.30, 0.010), (0.26, -0.34, 0.008)]:
        sx, sy = cx + px * size, cy + py * size
        sr = r_frac * size
        wd.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(224, 252, 255, 230))

    return Image.alpha_composite(base, wings)


def main():
    icon_512 = draw_butterfly_icon(512)
    png_path = BUILD_DIR / "icon.png"
    ico_path = BUILD_DIR / "icon.ico"
    icon_512.save(png_path, format="PNG")
    icon_512.save(
        ico_path,
        format="ICO",
        sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)],
    )
    print(f"Generated: {png_path} ({png_path.stat().st_size} bytes)")
    print(f"Generated: {ico_path} ({ico_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
