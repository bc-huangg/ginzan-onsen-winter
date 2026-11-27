"""
Blender 5.3.0 Phase 2 Full 110m Infrastructure, Bridges, Shirogane Waterfall Gorge & Collision Proxy:
- South Bridge (bridge_south.glb, Y = -24.0): historic low-arch dark timber & stone-post entrance bridge
- North Bridge (bridge_north.glb, Y = +25.0): dramatic high-arch vermilion bridge with bronze Giboshi
- Full 118m River Corridor (river_corridor_110m.glb, Y in [-50, +68]): continuous dual wet stone
  walkways, 3 bridge openings, stone embankments, 68 angular volcanic snow-capped river boulders,
  and north Shirogane Park viewing terrace (Y = +48..+57)
- Shirogane Waterfall Gorge & Snowy Valley (shirogane_gorge_110m.glb): 22m sculpted dark basalt
  waterfall cliff face (Y = +66..+78), icicle curtains, viewing pavilion shelter & stone lantern,
  full enclosing snowy Yamagata mountain valley (zero horizon void from any angle!)
- Full 110m Watertight 3-Bridge Collision Proxy (collision_proxy_110m.glb)
"""
import math
import random
import bmesh
import bpy
from mathutils import Matrix, Vector

from _hero_helpers import (
    _add_box,
    _add_hanging_chochin,
    _add_icicle_row,
    _add_main_gabled_roof,
    _add_pitched_eave_with_rafters,
    _add_recessed_shoji_window,
    _add_snow_pillow,
    _ensure_collection,
    _new_mesh_obj,
)
from _infra_helpers import bridge_arch_z


def _add_roadside_snowbank(
    bm: bmesh.types.BMesh,
    x_wall: float,
    x_path: float,
    y_min: float,
    y_max: float,
    z_base: float = 0.0,
    thickness: float = 0.34,
    nx: int = 6,
    ny: int = 16,
    seed: int = 42,
):
    """
    Creates a wind-sculpted roadside snowbank that banks high against x_wall and tapers
    organically down to z_base - 0.025 along x_path and both longitudinal ends (zero boxy mattress edges).
    """
    rng = random.Random(seed)
    span_y = max(0.5, y_max - y_min)
    dir_to_path = 1.0 if x_path > x_wall else -1.0
    base_w = abs(x_path - x_wall)
    grid = []

    for iy in range(ny + 1):
        v = iy / ny
        y = y_min + span_y * v
        # Smooth longitudinal taper at both ends so drifts melt naturally into wet cobblestones
        end_fade = math.sin(v * math.pi) ** 0.55
        # Organic width undulation along the street
        w_mod = base_w * (0.76 + 0.24 * math.sin(y * 0.72 + seed * 1.1) + 0.14 * math.cos(y * 1.65 - seed * 0.6))
        w_cur = max(0.18, w_mod * (0.45 + 0.55 * end_fade))
        row = []
        for ix in range(nx + 1):
            u = ix / nx  # 0 = wall/curb side, 1 = footpath edge
            x = x_wall + dir_to_path * w_cur * u
            # Bank profile: thick near wall (u=0..0.35), sloping gracefully to buried edge at u=1
            cross = ((1.0 - u) ** 1.35) * (0.55 + 0.45 * math.sin(min(1.0, u * 1.6) * math.pi * 0.5))
            # Tuck wall edge down slightly at u=0 to sit flush, bury path edge at u=1 and ends at v=0/1
            drift = (
                0.055 * math.sin(y * 1.15 + x * 0.8 + seed)
                + 0.032 * math.cos(y * 2.5 - x * 1.7 + seed * 0.4)
                + rng.uniform(-0.01, 0.01)
            )
            if ix == nx or iy == 0 or iy == ny:
                z = z_base - 0.028
            else:
                h = (thickness * cross + drift * (1.0 - u)) * end_fade
                z = z_base - 0.015 + max(0.0, h)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for iy in range(ny):
        for ix in range(nx):
            v00 = grid[iy][ix]
            v10 = grid[iy][ix + 1]
            v11 = grid[iy + 1][ix + 1]
            v01 = grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01) if dir_to_path > 0 else (v00, v01, v11, v10))
            f.normal_update()
            if f.normal.z < 0.0:
                f.normal_flip()


def build_south_bridge(mats: dict):
    """
    Bridge 1 (South Entrance, placed at (0, -24.0, 0)):
    Classic low-arch historic stone-post & dark cedar bridge welcoming visitors into the valley.
    """
    col = _ensure_collection("Bridge_South")
    bm_deck = bmesh.new()
    bm_timber = bmesh.new()
    bm_stone = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()

    span_half = 3.15
    width_y = 3.60
    half_y = width_y * 0.5
    crown_h = 0.38

    n_planks = 24
    plank_w = (span_half * 2.0) / n_planks
    for i in range(n_planks):
        x0 = -span_half + (i + 0.5) * plank_w
        z0 = bridge_arch_z(x0, span_half, crown_h)
        slope = (bridge_arch_z(x0 + 0.05, span_half, crown_h) - bridge_arch_z(x0 - 0.05, span_half, crown_h)) / 0.10
        mat = Matrix.Translation((x0, 0.0, z0 - 0.04)) @ Matrix.Rotation(-math.atan(slope), 4, "Y") @ Matrix.Diagonal((plank_w * 0.94, width_y, 0.09, 1.0))
        bmesh.ops.create_cube(bm_deck, size=1.0, matrix=mat)

    n_seg = 14
    for y_beam in (-half_y + 0.14, 0.0, +half_y - 0.14):
        for i in range(n_seg):
            xa = -span_half + (span_half * 2.0) * (i / n_seg)
            xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
            xm = (xa + xb) * 0.5
            za = bridge_arch_z(xa, span_half, crown_h) - 0.22
            zb = bridge_arch_z(xb, span_half, crown_h) - 0.22
            seg_len = math.hypot(xb - xa, zb - za) + 0.04
            ang = -math.atan2(zb - za, xb - xa)
            mat = Matrix.Translation((xm, y_beam, (za + zb) * 0.5)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.20, 0.28, 1.0))
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=mat)

    for sx in (-1.0, 1.0):
        _add_box(bm_stone, (sx * (span_half - 0.15), 0.0, -1.02), (0.95, width_y + 0.55, 2.05))

    rail_h = 0.88
    for sy in (-1.0, 1.0):
        ry = sy * (half_y - 0.08)
        for i in range(n_seg):
            xa = -span_half + (span_half * 2.0) * (i / n_seg)
            xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
            xm = (xa + xb) * 0.5
            za = bridge_arch_z(xa, span_half, crown_h)
            zb = bridge_arch_z(xb, span_half, crown_h)
            seg_len = math.hypot(xb - xa, zb - za) + 0.03
            ang = -math.atan2(zb - za, xb - xa)
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=Matrix.Translation((xm, ry, (za + zb) * 0.5 + rail_h)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.14, 0.09, 1.0)))
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=Matrix.Translation((xm, ry, (za + zb) * 0.5 + rail_h * 0.50)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.09, 0.06, 1.0)))
            bmesh.ops.create_cube(bm_stone, size=1.0, matrix=Matrix.Translation((xm, ry, (za + zb) * 0.5 + 0.09)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.22, 0.18, 1.0)))

        # Heavy carved stone corner newel posts with pyramidal caps
        for px in (-span_half + 0.10, 0.0, +span_half - 0.10):
            pz = bridge_arch_z(px, span_half, crown_h)
            _add_box(bm_stone, (px, ry, pz + 0.54), (0.26, 0.26, 1.08), bevel=0.015)
            _add_box(bm_stone, (px, ry, pz + 1.12), (0.32, 0.32, 0.10), bevel=0.01)

        _add_snow_pillow(
            bm_snow, -span_half + 0.05, +span_half - 0.05, ry - 0.08, ry + 0.08,
            lambda x, _y: bridge_arch_z(x, span_half, crown_h) + rail_h + 0.05,
            thickness=0.14, nx=14, ny=3, seed=901 if sy > 0 else 902
        )
        ya, yb = (ry - 0.40, ry - 0.05) if sy > 0 else (ry + 0.05, ry + 0.40)
        _add_snow_pillow(
            bm_snow, -span_half + 0.1, +span_half - 0.1, ya, yb,
            lambda x, _y: bridge_arch_z(x, span_half, crown_h) + 0.02,
            thickness=0.15, nx=12, ny=4, seed=903 if sy > 0 else 904
        )

    for sy in (-1.0, 1.0):
        ry = sy * (half_y + 0.02)
        for bi in range(10):
            ix = -2.4 + 4.8 * (bi / 9)
            iz = bridge_arch_z(ix, span_half, crown_h) - 0.34
            _add_icicle_row(bm_icicle, ix, ry - 0.05, ry + 0.05, iz, spacing=0.22, seed=910 + bi + int(sy * 10))

    objs = [
        _new_mesh_obj("SouthBridge_Deck", bm_deck, mats["bridge_deck"], col, uv_scale=0.55),
        _new_mesh_obj("SouthBridge_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("SouthBridge_Stone", bm_stone, mats["river_stone"], col, uv_scale=0.5),
        _new_mesh_obj("SouthBridge_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.55),
        _new_mesh_obj("SouthBridge_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
    ]
    return col, objs


def build_north_bridge(mats: dict):
    """
    Bridge 3 (North Shirogane Gate, placed at (0, +25.0, 0)):
    Graceful high-arch vermilion-railed Japanese bridge with bronze Giboshi leading toward Shirogane Waterfall!
    """
    col = _ensure_collection("Bridge_North")
    bm_deck = bmesh.new()
    bm_timber = bmesh.new()
    bm_vermilion = bmesh.new()
    bm_bronze = bmesh.new()
    bm_stone = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()

    span_half = 3.20
    width_y = 3.55
    half_y = width_y * 0.5
    crown_h = 0.76  # Distinct taller dramatic arch silhouette!

    n_planks = 28
    plank_w = (span_half * 2.0) / n_planks
    for i in range(n_planks):
        x0 = -span_half + (i + 0.5) * plank_w
        z0 = bridge_arch_z(x0, span_half, crown_h)
        slope = (bridge_arch_z(x0 + 0.05, span_half, crown_h) - bridge_arch_z(x0 - 0.05, span_half, crown_h)) / 0.10
        mat = Matrix.Translation((x0, 0.0, z0 - 0.04)) @ Matrix.Rotation(-math.atan(slope), 4, "Y") @ Matrix.Diagonal((plank_w * 0.94, width_y, 0.09, 1.0))
        bmesh.ops.create_cube(bm_deck, size=1.0, matrix=mat)

    n_seg = 16
    for y_beam in (-half_y + 0.14, -half_y * 0.36, +half_y * 0.36, +half_y - 0.14):
        for i in range(n_seg):
            xa = -span_half + (span_half * 2.0) * (i / n_seg)
            xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
            xm = (xa + xb) * 0.5
            za = bridge_arch_z(xa, span_half, crown_h) - 0.24
            zb = bridge_arch_z(xb, span_half, crown_h) - 0.24
            seg_len = math.hypot(xb - xa, zb - za) + 0.04
            ang = -math.atan2(zb - za, xb - xa)
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=Matrix.Translation((xm, y_beam, (za + zb) * 0.5)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.19, 0.28, 1.0)))

    for sx in (-1.0, 1.0):
        _add_box(bm_stone, (sx * (span_half - 0.15), 0.0, -1.02), (0.95, width_y + 0.55, 2.05))

    rail_h = 0.96
    for sy in (-1.0, 1.0):
        ry = sy * (half_y - 0.08)
        for i in range(n_seg):
            xa = -span_half + (span_half * 2.0) * (i / n_seg)
            xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
            xm = (xa + xb) * 0.5
            za = bridge_arch_z(xa, span_half, crown_h)
            zb = bridge_arch_z(xb, span_half, crown_h)
            seg_len = math.hypot(xb - xa, zb - za) + 0.03
            ang = -math.atan2(zb - za, xb - xa)
            bmesh.ops.create_cube(bm_vermilion, size=1.0, matrix=Matrix.Translation((xm, ry, (za + zb) * 0.5 + rail_h)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.13, 0.09, 1.0)))
            bmesh.ops.create_cube(bm_vermilion, size=1.0, matrix=Matrix.Translation((xm, ry, (za + zb) * 0.5 + rail_h * 0.55)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.08, 0.06, 1.0)))
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=Matrix.Translation((xm, ry, (za + zb) * 0.5 + 0.08)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.18, 0.16, 1.0)))

        post_xs = (-span_half + 0.08, -span_half * 0.5, 0.0, +span_half * 0.5, +span_half - 0.08)
        for idx, px in enumerate(post_xs):
            pz = bridge_arch_z(px, span_half, crown_h)
            ph = rail_h + (0.14 if idx in (0, 4) else 0.06)
            _add_box(bm_vermilion, (px, ry, pz + ph * 0.5), (0.16, 0.16, ph), bevel=0.01)
            z_cap = pz + ph
            bmesh.ops.create_cone(bm_bronze, cap_ends=True, segments=14, radius1=0.09, radius2=0.084, depth=0.11, matrix=Matrix.Translation((px, ry, z_cap + 0.055)))
            bmesh.ops.create_uvsphere(bm_bronze, u_segments=14, v_segments=10, radius=0.09, matrix=Matrix.Translation((px, ry, z_cap + 0.14)) @ Matrix.Diagonal((1.0, 1.0, 1.15, 1.0)))
            bmesh.ops.create_cone(bm_bronze, cap_ends=True, segments=14, radius1=0.052, radius2=0.008, depth=0.09, matrix=Matrix.Translation((px, ry, z_cap + 0.255)))

        for bi in range(20):
            bx = -span_half + 0.28 + (span_half * 2.0 - 0.56) * (bi / 19)
            bz = bridge_arch_z(bx, span_half, crown_h)
            _add_box(bm_vermilion, (bx, ry, bz + rail_h * 0.5), (0.044, 0.044, rail_h - 0.12))

        _add_snow_pillow(
            bm_snow, -span_half + 0.05, +span_half - 0.05, ry - 0.07, ry + 0.07,
            lambda x, _y: bridge_arch_z(x, span_half, crown_h) + rail_h + 0.048,
            thickness=0.14, nx=16, ny=3, seed=941 if sy > 0 else 942
        )
        ya, yb = (ry - 0.40, ry - 0.04) if sy > 0 else (ry + 0.04, ry + 0.40)
        _add_snow_pillow(
            bm_snow, -span_half + 0.1, +span_half - 0.1, ya, yb,
            lambda x, _y: bridge_arch_z(x, span_half, crown_h) + 0.015,
            thickness=0.15, nx=14, ny=4, seed=943 if sy > 0 else 944
        )

    for sy in (-1.0, 1.0):
        ry = sy * (half_y + 0.02)
        for bi in range(10):
            ix = -2.5 + 5.0 * (bi / 9)
            iz = bridge_arch_z(ix, span_half, crown_h) - 0.35
            _add_icicle_row(bm_icicle, ix, ry - 0.05, ry + 0.05, iz, spacing=0.22, seed=960 + bi + int(sy * 10))

    objs = [
        _new_mesh_obj("NorthBridge_Deck", bm_deck, mats["bridge_deck"], col, uv_scale=0.55),
        _new_mesh_obj("NorthBridge_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("NorthBridge_Vermilion", bm_vermilion, mats["wood_vermilion"], col, uv_scale=0.65),
        _new_mesh_obj("NorthBridge_Giboshi", bm_bronze, mats["bronze_giboshi"], col, smooth=True),
        _new_mesh_obj("NorthBridge_Abutments", bm_stone, mats["river_stone"], col, uv_scale=0.5),
        _new_mesh_obj("NorthBridge_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.55),
        _new_mesh_obj("NorthBridge_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
    ]
    return col, objs


def build_river_corridor_110m(mats: dict):
    """
    Full 118m Ginzan River Corridor (Y in [-50, +68]):
    - Dual wet stone walkways with openings for ALL THREE bridges (Y = -24, -2, +25)
    - North Shirogane Waterfall Viewing Terrace Plaza (Y = +47..+56) spanning across the river head!
    - 68 angular volcanic andesite river boulders with snow hats
    - Continuous riverside railings, curb snowdrifts, foundation snowbanks & icicles.
    """
    col = _ensure_collection("River_Corridor_110m")
    bm_pave = bmesh.new()
    bm_stone = bmesh.new()
    bm_boulders = bmesh.new()
    bm_timber = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()

    y_min, y_max = -50.0, +56.0
    corridor_len = y_max - y_min
    river_half = 2.75

    # 1. Dual Wet Stone Walkways (West & East, Y in [-50, +56])
    for sx in (-1.0, 1.0):
        x0 = sx * river_half
        x1 = sx * 7.6
        xa, xb = (min(x0, x1), max(x0, x1))
        nx, ny = 8, 108
        grid = []
        for ix in range(nx + 1):
            x = xa + (xb - xa) * (ix / nx)
            row = []
            for iy in range(ny + 1):
                y = y_min + corridor_len * (iy / ny)
                u = ix / nx
                z = 0.025 * math.sin(u * math.pi)
                row.append(bm_pave.verts.new((x, y, z)))
            grid.append(row)
        for ix in range(nx):
            for iy in range(ny):
                bm_pave.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))

        # Stone curb capstone & stacked stone river embankment wall (extends into waterfall basin to Y = +68)
        emb_len = 118.0
        emb_cy = 9.0  # [-50, +68]
        _add_box(bm_stone, (sx * (river_half + 0.14), emb_cy, 0.05), (0.34, emb_len, 0.16))
        _add_box(bm_stone, (sx * (river_half + 0.35), emb_cy, -1.05), (0.75, emb_len, 2.15))
        for by in range(-46, 56, 6):
            _add_box(bm_stone, (sx * (river_half + 0.02), float(by), -1.08), (0.18, 0.55, 2.08))

        # Riverside railings leaving clean openings for South (-24), Main (-2), North (+25) bridges
        rail_spans = [(-48.0, -25.95), (-22.05, -4.15), (+0.15, +23.05), (+26.95, +49.0)]
        for r_start, r_end in rail_spans:
            r_len = r_end - r_start
            rm = (r_start + r_end) * 0.5
            rx = sx * (river_half + 0.16)
            _add_box(bm_timber, (rx, rm, 0.86), (0.11, r_len, 0.08), bevel=0.01)
            _add_box(bm_timber, (rx, rm, 0.46), (0.07, r_len, 0.06))
            n_posts = max(3, int(r_len / 2.3))
            for pi in range(n_posts + 1):
                py = r_start + r_len * (pi / n_posts)
                _add_box(bm_timber, (rx, py, 0.48), (0.13, 0.13, 0.92))
            _add_snow_pillow(
                bm_snow, rx - 0.06, rx + 0.06, r_start, r_end,
                lambda _x, _y: 0.90, thickness=0.12, nx=3, ny=max(8, int(r_len * 0.9)), seed=1500 + int(sx * 10 + r_start)
            )
            x_curb_wall = rx + (0.04 if sx > 0 else -0.04)
            x_curb_path = rx + (-0.64 if sx > 0 else +0.64)
            _add_roadside_snowbank(
                bm_snow, x_curb_wall, x_curb_path, r_start + 0.15, r_end - 0.15,
                z_base=0.0, thickness=0.26, nx=6, ny=max(10, int(r_len * 0.85)), seed=1520 + int(sx * 10 + r_start)
            )

        # Building-side roadside snowbanks (skipping Hero entrances cleanly, smoothly tapered into wet pavement)
        b_spans = [(-48.0, -20.0), (-15.0, -4.5), (+0.5, +11.0), (+19.0, +46.0)]
        for bs, be in b_spans:
            x_b_wall = sx * 7.25
            x_b_path = sx * 5.72
            _add_roadside_snowbank(
                bm_snow, x_b_wall, x_b_path, bs, be,
                z_base=0.0, thickness=0.38, nx=6, ny=max(12, int((be - bs) * 0.8)), seed=1560 + int(sx * 15 + bs)
            )

        _add_icicle_row(bm_icicle, sx * (river_half - 0.02), -44.0, +48.0, -0.05, spacing=1.15, seed=1590 + int(sx * 5))

    # 2. North Shirogane Waterfall Viewing Terrace Deck spanning the river at Y in [+49.0, +55.5]!
    _add_box(bm_pave, (0.0, +52.25, 0.02), (14.8, 6.5, 0.18))
    _add_box(bm_stone, (0.0, +55.55, -0.95), (15.0, 0.65, 2.25))  # North terrace retaining wall facing waterfall pool
    # Viewing rail facing the Shirogane Waterfall!
    _add_box(bm_timber, (0.0, +55.35, 0.90), (14.2, 0.12, 0.09), bevel=0.01)
    _add_box(bm_timber, (0.0, +55.35, 0.48), (14.2, 0.08, 0.06))
    for i in range(9):
        px = -6.8 + 13.6 * (i / 8)
        _add_box(bm_timber, (px, +55.35, 0.48), (0.14, 0.14, 0.94))
    _add_snow_pillow(bm_snow, -7.0, +7.0, +55.28, +55.44, lambda _x, _y: 0.95, thickness=0.14, nx=14, ny=3, seed=1610)
    # Terrace north-edge snowdrifts
    _add_snow_pillow(bm_snow, -7.2, -2.5, +54.6, +55.3, lambda _x, _y: 0.08, thickness=0.28, nx=6, ny=3, seed=1611)
    _add_snow_pillow(bm_snow, +2.5, +7.2, +54.6, +55.3, lambda _x, _y: 0.08, thickness=0.28, nx=6, ny=3, seed=1612)

    # 3. Submerged Riverbed & 68 Sculpted Volcanic Andesite Boulders with Snow Caps (including Waterfall Pool!)
    _add_box(bm_stone, (0.0, +9.0, -2.05), (river_half * 2.4, 122.0, 0.25))
    rng = random.Random(1612)
    for b_idx in range(68):
        if b_idx < 52:
            side = rng.choice([-1.0, 1.0])
            bx = side * rng.uniform(1.38, 2.42)
            by = rng.uniform(-44.0, +48.0)
            rx, ry, rz = rng.uniform(0.30, 0.62), rng.uniform(0.35, 0.72), rng.uniform(0.26, 0.48)
            bz = -1.62 + rng.uniform(0.0, 0.28)
        else:
            # Larger dramatic plunge-pool boulders flanking Shirogane Waterfall basin (Y = +57..+67)
            side = rng.choice([-1.0, 1.0])
            bx = side * rng.uniform(1.8, 5.2)
            by = rng.uniform(+57.0, +67.5)
            rx, ry, rz = rng.uniform(0.65, 1.45), rng.uniform(0.75, 1.60), rng.uniform(0.55, 1.15)
            bz = -1.45 + rng.uniform(0.0, 0.45)

        rot_z = rng.uniform(0, math.pi)
        ret = bmesh.ops.create_icosphere(bm_boulders, subdivisions=3, radius=1.0)
        c_rot, s_rot = math.cos(rot_z), math.sin(rot_z)
        max_z_b = -999.0
        for v in ret["verts"]:
            p = v.co
            crag = (
                0.20 * math.sin(p.x * 3.1 + b_idx * 1.7) * math.cos(p.y * 2.8 - b_idx)
                + 0.14 * math.cos(p.z * 4.3 + p.x * 3.7 + b_idx * 0.5)
                + 0.09 * math.sin((p.x - p.y + p.z) * 6.2 + b_idx * 2.3)
            )
            scale_r = 1.0 + crag
            lx, ly = p.x * rx * scale_r, p.y * ry * scale_r
            lz = (p.z * (0.72 if p.z < 0 else 1.0)) * rz * scale_r
            wx = bx + lx * c_rot - ly * s_rot
            wy = by + lx * s_rot + ly * c_rot
            wz = bz + lz
            v.co = Vector((wx, wy, wz))
            if wz > max_z_b:
                max_z_b = wz

        if max_z_b > -1.25:
            cap_r = min(rx, ry) * 0.68
            cap_h = rng.uniform(0.09, 0.18)
            cap_ret = bmesh.ops.create_icosphere(bm_snow, subdivisions=2, radius=1.0)
            for sv in cap_ret["verts"]:
                sp = sv.co
                s_crag = 1.0 + 0.12 * math.sin(sp.x * 4.0 + b_idx) * math.cos(sp.y * 4.0)
                sv.co = Vector((bx + sp.x * cap_r * s_crag, by + sp.y * cap_r * 1.05 * s_crag, max_z_b - 0.04 + max(-0.02, sp.z) * cap_h))

    objs = [
        _new_mesh_obj("Walkway_WetStone", bm_pave, mats["wet_stone"], col, uv_scale=0.55),
        _new_mesh_obj("River_EmbankmentStone", bm_stone, mats["river_stone"], col, uv_scale=0.45),
        _new_mesh_obj("River_BouldersWet", bm_boulders, mats["river_boulder"], col, smooth=False, uv_scale=0.9),
        _new_mesh_obj("River_RailingsTimber", bm_timber, mats["wood_timber"], col, uv_scale=0.7),
        _new_mesh_obj("Corridor_SnowDrifts", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.65),
        _new_mesh_obj("Embankment_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
    ]
    return col, objs


def build_shirogane_gorge_and_valley(mats: dict):
    """
    Full 110m Enclosing Yamagata Snow Valley + Iconic Shirogane Waterfall Basalt Gorge (North Terminus, Y = +64..+95):
    - 20m-tall sculpted dark volcanic basalt waterfall amphitheater cliff with frozen snow ledges & giant icicles
    - Traditional wooden Shirogane Park viewing pavilion & warm stone lantern at terrace corner (X = -5.5, Y = +51.5)
    - Graceful snow-blanketed Yamagata mountain ridges encircling BOTH north and south horizons with
      high-elevation organic snow-cedar silhouettes (zero cones blocking the central street!).
    """
    col = _ensure_collection("Shirogane_Gorge_110m")
    bm_terrain = bmesh.new()
    bm_snow = bmesh.new()
    bm_cliff = bmesh.new()
    bm_icicle = bmesh.new()
    bm_planks = bmesh.new()
    bm_timber = bmesh.new()
    bm_vermilion = bmesh.new()
    bm_shikkui = bmesh.new()
    bm_roof = bmesh.new()
    bm_stone = bmesh.new()
    bm_glow = bmesh.new()
    bm_interior = bmesh.new()
    bm_shoji_soft = bmesh.new()
    bm_shoji_dim = bmesh.new()
    bm_chochin = bmesh.new()
    bm_iron = bmesh.new()
    bm_cedar = bmesh.new()
    bm_trunk = bmesh.new()

    # 1. Sculpted Enclosing Yamagata Snow Valley Terrain (Dedicated mesh with guaranteed upward +Z normals!)
    def valley_height(x: float, y: float) -> float:
        ax = abs(x)
        # Keep central river & waterfall plunge channel strictly submerged
        if ax < 3.55 and -52.0 <= y <= 69.5:
            return -2.4

        # Smoothly pinch inner valley clearance behind South Entrance (Y < -36)
        # and North Shirogane Park (Y in [+45.5, +58.5]) with broad natural slopes (no pointy peaks!)
        pinch = 0.0
        if y < -36.0:
            t_s = min(1.0, (-36.0 - y) / 9.0)
            pinch = t_s * t_s * (3.0 - 2.0 * t_s)
            inner_x = 16.2 - 6.6 * pinch  # 16.2 -> 9.6 behind south entrance walls
        elif y > 45.5:
            if y <= 58.0:
                t_n = min(1.0, (y - 45.5) / 7.5)
                pinch = t_n * t_n * (3.0 - 2.0 * t_n)
                inner_x = 16.2 - 5.4 * pinch  # 16.2 -> 10.8 behind continuous basalt wings
            else:
                t_p = min(1.0, (y - 58.0) / 8.5)
                t_p = t_p * t_p * (3.0 - 2.0 * t_p)
                pinch = 1.0 - t_p
                inner_x = 10.8 + 4.8 * t_p  # 10.8 -> 15.6 opening cleanly around waterfall pool
        else:
            inner_x = 16.2

        dx_slope = max(0.0, ax - inner_x)
        dy_north = max(0.0, y - 69.5)
        # Keep the south mountain river corridor gently open to Y=-54 before rising into wooded valley hills
        dy_south = max(0.0, -54.0 - y)
        if dx_slope <= 0.0 and dy_north <= 0.0 and dy_south <= 0.0:
            return -2.4

        h_side = (dx_slope ** 1.08) * 0.23
        h_north = (dy_north ** 1.18) * 0.56
        # Carve a subtle river valley notch along X=0 on the south horizon so it reads as a continuing mountain gorge
        south_notch = 0.42 + 0.58 * min(1.0, (ax / 18.0) ** 1.4)
        h_south = (dy_south ** 1.06) * 0.18 * south_notch
        ridge = (
            2.1 * math.sin(x * 0.055 + y * 0.045)
            + 1.2 * math.cos(x * 0.11 - y * 0.08)
            + (4.2 * math.sin(x * 0.072 - 0.65) + 2.8 * math.cos(x * 0.145 + y * 0.032)) * min(1.0, dy_north / 18.0)
        )
        shoulder_fade = min(1.0, max(dx_slope / 10.0, dy_north / 10.0, dy_south / 10.0))
        base_z = -1.8 + 1.15 * pinch * min(1.0, dx_slope / 5.0)
        return base_z + max(h_side, h_north, h_south) + ridge * shoulder_fade

    nx, ny = 64, 76
    x_min, x_max = -105.0, +105.0
    y_min, y_max = -98.0, +112.0
    grid = []
    for ix in range(nx + 1):
        x = x_min + (x_max - x_min) * (ix / nx)
        row = []
        for iy in range(ny + 1):
            y = y_min + (y_max - y_min) * (iy / ny)
            row.append(bm_terrain.verts.new((x, y, valley_height(x, y))))
        grid.append(row)
    for ix in range(nx):
        for iy in range(ny):
            f = bm_terrain.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))
            f.normal_update()
            if f.normal.z < 0.0:
                f.normal_flip()

    # 2. Continuous Watertight Horseshoe Basalt Cliff Amphitheater (Y = +59..+73, Z = -2.6..+19.5m)
    # Replaces disconnected sphere blobs (eliminating the right-side triangle hole & floating mushroom snow caps!)
    rng = random.Random(2026)
    n_arc = 52
    n_h = 22
    cliff_front = []
    cliff_back = []
    crest_pts = []

    def cliff_crest_height(u_arc: float) -> float:
        # u_arc in [0, 1], 0.5 = waterfall spout (~14.5m), rugged asymmetric Yamagata basalt crags tapering into valley wings
        dist_center = abs(u_arc - 0.5) * 2.0  # 0 at waterfall, 1 at outer gorge wings
        spout_notch = 1.0 - 0.17 * math.exp(-((dist_center / 0.15) ** 2))
        wing_blend = math.cos(max(0.0, (dist_center - 0.34) / 0.66) * math.pi * 0.5) ** 1.25
        asym_peak = 1.85 * math.sin(u_arc * 6.8 - 0.55) * wing_blend
        crag_crest = (
            1.35 * math.sin(u_arc * 19.0 + 0.6)
            + 0.88 * math.cos(u_arc * 37.0 - 1.2)
            + 0.46 * math.sin(u_arc * 63.0 + 2.1)
        ) * wing_blend
        return 1.2 + (16.2 * spout_notch * wing_blend) + asym_peak + crag_crest

    for ia in range(n_arc + 1):
        u = ia / n_arc
        # Sweep from West wing (-17.5, +59.5) through North Waterfall Back (0, +68.8) to East wing (+17.5, +59.5)
        ang = (u - 0.5) * math.pi * 0.94
        sin_a = math.sin(ang)
        cos_a = math.cos(ang)

        # Base horseshoe centerline; waterfall slot (|X| < 2.2) stays cleanly behind waterfall Y=+67.8
        base_x = sin_a * 17.8
        # Flanking buttresses jut subtly forward around |u - 0.5| ~ 0.18 to frame the cascade dramatically
        buttress = 2.6 * math.exp(-(((abs(u - 0.5) - 0.17) / 0.09) ** 2))
        base_y = 57.5 + cos_a * 11.4 - buttress
        h_top = cliff_crest_height(u)

        front_col = []
        back_col = []
        for ih in range(n_h + 1):
            v = ih / n_h  # 0 = plunge pool floor (-2.6m), 1 = crest (h_top)
            z = -2.6 + (h_top + 2.6) * v

            # Columnar basalt flutes + fractured horizontal rock strata + jagged ledge steps
            flute = (
                0.78 * math.sin(u * 44.0 + v * 1.6)
                + 0.48 * math.cos(u * 82.0 - v * 2.6)
                + 0.58 * math.sin(v * 18.0 + u * 11.0) * (1.0 - 0.30 * v)
                + 0.28 * math.cos(u * 126.0 + v * 9.0)
            )
            # Keep central waterfall backing rock strictly behind Y = +68.3 so cascade never clips or shows gaps
            spout_mask = math.exp(-((base_x / 2.6) ** 2))
            ledge_step = (1.05 * math.sin(v * math.pi) - 1.15 * (v ** 1.7)) * (1.0 - 0.55 * spout_mask)
            radial_offset = flute * (1.0 - 0.45 * spout_mask) + ledge_step

            # Push face inward toward canyon center (-sin_a, -cos_a)
            fx = base_x - sin_a * radial_offset
            fy = base_y - cos_a * radial_offset
            if abs(fx) < 2.35 and fy < 68.35:
                fy = 68.35 + 0.18 * math.sin(z * 1.3 + fx * 2.1)

            # Solid backing shell 5.5m behind cliff face to guarantee zero light leaks from any angle
            bx = base_x + sin_a * 5.2
            by = base_y + cos_a * 5.2
            bz = max(-2.6, z - (0.0 if ih < n_h else 0.4))

            front_col.append(bm_cliff.verts.new((fx, fy, z)))
            back_col.append(bm_cliff.verts.new((bx, by, bz)))
            if ih == n_h:
                crest_pts.append((fx, fy, z, bx, by, base_x, u))

        cliff_front.append(front_col)
        cliff_back.append(back_col)

    for ia in range(n_arc):
        for ih in range(n_h):
            # Front canyon wall (faces toward plaza / river)
            bm_cliff.faces.new((
                cliff_front[ia][ih],
                cliff_front[ia + 1][ih],
                cliff_front[ia + 1][ih + 1],
                cliff_front[ia][ih + 1],
            ))
            # Solid back wall (faces outward)
            bm_cliff.faces.new((
                cliff_back[ia][ih],
                cliff_back[ia][ih + 1],
                cliff_back[ia + 1][ih + 1],
                cliff_back[ia + 1][ih],
            ))
        # Top rock rim cap connecting front crest to back shell
        bm_cliff.faces.new((
            cliff_front[ia][n_h],
            cliff_front[ia + 1][n_h],
            cliff_back[ia + 1][n_h],
            cliff_back[ia][n_h],
        ))

    # Continuous sculpted snow blanket hugging the basalt cliff crest & blending smoothly back into snow valley
    n_snow_d = 6
    crest_snow_grid = []
    for ia in range(n_arc + 1):
        fx, fy, fz, bx, by, base_x, u = crest_pts[ia]
        ang = (u - 0.5) * math.pi * 0.94
        sin_a, cos_a = math.sin(ang), math.cos(ang)
        spout_gap = 1.0 - 0.80 * math.exp(-((base_x / 2.2) ** 2))
        wing_fade = math.sin(u * math.pi) ** 0.5
        row = []
        for idp in range(n_snow_d + 1):
            t = idp / n_snow_d
            if idp == 0:
                sx = fx - sin_a * 0.12
                sy = fy - cos_a * 0.12
                sz = fz - 0.42
            else:
                sx = fx + (bx - fx) * (t * 1.65)
                sy = fy + (by - fy) * (t * 1.65)
                drift_h = (0.58 * math.sin(min(1.0, t * 1.35) * math.pi) + 0.22 * math.sin(u * 23.0 + t * 5.0)) * spout_gap * wing_fade
                val_z = valley_height(sx, sy)
                sz = fz * (1.0 - t * 0.72) + val_z * (t * 0.72) + max(0.02, drift_h)
            row.append(bm_snow.verts.new((sx, sy, sz)))
        crest_snow_grid.append(row)

    for ia in range(n_arc):
        for idp in range(n_snow_d):
            f = bm_snow.faces.new((
                crest_snow_grid[ia][idp],
                crest_snow_grid[ia + 1][idp],
                crest_snow_grid[ia + 1][idp + 1],
                crest_snow_grid[ia][idp + 1],
            ))
            f.normal_update()
            if f.normal.z < 0.0:
                f.normal_flip()

    # Restrained frozen winter icicle clusters anchored onto the cliff overhang flanking the waterfall
    for idx_c, (fx, fy, fz, _bx, _by, _base_x, _u) in enumerate(crest_pts):
        if 2.35 <= abs(fx) <= 6.2 and (idx_c % 2 == 0 or rng.random() < 0.45):
            for _sub in range(2):
                ix = fx + rng.uniform(-0.24, 0.24)
                iy = fy - 0.16 + rng.uniform(-0.08, 0.08)
                iz = fz - 0.18
                length = rng.uniform(1.0, 2.45)
                rad = rng.uniform(0.055, 0.115)
                bmesh.ops.create_cone(
                    bm_icicle, cap_ends=True, segments=6, radius1=0.012, radius2=rad, depth=length,
                    matrix=Matrix.Translation((ix, iy, iz - length * 0.5))
                )

    # 3. Traditional Japanese Stone Lantern (Toro) + Wooden Waterfall Viewing Gazebo on West Terrace (-5.4, +51.6)
    lx, ly = +5.6, +52.6
    _add_box(bm_stone, (lx, ly, 0.25), (0.68, 0.68, 0.50))
    bmesh.ops.create_cone(bm_stone, cap_ends=True, segments=8, radius1=0.18, radius2=0.14, depth=1.15, matrix=Matrix.Translation((lx, ly, 1.05)))
    _add_box(bm_stone, (lx, ly, 1.72), (0.58, 0.58, 0.18))
    _add_box(bm_glow, (lx, ly, 2.02), (0.34, 0.34, 0.42))
    bmesh.ops.create_cone(bm_stone, cap_ends=True, segments=4, radius1=0.62, radius2=0.12, depth=0.38, matrix=Matrix.Translation((lx, ly, 2.40)) @ Matrix.Rotation(math.pi * 0.25, 4, "Z"))
    bmesh.ops.create_uvsphere(bm_snow, u_segments=10, v_segments=6, radius=0.45, matrix=Matrix.Translation((lx, ly, 2.52)) @ Matrix.Diagonal((1.0, 1.0, 0.26, 1.0)))

    # Small wooden snow-roofed bench shelter (Azumaya) on west terrace (-5.2, +52.0)
    gx, gy = -5.2, +52.0
    for px in (gx - 1.15, gx + 1.15):
        for py in (gy - 1.15, gy + 1.15):
            _add_box(bm_timber, (px, py, 1.45), (0.16, 0.16, 2.85))
    # Warm cedar snow-viewing bench & hanging paper chochin under gazebo eave
    _add_box(bm_timber, (gx - 0.72, gy, 0.44), (0.52, 2.05, 0.08), bevel=0.01)
    for leg_y in (gy - 0.78, gy + 0.78):
        _add_box(bm_timber, (gx - 0.72, leg_y, 0.22), (0.44, 0.10, 0.42))
    _add_hanging_chochin(bm_chochin, bm_iron, (gx + 0.92, gy, 2.38), radius=0.14, height=0.34)
    # Flared pyramid shelter roof + thick snow cap
    apex = bm_roof.verts.new((gx, gy, 3.85))
    r_h = 1.85
    c0 = bm_roof.verts.new((gx - r_h, gy - r_h, 2.75))
    c1 = bm_roof.verts.new((gx + r_h, gy - r_h, 2.75))
    c2 = bm_roof.verts.new((gx + r_h, gy + r_h, 2.75))
    c3 = bm_roof.verts.new((gx - r_h, gy + r_h, 2.75))
    for tri in ((c0, c1, apex), (c1, c2, apex), (c2, c3, apex), (c3, c0, apex)):
        bm_roof.faces.new(tri)
    bm_roof.faces.new((c0, c3, c2, c1))
    _add_snow_pillow(
        bm_snow, gx - r_h - 0.06, gx + r_h + 0.06, gy - r_h - 0.06, gy + r_h + 0.06,
        lambda x, y: 3.85 - 1.10 * min(1.04, max(abs(x - gx), abs(y - gy)) / r_h) + 0.055,
        thickness=0.32, nx=7, ny=7, seed=2040
    )

    # 3B. North Shirogane Park Flanking Enclosures (Y in [+45.5, +59.8], strictly |X| >= 6.95 outside walkway!)
    # Uses continuous watertight sculpted basalt cliff strips + continuous draped snow blankets (zero spiky cones or mushroom caps!)
    def _add_flank_basalt_wall(
        sx_sign: float,
        y_start: float,
        y_end: float,
        x_start: float,
        x_end: float,
        z_start: float,
        z_end: float,
        back_depth: float,
        seed_b: int,
        n_len: int = 16,
        n_v: int = 10,
    ):
        """Builds a watertight faceted basalt rock flank wall with a continuous draped snow crest blanket."""
        front_cols = []
        back_cols = []
        crest = []
        for il in range(n_len + 1):
            u = il / n_len
            y = y_start + (y_end - y_start) * u
            # Smooth outward curve from terrace edge into gorge wing
            u_curve = u * u * (3.0 - 2.0 * u)
            x_base = sx_sign * (x_start + (x_end - x_start) * u_curve)
            h_crest = (
                z_start + (z_end - z_start) * (u ** 0.9)
                + 0.45 * math.sin(u * 9.5 + seed_b)
                + 0.24 * math.cos(u * 19.0 - seed_b * 0.7)
            )
            f_col = []
            b_col = []
            for iv in range(n_v + 1):
                v = iv / n_v
                z = -1.8 + (h_crest + 1.8) * v
                # Columnar basalt flutes & subtle stepped rock ledges pushing slightly inward toward terrace
                flute = (
                    0.34 * math.sin(u * 26.0 + v * 1.8 + seed_b)
                    + 0.20 * math.cos(u * 52.0 - v * 3.1)
                    + 0.22 * math.sin(v * 12.0 + u * 8.0)
                )
                batter = 0.65 * (v ** 1.35)  # slopes gently backward as height rises (natural cliff profile)
                fx = x_base + sx_sign * (batter - flute * 0.55)
                # Guarantee strict clearance outside walkway (|X| >= min(x_start, x_end) - 0.12)
                min_clear = min(x_start, x_end) - 0.12
                if sx_sign > 0 and fx < min_clear:
                    fx = min_clear
                elif sx_sign < 0 and fx > -min_clear:
                    fx = -min_clear
                bx = fx + sx_sign * back_depth
                bz = max(-1.8, z - (0.0 if iv < n_v else 0.35))
                f_col.append(bm_cliff.verts.new((fx, y, z)))
                b_col.append(bm_cliff.verts.new((bx, y, bz)))
                if iv == n_v:
                    crest.append((fx, y, z, bx, u))
            front_cols.append(f_col)
            back_cols.append(b_col)

        for il in range(n_len):
            for iv in range(n_v):
                if sx_sign < 0:
                    bm_cliff.faces.new((front_cols[il][iv], front_cols[il][iv + 1], front_cols[il + 1][iv + 1], front_cols[il + 1][iv]))
                    bm_cliff.faces.new((back_cols[il][iv], back_cols[il + 1][iv], back_cols[il + 1][iv + 1], back_cols[il][iv + 1]))
                else:
                    bm_cliff.faces.new((front_cols[il][iv], front_cols[il + 1][iv], front_cols[il + 1][iv + 1], front_cols[il][iv + 1]))
                    bm_cliff.faces.new((back_cols[il][iv], back_cols[il][iv + 1], back_cols[il + 1][iv + 1], back_cols[il + 1][iv]))
            # Top cap
            bm_cliff.faces.new((front_cols[il][n_v], front_cols[il + 1][n_v], back_cols[il + 1][n_v], back_cols[il][n_v]))

        # Continuous draped snow blanket hugging the entire crest and flowing smoothly back into the snow slope!
        n_d = 5
        snow_grid = []
        for il in range(n_len + 1):
            fx, y, fz, bx, u = crest[il]
            end_taper = math.sin(max(0.05, min(0.95, u)) * math.pi) ** 0.35
            row = []
            for idp in range(n_d + 1):
                t = idp / n_d
                if idp == 0:
                    sx_p = fx - sx_sign * 0.08
                    sz_p = fz - 0.24
                else:
                    sx_p = fx + (bx - fx) * (t * 1.15)
                    drift = (0.36 * math.sin(min(1.0, t * 1.35) * math.pi) + 0.12 * math.sin(u * 14.0 + seed_b)) * end_taper
                    sz_p = fz + max(0.02, drift) - 0.35 * (t ** 1.6)
                row.append(bm_snow.verts.new((sx_p, y, sz_p)))
            snow_grid.append(row)

        for il in range(n_len):
            for idp in range(n_d):
                f = bm_snow.faces.new((snow_grid[il][idp], snow_grid[il + 1][idp], snow_grid[il + 1][idp + 1], snow_grid[il][idp + 1]))
                f.normal_update()
                if f.normal.z < 0.0:
                    f.normal_flip()

    # West Shirogane Park flank: continuous sculpted basalt cliff welding north-west ryokan (Y=+46.4) into gorge west wing (Y=+60.0)
    _add_flank_basalt_wall(-1.0, +46.4, +60.2, 7.60, 14.8, 3.0, 9.6, back_depth=6.5, seed_b=7101, n_len=20)
    # Cedar slat garden fence connecting north-west ryokan (Y=+46.5) to Azumaya shelter (Y=+50.4)
    _add_box(bm_stone, (-7.12, +48.4, 0.20), (0.36, 4.1, 0.44))
    _add_box(bm_timber, (-7.12, +48.4, 1.38), (0.14, 4.05, 0.10))
    _add_box(bm_timber, (-7.12, +48.4, 0.72), (0.10, 4.05, 0.08))
    for fi in range(13):
        fy = +46.55 + 3.7 * (fi / 12)
        _add_box(bm_timber, (-7.12, fy, 0.90), (0.055, 0.11, 1.02))
    _add_snow_pillow(bm_snow, -7.24, -6.98, +46.4, +50.4, lambda _x, _y: 1.44, thickness=0.18, nx=3, ny=8, seed=7105)
    # Yukimi-doro (wide snow-viewing stone lantern) at (-6.58, +48.35)
    yx, yy = -6.58, +48.35
    for lx_off, ly_off in ((-0.16, -0.14), (+0.16, -0.14), (0.0, +0.18)):
        _add_box(bm_stone, (yx + lx_off, yy + ly_off, 0.30), (0.12, 0.12, 0.62))
    bmesh.ops.create_cone(bm_stone, cap_ends=True, segments=6, radius1=0.40, radius2=0.34, depth=0.14, matrix=Matrix.Translation((yx, yy, 0.66)))
    _add_box(bm_glow, (yx, yy, 0.90), (0.28, 0.28, 0.34))
    bmesh.ops.create_cone(bm_stone, cap_ends=True, segments=6, radius1=0.58, radius2=0.10, depth=0.28, matrix=Matrix.Translation((yx, yy, 1.20)))
    bmesh.ops.create_uvsphere(bm_snow, u_segments=10, v_segments=6, radius=0.44, matrix=Matrix.Translation((yx, yy, 1.30)) @ Matrix.Diagonal((1.0, 1.0, 0.24, 1.0)))

    # East Shirogane Park flank: continuous basalt cliff segments framing the recessed Mountain-Shrine Torii & Steps!
    _add_flank_basalt_wall(+1.0, +45.6, +49.1, 7.60, 7.85, 3.0, 4.8, back_depth=5.8, seed_b=7201, n_len=8)
    _add_flank_basalt_wall(+1.0, +48.8, +53.5, 11.45, 11.65, 5.4, 6.8, back_depth=6.5, seed_b=7203, n_len=10)
    _add_flank_basalt_wall(+1.0, +53.1, +60.2, 7.85, 14.8, 5.2, 9.8, back_depth=6.5, seed_b=7202, n_len=14)

    # Low mountain-trail timber fence linking east ryokan (Y=+45.5) to shrine stairs (Y=+49.2)
    _add_box(bm_stone, (+7.12, +47.35, 0.20), (0.36, 3.7, 0.44))
    _add_box(bm_timber, (+7.12, +47.35, 1.32), (0.14, 3.65, 0.10))
    for fi in range(11):
        fy = +45.65 + 3.4 * (fi / 10)
        _add_box(bm_timber, (+7.12, fy, 0.86), (0.055, 0.11, 0.94))
    _add_snow_pillow(bm_snow, +6.98, +7.24, +45.55, +49.15, lambda _x, _y: 1.38, thickness=0.18, nx=3, ny=8, seed=7205)

    # 7 Carved Granite Mountain-Shrine Steps ascending eastward from X=+7.0 to +11.2 (Y in [+49.5, +52.3])
    ty_center = +50.9
    for st_i in range(7):
        sx_step = +7.30 + st_i * 0.56
        sz_step = 0.14 + st_i * 0.25
        _add_box(bm_stone, (sx_step, ty_center, sz_step * 0.5), (0.64, 2.55, sz_step + 0.16), bevel=0.012)
        # Side stone step curbs + snow cushions
        for sy_curb in (-1.38, +1.38):
            _add_box(bm_stone, (sx_step, ty_center + sy_curb, sz_step + 0.12), (0.66, 0.32, sz_step + 0.42), bevel=0.01)
            bmesh.ops.create_uvsphere(
                bm_snow, u_segments=8, v_segments=5, radius=0.22,
                matrix=Matrix.Translation((sx_step, ty_center + sy_curb, sz_step + 0.36)) @ Matrix.Diagonal((1.4, 0.9, 0.45, 1.0))
            )

    # Iconic Ginzan Mountain-Shrine Vermilion Myojin Torii framing the east steps (X=+7.55, Y=+50.9, facing West toward terrace!)
    tx_torii = +7.55
    for sy_col in (-1.12, +1.12):
        cy_col = ty_center + sy_col
        # Dark stone pillar plinth (Kamebara)
        bmesh.ops.create_cone(
            bm_stone, cap_ends=True, segments=12, radius1=0.24, radius2=0.19, depth=0.46,
            matrix=Matrix.Translation((tx_torii, cy_col, 0.23)),
        )
        # Vermilion circular pillar (Hashira) with gentle inward batter
        bmesh.ops.create_cone(
            bm_vermilion, cap_ends=True, segments=14, radius1=0.135, radius2=0.118, depth=3.15,
            matrix=Matrix.Translation((tx_torii, cy_col, 1.92)),
        )
    # Lower horizontal tie beam (Nuki) & black end wedges
    _add_box(bm_vermilion, (tx_torii, ty_center, 2.74), (0.14, 3.25, 0.18), bevel=0.01)
    for sy_col in (-1.12, +1.12):
        _add_box(bm_iron, (tx_torii, ty_center + sy_col, 2.74), (0.20, 0.30, 0.24))
    # Central tablet (Gakuzuka) & upper double lintel (Shimaki + flared Kasagi)
    _add_box(bm_vermilion, (tx_torii, ty_center, 3.04), (0.12, 0.28, 0.44))
    _add_box(bm_vermilion, (tx_torii, ty_center, 3.28), (0.24, 3.55, 0.14), bevel=0.01)
    _add_box(bm_timber, (tx_torii, ty_center, 3.43), (0.34, 3.82, 0.16), bevel=0.015)
    # Sculpted winter snow blanket resting gracefully along the Torii Kasagi top lintel!
    _add_snow_pillow(
        bm_snow, tx_torii - 0.18, tx_torii + 0.18, ty_center - 1.92, ty_center + 1.92,
        lambda _x, _y: 3.52, thickness=0.20, nx=3, ny=12, seed=7210
    )
    # Pair of warm shrine paper chochin lanterns flanking the Vermilion Torii entrance
    _add_hanging_chochin(bm_chochin, bm_iron, (tx_torii - 0.34, ty_center - 1.32, 2.42), radius=0.12, height=0.30)
    _add_hanging_chochin(bm_chochin, bm_iron, (tx_torii - 0.34, ty_center + 1.32, 2.42), radius=0.12, height=0.30)
    # Companion carved stone lantern flanking the south side of the Torii at (+7.05, +48.55)
    elx, ely = +7.05, +48.55
    _add_box(bm_stone, (elx, ely, 0.22), (0.58, 0.58, 0.44))
    bmesh.ops.create_cone(bm_stone, cap_ends=True, segments=8, radius1=0.16, radius2=0.13, depth=1.05, matrix=Matrix.Translation((elx, ely, 0.96)))
    _add_box(bm_stone, (elx, ely, 1.56), (0.52, 0.52, 0.15))
    _add_box(bm_glow, (elx, ely, 1.84), (0.30, 0.30, 0.38))
    bmesh.ops.create_cone(bm_stone, cap_ends=True, segments=4, radius1=0.56, radius2=0.10, depth=0.34, matrix=Matrix.Translation((elx, ely, 2.18)) @ Matrix.Rotation(math.pi * 0.25, 4, "Z"))
    bmesh.ops.create_uvsphere(bm_snow, u_segments=10, v_segments=6, radius=0.40, matrix=Matrix.Translation((elx, ely, 2.28)) @ Matrix.Diagonal((1.0, 1.0, 0.26, 1.0)))

    # 4. South Town Entrance Enclosures (Y in [-45.4, -36.2], strictly |X| >= 6.95 & ridge Z <= 5.4m below Viewpoint 4!)
    # 4A. West South Entrance: Single-story Machiya Teahouse / Info Lodge (X in [-12.6, -7.0], Y in [-41.6, -36.4])
    tw_cx, tw_cy, tw_dx, tw_ly = -9.8, -39.0, 5.6, 5.2
    tw_fx = tw_cx + tw_dx * 0.5  # -7.0 facing +X
    _add_box(bm_stone, (tw_cx, tw_cy, 0.22), (tw_dx + 0.14, tw_ly + 0.14, 0.44))
    _add_box(bm_planks, (tw_cx, tw_cy, 1.54), (tw_dx, tw_ly, 2.24))
    _add_box(bm_shikkui, (tw_cx, tw_cy, 2.95), (tw_dx, tw_ly, 0.62))
    for py in (-41.52, -39.0, -36.48):
        _add_box(bm_timber, (tw_fx + 0.03, py, 1.65), (0.16, 0.18, 3.25))
    _add_box(bm_timber, (tw_fx + 0.04, tw_cy, 2.64), (0.16, tw_ly + 0.16, 0.16))
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, tw_fx, +1.0, -40.25, 0.84, 1.72, 1.56, recess_depth=0.34, koshi_bars=6, quadrant=1)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, tw_fx, +1.0, -37.75, 0.84, 1.72, 1.56, recess_depth=0.34, koshi_bars=6, quadrant=3)
    _add_hanging_chochin(bm_chochin, bm_iron, (tw_fx + 0.66, -40.25, 2.52), radius=0.13, height=0.32)
    _add_hanging_chochin(bm_chochin, bm_iron, (tw_fx + 0.66, -37.75, 2.52), radius=0.13, height=0.32)
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, tw_fx, +1.0, -41.7, -36.3, 3.22, overhang=0.90, drop=0.30, snow_thickness=0.26, seed=7301)
    _add_main_gabled_roof(bm_roof, bm_timber, bm_snow, bm_icicle, tw_cx, tw_cy, tw_dx, tw_ly, 3.26, 1.85, eave_overhang=0.95, facing_sign=+1.0, seed=7302)

    # 4B. East South Entrance: Traditional White-Plaster Kura Storehouse (X in [+7.0, +12.4], Y in [-42.2, -37.8])
    ke_cx, ke_cy, ke_dx, ke_ly = +9.7, -40.0, 5.4, 4.4
    ke_fx = ke_cx - ke_dx * 0.5  # +7.0 facing -X
    _add_box(bm_stone, (ke_cx, ke_cy, 0.24), (ke_dx + 0.14, ke_ly + 0.14, 0.48))
    _add_box(bm_planks, (ke_cx, ke_cy, 0.92), (ke_dx, ke_ly, 0.90))
    _add_box(bm_shikkui, (ke_cx, ke_cy, 2.40), (ke_dx, ke_ly, 2.10))
    for py in (-42.12, -40.0, -37.88):
        _add_box(bm_timber, (ke_fx - 0.03, py, 1.72), (0.16, 0.18, 3.40))
    _add_box(bm_timber, (ke_fx - 0.04, ke_cy, 1.38), (0.16, ke_ly + 0.16, 0.16))
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, ke_fx, -1.0, -39.10, 1.02, 1.50, 1.40, recess_depth=0.34, koshi_bars=5, quadrant=0)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_dim, ke_fx, -1.0, -41.05, 1.55, 1.08, 1.02, recess_depth=0.32, koshi_bars=4, quadrant=2)
    _add_hanging_chochin(bm_chochin, bm_iron, (ke_fx - 0.64, -39.95, 2.52), radius=0.13, height=0.32)
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, ke_fx, -1.0, -42.3, -37.7, 3.32, overhang=0.84, drop=0.28, snow_thickness=0.26, seed=7311)
    _add_main_gabled_roof(bm_roof, bm_timber, bm_snow, bm_icicle, ke_cx, ke_cy, ke_dx, ke_ly, 3.44, 1.92, eave_overhang=0.92, facing_sign=-1.0, seed=7312)

    # 4C. Traditional Tiled Dark-Cedar Itabei (板塀) Courtyard Walls connecting both South structures to South Gate Posts (Y = -43.5..-45.6)
    def _add_itabei_wall(wx_wall: float, y_a: float, y_b: float, seed_w: int):
        ym = (y_a + y_b) * 0.5
        wlen = abs(y_b - y_a)
        _add_box(bm_stone, (wx_wall, ym, 0.26), (0.42, wlen, 0.52))
        _add_box(bm_planks, (wx_wall, ym, 1.38), (0.24, wlen, 1.78))
        n_wp = max(3, int(wlen / 1.15) + 1)
        for pi in range(n_wp):
            py = min(y_a, y_b) + wlen * (pi / max(1, n_wp - 1))
            _add_box(bm_timber, (wx_wall, py, 1.36), (0.30, 0.14, 1.84))
        # Pitched tiled wall coping cap + sculpted snow ridge
        _add_box(bm_roof, (wx_wall, ym, 2.34), (0.58, wlen + 0.24, 0.16), bevel=0.015)
        _add_snow_pillow(bm_snow, wx_wall - 0.30, wx_wall + 0.30, min(y_a, y_b) - 0.12, max(y_a, y_b) + 0.12, lambda _x, _y: 2.43, thickness=0.22, nx=4, ny=8, seed=seed_w)

    _add_itabei_wall(-7.15, -45.6, -41.55, seed_w=7321)
    _add_itabei_wall(+7.15, -45.6, -42.15, seed_w=7322)

    # South Town Entrance Stone Gate Posts (Y = -43.5) with snow hats & flanking return wing walls tying into Itabei
    for sx in (-1.0, 1.0):
        _add_box(bm_stone, (sx * 6.4, -43.5, 1.25), (0.65, 0.65, 2.50), bevel=0.02)
        _add_box(bm_glow, (sx * 6.4, -43.5, 2.68), (0.36, 0.36, 0.40))
        _add_box(bm_stone, (sx * 6.4, -43.5, 2.98), (0.76, 0.76, 0.16), bevel=0.02)
        bmesh.ops.create_uvsphere(
            bm_snow, u_segments=10, v_segments=6, radius=0.40,
            matrix=Matrix.Translation((sx * 6.4, -43.5, 3.12)) @ Matrix.Diagonal((1.0, 1.0, 0.32, 1.0))
        )
        # Return stone wing tying gate post cleanly into the Itabei wall at |X|=7.15
        _add_box(bm_stone, (sx * 6.82, -43.5, 0.90), (0.76, 0.38, 1.80))
        _add_snow_pillow(
            bm_snow, min(sx * 6.45, sx * 7.18), max(sx * 6.45, sx * 7.18), -43.72, -43.28,
            lambda _x, _y: 1.82, thickness=0.16, nx=3, ny=3, seed=7330 + int(sx * 5)
        )

    # 5. Grounded Snow-Blanketed Cedar Treeline: valley flanks + South Entrance + North Shirogane Park shoulders
    # Strictly keeps trees off high distant northern fog slopes (Y > 66) so dark foliage never floats against sky fog!
    def _add_snow_cedar(tx: float, ty: float, tz: float, tree_h: float, seed_id: int):
        bmesh.ops.create_cone(
            bm_trunk, cap_ends=True, segments=5, radius1=0.32, radius2=0.10, depth=tree_h * 0.5,
            matrix=Matrix.Translation((tx, ty, tz + tree_h * 0.22))
        )
        for tier in range(4):
            f = tier / 4.0
            r_xy = (3.0 - f * 1.75) * (tree_h / 9.5) * rng.uniform(0.86, 1.14)
            r_z = tree_h * 0.17
            z_t = tz + tree_h * (0.30 + f * 0.48)
            phase = seed_id * 1.7 + tier * 2.1
            ret = bmesh.ops.create_icosphere(bm_cedar, subdivisions=2, radius=1.0)
            for v in ret["verts"]:
                p = v.co
                ang_b = math.atan2(p.y, p.x)
                r_h = math.hypot(p.x, p.y)
                bough = 1.0 + 0.28 * math.cos(7.0 * ang_b + phase) + 0.12 * math.sin(11.0 * ang_b - phase)
                droop = -0.32 * (r_h ** 1.4) * r_z
                v.co = Vector((tx + p.x * r_xy * bough, ty + p.y * r_xy * bough, z_t + p.z * r_z + droop))
            s_ret = bmesh.ops.create_icosphere(bm_snow, subdivisions=2, radius=1.0)
            for sv in s_ret["verts"]:
                sp = sv.co
                ang_b = math.atan2(sp.y, sp.x)
                r_h = math.hypot(sp.x, sp.y)
                bough = 1.0 + 0.26 * math.cos(7.0 * ang_b + phase) + 0.10 * math.sin(11.0 * ang_b - phase)
                droop = -0.28 * (r_h ** 1.4) * r_z
                sv.co = Vector((
                    tx + sp.x * r_xy * 0.92 * bough,
                    ty + sp.y * r_xy * 0.92 * bough,
                    z_t + r_z * 0.32 + max(-0.06, sp.z) * r_z * 0.48 + droop,
                ))

    for t_idx in range(72):
        if t_idx < 58:
            # Lower valley side flanks right behind both rows of ryokans (grounded behind eaves)
            tx = rng.choice([-1.0, 1.0]) * rng.uniform(20.5, 35.5)
            ty = rng.uniform(-52.0, +62.0)
            tz = valley_height(tx, ty) - 2.6
            tree_h = rng.uniform(6.5, 10.5)
        else:
            # Grounded directly into the immediate lower-mid flanks of the dark basalt gorge (|X| in [11, 21], Y in [60, 66])
            tx = rng.choice([-1.0, 1.0]) * rng.uniform(11.5, 21.5)
            ty = rng.uniform(+60.0, +66.0)
            tz = max(-1.5, valley_height(tx, ty) - 2.8)
            tree_h = rng.uniform(6.0, 9.0)
        _add_snow_cedar(tx, ty, tz, tree_h, t_idx)

    # South Entrance flanking cedar grove + distant wooded south valley ridge (safely clear of Viewpoint 4!)
    south_cedars = [
        (-13.8, -38.0, 7.6), (-15.5, -42.5, 8.4), (-11.2, -45.2, 7.2), (-16.8, -47.0, 8.8), (-9.8, -48.2, 6.8),
        (+13.6, -39.0, 7.4), (+15.4, -43.2, 8.2), (+11.2, -45.4, 7.0), (+17.0, -47.2, 8.6), (+9.6, -48.5, 6.8),
        # Distant south mountain valley treeline framing the departing river horizon
        (-14.5, -55.0, 8.6), (-9.2, -57.5, 8.2), (-5.8, -60.5, 7.6), (+5.6, -60.0, 7.8),
        (+9.5, -57.2, 8.4), (+14.8, -54.8, 8.8), (-18.5, -62.0, 9.4), (-11.5, -65.0, 9.2),
        (+11.8, -64.8, 9.2), (+18.6, -61.8, 9.5),
    ]
    for si, (tx, ty, th) in enumerate(south_cedars):
        _add_snow_cedar(tx, ty, max(-0.8, valley_height(tx, ty) - 1.9), th, 200 + si)

    # North Shirogane Park flanking cedar grove (grounded into the newly pinched snow flanks & basalt shoulders, Y <= 62.5)
    north_cedars = [
        (-10.8, +48.2, 7.8), (-13.6, +50.4, 8.8), (-10.4, +53.6, 8.2), (-14.8, +55.8, 9.6), (-11.8, +58.6, 8.6),
        (-17.4, +49.5, 9.4), (-18.2, +54.2, 9.8), (-16.4, +60.8, 9.0), (-13.2, +62.2, 7.8),
        (+11.2, +47.2, 7.8), (+14.4, +49.0, 8.8), (+13.6, +52.6, 8.4), (+10.8, +55.0, 8.0), (+15.2, +56.8, 9.4),
        (+17.8, +50.5, 9.6), (+18.4, +55.4, 9.8), (+16.0, +60.5, 8.8), (+12.8, +62.0, 7.8),
    ]
    for ni, (tx, ty, th) in enumerate(north_cedars):
        _add_snow_cedar(tx, ty, max(-0.4, valley_height(tx, ty) - 1.9), th, 300 + ni)

    # Build terrain WITHOUT recalc_face_normals (all terrain normals already verified +Z upward!)
    terrain_mesh = bpy.data.meshes.new("Valley_SnowTerrain")
    from _hero_helpers import apply_box_uv, _assign_mat, _link_obj
    apply_box_uv(bm_terrain, 0.06)
    bm_terrain.to_mesh(terrain_mesh)
    bm_terrain.free()
    terrain_mesh.polygons.foreach_set("use_smooth", [True] * len(terrain_mesh.polygons))
    terrain_obj = bpy.data.objects.new("Valley_SnowTerrain", terrain_mesh)
    _assign_mat(terrain_obj, mats["snow"])
    _link_obj(terrain_obj, col)

    objs = [
        terrain_obj,
        _new_mesh_obj("Valley_SnowProps", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.12),
        _new_mesh_obj("Gorge_BasaltCliffs", bm_cliff, mats["gorge_cliff"], col, smooth=False, uv_scale=0.35),
        _new_mesh_obj("Gorge_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
        _new_mesh_obj("Gorge_EndPlanks", bm_planks, mats["wood_planks"], col, uv_scale=0.38),
        _new_mesh_obj("Gorge_PavilionTimber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("Gorge_ToriiVermilion", bm_vermilion, mats["wood_vermilion"], col, smooth=True, uv_scale=0.75),
        _new_mesh_obj("Gorge_EndShikkui", bm_shikkui, mats["shikkui"], col, uv_scale=0.35),
        _new_mesh_obj("Gorge_PavilionRoof", bm_roof, mats["roof_tiles"], col, uv_scale=0.45),
        _new_mesh_obj("Gorge_StoneLantern", bm_stone, mats["river_stone"], col, uv_scale=0.5),
        _new_mesh_obj("Gorge_LanternGlow", bm_glow, mats["gas_glass"], col, smooth=False),
        _new_mesh_obj("Gorge_EndInterior", bm_interior, mats["interior_room"], col, uv_scale=0.5),
        _new_mesh_obj("Gorge_EndShojiSoft", bm_shoji_soft, mats["shoji_soft"], col, auto_uv=False),
        _new_mesh_obj("Gorge_EndShojiDim", bm_shoji_dim, mats["shoji_dim"], col, auto_uv=False),
        _new_mesh_obj("Gorge_EndChochin", bm_chochin, mats["chochin_warm"], col, smooth=True),
        _new_mesh_obj("Gorge_EndIron", bm_iron, mats["cast_iron"], col, smooth=True),
        _new_mesh_obj("Valley_CedarFoliage", bm_cedar, mats["cedar_foliage"], col, smooth=True),
        _new_mesh_obj("Valley_CedarTrunks", bm_trunk, mats["wood_timber"], col, smooth=False),
    ]
    return col, objs


def build_collision_proxy_110m(mats: dict):
    """
    Full 110m Watertight Low-Poly Collision Proxy for Three.js three-mesh-bvh Capsule Collider:
    - Walkable west & east stone walkways (Y in [-44, +55])
    - Walkable Shirogane Waterfall Viewing Terrace Plaza (Y in [+49, +55.2], X in [-6.8, +6.8])
    - Smooth arched walkable bridge ramps for ALL THREE BRIDGES (South -24, Main -2, North +25)!
    - Watertight safety containment along river edges, bridge rails, ryokan walls & south/north ends.
    """
    col = _ensure_collection("Collision_Proxy_110m")
    bm = bmesh.new()

    # Walkable dual stone walkways (Y in [-45, +55.5])
    _add_box(bm, (-4.9, +5.25, -0.25), (4.4, 100.5, 0.50))
    _add_box(bm, (+4.9, +5.25, -0.25), (4.4, 100.5, 0.50))
    # Walkable Shirogane Viewing Terrace Plaza bridging across the river at north end
    _add_box(bm, (0.0, +52.2, -0.22), (14.4, 6.4, 0.48))

    # 3 Arched Bridge Walkable Ramps & Side Railings
    bridges = [
        (-24.0, 3.15, 0.38, 3.45),  # South Bridge
        (-2.0, 3.15, 0.56, 3.65),   # Main Bridge
        (+25.0, 3.20, 0.76, 3.35),  # North Bridge
    ]
    for by, span_half, crown_h, bw in bridges:
        n_seg = 14
        for i in range(n_seg):
            xa = -span_half + (span_half * 2.0) * (i / n_seg)
            xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
            xm = (xa + xb) * 0.5
            za = bridge_arch_z(xa, span_half, crown_h)
            zb = bridge_arch_z(xb, span_half, crown_h)
            seg_len = math.hypot(xb - xa, zb - za) + 0.06
            ang = -math.atan2(zb - za, xb - xa)
            mat = Matrix.Translation((xm, by, (za + zb) * 0.5 - 0.12)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, bw, 0.24, 1.0))
            bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
        # Bridge side containment rails
        for sy in (-1.0, 1.0):
            _add_box(bm, (0.0, by + sy * (bw * 0.5 + 0.08), 1.4), (span_half * 2.02, 0.24, 2.6))

    # River edge containment walls (skipping all 3 bridge openings & north terrace!)
    river_wall_spans = [(-45.0, -25.85), (-22.15, -3.95), (-0.05, +23.25), (+26.75, +49.0)]
    for sx in (-1.0, 1.0):
        rx = sx * 2.88
        for rs, re in river_wall_spans:
            _add_box(bm, (rx, (rs + re) * 0.5, 1.25), (0.28, re - rs, 2.5))
        # Building facade outer containment walls
        _add_box(bm, (sx * 6.50, +5.0, 2.0), (0.35, 101.0, 4.0))

    # South entrance & North Shirogane Waterfall viewing railing containment walls
    _add_box(bm, (0.0, -43.0, 2.0), (15.0, 0.5, 4.0))
    _add_box(bm, (0.0, +55.1, 2.0), (15.0, 0.5, 4.0))

    # Warashi-yu wooden footbath pavilion & stone trough containment box (leaves 2.15m west cobblestone walkway clear)
    _add_box(bm, (-6.02, -10.2, 1.1), (1.88, 3.70, 2.2))

    obj = _new_mesh_obj("Collision_Proxy_Mesh", bm, mats["cast_iron"], col, auto_uv=False)
    return col, [obj]
