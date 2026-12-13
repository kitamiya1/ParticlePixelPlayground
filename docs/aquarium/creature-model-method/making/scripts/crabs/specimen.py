import io
import json
import struct
import subprocess
from landmarks import specimens, mirror
from pathlib import Path

import numpy as np
from PIL import Image


def read(path):
    data = path.read_bytes()
    end = 20 + struct.unpack_from('<I', data, 12)[0]
    g = json.loads(data[20:end])
    binary = memoryview(data)[end + 8:]

    def view(i):
        v = g['bufferViews'][i]
        start = v.get('byteOffset', 0)
        return binary[start:start + v['byteLength']]

    def array(i):
        a = g['accessors'][i]
        n = {'SCALAR': 1, 'VEC3': 3, 'VEC2': 2}[a['type']]
        dtype = {5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]
        return np.frombuffer(view(a['bufferView']), dtype, a['count']*n, a.get('byteOffset', 0)).reshape(-1,n)

    matrix = np.array(g['nodes'][5]['matrix']).reshape(4,4)[:3,:3]
    groups = []
    for material in range(1,len(g['materials'])):
        parts, faces, offset = [], [], 0
        for mesh in g['meshes']:
            p = mesh['primitives'][0]
            if p['material'] != material:
                continue
            pos, normal, uv = [array(p['attributes'][name]) for name in ('POSITION','NORMAL','TEXCOORD_0')]
            parts.append(np.column_stack([pos @ matrix, normal @ matrix, uv]).astype('f'))
            faces.append(array(p['indices']).reshape(-1,3).astype('uint32') + offset)
            offset += len(pos)
        tex = g['materials'][material]['pbrMetallicRoughness']['baseColorTexture']['index']
        image = Image.open(io.BytesIO(view(g['images'][g['textures'][tex]['source']]['bufferView'])))
        groups.append((np.vstack(parts), np.vstack(faces), image))
    return groups


pitch = dict(box=0, fiddler=.26, mitten=-.13, shore=0, sponge=.64, swimmer=.32)


def align(groups, name):
    a = pitch[name]
    c, s = np.cos(a), np.sin(a)
    rot = np.array([[1,0,0],[0,c,s],[0,-s,c]])
    for p, _, _ in groups:
        p[:,:3] = p[:,:3] @ rot
        p[:,3:6] = p[:,3:6] @ rot
    xyz = np.vstack([p[:,:3] for p,_,_ in groups])
    center = (xyz.min(0)+xyz.max(0))/2
    for p, _, _ in groups:
        p[:,:3] = (p[:,:3]-center)*(480/np.ptp(xyz,axis=0).max()) + [250,0,250]


def simplify(groups, script):
    vertices, triangles, offset = [], [], 0
    atlas = Image.new('RGB', (1024 if len(groups)==1 else 2048, 1024 if len(groups)<=2 else 2048))
    for i,(p,t,image) in enumerate(groups):
        assert image.size == (1024,1024)
        tile = np.array([i%2,i//2])*1024
        atlas.paste(image,tuple(tile))
        # GLBは材質ごとにUVの整数部が違う。各画像内で繰り返してからまとめる。
        p[:,6:] = ((p[:,6:] % 1)*1024 + tile)/atlas.size
        vertices.append(p)
        triangles.append(t + offset)
        offset += len(p)
    p, t = np.vstack(vertices), np.vstack(triangles)
    data = struct.pack('<4I',len(p),len(t),*atlas.size) + p.tobytes() + t.astype('<u4').tobytes() + atlas.tobytes()
    buf = subprocess.check_output(['node',str(script)],input=data)
    size = 2048*2048*3
    used, faces = np.unique(np.frombuffer(buf[:-size],'<u4'),return_inverse=True)
    return p[used], faces.reshape(-1,3), Image.frombytes('RGB',(2048,2048),buf[-size:])


def components(welded, t, label):
    # 頂点共有で連結する三角形を部位ごとにまとめる。
    from collections import defaultdict
    incidence=defaultdict(list)
    for f,tri in enumerate(welded[t]):
        for v in tri:
            incidence[v].append(f)
    seen=set()
    for f in range(len(t)):
        if f in seen:
            continue
        group=[f]
        seen.add(f)
        adjacent=set()
        for g in group:
            for v in welded[t[g]]:
                for j in incidence[v]:
                    if label[j]!=label[f]:
                        adjacent.add(j)
                    elif j not in seen:
                        seen.add(j)
                        group.append(j)
        yield label[f],group,list(adjacent)


def distances(points, chain):
    costs = []
    for a,b in zip(chain,chain[1:]):
        v = b[:3]-a[:3]
        rel = points-a[:3]
        t = np.clip((rel*v).sum(1)/(v@v),0,1)
        radius = a[3]+t*(b[3]-a[3])
        costs.append(np.linalg.norm(rel-t[:,None]*v,axis=1)-radius)
    return np.array(costs)


def bind(name, p, t, dest):
    shell, right, left, arms, eyes = specimens[name]
    center = np.array(shell[:3])
    radius = np.array(shell[3:])
    chains = [np.array(row,dtype=float) for row in right+left+arms+eyes]
    xyz = p[:,:3].astype(float)
    # 各節の中心線と甲の包絡面への距離。指は別の枝。
    costs = [(np.linalg.norm((xyz-center)/radius,axis=1)-1)*radius.min()]
    segments = []
    for i,chain in enumerate(chains):
        if not len(chain):
            costs.append(np.full(len(p),1e4))
            segments.append(None)
            continue
        d = distances(xyz, chain)
        if i in (8,9):
            d = np.array([d[0],d[1],np.minimum(d[2],d[3]),d[5]])
        costs.append(d.min(0))
        segments.append(d)
    scores = np.array(costs)
    x,y,z = xyz.T
    if name=='box':
        scores[0] = np.where((z>270)&(y<.58*(z-260)+7),100,scores[0])
        scores[1:9,y>-27] = 200
    if name=='swimmer':
        scores[0,(abs(x-250)>140)&(y<64)] += 40
    if name=='fiddler':
        scores[0,(y>96)&(z>270)] += 24
    # 同一の三角形に異なる欠損マスクを割り当てない。島の継ぎ目も位置で溶接。
    _, welded = np.unique(xyz,axis=0,return_inverse=True)
    label = scores[:,t].mean(axis=2).argmin(0)
    for _ in range(4):
        votes = np.zeros((welded.max()+1,len(scores)))
        np.add.at(votes,(welded[t].ravel(),label.repeat(3)),1)
        votes /= np.maximum(1,votes.sum(1,keepdims=True))
        label = (scores[:,t].mean(axis=2).T-18*votes[welded[t]].mean(1)).argmin(1)
    # 癒着を切ると別の脚の一部だけが付いてくる場合がある。隣接面の多数側へ戻す。
    islands = sorted(components(welded,t,label),key=lambda item:-len(item[1]))
    found = set()
    for part,group,neighbors in islands:
        if part in found and neighbors and (len(group)<70 or name!='box'):
            label[group] = np.bincount(label[neighbors]).argmax()
        found.add(part)
    # 甲幅を共通の0.58に揃える。シオマネキは原本の左大鋏を全身ごと鏡映する。
    flip = name=='fiddler'
    unit = .29/radius[0]
    axis = np.array([-1 if flip else 1,1,1])
    def convert(points):
        return ((points-center)*axis*unit).round(6)
    original = np.arange(len(t))
    if name=='shore':
        # 標本で欠けた左第2歩脚のみ反対側の同じ列を使う。
        src = label==2
        copy = p.copy()
        copy[:,0] = 2*center[0]-copy[:,0]
        copy[:,3] *= -1
        p = np.vstack([p,copy])
        original = np.r_[original,original[src]]
        t = np.vstack([t,t[src]+len(xyz)])
        chains[5] = np.array(mirror(chains[1],center[0]))
        segments[5] = segments[1]
        label = np.r_[label,np.full(src.sum(),6)]
    # 末端の測定目印を同じ指節上の実頂点にスナップする。
    for i,line in enumerate(chains[:8]):
        ids = np.unique(t[label==i+1])
        close = p[ids,:3]
        axis_end = line[-1,:3]-line[-2,:3]
        along = (close-line[-2,:3])@axis_end/np.linalg.norm(axis_end)
        near = np.linalg.norm(close-line[-1,:3],axis=1)
        tip = segments[i][:,ids%len(xyz)].argmin(0)==3
        if tip.any():
            line[-1,:3] = close[tip][np.argmax((along-.45*near)[tip])]
    order = [4,5,6,7,0,1,2,3,9,8,11,10] if flip else list(range(len(chains)))
    meta = [convert(chains[i][:,:3]).tolist() for i in order]
    # 重複UVは実行時に面ごと展開する。関節は最大2本の線形ブレンド。
    vertices, faces, patches, base = [], [], [], 0
    for part,i in enumerate([-1]+order):
        mask = label==i+1
        ids,indices = np.unique(t[mask],return_inverse=True)
        assert len(ids), (name,i)
        weights = np.zeros((len(ids),3),dtype='u1')
        if part:
            d = segments[i][:,ids%len(xyz)]
            top = np.argsort(d,axis=0)
            a,b = top[0],top[min(1,len(top)-1)]
            start = 26+4*(part-1)
            weights[:,0] = start+a
            weights[:,1] = start+b
            gap = d[b,np.arange(len(ids))]-d[a,np.arange(len(ids))]
            weights[:,2] = np.where(abs(a-b)==1,127*np.clip(1-gap/(radius[0]*.09),0,1),0)
            if i<8:
                # 接地点には前節の回転を混ぜない。
                near = np.linalg.norm(p[ids,:3]-chains[i][-1,:3],axis=1)
                weights[near<3,2] = 0
        else:
            weights[:,0:2] = 25
        pos = np.rint(convert(p[ids,:3])*16000).astype('<i2')
        normals = np.rint(p[ids,3:6]*axis*127).astype('i1')
        vertices.append(np.column_stack([pos.view('u1'),normals.view('u1'),weights]))
        local = indices.reshape(-1,3)
        faces.append(np.column_stack([local+base,original[mask]]))
        base += len(ids)
        # 甲と脚を分離した切り口を、同じ写真・スキンのまま節の中心線まで折り込む。
        _, seam = np.unique(p[ids,:3],axis=0,return_inverse=True)
        edges = np.vstack([local[:,[j,(j+1)%3]] for j in range(3)])
        _, first, counts = np.unique(np.sort(seam[edges],axis=1),axis=0,return_index=True,return_counts=True)
        cuts = first[counts==1]
        edge = edges[cuts]
        if len(edge):
            edge_ids, edge_idx = np.unique(edge,return_inverse=True)
            boundary = p[ids[edge_ids],:3]
            if part:
                line = chains[i][:,:3]
                start_idx = a[edge_ids].copy()
                if i in (8,9):
                    start_idx[start_idx==3] = 5
                root = line[start_idx]
                vec = line[start_idx+1]-root
                alpha = np.clip(((boundary-root)*vec).sum(1)/(vec*vec).sum(1),0,1)
                inner = root + vec*alpha[:,None]
            else:
                inner = center + (boundary-center)*.76
            cap = vertices[-1][edge_ids].copy()
            cap[:,:6] = np.rint(convert(inner)*16000).astype('<i2').view('u1')
            vertices.append(cap)
            uv = original[mask][cuts%len(local)]
            u,v = (edge+base-len(ids)).T
            h,k = (edge_idx.reshape(-1,2)+base).T
            patches.extend([np.column_stack([v,u,h,uv]),np.column_stack([v,h,k,uv])])
            base += len(edge_ids)
        # 癒着で見えなかった関節の裏面を、標本の中心線・半径に沿って補う。
        # 指の間には張らない。外側は元の面がそのまま覆う。
        walking_rows = {'sponge':2,'swimmer':3}.get(name,4)
        if 1 <= part <= 8 and i%4 < walking_rows:
            chain = chains[i]
            last = 4
            ring, tube, skin = [], [], []
            for j in range(last):
                origin, end = chain[j], chain[j+1]
                direction = end[:3]-origin[:3]
                direction /= np.linalg.norm(direction)
                tangent = np.cross(direction, np.eye(3)[np.argmin(abs(direction))])
                tangent /= np.linalg.norm(tangent)
                bi = np.cross(direction,tangent)
                # 各節の両端を少しだけ重ね、同節の原写真を割り当てる。
                mid = (origin[:3]+end[:3])/2
                face = np.linalg.norm(p[t[mask],:3].mean(axis=1)-mid,axis=1).argmin()
                tile = original[mask][face]
                for k,pt in enumerate((origin,end)):
                    r = pt[3]*(.58 if name=='box' else .45)
                    for h in range(8):
                        angle = h*np.pi/4
                        normal = tangent*np.cos(angle)+bi*np.sin(angle)
                        pos = pt[:3]+r*normal
                        if j!=last-1 or k==0:
                            pos += direction*((k-.5)*.62*r)
                        ring.append((pos,normal))
                        skin.append([start+j,start+j,0])
                        if k==0:
                            u,v = base+16*j+h,base+16*j+(h+1)%8
                            tube.extend([[u,v,u+8,tile],[u+8,v,v+8,tile]])
            pos, normals = np.array(ring).transpose(1,0,2)
            vertices.append(np.column_stack([np.rint(convert(pos)*16000).astype('<i2').view('u1'),
                np.rint(normals*axis*127).astype('i1').view('u1'),np.array(skin,dtype='u1')]))
            patches.append(np.array(tube))
            base += len(ring)
    # 切り口や補完した裏面を隠せるよう、標本の面を先頭に並べる。
    assert base < 65536
    header = json.dumps([len(t),meta],separators=(',',':')).encode()
    header += b' ' * (-len(header)%4)
    dest.write_bytes(struct.pack('<II',len(header),base)+header+b''.join([np.vstack(vertices).tobytes(), np.vstack(faces+patches).astype('<u2').tobytes()]))
    return label


if __name__ == '__main__':
    import sys
    folder = Path(sys.argv[1])
    out = Path('src/aquarium/crabLab/specimens')
    out.mkdir(exist_ok=True)
    for name in sys.argv[2:] or specimens:
        groups = read(folder/(name+'.glb'))
        align(groups,name)
        p,t,im = simplify(groups,Path(__file__).with_name('simplify.mjs'))
        bind(name,p,t,out/(name+'.bin'))
        im.save(out/(name+'.webp'),quality=92,method=4)
        print(name,len(t))
