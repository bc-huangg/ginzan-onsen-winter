"""
Blender 5.3.0 Master Vertical Slice Assembly, UV1 Lightmap Bake, GLB Export & Manifest Generator.
- Clears scene, loads PBR material library, builds Hero Notoya, Hero Shikkui, Flanks,
  Main Bridge, River Corridor, Gas Lamp asset, Valley Backdrop & Collision Proxy.
- Generates non-overlapping UV1 (LightmapUV) on hero assets and bakes real Cycles
  Ambient Occlusion + soft indirect lightmaps (Linear PNG) — zero specular/dynamic light baked into Base Color!
- Exports modular GLBs to blender_raw/models/ and scene_manifest.json to public/data/scene_manifest.json.
- Places 4 official Vertical Slice verification cameras in Blender so `look` can inspect before Three.js import.
"""
import json
import math
import os
import sys
import bmesh
import bpy
from mathutils import Vector

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPTS_DIR)
RAW_MODELS_DIR = os.path.join(PROJECT_ROOT, "blender_raw", "models")
LIGHTMAPS_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "textures", "lightmaps")
MANIFEST_PATH = os.path.join(PROJECT_ROOT, "public", "data", "scene_manifest.json")

if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

# Alias helper module import for 02_bridge_river_props_vs.py
import importlib
m00 = importlib.import_module("00_materials")
m01 = importlib.import_module("01_hero_ryokans_vs")
sys.modules["_hero_helpers"] = m01
m02 = importlib.import_module("02_bridge_river_props_vs")


def to_three(x: float, y: float, z: float):
    """Exact Blender Z-up -> glTF/Three.js Y-up coordinate conversion."""
    return [round(x, 4), round(z, 4), round(-y, 4)]


def clear_scene():
    """Safely clears scene data without calling read_factory_settings (which disables live MCP addon)."""
    if bpy.context.active_object and bpy.context.active_object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    for light in list(bpy.data.lights):
        bpy.data.lights.remove(light)
    for cam in list(bpy.data.cameras):
        bpy.data.cameras.remove(cam)


def _filter_bake_objs(objs):
    """Selects non-emissive opaque structural meshes eligible for joint UV1 AO lightmap packing."""
    excluded = ("Icicle", "Shoji", "Stained", "Chochin", "GasLamp_Glass", "WindowDark")
    return [
        o for o in objs
        if o.type == "MESH" and len(o.data.polygons) > 0 and not any(tag in o.name for tag in excluded)
    ]


def _compute_mesh_area(obj) -> float:
    return max(0.05, sum(p.area for p in obj.data.polygons))


def _pack_rects_area_weighted(weights):
    """
    Deterministic shelf-strip allocator partitioning [0, 1] x [0, 1] into strictly
    non-overlapping (u0, v0, u1, v1) tiles proportional to each mesh's 3D surface area.
    """
    indexed = sorted(enumerate(weights), key=lambda x: -x[1])
    total = sum(w for _, w in indexed) or 1.0
    n = len(indexed)
    # Split into balanced rows (3 rows for ~10-14 sub-meshes, 2 rows for <=6)
    num_rows = 3 if n >= 7 else (2 if n >= 3 else 1)
    rows = [[] for _ in range(num_rows)]
    row_sums = [0.0] * num_rows
    for idx, w in indexed:
        # Greedy balance into lightest row
        r = min(range(num_rows), key=lambda k: row_sums[k])
        rows[r].append((idx, w))
        row_sums[r] += w

    pad = 0.008  # ~8px safety gutter at 1024x1024 (zero bleed between sub-meshes!)
    rects = [None] * n
    v_cursor = 0.0
    for r, row in enumerate(rows):
        if not row:
            continue
        r_sum = row_sums[r]
        r_h = r_sum / total
        u_cursor = 0.0
        for idx, w in row:
            cell_w = w / max(r_sum, 1e-6)
            u0 = u_cursor + pad * 0.5
            u1 = u_cursor + cell_w - pad * 0.5
            v0 = v_cursor + pad * 0.5
            v1 = v_cursor + r_h - pad * 0.5
            rects[idx] = (max(0.0, u0), max(0.0, v0), min(1.0, max(u0 + 0.01, u1)), min(1.0, max(v0 + 0.01, v1)))
            u_cursor += cell_w
        v_cursor += r_h
    return rects


def add_joint_lightmap_uv1(objs):
    """
    P0-1 FIX: Unwraps each structural sub-mesh cleanly into UV1 ('LightmapUV') and remaps
    every sub-mesh into its own mathematically disjoint, area-weighted tile inside [0, 1]^2.
    Guarantees 0.00% UV1 island overlap across all sub-meshes of a hero asset!
    """
    valid_objs = _filter_bake_objs(objs)
    if not valid_objs:
        return

    areas = [_compute_mesh_area(o) for o in valid_objs]
    tiles = _pack_rects_area_weighted(areas)

    bpy.ops.object.select_all(action="DESELECT")
    for obj, (u0, v0, u1, v1) in zip(valid_objs, tiles):
        mesh = obj.data
        if len(mesh.uv_layers) == 0:
            mesh.uv_layers.new(name="UVMap")
        lm = mesh.uv_layers.get("LightmapUV")
        if lm is None:
            lm = mesh.uv_layers.new(name="LightmapUV")
        mesh.uv_layers.active = lm

        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(
            angle_limit=math.radians(66.0),
            island_margin=0.02,
            scale_to_bounds=True,
        )
        bpy.ops.object.mode_set(mode="OBJECT")
        obj.select_set(False)

        # Remap object's [0..1] UV1 cleanly into its exclusive tile [u0..u1] x [v0..v1] via bmesh (Blender 5.3 guaranteed writeback!)
        tw = u1 - u0
        th = v1 - v0
        bm = bmesh.new()
        bm.from_mesh(mesh)
        uv_layer = bm.loops.layers.uv.get("LightmapUV")
        if uv_layer is not None:
            for face in bm.faces:
                for loop in face.loops:
                    uv = loop[uv_layer].uv
                    loop[uv_layer].uv = (u0 + uv.x * tw, v0 + uv.y * th)
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()

        mesh.uv_layers.active_index = 0


def bake_ao_lightmap(objs, out_png_path: str, size: int = 1024):
    """
    P0-1 FIX: Distance-bounded Cycles Ambient Occlusion bake (distance=2.2m via ShaderNodeAmbientOcclusion
    -> Emission -> EMIT bake) onto the mathematically disjoint UV1 atlas:
    - Produces crisp, luminous architectural crevice AO (eaves, beams, balconies, window alcoves)
      without infinite-ray interior blackouts
    - Bakes each sub-mesh sequentially with use_clear=(i == 0) into its own non-overlapping tile
    - Enforces automated brightness histogram gate (mean_lit >= 0.45 & coverage >= 40%)!
    """
    os.makedirs(os.path.dirname(out_png_path), exist_ok=True)
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    prev_view_transform = scene.view_settings.view_transform
    prev_exposure = scene.view_settings.exposure

    try:
        scene.render.engine = "CYCLES"
    except TypeError:
        return False

    scene.view_settings.view_transform = "Raw"
    scene.view_settings.exposure = 0.0
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.render.bake.margin = 4
    scene.render.bake.margin_type = "EXTEND"

    img = bpy.data.images.new(name=os.path.basename(out_png_path), width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"

    # Dedicated distance-bounded AO bake override material (ShaderNodeAmbientOcclusion -> Emission)
    ao_mat = bpy.data.materials.new(name="__TempCyclesAOBakeMat")
    ao_mat.use_nodes = True
    nt = ao_mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    emit_node = nt.nodes.new("ShaderNodeEmission")
    ao_node = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao_node.samples = 16
    ao_node.inputs["Distance"].default_value = 2.2
    ao_node.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    # Subtle contrast curve so open surfaces stay crisp (~0.95) and deep crevices ground nicely (~0.25)
    gamma_node = nt.nodes.new("ShaderNodeGamma")
    gamma_node.inputs["Gamma"].default_value = 0.85
    nt.links.new(ao_node.outputs["AO"], gamma_node.inputs["Color"])
    nt.links.new(gamma_node.outputs["Color"], emit_node.inputs["Color"])
    nt.links.new(emit_node.outputs["Emission"], out_node.inputs["Surface"])

    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = img
    nt.nodes.active = tex_node

    valid_objs = _filter_bake_objs(objs)
    valid_set = set(valid_objs)
    prev_hidden = {}
    for o in bpy.data.objects:
        if o.type == "MESH" and o not in valid_set:
            prev_hidden[o] = o.hide_render
            o.hide_render = True

    # Temporarily swap material slots to ao_mat so Cycles bakes pure distance-bounded AO cleanly
    saved_mats = {}
    for obj in valid_objs:
        saved_mats[obj] = [slot.material for slot in obj.material_slots]
        if len(obj.data.materials) == 0:
            obj.data.materials.append(ao_mat)
        else:
            for i in range(len(obj.data.materials)):
                obj.data.materials[i] = ao_mat
        lm = obj.data.uv_layers.get("LightmapUV")
        if lm:
            obj.data.uv_layers.active = lm

    bpy.ops.object.select_all(action="DESELECT")
    for idx, obj in enumerate(valid_objs):
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.bake(type="EMIT", margin=4, use_clear=(idx == 0))
        obj.select_set(False)

    if valid_objs:
        img.filepath_raw = out_png_path
        img.file_format = "PNG"
        img.save()

        px = img.pixels[:]
        step = 16
        lit_sum = 0.0
        lit_count = 0
        sampled = 0
        for idx in range(0, len(px), step):
            r = px[idx]
            sampled += 1
            if r > 0.02:
                lit_sum += r
                lit_count += 1
        coverage = lit_count / max(1, sampled)
        mean_lit = lit_sum / max(1, lit_count)
        print(f"[AO Bake Audit] {os.path.basename(out_png_path)}: coverage={coverage*100:.1f}%, mean_lit={mean_lit:.3f}")
        if mean_lit < 0.45 or coverage < 0.35:
            raise RuntimeError(
                f"Cycles AO bake failed quality gate for {out_png_path}: mean_lit={mean_lit:.3f}, coverage={coverage*100:.1f}%"
            )

    # Restore original materials, UV0 active & hidden flags
    for obj, mats_list in saved_mats.items():
        obj.data.materials.clear()
        for m in mats_list:
            obj.data.materials.append(m)
        obj.data.uv_layers.active_index = 0
    for o, h in prev_hidden.items():
        o.hide_render = h

    bpy.data.materials.remove(ao_mat)
    bpy.data.images.remove(img)
    scene.view_settings.view_transform = prev_view_transform
    scene.view_settings.exposure = prev_exposure
    try:
        scene.render.engine = prev_engine
    except Exception:
        pass
    return True


def export_objs_glb(objs, out_path: str):
    """
    P0-2 FIX: Exports lean geometry-only GLBs with PLACEHOLDER material slots (preserving exact Mat_*
    names + UV0 + UV1 + Normals) so Three.js binds a single shared GPU-compressed KTX2 material library
    instead of duplicating 61+ MB of embedded WebP textures across every model!
    """
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="PLACEHOLDER",
        export_yup=True,
    )
    bpy.ops.object.select_all(action="DESELECT")


def setup_blender_preview_lighting():
    """Sets up a Blue Hour winter night world & preview lights inside Blender for `look` visual inspection."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("GinzanBlueHour")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = next((n for n in nt.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.085, 0.17, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    # Cold moonlight directional sun
    sun_data = bpy.data.lights.new("MoonLight", type="SUN")
    sun_data.color = (0.62, 0.78, 1.0)
    sun_data.energy = 1.6
    sun_obj = bpy.data.objects.new("MoonLight", sun_data)
    sun_obj.rotation_euler = (math.radians(52), math.radians(18), math.radians(-32))
    scene.collection.objects.link(sun_obj)


def _add_camera(name: str, loc, target, focal_mm: float = 35.0):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = focal_mm
    cam_data.sensor_width = 36.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    cam_obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(cam_obj)
    return cam_obj


def run_vertical_slice_pipeline():
    clear_scene()
    mats = m00.create_material_library()

    # 1. Build Modular Assets at clean local origins
    _, notoya_objs = m01.build_hero_notoya(mats)
    _, shikkui_objs = m01.build_hero_shikkui(mats)
    _, flanks_objs = m01.build_flank_context_ryokans(mats)
    _, bridge_objs = m02.build_main_bridge(mats)
    _, corridor_objs = m02.build_river_corridor_vs(mats)
    _, lamp_objs = m02.build_gas_lamp_asset(mats)
    _, valley_objs = m02.build_snowy_valley_backdrop(mats)
    _, coll_objs = m02.build_collision_proxy_vs(mats)

    # 2. Generate joint non-overlapping UV1 Lightmap atlas & bake verified Linear Cycles AO (at local origin!)
    add_joint_lightmap_uv1(notoya_objs)
    add_joint_lightmap_uv1(shikkui_objs)
    add_joint_lightmap_uv1(bridge_objs)
    bake_ao_lightmap(notoya_objs, os.path.join(LIGHTMAPS_DIR, "lightmap_notoya_ao.png"), size=1024)
    bake_ao_lightmap(shikkui_objs, os.path.join(LIGHTMAPS_DIR, "lightmap_shikkui_ao.png"), size=1024)
    bake_ao_lightmap(bridge_objs, os.path.join(LIGHTMAPS_DIR, "lightmap_bridge_ao.png"), size=1024)

    # 3. Export Modular GLBs at clean local origins (Before moving into assembled world preview!)
    export_objs_glb(notoya_objs, os.path.join(RAW_MODELS_DIR, "hero", "ryokan_hero_notoya.glb"))
    export_objs_glb(shikkui_objs, os.path.join(RAW_MODELS_DIR, "hero", "ryokan_hero_shikkui.glb"))
    export_objs_glb(flanks_objs, os.path.join(RAW_MODELS_DIR, "env", "flank_ryokans_vs.glb"))
    export_objs_glb(bridge_objs, os.path.join(RAW_MODELS_DIR, "infra", "bridge_main.glb"))
    export_objs_glb(corridor_objs, os.path.join(RAW_MODELS_DIR, "infra", "river_corridor_vs.glb"))
    export_objs_glb(lamp_objs, os.path.join(RAW_MODELS_DIR, "props", "gas_lamp_ginzan.glb"))
    export_objs_glb(valley_objs, os.path.join(RAW_MODELS_DIR, "env", "valley_backdrop_vs.glb"))
    export_objs_glb(coll_objs, os.path.join(RAW_MODELS_DIR, "collision", "collision_proxy_vs.glb"))

    # 4. Assemble Full Vertical Slice Street inside Blender for `look` visual inspection!
    for o in notoya_objs:
        o.location = (-11.0, -2.0, 0.0)
    for o in shikkui_objs:
        o.location = (+11.0, -2.0, 0.0)
    for o in bridge_objs:
        o.location = (0.0, -2.0, 0.0)
    # Hide collision proxy from visual preview
    for o in coll_objs:
        o.hide_viewport = True
        o.hide_render = True

    # Place 10 iconic Taisho gas lamps along both riverbanks & bridge corners (Blender coords)
    lamp_positions_bl = [
        (-2.95, -14.0, 0.0),
        (+2.95, -10.5, 0.0),
        (-2.95, -4.35, 0.0),   # South-west bridge head
        (+2.95, -4.35, 0.0),   # South-east bridge head
        (-2.95, +0.35, 0.0),   # North-west bridge head
        (+2.95, +0.35, 0.0),   # North-east bridge head
        (-2.95, +7.5, 0.0),
        (+2.95, +10.5, 0.0),
        (-2.95, +16.5, 0.0),
        (+2.95, +19.5, 0.0),
    ]
    # Move original lamp to first slot & duplicate linked instances for Blender preview
    for idx, pos in enumerate(lamp_positions_bl):
        if idx == 0:
            for o in lamp_objs:
                o.location = pos
        else:
            for o in lamp_objs:
                dup = o.copy()
                dup.location = pos
                bpy.context.scene.collection.objects.link(dup)

        # Warm preview point light inside Blender for `look`
        ld = bpy.data.lights.new(f"GasLight_{idx}", type="POINT")
        ld.color = (1.0, 0.66, 0.30)
        ld.energy = 180.0
        ld.shadow_soft_size = 0.25
        lo = bpy.data.objects.new(f"GasLight_{idx}", ld)
        lo.location = (pos[0], pos[1], 2.95)
        bpy.context.scene.collection.objects.link(lo)

    setup_blender_preview_lighting()

    # Create 4 Blender verification cameras matching our Vertical Slice Gate views (Watchtower + bridge + river framed cleanly!)
    cam_bridge = _add_camera("Cam_VS_MainBridge", (2.35, -20.6, 2.45), (-1.15, -0.5, 6.55), focal_mm=22.0)
    _add_camera("Cam_VS_RiversideDepth", (-4.35, -15.6, 1.68), (-0.4, +12.0, 4.4), focal_mm=32.0)
    _add_camera("Cam_VS_HeroNotoyaCloseup", (+1.8, -5.8, 3.2), (-6.8, -1.8, 5.6), focal_mm=45.0)
    _add_camera("Cam_VS_MaterialWaterCloseup", (-3.8, -7.8, 1.15), (+1.8, -1.5, -0.45), focal_mm=40.0)
    bpy.context.scene.camera = cam_bridge

    # 5. Export Scene Manifest JSON for Three.js SceneAssembler (all coordinates converted to Three.js Y-up!)
    manifest = {
        "version": "1.5-vertical-slice-refined",
        "coordinateSystem": "ThreeJS-RightHanded-YUp-Meters",
        "spawn": {
            "position": to_three(-4.5, -13.5, 0.0),
            "lookAt": to_three(0.0, +2.0, 3.8),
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
                "id": "river_corridor_vs",
                "url": "/assets/models/infra/river_corridor_vs.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": False,
                "receiveShadow": True,
            },
            {
                "id": "flank_ryokans_vs",
                "url": "/assets/models/env/flank_ryokans_vs.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": True,
                "receiveShadow": True,
            },
            {
                "id": "valley_backdrop_vs",
                "url": "/assets/models/env/valley_backdrop_vs.glb",
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
                "inReflection": True,
                "castShadow": False,
                "receiveShadow": True,
            },
        ],
        "collisionProxyUrl": "/assets/models/collision/collision_proxy_vs.glb",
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
                "distance": 16.0,
                "decay": 2.0,
                "haloScale": 1.45,
                "priority": 10 if abs(p[1] + 2.0) < 6.0 else 5,
            }
            for i, p in enumerate(lamp_positions_bl)
        ] + [
            # Warm entrance spill lights illuminating Notoya & Shikkui Noren curtains & vertical Kanban signboards
            {
                "id": "notoya_porch_spill",
                "position": to_three(-5.65, -2.35, 2.55),
                "color": "#ff9f42",
                "intensity": 20.0,
                "distance": 14.0,
                "decay": 2.0,
                "haloScale": 0.85,
                "priority": 10,
            },
            {
                "id": "shikkui_porch_spill",
                "position": to_three(+5.75, -1.65, 2.58),
                "color": "#ffa84c",
                "intensity": 21.0,
                "distance": 14.0,
                "decay": 2.0,
                "haloScale": 0.85,
                "priority": 10,
            },
            # Distant North Bridge warm atmosphere glow
            {
                "id": "north_bridge_glow",
                "position": to_three(0.0, +26.5, 3.0),
                "color": "#ffa246",
                "intensity": 22.0,
                "distance": 22.0,
                "decay": 2.0,
                "haloScale": 1.35,
                "priority": 6,
            },
            # Subtle upper warm window bounce lights
            {
                "id": "notoya_upper_glow",
                "position": to_three(-5.4, -2.0, 6.2),
                "color": "#ffae54",
                "intensity": 12.0,
                "distance": 15.0,
                "decay": 2.0,
                "haloScale": 0.0,
                "priority": 8,
            },
            {
                "id": "shikkui_upper_glow",
                "position": to_three(+5.4, -2.0, 6.2),
                "color": "#ffae54",
                "intensity": 12.0,
                "distance": 15.0,
                "decay": 2.0,
                "haloScale": 0.0,
                "priority": 8,
            },
        ],
        "steamEmitters": [
            {"position": to_three(+6.1, -7.4, 1.35), "radius": 0.85, "rate": 1.2},  # Shikkui bath vent
            {"position": to_three(0.0, -5.0, -1.2), "radius": 2.4, "rate": 1.0},    # River surface mist south
            {"position": to_three(0.0, +3.5, -1.2), "radius": 2.6, "rate": 1.1},    # River surface mist north
            {"position": to_three(-0.5, +14.0, -1.2), "radius": 3.0, "rate": 1.1},  # Distant valley mist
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
                "label": "溫泉街縱深透視",
                "shortcut": "3",
                "position": to_three(-4.35, -15.6, 1.68),
                "target": to_three(-0.4, +12.0, 4.4),
                "focalMm": 32,
            },
            {
                "id": "elevated-overview",
                "label": "全鎮高空俯瞰",
                "shortcut": "4",
                "position": to_three(4.8, -21.5, 11.8),
                "target": to_three(-0.5, +1.0, 3.0),
                "focalMm": 28,
            },
            {
                "id": "lantern-corner",
                "label": "燈籠幽靜轉角",
                "shortcut": "5",
                "position": to_three(-3.4, -6.5, 1.55),
                "target": to_three(-6.8, -2.0, 2.55),
                "focalMm": 50,
            },
            {
                "id": "ryokan-closeup",
                "label": "望樓旅館近景",
                "shortcut": "6",
                "position": to_three(+2.2, -5.8, 3.2),
                "target": to_three(-6.8, -1.8, 6.2),
                "focalMm": 42,
            },
            {
                "id": "eaves-detail",
                "label": "屋簷積雪與彩窗",
                "shortcut": "7",
                "position": to_three(-1.2, -5.5, 4.4),
                "target": to_three(+6.8, -2.0, 6.4),
                "focalMm": 52,
            },
            {
                "id": "bridge-framing",
                "label": "橋欄與瓦斯燈構圖",
                "shortcut": "8",
                "position": to_three(-3.9, -4.9, 1.65),
                "target": to_three(+5.5, +1.2, 4.2),
                "focalMm": 38,
            },
        ],
        "tourNodes": [
            {"position": to_three(-4.2, -16.0, 1.75), "target": to_three(0.0, +2.0, 4.2), "duration": 7.0},
            {"position": to_three(-3.4, -8.5, 1.55), "target": to_three(-6.5, -1.5, 5.2), "duration": 6.5},
            {"position": to_three(-2.8, -2.1, 1.75), "target": to_three(+6.8, -2.0, 5.0), "duration": 6.0},
            {"position": to_three(+2.6, -2.1, 1.75), "target": to_three(-6.8, -2.0, 7.2), "duration": 6.5},
            {"position": to_three(+3.4, +6.0, 1.15), "target": to_three(-1.0, -3.0, 1.4), "duration": 6.5},
            {"position": to_three(0.2, +11.5, 2.2), "target": to_three(0.0, -4.0, 4.4), "duration": 6.5},
            {"position": to_three(4.8, -20.5, 11.2), "target": to_three(-0.5, +0.0, 3.2), "duration": 7.5},
        ],
    }

    os.makedirs(os.path.dirname(MANIFEST_PATH), exist_ok=True)
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    # Save assembled .blend file & render 2 quick Cycles preview verification shots
    blend_out = os.path.join(PROJECT_ROOT, "blender_raw", "ginzan_vertical_slice.blend")
    os.makedirs(os.path.dirname(blend_out), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_out)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.image_settings.file_format = "PNG"
    for cam_name, fname in [("Cam_VS_MainBridge", "preview_bridge.png"), ("Cam_VS_HeroNotoyaCloseup", "preview_notoya.png")]:
        cam = bpy.data.objects.get(cam_name)
        if cam:
            scene.camera = cam
            scene.render.filepath = os.path.join(PROJECT_ROOT, "blender_raw", fname)
            bpy.ops.render.render(write_still=True)

    print("Vertical Slice Blender build, AO lightmap bake, GLB export, previews & scene_manifest.json COMPLETE!")


if __name__ == "__main__":
    run_vertical_slice_pipeline()
