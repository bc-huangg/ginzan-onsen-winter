"""
Blender 5.3.0 Shared PBR Material Library for Ginzan Onsen Vertical Slice.
Loads genuine CC0 Poly Haven PBR textures (Albedo + Normal + ORM) and custom
orthographic AI / signage textures, adhering strictly to glTF 2.0 ORM channel
packing (R=AO, G=Roughness, B=Metallic) and node lookup by type (localized-safe).
"""
import os
import bpy

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PBR_ROOT = os.path.join(PROJECT_ROOT, "public", "assets", "textures", "polyhaven")
CUSTOM_ROOT = os.path.join(PROJECT_ROOT, "public", "assets", "textures", "custom")


def _load_image(filepath: str, colorspace: str = "sRGB"):
    norm = os.path.normpath(filepath)
    if not os.path.exists(norm):
        raise FileNotFoundError(f"Missing texture: {norm}")
    for img in bpy.data.images:
        if os.path.normpath(bpy.path.abspath(img.filepath)) == norm:
            try:
                img.colorspace_settings.name = colorspace
            except Exception:
                pass
            return img
    img = bpy.data.images.load(norm)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def _ensure_material(name: str):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (250, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf


def _build_pbr_mat(
    name: str,
    pbr_key: str,
    tint=(1.0, 1.0, 1.0, 1.0),
    uv_scale=(1.0, 1.0),
    rough_mult: float = 1.0,
    normal_strength: float = 1.0,
    metallic: float = 0.0,
):
    mat, nt, bsdf = _ensure_material(name)
    tex_dir = os.path.join(PBR_ROOT, pbr_key)
    albedo_path = os.path.join(tex_dir, f"{pbr_key}_albedo.png")
    normal_path = os.path.join(tex_dir, f"{pbr_key}_normal.png")
    orm_path = os.path.join(tex_dir, f"{pbr_key}_orm.png")

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-950, 0)
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.location = (-750, 0)
    mapping.inputs["Scale"].default_value = (uv_scale[0], uv_scale[1], 1.0)
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    # Albedo + optional tint multiply
    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.location = (-450, 260)
    tex_alb.image = _load_image(albedo_path, "sRGB")
    nt.links.new(mapping.outputs["Vector"], tex_alb.inputs["Vector"])

    if tint != (1.0, 1.0, 1.0, 1.0):
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["B"].default_value = tint
        mix.location = (-120, 260)
        nt.links.new(tex_alb.outputs["Color"], mix.inputs["A"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    # ORM (R=AO, G=Roughness, B=Metallic) — Non-Color
    tex_orm = nt.nodes.new("ShaderNodeTexImage")
    tex_orm.location = (-450, -40)
    tex_orm.image = _load_image(orm_path, "Non-Color")
    nt.links.new(mapping.outputs["Vector"], tex_orm.inputs["Vector"])

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.location = (-180, -40)
    nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])

    if abs(rough_mult - 1.0) > 1e-3:
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.use_clamp = True
        mul.inputs[1].default_value = rough_mult
        mul.location = (20, -40)
        nt.links.new(sep.outputs["Green"], mul.inputs[0])
        nt.links.new(mul.outputs["Value"], bsdf.inputs["Roughness"])
    else:
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = metallic

    # Normal Map (OpenGL +Y matches glTF)
    tex_nor = nt.nodes.new("ShaderNodeTexImage")
    tex_nor.location = (-450, -340)
    tex_nor.image = _load_image(normal_path, "Non-Color")
    nt.links.new(mapping.outputs["Vector"], tex_nor.inputs["Vector"])

    nor_map = nt.nodes.new("ShaderNodeNormalMap")
    nor_map.location = (-120, -340)
    nor_map.inputs["Strength"].default_value = normal_strength
    nt.links.new(tex_nor.outputs["Color"], nor_map.inputs["Color"])
    nt.links.new(nor_map.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def _build_emissive_image_mat(name: str, filename: str, emission_strength: float = 2.6, roughness: float = 0.55):
    mat, nt, bsdf = _ensure_material(name)
    img_path = os.path.join(CUSTOM_ROOT, filename)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-350, 100)
    tex.image = _load_image(img_path, "sRGB")
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Emission Color" in bsdf.inputs:
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def _build_custom_albedo_mat(name: str, filename: str, roughness: float = 0.72, bump_strength: float = 0.2):
    mat, nt, bsdf = _ensure_material(name)
    img_path = os.path.join(CUSTOM_ROOT, filename)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.location = (-400, 120)
    tex.image = _load_image(img_path, "sRGB")
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    if bump_strength > 0.0:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.location = (-80, -160)
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.02
        nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _build_solid_mat(
    name: str,
    color=(0.5, 0.5, 0.5, 1.0),
    roughness: float = 0.5,
    metallic: float = 0.0,
    emission=None,
    emission_strength: float = 0.0,
    transmission: float = 0.0,
    ior: float = 1.45,
):
    mat, nt, bsdf = _ensure_material(name)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if transmission > 0.0 and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = transmission
        bsdf.inputs["IOR"].default_value = ior
    return mat


def create_material_library() -> dict:
    mats = {}
    # Authentic dark-stained Japanese cedar planks & beams
    mats["wood_planks"] = _build_pbr_mat(
        "Mat_WoodPlanks", "dark_planks", tint=(0.68, 0.56, 0.46, 1.0), uv_scale=(1.0, 1.0), rough_mult=0.88, normal_strength=1.15
    )
    mats["wood_timber"] = _build_pbr_mat(
        "Mat_WoodTimber", "dark_timber", tint=(0.52, 0.40, 0.31, 1.0), uv_scale=(1.0, 1.0), rough_mult=0.82, normal_strength=1.0
    )
    mats["wood_vermilion"] = _build_pbr_mat(
        "Mat_WoodVermilion", "dark_timber", tint=(0.58, 0.14, 0.10, 1.0), uv_scale=(1.0, 1.0), rough_mult=0.68, normal_strength=0.7
    )
    mats["bridge_deck"] = _build_pbr_mat(
        "Mat_BridgeDeck", "dark_planks", tint=(0.48, 0.41, 0.36, 1.0), uv_scale=(1.5, 1.5), rough_mult=0.52, normal_strength=1.2
    )
    # White Shikkui plaster
    mats["shikkui"] = _build_pbr_mat(
        "Mat_ShikkuiPlaster", "shikkui_plaster", tint=(0.90, 0.87, 0.82, 1.0), uv_scale=(1.0, 1.0), rough_mult=0.95, normal_strength=0.75
    )
    # Wet cobblestone walkway (base PBR; Three.js injects world-space puddle wetness & reflections)
    mats["wet_stone"] = _build_pbr_mat(
        "Mat_WetStoneWalkway", "wet_cobble", tint=(0.62, 0.65, 0.72, 1.0), uv_scale=(1.0, 1.0), rough_mult=0.45, normal_strength=1.35
    )
    # River masonry embankment
    mats["river_stone"] = _build_pbr_mat(
        "Mat_RiverStoneWall", "river_stone", tint=(0.62, 0.64, 0.68, 1.0), uv_scale=(1.0, 1.0), rough_mult=0.72, normal_strength=1.4
    )
    # Natural winter snow — clean fresh Yamagata powder snow (keeps Poly Haven normal/roughness micro-grain without muddy grey spots)
    mats["snow"] = _build_pbr_mat(
        "Mat_Snow", "snow", tint=(0.98, 0.99, 1.0, 1.0), uv_scale=(1.5, 1.5), rough_mult=0.86, normal_strength=0.65
    )
    # Soften dark crevices in snow_02 albedo by mixing toward crisp fresh white snow
    sn_nt = mats["snow"].node_tree
    sn_bsdf = next(n for n in sn_nt.nodes if n.type == "BSDF_PRINCIPLED")
    base_in = sn_bsdf.inputs["Base Color"]
    if base_in.is_linked:
        src_socket = base_in.links[0].from_socket
        sn_mix = sn_nt.nodes.new("ShaderNodeMix")
        sn_mix.data_type = "RGBA"
        sn_mix.blend_type = "MIX"
        sn_mix.inputs["Factor"].default_value = 0.72
        sn_mix.inputs["B"].default_value = (0.94, 0.96, 1.0, 1.0)
        sn_mix.location = (80, 260)
        sn_nt.links.new(src_socket, sn_mix.inputs["A"])
        sn_nt.links.new(sn_mix.outputs["Result"], base_in)
    # Traditional dark Kawara roof tiles
    mats["roof_tiles"] = _build_pbr_mat(
        "Mat_RoofTiles", "roof_tiles", tint=(0.42, 0.44, 0.49, 1.0), uv_scale=(1.0, 1.0), rough_mult=0.65, normal_strength=1.3
    )
    # Custom orthographic AI textures — 4-tier realistic nocturnal window luminance rhythm (P1-1)
    mats["shoji_bright"] = _build_emissive_image_mat("Mat_ShojiWarm_Bright", "shoji_warm_interior.png", emission_strength=2.9, roughness=0.55)
    mats["shoji_soft"] = _build_emissive_image_mat("Mat_ShojiWarm_Soft", "shoji_warm_interior.png", emission_strength=1.55, roughness=0.58)
    mats["shoji_dim"] = _build_emissive_image_mat("Mat_ShojiWarm_Dim", "shoji_warm_interior.png", emission_strength=0.45, roughness=0.62)
    mats["window_dark"] = _build_solid_mat(
        "Mat_WindowDarkGlass",
        color=(0.04, 0.06, 0.10, 1.0),
        roughness=0.12,
        metallic=0.25,
    )
    # Keep alias for backwards compatibility
    mats["shoji_warm"] = mats["shoji_bright"]
    mats["stained_glass"] = _build_emissive_image_mat("Mat_StainedGlass", "taisho_stained_glass.png", emission_strength=2.3, roughness=0.22)
    mats["kotee"] = _build_custom_albedo_mat("Mat_KoteeRelief", "kotee_plaster_relief.png", roughness=0.88, bump_strength=0.42)
    # Crisp vector-typeset Japanese signage & noren
    mats["kanban_notoya"] = _build_custom_albedo_mat("Mat_KanbanNotoya", "kanban_notoya.png", roughness=0.55, bump_strength=0.15)
    mats["kanban_shirogane"] = _build_custom_albedo_mat("Mat_KanbanShirogane", "kanban_shirogane.png", roughness=0.55, bump_strength=0.15)
    mats["kanban_yukimiya"] = _build_custom_albedo_mat("Mat_KanbanYukimiya", "kanban_yukimiya.png", roughness=0.55, bump_strength=0.15)
    mats["noren_indigo"] = _build_custom_albedo_mat("Mat_NorenIndigo", "noren_indigo.png", roughness=0.92, bump_strength=0.12)
    mats["noren_crimson"] = _build_custom_albedo_mat("Mat_NorenCrimson", "noren_crimson.png", roughness=0.92, bump_strength=0.12)
    # Wet river boulders & Shirogane dark basalt gorge cliffs
    mats["river_boulder"] = _build_pbr_mat(
        "Mat_RiverBoulderWet", "river_stone", tint=(0.30, 0.32, 0.36, 1.0), uv_scale=(1.2, 1.2), rough_mult=0.35, normal_strength=1.6
    )
    mats["gorge_cliff"] = _build_pbr_mat(
        "Mat_GorgeCliffBasalt", "river_stone", tint=(0.24, 0.27, 0.34, 1.0), uv_scale=(0.35, 0.35), rough_mult=0.78, normal_strength=1.7
    )
    # Metals, glass, ice, warm interiors
    mats["cast_iron"] = _build_solid_mat("Mat_CastIron", color=(0.06, 0.065, 0.075, 1.0), roughness=0.38, metallic=0.88)
    mats["bronze_giboshi"] = _build_solid_mat("Mat_BronzeGiboshi", color=(0.24, 0.19, 0.11, 1.0), roughness=0.34, metallic=0.85)
    mats["gas_glass"] = _build_solid_mat(
        "Mat_GasLampGlass",
        color=(1.0, 0.86, 0.62, 1.0),
        roughness=0.28,
        emission=(1.0, 0.64, 0.24, 1.0),
        emission_strength=6.5,
    )
    mats["chochin_warm"] = _build_solid_mat(
        "Mat_ChochinWarm",
        color=(0.98, 0.82, 0.56, 1.0),
        roughness=0.68,
        emission=(1.0, 0.56, 0.20, 1.0),
        emission_strength=4.2,
    )
    # Dark warm-cedar window alcove liners — subtle warm bounce only, zero glowing white LED strip edges!
    mats["interior_room"] = _build_solid_mat(
        "Mat_InteriorRoomWarm",
        color=(0.18, 0.11, 0.065, 1.0),
        roughness=0.86,
        emission=(0.62, 0.32, 0.12, 1.0),
        emission_strength=0.08,
    )
    mats["icicle"] = _build_solid_mat(
        "Mat_Icicle",
        color=(0.86, 0.94, 1.0, 1.0),
        roughness=0.08,
        metallic=0.05,
        transmission=0.65,
        ior=1.31,
    )
    mats["cedar_foliage"] = _build_solid_mat("Mat_CedarFoliage", color=(0.05, 0.09, 0.075, 1.0), roughness=0.92)
    return mats
