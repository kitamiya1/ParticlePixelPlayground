
# Bake Poly Haven CC0 scans into light vertex-colored meshes for the aquarium game.
# For each spec: decimate a copy, bake the original's base color (selected-to-active) and the
# copy's ambient occlusion into vertex colors, fit oriented-ellipsoid collision proxies,
# and write positions (mm, Y-up, bottom-centre origin), colors and indices as JSON.
# args: <src dir> <out dir>
import bpy, sys, os, json, math, base64, struct
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[-2:]
SRC, OUT = argv[0], argv[1]
os.makedirs(OUT, exist_ok=True)

# id, asset, object, target tris, longest side (mm; 0 = unit box for pebble variants), ellipsoids
SPECS = [
    # pebble variants for the 520 scattered pebbles (unit box, ellipsoid physics stays in game)
    ('pebble0', 'namaqualand_stones_01', 'namaqualand_stones_01_a', 140, 0, 0),
    ('pebble1', 'namaqualand_stones_01', 'namaqualand_stones_01_b', 140, 0, 0),
    ('pebble2', 'namaqualand_stones_01', 'namaqualand_stones_01_c', 140, 0, 0),
    ('pebble3', 'namaqualand_stones_01', 'namaqualand_stones_01_d', 140, 0, 0),
    ('pebble4', 'namaqualand_stones_01', 'namaqualand_stones_01_e', 140, 0, 0),
    ('pebble5', 'stone_01', 'stone_01', 140, 0, 0),
    ('pebble6', 'rock_moss_set_02', 'rock_moss_set_02_rock08', 140, 0, 0),
    ('pebble7', 'rock_moss_set_02', 'rock_moss_set_02_rock09', 140, 0, 0),
    # placeable natural objects
    ('mossStone', 'rock_moss_set_02', 'rock_moss_set_02_rock10', 3200, 160, 12),
    ('roundStone', 'rock_moss_set_02', 'rock_moss_set_02_rock11', 2600, 120, 10),
    ('flatStone', 'rock_moss_set_02', 'rock_moss_set_02_rock08', 2000, 90, 8),
    ('quartzPebble', 'namaqualand_stones_01', 'namaqualand_stones_01_e', 1400, 40, 5),
    ('riverPebble', 'stone_01', 'stone_01', 1600, 55, 5),
    ('dryTwig', 'dry_branches_medium_01', 'dry_branches_medium_01_c', 2000, 180, 10),
    ('forkBranch', 'dry_branches_medium_01', 'dry_branches_medium_01_a', 3200, 300, 18),
    ('barkChip', 'bark_debris_01', 'bark_debris_01_a', 1400, 90, 6),
    ('rootWood', 'single_root', 'single_root', 4200, 420, 22),
    ('driftBranch', 'dead_quiver_branch_01', 'dead_quiver_branch_01', 3200, 260, 14),
    ('driftLog', 'dead_tree_trunk', 'dead_tree_trunk', 3000, 360, 14),
    ('conch', 'lambis_shell', 'lambis_shell', 3000, 140, 8),
]
ONLY = set(os.environ.get('SCAN_ONLY', '').split(',')) - {''}

def b64(a):
    return base64.b64encode(a.tobytes()).decode()

def load(asset):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = os.path.join(SRC, asset)
    g = [f for f in os.listdir(d) if f.endswith('.gltf')][0]
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, g))

def set_engine():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 8

def select_only(objs, active):
    for o in bpy.context.scene.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = active

def kmeans_ellipsoids(P, k, rng):
    n = len(P)
    k = min(k, n)
    C = [P[rng.integers(n)]]
    for _ in range(1, k):
        d = np.min(((P[:, None, :] - np.array(C)[None]) ** 2).sum(-1), axis=1)
        C.append(P[rng.choice(n, p=d / d.sum())])
    C = np.array(C)
    for _ in range(40):
        lab = np.argmin(((P[:, None, :] - C[None]) ** 2).sum(-1), axis=1)
        C2 = np.array([P[lab == j].mean(0) if np.any(lab == j) else C[j] for j in range(k)])
        if np.allclose(C2, C): break
        C = C2
    out = []
    size = (P.max(0) - P.min(0)).max()
    for j in range(k):
        Q = P[lab == j]
        if len(Q) < 4: continue
        c = Q.mean(0)
        w, v = np.linalg.eigh(np.cov((Q - c).T))
        # project to axes: half extent from the spread, clamped so thin parts still collide
        proj = (Q - c) @ v
        semi = np.maximum(np.abs(proj).max(0) * 0.92, np.sqrt(np.maximum(w, 0)) * 1.6)
        semi = np.maximum(semi, size * 0.012)
        out.append([round(float(x), 2) for x in list(c) + list(v.T.flatten()) + list(semi)])
    return out

def bake(spec):
    sid, asset, oname, tris, length, kell = spec
    load(asset)
    hi = bpy.data.objects[oname]
    for o in list(bpy.context.scene.objects):
        if o != hi: bpy.data.objects.remove(o, do_unlink=True)
    select_only([hi], hi)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lo = hi.copy(); lo.data = hi.data.copy(); lo.name = sid + '_lo'
    bpy.context.scene.collection.objects.link(lo)
    size = max(hi.dimensions)
    select_only([lo], lo)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=size * 2e-4)
    bpy.ops.object.mode_set(mode='OBJECT')
    have = sum(len(p.vertices) - 2 for p in lo.data.polygons)
    m = lo.modifiers.new('dec', 'DECIMATE'); m.ratio = min(1.0, tris / max(1, have)); m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='dec')
    m = lo.modifiers.new('tri', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier='tri')
    lo.data.materials.clear()
    mat = bpy.data.materials.new('bakeTarget'); lo.data.materials.append(mat)
    for name in ('albedo', 'ao'):
        lo.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    set_engine()
    sc = bpy.context.scene
    bk = sc.render.bake
    bk.target = 'VERTEX_COLORS'
    # albedo from the original scan
    lo.data.color_attributes.active_color = lo.data.color_attributes['albedo']
    select_only([hi, lo], lo)
    bk.use_selected_to_active = True
    bk.cage_extrusion = size * 0.01
    bk.max_ray_distance = size * 0.04
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    # ambient occlusion of the light mesh itself
    lo.data.color_attributes.active_color = lo.data.color_attributes['ao']
    select_only([lo], lo)
    bk.use_selected_to_active = False
    sc.cycles.samples = 64
    bpy.ops.object.bake(type='AO')
    me = lo.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    alb = np.empty(n * 4, np.float32); me.color_attributes['albedo'].data.foreach_get('color', alb); alb = alb.reshape(-1, 4)[:, :3]
    ao = np.empty(n * 4, np.float32); me.color_attributes['ao'].data.foreach_get('color', ao); ao = ao.reshape(-1, 4)[:, 0]
    col = alb * (0.5 + 0.5 * ao[:, None])
    # linear -> sRGB for the game's 8-bit vertex colors
    col = np.where(col <= 0.0031308, col * 12.92, 1.055 * np.power(np.clip(col, 0, 1), 1 / 2.4) - 0.055)
    col8 = np.clip(np.round(col * 255), 0, 255).astype(np.uint8)
    idx = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get('vertices', idx)
    # Blender Z-up -> game Y-up: (x, z, -y)
    g = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)
    mn, mx = g.min(0), g.max(0)
    if length > 0:
        s = length / (mx - mn).max()
        g = (g - np.array([(mn[0] + mx[0]) / 2, mn[1], (mn[2] + mx[2]) / 2])) * s
    else:
        g = (g - (mn + mx) / 2) / ((mx - mn) / 2)  # unit box [-1, 1]^3
    gmn, gmx = g.min(0), g.max(0)
    q = np.round((g - gmn) / np.maximum(gmx - gmn, 1e-9) * 65535).astype(np.uint16)
    rec = dict(tris=int(len(idx) // 3), verts=int(n), min=[round(float(x), 3) for x in gmn], max=[round(float(x), 3) for x in gmx],
               pos=b64(q), col=b64(col8), idx=b64(idx.astype(np.uint16 if n < 65536 else np.uint32)), src=asset, obj=oname,
               srcTris=int(have), srcSize=[round(float(x), 4) for x in (mx - mn)])
    if kell:
        rng = np.random.default_rng(7)
        rec['ell'] = kmeans_ellipsoids(g.astype(np.float64), kell, rng)
    # preview: original (left) and baked light mesh (right)
    preview(hi, lo, os.path.join(OUT, sid + '.png'))
    return rec

def preview(hi, lo, path):
    sc = bpy.context.scene
    mat = bpy.data.materials.new('vc'); mat.use_nodes = True
    nt = mat.node_tree; bsdf = next(nd for nd in nt.nodes if nd.type == 'BSDF_PRINCIPLED')
    attr = nt.nodes.new('ShaderNodeVertexColor'); attr.layer_name = 'albedo'
    ao = nt.nodes.new('ShaderNodeVertexColor'); ao.layer_name = 'ao'
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 0.5
    nt.links.new(attr.outputs[0], mix.inputs[6]); nt.links.new(ao.outputs[0], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    lo.data.materials[0] = mat
    w = max(hi.dimensions)
    lo.location.x += w * 1.15
    allb = [o.matrix_world @ Vector(c) for o in (hi, lo) for c in o.bound_box]
    mn = Vector([min(v[i] for v in allb) for i in range(3)]); mx = Vector([max(v[i] for v in allb) for i in range(3)])
    ctr = (mn + mx) / 2; span = max(mx.x - mn.x, mx.y - mn.y)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = span * 1.1
    cam.rotation_euler = (math.atan2(1.5, 2.1), 0, 0)
    cam.location = ctr + Vector((0, -span * 1.5, span * 2.1))
    sc.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(35), 0, math.radians(25)); sc.collection.objects.link(sun)
    wd = bpy.data.worlds.new('w'); sc.world = wd
    sc.cycles.samples = 24
    sc.render.resolution_x = 800; sc.render.resolution_y = 400
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    lo.location.x -= w * 1.15

result = {}
outfile = os.path.join(OUT, 'scans.json')
if os.path.exists(outfile):
    result = json.load(open(outfile, encoding='utf8'))
for spec in SPECS:
    if ONLY and spec[0] not in ONLY: continue
    result[spec[0]] = bake(spec)
    print('BAKED', spec[0], result[spec[0]]['tris'], result[spec[0]]['verts'])
    json.dump(result, open(outfile, 'w', encoding='utf8'))
print('DONE', len(result))

