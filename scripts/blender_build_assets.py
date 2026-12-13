"""Headless Blender 5.3 asset builder for LUMINA hybrid .glb scene pipeline.

Generates 8 high-detail organic PBR + selective-bioluminescence assets (512x512
numpy-synthesized seamless tileable Albedo/Roughness/Normal/Emission textures with
baked crevice AO and Draco compression) into:
  - assets/models/<name>.glb        (auto-loaded by src/assets_loader.js over HTTP)
  - assets/models/blend/<name>.blend (editable source scenes)

Note: Hard-surface ruins (ancient_arch, ruin_colonnade, star_obelisk,
star_lantern_pillar) are built by Sculta via `npm run sculta:build`.

Usage:
  blender --background --python scripts/blender_build_assets.py
"""

import math
from pathlib import Path
import random
import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "assets" / "models"
BLEND_DIR = MODELS_DIR / "blend"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ensure_dirs():
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    BLEND_DIR.mkdir(parents=True, exist_ok=True)


def _clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def _smoothstep_np(edge0, edge1, x):
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _periodic_value_noise(u, v, freq_x, freq_y, seed):
    """Seamless periodic 2D value noise in [0, 1] using numpy vectorization."""
    fx = max(2, int(round(freq_x)))
    fy = max(2, int(round(freq_y)))
    rng = np.random.default_rng(int(seed) & 0xFFFFFFFF)
    grid = rng.random((fy, fx), dtype=np.float32)

    gx = np.mod(u * fx, fx)
    gy = np.mod(v * fy, fy)
    ix0 = np.floor(gx).astype(np.int32) % fx
    iy0 = np.floor(gy).astype(np.int32) % fy
    ix1 = (ix0 + 1) % fx
    iy1 = (iy0 + 1) % fy

    tx = gx - np.floor(gx)
    ty = gy - np.floor(gy)
    sx = tx * tx * (3.0 - 2.0 * tx)
    sy = ty * ty * (3.0 - 2.0 * ty)

    v00 = grid[iy0, ix0]
    v10 = grid[iy0, ix1]
    v01 = grid[iy1, ix0]
    v11 = grid[iy1, ix1]

    nx0 = v00 + (v10 - v00) * sx
    nx1 = v01 + (v11 - v01) * sx
    return (nx0 + (nx1 - nx0) * sy).astype(np.float32)


def _fbm_np(u, v, base_fx=6, base_fy=6, octaves=4, seed=1):
    total = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        mul = 1 << i
        total += _periodic_value_noise(u, v, base_fx * mul, base_fy * mul, seed + i * 131) * amp
        norm += amp
        amp *= 0.5
    return np.clip(total / max(1e-6, norm), 0.0, 1.0)


def _voronoi_np(u, v, cells_x=6, cells_y=6, seed=1):
    """Seamless periodic cellular Worley/Voronoi (f1, edge = f2 - f1) in [0, 1]."""
    cx = max(2, int(cells_x))
    cy = max(2, int(cells_y))
    rng = np.random.default_rng(int(seed) & 0xFFFFFFFF)
    px = rng.uniform(0.15, 0.85, (cy, cx)).astype(np.float32)
    py = rng.uniform(0.15, 0.85, (cy, cx)).astype(np.float32)

    gx = u * cx
    gy = v * cy
    ix = np.floor(gx).astype(np.int32)
    iy = np.floor(gy).astype(np.int32)

    f1 = np.full_like(u, 10.0, dtype=np.float32)
    f2 = np.full_like(u, 10.0, dtype=np.float32)

    for dy in (-1, 0, 1):
        ny = (iy + dy) % cy
        for dx in (-1, 0, 1):
            nx = (ix + dx) % cx
            fx = (ix + dx).astype(np.float32) + px[ny, nx]
            fy = (iy + dy).astype(np.float32) + py[ny, nx]
            d = np.hypot(gx - fx, gy - fy)
            closer1 = d < f1
            f2 = np.where(closer1, f1, np.minimum(f2, d))
            f1 = np.where(closer1, d, f1)

    return np.clip(f1, 0.0, 1.0), np.clip(f2 - f1, 0.0, 1.0)


def _pack_rgba_image(name, size, flat_rgba, colorspace="sRGB"):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False, float_buffer=False)
    img.pixels.foreach_set(flat_rgba)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    img.file_format = "PNG"
    img.pack()
    return img


def _mix_rgb(c1, c2, mask):
    m = mask[..., None]
    a = np.asarray(c1, dtype=np.float32)
    b = np.asarray(c2, dtype=np.float32)
    if a.ndim == 1:
        a = a.reshape(1, 1, 3)
    if b.ndim == 1:
        b = b.reshape(1, 1, 3)
    return np.clip(a + (b - a) * m, 0.0, 1.0)


def create_pbr_texture_set(name, style, base_color, roughness=0.6, emission_color=None, size=512):
    """Synthesize seamless 512x512 Albedo, Roughness, Normal, and optional Emission PNGs via numpy."""
    lin = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)
    cx = (u - 0.5) * 2.0
    cy = (v - 0.5) * 2.0
    r_center = np.hypot(cx, cy)
    two_pi = math.pi * 2.0

    rgb = np.broadcast_to(np.array(base_color, dtype=np.float32).reshape(1, 1, 3), (size, size, 3)).copy()
    r_val = np.full((size, size), float(roughness), dtype=np.float32)
    h_val = np.full((size, size), 0.5, dtype=np.float32)
    em_mask = np.zeros((size, size), dtype=np.float32)

    if style == "bark":
        macro = _fbm_np(u, v, 6, 4, 4, seed=11)
        warp = _fbm_np(u, v, 8, 8, 3, seed=19) * 1.4
        furrow = 0.5 + 0.5 * np.sin(u * two_pi * 14.0 + warp * 2.8)
        fissure = _smoothstep_np(0.18, 0.55, furrow)
        grain = _fbm_np(u, v, 14, 32, 4, seed=29)
        h_val = 0.62 * fissure + 0.24 * grain + 0.14 * macro
        crevice_ao = 0.42 + 0.58 * _smoothstep_np(0.05, 0.65, h_val)
        moss_noise = _fbm_np(u, v, 7, 7, 4, seed=47)
        moss = np.clip((1.0 - fissure) * 1.35 - 0.35, 0.0, 1.0) * _smoothstep_np(0.40, 0.72, moss_noise)
        bark_dark = (base_color[0] * 0.62, base_color[1] * 0.65, base_color[2] * 0.62)
        bark_hi = (base_color[0] * 1.25, base_color[1] * 1.22, base_color[2] * 1.15)
        rgb = _mix_rgb(bark_dark, bark_hi, h_val) * crevice_ao[..., None]
        rgb = _mix_rgb(rgb, (0.07, 0.34, 0.26), moss * 0.85)
        r_val = np.clip(roughness + (1.0 - fissure) * 0.10 - moss * 0.24 + (grain - 0.5) * 0.10, 0.28, 0.96)
        em_mask = moss * 0.48

    elif style == "canopy":
        f1, edge = _voronoi_np(u, v, 10, 10, seed=53)
        fol = _fbm_np(u, v, 8, 8, 4, seed=61)
        dapple = _fbm_np(u, v, 22, 22, 3, seed=71)
        leaf_dome = 1.0 - _smoothstep_np(0.0, 0.75, f1)
        h_val = 0.55 * leaf_dome + 0.30 * fol + 0.15 * dapple
        vein = _smoothstep_np(0.04, 0.18, edge)
        ao = 0.45 + 0.55 * vein
        dark_col = (base_color[0] * 0.58, base_color[1] * 0.66, base_color[2] * 0.70)
        bright_col = (base_color[0] * 1.38, base_color[1] * 1.48, base_color[2] * 1.36)
        rgb = _mix_rgb(dark_col, bright_col, 0.65 * leaf_dome + 0.35 * fol) * ao[..., None]
        r_val = np.clip(roughness - 0.24 * leaf_dome + (dapple - 0.5) * 0.16, 0.25, 0.92)
        em_mask = 0.12 + 0.68 * _smoothstep_np(0.45, 0.92, leaf_dome * fol)

    elif style == "coral":
        f1, edge = _voronoi_np(u, v, 18, 18, seed=83)
        pore = 1.0 - _smoothstep_np(0.05, 0.34, f1)
        rib = 0.5 + 0.5 * np.sin(u * two_pi * 10.0 + _fbm_np(u, v, 8, 8, 3, seed=91) * 2.2)
        h_val = 0.45 * (1.0 - pore) + 0.35 * rib + 0.20 * _fbm_np(u, v, 20, 20, 3, seed=97)
        tip_glow = np.clip((v - 0.52) * 2.1, 0.0, 1.0)
        ao = 0.52 + 0.48 * (1.0 - pore)
        rgb = _mix_rgb(base_color, (0.30, 0.88, 1.0), tip_glow * 0.52 + rib * 0.14) * ao[..., None]
        r_val = np.clip(roughness + pore * 0.22 - tip_glow * 0.18, 0.18, 0.88)
        em_mask = 0.10 + 0.82 * tip_glow * (0.55 + 0.45 * (1.0 - pore))

    elif style == "anemone":
        stripe = 0.5 + 0.5 * np.sin(u * two_pi * 16.0)
        ripple = _fbm_np(u, v, 10, 18, 4, seed=103)
        h_val = 0.58 * stripe + 0.42 * ripple
        tip = np.clip((v - 0.36) * 1.65, 0.0, 1.0)
        rgb = _mix_rgb(
            (base_color[0] * 0.56, base_color[1] * 0.72, base_color[2] * 0.85),
            (0.62, 0.98, 1.0),
            tip,
        )
        r_val = np.clip(roughness - 0.16 * tip + (ripple - 0.5) * 0.10, 0.14, 0.72)
        em_mask = 0.14 + 0.84 * (tip * (0.72 + 0.28 * stripe))

    elif style == "crystal":
        facet = np.abs(np.sin(u * two_pi * 6.0 + v * 1.6))
        cleavage = _fbm_np(u, v, 8, 12, 4, seed=113)
        vein = np.clip(1.0 - np.abs(np.sin(v * two_pi * 4.0 + cleavage * 1.4)) * 3.0, 0.0, 1.0)
        h_val = 0.68 * facet + 0.32 * cleavage
        rgb = _mix_rgb(base_color, (0.95, 0.98, 1.0), np.clip(vein * 0.7 + v * 0.35, 0.0, 1.0))
        r_val = np.clip(roughness + (1.0 - facet) * 0.10 + (cleavage - 0.5) * 0.06, 0.05, 0.36)
        em_mask = 0.28 + 0.72 * np.clip(vein * 0.75 + v * 0.45, 0.0, 1.0)

    elif style == "moss_rock":
        f1, edge = _voronoi_np(u, v, 7, 7, seed=131)
        strata = _fbm_np(u, v, 6, 12, 4, seed=137)
        grain = _fbm_np(u, v, 24, 24, 3, seed=149)
        crack = 1.0 - _smoothstep_np(0.02, 0.14, edge)
        h_val = 0.50 * (1.0 - crack) + 0.32 * strata + 0.18 * grain
        ao = 0.38 + 0.62 * (1.0 - crack * 0.85)
        moss_mask = _smoothstep_np(0.46, 0.72, _fbm_np(u, v, 5, 5, 4, seed=157)) * (1.0 - crack * 0.6)
        rock_lo = (base_color[0] * 0.65, base_color[1] * 0.68, base_color[2] * 0.72)
        rock_hi = (base_color[0] * 1.28, base_color[1] * 1.28, base_color[2] * 1.24)
        rgb = _mix_rgb(rock_lo, rock_hi, strata * 0.7 + grain * 0.3) * ao[..., None]
        rgb = _mix_rgb(rgb, (0.09, 0.34, 0.25), moss_mask * 0.82)
        r_val = np.clip(roughness - moss_mask * 0.26 + crack * 0.16 + (grain - 0.5) * 0.10, 0.32, 0.96)
        lichen = _smoothstep_np(0.76, 0.90, _fbm_np(u, v, 18, 18, 3, seed=163)) * moss_mask
        em_mask = lichen * 0.45

    elif style == "basalt":
        f1, edge = _voronoi_np(u, v, 8, 5, seed=173)
        crack = 1.0 - _smoothstep_np(0.02, 0.11, edge)
        grain = _fbm_np(u, v, 26, 26, 4, seed=181)
        strata = 0.5 + 0.5 * np.sin(v * two_pi * 6.0 + _fbm_np(u, v, 6, 6, 3, seed=191) * 1.8)
        h_val = 0.52 * (1.0 - crack) + 0.26 * strata + 0.22 * grain
        ao = 0.36 + 0.64 * (1.0 - crack * 0.88)
        col_lo = (base_color[0] * 0.66, base_color[1] * 0.70, base_color[2] * 0.78)
        col_hi = (base_color[0] * 1.26, base_color[1] * 1.28, base_color[2] * 1.35)
        rgb = _mix_rgb(col_lo, col_hi, 0.55 * strata + 0.45 * grain) * ao[..., None]
        r_val = np.clip(roughness - strata * 0.16 + crack * 0.18 + (grain - 0.5) * 0.10, 0.30, 0.95)
        em_mask = np.zeros_like(h_val)

    elif style == "lotus":
        vein = 0.5 + 0.5 * np.cos(cx * 22.0 + _fbm_np(u, v, 8, 8, 3, seed=197) * 1.6)
        rim = np.clip((v - 0.52) * 2.1, 0.0, 1.0)
        h_val = 0.62 * vein + 0.38 * np.clip(1.0 - r_center * 0.5, 0.0, 1.0)
        rgb = _mix_rgb(base_color, (0.82, 0.94, 1.0), rim * 0.65 + vein * 0.20)
        r_val = np.clip(roughness - 0.10 * vein - 0.08 * rim, 0.14, 0.56)
        em_mask = 0.22 + 0.78 * np.clip(rim * 0.85 + vein * 0.22, 0.0, 1.0)

    elif style == "mush_cap":
        spots = np.zeros_like(u)
        for su, sv, sr in [(0.32, 0.38, 5.2), (0.66, 0.62, 5.6), (0.62, 0.30, 6.5), (0.30, 0.68, 6.5), (0.48, 0.50, 7.2)]:
            spots += np.clip(1.0 - np.hypot((u - su) * sr, (v - sv) * sr), 0.0, 1.0)
        spots = _smoothstep_np(0.24, 0.76, np.clip(spots, 0.0, 1.0))
        rim = np.clip((r_center - 0.68) * 3.1, 0.0, 1.0)
        organic = _fbm_np(u, v, 12, 12, 4, seed=211)
        radial_rib = 0.5 + 0.5 * np.sin(np.arctan2(cy, cx) * 28.0 + organic * 1.4)
        h_val = 0.45 * organic + 0.35 * spots + 0.20 * radial_rib
        rgb = _mix_rgb(base_color, (0.36, 1.0, 0.84), np.clip(spots * 0.85 + rim * 0.50, 0.0, 1.0))
        r_val = np.clip(roughness - 0.18 * spots + (organic - 0.5) * 0.12, 0.16, 0.74)
        em_mask = 0.18 + 0.82 * np.clip(spots + rim * 0.70, 0.0, 1.0)

    elif style == "mush_gills":
        streak = 0.5 + 0.5 * np.sin(v * two_pi * 12.0)
        radial = np.clip(0.32 + 0.68 * u, 0.0, 1.0)
        h_val = 0.68 * streak + 0.32 * radial
        rgb = _mix_rgb(base_color, (0.58, 1.0, 0.90), radial * 0.65)
        r_val = np.clip(roughness - 0.12 * radial, 0.18, 0.65)
        em_mask = 0.36 + 0.64 * radial

    else:
        h_val = _fbm_np(u, v, 8, 8, 4, seed=223)
        em_mask = np.full_like(h_val, 0.3)

    # Sobel / central-difference periodic normal map
    bump_scale = 3.2
    dx = (np.roll(h_val, -1, axis=1) - np.roll(h_val, 1, axis=1)) * bump_scale
    dy = (np.roll(h_val, -1, axis=0) - np.roll(h_val, 1, axis=0)) * bump_scale
    nx = -dx
    ny = -dy
    nz = np.ones_like(h_val)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)

    ones = np.ones((size, size, 1), dtype=np.float32)
    albedo_rgba = np.concatenate([rgb, ones], axis=2).ravel().astype(np.float32)
    rough_rgba = np.stack([r_val, r_val, r_val, np.ones_like(r_val)], axis=2).ravel().astype(np.float32)
    norm_rgba = np.stack([
        nx * inv_len * 0.5 + 0.5,
        ny * inv_len * 0.5 + 0.5,
        nz * inv_len * 0.5 + 0.5,
        np.ones_like(h_val),
    ], axis=2).ravel().astype(np.float32)

    imgs = {
        "albedo": _pack_rgba_image(f"{name}_Albedo", size, albedo_rgba, "sRGB"),
        "roughness": _pack_rgba_image(f"{name}_Roughness", size, rough_rgba, "Non-Color"),
        "normal": _pack_rgba_image(f"{name}_Normal", size, norm_rgba, "Non-Color"),
    }
    if emission_color is not None:
        ec = np.array(emission_color, dtype=np.float32).reshape(1, 1, 3)
        em_rgb = np.clip(ec * em_mask[..., None], 0.0, 1.0)
        emit_rgba = np.concatenate([em_rgb, ones], axis=2).ravel().astype(np.float32)
        imgs["emission"] = _pack_rgba_image(f"{name}_Emission", size, emit_rgba, "sRGB")
    return imgs


def make_pbr_material(name, base_color, roughness=0.6, metallic=0.0, emission_color=None, emission_strength=0.0, style=None, normal_strength=0.95):
    mat = bpy.data.materials.new(name=name)
    if bpy.app.version < (5, 0, 0):
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")

    bsdf.inputs["Base Color"].default_value = (*base_color[:3], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic

    if style is not None:
        imgs = create_pbr_texture_set(
            name,
            style,
            base_color,
            roughness=roughness,
            emission_color=emission_color if (emission_color is not None and emission_strength > 0.0) else None,
            size=512,
        )
        tex_albedo = nt.nodes.new("ShaderNodeTexImage")
        tex_albedo.image = imgs["albedo"]
        nt.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])

        tex_rough = nt.nodes.new("ShaderNodeTexImage")
        tex_rough.image = imgs["roughness"]
        nt.links.new(tex_rough.outputs["Color"], bsdf.inputs["Roughness"])

        tex_norm = nt.nodes.new("ShaderNodeTexImage")
        tex_norm.image = imgs["normal"]
        norm_map = nt.nodes.new("ShaderNodeNormalMap")
        norm_map.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_norm.outputs["Color"], norm_map.inputs["Color"])
        nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

        if "emission" in imgs:
            tex_emit = nt.nodes.new("ShaderNodeTexImage")
            tex_emit.image = imgs["emission"]
            em_socket = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
            if em_socket is not None:
                nt.links.new(tex_emit.outputs["Color"], em_socket)
    elif emission_color is not None and emission_strength > 0.0:
        em_socket = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
        if em_socket is not None:
            em_socket.default_value = (*emission_color[:3], 1.0)

    if emission_color is not None and emission_strength > 0.0:
        str_socket = bsdf.inputs.get("Emission Strength")
        if str_socket is not None:
            str_socket.default_value = emission_strength
    return mat


def assign_clean_uvs(obj, mode="cylindrical"):
    """Assign seam-free UV coordinates using bmesh so procedural PBR maps sample cleanly."""
    if obj.type != "MESH":
        return
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv_layer = bm.loops.layers.uv.verify()

    verts = list(bm.verts)
    if not verts:
        bm.free()
        return

    min_x = min(v.co.x for v in verts)
    max_x = max(v.co.x for v in verts)
    min_y = min(v.co.y for v in verts)
    max_y = max(v.co.y for v in verts)
    min_z = min(v.co.z for v in verts)
    max_z = max(v.co.z for v in verts)
    span_x = max(1e-4, max_x - min_x)
    span_y = max(1e-4, max_y - min_y)
    span_z = max(1e-4, max_z - min_z)
    cx = (min_x + max_x) * 0.5
    cy = (min_y + max_y) * 0.5

    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            if mode == "planar":
                u = 0.05 + 0.90 * ((co.x - min_x) / span_x)
                v = 0.05 + 0.90 * ((co.y - min_y) / span_y)
            else:
                ang = math.atan2(co.y - cy, co.x - cx)
                u = abs(ang) / math.pi
                v = _clamp01((co.z - min_z) / span_z)
            loop[uv_layer].uv = (u, v)

    bm.to_mesh(me)
    bm.free()
    me.update()


def create_curve_tube(name, points, radii, mat, bevel_res=4, res_u=10):
    curve_data = bpy.data.curves.new(name=f"{name}_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.resolution_u = res_u
    curve_data.bevel_depth = 1.0
    curve_data.bevel_resolution = bevel_res
    curve_data.use_fill_caps = True

    spline = curve_data.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for i, (pt, rad) in enumerate(zip(points, radii)):
        spline.points[i].co = (pt[0], pt[1], pt[2], 1.0)
        spline.points[i].radius = rad
    spline.use_endpoint_u = True

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def convert_to_mesh_and_join(objects, target_name):
    bpy.ops.object.select_all(action="DESELECT")
    mesh_objs = []
    for obj in objects:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        if obj.type != "MESH":
            bpy.ops.object.convert(target="MESH")
        mesh_objs.append(bpy.context.active_object)
        obj.select_set(False)

    bpy.ops.object.select_all(action="DESELECT")
    for m in mesh_objs:
        m.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = target_name
    return joined


def normalize_and_export(root_objs, asset_name, norm_mode="height"):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in root_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root_objs[0]

    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    for obj in root_objs:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)

    cx = (min_x := min_v.x) + (max_v.x - min_x) * 0.5
    cy = (min_y := min_v.y) + (max_v.y - min_y) * 0.5
    cz = min_v.z
    size = max_v - min_v
    ref = max(0.001, size.z) if norm_mode == "height" else max(0.001, size.x, size.y)
    scale = 1.0 / ref

    for obj in root_objs:
        obj.location = (obj.location - Vector((cx, cy, cz))) * scale
        obj.scale = obj.scale * scale
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    blend_path = BLEND_DIR / f"{asset_name}.blend"
    glb_path = MODELS_DIR / f"{asset_name}.glb"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        export_yup=True,
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )
    print(f"Exported {glb_path}")


def build_ancient_tree():
    reset_scene()
    rng = random.Random(101)
    bark_mat = make_pbr_material(
        "AncientBark", (0.14, 0.19, 0.17), roughness=0.88,
        emission_color=(0.05, 0.30, 0.22), emission_strength=0.28, style="bark", normal_strength=1.05,
    )
    canopy_mat = make_pbr_material(
        "CanopyMoss", (0.09, 0.24, 0.19), roughness=0.72,
        emission_color=(0.05, 0.28, 0.20), emission_strength=0.26, style="canopy", normal_strength=0.85,
    )

    bark_objs = []
    # Flared buttressed main trunk built as fluted tube
    pts = [(0, 0, -0.02), (0.04, -0.02, 0.18), (0.09, -0.05, 0.44), (-0.06, 0.07, 0.74), (0.02, 0.02, 1.0)]
    rads = [0.135, 0.088, 0.062, 0.042, 0.024]
    bark_objs.append(create_curve_tube("Trunk", pts, rads, bark_mat, bevel_res=5, res_u=12))

    # 5 Crawling flared buttress roots hugging ground
    for i in range(5):
        ang = (i / 5.0) * math.pi * 2.0 + 0.28 + rng.uniform(-0.18, 0.18)
        len_r = 0.30 + rng.uniform(0.0, 0.08)
        r_pts = [
            (math.cos(ang) * 0.05, math.sin(ang) * 0.05, 0.16),
            (math.cos(ang + 0.14) * len_r * 0.45, math.sin(ang + 0.14) * len_r * 0.45, 0.055),
            (math.cos(ang - 0.08) * len_r, math.sin(ang - 0.08) * len_r, -0.015),
        ]
        bark_objs.append(create_curve_tube(f"Root_{i}", r_pts, [0.045, 0.026, 0.010], bark_mat, bevel_res=4))

    # 5 Primary spreading limbs + 5 forked secondary sub-boughs
    canopy_anchors = [(0.02, 0.02, 1.04, 0.22), (-0.04, 0.04, 0.96, 0.18)]
    for i in range(5):
        ang = (i / 5.0) * math.pi * 2.0 + rng.uniform(-0.22, 0.22)
        sz = 0.58 + (i % 3) * 0.08
        len_xy = 0.28 + rng.uniform(0.02, 0.10)
        mid = (math.cos(ang) * len_xy * 0.48, math.sin(ang) * len_xy * 0.48, sz + 0.12)
        tip = (math.cos(ang + 0.10) * len_xy, math.sin(ang + 0.10) * len_xy, sz + 0.24)
        bark_objs.append(create_curve_tube(f"Limb_{i}", [(0, 0, sz), mid, tip], [0.032, 0.020, 0.011], bark_mat, bevel_res=3))
        canopy_anchors.append((tip[0], tip[1], tip[2], 0.17 + rng.uniform(0.0, 0.05)))

        sub_ang = ang + (0.62 if i % 2 == 0 else -0.62)
        sub_tip = (mid[0] + math.cos(sub_ang) * 0.16, mid[1] + math.sin(sub_ang) * 0.16, sz + 0.20)
        bark_objs.append(create_curve_tube(f"SubLimb_{i}", [mid, sub_tip], [0.018, 0.009], bark_mat, bevel_res=3))
        canopy_anchors.append((sub_tip[0], sub_tip[1], sub_tip[2], 0.14 + rng.uniform(0.0, 0.03)))

    canopy_objs = []
    for idx, (cx, cy, cz, rad) in enumerate(canopy_anchors):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=rad, location=(cx, cy, cz))
        dome = bpy.context.active_object
        dome.scale = (1.22, 1.12, 0.48)
        dome.rotation_euler = (rng.uniform(-0.18, 0.18), rng.uniform(-0.18, 0.18), rng.uniform(0, math.pi))
        disp = dome.modifiers.new("FoliageNoise", "DISPLACE")
        tex = bpy.data.textures.new(f"FoliageTex_{idx}", type="CLOUDS")
        tex.noise_scale = 0.28
        disp.texture = tex
        disp.strength = 0.068
        dome.data.materials.append(canopy_mat)
        bpy.ops.object.shade_smooth()
        canopy_objs.append(dome)

    bark_mesh = convert_to_mesh_and_join(bark_objs, "AncientTree_Bark")
    assign_clean_uvs(bark_mesh, "cylindrical")
    canopy_mesh = convert_to_mesh_and_join(canopy_objs, "AncientTree_Canopy")
    assign_clean_uvs(canopy_mesh, "planar")
    normalize_and_export([bark_mesh, canopy_mesh], "ancient_tree", norm_mode="height")


def build_branch_coral():
    reset_scene()
    rng = random.Random(202)
    coral_mat = make_pbr_material(
        "StaghornCoral", (0.16, 0.50, 0.74), roughness=0.44,
        emission_color=(0.10, 0.56, 0.90), emission_strength=0.48, style="coral", normal_strength=1.0,
    )
    # Porous reef limestone base rock anchoring the coral
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=0.16, location=(0, 0, 0.06))
    base_rock = bpy.context.active_object
    base_rock.scale = (1.25, 1.15, 0.52)
    disp = base_rock.modifiers.new("CoralBaseNoise", "DISPLACE")
    tex = bpy.data.textures.new("CoralBaseTex", type="CLOUDS")
    tex.noise_scale = 0.25
    disp.texture = tex
    disp.strength = 0.045
    base_rock.data.materials.append(coral_mat)

    parts = [
        base_rock,
        create_curve_tube("CoralTrunk", [(0, 0, 0.02), (0.02, 0.01, 0.34), (-0.01, 0.02, 0.62)], [0.105, 0.075, 0.048], coral_mat, bevel_res=4),
    ]
    for i in range(5):
        ang = (i / 5.0) * math.pi * 2.0 + rng.uniform(-0.20, 0.20)
        sp = 0.26 + rng.uniform(0.02, 0.12)
        mid = (math.cos(ang) * sp * 0.52, math.sin(ang) * sp * 0.52, 0.54 + (i % 2) * 0.06)
        tip = (math.cos(ang) * sp, math.sin(ang) * sp, 0.88 + rng.uniform(-0.06, 0.10))
        parts.append(create_curve_tube(f"CoralArm_{i}", [(0, 0, 0.36), mid, tip], [0.056, 0.036, 0.020], coral_mat, bevel_res=3))
        for side in (-1, 1):
            if side == 1 and i % 2 == 1:
                continue
            fork_a = ang + side * 0.58
            f_tip = (mid[0] + math.cos(fork_a) * 0.15, mid[1] + math.sin(fork_a) * 0.15, mid[2] + 0.26)
            parts.append(create_curve_tube(f"CoralFork_{i}_{side}", [mid, f_tip], [0.034, 0.016], coral_mat, bevel_res=3))

    mesh = convert_to_mesh_and_join(parts, "BranchCoral")
    bpy.ops.object.shade_smooth()
    assign_clean_uvs(mesh, "cylindrical")
    normalize_and_export([mesh], "branch_coral", norm_mode="height")


def build_sea_anemone():
    reset_scene()
    rng = random.Random(244)
    anemone_mat = make_pbr_material(
        "BiolumAnemone", (0.14, 0.78, 0.94), roughness=0.32,
        emission_color=(0.14, 0.88, 1.0), emission_strength=0.82, style="anemone",
    )
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.19, depth=0.14, location=(0, 0, 0.07))
    base_col = bpy.context.active_object
    base_col.data.materials.append(anemone_mat)
    parts = [base_col]

    tiers = [(6, 0.14, 0.40, 0.62), (6, 0.09, 0.28, 0.82), (4, 0.05, 0.14, 0.96)]
    for t_idx, (count, r0, sp, h) in enumerate(tiers):
        for i in range(count):
            ang = (i / count) * math.pi * 2.0 + t_idx * 0.38 + rng.uniform(-0.1, 0.1)
            pts = [
                (math.cos(ang) * r0, math.sin(ang) * r0, 0.09),
                (math.cos(ang + 0.18) * sp * 0.5, math.sin(ang + 0.18) * sp * 0.5, h * 0.55),
                (math.cos(ang) * sp, math.sin(ang) * sp, h),
            ]
            parts.append(create_curve_tube(f"Tendril_{t_idx}_{i}", pts, [0.034, 0.020, 0.013], anemone_mat, bevel_res=3))

    mesh = convert_to_mesh_and_join(parts, "SeaAnemone")
    bpy.ops.object.shade_smooth()
    assign_clean_uvs(mesh, "cylindrical")
    normalize_and_export([mesh], "sea_anemone", norm_mode="height")


def build_crystal_cluster():
    reset_scene()
    rng = random.Random(303)
    crys_mat = make_pbr_material(
        "StarlightQuartz", (0.74, 0.88, 0.98), roughness=0.10, metallic=0.16,
        emission_color=(1.0, 1.0, 1.0), emission_strength=0.58, style="crystal", normal_strength=0.85,
    )
    matrix_mat = make_pbr_material(
        "CrystalMatrixRock", (0.14, 0.17, 0.32), roughness=0.86,
        style="basalt", normal_strength=1.0,
    )
    objs = []

    # Dark rocky basalt matrix bed at base of crystal cluster
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.22, location=(0, 0, 0.06))
    mat_rock = bpy.context.active_object
    mat_rock.scale = (1.15, 1.10, 0.42)
    disp = mat_rock.modifiers.new("MatrixNoise", "DISPLACE")
    tex = bpy.data.textures.new("MatrixTex", type="VORONOI")
    tex.noise_scale = 0.32
    disp.texture = tex
    disp.strength = 0.045
    mat_rock.data.materials.append(matrix_mat)
    assign_clean_uvs(mat_rock, "planar")

    def add_prism(radius, height, loc, rot_euler):
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=6,
            radius1=radius, radius2=radius * 0.86, depth=height * 0.72,
            matrix=Matrix.Translation((0, 0, height * 0.36)),
        )
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=True, segments=6,
            radius1=radius * 0.86, radius2=0.0, depth=height * 0.28,
            matrix=Matrix.Translation((0, 0, height * 0.86)),
        )
        me = bpy.data.meshes.new("Prism")
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new("Prism", me)
        obj.location = loc
        obj.rotation_euler = rot_euler
        obj.data.materials.append(crys_mat)
        bpy.context.collection.objects.link(obj)
        objs.append(obj)

    add_prism(0.165, 1.0, (0, 0, 0.02), Euler((0.04, -0.04, 0.2)))
    for i in range(7):
        ang = (i / 7.0) * math.pi * 2.0 + rng.uniform(-0.22, 0.22)
        tilt = rng.uniform(0.22, 0.52)
        h = rng.uniform(0.38, 0.78)
        r = rng.uniform(0.065, 0.12)
        off = 0.11 + (i % 2) * 0.04
        add_prism(r, h, (math.cos(ang) * off, math.sin(ang) * off, 0.02), Euler((-math.sin(ang) * tilt, math.cos(ang) * tilt, ang)))

    crys_mesh = convert_to_mesh_and_join(objs, "CrystalCluster_Quartz")
    assign_clean_uvs(crys_mesh, "cylindrical")
    normalize_and_export([mat_rock, crys_mesh], "crystal_cluster", norm_mode="height")


def build_star_lotus():
    reset_scene()
    petal_mat = make_pbr_material(
        "StarLotusPetal", (0.34, 0.66, 1.0), roughness=0.24,
        emission_color=(0.26, 0.60, 1.0), emission_strength=0.52, style="lotus",
    )
    sepal_mat = make_pbr_material(
        "StarLotusSepal", (0.12, 0.26, 0.44), roughness=0.46,
        style="canopy",
    )
    core_mat = make_pbr_material(
        "StarLotusCore", (1.0, 0.88, 0.54), roughness=0.28,
        emission_color=(1.0, 0.86, 0.44), emission_strength=1.10, style="lotus",
    )
    petal_objs = []
    sepal_objs = []

    # Outer calyx sepals
    for i in range(6):
        ang = (i / 6.0) * math.pi * 2.0 + 0.18
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=4, y_subdivisions=5, size=1.0)
        s = bpy.context.active_object
        for v in s.data.vertices:
            u = v.co.x * 2.0
            t = v.co.y + 0.5
            prof = math.sin(pow(t, 0.68) * math.pi) * 0.10
            rad_out = math.sin(t * math.pi * 0.5) * 0.44 + 0.06
            up_z = t * 0.08 + (1.0 - u * u) * 0.015
            v.co = Vector((u * prof, rad_out, up_z))
        s.rotation_euler = (0.0, 0.0, ang)
        s.data.materials.append(sepal_mat)
        bpy.ops.object.shade_smooth()
        sepal_objs.append(s)

    for tier, count, tilt, length, width in [(0, 8, 1.05, 0.46, 0.24), (1, 6, 0.60, 0.36, 0.18)]:
        for i in range(count):
            ang = (i / count) * math.pi * 2.0 + tier * 0.26
            bpy.ops.mesh.primitive_grid_add(x_subdivisions=5, y_subdivisions=7, size=1.0)
            p = bpy.context.active_object
            for v in p.data.vertices:
                u = v.co.x * 2.0
                t = v.co.y + 0.5
                prof = math.sin(pow(t, 0.72) * math.pi) * width * 0.5
                rad_out = math.sin(t * math.pi * 0.5) * length * math.sin(tilt) + 0.10
                up_z = t * length * math.cos(tilt) + (1.0 - u * u) * 0.025
                v.co = Vector((u * prof, rad_out, up_z))
            p.rotation_euler = (0.0, 0.0, ang)
            p.data.materials.append(petal_mat)
            bpy.ops.object.shade_smooth()
            petal_objs.append(p)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=10, radius=0.10, location=(0, 0, 0.08))
    core = bpy.context.active_object
    core.scale = (1.0, 1.0, 0.7)
    core.data.materials.append(core_mat)
    assign_clean_uvs(core, "planar")

    sepals_mesh = convert_to_mesh_and_join(sepal_objs, "StarLotus_Sepals")
    assign_clean_uvs(sepals_mesh, "planar")
    petals_mesh = convert_to_mesh_and_join(petal_objs, "StarLotus_Petals")
    assign_clean_uvs(petals_mesh, "planar")
    normalize_and_export([sepals_mesh, petals_mesh, core], "star_lotus", norm_mode="width")


def build_glow_mushroom():
    reset_scene()
    cap_mat = make_pbr_material(
        "GlowMushCap", (0.10, 0.56, 0.46), roughness=0.38,
        emission_color=(0.22, 0.94, 0.76), emission_strength=0.60, style="mush_cap", normal_strength=0.95,
    )
    gill_mat = make_pbr_material(
        "GlowMushGills", (0.18, 0.90, 0.70), roughness=0.34,
        emission_color=(0.22, 0.96, 0.78), emission_strength=0.98, style="mush_gills",
    )
    stalk_mat = make_pbr_material(
        "GlowMushStalk", (0.36, 0.50, 0.46), roughness=0.74,
        emission_color=(0.10, 0.44, 0.36), emission_strength=0.16, style="bark",
    )

    cap_objs = []
    gill_objs = []
    stalk_objs = []

    def add_mushroom(offset_xy, scale, rot_z):
        ox, oy = offset_xy
        cap_r = 0.48 * scale
        cap_z = 0.56 * scale

        bm_cap = bmesh.new()
        rings = 12
        segs = 32
        ring_verts = []
        for ir in range(1, rings + 1):
            u = ir / rings
            r = math.sin(u * math.pi * 0.53) * cap_r
            z_base = cap_z + math.cos(u * math.pi * 0.53) * 0.24 * scale - 0.08 * scale
            r_norm = min(1.0, r / cap_r)
            row = []
            for iseg in range(segs):
                ang = (iseg / segs) * math.pi * 2.0 + rot_z
                scallop = (math.sin(ang * 7.0) * 0.022 + math.cos(ang * 12.0) * 0.009) * (r_norm * r_norm) * scale
                row.append(bm_cap.verts.new((ox + math.cos(ang) * r, oy + math.sin(ang) * r, z_base + scallop)))
            ring_verts.append(row)

        apex = bm_cap.verts.new((ox, oy, cap_z + 0.16 * scale))
        for iseg in range(segs):
            nxt = (iseg + 1) % segs
            bm_cap.faces.new((apex, ring_verts[0][iseg], ring_verts[0][nxt]))
        for ir in range(rings - 1):
            for iseg in range(segs):
                nxt = (iseg + 1) % segs
                bm_cap.faces.new((ring_verts[ir][iseg], ring_verts[ir + 1][iseg], ring_verts[ir + 1][nxt], ring_verts[ir][nxt]))

        cap_me = bpy.data.meshes.new("Cap")
        bm_cap.to_mesh(cap_me)
        bm_cap.free()
        cap_obj = bpy.data.objects.new("Cap", cap_me)
        cap_obj.data.materials.append(cap_mat)
        bpy.context.collection.objects.link(cap_obj)
        bpy.context.view_layer.objects.active = cap_obj
        cap_obj.select_set(True)
        bpy.ops.object.shade_smooth()
        cap_objs.append(cap_obj)

        bm_gills = bmesh.new()
        uv_layer = bm_gills.loops.layers.uv.verify()
        gill_count = 36 if scale > 0.7 else 24
        rad_segs = 6
        inner_r = 0.072 * scale
        outer_r = cap_r * 0.90
        depth = 0.11 * scale

        for gi in range(gill_count):
            ang = (gi / gill_count) * math.pi * 2.0 + rot_z
            secondary = gi % 2 == 1
            r0 = inner_r + (outer_r - inner_r) * 0.34 if secondary else inner_r
            b_depth = depth * 0.66 if secondary else depth
            ca, sa = math.cos(ang), math.sin(ang)
            px, py = -sa * 0.005 * scale, ca * 0.005 * scale

            col_pairs = []
            for s in range(rad_segs + 1):
                u = s / rad_segs
                r = r0 + (outer_r - r0) * u
                r_norm = r / cap_r
                top_z = cap_z + (0.11 * (1.0 - pow(r_norm, 1.55)) - 0.025) * scale
                belly = math.sin(pow(u, 0.75) * math.pi)
                bot_z = top_z - b_depth * (0.28 + 0.72 * belly)
                wave = math.sin(u * math.pi * 1.5 + gi * 0.7) * 0.008 * u * scale
                wx = ox + ca * r + (px * math.sin(u * math.pi)) + wave * -sa
                wy = oy + sa * r + (py * math.sin(u * math.pi)) + wave * ca
                vt = bm_gills.verts.new((wx, wy, top_z))
                vb = bm_gills.verts.new((wx, wy, bot_z))
                col_pairs.append((u, vt, vb))

            for s in range(rad_segs):
                u0, vt0, vb0 = col_pairs[s]
                u1, vt1, vb1 = col_pairs[s + 1]
                f = bm_gills.faces.new((vt0, vb0, vb1, vt1))
                f.loops[0][uv_layer].uv = (u0, 1.0)
                f.loops[1][uv_layer].uv = (u0, 0.0)
                f.loops[2][uv_layer].uv = (u1, 0.0)
                f.loops[3][uv_layer].uv = (u1, 1.0)

        gills_me = bpy.data.meshes.new("Gills")
        bm_gills.to_mesh(gills_me)
        bm_gills.free()
        gills_obj = bpy.data.objects.new("Gills", gills_me)
        gills_obj.data.materials.append(gill_mat)
        bpy.context.collection.objects.link(gills_obj)
        gill_objs.append(gills_obj)

        sway_x = math.cos(rot_z) * 0.04 * scale
        sway_y = math.sin(rot_z) * 0.04 * scale
        stalk_objs.append(create_curve_tube(
            "Stalk",
            [
                (ox * 0.65, oy * 0.65, 0.0),
                (ox * 0.85 + sway_x, oy * 0.85 + sway_y, cap_z * 0.42),
                (ox - sway_x * 0.5, oy - sway_y * 0.5, cap_z * 0.78),
                (ox, oy, cap_z + 0.04 * scale),
            ],
            [0.10 * scale, 0.068 * scale, 0.056 * scale, 0.052 * scale],
            stalk_mat,
            bevel_res=4,
        ))

    add_mushroom((0.0, 0.0), 1.0, 0.2)
    add_mushroom((0.36, -0.18), 0.46, 1.4)
    add_mushroom((-0.30, 0.24), 0.34, 2.7)

    cap_mesh = convert_to_mesh_and_join(cap_objs, "GlowMushroom_Cap")
    assign_clean_uvs(cap_mesh, "planar")
    gills_mesh = convert_to_mesh_and_join(gill_objs, "GlowMushroom_Gills")
    stalk_mesh = convert_to_mesh_and_join(stalk_objs, "GlowMushroom_Stalk")
    assign_clean_uvs(stalk_mesh, "cylindrical")

    normalize_and_export([cap_mesh, gills_mesh, stalk_mesh], "glow_mushroom", norm_mode="width")


def build_moss_boulder():
    """Realistic stratified weathered mossy boulder cluster (replaces raw icosahedrons)."""
    reset_scene()
    rock_mat = make_pbr_material(
        "MossBoulderMat", (0.24, 0.33, 0.31), roughness=0.84,
        emission_color=(0.08, 0.42, 0.32), emission_strength=0.14, style="moss_rock", normal_strength=1.1,
    )
    specs = [
        ((0.0, 0.0, 0.22), (1.18, 0.92, 0.68), (0.08, -0.10, 0.25), 0.42, 11),
        ((0.36, 0.16, 0.12), (0.95, 0.82, 0.58), (-0.12, 0.16, 1.1), 0.24, 23),
        ((-0.32, -0.18, 0.10), (0.88, 1.02, 0.54), (0.14, 0.08, 2.4), 0.20, 37),
    ]
    objs = []
    for idx, (loc, sc, rot, rad, seed) in enumerate(specs):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=rad, location=loc)
        rock = bpy.context.active_object
        bm = bmesh.new()
        bm.from_mesh(rock.data)
        for v in bm.verts:
            p = v.co
            n1 = math.sin(p.x * 5.2 + seed) * math.cos(p.y * 4.8 - seed * 0.7) * math.sin(p.z * 6.1 + seed * 1.3)
            n2 = math.sin((p.x + p.z) * 10.5 + seed * 2.1) * 0.32
            # Flatten bottom slightly and bevel planar facets
            disp = 1.0 + 0.24 * (n1 + n2)
            v.co = Vector((p.x * disp * sc[0], p.y * disp * sc[1], max(-rad * 0.42, p.z * disp * sc[2])))
        bm.to_mesh(rock.data)
        bm.free()
        rock.rotation_euler = rot
        rock.data.materials.append(rock_mat)
        bpy.ops.object.shade_smooth()
        objs.append(rock)

    mesh = convert_to_mesh_and_join(objs, "MossBoulder")
    assign_clean_uvs(mesh, "planar")
    normalize_and_export([mesh], "moss_boulder", norm_mode="width")


def build_basalt_cliff():
    """Clustered hexagonal volcanic basalt crag spires for ocean trench walls & starlit peaks."""
    reset_scene()
    rng = random.Random(404)
    basalt_mat = make_pbr_material(
        "VolcanicBasaltMat", (0.15, 0.20, 0.34), roughness=0.78, metallic=0.06,
        style="basalt", normal_strength=1.1,
    )
    objs = []
    cols = [
        (0.0, 0.0, 0.19, 1.00, 0.03),
        (0.18, 0.12, 0.15, 0.76, 0.14),
        (-0.19, 0.10, 0.16, 0.82, 0.12),
        (0.12, -0.18, 0.14, 0.64, 0.16),
        (-0.15, -0.16, 0.15, 0.56, 0.18),
        (0.30, -0.04, 0.12, 0.42, 0.22),
        (-0.28, -0.02, 0.13, 0.48, 0.20),
    ]
    for idx, (cx, cy, r, h, tilt) in enumerate(cols):
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=6,
            radius1=r * 1.12, radius2=r * 0.78, depth=h,
            matrix=Matrix.Translation((0, 0, h * 0.5)),
        )
        # Subtle strata chiseled bevel along top face
        for v in bm.verts:
            if v.co.z > h * 0.72:
                slant = (v.co.x * 0.28 - v.co.y * 0.20)
                v.co.z += slant
        me = bpy.data.meshes.new(f"BasaltCol_{idx}")
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(f"BasaltCol_{idx}", me)
        ang = rng.uniform(0, math.pi * 2)
        obj.location = (cx, cy, 0.0)
        obj.rotation_euler = (math.sin(ang) * tilt, math.cos(ang) * tilt, ang * 0.5)
        obj.data.materials.append(basalt_mat)
        bpy.context.collection.objects.link(obj)
        objs.append(obj)

    mesh = convert_to_mesh_and_join(objs, "BasaltCliff")
    assign_clean_uvs(mesh, "cylindrical")
    normalize_and_export([mesh], "basalt_cliff", norm_mode="height")


def main():
    ensure_dirs()
    build_ancient_tree()
    build_branch_coral()
    build_sea_anemone()
    build_crystal_cluster()
    build_star_lotus()
    build_glow_mushroom()
    build_moss_boulder()
    build_basalt_cliff()


if __name__ == "__main__":
    main()
