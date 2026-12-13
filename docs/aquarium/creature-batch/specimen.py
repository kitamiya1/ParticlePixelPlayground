# ffish 標本（Objaverse 版 glb）を、比較ページ・標本室用に軽くする。
# 引数: 入力glb 出力glb 目標三角形 テクスチャ長辺 回転(度 "rx,ry,rz" PCA後に足す) 出力PNGの接頭辞
import bpy, bmesh, sys, json, math
from mathutils import Matrix, Vector
import numpy as np

a = sys.argv[sys.argv.index('--') + 1:]
src, dst, target, texmax = a[0], a[1], int(a[2]), int(a[3])
extra = [math.radians(float(v)) for v in a[4].split(',')]
png = a[5]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
# 校正用の立方体（Material.001）を除く
for o in list(meshes):
    if any(s.material and s.material.name.startswith('Material.001') for s in o.material_slots):
        bpy.data.objects.remove(o, do_unlink=True)
        meshes.remove(o)
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.context.scene.objects):
    if o != ob:
        bpy.data.objects.remove(o, do_unlink=True)

# 主軸：最長 → Z（前後）、最短 → Y（上下）
v = np.array([p.co[:] for p in ob.data.vertices])
c = v.mean(0)
w, e = np.linalg.eigh(np.cov((v - c).T))
# Blender は Z 上。書き出しで glTF の (x, y, z) = Blender の (x, z, -y) になるので、最長 → -Y、最短 → Z
ln, md, sm = e[:, 2], e[:, 1], e[:, 0]
if np.dot(np.cross(md, -ln), sm) < 0: sm = -sm
R = np.stack([md, -ln, sm])
M = Matrix([[*R[0], 0], [*R[1], 0], [*R[2], 0], [0, 0, 0, 1]]) @ Matrix.Translation(Vector(-c))
# 追加の回転は glTF の軸で（x=幅・y=上・z=前）→ Blender の X・Z・-Y
M = Matrix.Rotation(-extra[2], 4, 'Y') @ Matrix.Rotation(extra[1], 4, 'Z') @ Matrix.Rotation(extra[0], 4, 'X') @ M
ob.data.transform(M)
ob.data.update()

# 標本は三角形ごとに頂点が分かれている（UV ごとに分割された書き出し）。位置で結合してから減らす（UV は角ごとに残る）
bm = bmesh.new(); bm.from_mesh(ob.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=max(size0 for size0 in (np.ptp(v, 0).max(),)) * 2e-5)
bm.to_mesh(ob.data); bm.free(); ob.data.update()
tris0 = sum(len(p.vertices) - 2 for p in ob.data.polygons)
hi_ob = ob
lo_ob = ob.copy(); lo_ob.data = ob.data.copy(); bpy.context.scene.collection.objects.link(lo_ob)
bpy.ops.object.select_all(action='DESELECT')
lo_ob.select_set(True); bpy.context.view_layer.objects.active = lo_ob
dec = lo_ob.modifiers.new('dec', 'DECIMATE')
dec.ratio = min(1.0, target / tris0)
bpy.ops.object.modifier_apply(modifier='dec')
bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.shade_smooth()
tris1 = sum(len(p.vertices) - 2 for p in lo_ob.data.polygons)
# 新しい UV（島ごと）を作り、高精細の色を焼き付ける
while len(lo_ob.data.uv_layers) > 0:
    lo_ob.data.uv_layers.remove(lo_ob.data.uv_layers[0])
lo_ob.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
bpy.ops.object.mode_set(mode='OBJECT')
img = bpy.data.images.new('specimen_color', texmax, texmax, alpha=False)
mat = bpy.data.materials.new('specimen'); mat.use_nodes = True
nt = mat.node_tree; bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img
bsdf.inputs['Roughness'].default_value = 0.55; bsdf.inputs['Metallic'].default_value = 0.0
lo_ob.data.materials.clear(); lo_ob.data.materials.append(mat)
nt.nodes.active = tn
scn0 = bpy.context.scene
scn0.render.engine = 'CYCLES'
scn0.cycles.samples = 4
scn0.render.bake.use_selected_to_active = True
scn0.render.bake.cage_extrusion = max(size0 for size0 in (np.ptp(v, 0).max(),)) * 0.01
scn0.render.bake.max_ray_distance = max(size0 for size0 in (np.ptp(v, 0).max(),)) * 0.03
scn0.render.bake.margin = 6
bpy.ops.object.select_all(action='DESELECT')
hi_ob.select_set(True); lo_ob.select_set(True); bpy.context.view_layer.objects.active = lo_ob
print('BAKEDBG', hi_ob.name, [m.name for m in hi_ob.data.materials], lo_ob.name, [m.name for m in lo_ob.data.materials], [o.name for o in bpy.context.selected_objects], bpy.context.view_layer.objects.active.name, [ (sl.link, sl.material.name if sl.material else None) for sl in lo_ob.material_slots])
print('BAKERET', bpy.ops.object.bake(type='EMIT'), scn0.render.engine, hi_ob.hide_render, len(hi_ob.data.uv_layers), [n.type for n in hi_ob.data.materials[0].node_tree.nodes])
img.filepath_raw = png + '_bake.png'; img.file_format = 'PNG'; img.save()
import numpy as _np; _px = _np.array(img.pixels[:]); print('BAKEMEAN', _px.reshape(-1,4)[:, :3].mean(0).tolist())
img.pack()
nt.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
bpy.data.objects.remove(hi_ob, do_unlink=True)
ob = lo_ob
for im in list(bpy.data.images):
    if im != img: bpy.data.images.remove(im)

# 底を y=0、前後の中央を 0
v = np.array([p.co[:] for p in ob.data.vertices])
lo, hi = v.min(0), v.max(0)
ob.data.transform(Matrix.Translation(Vector((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))))
d = (hi - lo).tolist()
size = [d[0], d[2], d[1]]  # glTF の 幅・高さ・前後

texs = [list(img.size)]
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=86, export_apply=True, export_yup=True, export_materials='EXPORT', export_extras=False)

# 確認用の画像（横・上・前）
scn = bpy.context.scene
try:
    scn.render.engine = 'BLENDER_EEVEE_NEXT'
except TypeError:
    scn.render.engine = 'BLENDER_EEVEE'
scn.render.resolution_x, scn.render.resolution_y = 640, 400
world = bpy.data.worlds.new('w'); world.color = (0.5, 0.55, 0.6); scn.world = world
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
sun.data.energy = 4; sun.rotation_euler = (0.6, 0.2, 0.4)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
cam.data.type = 'ORTHO'
L = max(size) * 1.25
cam.data.ortho_scale = L
cy = size[1] / 2
# Blender の座標（Z 上）。glTF の +Y 上・+Z 前 → Blender の +Z 上・-Y 前
for name, loc, rot in [('side', (L, 0, cy), (math.pi / 2, 0, math.pi / 2)), ('top', (0, 0, L + size[1]), (0, 0, 0)), ('front', (0, -L, cy), (math.pi / 2, 0, 0))]:
    cam.location = loc; cam.rotation_euler = rot
    scn.render.filepath = f'{png}_{name}.png'
    bpy.ops.render.render(write_still=True)
print('SPECIMEN', json.dumps({'tris0': tris0, 'tris': tris1, 'size': size, 'tex': texs}))
