"""
Blender 5.3.0 Phase 4 Authentic Ginzan Onsen Street Landmarks & Life Details:
Exports a lean, zero-embedded-texture PLACEHOLDER GLB:
  blender_raw/models/props/ginzan_street_landmarks.glb

Includes:
1. Warashi-yu (和楽足湯) Wooden Footbath Pavilion on West South Entrance (Blender (-6.05, -10.2, 0)):
   - Stacked stone hot-spring basin, glowing amber hot-water surface, wrap-around cedar bench,
     4-post timber shelter, single-pitch dark-tiled roof with sculpted snow pillow & eave icicles,
     plus 2 warm hanging chochin lanterns.
2. Retro Showa Cylindrical Red Postbox (昭和丸型ポスト) near Notoya south corner ((-6.25, -6.6, 0)):
   - Stone plinth, cast-iron foot, glossy vermilion cylinder, mail-slot hood, domed rain cap & snow hat.
3. Four Hero Ryokan Entrance Props (Bangasa oiled-paper umbrellas in timber stands + stacked Hinoki bath tubs):
   - Placed neatly against facade walls (|X| = 6.48) leaving full >2.1m clear stone walkway.
"""
import importlib
import math
import os
import sys
import bmesh
import bpy
from mathutils import Matrix, Vector

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
RAW_MODELS_DIR = os.path.join(os.path.dirname(SCRIPTS_DIR), "blender_raw", "models")

if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

m00 = importlib.import_module("00_materials")
m01 = importlib.import_module("01_hero_ryokans_vs")
sys.modules["_hero_helpers"] = m01
m03 = importlib.import_module("03_assemble_bake_export_vs")

_add_box = m01._add_box
_add_icicle_row = m01._add_icicle_row
_add_snow_pillow = m01._add_snow_pillow
_add_hanging_chochin = m01._add_hanging_chochin
_ensure_collection = m01._ensure_collection
_new_mesh_obj = m01._new_mesh_obj


def _ensure_placeholder_mat(name: str, color=(0.5, 0.5, 0.5, 1.0), roughness=0.6):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def _add_bangasa_umbrella(
    bm_canopy: bmesh.types.BMesh,
    bm_hinoki: bmesh.types.BMesh,
    bm_snow: bmesh.types.BMesh,
    origin: tuple,
    tilt_rot: Matrix,
    radius: float = 0.52,
    open_umbrella: bool = True,
):
    """Builds a traditional 16-rib Japanese oiled-paper umbrella (番傘) open or folded."""
    tx, ty, tz = origin
    base_mat = Matrix.Translation((tx, ty, tz)) @ tilt_rot

    if open_umbrella:
        # Bamboo shaft handle
        bmesh.ops.create_cone(
            bm_hinoki, cap_ends=True, segments=8, radius1=0.014, radius2=0.011, depth=0.92,
            matrix=base_mat @ Matrix.Translation((0.0, 0.0, 0.46)),
        )
        # 16-rib shallow conical oiled-paper canopy
        n_ribs = 16
        apex_z = 0.94
        rim_z = 0.72
        v_apex_top = bm_canopy.verts.new(base_mat @ Vector((0.0, 0.0, apex_z)))
        v_apex_bot = bm_canopy.verts.new(base_mat @ Vector((0.0, 0.0, apex_z - 0.018)))
        top_ring = []
        bot_ring = []
        for i in range(n_ribs):
            ang = (i / n_ribs) * math.pi * 2.0
            r_scallop = radius * (1.0 if i % 2 == 0 else 0.985)
            px = math.cos(ang) * r_scallop
            py = math.sin(ang) * r_scallop
            top_ring.append(bm_canopy.verts.new(base_mat @ Vector((px, py, rim_z))))
            bot_ring.append(bm_canopy.verts.new(base_mat @ Vector((px, py, rim_z - 0.012))))
        for i in range(n_ribs):
            j = (i + 1) % n_ribs
            bm_canopy.faces.new((v_apex_top, top_ring[i], top_ring[j]))
            bm_canopy.faces.new((v_apex_bot, bot_ring[j], bot_ring[i]))
            bm_canopy.faces.new((top_ring[i], bot_ring[i], bot_ring[j], top_ring[j]))

        # Subtle snow dusting cap perched on top of open umbrella
        bmesh.ops.create_cone(
            bm_snow, cap_ends=True, segments=12, radius1=radius * 0.44, radius2=0.03, depth=0.075,
            matrix=base_mat @ Matrix.Translation((0.0, 0.0, apex_z - 0.015)),
        )
    else:
        # Folded bangasa resting upright inside timber umbrella stand
        bmesh.ops.create_cone(
            bm_hinoki, cap_ends=True, segments=8, radius1=0.013, radius2=0.011, depth=0.88,
            matrix=base_mat @ Matrix.Translation((0.0, 0.0, 0.44)),
        )
        bmesh.ops.create_cone(
            bm_canopy, cap_ends=True, segments=10, radius1=0.044, radius2=0.022, depth=0.58,
            matrix=base_mat @ Matrix.Translation((0.0, 0.0, 0.56)),
        )


def _add_hinoki_tub(
    bm_hinoki: bmesh.types.BMesh,
    bm_bronze: bmesh.types.BMesh,
    center: tuple,
    radius: float = 0.135,
    height: float = 0.13,
):
    """Builds a traditional wooden Hinoki onsen bath bucket (湯桶) with twin bronze hoops."""
    cx, cy, cz = center
    bmesh.ops.create_cone(
        bm_hinoki, cap_ends=True, segments=14, radius1=radius * 0.92, radius2=radius, depth=height,
        matrix=Matrix.Translation((cx, cy, cz + height * 0.5)),
    )
    for hz in (cz + height * 0.28, cz + height * 0.76):
        r_hoop = radius * (0.945 if hz < cz + height * 0.5 else 0.985) + 0.004
        bmesh.ops.create_cone(
            bm_bronze, cap_ends=False, segments=14, radius1=r_hoop, radius2=r_hoop, depth=0.014,
            matrix=Matrix.Translation((cx, cy, hz)),
        )


def build_phase4_street_landmarks(mats: dict):
    col = _ensure_collection("Ginzan_Phase4_Landmarks")

    bm_stone = bmesh.new()
    bm_timber = bmesh.new()
    bm_roof = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()
    bm_chochin = bmesh.new()
    bm_iron = bmesh.new()
    bm_hotwater = bmesh.new()
    bm_postbox_red = bmesh.new()
    bm_umb_red = bmesh.new()
    bm_umb_indigo = bmesh.new()
    bm_hinoki = bmesh.new()
    bm_bronze = bmesh.new()

    # =========================================================================
    # 1. WARASHI-YU (和楽足湯) WOODEN FOOTBATH PAVILION — West South Entrance
    # Blender (-6.05, -10.2, 0.0) -> Three.js [-6.05, 0.0, +10.2]
    # Footprint X in [-6.98, -5.08] (leaves 2.3m clear stone walkway X in [-5.05, -2.75])
    # =========================================================================
    wx, wy = -6.02, -10.2
    x_back = -6.96
    x_front = -5.12
    y_s, y_n = wy - 1.80, wy + 1.80

    # Solid buried stone plinth & 4-wall hollow stone hot-spring trough
    _add_box(bm_stone, (wx, wy, 0.04), (1.88, 3.64, 0.20), bevel=0.015)
    # Trough perimeter walls (height Z = 0.14..0.48)
    _add_box(bm_stone, (x_back + 0.18, wy, 0.31), (0.36, 3.44, 0.36), bevel=0.01)
    _add_box(bm_stone, (x_front - 0.18, wy, 0.31), (0.36, 3.44, 0.36), bevel=0.01)
    _add_box(bm_stone, (wx, y_s + 0.24, 0.31), (1.40, 0.48, 0.36), bevel=0.01)
    _add_box(bm_stone, (wx, y_n - 0.24, 0.31), (1.40, 0.48, 0.36), bevel=0.01)
    # Recessed dark stone floor inside hot-spring basin
    _add_box(bm_stone, (wx, wy, 0.17), (1.28, 2.75, 0.12))

    # Steaming warm onsen water plane inside the recessed stone trough (Z = 0.43m)
    nx_w, ny_w = 8, 14
    w_grid = []
    for ix in range(nx_w + 1):
        px = (x_back + 0.34) + ((x_front - 0.34) - (x_back + 0.34)) * (ix / nx_w)
        row = []
        for iy in range(ny_w + 1):
            py = (y_s + 0.44) + ((y_n - 0.44) - (y_s + 0.44)) * (iy / ny_w)
            row.append(bm_hotwater.verts.new((px, py, 0.435)))
        w_grid.append(row)
    for ix in range(nx_w):
        for iy in range(ny_w):
            bm_hotwater.faces.new((w_grid[ix][iy], w_grid[ix + 1][iy], w_grid[ix + 1][iy + 1], w_grid[ix][iy + 1]))

    # Warm cedar seating benches capping river-facing & end walls of the footbath
    _add_box(bm_timber, (x_front - 0.16, wy, 0.515), (0.42, 3.50, 0.065), bevel=0.01)
    _add_box(bm_timber, (x_back + 0.16, wy, 0.515), (0.36, 3.50, 0.065), bevel=0.01)
    _add_box(bm_timber, (wx, y_s + 0.22, 0.515), (1.42, 0.44, 0.065), bevel=0.01)
    _add_box(bm_timber, (wx, y_n - 0.22, 0.515), (1.42, 0.44, 0.065), bevel=0.01)

    # 4 cedar corner posts + top eaves beams + back vertical lattice screen (koshi)
    z_front_eave = 2.34
    z_back_eave = 2.78
    for px, ph in ((x_back + 0.12, z_back_eave), (x_front - 0.12, z_front_eave)):
        for py in (y_s + 0.14, y_n - 0.14):
            _add_box(bm_timber, (px, py, ph * 0.5), (0.13, 0.13, ph), bevel=0.008)
    _add_box(bm_timber, (x_front - 0.12, wy, z_front_eave - 0.06), (0.13, 3.52, 0.14))
    _add_box(bm_timber, (x_back + 0.12, wy, z_back_eave - 0.06), (0.13, 3.52, 0.14))

    # Back windbreak wooden lattice slats along X = x_back + 0.08
    for bi in range(15):
        sy = (y_s + 0.28) + ((y_n - 0.28) - (y_s + 0.28)) * (bi / 14)
        _add_box(bm_timber, (x_back + 0.08, sy, 1.52), (0.04, 0.055, 1.98))
    _add_box(bm_timber, (x_back + 0.08, wy, 1.15), (0.06, 3.35, 0.07))
    _add_box(bm_timber, (x_back + 0.08, wy, 1.95), (0.06, 3.35, 0.07))

    # Exposed sloped rafters under the footbath roof
    x_roof_in = x_back - 0.12
    x_roof_out = x_front + 0.24
    roof_span_x = x_roof_out - x_roof_in
    roof_slope_ang = math.atan2(z_back_eave - z_front_eave, roof_span_x)
    roof_len = math.hypot(roof_span_x, z_back_eave - z_front_eave)
    roof_cx = (x_roof_in + x_roof_out) * 0.5
    roof_cz = (z_back_eave + z_front_eave) * 0.5
    for ri in range(9):
        ry = (y_s - 0.18) + ((y_n + 0.18) - (y_s - 0.18)) * (ri / 8)
        mat_r = (
            Matrix.Translation((roof_cx, ry, roof_cz - 0.06))
            @ Matrix.Rotation(roof_slope_ang, 4, "Y")
            @ Matrix.Diagonal((roof_len, 0.075, 0.09, 1.0))
        )
        bmesh.ops.create_cube(bm_timber, size=1.0, matrix=mat_r)

    # Dark-tiled pitched roof slab
    mat_roof = (
        Matrix.Translation((roof_cx, wy, roof_cz + 0.03))
        @ Matrix.Rotation(roof_slope_ang, 4, "Y")
        @ Matrix.Diagonal((roof_len + 0.08, 4.18, 0.11, 1.0))
    )
    bmesh.ops.create_cube(bm_roof, size=1.0, matrix=mat_roof)

    # Thick sculpted snow blanket atop footbath roof (+0.075m clean clearance over tiles)
    def footbath_roof_z(x: float, _y: float) -> float:
        t = max(0.0, min(1.0, (x - x_roof_in) / roof_span_x))
        return z_back_eave * (1.0 - t) + z_front_eave * t + 0.085

    _add_snow_pillow(
        bm_snow, x_roof_in - 0.04, x_roof_out + 0.08, y_s - 0.30, y_n + 0.30,
        footbath_roof_z, thickness=0.30, nx=6, ny=10, seed=4102, lip_drop_x_pos=0.14
    )
    _add_icicle_row(bm_icicle, x_roof_out + 0.03, y_s - 0.18, y_n + 0.18, z_front_eave - 0.03, spacing=0.28, seed=4105)

    # Two warm hanging paper chochin lanterns under front eave
    _add_hanging_chochin(bm_chochin, bm_iron, (x_front + 0.05, y_s + 0.25, z_front_eave - 0.28), radius=0.13, height=0.32)
    _add_hanging_chochin(bm_chochin, bm_iron, (x_front + 0.05, y_n - 0.25, z_front_eave - 0.28), radius=0.13, height=0.32)

    # Hinoki wooden tub sitting on the footbath corner bench
    _add_hinoki_tub(bm_hinoki, bm_bronze, (x_front - 0.16, y_n - 0.28, 0.55), radius=0.125, height=0.12)

    # =========================================================================
    # 2. RETRO SHOWA CYLINDRICAL RED POSTBOX (昭和丸型ポスト)
    # Blender (-6.25, -6.6, 0.0) -> Three.js [-6.25, 0.0, +6.6] (Notoya south corner)
    # =========================================================================
    px, py = -6.25, -6.6
    # Stone plinth & cast-iron pedestal
    bmesh.ops.create_cone(
        bm_stone, cap_ends=True, segments=8, radius1=0.30, radius2=0.26, depth=0.16,
        matrix=Matrix.Translation((px, py, 0.06)),
    )
    bmesh.ops.create_cone(
        bm_iron, cap_ends=True, segments=16, radius1=0.20, radius2=0.135, depth=0.38,
        matrix=Matrix.Translation((px, py, 0.32)),
    )
    # Classic red cylindrical postbox body
    bmesh.ops.create_cone(
        bm_postbox_red, cap_ends=True, segments=20, radius1=0.21, radius2=0.21, depth=0.74,
        matrix=Matrix.Translation((px, py, 0.86)),
    )
    # Protruding mail-slot rain hood facing the street (+X) & dark recessed slot
    _add_box(bm_postbox_red, (px + 0.20, py, 1.07), (0.10, 0.22, 0.09), bevel=0.01)
    _add_box(bm_iron, (px + 0.21, py, 1.02), (0.04, 0.17, 0.032))
    # Decorative lower collar ring & domed overhanging rain cap
    bmesh.ops.create_cone(
        bm_postbox_red, cap_ends=True, segments=20, radius1=0.23, radius2=0.23, depth=0.045,
        matrix=Matrix.Translation((px, py, 0.51)),
    )
    bmesh.ops.create_cone(
        bm_postbox_red, cap_ends=True, segments=20, radius1=0.265, radius2=0.245, depth=0.05,
        matrix=Matrix.Translation((px, py, 1.245)),
    )
    bmesh.ops.create_uvsphere(
        bm_postbox_red, u_segments=20, v_segments=10, radius=0.235,
        matrix=Matrix.Translation((px, py, 1.255)) @ Matrix.Diagonal((1.0, 1.0, 0.55, 1.0)),
    )
    # Soft snow cap perched atop the red postbox dome
    bmesh.ops.create_uvsphere(
        bm_snow, u_segments=14, v_segments=8, radius=0.225,
        matrix=Matrix.Translation((px, py, 1.355)) @ Matrix.Diagonal((1.0, 1.0, 0.38, 1.0)),
    )

    # =========================================================================
    # 3. FOUR HERO RYOKAN ENTRANCE PROPS (Bangasa Umbrellas & Hinoki Tubs)
    # Tucked neatly at |X| = 6.48 beside each hero porch (zero walkway obstruction!)
    # =========================================================================
    entrance_spots = [
        # (bx, by, facing_sign, primary_red)
        (-6.48, -4.4, +1.0, True),    # Notoya Hero (Three.js Z = +4.4)
        (+6.48, -0.1, -1.0, False),   # Shikkui Hero (Three.js Z = +0.1)
        (-6.48, +11.0, +1.0, True),   # Yukimiya Hero (Three.js Z = -11.0)
        (+6.48, -15.6, -1.0, False),  # Lantern Corner Hero (Three.js Z = +15.6)
    ]
    for ex, ey, s_face, primary_red in entrance_spots:
        # Compact dark cedar wooden umbrella stand box
        _add_box(bm_timber, (ex, ey, 0.28), (0.34, 0.44, 0.56), bevel=0.01)
        _add_box(bm_timber, (ex, ey, 0.56), (0.38, 0.48, 0.045), bevel=0.008)

        # Two folded umbrellas upright inside the stand (crimson + indigo)
        _add_bangasa_umbrella(
            bm_umb_red, bm_hinoki, bm_snow,
            (ex + s_face * 0.04, ey - 0.09, 0.06),
            Matrix.Rotation(0.08 * s_face, 4, "Y") @ Matrix.Rotation(-0.06, 4, "X"),
            open_umbrella=False,
        )
        _add_bangasa_umbrella(
            bm_umb_indigo, bm_hinoki, bm_snow,
            (ex - s_face * 0.04, ey + 0.09, 0.06),
            Matrix.Rotation(-0.07 * s_face, 4, "Y") @ Matrix.Rotation(0.08, 4, "X"),
            open_umbrella=False,
        )

        # One open traditional Bangasa oiled-paper umbrella leaning gracefully beside the porch
        open_bm = bm_umb_red if primary_red else bm_umb_indigo
        tilt_m = Matrix.Rotation(0.62 * s_face, 4, "Y") @ Matrix.Rotation(0.18, 4, "X")
        _add_bangasa_umbrella(
            open_bm, bm_hinoki, bm_snow,
            (ex - s_face * 0.14, ey + 0.54, 0.02),
            tilt_m,
            radius=0.49,
            open_umbrella=True,
        )

        # Pair of stacked Hinoki onsen bath buckets beside the umbrella stand
        _add_hinoki_tub(bm_hinoki, bm_bronze, (ex + s_face * 0.06, ey - 0.44, 0.0), radius=0.135, height=0.13)
        _add_hinoki_tub(bm_hinoki, bm_bronze, (ex + s_face * 0.02, ey - 0.42, 0.13), radius=0.125, height=0.12)

    # Placeholder materials for clean glTF export (SharedMaterialLibrary resolves by mesh/mat name in Three.js!)
    mat_hotwater = _ensure_placeholder_mat("Mat_OnsenHotWater", (0.28, 0.36, 0.38, 1.0), 0.08)
    mat_postbox_red = _ensure_placeholder_mat("Mat_PostboxRed", (0.72, 0.10, 0.08, 1.0), 0.34)
    mat_umb_red = _ensure_placeholder_mat("Mat_UmbrellaRed", (0.68, 0.11, 0.10, 1.0), 0.52)
    mat_umb_indigo = _ensure_placeholder_mat("Mat_UmbrellaIndigo", (0.10, 0.17, 0.32, 1.0), 0.54)
    mat_hinoki = _ensure_placeholder_mat("Mat_HinokiWood", (0.74, 0.56, 0.34, 1.0), 0.62)

    objs = [
        _new_mesh_obj("Landmarks_Stone", bm_stone, mats["river_stone"], col, uv_scale=0.55),
        _new_mesh_obj("Landmarks_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.70),
        _new_mesh_obj("Landmarks_Roof", bm_roof, mats["roof_tiles"], col, uv_scale=0.48),
        _new_mesh_obj("Landmarks_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.65),
        _new_mesh_obj("Landmarks_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
        _new_mesh_obj("Landmarks_Chochin", bm_chochin, mats["chochin_warm"], col, smooth=True),
        _new_mesh_obj("Landmarks_Iron", bm_iron, mats["cast_iron"], col, smooth=True),
        _new_mesh_obj("Landmarks_HotWater", bm_hotwater, mat_hotwater, col, smooth=True, uv_scale=0.8),
        _new_mesh_obj("Landmarks_PostboxRed", bm_postbox_red, mat_postbox_red, col, smooth=True),
        _new_mesh_obj("Landmarks_UmbrellaRed", bm_umb_red, mat_umb_red, col, smooth=False),
        _new_mesh_obj("Landmarks_UmbrellaIndigo", bm_umb_indigo, mat_umb_indigo, col, smooth=False),
        _new_mesh_obj("Landmarks_Hinoki", bm_hinoki, mat_hinoki, col, smooth=True, uv_scale=0.85),
        _new_mesh_obj("Landmarks_Giboshi", bm_bronze, mats["bronze_giboshi"], col, smooth=True),
    ]
    return col, objs


def run_export():
    m03.clear_scene()
    mats = m00.create_material_library()
    _, objs = build_phase4_street_landmarks(mats)
    out_path = os.path.join(RAW_MODELS_DIR, "props", "ginzan_street_landmarks.glb")
    m03.export_objs_glb(objs, out_path)
    print(f"PHASE4_LANDMARKS_EXPORT_OK -> {out_path}")


if __name__ == "__main__":
    run_export()
