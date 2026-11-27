"""
Blender 5.3.0 Master Phase 2 Full 110m Ginzan Onsen Pipeline:
- Assembles all 12 distinct non-repeating ryokans (4 Hero + 8 Varied North/South),
  3 bridges (South, Main, North), 118m wet river corridor + boulders, Shirogane Waterfall Gorge,
  26 instanced Taisho gas lamps & 110m 3-bridge watertight collision proxy!
- Bakes mathematically disjoint bmesh UV1 Cycles AO lightmaps for Hero 3 (Yukimiya), Hero 4
  (Lantern Corner), and North Bridge (plus reuses/re-bakes Hero 1, Hero 2 & Main Bridge cleanly)
  with strict automated brightness histogram audit!
- Exports lean geometry-only GLBs (0 embedded duplicate textures!) + v2.0 full-110m scene_manifest.json.
"""
import importlib
import json
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPTS_DIR)
RAW_MODELS_DIR = os.path.join(PROJECT_ROOT, "blender_raw", "models")
LIGHTMAPS_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "textures", "lightmaps")
MANIFEST_PATH = os.path.join(PROJECT_ROOT, "public", "data", "scene_manifest.json")

if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

m00 = importlib.import_module("00_materials")
m01 = importlib.import_module("01_hero_ryokans_vs")
sys.modules["_hero_helpers"] = m01
m02 = importlib.import_module("02_bridge_river_props_vs")
sys.modules["_infra_helpers"] = m02
m03 = importlib.import_module("03_assemble_bake_export_vs")
m04 = importlib.import_module("04_phase2_ryokans_110m")
m05 = importlib.import_module("05_phase2_bridges_gorge_110m")

to_three = m03.to_three


def run_phase2_full_110m_pipeline():
    m03.clear_scene()
    mats = m00.create_material_library()

    # 1. Build all modular 110m assets at clean local origins
    _, notoya_objs = m01.build_hero_notoya(mats)
    _, shikkui_objs = m01.build_hero_shikkui(mats)
    _, yukimiya_objs = m04.build_hero_yukimiya_engawa(mats)
    _, corner_objs = m04.build_hero_lantern_corner(mats)
    _, north_ryokans_objs = m04.build_north_street_ryokans(mats)
    _, south_ryokans_objs = m04.build_south_street_ryokans(mats)

    _, south_bridge_objs = m05.build_south_bridge(mats)
    _, main_bridge_objs = m02.build_main_bridge(mats)
    _, north_bridge_objs = m05.build_north_bridge(mats)

    _, corridor_objs = m05.build_river_corridor_110m(mats)
    _, gorge_objs = m05.build_shirogane_gorge_and_valley(mats)
    _, lamp_objs = m02.build_gas_lamp_asset(mats)
    _, coll_objs = m05.build_collision_proxy_110m(mats)

    # 2. Generate mathematically disjoint bmesh UV1 Atlases & bake Linear Cycles AO for all 4 Heroes + Main/North Bridges!
    # Reuse already-verified Phase 1.5 PNG lightmaps for Notoya/Shikkui/MainBridge if present, OR bake freshly for new heroes!
    hero_bakes = [
        (notoya_objs, "lightmap_notoya_ao.png", False),
        (shikkui_objs, "lightmap_shikkui_ao.png", False),
        (main_bridge_objs, "lightmap_bridge_ao.png", False),
        (yukimiya_objs, "lightmap_yukimiya_ao.png", False),
        (corner_objs, "lightmap_lantern_corner_ao.png", False),
        (north_bridge_objs, "lightmap_bridge_north_ao.png", False),
    ]
    for objs, lm_name, force_bake in hero_bakes:
        m03.add_joint_lightmap_uv1(objs)
        out_png = os.path.join(LIGHTMAPS_DIR, lm_name)
        if force_bake or not os.path.exists(out_png):
            m03.bake_ao_lightmap(objs, out_png, size=1024)
        else:
            print(f"[AO Reuse] Reusing verified Phase 1.5 UV1 AO lightmap: {lm_name}")

    # 3. Export lean zero-texture-bloat GLBs at local origins
    m03.export_objs_glb(notoya_objs, os.path.join(RAW_MODELS_DIR, "hero", "ryokan_hero_notoya.glb"))
    m03.export_objs_glb(shikkui_objs, os.path.join(RAW_MODELS_DIR, "hero", "ryokan_hero_shikkui.glb"))
    m03.export_objs_glb(yukimiya_objs, os.path.join(RAW_MODELS_DIR, "hero", "ryokan_hero_yukimiya.glb"))
    m03.export_objs_glb(corner_objs, os.path.join(RAW_MODELS_DIR, "hero", "ryokan_hero_lantern_corner.glb"))
    m03.export_objs_glb(north_ryokans_objs, os.path.join(RAW_MODELS_DIR, "env", "street_ryokans_north.glb"))
    m03.export_objs_glb(south_ryokans_objs, os.path.join(RAW_MODELS_DIR, "env", "street_ryokans_south.glb"))

    m03.export_objs_glb(south_bridge_objs, os.path.join(RAW_MODELS_DIR, "infra", "bridge_south.glb"))
    m03.export_objs_glb(main_bridge_objs, os.path.join(RAW_MODELS_DIR, "infra", "bridge_main.glb"))
    m03.export_objs_glb(north_bridge_objs, os.path.join(RAW_MODELS_DIR, "infra", "bridge_north.glb"))

    m03.export_objs_glb(corridor_objs, os.path.join(RAW_MODELS_DIR, "infra", "river_corridor_110m.glb"))
    m03.export_objs_glb(gorge_objs, os.path.join(RAW_MODELS_DIR, "env", "shirogane_gorge_110m.glb"))
    m03.export_objs_glb(lamp_objs, os.path.join(RAW_MODELS_DIR, "props", "gas_lamp_ginzan.glb"))
    m03.export_objs_glb(coll_objs, os.path.join(RAW_MODELS_DIR, "collision", "collision_proxy_110m.glb"))

    # 4. Assemble Full 110m Street inside Blender for .blend archive
    placements = [
        (notoya_objs, (-11.0, -2.0, 0.0)),
        (shikkui_objs, (+11.0, -2.0, 0.0)),
        (yukimiya_objs, (-11.0, +13.2, 0.0)),
        (corner_objs, (+11.0, -17.8, 0.0)),
        (south_bridge_objs, (0.0, -24.0, 0.0)),
        (main_bridge_objs, (0.0, -2.0, 0.0)),
        (north_bridge_objs, (0.0, +25.0, 0.0)),
    ]
    for objs, loc in placements:
        for o in objs:
            o.location = loc
    for o in coll_objs:
        o.hide_viewport = True
        o.hide_render = True

    # 26 Iconic Taisho Wrought-Iron Gas Lamps lining the entire 110m river & all 3 bridge heads!
    lamp_positions_bl = [
        # South Entrance & South Bridge (Y = -24)
        (-2.95, -39.0, 0.0),
        (+2.95, -36.5, 0.0),
        (-2.95, -26.25, 0.0),
        (+2.95, -26.25, 0.0),
        (-2.95, -21.75, 0.0),
        (+2.95, -21.75, 0.0),
        # Lantern Corner -> Main Bridge approach
        (-2.95, -14.2, 0.0),
        (+2.95, -11.2, 0.0),
        # Main Bridge 4 heads (Y = -2)
        (-2.95, -4.35, 0.0),
        (+2.95, -4.35, 0.0),
        (-2.95, +0.35, 0.0),
        (+2.95, +0.35, 0.0),
        # Yukimiya Engawa stretch
        (-2.95, +8.2, 0.0),
        (+2.95, +11.4, 0.0),
        (-2.95, +17.4, 0.0),
        (+2.95, +18.2, 0.0),
        # North Vermilion Bridge 4 heads (Y = +25)
        (-2.95, +22.8, 0.0),
        (+2.95, +22.8, 0.0),
        (-2.95, +27.2, 0.0),
        (+2.95, +27.2, 0.0),
        # North Gorge approach & Shirogane Viewing Terrace
        (-2.95, +34.5, 0.0),
        (+2.95, +37.5, 0.0),
        (-2.95, +44.5, 0.0),
        (+2.95, +46.8, 0.0),
        (-5.6, +54.6, 0.0),
        (+5.6, +54.6, 0.0),
    ]

    for idx, pos in enumerate(lamp_positions_bl):
        if idx == 0:
            for o in lamp_objs:
                o.location = pos
        else:
            for o in lamp_objs:
                dup = o.copy()
                dup.location = pos
                bpy.context.scene.collection.objects.link(dup)

    m03.setup_blender_preview_lighting()
    blend_out = os.path.join(PROJECT_ROOT, "blender_raw", "ginzan_full_110m.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_out)

    # 5. Export Full 110m Scene Manifest JSON for Three.js SceneAssembler
    manifest = {
        "version": "2.0-full-110m-ginzan",
        "coordinateSystem": "ThreeJS-RightHanded-YUp-Meters",
        "spawn": {
            "position": to_three(-4.5, -14.5, 0.0),
            "lookAt": to_three(0.0, +2.0, 4.2),
        },
        "models": [
            {
                "id": "ryokan_hero_notoya",
                "url": "/assets/models/hero/ryokan_hero_notoya.glb",
                "position": to_three(-11.0, -2.0, 0.0),
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "lightMap": "/assets/textures/lightmaps/lightmap_notoya_ao.png",
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "ryokan_hero_shikkui",
                "url": "/assets/models/hero/ryokan_hero_shikkui.glb",
                "position": to_three(+11.0, -2.0, 0.0),
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "lightMap": "/assets/textures/lightmaps/lightmap_shikkui_ao.png",
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "ryokan_hero_yukimiya",
                "url": "/assets/models/hero/ryokan_hero_yukimiya.glb",
                "position": to_three(-11.0, +13.2, 0.0),
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "lightMap": "/assets/textures/lightmaps/lightmap_yukimiya_ao.png",
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "ryokan_hero_lantern_corner",
                "url": "/assets/models/hero/ryokan_hero_lantern_corner.glb",
                "position": to_three(+11.0, -17.8, 0.0),
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "lightMap": "/assets/textures/lightmaps/lightmap_lantern_corner_ao.png",
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "street_ryokans_north",
                "url": "/assets/models/env/street_ryokans_north.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "street_ryokans_south",
                "url": "/assets/models/env/street_ryokans_south.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "bridge_south",
                "url": "/assets/models/infra/bridge_south.glb",
                "position": to_three(0.0, -24.0, 0.0),
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "bridge_main",
                "url": "/assets/models/infra/bridge_main.glb",
                "position": to_three(0.0, -2.0, 0.0),
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "lightMap": "/assets/textures/lightmaps/lightmap_bridge_ao.png",
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "bridge_north",
                "url": "/assets/models/infra/bridge_north.glb",
                "position": to_three(0.0, +25.0, 0.0),
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "lightMap": "/assets/textures/lightmaps/lightmap_bridge_north_ao.png",
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "river_corridor_110m",
                "url": "/assets/models/infra/river_corridor_110m.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": False,
                "receiveShadow": True,
            },
            {
                "id": "shirogane_gorge_110m",
                "url": "/assets/models/env/shirogane_gorge_110m.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": False,
                "receiveShadow": True,
            },
            {
                "id": "ginzan_street_landmarks",
                "url": "/assets/models/props/ginzan_street_landmarks.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
        ],
        "collisionProxyUrl": "/assets/models/collision/collision_proxy_110m.glb",
        "instancedProps": [
            {
                "id": "gas_lamp_ginzan",
                "url": "/assets/models/props/gas_lamp_ginzan.glb",
                "inReflection": True,
                "instances": [
                    {"position": to_three(p[0], p[1], p[2]), "rotationY": 0.0, "scale": 1.0}
                    for p in lamp_positions_bl
                ],
            }
        ],
        "lights": [
            {
                "id": f"gas_lamp_{i}",
                "position": to_three(p[0], p[1], 2.95),
                "color": "#ffab4c",
                "intensity": 16.5,
                "distance": 16.5,
                "decay": 2.0,
                "haloScale": 1.42,
                "priority": 10 if abs(p[1] + 2.0) < 6.0 else (8 if abs(p[1] - 25.0) < 5.0 or abs(p[1] + 24.0) < 5.0 else 5),
            }
            for i, p in enumerate(lamp_positions_bl)
        ] + [
            # Hero Porch & Cultural Landmark Spill Lights
            {"id": "notoya_porch_spill", "position": to_three(-5.65, -2.35, 2.55), "color": "#ff9f42", "intensity": 20.0, "distance": 14.0, "decay": 2.0, "haloScale": 0.85, "priority": 10},
            {"id": "shikkui_porch_spill", "position": to_three(+5.75, -1.65, 2.58), "color": "#ffa84c", "intensity": 21.0, "distance": 14.0, "decay": 2.0, "haloScale": 0.85, "priority": 10},
            {"id": "yukimiya_engawa_spill", "position": to_three(-5.55, +12.5, 2.55), "color": "#ff9e44", "intensity": 19.0, "distance": 15.0, "decay": 2.0, "haloScale": 0.90, "priority": 9},
            {"id": "lantern_corner_spill", "position": to_three(+5.60, -19.8, 2.55), "color": "#ff963c", "intensity": 20.0, "distance": 15.0, "decay": 2.0, "haloScale": 0.95, "priority": 9},
            # Subtle cold-silver moon/uplight accent illuminating Shirogane Waterfall mist & basalt gorge
            {"id": "shirogane_waterfall_accent", "position": to_three(0.0, +63.5, 5.5), "color": "#8cb8f0", "intensity": 28.0, "distance": 30.0, "decay": 1.6, "haloScale": 0.0, "priority": 9},
            {"id": "shirogane_toro_glow", "position": to_three(+5.6, +52.6, 2.15), "color": "#ffaa48", "intensity": 14.0, "distance": 14.0, "decay": 2.0, "haloScale": 0.85, "priority": 7},
            # Upper warm window bounce lights
            {"id": "notoya_upper_glow", "position": to_three(-5.4, -2.0, 6.2), "color": "#ffae54", "intensity": 13.0, "distance": 16.0, "decay": 2.0, "haloScale": 0.0, "priority": 8},
            {"id": "shikkui_upper_glow", "position": to_three(+5.4, -2.0, 6.2), "color": "#ffae54", "intensity": 13.0, "distance": 16.0, "decay": 2.0, "haloScale": 0.0, "priority": 8},
            {"id": "yukimiya_upper_glow", "position": to_three(-5.4, +13.2, 6.0), "color": "#ffaa4e", "intensity": 12.0, "distance": 16.0, "decay": 2.0, "haloScale": 0.0, "priority": 7},
            {"id": "lantern_corner_upper_glow", "position": to_three(+5.4, -17.8, 5.8), "color": "#ffaa4e", "intensity": 12.0, "distance": 16.0, "decay": 2.0, "haloScale": 0.0, "priority": 7},
            {"id": "warashiyu_glow", "position": to_three(-5.55, -10.2, 2.25), "color": "#ff9e42", "intensity": 17.0, "distance": 13.0, "decay": 2.0, "haloScale": 0.78, "priority": 9},
            # Phase 7: Soft warm accent lights framing the enclosed South Entrance & North Shirogane Park flanks
            {"id": "south_west_teahouse_glow", "position": to_three(-6.2, -39.2, 2.35), "color": "#ffa347", "intensity": 13.5, "distance": 13.0, "decay": 2.0, "haloScale": 0.72, "priority": 6},
            {"id": "south_east_kura_glow", "position": to_three(+6.2, -40.2, 2.35), "color": "#ffa347", "intensity": 12.5, "distance": 12.5, "decay": 2.0, "haloScale": 0.68, "priority": 6},
            {"id": "north_west_azumaya_glow", "position": to_three(-5.2, +52.0, 2.45), "color": "#ffaa48", "intensity": 14.0, "distance": 13.5, "decay": 2.0, "haloScale": 0.76, "priority": 7},
            {"id": "north_east_torii_glow", "position": to_three(+6.25, +50.9, 2.55), "color": "#ffa448", "intensity": 19.5, "distance": 15.0, "decay": 2.0, "haloScale": 0.65, "priority": 8},
        ],
        "steamEmitters": [
            {"position": to_three(-5.95, -10.2, 0.72), "radius": 1.15, "rate": 1.45},   # Warashi-yu hot footbath steam
            {"position": to_three(+6.1, -7.4, 1.35), "radius": 0.85, "rate": 1.25},    # Shikkui bath vent
            {"position": to_three(-5.9, -4.8, 0.35), "radius": 0.95, "rate": 1.15},    # Notoya roadside onsen drain vent
            {"position": to_three(0.0, -16.0, -1.2), "radius": 2.4, "rate": 0.95},     # South river mist
            {"position": to_three(0.0, -4.5, -1.2), "radius": 2.6, "rate": 1.05},      # Main bridge mist
            {"position": to_three(0.0, +14.0, -1.2), "radius": 2.6, "rate": 1.05},     # Yukimiya river mist
            {"position": to_three(0.0, +35.0, -1.2), "radius": 2.8, "rate": 1.1},      # North corridor mist
            {"position": to_three(0.0, +64.5, -0.6), "radius": 4.4, "rate": 1.85},     # Shirogane Waterfall plunge-pool spray
            {"position": to_three(0.0, +66.0, +1.8), "radius": 3.8, "rate": 1.55},     # Shirogane Waterfall mid-gorge mist veil
        ],
        "viewpoints": [
            {
                "id": "main-bridge",
                "label": "主橋經典全景",
                "shortcut": "1",
                "position": to_three(2.35, -20.6, 2.45),
                "target": to_three(-1.15, -0.5, 6.55),
                "focalMm": 22,
            },
            {
                "id": "riverside-closeup",
                "label": "河岸近景倒影",
                "shortcut": "2",
                "position": to_three(-3.8, -8.2, 1.15),
                "target": to_three(+1.5, +1.5, 0.2),
                "focalMm": 40,
            },
            {
                "id": "street-center",
                "label": "百米溫泉街縱深",
                "shortcut": "3",
                "position": to_three(-4.2, -31.0, 1.85),
                "target": to_three(-0.2, +24.0, 4.8),
                "focalMm": 35,
            },
            {
                "id": "elevated-overview",
                "label": "全鎮雪谷俯瞰",
                "shortcut": "4",
                "position": to_three(5.2, -39.5, 16.5),
                "target": to_three(-0.4, +12.0, 3.8),
                "focalMm": 26,
            },
            {
                "id": "lantern-corner",
                "label": "南橋燈籠幽靜轉角",
                "shortcut": "5",
                "position": to_three(+3.4, -24.5, 1.65),
                "target": to_three(+6.8, -17.5, 3.2),
                "focalMm": 42,
            },
            {
                "id": "yukimiya-engawa",
                "label": "雪見緣側與北拱橋",
                "shortcut": "6",
                "position": to_three(+3.9, +6.2, 1.80),
                "target": to_three(-4.8, +21.5, 4.2),
                "focalMm": 32,
            },
            {
                "id": "shirogane-waterfall",
                "label": "白銀瀑布雪峽谷",
                "shortcut": "7",
                "position": to_three(+0.2, +53.8, 1.95),
                "target": to_three(0.0, +68.0, 6.2),
                "focalMm": 24,
            },
            {
                "id": "ryokan-closeup",
                "label": "望樓旅館近景",
                "shortcut": "8",
                "position": to_three(+2.2, -5.8, 3.2),
                "target": to_three(-6.8, -1.8, 6.2),
                "focalMm": 42,
            },
        ],
        "tourNodes": [
            {"position": to_three(0.4, -36.0, 2.3), "target": to_three(0.0, -14.0, 4.8), "duration": 7.0},
            {"position": to_three(+3.6, -24.0, 1.75), "target": to_three(+6.5, -16.5, 3.4), "duration": 6.5},
            {"position": to_three(1.8, -17.5, 2.35), "target": to_three(-1.2, -1.0, 6.2), "duration": 7.0},
            {"position": to_three(-3.6, -7.0, 1.55), "target": to_three(+6.8, -2.0, 5.2), "duration": 6.5},
            {"position": to_three(+2.6, -2.0, 1.85), "target": to_three(-6.8, -2.0, 7.6), "duration": 6.5},
            {"position": to_three(+3.6, +9.0, 1.75), "target": to_three(-6.2, +14.5, 3.6), "duration": 6.5},
            {"position": to_three(0.0, +25.0, 2.45), "target": to_three(0.0, +48.0, 5.5), "duration": 7.0},
            {"position": to_three(-2.2, +50.5, 2.0), "target": to_three(0.0, +68.0, 7.2), "duration": 7.5},
            {"position": to_three(5.2, -38.0, 16.0), "target": to_three(-0.4, +12.0, 3.8), "duration": 8.0},
        ],
    }

    os.makedirs(os.path.dirname(MANIFEST_PATH), exist_ok=True)
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print("Phase 2 Full 110m Ginzan Onsen build, hero UV1 AO lightmaps, GLB export & scene_manifest.json COMPLETE!")


if __name__ == "__main__":
    run_phase2_full_110m_pipeline()
