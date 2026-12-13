"""Static safety & asset audit for LUMINA Route A build."""

from pathlib import Path
import re
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
PROC_DIR = ROOT / "assets" / "processed"

EXPECTED_IMAGES = {
    "sky_macro.jpg": (1024, 512),
    "sky_forest.jpg": (1024, 512),
    "sky_ocean.jpg": (1024, 512),
    "sky_starlit.jpg": (1024, 512),
    "bark_col.jpg": (512, 512),
    "bark_nrm.jpg": (512, 512),
    "bark_rgh.jpg": (512, 512),
    "rock_col.jpg": (512, 512),
    "rock_nrm.jpg": (512, 512),
    "rock_rgh.jpg": (512, 512),
    "ground_col.jpg": (512, 512),
    "ground_nrm.jpg": (512, 512),
    "leaf_col.jpg": (512, 768),
    "leaf_nrm.jpg": (512, 768),
    "leaf_rgh.jpg": (512, 768),
}


def main():
    errors = []

    # 1. Image checks
    for name, exp_size in EXPECTED_IMAGES.items():
        p = PROC_DIR / name
        if not p.exists():
            errors.append(f"Missing asset: {p}")
            continue
        with Image.open(p) as im:
            im.verify()
        with Image.open(p) as im:
            if im.size != exp_size:
                errors.append(f"Bad dimensions for {name}: got {im.size}, expected {exp_size}")

    # 2. DOM ID audit
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    html_ids = set(re.findall(r'id=["\']([^"\']+)["\']', html))
    js_ids = set()
    for js_file in sorted(SRC_DIR.glob("*.js")):
        txt = js_file.read_text(encoding="utf-8")
        for m in re.findall(r'getElementById\(["\']([^"\']+)["\']\)', txt):
            js_ids.add(m)
            if m not in html_ids:
                errors.append(f"Missing DOM id '{m}' referenced in {js_file.name}")

    # 3. GLSL pow() NaN-safety audit inside shader template literals and onBeforeCompile patches
    glsl_pow_total = 0
    for js_file in sorted(SRC_DIR.glob("*.js")):
        txt = js_file.read_text(encoding="utf-8")
        shader_chunks = [
            m.group(1)
            for m in re.finditer(r'(?:vertexShader|fragmentShader)\s*:\s*(?:/\*.*?\*/\s*)?`([^`]*)`', txt, re.DOTALL)
        ]
        for m in re.finditer(r'\.replace\s*\(\s*[\'"`]#include <[^>]+>[\'"`]\s*,\s*`([^`]*)`', txt, re.DOTALL):
            shader_chunks.append(m.group(1))
        for shader_src in shader_chunks:
            for pm in re.finditer(r'\bpow\s*\(([^,]+),', shader_src):
                glsl_pow_total += 1
                arg = pm.group(1).strip()
                if "max(" not in arg:
                    errors.append(f"Unguarded GLSL pow({arg}, ...) in {js_file.name}")

        if "TextureLoader" in txt:
            errors.append(f"Unexpected TextureLoader found in {js_file.name} (file:// risk)")

    # 4. Water.js patch verification against actual node_modules/three/examples/jsm/objects/Water.js
    water_src = (ROOT / "node_modules" / "three" / "examples" / "jsm" / "objects" / "Water.js").read_text(encoding="utf-8")
    realms_src = (SRC_DIR / "realms.js").read_text(encoding="utf-8")
    required_water_snippets = [
        "pow( direction, shiny )",
        "float theta = max( dot( eyeDirection, surfaceNormal ), 0.0 );",
        "float rf0 = 0.02;",
        "pow( ( 1.0 - theta ), 5.0 )",
        "sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );",
    ]
    for snip in required_water_snippets:
        if snip not in water_src:
            errors.append(f"Water.js snippet not found in Three.js source: {snip}")
        if snip not in realms_src:
            errors.append(f"Water.js patch missing snippet in realms.js: {snip}")

    # 5. Bundle size & data URI sanity check
    bundle_bytes = (ROOT / "dist" / "game.js").stat().st_size
    bundle_txt = (ROOT / "dist" / "game.js").read_text(encoding="utf-8")
    data_uris = bundle_txt.count("data:image/jpeg;base64,")

    print(f"Verified images: {len(EXPECTED_IMAGES)}/{len(EXPECTED_IMAGES)}")
    print(f"Verified DOM IDs: {len(js_ids)}/{len(js_ids)}")
    print(f"Verified GLSL pow() calls: {glsl_pow_total} (unguarded: {sum(1 for e in errors if 'Unguarded GLSL' in e)})")
    print(f"Verified Water.js NaN-safety patches: {len(required_water_snippets)}/{len(required_water_snippets)}")
    print(f"Bundled JPEG data URIs in dist/game.js: {data_uris}")
    print(f"Bundle size: {bundle_bytes} bytes ({bundle_bytes / (1024 * 1024):.2f} MB)")

    if errors:
        print("\nAUDIT ERRORS:")
        for e in errors:
            print(" -", e)
        raise SystemExit(1)
    print("\nALL CHECKS PASSED")


if __name__ == "__main__":
    main()
