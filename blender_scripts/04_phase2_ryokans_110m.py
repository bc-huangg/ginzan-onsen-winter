"""
Blender 5.3.0 Phase 2 Full 110m Street Ryokan Builders:
- Hero 3: Yukimiya Riverside Engawa Teahouse & Double-Eave Ryokan (West Bank, Y = +14.5)
- Hero 4: Taisho Wa-Yo Arched-Window & Lantern Corner Ryokan (East Bank, Y = -18.0)
- North Street Cluster (4 distinct 3-4 story ryokans, Y = +13.5..+42.0)
- South Street Cluster (4 distinct 3-4 story ryokans, Y = -31.5..-17.5)
Combined with Hero 1 (Notoya) and Hero 2 (Shikkui) -> 12 unique non-repeating buildings!
"""
import math
import random
import bmesh
import bpy
from mathutils import Matrix

from _hero_helpers import (
    _add_balcony_railing,
    _add_box,
    _add_hanging_chochin,
    _add_icicle_row,
    _add_main_gabled_roof,
    _add_pitched_eave_with_rafters,
    _add_recessed_shoji_window,
    _add_snow_pillow,
    _add_uv_quad,
    _ensure_collection,
    _new_mesh_obj,
)


def build_hero_yukimiya_engawa(mats: dict):
    """
    Hero Ryokan 3 (West Bank, placed at X = -11.0, Y = +13.2):
    'Yukimiya' 3.5-Story Riverside Engawa Veranda & Teahouse Ryokan.
    Distinct silhouette: cantilevered 1F covered wooden engawa gallery with glowing red-warm chochin row,
    wide horizontal yukimi-shoji bay windows, deep double-tiered eaves, and Yukimiya vertical kanban.
    """
    col = _ensure_collection("Hero_Ryokan_Yukimiya")
    bm_planks = bmesh.new()
    bm_timber = bmesh.new()
    bm_vermilion = bmesh.new()
    bm_shikkui = bmesh.new()
    bm_stone = bmesh.new()
    bm_roof = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()
    bm_interior = bmesh.new()
    bm_shoji_bright = bmesh.new()
    bm_shoji_soft = bmesh.new()
    bm_shoji_dim = bmesh.new()
    bm_win_dark = bmesh.new()
    bm_kanban = bmesh.new()
    bm_noren = bmesh.new()
    bm_chochin = bmesh.new()
    bm_iron = bmesh.new()

    depth_x = 8.4
    length_y = 13.4
    fx = depth_x * 0.5  # +4.2 facing +X toward river

    # 1. Elevated Stone Plinth & Open Engawa Tea Deck (Z = 0..0.55)
    _add_box(bm_stone, (0.0, 0.0, 0.26), (depth_x + 0.16, length_y + 0.16, 0.52))
    # Protruding covered engawa timber veranda deck (1.05m deep along south-center)
    _add_box(bm_timber, (fx + 0.52, -1.2, 0.50), (1.10, 8.6, 0.14))
    _add_box(bm_stone, (fx + 0.52, -1.2, 0.22), (1.05, 8.5, 0.42))
    # Stone entry steps at north bay (Y = +4.4)
    _add_box(bm_stone, (fx + 0.32, +4.4, 0.14), (0.68, 2.8, 0.28))

    # 2. Ground Floor (Z = 0.52..3.45): Deep Timber Engawa Teahouse Arcade + Corner Entry
    _add_box(bm_planks, (-0.35, 0.0, 1.98), (depth_x - 0.70, length_y, 2.94))
    # Exposed engawa porch colonnade posts & vermilion low rail
    for py in (-5.3, -3.2, -1.1, +1.0, +3.0, +5.8):
        _add_box(bm_timber, (fx + 0.92, py, 1.92), (0.18, 0.18, 2.86), bevel=0.01)
    # Engawa low wooden bench & balustrade
    _add_box(bm_vermilion, (fx + 0.92, -1.2, 1.18), (0.09, 8.4, 0.07))
    for i in range(28):
        by = -5.2 + 8.1 * (i / 27)
        _add_box(bm_timber, (fx + 0.92, by, 0.86), (0.032, 0.032, 0.62))

    # Wide glowing teahouse shoji sliding doors along engawa & entry
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, fx - 0.15, +1.0, -3.2, 0.62, 3.2, 2.25, recess_depth=0.38, koshi_bars=11, quadrant=0)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, fx - 0.15, +1.0, +0.4, 0.62, 3.0, 2.25, recess_depth=0.38, koshi_bars=10, quadrant=2)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, fx - 0.15, +1.0, +4.4, 0.62, 2.5, 2.30, recess_depth=0.40, koshi_bars=8, quadrant=1)

    # Indigo Noren at entrance + Yukimiya vertical kanban + 4 warm hanging chochin along engawa eaves!
    _add_uv_quad(bm_noren, (fx + 0.84, +3.25, 2.15), (fx + 0.84, +5.55, 2.15), (fx + 0.84, +5.55, 3.05), (fx + 0.84, +3.25, 3.05))
    _add_box(bm_timber, (fx + 0.84, +4.4, 3.08), (0.06, 2.5, 0.06))
    _add_box(bm_timber, (fx + 0.88, +2.65, 2.22), (0.08, 0.58, 1.52))
    _add_uv_quad(bm_kanban, (fx + 0.93, +2.38, 1.48), (fx + 0.93, +2.92, 1.48), (fx + 0.93, +2.92, 2.96), (fx + 0.93, +2.38, 2.96))
    for cy in (-4.25, -2.15, -0.05, +2.0):
        _add_hanging_chochin(bm_chochin, bm_iron, (fx + 1.02, cy, 2.68), radius=0.13, height=0.32)

    # Wide sweeping 1F engawa eave protecting the teahouse corridor
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, +1.0, -6.8, +6.8, 3.55, overhang=1.42, drop=0.44, snow_thickness=0.32, seed=601)

    # 3. 2F & 3F (Z = 3.45..9.30): Dark Cedar Lower Band + White Shikkui 3F + Sweeping Horizontal Bay Windows
    _add_box(bm_planks, (0.0, 0.0, 4.92), (depth_x, length_y, 2.94))
    _add_box(bm_shikkui, (0.0, 0.0, 7.86), (depth_x, length_y, 2.94))
    for gy in (-6.62, -3.5, 0.0, +3.5, +6.62):
        _add_box(bm_timber, (fx + 0.04, gy, 6.38), (0.18, 0.20, 5.95))
    for gz in (3.50, 6.38, 9.28):
        _add_box(bm_timber, (fx + 0.05, 0.0, gz), (0.20, length_y + 0.2, 0.22))

    # 2F Wide Yukimi (Snow-viewing) Bay Windows + 3F Varied Guest Rooms (4-tier natural rhythm)
    y2_tiers = [bm_shoji_bright, bm_shoji_soft, bm_shoji_dim, bm_shoji_bright]
    y3_tiers = [bm_shoji_dim, bm_shoji_bright, bm_win_dark, bm_shoji_soft]
    for idx, wy in enumerate((-4.8, -1.6, +1.6, +4.8)):
        _add_recessed_shoji_window(bm_timber, bm_interior, y2_tiers[idx], fx, +1.0, wy, 3.98, 2.35, 1.88, recess_depth=0.46, koshi_bars=8, quadrant=(idx) % 4)
        _add_recessed_shoji_window(bm_timber, bm_interior, y3_tiers[idx], fx, +1.0, wy, 6.88, 2.15, 1.86, recess_depth=0.42, koshi_bars=7, quadrant=(idx + 2) % 4)

    # Intermediate rain eave between 2F and 3F + 3F full-length dark timber snow balcony
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, +1.0, -6.8, +6.8, 6.36, overhang=0.82, drop=0.26, snow_thickness=0.24, seed=605)
    _add_balcony_railing(bm_timber, bm_timber, bm_snow, fx, +1.0, -6.2, +6.2, 6.45, depth=0.88, rail_h=0.92, use_vermilion=False, seed=608)

    # 4. Grand Sweeping Irimoya Roof + Front Chidori-hafu Gable Accent (Z_eave = 9.30, ridge = 12.65)
    _add_main_gabled_roof(bm_roof, bm_timber, bm_snow, bm_icicle, 0.0, 0.0, depth_x, length_y, 9.30, 3.35, eave_overhang=1.30, facing_sign=+1.0, seed=612)
    # Chidori-hafu decorative attic gable perched toward the river
    _add_box(bm_shikkui, (fx - 0.55, 0.0, 10.35), (1.6, 4.2, 1.55))
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, fx + 0.25, +1.0, 0.0, 9.75, 2.1, 1.15, recess_depth=0.26, koshi_bars=8, quadrant=1)
    gx_in, gx_out = fx - 1.5, fx + 1.15
    for sy in (-1.0, 1.0):
        p0 = bm_roof.verts.new((gx_in, 0.0, 12.25))
        p1 = bm_roof.verts.new((gx_out, 0.0, 12.00))
        p2 = bm_roof.verts.new((gx_out, sy * 2.65, 10.85))
        p3 = bm_roof.verts.new((gx_in, sy * 2.65, 11.10))
        bm_roof.faces.new((p0, p1, p2, p3) if sy < 0 else (p0, p3, p2, p1))
    def ch_z(x, y):
        xf = max(0.0, min(1.0, (x - gx_in) / (gx_out - gx_in)))
        yf = min(1.0, abs(y) / 2.65)
        return 12.25 - 0.25 * xf - 1.15 * yf + 0.06
    _add_snow_pillow(bm_snow, gx_in, gx_out + 0.08, -2.65, +2.65, ch_z, thickness=0.30, nx=5, ny=10, seed=618, lip_drop_x_pos=0.14)

    objs = [
        _new_mesh_obj("Yukimiya_Planks", bm_planks, mats["wood_planks"], col, uv_scale=0.38),
        _new_mesh_obj("Yukimiya_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("Yukimiya_Vermilion", bm_vermilion, mats["wood_vermilion"], col, uv_scale=0.75),
        _new_mesh_obj("Yukimiya_Shikkui", bm_shikkui, mats["shikkui"], col, uv_scale=0.35),
        _new_mesh_obj("Yukimiya_Stone", bm_stone, mats["river_stone"], col, uv_scale=0.45),
        _new_mesh_obj("Yukimiya_Roof", bm_roof, mats["roof_tiles"], col, uv_scale=0.42),
        _new_mesh_obj("Yukimiya_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.60),
        _new_mesh_obj("Yukimiya_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
        _new_mesh_obj("Yukimiya_Interior", bm_interior, mats["interior_room"], col, uv_scale=0.5),
        _new_mesh_obj("Yukimiya_ShojiBright", bm_shoji_bright, mats["shoji_bright"], col, auto_uv=False),
        _new_mesh_obj("Yukimiya_ShojiSoft", bm_shoji_soft, mats["shoji_soft"], col, auto_uv=False),
        _new_mesh_obj("Yukimiya_ShojiDim", bm_shoji_dim, mats["shoji_dim"], col, auto_uv=False),
        _new_mesh_obj("Yukimiya_WindowDark", bm_win_dark, mats["window_dark"], col, auto_uv=False),
        _new_mesh_obj("Yukimiya_Kanban", bm_kanban, mats["kanban_yukimiya"], col, auto_uv=False),
        _new_mesh_obj("Yukimiya_Noren", bm_noren, mats["noren_indigo"], col, auto_uv=False),
        _new_mesh_obj("Yukimiya_Chochin", bm_chochin, mats["chochin_warm"], col, smooth=True),
        _new_mesh_obj("Yukimiya_Iron", bm_iron, mats["cast_iron"], col, smooth=True),
    ]
    return col, objs


def build_hero_lantern_corner(mats: dict):
    """
    Hero Ryokan 4 (East Bank South, placed at X = +11.0, Y = -17.8):
    4-Story Taisho Wa-Yo (Japanese-Western Fusion) 'Lantern Corner' Ryokan near South Bridge.
    Features a row of 5 warm glowing chochin lanterns along a recessed wooden arcade,
    2F Taisho Western-accented tall transomed bay windows, 3F/4F vermilion-trimmed balconies & corner turret gable.
    """
    col = _ensure_collection("Hero_Ryokan_LanternCorner")
    bm_planks = bmesh.new()
    bm_timber = bmesh.new()
    bm_vermilion = bmesh.new()
    bm_shikkui = bmesh.new()
    bm_stone = bmesh.new()
    bm_roof = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()
    bm_interior = bmesh.new()
    bm_shoji_bright = bmesh.new()
    bm_shoji_soft = bmesh.new()
    bm_shoji_dim = bmesh.new()
    bm_win_dark = bmesh.new()
    bm_stained = bmesh.new()
    bm_noren = bmesh.new()
    bm_chochin = bmesh.new()
    bm_iron = bmesh.new()

    depth_x = 8.4
    length_y = 13.0
    fx = -depth_x * 0.5  # -4.2 facing -X toward river

    # 1. Stone Foundation & Corner Entry Plinth
    _add_box(bm_stone, (0.0, 0.0, 0.25), (depth_x + 0.16, length_y + 0.16, 0.50))
    _add_box(bm_stone, (fx - 0.30, -2.6, 0.14), (0.65, 3.0, 0.28))

    # 2. Ground Floor (Z = 0.50..3.50): Intimate Lantern Arcade with 5 Glowing Paper Chochin!
    _add_box(bm_planks, (0.35, 0.0, 2.00), (depth_x - 0.70, length_y, 3.00))
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, fx + 0.18, -1.0, -2.6, 0.60, 2.6, 2.38, recess_depth=0.45, koshi_bars=9, quadrant=0)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, fx, -1.0, +1.8, 1.00, 3.1, 1.92, recess_depth=0.45, koshi_bars=11, quadrant=3)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_dim, fx, -1.0, +5.0, 1.00, 2.0, 1.92, recess_depth=0.40, koshi_bars=7, quadrant=1)

    # Crimson noren + 5 intimate hanging chochin lanterns forming the signature 'Lantern Corner'!
    _add_uv_quad(bm_noren, (fx - 0.20, -1.35, 2.15), (fx - 0.20, -3.85, 2.15), (fx - 0.20, -3.85, 3.08), (fx - 0.20, -1.35, 3.08))
    _add_box(bm_timber, (fx - 0.20, -2.6, 3.11), (0.06, 2.7, 0.06))
    for cy in (-5.1, -3.5, -1.7, +0.4, +3.2):
        _add_hanging_chochin(bm_chochin, bm_iron, (fx - 0.85, cy, 2.68), radius=0.14, height=0.34)

    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, -1.0, -6.6, +6.6, 3.52, overhang=1.12, drop=0.38, snow_thickness=0.30, seed=701)

    # 3. 2F / 3F / 4F (Z = 3.50..11.65): White Shikkui 2F-3F + Dark Timber 4F Attic
    _add_box(bm_shikkui, (0.0, 0.0, 6.45), (depth_x, length_y, 5.90))
    _add_box(bm_planks, (0.15, 0.0, 10.55), (depth_x - 0.3, length_y - 0.2, 2.30))
    for gy in (-6.42, -3.4, -0.4, +2.6, +6.42):
        _add_box(bm_timber, (fx - 0.04, gy, 6.45), (0.18, 0.20, 5.95))
    for gz in (3.55, 6.42, 9.38, 11.62):
        _add_box(bm_timber, (fx - 0.05, 0.0, gz), (0.20, length_y + 0.2, 0.22))

    # Taisho decorative stained-glass accent window on south-corner bay (2F)
    _add_box(bm_timber, (fx - 0.12, -4.9, 5.05), (0.24, 1.85, 2.15))
    _add_uv_quad(bm_stained, (fx - 0.25, -4.08, 4.10), (fx - 0.25, -5.72, 4.10), (fx - 0.25, -5.72, 6.00), (fx - 0.25, -4.08, 6.00))

    # Varied 4-tier windows across 2F, 3F, 4F
    c2_tiers = [bm_shoji_bright, bm_shoji_soft, bm_shoji_bright]
    c3_tiers = [bm_shoji_soft, bm_win_dark, bm_shoji_bright, bm_shoji_dim]
    c4_tiers = [bm_shoji_dim, bm_shoji_soft, bm_win_dark]
    for i, wy in enumerate((-1.9, +1.1, +4.4)):
        _add_recessed_shoji_window(bm_timber, bm_interior, c2_tiers[i], fx, -1.0, wy, 4.02, 2.1, 1.92, recess_depth=0.44, koshi_bars=7, quadrant=(i + 1) % 4)
        _add_recessed_shoji_window(bm_timber, bm_interior, c4_tiers[i], fx + 0.15, -1.0, wy, 9.85, 1.85, 1.45, recess_depth=0.35, koshi_bars=6, quadrant=(i + 2) % 4)
    for i, wy in enumerate((-4.8, -1.9, +1.1, +4.4)):
        _add_recessed_shoji_window(bm_timber, bm_interior, c3_tiers[i], fx, -1.0, wy, 6.90, 2.0, 1.88, recess_depth=0.44, koshi_bars=7, quadrant=(i + 3) % 4)

    # 3F Vermilion-accented cantilevered balcony + intermediate eave
    _add_balcony_railing(bm_timber, bm_vermilion, bm_snow, fx, -1.0, -6.1, +6.1, 6.50, depth=0.92, rail_h=0.94, use_vermilion=True, seed=710)
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, -1.0, -6.6, +6.6, 9.40, overhang=0.72, drop=0.24, snow_thickness=0.22, seed=712)

    # 4. Sweeping 4-Story Roof (Z_eave = 11.60, ridge = 14.20)
    _add_main_gabled_roof(bm_roof, bm_timber, bm_snow, bm_icicle, 0.0, 0.0, depth_x - 0.1, length_y, 11.60, 2.60, eave_overhang=1.22, facing_sign=-1.0, seed=720)

    objs = [
        _new_mesh_obj("LanternCorner_Planks", bm_planks, mats["wood_planks"], col, uv_scale=0.38),
        _new_mesh_obj("LanternCorner_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("LanternCorner_Vermilion", bm_vermilion, mats["wood_vermilion"], col, uv_scale=0.75),
        _new_mesh_obj("LanternCorner_Shikkui", bm_shikkui, mats["shikkui"], col, uv_scale=0.35),
        _new_mesh_obj("LanternCorner_Stone", bm_stone, mats["river_stone"], col, uv_scale=0.45),
        _new_mesh_obj("LanternCorner_Roof", bm_roof, mats["roof_tiles"], col, uv_scale=0.42),
        _new_mesh_obj("LanternCorner_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.60),
        _new_mesh_obj("LanternCorner_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
        _new_mesh_obj("LanternCorner_Interior", bm_interior, mats["interior_room"], col, uv_scale=0.5),
        _new_mesh_obj("LanternCorner_ShojiBright", bm_shoji_bright, mats["shoji_bright"], col, auto_uv=False),
        _new_mesh_obj("LanternCorner_ShojiSoft", bm_shoji_soft, mats["shoji_soft"], col, auto_uv=False),
        _new_mesh_obj("LanternCorner_ShojiDim", bm_shoji_dim, mats["shoji_dim"], col, auto_uv=False),
        _new_mesh_obj("LanternCorner_WindowDark", bm_win_dark, mats["window_dark"], col, auto_uv=False),
        _new_mesh_obj("LanternCorner_StainedGlass", bm_stained, mats["stained_glass"], col, auto_uv=False),
        _new_mesh_obj("LanternCorner_Noren", bm_noren, mats["noren_crimson"], col, auto_uv=False),
        _new_mesh_obj("LanternCorner_Chochin", bm_chochin, mats["chochin_warm"], col, smooth=True),
        _new_mesh_obj("LanternCorner_Iron", bm_iron, mats["cast_iron"], col, smooth=True),
    ]
    return col, objs


def _build_varied_ryokan_cluster(col_name: str, prefix: str, specs: list, mats: dict):
    """
    Builds a rich cluster of varied non-repeating 3-4 story Ginzan ryokans with individualized
    heights, facade setbacks, plaster/wood upper walls, optional cantilevered balconies, hanging
    chochin lanterns, 4-tier realistic windows, snow-blanketed roofs & icicles.
    """
    col = _ensure_collection(col_name)
    bm_planks = bmesh.new()
    bm_timber = bmesh.new()
    bm_vermilion = bmesh.new()
    bm_shikkui = bmesh.new()
    bm_stone = bmesh.new()
    bm_roof = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()
    bm_interior = bmesh.new()
    bm_shoji_bright = bmesh.new()
    bm_shoji_soft = bmesh.new()
    bm_shoji_dim = bmesh.new()
    bm_win_dark = bmesh.new()
    bm_chochin = bmesh.new()
    bm_iron = bmesh.new()

    for sp in specs:
        cx, cy, s, dx, ly, stories, is_plaster, has_balcony, use_verm, has_chochin, seed = sp
        rng = random.Random(seed)
        h_total = 3.40 + (stories - 1) * 2.88
        fx = cx + s * (dx * 0.5)

        # Stone foundation plinth
        _add_box(bm_stone, (cx, cy, 0.22), (dx + 0.14, ly + 0.14, 0.44))
        # Ground floor dark cedar
        _add_box(bm_planks, (cx, cy, 1.92), (dx, ly, 2.96))
        # Upper stories (alternating white Shikkui plaster vs weathered dark cedar planks)
        upper_bm = bm_shikkui if is_plaster else bm_planks
        _add_box(upper_bm, (cx, cy, 3.40 + (h_total - 3.40) * 0.5), (dx, ly, h_total - 3.40))

        # Timber structural bands & vertical hashira columns
        for fl in range(1, stories + 1):
            z_band = 3.40 + (fl - 1) * 2.88
            _add_box(bm_timber, (fx + s * 0.03, cy, z_band), (0.16, ly + 0.16, 0.20))
        n_cols = 5 if ly >= 11.0 else 4
        for k in range(n_cols):
            py = cy - ly * 0.48 + ly * 0.96 * (k / (n_cols - 1))
            _add_box(bm_timber, (fx + s * 0.03, py, h_total * 0.5), (0.16, 0.18, h_total))

        # 4-tier realistic nocturnal window lighting rhythm
        n_wins = 4 if ly >= 12.2 else 3
        for fl in range(stories):
            zb = 0.92 if fl == 0 else (3.90 + (fl - 1) * 2.88)
            for wi in range(n_wins):
                frac = (wi + 0.5) / n_wins - 0.5
                wy = cy + frac * (ly * 0.84)
                r = rng.random()
                if fl == 0 and r < 0.72:
                    w_bm = bm_shoji_bright if r < 0.45 else bm_shoji_soft
                elif r < 0.40:
                    w_bm = bm_shoji_bright
                elif r < 0.70:
                    w_bm = bm_shoji_soft
                elif r < 0.86:
                    w_bm = bm_shoji_dim
                else:
                    w_bm = bm_win_dark
                win_w = 2.05 if n_wins == 3 else 1.85
                _add_recessed_shoji_window(
                    bm_timber, bm_interior, w_bm, fx, s, wy, zb, win_w, 1.78,
                    recess_depth=0.38, koshi_bars=6, quadrant=(seed + fl * 3 + wi) % 4
                )

        # Optional cantilevered 2F or 3F wooden balcony for rich roofline & facade variety
        if has_balcony:
            bal_z = 6.32 if stories >= 3 else 3.48
            _add_balcony_railing(
                bm_timber, bm_vermilion if use_verm else bm_timber, bm_snow,
                fx, s, cy - ly * 0.44, cy + ly * 0.44, bal_z,
                depth=0.86, rail_h=0.90, use_vermilion=use_verm, seed=seed + 17
            )

        # Optional pair of glowing entrance chochin lanterns
        if has_chochin:
            _add_hanging_chochin(bm_chochin, bm_iron, (fx + s * 0.82, cy - 1.15, 2.70), radius=0.13, height=0.32)
            _add_hanging_chochin(bm_chochin, bm_iron, (fx + s * 0.82, cy + 1.15, 2.70), radius=0.13, height=0.32)

        # 1F deep tiled rain eave + snow pillow + icicles
        _add_pitched_eave_with_rafters(
            bm_roof, bm_timber, bm_snow, bm_icicle, fx, s,
            cy - ly * 0.5, cy + ly * 0.5, 3.44, overhang=0.98, drop=0.34, snow_thickness=0.28, seed=seed
        )
        # Main sweeping snow-blanketed gabled roof
        ridge_h = rng.uniform(2.35, 3.05)
        _add_main_gabled_roof(
            bm_roof, bm_timber, bm_snow, bm_icicle, cx, cy, dx, ly, h_total, ridge_h,
            eave_overhang=1.18, facing_sign=s, seed=seed + 50
        )

    objs = [
        _new_mesh_obj(f"{prefix}_Planks", bm_planks, mats["wood_planks"], col, uv_scale=0.38),
        _new_mesh_obj(f"{prefix}_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj(f"{prefix}_Vermilion", bm_vermilion, mats["wood_vermilion"], col, uv_scale=0.75),
        _new_mesh_obj(f"{prefix}_Shikkui", bm_shikkui, mats["shikkui"], col, uv_scale=0.35),
        _new_mesh_obj(f"{prefix}_Stone", bm_stone, mats["river_stone"], col, uv_scale=0.45),
        _new_mesh_obj(f"{prefix}_Roof", bm_roof, mats["roof_tiles"], col, uv_scale=0.42),
        _new_mesh_obj(f"{prefix}_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.60),
        _new_mesh_obj(f"{prefix}_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
        _new_mesh_obj(f"{prefix}_Interior", bm_interior, mats["interior_room"], col, uv_scale=0.5),
        _new_mesh_obj(f"{prefix}_ShojiBright", bm_shoji_bright, mats["shoji_bright"], col, auto_uv=False),
        _new_mesh_obj(f"{prefix}_ShojiSoft", bm_shoji_soft, mats["shoji_soft"], col, auto_uv=False),
        _new_mesh_obj(f"{prefix}_ShojiDim", bm_shoji_dim, mats["shoji_dim"], col, auto_uv=False),
        _new_mesh_obj(f"{prefix}_WindowDark", bm_win_dark, mats["window_dark"], col, auto_uv=False),
        _new_mesh_obj(f"{prefix}_Chochin", bm_chochin, mats["chochin_warm"], col, smooth=True),
        _new_mesh_obj(f"{prefix}_Iron", bm_iron, mats["cast_iron"], col, smooth=True),
    ]
    return col, objs


def build_north_street_ryokans(mats: dict):
    """5 distinct mid-to-north street ryokans framing Y = +13.5..+44.0 leading into Shirogane Gorge."""
    # (cx, cy, facing_sign, dx, ly, stories, is_plaster, has_balcony, use_vermilion, has_chochin, seed)
    specs = [
        # East bank opposite Yukimiya: tall 4-story dark cedar & vermilion balcony ryokan
        (+11.2, +12.6, -1.0, 8.2, 13.0, 4, False, True, True, True, 801),
        # West bank north of Yukimiya: 3-story white Shikkui plaster inn
        (-11.3, +27.8, +1.0, 8.2, 12.6, 3, True, True, False, True, 802),
        # East bank north bridge corner: 3-story Shikkui riverside bathhouse inn
        (+11.1, +26.8, -1.0, 8.2, 12.2, 3, True, False, False, True, 803),
        # West bank terminus before Shirogane Park: 3.5-story dark timber mountain lodge
        (-11.4, +40.8, +1.0, 8.0, 11.4, 3, False, True, False, False, 804),
        # East bank terminus before Shirogane Park: 3-story plaster hot-spring pavilion
        (+11.4, +39.8, -1.0, 8.0, 11.4, 3, True, True, True, True, 805),
    ]
    return _build_varied_ryokan_cluster("Street_Ryokans_North", "NorthRyokan", specs, mats)


def build_south_street_ryokans(mats: dict):
    """3 distinct south-entrance street ryokans framing Y = -36..-16 around South Bridge."""
    specs = [
        # West bank opposite Lantern Corner: 4-story dark cedar gallery inn
        (-11.2, -16.8, +1.0, 8.2, 12.6, 4, False, True, False, True, 811),
        # West bank south of South Bridge: 3-story white plaster town-gate ryokan
        (-11.3, -30.4, +1.0, 8.2, 12.2, 3, True, True, True, True, 812),
        # East bank south of Lantern Corner: 3-story dark timber traditional machiya inn
        (+11.3, -31.8, -1.0, 8.2, 12.6, 3, False, False, False, True, 813),
    ]
    return _build_varied_ryokan_cluster("Street_Ryokans_South", "SouthRyokan", specs, mats)
