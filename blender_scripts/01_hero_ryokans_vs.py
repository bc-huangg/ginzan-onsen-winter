"""
Blender 5.3.0 Vertical Slice Hero Ryokan Builder:
- Hero 1: Notoya-inspired 4-story Watchtower (Boro) & Karahafu Entrance Ryokan (West Bank)
- Hero 2: Shikkui & Kote-e 3.5-story Taisho-Roman Stained-Glass Ryokan (East Bank)
- Contextual Flanking Ryokan Facades (North/South framing so 30m corridor feels unbroken)

All meshes get real-world meter UV0 (box/planar) plus non-overlapping UV1 (LightmapUV),
recessed 3D interior room boxes behind close-up windows, sculpted 3D snow cushions,
and tapered icicle rows.
"""
import math
import random
import bmesh
import bpy
from mathutils import Matrix, Vector


def _ensure_collection(name: str, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def _link_obj(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def _assign_mat(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def apply_box_uv(bm: bmesh.types.BMesh, scale: float = 0.5):
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)


def _new_mesh_obj(name: str, bm: bmesh.types.BMesh, mat, col, smooth: bool = False, uv_scale: float = 0.5, auto_uv: bool = True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if auto_uv:
        apply_box_uv(bm, uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    _assign_mat(obj, mat)
    _link_obj(obj, col)
    return obj


def _add_box(bm: bmesh.types.BMesh, center, size, bevel: float = 0.0):
    cx, cy, cz = center
    sx, sy, sz = size
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    if bevel > 0.0:
        verts = ret["verts"]
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
    return ret["verts"]


def _add_uv_quad(bm: bmesh.types.BMesh, p0, p1, p2, p3, u0=0.0, v0=0.0, u1=1.0, v1=1.0):
    uv_layer = bm.loops.layers.uv.verify()
    v_0 = bm.verts.new(p0)
    v_1 = bm.verts.new(p1)
    v_2 = bm.verts.new(p2)
    v_3 = bm.verts.new(p3)
    face = bm.faces.new((v_0, v_1, v_2, v_3))
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    for loop, uv in zip(face.loops, uvs):
        loop[uv_layer].uv = uv
    return face


def _add_snow_pillow(
    bm: bmesh.types.BMesh,
    x_min: float,
    x_max: float,
    y_min: float,
    y_max: float,
    z_base_fn,
    thickness: float = 0.34,
    nx: int = 8,
    ny: int = 12,
    seed: int = 42,
    lip_drop_x_pos: float = 0.0,
    lip_drop_x_neg: float = 0.0,
):
    """Creates a thick, organically undulating 3D snow pillow mesh with soft rounded edges and optional eave overhang lip."""
    rng = random.Random(seed)
    top_grid = []
    bot_grid = []

    for ix in range(nx + 1):
        u = ix / nx
        x = x_min + (x_max - x_min) * u
        top_row = []
        bot_row = []
        # Smooth bell profile across edges so snow looks pillowy, not boxy
        edge_x = math.sin(u * math.pi) ** 0.45
        for iy in range(ny + 1):
            v = iy / ny
            y = y_min + (y_max - y_min) * v
            edge_y = math.sin(v * math.pi) ** 0.35
            z0 = z_base_fn(x, y)
            # Multi-frequency deterministic drift noise
            drift = (
                0.06 * math.sin(y * 1.15 + x * 0.7 + seed)
                + 0.035 * math.cos(y * 2.7 - x * 1.9 + seed * 0.5)
                + rng.uniform(-0.015, 0.015)
            )
            h = max(0.08, thickness * (0.55 + 0.45 * edge_x * edge_y) + drift * edge_x)
            drop = 0.0
            if ix == nx and lip_drop_x_pos > 0.0:
                drop = lip_drop_x_pos * (0.75 + 0.25 * math.sin(y * 2.1 + seed))
            elif ix == 0 and lip_drop_x_neg > 0.0:
                drop = lip_drop_x_neg * (0.75 + 0.25 * math.sin(y * 2.1 + seed))
            top_row.append(bm.verts.new((x, y, z0 + h - drop * 0.35)))
            bot_row.append(bm.verts.new((x, y, z0 - drop)))
        top_grid.append(top_row)
        bot_grid.append(bot_row)

    # Top and bottom surfaces
    for ix in range(nx):
        for iy in range(ny):
            bm.faces.new((top_grid[ix][iy], top_grid[ix + 1][iy], top_grid[ix + 1][iy + 1], top_grid[ix][iy + 1]))
            bm.faces.new((bot_grid[ix][iy], bot_grid[ix][iy + 1], bot_grid[ix + 1][iy + 1], bot_grid[ix + 1][iy]))

    # Perimeter skirts
    for iy in range(ny):
        bm.faces.new((bot_grid[0][iy], top_grid[0][iy], top_grid[0][iy + 1], bot_grid[0][iy + 1]))
        bm.faces.new((bot_grid[nx][iy], bot_grid[nx][iy + 1], top_grid[nx][iy + 1], top_grid[nx][iy]))
    for ix in range(nx):
        bm.faces.new((bot_grid[ix][0], bot_grid[ix + 1][0], top_grid[ix + 1][0], top_grid[ix][0]))
        bm.faces.new((bot_grid[ix][ny], top_grid[ix][ny], top_grid[ix + 1][ny], bot_grid[ix + 1][ny]))


def _add_icicle_row(bm: bmesh.types.BMesh, x_pos: float, y_min: float, y_max: float, z_top: float, spacing: float = 0.28, seed: int = 7):
    rng = random.Random(seed)
    y = y_min + 0.15
    while y < y_max - 0.15:
        if rng.random() < 0.72:
            length = rng.uniform(0.14, 0.44)
            radius = rng.uniform(0.014, 0.028)
            mat = Matrix.Translation((x_pos + rng.uniform(-0.02, 0.02), y, z_top - length * 0.5))
            bmesh.ops.create_cone(
                bm,
                cap_ends=True,
                cap_tris=True,
                segments=5,
                radius1=0.002,
                radius2=radius,
                depth=length,
                matrix=mat,
            )
        y += spacing * rng.uniform(0.65, 1.35)


def _add_recessed_shoji_window(
    bm_timber: bmesh.types.BMesh,
    bm_interior: bmesh.types.BMesh,
    bm_shoji: bmesh.types.BMesh,
    facade_x: float,
    facing_sign: float,
    y_center: float,
    z_bottom: float,
    width: float,
    height: float,
    recess_depth: float = 0.34,
    koshi_bars: int = 8,
    quadrant: int = 0,
):
    """
    Builds a crisp, UNOBSTRUCTED 3D architectural recessed window unit proud of the inner structural wall:
    - Glowing shoji panel sits just in front of the structural backing plane (zero wall occlusion!)
    - Deep cantilevered 3D timber bay-window casing, sill, lintel & side jambs project outward
      creating genuine real-world shadow recess depth around the glowing warm shoji
    - Fine 3D exterior cedar vertical koshi lattice muntins & transoms sit in front of the shoji
      for authentic silhouette & close-up parallax!
    """
    s = facing_sign  # +1 for west bank facing east (+X), -1 for east bank facing west (-X)
    frame_t = 0.085
    proj = max(0.22, min(0.38, recess_depth))

    # Deep 3D projecting timber window frame box (creates genuine recessed pocket!)
    _add_box(bm_timber, (facade_x + s * (proj * 0.5), y_center, z_bottom + height + frame_t * 0.5), (proj + 0.08, width + frame_t * 2.2, frame_t * 1.15))
    _add_box(bm_timber, (facade_x + s * (proj * 0.56), y_center, z_bottom - frame_t * 0.5), (proj + 0.14, width + frame_t * 2.6, frame_t * 1.2))
    _add_box(bm_timber, (facade_x + s * (proj * 0.5), y_center - width * 0.5 - frame_t * 0.5, z_bottom + height * 0.5), (proj + 0.06, frame_t, height))
    _add_box(bm_timber, (facade_x + s * (proj * 0.5), y_center + width * 0.5 + frame_t * 0.5, z_bottom + height * 0.5), (proj + 0.06, frame_t, height))

    # Warm-lit interior alcove liners inside the recessed timber bay
    _add_box(bm_interior, (facade_x + s * (proj * 0.42), y_center, z_bottom + 0.015), (proj * 0.85, width - 0.02, 0.03))
    _add_box(bm_interior, (facade_x + s * (proj * 0.42), y_center, z_bottom + height - 0.015), (proj * 0.85, width - 0.02, 0.03))
    _add_box(bm_interior, (facade_x + s * (proj * 0.42), y_center - width * 0.5 + 0.015, z_bottom + height * 0.5), (proj * 0.85, 0.03, height - 0.02))
    _add_box(bm_interior, (facade_x + s * (proj * 0.42), y_center + width * 0.5 - 0.015, z_bottom + height * 0.5), (proj * 0.85, 0.03, height - 0.02))

    # Unobstructed Glowing Shoji Panel cleanly proud of the backing wall (+0.035m) inside the deep frame!
    u0 = 0.02 if (quadrant % 2 == 0) else 0.52
    u1 = 0.48 if (quadrant % 2 == 0) else 0.98
    v0 = 0.02 if (quadrant < 2) else 0.52
    v1 = 0.48 if (quadrant < 2) else 0.98
    x_shoji = facade_x + s * 0.045
    y0, y1 = y_center - width * 0.495, y_center + width * 0.495
    z0, z1 = z_bottom + 0.02, z_bottom + height - 0.02
    if s > 0:
        _add_uv_quad(bm_shoji, (x_shoji, y0, z0), (x_shoji, y1, z0), (x_shoji, y1, z1), (x_shoji, y0, z1), u0, v0, u1, v1)
    else:
        _add_uv_quad(bm_shoji, (x_shoji, y1, z0), (x_shoji, y0, z0), (x_shoji, y0, z1), (x_shoji, y1, z1), u0, v0, u1, v1)

    # Fine 3D cedar exterior koshi lattice bars & transoms sitting 14cm in front of the glowing shoji!
    x_muntin = facade_x + s * (proj * 0.72)
    for i in range(1, koshi_bars):
        yy = y_center - width * 0.5 + (width * i / koshi_bars)
        _add_box(bm_timber, (x_muntin, yy, z_bottom + height * 0.5), (0.035, 0.026, height - 0.02))
    for frac in (0.34, 0.68):
        _add_box(bm_timber, (x_muntin, y_center, z_bottom + height * frac), (0.035, width - 0.02, 0.030))


def _add_pitched_eave_with_rafters(
    bm_roof: bmesh.types.BMesh,
    bm_timber: bmesh.types.BMesh,
    bm_snow: bmesh.types.BMesh,
    bm_icicle: bmesh.types.BMesh,
    wall_x: float,
    facing_sign: float,
    y_min: float,
    y_max: float,
    z_attach: float,
    overhang: float = 1.05,
    drop: float = 0.36,
    snow_thickness: float = 0.28,
    seed: int = 11,
):
    """Adds a traditional Japanese tiled intermediate eave (hisashi) with exposed rafters, 3D snow pillow & icicles."""
    s = facing_sign
    x_in = wall_x - s * 0.12
    x_out = wall_x + s * overhang
    z_out = z_attach - drop

    # Sloped tiled roof slab
    v0 = bm_roof.verts.new((x_in, y_min, z_attach))
    v1 = bm_roof.verts.new((x_out, y_min, z_out))
    v2 = bm_roof.verts.new((x_out, y_max, z_out))
    v3 = bm_roof.verts.new((x_in, y_max, z_attach))
    t = 0.09
    b0 = bm_roof.verts.new((x_in, y_min, z_attach - t))
    b1 = bm_roof.verts.new((x_out, y_min, z_out - t))
    b2 = bm_roof.verts.new((x_out, y_max, z_out - t))
    b3 = bm_roof.verts.new((x_in, y_max, z_attach - t))
    if s > 0:
        bm_roof.faces.new((v0, v1, v2, v3))
        bm_roof.faces.new((b0, b3, b2, b1))
        bm_roof.faces.new((v1, b1, b2, v2))
        bm_roof.faces.new((v0, b0, b1, v1))
        bm_roof.faces.new((v2, b2, b3, v3))
    else:
        bm_roof.faces.new((v0, v3, v2, v1))
        bm_roof.faces.new((b0, b1, b2, b3))
        bm_roof.faces.new((v1, v2, b2, b1))
        bm_roof.faces.new((v0, v1, b1, b0))
        bm_roof.faces.new((v2, v3, b3, b2))

    # Exposed wooden rafters (taruki) cleanly recessed underneath the roof slab (zero clipping through snow!)
    rafter_count = max(4, int((y_max - y_min) / 0.45))
    pitch_angle = math.atan2(-drop, overhang) * s
    for i in range(rafter_count + 1):
        ry = y_min + (y_max - y_min) * (i / rafter_count)
        cx = (x_in + x_out) * 0.5
        cz = (z_attach + z_out) * 0.5 - 0.165
        rot = Matrix.Rotation(pitch_angle, 4, "Y")
        mat = Matrix.Translation((cx, ry, cz)) @ rot @ Matrix.Diagonal((overhang * 0.96, 0.052, 0.062, 1.0))
        bmesh.ops.create_cube(bm_timber, size=1.0, matrix=mat)

    # Fascia bargeboard seated cleanly below outer roof slab lip
    _add_box(bm_timber, (x_out - s * 0.05, (y_min + y_max) * 0.5, z_out - 0.115), (0.055, y_max - y_min + 0.06, 0.095))

    # Organic 3D snow pillow elevated +0.058m cleanly above tiles & fascia so zero dark dots ever poke through!
    xa, xb = (x_in, x_out + s * 0.09) if s > 0 else (x_out + s * 0.09, x_in)
    def z_fn(x, _y):
        frac = (x - x_in) / (x_out - x_in)
        frac = max(0.0, min(1.08, frac))
        return z_attach - drop * frac + 0.058

    _add_snow_pillow(
        bm_snow,
        xa,
        xb,
        y_min - 0.06,
        y_max + 0.06,
        z_fn,
        thickness=max(0.24, snow_thickness + 0.04),
        nx=6,
        ny=max(8, int((y_max - y_min) * 1.2)),
        seed=seed,
        lip_drop_x_pos=0.12 if s > 0 else 0.0,
        lip_drop_x_neg=0.12 if s < 0 else 0.0,
    )
    _add_icicle_row(bm_icicle, x_out + s * 0.02, y_min, y_max, z_out - 0.09, spacing=0.34, seed=seed + 100)


def _add_balcony_railing(
    bm_timber: bmesh.types.BMesh,
    bm_accent: bmesh.types.BMesh,
    bm_snow: bmesh.types.BMesh,
    wall_x: float,
    facing_sign: float,
    y_min: float,
    y_max: float,
    z_floor: float,
    depth: float = 0.92,
    rail_h: float = 0.96,
    use_vermilion: bool = True,
    seed: int = 33,
):
    """Builds a cantilevered Japanese wooden engawa balcony with corbel brackets, balustrade & top-rail snow ridge."""
    s = facing_sign
    x_outer = wall_x + s * depth
    ym = (y_min + y_max) * 0.5
    length = y_max - y_min

    # Balcony deck slab & fascia
    _add_box(bm_timber, (wall_x + s * depth * 0.5, ym, z_floor), (depth + 0.12, length, 0.14))
    # Corbel support brackets underneath
    n_corbels = max(4, int(length / 1.15))
    for i in range(n_corbels + 1):
        cy = y_min + length * (i / n_corbels)
        _add_box(bm_timber, (wall_x + s * depth * 0.48, cy, z_floor - 0.14), (depth * 0.94, 0.10, 0.14))
        _add_box(bm_timber, (wall_x + s * depth * 0.30, cy, z_floor - 0.28), (depth * 0.58, 0.09, 0.14))

    # Top handrail + mid rail + bottom curb
    rail_mat_bm = bm_accent if use_vermilion else bm_timber
    _add_box(rail_mat_bm, (x_outer - s * 0.04, ym, z_floor + rail_h), (0.10, length + 0.08, 0.075), bevel=0.01)
    _add_box(bm_timber, (x_outer - s * 0.04, ym, z_floor + rail_h * 0.72), (0.06, length, 0.045))
    _add_box(bm_timber, (x_outer - s * 0.04, ym, z_floor + 0.12), (0.07, length, 0.06))

    # Side return rails
    for yy in (y_min + 0.04, y_max - 0.04):
        _add_box(rail_mat_bm, (wall_x + s * depth * 0.5, yy, z_floor + rail_h), (depth, 0.08, 0.075))
        _add_box(bm_timber, (wall_x + s * depth * 0.5, yy, z_floor + rail_h * 0.5), (depth, 0.05, rail_h - 0.15))

    # Corner & intermediate newel posts
    n_posts = max(3, int(length / 1.8))
    for i in range(n_posts + 1):
        py = y_min + length * (i / n_posts)
        _add_box(bm_timber, (x_outer - s * 0.04, py, z_floor + rail_h * 0.52), (0.11, 0.11, rail_h + 0.08))

    # Dense vertical balusters
    n_bal = max(10, int(length / 0.18))
    for i in range(1, n_bal):
        by = y_min + length * (i / n_bal)
        _add_box(rail_mat_bm, (x_outer - s * 0.04, by, z_floor + rail_h * 0.45), (0.032, 0.032, rail_h - 0.16))

    # Soft snow ridge perched atop the handrail
    xa, xb = (x_outer - s * 0.10, x_outer + s * 0.03) if s > 0 else (x_outer + s * 0.03, x_outer - s * 0.10)
    _add_snow_pillow(
        bm_snow,
        xa,
        xb,
        y_min - 0.02,
        y_max + 0.02,
        lambda _x, _y: z_floor + rail_h + 0.035,
        thickness=0.14,
        nx=3,
        ny=max(8, int(length * 1.4)),
        seed=seed,
    )


def _add_main_gabled_roof(
    bm_roof: bmesh.types.BMesh,
    bm_timber: bmesh.types.BMesh,
    bm_snow: bmesh.types.BMesh,
    bm_icicle: bmesh.types.BMesh,
    cx: float,
    cy: float,
    depth_x: float,
    length_y: float,
    z_eave: float,
    ridge_h: float,
    eave_overhang: float = 1.15,
    facing_sign: float = 1.0,
    seed: int = 55,
):
    """Builds a pitched dark-tiled main roof running parallel to the river with thick 3D snow blanket & exposed rafters."""
    x_half = depth_x * 0.5 + eave_overhang
    y_half = length_y * 0.5 + 0.65
    z_ridge = z_eave + ridge_h

    # Two pitched slopes (west and east of ridge cx)
    for side in (-1.0, 1.0):
        x_out = cx + side * x_half
        v0 = bm_roof.verts.new((cx, cy - y_half, z_ridge))
        v1 = bm_roof.verts.new((x_out, cy - y_half, z_eave))
        v2 = bm_roof.verts.new((x_out, cy + y_half, z_eave))
        v3 = bm_roof.verts.new((cx, cy + y_half, z_ridge))
        t = 0.16
        b0 = bm_roof.verts.new((cx, cy - y_half, z_ridge - t))
        b1 = bm_roof.verts.new((x_out, cy - y_half, z_eave - t))
        b2 = bm_roof.verts.new((x_out, cy + y_half, z_eave - t))
        b3 = bm_roof.verts.new((cx, cy + y_half, z_ridge - t))
        if side > 0:
            bm_roof.faces.new((v0, v1, v2, v3))
            bm_roof.faces.new((b0, b3, b2, b1))
            bm_roof.faces.new((v1, b1, b2, v2))
            bm_roof.faces.new((v0, b0, b1, v1))
            bm_roof.faces.new((v2, b2, b3, v3))
        else:
            bm_roof.faces.new((v0, v3, v2, v1))
            bm_roof.faces.new((b0, b1, b2, b3))
            bm_roof.faces.new((v1, v2, b2, b1))
            bm_roof.faces.new((v0, v1, b1, b0))
            bm_roof.faces.new((v2, v3, b3, b2))

        # Thick sculpted snow blanket on each roof slope (+0.055m clean clearance over tiles & rafters)
        xa, xb = (cx, x_out + 0.12) if side > 0 else (x_out - 0.12, cx)
        def make_zfn(s_dir=side):
            def z_fn(x, _y):
                frac = abs(x - cx) / x_half
                return z_ridge - ridge_h * min(1.04, frac) + 0.095
            return z_fn

        _add_snow_pillow(
            bm_snow,
            xa,
            xb,
            cy - y_half - 0.06,
            cy + y_half + 0.06,
            make_zfn(),
            thickness=0.48,
            nx=7,
            ny=14,
            seed=seed + (1 if side > 0 else 2),
            lip_drop_x_pos=0.20 if side > 0 else 0.0,
            lip_drop_x_neg=0.20 if side < 0 else 0.0,
        )

    # Ridge beam cap (mune) seated cleanly beneath snow cap
    _add_box(bm_roof, (cx, cy, z_ridge + 0.08), (0.34, length_y + 1.3, 0.24))

    # Exposed underside rafters cleanly beneath roof slab (-0.25m clearance)
    x_face_eave = cx + facing_sign * x_half
    n_rafters = max(12, int(length_y / 0.55))
    pitch = math.atan2(-ridge_h, x_half) * facing_sign
    for i in range(n_rafters + 1):
        ry = cy - y_half + 0.2 + (y_half * 2 - 0.4) * (i / n_rafters)
        rx = cx + facing_sign * (x_half - eave_overhang * 0.56)
        rz = z_eave + ridge_h * (eave_overhang * 0.56 / x_half) - 0.25
        mat = Matrix.Translation((rx, ry, rz)) @ Matrix.Rotation(pitch, 4, "Y") @ Matrix.Diagonal((eave_overhang * 1.02, 0.068, 0.085, 1.0))
        bmesh.ops.create_cube(bm_timber, size=1.0, matrix=mat)

    _add_icicle_row(bm_icicle, x_face_eave, cy - y_half, cy + y_half, z_eave - 0.12, spacing=0.30, seed=seed + 77)


def _add_hanging_chochin(bm_chochin: bmesh.types.BMesh, bm_iron: bmesh.types.BMesh, pos, radius=0.14, height=0.34):
    x, y, z = pos
    # Cord & top/bottom dark caps
    _add_box(bm_iron, (x, y, z + height * 0.5 + 0.16), (0.02, 0.02, 0.32))
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=12, radius1=radius * 0.65, radius2=radius * 0.65, depth=0.04, matrix=Matrix.Translation((x, y, z + height * 0.5)))
    bmesh.ops.create_cone(bm_iron, cap_ends=True, segments=12, radius1=radius * 0.62, radius2=radius * 0.62, depth=0.04, matrix=Matrix.Translation((x, y, z - height * 0.5)))
    # Oval warm paper lantern body
    mat = Matrix.Translation((x, y, z)) @ Matrix.Diagonal((radius, radius, height * 0.52, 1.0))
    bmesh.ops.create_uvsphere(bm_chochin, u_segments=14, v_segments=10, radius=1.0, matrix=mat)


def build_hero_notoya(mats: dict):
    """
    Hero Ryokan 1 (West Bank): Notoya-inspired 4-story Taisho-Roman Flagship Ryokan
    Built at local origin (0, 0, 0) with front facade at X = +4.2 facing +X (toward Ginzan River).
    Placed in world at X = -11.0, Y = -2.0 -> front facade aligns precisely at X = -6.8m!
    """
    col = _ensure_collection("Hero_Ryokan_Notoya")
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
    bm_kotee = bmesh.new()
    bm_kanban = bmesh.new()
    bm_noren = bmesh.new()
    bm_chochin = bmesh.new()
    bm_iron = bmesh.new()

    depth_x = 8.4   # X in [-4.2, +4.2]
    length_y = 14.0 # Y in [-7.0, +7.0]
    fx = depth_x * 0.5  # +4.2 front facade

    # 1. Stone Foundation Plinth & Entry Steps (Z = 0..0.48)
    _add_box(bm_stone, (0.0, 0.0, 0.24), (depth_x + 0.16, length_y + 0.16, 0.48))
    # Stone entry steps protruding into walkway
    _add_box(bm_stone, (fx + 0.25, 0.0, 0.14), (0.65, 3.6, 0.28))
    _add_box(bm_stone, (fx + 0.52, 0.0, 0.07), (0.45, 3.9, 0.14))

    # 2. Ground Floor (Z = 0.48..3.50): Recessed Lobby Entrance + Dark Cedar Wing Walls
    _add_box(bm_planks, (-0.55, 0.0, 1.99), (depth_x - 1.1, length_y, 3.02))
    # Flanking protruding ground-floor bays (leaving central 3.6m wide, 1.45m deep recessed porch!)
    _add_box(bm_planks, (fx - 0.58, -4.4, 1.99), (1.16, 5.2, 3.02))
    _add_box(bm_planks, (fx - 0.58, +4.4, 1.99), (1.16, 5.2, 3.02))
    # Recessed lobby warm wooden interior hall & sliding entrance shoji (bright welcoming lobby!)
    _add_box(bm_interior, (fx - 0.80, 0.0, 3.32), (1.55, 3.6, 0.12))  # Porch ceiling
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, fx - 1.10, +1.0, 0.0, 0.55, 3.1, 2.45, recess_depth=0.45, koshi_bars=10, quadrant=0)
    # Two flanking ground-floor riverside lounge windows (bright + soft contrast)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, fx, +1.0, -4.4, 1.05, 3.4, 1.95, recess_depth=0.55, koshi_bars=12, quadrant=3)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, fx, +1.0, +4.4, 1.05, 3.4, 1.95, recess_depth=0.55, koshi_bars=12, quadrant=1)

    # Iconic Curved Karahafu (唐破風) Entrance Canopy Roof!
    n_arch = 12
    arch_w = 4.5
    arch_d = 1.65
    for i in range(n_arch):
        t0 = i / n_arch
        t1 = (i + 1) / n_arch
        y0 = -arch_w * 0.5 + arch_w * t0
        y1 = -arch_w * 0.5 + arch_w * t1
        # Classic S-bell Karahafu curve
        h0 = 0.92 * (0.5 + 0.5 * math.cos((t0 - 0.5) * 2.0 * math.pi)) ** 1.35
        h1 = 0.92 * (0.5 + 0.5 * math.cos((t1 - 0.5) * 2.0 * math.pi)) ** 1.35
        z_base = 3.25
        p00 = bm_roof.verts.new((fx - 0.2, y0, z_base + h0 + 0.12))
        p01 = bm_roof.verts.new((fx + arch_d, y0, z_base + h0 - 0.16))
        p11 = bm_roof.verts.new((fx + arch_d, y1, z_base + h1 - 0.16))
        p10 = bm_roof.verts.new((fx - 0.2, y1, z_base + h1 + 0.12))
        b00 = bm_roof.verts.new((fx - 0.2, y0, z_base + h0))
        b01 = bm_roof.verts.new((fx + arch_d, y0, z_base + h0 - 0.28))
        b11 = bm_roof.verts.new((fx + arch_d, y1, z_base + h1 - 0.28))
        b10 = bm_roof.verts.new((fx - 0.2, y1, z_base + h1))
        bm_roof.faces.new((p00, p01, p11, p10))
        bm_roof.faces.new((b00, b10, b11, b01))
        bm_roof.faces.new((p01, b01, b11, p11))

    # Snow blanket following the Karahafu curved roof (+0.055m clean clearance)
    def karahafu_z(x, y):
        t = (y + arch_w * 0.5) / arch_w
        t = max(0.0, min(1.0, t))
        h = 0.92 * (0.5 + 0.5 * math.cos((t - 0.5) * 2.0 * math.pi)) ** 1.35
        xf = max(0.0, min(1.0, (x - (fx - 0.15)) / (arch_d + 0.15)))
        return 3.42 + h - 0.28 * xf

    _add_snow_pillow(bm_snow, fx - 0.1, fx + arch_d + 0.08, -arch_w * 0.52, arch_w * 0.52, karahafu_z, thickness=0.30, nx=5, ny=12, seed=101, lip_drop_x_pos=0.14)
    # Heavy Karahafu porch pillars & wooden corbel brackets
    for py in (-1.9, +1.9):
        _add_box(bm_timber, (fx + 0.95, py, 1.85), (0.24, 0.24, 3.15), bevel=0.012)
        _add_box(bm_stone, (fx + 0.95, py, 0.24), (0.34, 0.34, 0.44))
        _add_box(bm_timber, (fx + 0.55, py, 3.22), (1.4, 0.18, 0.22))
    # Hanging Indigo Noren Curtain across entrance + Wooden Kanban Signboard + Twin Chochin Lanterns
    _add_uv_quad(bm_noren, (fx + 0.78, -1.35, 2.15), (fx + 0.78, +1.35, 2.15), (fx + 0.78, +1.35, 3.10), (fx + 0.78, -1.35, 3.10))
    _add_box(bm_timber, (fx + 0.78, 0.0, 3.13), (0.06, 3.0, 0.06))
    # Vertical Notoya Kanban signboard mounted on right entrance pillar
    _add_box(bm_timber, (fx + 0.08, -2.35, 2.25), (0.08, 0.62, 1.56))
    _add_uv_quad(bm_kanban, (fx + 0.13, -2.63, 1.50), (fx + 0.13, -2.07, 1.50), (fx + 0.13, -2.07, 3.00), (fx + 0.13, -2.63, 3.00))
    _add_hanging_chochin(bm_chochin, bm_iron, (fx + 1.12, -1.55, 2.75))
    _add_hanging_chochin(bm_chochin, bm_iron, (fx + 1.12, +1.55, 2.75))

    # Flanking 1F intermediate eaves (left and right of Karahafu)
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, +1.0, -7.1, -2.1, 3.45, overhang=0.95, drop=0.34, snow_thickness=0.28, seed=12)
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, +1.0, +2.1, +7.1, 3.45, overhang=0.95, drop=0.34, snow_thickness=0.28, seed=13)

    # 3. 2nd & 3rd Floors (Z = 3.50..9.20): White Shikkui Plaster + Dark Timber Skeleton + Deep Balconies
    _add_box(bm_shikkui, (0.0, 0.0, 6.35), (depth_x, length_y, 5.70))
    # Exposed dark-cedar structural grid (vertical hashira columns + horizontal hari beams)
    for gy in (-6.92, -4.6, -2.2, 0.0, 2.2, 4.6, 6.92):
        _add_box(bm_timber, (fx + 0.03, gy, 6.35), (0.16, 0.18, 5.75))
        _add_box(bm_timber, (-fx - 0.03, gy, 6.35), (0.16, 0.18, 5.75))
    for gz in (3.55, 6.30, 9.15):
        _add_box(bm_timber, (fx + 0.04, 0.0, gz), (0.18, length_y + 0.2, 0.22))
        _add_box(bm_timber, (0.0, -7.02, gz), (depth_x + 0.2, 0.18, 0.22))
        _add_box(bm_timber, (0.0, +7.02, gz), (depth_x + 0.2, 0.18, 0.22))

    # 2F & 3F Recessed Windows with Natural 4-Tier Occupancy Rhythm (Bright / Soft / Dim / Dark Unlit)
    win_ys = (-5.5, -2.9, 0.0, 2.9, 5.5)
    notoya_2f_tiers = [bm_shoji_soft, bm_shoji_bright, bm_shoji_bright, bm_shoji_dim, bm_shoji_soft]
    notoya_3f_tiers = [bm_win_dark, bm_shoji_soft, bm_shoji_bright, bm_shoji_bright, bm_shoji_dim]
    for idx, wy in enumerate(win_ys):
        w = 2.05 if abs(wy) < 4.0 else 1.85
        _add_recessed_shoji_window(bm_timber, bm_interior, notoya_2f_tiers[idx], fx, +1.0, wy, 4.00, w, 1.88, recess_depth=0.45, koshi_bars=7, quadrant=(idx + 1) % 4)
        _add_recessed_shoji_window(bm_timber, bm_interior, notoya_3f_tiers[idx], fx, +1.0, wy, 6.82, w, 1.88, recess_depth=0.45, koshi_bars=7, quadrant=(idx + 2) % 4)

    # Deep Cantilevered Wooden Balconies with Vermilion-Accented Balustrades (2F & 3F)
    _add_balcony_railing(bm_timber, bm_vermilion, bm_snow, fx, +1.0, -6.5, +6.5, 3.65, depth=0.95, rail_h=0.94, use_vermilion=True, seed=21)
    _add_balcony_railing(bm_timber, bm_vermilion, bm_snow, fx, +1.0, -6.5, +6.5, 6.40, depth=0.92, rail_h=0.92, use_vermilion=True, seed=22)
    # 2F/3F separating thin rain eave
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, +1.0, -7.1, +7.1, 6.32, overhang=0.68, drop=0.22, snow_thickness=0.22, seed=23)

    # 4. 4th Floor Attic Story (Z = 9.20..11.35) + Main Sweeping Tiled Roof + Kote-e Cross-Gable
    _add_box(bm_planks, (0.0, 0.0, 10.28), (depth_x - 0.4, length_y - 0.3, 2.15))
    notoya_4f_tiers = [bm_shoji_dim, bm_shoji_soft, bm_win_dark, bm_shoji_soft]
    for idx, wy in enumerate((-4.4, -1.6, +1.6, +4.4)):
        _add_recessed_shoji_window(bm_timber, bm_interior, notoya_4f_tiers[idx], fx - 0.2, +1.0, wy, 9.55, 1.8, 1.48, recess_depth=0.35, koshi_bars=6, quadrant=(idx + 3) % 4)

    # Main roof (Z_eave = 11.20, ridge_h = 2.35 -> ridge at 13.55; refined authentic Taisho proportion!)
    _add_main_gabled_roof(bm_roof, bm_timber, bm_snow, bm_icicle, 0.0, 0.0, depth_x - 0.2, length_y, 11.20, 2.35, eave_overhang=1.22, facing_sign=+1.0, seed=55)

    # Central Front Cross-Gable Dormer with Authentic Kote-e Plaster Relief Medallion!
    _add_box(bm_shikkui, (fx - 0.35, 0.0, 11.85), (1.6, 3.6, 1.55))
    _add_uv_quad(bm_kotee, (fx + 0.48, -1.35, 11.18), (fx + 0.48, +1.35, 11.18), (fx + 0.48, +1.35, 12.62), (fx + 0.48, -1.35, 12.62))

    # 5. Iconic Notoya Rooftop Watchtower (Boro 望樓, Z = 12.65..15.25 — framed cleanly against winter sky!)
    wt_w = 3.2
    wt_x = 1.65  # Slightly forward toward the river for iconic silhouette!
    _add_box(bm_timber, (wt_x, 0.0, 12.75), (wt_w + 0.9, wt_w + 0.9, 0.22))
    for cx_off in (-wt_w * 0.46, wt_w * 0.46):
        for cy_off in (-wt_w * 0.46, wt_w * 0.46):
            _add_box(bm_timber, (wt_x + cx_off, cy_off, 13.55), (0.16, 0.16, 1.55))
    # Glowing amber watchtower beacon windows (signature Notoya landmark!)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, wt_x + wt_w * 0.45, +1.0, 0.0, 12.90, 2.35, 1.25, recess_depth=0.25, koshi_bars=8, quadrant=0)
    _add_uv_quad(bm_shoji_bright, (wt_x - 1.15, -wt_w * 0.46, 12.92), (wt_x + 1.15, -wt_w * 0.46, 12.92), (wt_x + 1.15, -wt_w * 0.46, 14.12), (wt_x - 1.15, -wt_w * 0.46, 14.12), 0.52, 0.02, 0.98, 0.48)
    _add_uv_quad(bm_shoji_bright, (wt_x + 1.15, +wt_w * 0.46, 12.92), (wt_x - 1.15, +wt_w * 0.46, 12.92), (wt_x - 1.15, +wt_w * 0.46, 14.12), (wt_x + 1.15, +wt_w * 0.46, 14.12), 0.52, 0.02, 0.98, 0.48)
    # Watchtower vermilion railing
    _add_balcony_railing(bm_timber, bm_vermilion, bm_snow, wt_x + wt_w * 0.46, +1.0, -wt_w * 0.56, +wt_w * 0.56, 12.80, depth=0.45, rail_h=0.58, use_vermilion=True, seed=88)

    # Flared Pyramid Watchtower Roof (Z = 14.22..15.30) + Snow Cap
    r_half = wt_w * 0.5 + 0.85
    apex = bm_roof.verts.new((wt_x, 0.0, 15.30))
    c0 = bm_roof.verts.new((wt_x - r_half, -r_half, 14.22))
    c1 = bm_roof.verts.new((wt_x + r_half, -r_half, 14.22))
    c2 = bm_roof.verts.new((wt_x + r_half, +r_half, 14.22))
    c3 = bm_roof.verts.new((wt_x - r_half, +r_half, 14.22))
    bm_roof.faces.new((c0, c1, apex))
    bm_roof.faces.new((c1, c2, apex))
    bm_roof.faces.new((c2, c3, apex))
    bm_roof.faces.new((c3, c0, apex))
    bm_roof.faces.new((c0, c3, c2, c1))

    # Watchtower Snow Cap (+0.05m clean lift)
    def wt_snow_z(x, y):
        dist = max(abs(x - wt_x), abs(y)) / r_half
        return 15.30 - 1.08 * min(1.04, dist) + 0.05

    _add_snow_pillow(bm_snow, wt_x - r_half - 0.05, wt_x + r_half + 0.05, -r_half - 0.05, +r_half + 0.05, wt_snow_z, thickness=0.30, nx=8, ny=8, seed=99)

    objs = [
        _new_mesh_obj("Notoya_Planks", bm_planks, mats["wood_planks"], col, uv_scale=0.38),
        _new_mesh_obj("Notoya_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("Notoya_Vermilion", bm_vermilion, mats["wood_vermilion"], col, uv_scale=0.75),
        _new_mesh_obj("Notoya_Shikkui", bm_shikkui, mats["shikkui"], col, uv_scale=0.35),
        _new_mesh_obj("Notoya_Stone", bm_stone, mats["river_stone"], col, uv_scale=0.45),
        _new_mesh_obj("Notoya_Roof", bm_roof, mats["roof_tiles"], col, uv_scale=0.42),
        _new_mesh_obj("Notoya_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.60),
        _new_mesh_obj("Notoya_Icicles", bm_icicle, mats["icicle"], col, smooth=True, uv_scale=1.0),
        _new_mesh_obj("Notoya_Interior", bm_interior, mats["interior_room"], col, uv_scale=0.5),
        _new_mesh_obj("Notoya_ShojiBright", bm_shoji_bright, mats["shoji_bright"], col, auto_uv=False),
        _new_mesh_obj("Notoya_ShojiSoft", bm_shoji_soft, mats["shoji_soft"], col, auto_uv=False),
        _new_mesh_obj("Notoya_ShojiDim", bm_shoji_dim, mats["shoji_dim"], col, auto_uv=False),
        _new_mesh_obj("Notoya_WindowDark", bm_win_dark, mats["window_dark"], col, auto_uv=False),
        _new_mesh_obj("Notoya_Kotee", bm_kotee, mats["kotee"], col, auto_uv=False),
        _new_mesh_obj("Notoya_Kanban", bm_kanban, mats["kanban_notoya"], col, auto_uv=False),
        _new_mesh_obj("Notoya_Noren", bm_noren, mats["noren_indigo"], col, auto_uv=False),
        _new_mesh_obj("Notoya_Chochin", bm_chochin, mats["chochin_warm"], col, smooth=True),
        _new_mesh_obj("Notoya_Iron", bm_iron, mats["cast_iron"], col, smooth=True),
    ]
    return col, objs


def build_hero_shikkui(mats: dict):
    """
    Hero Ryokan 2 (East Bank): 3.5-Story White Shikkui Plaster, Kote-e & Taisho Stained-Glass Ryokan.
    Built at local origin (0, 0, 0) with front facade at X = -4.2 facing -X (toward Ginzan River).
    Placed in world at X = +11.0, Y = -2.0 -> front facade aligns precisely at X = +6.8m!
    """
    col = _ensure_collection("Hero_Ryokan_Shikkui")
    bm_planks = bmesh.new()
    bm_timber = bmesh.new()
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
    bm_kotee = bmesh.new()
    bm_kanban = bmesh.new()
    bm_noren = bmesh.new()
    bm_chochin = bmesh.new()
    bm_iron = bmesh.new()

    depth_x = 8.4   # X in [-4.2, +4.2]
    length_y = 13.6 # Y in [-6.8, +6.8]
    fx = -depth_x * 0.5  # -4.2 front facade facing -X

    # 1. Stone Plinth & Entry Steps
    _add_box(bm_stone, (0.0, 0.0, 0.25), (depth_x + 0.16, length_y + 0.16, 0.50))
    _add_box(bm_stone, (fx - 0.30, +1.2, 0.14), (0.65, 3.2, 0.28))

    # 2. Ground Floor (Z = 0.50..3.55): Dark Timber Arcade & Recessed Onsen Entry + Bath Vent
    _add_box(bm_planks, (0.40, 0.0, 2.02), (depth_x - 0.80, length_y, 3.05))
    # Protruding flank sections leaving recessed entrance bay at Y in [-0.4, +2.8]
    _add_box(bm_planks, (fx + 0.45, -3.6, 2.02), (0.90, 6.4, 3.05))
    _add_box(bm_planks, (fx + 0.45, +4.8, 2.02), (0.90, 4.0, 3.05))
    # Recessed entrance glowing shoji doors & crimson noren
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, fx + 0.82, -1.0, +1.2, 0.58, 2.9, 2.45, recess_depth=0.45, koshi_bars=9, quadrant=2)
    _add_uv_quad(bm_noren, (fx - 0.15, +2.55, 2.18), (fx - 0.15, -0.15, 2.18), (fx - 0.15, -0.15, 3.10), (fx - 0.15, +2.55, 3.10))
    _add_box(bm_timber, (fx - 0.15, +1.2, 3.13), (0.06, 2.9, 0.06))
    # Vertical Shirogane Kanban signboard
    _add_box(bm_timber, (fx - 0.08, -0.85, 2.25), (0.08, 0.62, 1.56))
    _add_uv_quad(bm_kanban, (fx - 0.13, -0.57, 1.50), (fx - 0.13, -1.13, 1.50), (fx - 0.13, -1.13, 3.00), (fx - 0.13, -0.57, 3.00))
    # Ground floor riverside windows + slatted wooden onsen bath steam vent box (at Y = -5.2)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_soft, fx, -1.0, -2.5, 1.02, 2.7, 1.92, recess_depth=0.50, koshi_bars=10, quadrant=0)
    _add_recessed_shoji_window(bm_timber, bm_interior, bm_shoji_bright, fx, -1.0, +4.8, 1.02, 2.8, 1.92, recess_depth=0.50, koshi_bars=10, quadrant=3)
    # Wooden steam-vent louver housing
    _add_box(bm_timber, (fx - 0.25, -5.4, 1.35), (0.52, 1.55, 1.35))
    for i in range(6):
        _add_box(bm_timber, (fx - 0.52, -5.4, 0.85 + i * 0.18), (0.06, 1.35, 0.05))

    # Entrance porch canopy + twin glowing chochin
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, -1.0, -6.9, +6.9, 3.55, overhang=1.08, drop=0.38, snow_thickness=0.30, seed=201)
    _add_hanging_chochin(bm_chochin, bm_iron, (fx - 0.85, -0.05, 2.72))
    _add_hanging_chochin(bm_chochin, bm_iron, (fx - 0.85, +2.45, 2.72))

    # 3. 2nd & 3rd Floors (Z = 3.55..9.85): Crisp White Shikkui Plaster + Heavy Dark Timber Frame
    _add_box(bm_shikkui, (0.0, 0.0, 6.70), (depth_x, length_y, 6.30))
    # Prominent dark timber post-and-beam half-timbering (distinct from Notoya's continuous balconies)
    for gy in (-6.72, -4.3, -1.4, +1.4, +4.3, +6.72):
        _add_box(bm_timber, (fx - 0.04, gy, 6.70), (0.20, 0.22, 6.35))
    for gz in (3.62, 6.65, 9.78):
        _add_box(bm_timber, (fx - 0.05, 0.0, gz), (0.22, length_y + 0.2, 0.24))

    # Signature Feature 1: Tall Glowing Taisho Stained-Glass Staircase Window at center bay (Y = 0, Z = 4.35..8.45)
    _add_box(bm_timber, (fx - 0.12, 0.0, 6.40), (0.26, 2.20, 4.20))
    _add_uv_quad(bm_stained, (fx - 0.26, +0.96, 4.46), (fx - 0.26, -0.96, 4.46), (fx - 0.26, -0.96, 8.34), (fx - 0.26, +0.96, 8.34))
    # Protective small tiled eave over stained glass
    _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx - 0.12, -1.0, -1.35, +1.35, 8.65, overhang=0.65, drop=0.22, snow_thickness=0.20, seed=205)

    # Signature Feature 2: 2F & 3F Flanking Bay Windows with 4-Tier Natural Occupancy Variation
    shikkui_2f_tiers = [bm_shoji_bright, bm_shoji_dim, bm_shoji_bright, bm_shoji_soft]
    shikkui_3f_tiers = [bm_shoji_soft, bm_win_dark, bm_shoji_soft, bm_shoji_bright]
    for by_idx, by in enumerate((-4.6, -2.8, +2.8, +4.6)):
        _add_recessed_shoji_window(bm_timber, bm_interior, shikkui_2f_tiers[by_idx], fx, -1.0, by, 4.18, 1.55, 1.95, recess_depth=0.42, koshi_bars=6, quadrant=(by_idx) % 4)
        _add_recessed_shoji_window(bm_timber, bm_interior, shikkui_3f_tiers[by_idx], fx, -1.0, by, 7.22, 1.55, 1.95, recess_depth=0.42, koshi_bars=6, quadrant=(by_idx + 2) % 4)

    # 3F Split Dark-Timber Balconies (left and right of stained glass bay)
    _add_balcony_railing(bm_timber, bm_timber, bm_snow, fx, -1.0, -6.3, -1.5, 6.72, depth=0.86, rail_h=0.92, use_vermilion=False, seed=210)
    _add_balcony_railing(bm_timber, bm_timber, bm_snow, fx, -1.0, +1.5, +6.3, 6.72, depth=0.86, rail_h=0.92, use_vermilion=False, seed=211)

    # 4. Top Attic Gable & Sweeping Irimoya Tiled Roof (Z_eave = 9.85, ridge = 13.45)
    _add_main_gabled_roof(bm_roof, bm_timber, bm_snow, bm_icicle, 0.0, 0.0, depth_x, length_y, 9.85, 3.25, eave_overhang=1.22, facing_sign=-1.0, seed=220)

    # Front Triangular Cross-Gable Dormer with Kote-e Relief & Top Eaves
    gable_w = 4.6
    _add_box(bm_shikkui, (fx + 0.55, 0.0, 10.75), (1.8, gable_w, 1.85))
    _add_uv_quad(bm_kotee, (fx - 0.37, +1.65, 10.0), (fx - 0.37, -1.65, 10.0), (fx - 0.37, -1.65, 11.60), (fx - 0.37, +1.65, 11.60))
    # Cross-gable pitched mini-roof
    gx_out = fx - 1.15
    gx_in = fx + 1.65
    for s_y in (-1.0, 1.0):
        p0 = bm_roof.verts.new((gx_in, 0.0, 13.05))
        p1 = bm_roof.verts.new((gx_out, 0.0, 12.75))
        p2 = bm_roof.verts.new((gx_out, s_y * (gable_w * 0.62), 11.35))
        p3 = bm_roof.verts.new((gx_in, s_y * (gable_w * 0.62), 11.65))
        if s_y > 0:
            bm_roof.faces.new((p0, p1, p2, p3))
        else:
            bm_roof.faces.new((p0, p3, p2, p1))
    # Snow cap on cross-gable roof (+0.06m clean clearance)
    def cg_z(x, y):
        xf = max(0.0, min(1.0, (gx_in - x) / (gx_in - gx_out)))
        yf = min(1.0, abs(y) / (gable_w * 0.62))
        return 13.05 - 0.30 * xf - 1.40 * yf + 0.06

    _add_snow_pillow(bm_snow, gx_out - 0.08, gx_in, -gable_w * 0.62, +gable_w * 0.62, cg_z, thickness=0.34, nx=6, ny=10, seed=230, lip_drop_x_neg=0.14)

    objs = [
        _new_mesh_obj("Shikkui_Planks", bm_planks, mats["wood_planks"], col, uv_scale=0.38),
        _new_mesh_obj("Shikkui_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("Shikkui_Plaster", bm_shikkui, mats["shikkui"], col, uv_scale=0.35),
        _new_mesh_obj("Shikkui_Stone", bm_stone, mats["river_stone"], col, uv_scale=0.45),
        _new_mesh_obj("Shikkui_Roof", bm_roof, mats["roof_tiles"], col, uv_scale=0.42),
        _new_mesh_obj("Shikkui_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.60),
        _new_mesh_obj("Shikkui_Icicles", bm_icicle, mats["icicle"], col, smooth=True, uv_scale=1.0),
        _new_mesh_obj("Shikkui_Interior", bm_interior, mats["interior_room"], col, uv_scale=0.5),
        _new_mesh_obj("Shikkui_ShojiBright", bm_shoji_bright, mats["shoji_bright"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_ShojiSoft", bm_shoji_soft, mats["shoji_soft"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_ShojiDim", bm_shoji_dim, mats["shoji_dim"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_WindowDark", bm_win_dark, mats["window_dark"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_StainedGlass", bm_stained, mats["stained_glass"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_Kotee", bm_kotee, mats["kotee"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_Kanban", bm_kanban, mats["kanban_shirogane"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_Noren", bm_noren, mats["noren_crimson"], col, auto_uv=False),
        _new_mesh_obj("Shikkui_Chochin", bm_chochin, mats["chochin_warm"], col, smooth=True),
        _new_mesh_obj("Shikkui_Iron", bm_iron, mats["cast_iron"], col, smooth=True),
    ]
    return col, objs


def build_flank_context_ryokans(mats: dict):
    """
    Contextual neighboring ryokan facades framing the north (Y > +5) and south (Y < -9)
    ends of the 30m Vertical Slice so riverside depth shots have genuine street continuity
    with varied heights, setbacks, eaves, 4-tier realistic windows & roof snow.
    """
    col = _ensure_collection("VS_Context_Flanks")
    bm_planks = bmesh.new()
    bm_timber = bmesh.new()
    bm_shikkui = bmesh.new()
    bm_roof = bmesh.new()
    bm_snow = bmesh.new()
    bm_icicle = bmesh.new()
    bm_interior = bmesh.new()
    bm_shoji_bright = bmesh.new()
    bm_shoji_soft = bmesh.new()
    bm_shoji_dim = bmesh.new()
    bm_win_dark = bmesh.new()

    # (world_x_center, world_y_center, facing_sign, depth_x, length_y, stories, wall_is_plaster, seed)
    specs = [
        (-11.2, +10.5, +1.0, 8.2, 10.4, 3, False, 301),
        (+11.2, +10.2, -1.0, 8.2, 10.6, 4, True, 302),
        (-11.1, -14.2, +1.0, 8.2, 10.2, 3, True, 303),
        (+11.3, -14.0, -1.0, 8.2, 10.4, 3, False, 304),
        # Further depth silhouettes receding into blue-hour mist
        (-11.4, +21.5, +1.0, 8.0, 11.0, 3, True, 305),
        (+11.4, +21.2, -1.0, 8.0, 11.0, 3, False, 306),
        (-11.4, -24.8, +1.0, 8.0, 10.5, 4, False, 307),
        (+11.4, -24.8, -1.0, 8.0, 10.5, 3, True, 308),
    ]

    for cx, cy, s, dx, ly, stories, is_plaster, seed in specs:
        rng = random.Random(seed)
        h_total = 3.35 + (stories - 1) * 2.95
        fx = cx + s * (dx * 0.5)
        # Ground floor dark wood
        _add_box(bm_planks, (cx, cy, 1.70), (dx, ly, 3.40))
        # Upper stories
        upper_bm = bm_shikkui if is_plaster else bm_planks
        _add_box(upper_bm, (cx, cy, 3.40 + (h_total - 3.40) * 0.5), (dx, ly, h_total - 3.40))
        # Structural timber bands
        for fl in range(1, stories + 1):
            z_band = 3.40 + (fl - 1) * 2.95
            _add_box(bm_timber, (fx + s * 0.03, cy, z_band), (0.16, ly + 0.15, 0.20))
        # Vertical posts
        for k in range(5):
            py = cy - ly * 0.48 + ly * 0.96 * (k / 4)
            _add_box(bm_timber, (fx + s * 0.03, py, h_total * 0.5), (0.16, 0.18, h_total))
        # 4-tier realistic nocturnal windows per floor (42% Bright, 30% Soft, 16% Dim, 12% Dark)
        for fl in range(stories):
            zb = 0.95 if fl == 0 else (3.95 + (fl - 1) * 2.95)
            for wi, wy_off in enumerate((-ly * 0.30, 0.0, +ly * 0.30)):
                r = rng.random()
                if fl == 0 and r < 0.72:
                    w_bm = bm_shoji_bright if r < 0.45 else bm_shoji_soft
                elif r < 0.42:
                    w_bm = bm_shoji_bright
                elif r < 0.72:
                    w_bm = bm_shoji_soft
                elif r < 0.88:
                    w_bm = bm_shoji_dim
                else:
                    w_bm = bm_win_dark
                _add_recessed_shoji_window(
                    bm_timber, bm_interior, w_bm, fx, s, cy + wy_off, zb, 2.0, 1.75,
                    recess_depth=0.35, koshi_bars=6, quadrant=(seed + fl + wi) % 4
                )
        # 1F rain eave + main snow-covered pitched roof
        _add_pitched_eave_with_rafters(bm_roof, bm_timber, bm_snow, bm_icicle, fx, s, cy - ly * 0.5, cy + ly * 0.5, 3.42, overhang=0.92, drop=0.32, snow_thickness=0.26, seed=seed)
        _add_main_gabled_roof(bm_roof, bm_timber, bm_snow, bm_icicle, cx, cy, dx, ly, h_total, 2.55, eave_overhang=1.10, facing_sign=s, seed=seed + 50)

    objs = [
        _new_mesh_obj("Flanks_Planks", bm_planks, mats["wood_planks"], col, uv_scale=0.38),
        _new_mesh_obj("Flanks_Timber", bm_timber, mats["wood_timber"], col, uv_scale=0.65),
        _new_mesh_obj("Flanks_Shikkui", bm_shikkui, mats["shikkui"], col, uv_scale=0.35),
        _new_mesh_obj("Flanks_Roof", bm_roof, mats["roof_tiles"], col, uv_scale=0.42),
        _new_mesh_obj("Flanks_Snow", bm_snow, mats["snow"], col, smooth=True, uv_scale=0.60),
        _new_mesh_obj("Flanks_Icicles", bm_icicle, mats["icicle"], col, smooth=True),
        _new_mesh_obj("Flanks_Interior", bm_interior, mats["interior_room"], col, uv_scale=0.5),
        _new_mesh_obj("Flanks_ShojiBright", bm_shoji_bright, mats["shoji_bright"], col, auto_uv=False),
        _new_mesh_obj("Flanks_ShojiSoft", bm_shoji_soft, mats["shoji_soft"], col, auto_uv=False),
        _new_mesh_obj("Flanks_ShojiDim", bm_shoji_dim, mats["shoji_dim"], col, auto_uv=False),
        _new_mesh_obj("Flanks_WindowDark", bm_win_dark, mats["window_dark"], col, auto_uv=False),
    ]
    return col, objs
