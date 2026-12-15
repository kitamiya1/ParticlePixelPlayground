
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
# 2026-12-15 追加の配置素材：SCAN_SPECS=<scan_specs.json> を渡すと上の SPECS の代わりにその一覧を焼く。
# 各要素 {id, src（SRC からの相対：glTF のフォルダか GLB）, objs（部品名の一覧。省略 = 全メッシュ）, tris, length, ell,
#        shell（mm。中空・薄い物の殻の厚み。省略 = 符号付き距離）, cells（距離の格子の最長辺の分割数、既定 26。殻は 36 まで）, density（g/cm3。体積から質量の目安）, rot（度。置く向き）}
EXTRA = os.environ.get('SCAN_SPECS')
OUTNAME = os.environ.get('SCAN_OUT', 'scans.json')

def b64(a):
    return base64.b64encode(a.tobytes()).decode()

def load(asset):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = os.path.join(SRC, asset)
    if os.path.isfile(d):
        bpy.ops.import_scene.gltf(filepath=d)
        return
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

def dist_grid(g, tris_idx, cells, half):
    # 当たりの距離の格子（mm）。half > 0：表面からの距離（符号なし）- half を殻・薄板の当たりにする（植木鉢の中へ入れる・メモ帳の厚み）。
    # half = 0：符号付き距離（外周からの塗り広げと光線の偶奇で内外を決める。石・根・積み木・瓶など）。
    from mathutils.bvhtree import BVHTree
    verts = [Vector(v) for v in g.tolist()]
    faces = [tuple(int(i) for i in tris_idx[t:t + 3]) for t in range(0, len(tris_idx), 3)]
    tree = BVHTree.FromPolygons(verts, faces)
    span = float((g.max(0) - g.min(0)).max())
    # 格子はカニの脚の精度（約 3 mm）で足りる。殻は格子一つ分より薄くすると格子の間で抜けるので、厚みを格子に合わせて増やす
    cell = max(span / (min(cells, 36) if half else cells), 3.0)
    half = max(half, cell * 0.55) if half else 0
    mn, mx = g.min(0) - cell * 2, g.max(0) + cell * 2
    n = [max(2, int(math.ceil((mx[i] - mn[i]) / cell)) + 1) for i in range(3)]
    dmax = cell * 4
    udf = np.empty((n[2], n[1], n[0]), np.float64)
    for z in range(n[2]):
        for y in range(n[1]):
            for x in range(n[0]):
                loc, _, _, d = tree.find_nearest(Vector((mn[0] + x * cell, mn[1] + y * cell, mn[2] + z * cell)), dmax * 3)
                udf[z, y, x] = dmax * 3 if loc is None else d
    if half:
        vals = np.round(np.minimum(udf, dmax) / dmax * 255).astype(np.uint8)
    else:
        # 内外：格子の外周から、面から離れた点（格子 0.6 個分より遠い）を塗り広げて届いた所が外。
        # 面の向きの乱れ・小さな穴に左右されない（原本の根や枝は面の向きがそろっていないことがある）
        from collections import deque
        free = udf > cell * 0.6
        out = np.zeros_like(free)
        q = deque()
        for z in range(n[2]):
            for y in range(n[1]):
                for x in range(n[0]):
                    if (x in (0, n[0] - 1) or y in (0, n[1] - 1) or z in (0, n[2] - 1)) and free[z, y, x]:
                        out[z, y, x] = True; q.append((z, y, x))
        while q:
            z, y, x = q.popleft()
            for dz, dy, dx in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
                c = (z + dz, y + dy, x + dx)
                if 0 <= c[0] < n[2] and 0 <= c[1] < n[1] and 0 <= c[2] < n[0] and free[c] and not out[c]:
                    out[c] = True; q.append(c)
        # 面の近く（free でない点）は 3 方向の光線が面を横切る回数の偶奇の多数決で内外を決める（細い枝・薄い貝殻も内側を持つ）
        eps = span * 1e-5
        def inside(p):
            votes = 0
            for d in (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))):
                o, k = p.copy(), 0
                while k < 64:
                    loc, _, _, _ = tree.ray_cast(o, d, span * 3)
                    if loc is None: break
                    k += 1; o = loc + d * eps
                votes += k % 2
            return votes >= 2
        sgn = np.where(out, 1.0, -1.0)
        for z, y, x in zip(*np.nonzero(~free)):
            sgn[z, y, x] = -1.0 if inside(Vector((mn[0] + x * cell, mn[1] + y * cell, mn[2] + z * cell))) else 1.0
        sd = sgn * udf
        sd = np.clip(sd, -dmax, dmax)
        vals = np.round((sd / dmax * 0.5 + 0.5) * 255).astype(np.uint8)
    vals = vals.reshape(-1)
    return dict(min=[round(float(v), 2) for v in mn], cell=round(cell, 3), n=n, dmax=round(dmax, 3), half=round(half, 2), signed=not half, d=b64(vals))

def bake(spec):
    if isinstance(spec, dict):
        sid, asset, names, tris, length, kell = spec['id'], spec['src'], spec.get('objs'), spec['tris'], spec['length'], spec['ell']
    else:
        sid, asset, oname, tris, length, kell = spec
        names = [oname]
        spec = {}
    load(asset)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and (not names or o.name in names)]
    for o in list(bpy.context.scene.objects):
        if o not in meshes and o.type == 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    # 親（空の節点）の変換を焼いてから一つにまとめる
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    select_only(meshes, meshes[0])
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1: bpy.ops.object.join()
    hi = bpy.context.view_layer.objects.active
    if spec.get('rot'):
        # 置いたときに自然な向きへ（例：立った原本のドライバーを寝かせる）。度、Blender の XYZ
        hi.rotation_mode = 'XYZ'  # glTF の取り込みは四元数の回転なので、オイラー角を効かせるため切り替える
        hi.rotation_euler = [math.radians(a) for a in spec['rot']]
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    lo = hi.copy(); lo.data = hi.data.copy(); lo.name = sid + '_lo'
    bpy.context.scene.collection.objects.link(lo)
    size = max(hi.dimensions)
    select_only([lo], lo)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=size * 2e-4)
    bpy.ops.object.mode_set(mode='OBJECT')
    have = sum(len(p.vertices) - 2 for p in lo.data.polygons)
    if have < tris * 0.45:
        # 面の少ない原本（ゲーム用の配布物）は、画像の模様を頂点色に残せるよう平らに細分してから焼く
        lv = max(1, min(4, int(math.ceil(math.log(tris / max(1, have), 4)))))
        m = lo.modifiers.new('sub', 'SUBSURF'); m.subdivision_type = 'SIMPLE'; m.levels = lv; m.render_levels = lv
        bpy.ops.object.modifier_apply(modifier='sub')
    cur = sum(len(p.vertices) - 2 for p in lo.data.polygons)
    m = lo.modifiers.new('dec', 'DECIMATE'); m.ratio = min(1.0, tris / max(1, cur)); m.use_collapse_triangulate = True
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
               pos=b64(q), col=b64(col8), idx=b64(idx.astype(np.uint16 if n < 65536 else np.uint32)), src=asset, obj=','.join(names) if names else 'all',
               srcTris=int(have), srcSize=[round(float(x), 4) for x in (mx - mn)])
    if kell:
        rng = np.random.default_rng(7)
        rec['ell'] = kmeans_ellipsoids(g.astype(np.float64), kell, rng)
    if spec and length > 0:
        rec['grid'] = dist_grid(g.astype(np.float64), idx, spec.get('cells', 26), spec.get('shell', 0) / 2)
    if length > 0:
        # 体積（原本の閉じた面から。開いた面の多い原本は目安にならない）→ 質量の目安
        import bmesh
        bm = bmesh.new(); bm.from_mesh(hi.data)
        vol = abs(bm.calc_volume())
        bm.free()
        scale_mm = length / max(hi.dimensions)
        rec['volMm3'] = round(vol * scale_mm ** 3)
        if spec.get('density'): rec['massKg'] = round(rec['volMm3'] / 1e6 * spec['density'], 4)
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
    # 横に二つ並べた全体と、高さ・奥行きの両方が画面（2:1）に収まる幅
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(mx.x - mn.x, 2 * max(mx.y - mn.y, mx.z - mn.z)) * 1.15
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
outfile = os.path.join(OUT, OUTNAME)
if os.path.exists(outfile):
    result = json.load(open(outfile, encoding='utf8'))
specs = json.load(open(EXTRA, encoding='utf8')) if EXTRA else SPECS
for spec in specs:
    sid = spec['id'] if isinstance(spec, dict) else spec[0]
    if ONLY and sid not in ONLY: continue
    result[sid] = bake(spec)
    print('BAKED', sid, result[sid]['tris'], result[sid]['verts'])
    json.dump(result, open(outfile, 'w', encoding='utf8'))
print('DONE', len(result))

