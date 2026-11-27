"""
Blender 5.3.0 Vertical Slice Infrastructure & Signature Props Builder:
- Main Arched Wooden Bridge (bridge_main.glb): curved plank deck, stone abutments,
  traditional wooden balustrades, turned bronze Giboshi finials, sculpted edge snow.
- River Corridor & Wet Stone Walkways (river_corridor_vs.glb): stacked stone masonry
  embankments, submerged cobble riverbed + wet riverside boulders, dual wet cobblestone
  walkways, low riverside stone-and-timber railings, roadside organic snowdrifts.
- Iconic Ginzan Taisho Wrought-Iron Gas Streetlamp (gas_lamp_ginzan.glb): stepped base,
  fluted column, scroll brackets, frosted glass lantern head with warm core & snow cap.
- Snowy Valley Backdrop & Japanese Cedars (env_valley_vs.glb): closes horizon naturally
  in deep snow & cedar silhouettes so zero void ever shows.
- Independent Watertight Low-Poly Collision Proxy (collision_proxy_vs.glb).
"""
import math
import random
import bmesh
import bpy
from mathutils import Matrix, Vector

from _hero_helpers import _add_box, _add_icicle_row, _add_snow_pillow, _ensure_collection, _new_mesh_obj


def bridge_arch_z(x: float, span_half: float = 3.15, crown_h: float = 0.56) -> float:
    t = max(-1.0, min(1.0, x / span_half))
    return crown_h * (math.cos(t * math.pi * 0.5) ** 1.35)


def build_main_bridge(mats: dict):
    """
    Main Arched Wooden Bridge centered at local origin (0, 0, 0).
    World placement: (0, -2.0, 0) in Blender -> (0, 0, +2.0) in Three.js!
    Spans X in [-3.15, +3.15], width Y in [-1.95, +1.95].
    """
    col = _ensure_collection("Bridge_Main")
    bm_deck = bmesh.new()
    bm_timber = bmesh.new()
    bm_vermilion = bmesh.new()
    bm_bronze = bmesh.new()
    bm_stone = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()

    span_half = 3.15
    width_y = 3.85
    half_y = width_y * 0.5

    # 1. Arched Wooden Deck Planks (individual chamfered transverse planks following arch!)
    n_planks = 28
    plank_w = (span_half * 2.0) / n_planks
    for i in range(n_planks):
        x0 = -span_half + (i + 0.5) * plank_w
        z0 = bridge_arch_z(x0, span_half)
        slope = (bridge_arch_z(x0 + 0.05, span_half) - bridge_arch_z(x0 - 0.05, span_half)) / 0.10
        ang = -math.atan(slope)
        mat = Matrix.Translation((x0, 0.0, z0 - 0.04)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((plank_w * 0.94, width_y, 0.09, 1.0))
        bmesh.ops.create_cube(bm_deck, size=1.0, matrix=mat)

    # 2. Heavy Curved Structural Under-Girders & Outer Edge Curbs
    n_seg = 16
    for y_beam in (-half_y + 0.14, -half_y * 0.38, +half_y * 0.38, +half_y - 0.14):
        for i in range(n_seg):
            xa = -span_half + (span_half * 2.0) * (i / n_seg)
            xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
            xm = (xa + xb) * 0.5
            za = bridge_arch_z(xa, span_half) - 0.24
            zb = bridge_arch_z(xb, span_half) - 0.24
            seg_len = math.hypot(xb - xa, zb - za) + 0.04
            ang = -math.atan2(zb - za, xb - xa)
            mat = Matrix.Translation((xm, y_beam, (za + zb) * 0.5)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.20, 0.30, 1.0))
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=mat)

    # Stone masonry bridge abutments descending into the riverbed
    for sx in (-1.0, 1.0):
        _add_box(bm_stone, (sx * (span_half - 0.15), 0.0, -1.02), (0.95, width_y + 0.55, 2.05))

    # 3. Traditional Japanese Wooden Railings + Bronze Giboshi Finials (North & South sides)
    rail_h = 0.94
    for sy in (-1.0, 1.0):
        ry = sy * (half_y - 0.08)
        # Curved top & middle rails
        for i in range(n_seg):
            xa = -span_half + (span_half * 2.0) * (i / n_seg)
            xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
            xm = (xa + xb) * 0.5
            za = bridge_arch_z(xa, span_half)
            zb = bridge_arch_z(xb, span_half)
            seg_len = math.hypot(xb - xa, zb - za) + 0.03
            ang = -math.atan2(zb - za, xb - xa)
            # Top vermilion-trimmed dark wood rail
            mat_top = Matrix.Translation((xm, ry, (za + zb) * 0.5 + rail_h)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.13, 0.09, 1.0))
            bmesh.ops.create_cube(bm_vermilion, size=1.0, matrix=mat_top)
            # Mid rail & bottom curb
            mat_mid = Matrix.Translation((xm, ry, (za + zb) * 0.5 + rail_h * 0.55)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.08, 0.06, 1.0))
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=mat_mid)
            mat_curb = Matrix.Translation((xm, ry, (za + zb) * 0.5 + 0.08)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.18, 0.16, 1.0))
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=mat_curb)

        # Vertical posts + Turned Bronze Giboshi (擬宝珠) onion finials on 5 main posts per side
        post_xs = (-span_half + 0.08, -span_half * 0.5, 0.0, +span_half * 0.5, +span_half - 0.08)
        for idx, px in enumerate(post_xs):
            pz = bridge_arch_z(px, span_half)
            is_end = idx in (0, len(post_xs) - 1)
            ph = rail_h + (0.14 if is_end else 0.06)
            _add_box(bm_timber, (px, ry, pz + ph * 0.5), (0.16, 0.16, ph), bevel=0.01)
            # Turned bronze Giboshi finial cap
            z_cap = pz + ph
            bmesh.ops.create_cone(bm_bronze, cap_ends=True, segments=14, radius1=0.092, radius2=0.085, depth=0.11, matrix=Matrix.Translation((px, ry, z_cap + 0.055)))
            bmesh.ops.create_uvsphere(bm_bronze, u_segments=14, v_segments=10, radius=0.092, matrix=Matrix.Translation((px, ry, z_cap + 0.14)) @ Matrix.Diagonal((1.0, 1.0, 1.15, 1.0)))
            bmesh.ops.create_cone(bm_bronze, cap_ends=True, segments=14, radius1=0.055, radius2=0.008, depth=0.09, matrix=Matrix.Translation((px, ry, z_cap + 0.255)))

        # Dense vertical balusters
        for bi in range(22):
            bx = -span_half + 0.28 + (span_half * 2.0 - 0.56) * (bi / 21)
            bz = bridge_arch_z(bx, span_half)
            _add_box(bm_timber, (bx, ry, bz + rail_h * 0.5), (0.045, 0.045, rail_h - 0.12))

        # Sculpted snow ridge clinging to top handrail & deck edge curb (leaving center footpath wet & clear!)
        _add_snow_pillow(
            bm_snow,
            -span_half + 0.05,
            +span_half - 0.05,
            ry - 0.07,
            ry + 0.07,
            lambda x, _y: bridge_arch_z(x, span_half) + rail_h + 0.045,
            thickness=0.14,
            nx=16,
            ny=3,
            seed=401 if sy > 0 else 402,
        )
        # Soft snow bank along inner deck edges
        ya, yb = (ry - 0.42, ry - 0.04) if sy > 0 else (ry + 0.04, ry + 0.42)
        _add_snow_pillow(
            bm_snow,
            -span_half + 0.1,
            +span_half - 0.1,
            ya,
            yb,
            lambda x, _y: bridge_arch_z(x, span_half) + 0.01,
            thickness=0.16,
            nx=14,
            ny=4,
            seed=403 if sy > 0 else 404,
        )

    # Hanging icicles under bridge outer edge beams
    for sy in (-1.0, 1.0):
        ry = sy * (half_y + 0.02)
        for bi in range(12):
            ix = -2.5 + 5.0 * (bi / 11)
            iz = bridge_arch_z(ix, span_half) - 0.35
            _add_icicle_row(bm_icicle, ix, ry - 0.05, ry + 0.05, iz, spacing=0.2, seed=420 + bi + int(sy * 10))

    objs = [
        _new_mesh_obj("Bridge_Deck", bm_deck, mats["bridge_deck"], col, uv_scale=0.55),
        _new_mesh_obj("Bridge_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("Bridge_Vermilion", bm_vermilion, mats["wood_vermilion"], col, uv_scale=0.65),
        _new_mesh_obj("Bridge_Giboshi", bm_bronze, mats["bronze_giboshi"], col, smooth=True),
        _new_mesh_obj("Bridge_Abutments", bm_stone, mats["river_stone"], col, uv_scale=0.5),
        _new_mesh_obj("Bridge_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.5),
        _new_mesh_obj("Bridge_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
    ]
    return col, objs


def build_river_corridor_vs(mats: dict):
    """
    62m River Corridor (Y in [-31, +31] in Blender -> Z in [-31, +31] in Three.js)
    centered around the 30m Vertical Slice hero zone so depth shots look continuous.
    Includes stacked stone river embankments, cobble riverbed + wet rocks,
    dual wet stone walkways, riverside railings (with bridge openings), and curb snowdrifts.
    """
    col = _ensure_collection("River_Corridor_VS")
    bm_pave = bmesh.new()
    bm_stone = bmesh.new()
    bm_timber = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()

    y_min, y_max = -32.0, +32.0
    corridor_len = y_max - y_min
    river_half = 2.75

    # 1. Dual Wet Stone Walkways (West: X in [-7.6, -2.75], East: X in [+2.75, +7.6])
    # Subdivided grid so Three.js WetPavementShader has crisp per-vertex & world-space coordinates
    for sx in (-1.0, 1.0):
        x0 = sx * river_half
        x1 = sx * 7.6
        xa, xb = (min(x0, x1), max(x0, x1))
        nx, ny = 8, 64
        grid = []
        for ix in range(nx + 1):
            x = xa + (xb - xa) * (ix / nx)
            row = []
            for iy in range(ny + 1):
                y = y_min + corridor_len * (iy / ny)
                # Subtle natural drainage crown across stone walkway (+2.5cm center crown)
                u = ix / nx
                z = 0.025 * math.sin(u * math.pi)
                row.append(bm_pave.verts.new((x, y, z)))
            grid.append(row)
        for ix in range(nx):
            for iy in range(ny):
                bm_pave.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))

        # Stone Curb Capstone along river edge (Y = 0.0..0.12)
        _add_box(bm_stone, (sx * (river_half + 0.14), 0.0, 0.05), (0.34, corridor_len, 0.16))

        # Stacked Stone River Embankment Wall (Z = -2.15..0.0)
        _add_box(bm_stone, (sx * (river_half + 0.35), 0.0, -1.05), (0.75, corridor_len, 2.15))
        # Subtle stone buttress pilasters along river wall for shadow catch & realism
        for by in range(-28, 30, 5):
            _add_box(bm_stone, (sx * (river_half + 0.02), float(by), -1.08), (0.18, 0.55, 2.08))

        # Low Riverside Timber & Stone Railings (skipping Main Bridge opening Y in [-4.0, +0.0]!)
        rail_spans = [(-30.0, -4.15), (+0.15, +30.0)]
        for r_start, r_end in rail_spans:
            r_len = r_end - r_start
            rm = (r_start + r_end) * 0.5
            rx = sx * (river_half + 0.16)
            _add_box(bm_timber, (rx, rm, 0.86), (0.11, r_len, 0.08), bevel=0.01)
            _add_box(bm_timber, (rx, rm, 0.46), (0.07, r_len, 0.06))
            n_posts = max(3, int(r_len / 2.2))
            for pi in range(n_posts + 1):
                py = r_start + r_len * (pi / n_posts)
                _add_box(bm_timber, (rx, py, 0.48), (0.13, 0.13, 0.92))
            # Sculpted snow ribbon atop riverside rail
            _add_snow_pillow(
                bm_snow, rx - 0.06, rx + 0.06, r_start, r_end,
                lambda _x, _y: 0.90, thickness=0.12, nx=3, ny=max(8, int(r_len)), seed=500 + int(sx * 10 + r_start)
            )
            # Soft roadside snowdrifts along the river rail base (leaving central wet stone footpath exposed!)
            xa_s, xb_s = (rx - 0.52, rx + 0.05) if sx > 0 else (rx - 0.05, rx + 0.52)
            _add_snow_pillow(
                bm_snow, xa_s, xb_s, r_start + 0.2, r_end - 0.2,
                lambda _x, _y: 0.0, thickness=0.26, nx=4, ny=max(10, int(r_len * 0.8)), seed=520 + int(sx * 10 + r_start)
            )

        # Roadside snowbanks hugging the ryokan building foundations (|X| in [5.95, 7.15], skipping entrances)
        b_spans = [(-28.0, -4.5), (+0.5, +28.0)] if sx < 0 else [(-28.0, -3.5), (+0.5, +28.0)]
        for bs, be in b_spans:
            xa_b, xb_b = (sx * 5.95, sx * 7.15) if sx > 0 else (sx * 7.15, sx * 5.95)
            _add_snow_pillow(
                bm_snow, xa_b, xb_b, bs, be,
                lambda _x, _y: 0.0, thickness=0.34, nx=5, ny=max(10, int((be - bs) * 0.7)), seed=560 + int(sx * 15 + bs)
            )

        # Icicles along wet embankment stone lip
        _add_icicle_row(bm_icicle, sx * (river_half - 0.02), -24.0, +24.0, -0.05, spacing=0.85, seed=590 + int(sx * 5))

    # 2. Submerged Rocky Cobble Riverbed & Sculpted Angular Volcanic Andesite Boulders with Snow Caps (P1-2)
    bm_boulders = bmesh.new()
    _add_box(bm_stone, (0.0, 0.0, -2.05), (river_half * 2.2, corridor_len, 0.25))
    rng = random.Random(612)
    for b_idx in range(38):
        side = rng.choice([-1.0, 1.0])
        bx = side * rng.uniform(1.38, 2.42)
        by = rng.uniform(-24.0, +24.0)
        rx = rng.uniform(0.30, 0.62)
        ry = rng.uniform(0.36, 0.72)
        rz = rng.uniform(0.26, 0.48)
        bz = -1.62 + rng.uniform(0.0, 0.28)
        rot_z = rng.uniform(0, math.pi)
        ret = bmesh.ops.create_icosphere(bm_boulders, subdivisions=3, radius=1.0)
        verts = ret["verts"]
        c_rot = math.cos(rot_z)
        s_rot = math.sin(rot_z)
        max_z_b = -999.0
        for v in verts:
            p = v.co
            # Multi-frequency angular volcanic crag & river-strata displacement (never smooth bread loaves!)
            crag = (
                0.20 * math.sin(p.x * 3.1 + b_idx * 1.7) * math.cos(p.y * 2.8 - b_idx)
                + 0.14 * math.cos(p.z * 4.3 + p.x * 3.7 + b_idx * 0.5)
                + 0.09 * math.sin((p.x - p.y + p.z) * 6.2 + b_idx * 2.3)
            )
            # Flatten rock base & slightly bevel top ridge
            scale_r = 1.0 + crag
            lx = p.x * rx * scale_r
            ly = p.y * ry * scale_r
            lz = (p.z * (0.72 if p.z < 0 else 1.0)) * rz * scale_r
            wx = bx + lx * c_rot - ly * s_rot
            wy = by + lx * s_rot + ly * c_rot
            wz = bz + lz
            v.co = Vector((wx, wy, wz))
            if wz > max_z_b:
                max_z_b = wz

        # Add a natural pillowy white snow cap perched atop boulders protruding above the -1.35m water surface!
        if max_z_b > -1.25:
            cap_r = min(rx, ry) * 0.68
            cap_h = rng.uniform(0.08, 0.14)
            cap_ret = bmesh.ops.create_icosphere(bm_snow, subdivisions=2, radius=1.0)
            for sv in cap_ret["verts"]:
                sp = sv.co
                # Hemispherical snow cushion hugging boulder top
                s_crag = 1.0 + 0.12 * math.sin(sp.x * 4.0 + b_idx) * math.cos(sp.y * 4.0)
                sx_w = bx + sp.x * cap_r * s_crag
                sy_w = by + sp.y * cap_r * 1.05 * s_crag
                sz_w = max_z_b - 0.04 + max(-0.02, sp.z) * cap_h
                sv.co = Vector((sx_w, sy_w, sz_w))

    objs = [
        _new_mesh_obj("Walkway_WetStone", bm_pave, mats["wet_stone"], col, uv_scale=0.55),
        _new_mesh_obj("River_EmbankmentStone", bm_stone, mats["river_stone"], col, uv_scale=0.45),
        _new_mesh_obj("River_BouldersWet", bm_boulders, mats["river_boulder"], col, smooth=False, uv_scale=0.9),
        _new_mesh_obj("River_RailingsTimber", bm_timber, mats["wood_timber"], col, uv_scale=0.7),
        _new_mesh_obj("Corridor_SnowDrifts", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.65),
        _new_mesh_obj("Embankment_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
    ]
    return col, objs


def build_gas_lamp_asset(mats: dict):
    """
    Iconic Ginzan Onsen Taisho-Roman Wrought-Iron Gas Streetlamp (height = 3.30m)
    Origin at base center (0, 0, 0) for Three.js InstancedMesh / clean placement.
    """
    col = _ensure_collection("Prop_GasLamp")
    bm_iron = bmesh.new()
    bm_glass = bmesh.new()
    bm_snow = bmesh.new()

    # Stepped octagonal cast-iron pedestal base (Z = 0..0.68)
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=8, radius1=0.22, radius2=0.19, depth=0.18, matrix=Matrix.Translation((0, 0, 0.09)))
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=8, radius1=0.16, radius2=0.11, depth=0.48, matrix=Matrix.Translation((0, 0, 0.42)))
    # Ornamental collar ring
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=12, radius1=0.13, radius2=0.075, depth=0.10, matrix=Matrix.Translation((0, 0, 0.70)))
    # Tapered slender wrought-iron column (Z = 0.74..2.62)
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=12, radius1=0.062, radius2=0.044, depth=1.88, matrix=Matrix.Translation((0, 0, 1.68)))
    # Upper decorative cross-bar & lamp cradle collar
    _add_box(bm_iron, (0, 0, 2.48), (0.42, 0.035, 0.035))
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=12, radius1=0.07, radius2=0.12, depth=0.14, matrix=Matrix.Translation((0, 0, 2.66)))

    # Hexagonal Frosted Glass Gas Lantern Head (Z = 2.72..3.16)
    bmesh.ops.create_cone(bm_glass, cap_ends=True, segments=6, radius1=0.125, radius2=0.185, depth=0.42, matrix=Matrix.Translation((0, 0, 2.93)))
    # 6 thin wrought-iron corner mullions framing the glass head
    for i in range(6):
        a = i * (math.pi / 3.0)
        mx = math.cos(a) * 0.16
        my = math.sin(a) * 0.16
        _add_box(bm_iron, (mx, my, 2.93), (0.022, 0.022, 0.44))

    # Tiered cast-iron lantern roof hood & finial spike (Z = 3.14..3.42)
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=6, radius1=0.25, radius2=0.09, depth=0.15, matrix=Matrix.Translation((0, 0, 3.21)))
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=8, radius1=0.06, radius2=0.008, depth=0.14, matrix=Matrix.Translation((0, 0, 3.35)))

    # Realistic soft snow mound sitting atop the lantern hood!
    mat_snow = Matrix.Translation((0, 0, 3.28)) @ Matrix.Diagonal((0.23, 0.23, 0.09, 1.0))
    bmesh.ops.create_uvsphere(bm_snow, u_segments=12, v_segments=8, radius=1.0, matrix=mat_snow)

    objs = [
        _new_mesh_obj("GasLamp_Iron", bm_iron, mats["cast_iron"], col, smooth=True),
        _new_mesh_obj("GasLamp_Glass", bm_glass, mats["gas_glass"], col, smooth=False),
        _new_mesh_obj("GasLamp_SnowCap", bm_snow, mats["snow"], col, smooth=True),
    ]
    return col, objs


def build_snowy_valley_backdrop(mats: dict):
    """
    Phase 1.5 Scenic Valley Horizon (P1-3):
    - Removes all low-poly stacked-cone trees from the central river corridor sightline!
    - Adds a distant arched warm-lantern North Bridge silhouette (Y = +26.5m) framing the
      receding misty river gorge into the Yamagata snow mountains (pre-bridging Phase 2's 110m depth).
    - Places organic multi-cluster snow-draped cedar silhouettes strictly on the flanking high
      mountain slopes (|X| > 21m or far back mountain ridges) so center composition is pure cinema.
    """
    col = _ensure_collection("Env_Valley_VS")
    bm_snow = bmesh.new()
    bm_cedar = bmesh.new()
    bm_trunk = bmesh.new()
    bm_bridge_wood = bmesh.new()
    bm_bridge_glow = bmesh.new()

    def valley_height(x: float, y: float) -> float:
        dx_slope = max(0.0, abs(x) - 16.5)
        dy_north = max(0.0, y - 31.0)
        dy_south = max(0.0, -34.0 - y)
        if dx_slope <= 0.0 and dy_north <= 0.0 and dy_south <= 0.0:
            return -2.4
        # Gentle Yamagata snow gorge cradling the river below open cobalt sky
        h_side = (dx_slope ** 1.12) * 0.28
        h_end = (max(dy_north, dy_south) ** 1.12) * 0.28
        ridge = 2.6 * math.sin(x * 0.065 + y * 0.045) + 1.5 * math.cos(x * 0.11 - y * 0.08)
        return -1.5 + max(h_side, h_end) + ridge

    nx, ny = 36, 44
    x_min, x_max = -92.0, +92.0
    y_min, y_max = -92.0, +92.0
    grid = []
    for ix in range(nx + 1):
        x = x_min + (x_max - x_min) * (ix / nx)
        row = []
        for iy in range(ny + 1):
            y = y_min + (y_max - y_min) * (iy / ny)
            row.append(bm_snow.verts.new((x, y, valley_height(x, y))))
        grid.append(row)
    for ix in range(nx):
        for iy in range(ny):
            bm_snow.faces.new((grid[ix][iy], grid[ix + 1][iy], grid[ix + 1][iy + 1], grid[ix][iy + 1]))

    # Distant Arched North Bridge Silhouette at Y = +26.5m (draws eye naturally down the snowy river!)
    nb_y = 26.5
    nb_span = 3.15
    nb_w = 3.2
    for i in range(12):
        xa = -nb_span + (nb_span * 2.0) * (i / 12)
        xb = -nb_span + (nb_span * 2.0) * ((i + 1) / 12)
        xm = (xa + xb) * 0.5
        za = bridge_arch_z(xa, nb_span, 0.62)
        zb = bridge_arch_z(xb, nb_span, 0.62)
        seg_len = math.hypot(xb - xa, zb - za) + 0.05
        ang = -math.atan2(zb - za, xb - xa)
        # Deck & twin arched rails
        mat_d = Matrix.Translation((xm, nb_y, (za + zb) * 0.5 - 0.06)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, nb_w, 0.24, 1.0))
        bmesh.ops.create_cube(bm_bridge_wood, size=1.0, matrix=mat_d)
        for sy in (-1.0, 1.0):
            mat_r = Matrix.Translation((xm, nb_y + sy * (nb_w * 0.46), (za + zb) * 0.5 + 0.92)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.14, 0.12, 1.0))
            bmesh.ops.create_cube(bm_bridge_wood, size=1.0, matrix=mat_r)
            mat_s = Matrix.Translation((xm, nb_y + sy * (nb_w * 0.46), (za + zb) * 0.5 + 1.04)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 0.16, 0.14, 1.0))
            bmesh.ops.create_cube(bm_snow, size=1.0, matrix=mat_s)
    # Distant bridge warm gas lamps (4 slender warm-lit silhouettes framing the far mist!)
    for lx in (-2.95, +2.95):
        for ly in (nb_y - 1.75, nb_y + 1.75):
            bmesh.ops.create_cone(bm_bridge_wood, cap_ends=True, segments=8, radius1=0.09, radius2=0.045, depth=2.75, matrix=Matrix.Translation((lx, ly, 1.38)))
            bmesh.ops.create_cone(bm_bridge_glow, cap_ends=True, segments=6, radius1=0.14, radius2=0.19, depth=0.42, matrix=Matrix.Translation((lx, ly, 2.95)))

    # Organic flanking snow-covered cedar forest strictly on HIGH SIDE SLOPES (|X| >= 22m),
    # keeping the central misty valley gorge & snow ridge 100% clean behind the distant North Bridge!
    rng = random.Random(884)
    for t_idx in range(64):
        tx = rng.choice([-1.0, 1.0]) * rng.uniform(22.0, 58.0)
        ty = rng.uniform(-48.0, +72.0)
        tz = valley_height(tx, ty) - 1.15
        tree_h = rng.uniform(9.5, 16.0)
        bmesh.ops.create_cone(
            bm_trunk, cap_ends=True, segments=6, radius1=0.34, radius2=0.12, depth=tree_h * 0.55,
            matrix=Matrix.Translation((tx, ty, tz + tree_h * 0.25))
        )
        # Irregular organic asymmetric bough clusters (deformed icospheres, never geometric stacked cones!)
        for tier in range(5):
            f = tier / 5.0
            r_xy = (2.35 - f * 1.45) * (tree_h / 13.0) * rng.uniform(0.82, 1.18)
            r_z = tree_h * 0.16 * rng.uniform(0.85, 1.2)
            ox = rng.uniform(-0.35, 0.35) * (1.0 - f * 0.5)
            oy = rng.uniform(-0.35, 0.35) * (1.0 - f * 0.5)
            z_t = tz + tree_h * (0.30 + f * 0.62)
            ret = bmesh.ops.create_icosphere(bm_cedar, subdivisions=1, radius=1.0)
            for v in ret["verts"]:
                p = v.co
                n_jit = 1.0 + 0.22 * math.sin(p.x * 3.7 + t_idx + tier) * math.cos(p.y * 3.3 - tier)
                v.co = Vector((tx + ox + p.x * r_xy * n_jit, ty + oy + p.y * r_xy * n_jit, z_t + p.z * r_z * n_jit))
            # Soft snowy crown resting atop each bough cluster
            s_ret = bmesh.ops.create_icosphere(bm_snow, subdivisions=1, radius=1.0)
            for sv in s_ret["verts"]:
                sp = sv.co
                sv.co = Vector((
                    tx + ox + sp.x * r_xy * 0.88,
                    ty + oy + sp.y * r_xy * 0.88,
                    z_t + r_z * 0.48 + max(-0.15, sp.z) * r_z * 0.52,
                ))

    objs = [
        _new_mesh_obj("Valley_SnowSlopes", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.06),
        _new_mesh_obj("Valley_CedarFoliage", bm_cedar, mats["cedar_foliage"], col, smooth=True),
        _new_mesh_obj("Valley_CedarTrunks", bm_trunk, mats["wood_timber"], col, smooth=False),
        _new_mesh_obj("Distant_NorthBridgeWood", bm_bridge_wood, mats["wood_timber"], col, uv_scale=0.6),
        _new_mesh_obj("Distant_NorthBridgeLamps", bm_bridge_glow, mats["gas_glass"], col, smooth=False),
    ]
    return col, objs


def build_collision_proxy_vs(mats: dict):
    """
    Independent clean low-poly watertight collision mesh for Three.js three-mesh-bvh Capsule Collider:
    - Walkable west & east stone walkways (Y in [-26, +26])
    - Smooth arched Main Bridge walkable deck ramp (Y in [-3.9, -0.1], X in [-3.2, +3.2])
    - Invisible safety guard walls preventing player from walking through ryokans or falling into river.
    """
    col = _ensure_collection("Collision_Proxy_VS")
    bm = bmesh.new()

    # Walkable dual stone walkways
    _add_box(bm, (-4.9, 0.0, -0.25), (4.4, 54.0, 0.50))
    _add_box(bm, (+4.9, 0.0, -0.25), (4.4, 54.0, 0.50))

    # Smooth arched bridge ramp centered at Y = -2.0 (Three.js Z = +2.0)
    span_half = 3.2
    n_seg = 14
    for i in range(n_seg):
        xa = -span_half + (span_half * 2.0) * (i / n_seg)
        xb = -span_half + (span_half * 2.0) * ((i + 1) / n_seg)
        xm = (xa + xb) * 0.5
        za = bridge_arch_z(xa, 3.15)
        zb = bridge_arch_z(xb, 3.15)
        seg_len = math.hypot(xb - xa, zb - za) + 0.06
        ang = -math.atan2(zb - za, xb - xa)
        mat = Matrix.Translation((xm, -2.0, (za + zb) * 0.5 - 0.12)) @ Matrix.Rotation(ang, 4, "Y") @ Matrix.Diagonal((seg_len, 3.65, 0.24, 1.0))
        bmesh.ops.create_cube(bm, size=1.0, matrix=mat)

    # River edge containment rails (skipping bridge opening Y in [-3.85, -0.15])
    for sx in (-1.0, 1.0):
        rx = sx * 2.88
        _add_box(bm, (rx, -15.5, 1.25), (0.28, 23.3, 2.5))
        _add_box(bm, (rx, +13.5, 1.25), (0.28, 27.3, 2.5))
        # Building facade outer containment walls
        _add_box(bm, (sx * 6.55, 0.0, 2.0), (0.35, 54.0, 4.0))

    # Bridge side railings collision blockers
    for sy in (-3.88, -0.12):
        _add_box(bm, (0.0, sy, 1.4), (6.4, 0.24, 2.6))

    # North & south corridor end blockers (naturally aligned with snowbanks/mist)
    _add_box(bm, (0.0, +25.0, 2.0), (15.0, 0.5, 4.0))
    _add_box(bm, (0.0, -25.0, 2.0), (15.0, 0.5, 4.0))

    obj = _new_mesh_obj("Collision_Proxy_Mesh", bm, mats["cast_iron"], col, auto_uv=False)
    return col, [obj]
