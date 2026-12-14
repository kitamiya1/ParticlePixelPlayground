"""Blender production stages for articulated specimens. Run through Blender-Agent."""
import os
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path.home() / 'Documents/Codex/MCP-Tools'))
from blender_bg_helpers import render_still

out = Path(sys.argv[-2]) if sys.argv[-2]!='--' else Path(os.environ['BLENDER_AGENT_OUT'])
tubuca = out.name not in ('swimmer','mitten','redhand','rock','mosaic','giant','box','sponge','shore','frogM','frogF','soldier')
origin = np.array([247,228,47] if tubuca else [250,250,0])
sign = np.array([-1 if tubuca else 1,-1,1])
order = slice(None,None,-1 if tubuca else 1)
scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
scene.view_settings.view_transform = 'Standard'
scene.world.color = (.23, .28, .28)
bpy.ops.object.camera_add()
camera = scene.camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 540
camera.data.clip_end = 2500
for direction, strength in [((-3,-5,6), 2.2), ((4,2,3), 1.3), ((0,-3,-4), 1)]:
    bpy.ops.object.light_add(type='SUN')
    lamp = bpy.context.object
    lamp.rotation_euler = Vector(direction).to_track_quat('Z','Y').to_euler()
    lamp.data.energy = strength


def render(stage):
    for view, direction in [('front',(0,-1,0)), ('side',(1,0,0)), ('back',(0,0,1)), ('belly',(0,0,-1))]:
        camera.location = Vector(direction)*900
        camera.rotation_euler = Vector(direction).to_track_quat('Z','Y').to_euler() if view in ('front','side') else (0 if view=='back' else 3.14159265,0,0)
        render_still(f'{stage}-{view}.png', (1080,1080), 5)


def xyz(p):
    return (p[..., [0,2,1]]-origin)*sign


def surface(name, p, t, uv, image):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(xyz(p).tolist(), [], t[:,order].tolist(), shade_flat=False)
    mesh.update()
    layer = mesh.uv_layers.new()
    coords = uv[:,order].copy()
    coords[:,:,1] = 1-coords[:,:,1]
    layer.data.foreach_set('uv', coords.astype('f').ravel())
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(image))
    mat.node_tree.links.new(tex.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.append(mat)
    ob = bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    return ob


def lighten():
    raw = np.load(out/'source.npz')
    p, t = raw['p'], raw['t']
    coords, welded = np.unique(p[:,:3],axis=0,return_inverse=True)
    ob = surface('Specimen', coords, welded.reshape(-1)[t], p[t,6:], out/'source.png')
    render('source')
    if sys.argv[-1]=='source':
        return
    if out.name=='soldier':
        # The tilted sand bed is part of the same mesh. Clip just above
        # the bed before decimating, so it cannot consume the face budget.
        bpy.data.objects.remove(ob,do_unlink=True)
        above = p[:,1]+.02*p[:,0]>-50
        t = t[above[t].all(1)]
        used,idx = np.unique(welded.reshape(-1)[t],return_inverse=True)
        ob = surface('Soldier', coords[used], idx.reshape(-1,3), p[t,6:], out/'source.png')
    mesh = ob.data
    mesh.uv_layers.remove(mesh.uv_layers.active)
    dec = ob.modifiers.new('Preserve silhouette', 'DECIMATE')
    dec.use_collapse_triangulate = True
    dec.ratio = (26400 if out.name=='soldier' else 31000) / len(t)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    pos = np.empty(len(mesh.vertices)*3, 'f')
    mesh.vertices.foreach_get('co',pos)
    faces = np.empty(len(mesh.polygons)*3,'i')
    mesh.polygons.foreach_get('vertices',faces)
    points = (pos.reshape(-1,3)*sign+origin)[:,[0,2,1]]
    np.savez(out/'light.npz', p=points.astype('f'),t=faces.reshape(-1,3)[:,order])
    print('Decimated',len(points),len(mesh.polygons))



def textured(name, data, ids):
    tile = ids[:,None,None]
    local = np.array([[1.5,1.5],[12.5,1.5],[1.5,12.5]])
    uv = (np.where(tile%2,16-local,local) +
          16*np.concatenate([(tile//2)%128,tile//256],axis=2))/2048
    return surface(name,data['p'],data['t'],uv,out/('light.webp' if name=='Light' else 'final.webp'))


def split_view():
    if (out/'split.npz').exists():
        raw = np.load(out/'split.npz')
        mesh = bpy.data.meshes.new('Anatomy')
        mesh.from_pydata(xyz(raw['p']).tolist(),[],raw['t'][:,order].tolist())
        mesh.update()
        ob = bpy.data.objects.new('Anatomy',mesh)
        scene.collection.objects.link(ob)
        for color in [(.11,.27,.34),(.95,.44,.14),(.98,.78,.37),(.28,.64,.57),(.26,.42,.71)]:
            mat = bpy.data.materials.new('Region')
            mat.use_nodes = True
            mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = (*color,1)
            mesh.materials.append(mat)
        keys = raw['labels']
        mesh.polygons.foreach_set('material_index',np.where(keys==25,0,1+(keys-26)%4).astype('i'))
        render('split')
        bpy.data.objects.remove(ob,do_unlink=True)


def rig():
    import json
    import struct
    if out.name not in ('rock','mosaic','giant'):
        low = np.load(out/'light.npz')
        ob = textured('Light', low, np.arange(len(low['t'])))
        render('light')
        bpy.data.objects.remove(ob,do_unlink=True)
    split_view()
    parts = np.load(out/'final.npz')
    ob = textured('Shell', parts, np.arange(len(parts['t'])))
    joints = parts['joints']
    palette = [(.11,.27,.34),(.95,.44,.14),(.98,.78,.37),(.28,.64,.57),(.26,.42,.71)]
    for i,color in enumerate(palette):
        mat = bpy.data.materials.new(f'Segment {i}')
        mat.use_nodes = True
        mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*color,1)
        ob.data.materials.append(mat)
    keys = joints[parts['t'][:,0]].astype(int)
    colors = np.where(keys==25,1,2+(keys-26)%4)
    ob.data.polygons.foreach_set('material_index',colors.astype('i'))
    render('parts')
    ob.data.polygons.foreach_set('material_index',np.zeros(len(keys),'i'))
    data = (out/'fiddler-rig.bin').read_bytes()
    size = struct.unpack_from('<I',data)[0]
    chains = json.loads(data[8:8+size])[1]
    centre, radius = ([247,47,228],103) if tubuca else json.loads((out/'frame.json').read_text())
    root = xyz(np.array(centre))
    arm = bpy.data.armatures.new('Specimen')
    obj = bpy.data.objects.new('Skeleton',arm)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.show_in_front = True
    arm.display_type = 'STICK'
    bpy.ops.object.mode_set(mode='EDIT')
    for key in np.unique(joints).tolist():
        bone = arm.edit_bones.new(str(key))
        if key==25:
            bone.head,bone.tail = root,root+[0,-45,0]
        else:
            i,j = divmod(key-26,4)
            row = np.array(chains[i])[:,[0,2,1]]*[1,-1,1]*(radius/.29)+root
            start,end = [(0,1),(1,2),(2,4),(5,6)][j] if i in (8,9) else (j,j+1)
            bone.head,bone.tail = row[start],row[end]
            bone.parent = arm.edit_bones[str(25 if j==0 else key-1)]
            if j and not (i in (8,9) and j==3):
                bone.use_connect = True
    bpy.ops.object.mode_set(mode='OBJECT')
    for key in np.unique(joints).tolist():
        ob.vertex_groups.new(name=str(key)).add(np.flatnonzero(joints==key).tolist(),1,'REPLACE')
    ob.modifiers.new('Rigid plates','ARMATURE').object = obj
    render('bind')
    for img in bpy.data.images:
        if img.users and img.source=='FILE':
            img.pack()
            img.filepath = '//' + Path(img.filepath).name
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(os.environ['BLENDER_AGENT_OUT'])/('Tubuca.blend' if tubuca else out.name+'.blend')),compress=True)


def repair():
    """Close scanning tunnels on the affected plates in isolation, never across joints."""
    import bmesh
    raw = np.load(out/'parts.npz')
    joints, faces = raw['joints'], raw['t']
    keys = joints[faces[:,0]]
    pos, triangles, skin = [], [], []
    for key in np.unique(joints):
        ids, f = np.unique(faces[keys==key],return_inverse=True)
        pts = raw['p'][ids]
        f = f.reshape(-1,3)
        target = round((.91 if tubuca else min(.89,31600/len(faces)))*len(f))
        if out.name=='swimmer' and key==57:
            # The left swimming blade is torn through at its thin distal edge.
            # Close this paddle only using the outer envelope of its own scan.
            bm = bmesh.new()
            for co in pts:
                bm.verts.new(co)
            bmesh.ops.convex_hull(bm,input=list(bm.verts))
            bmesh.ops.triangulate(bm,faces=list(bm.faces))
            bm.verts.index_update()
            hull = np.array([[v.index for v in face.verts] for face in bm.faces])
            used,local = np.unique(hull,return_inverse=True)
            pts,f = pts[used],local.reshape(-1,3)
            ids = used
            bm.free()
        if len(ids)-len(f)//2!=2 or (not tubuca and len(faces)>32768):
            # S3 left palm carries a thin spur across the photographed tooth seam.
            sizes = [1.15,1.6,2.1,2.6,3.2,4.0,4.8,5.5,6.2]
            if out.name=='box' and key in (25,60,64):
                sizes = [1.15,1.6,2.1,2.6,3.2,3.6,4.0,4.4,4.8,5.1,5.5,5.9,6.2,6.6,7.2,8.0]
            if out.name=='redhand' and key==64:
                sizes = sizes[3:]
            for voxel in sizes:
                mesh = bpy.data.meshes.new(str(key))
                mesh.from_pydata(pts.tolist(),[],f.tolist())
                mesh.update()
                ob = bpy.data.objects.new(str(key),mesh)
                scene.collection.objects.link(ob)
                bpy.context.view_layer.objects.active = ob
                mesh.remesh_voxel_size = voxel
                mesh.use_remesh_preserve_volume = True
                bpy.ops.object.voxel_remesh()
                bm = bmesh.new()
                bm.from_mesh(mesh)
                islands = []
                for v in bm.verts:
                    if v.tag:
                        continue
                    island = [v]
                    v.tag = True
                    for a in island:
                        for edge in a.link_edges:
                            b = edge.other_vert(a)
                            if not b.tag:
                                b.tag = True
                                island.append(b)
                    islands.append(island)
                main = max(islands,key=len)
                for island in islands:
                    if island is not main:
                        bmesh.ops.delete(bm,geom=island,context='VERTS')
                chi = len(bm.verts)-len(bm.edges)+len(bm.faces)
                bm.to_mesh(mesh)
                bm.free()
                if chi==2 or voxel==sizes[-1]:
                    break
                bpy.data.objects.remove(ob,do_unlink=True)
            smooth = ob.modifiers.new('Subpixel surface','SMOOTH')
            smooth.iterations = 2
            smooth.factor = .55
            bpy.ops.object.modifier_apply(modifier=smooth.name)
            dec = ob.modifiers.new('Plate','DECIMATE')
            dec.use_collapse_triangulate = True
            dec.ratio = min(1,target/sum(len(poly.vertices)-2 for poly in mesh.polygons))
            bpy.ops.object.modifier_apply(modifier=dec.name)
            pts = np.array([v.co[:] for v in mesh.vertices])
            mesh.calc_loop_triangles()
            f = np.array([poly.vertices[:] for poly in mesh.loop_triangles])
            print('plate', key, voxel, len(pts)-len(f)//2, len(f))
            bpy.data.objects.remove(ob,do_unlink=True)
        triangles.extend(f+len(pos))
        pos.extend(pts)
        skin.extend([key]*len(pts))
    print('Repaired',len(pos),len(triangles))
    np.savez(out/'repaired.npz',p=pos,t=triangles,joints=skin)


{'split':split_view, 'source':lighten, 'lighten':lighten, 'repair':repair, 'rig':rig}[sys.argv[-1]]()
