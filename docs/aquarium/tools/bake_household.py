"""No arguments: bake the selected pieces from home/kits.json. Legacy pair:
python bake_household.py <freegame3d download directory>, from the repository root.
Kits marked "glb": false keep the original outside the repository (large textures): download them with
npx -y freegame3d@1 download model/<kit> --out <dir> --format glb, then set KIT_SRC=<dir>.
BAKE_ONLY=<kit>,<kit> bakes just those kits. A piece key is a node prefix (KBF_*) or a whole node name (FR_Apple);
its value is the x offset in mm or [x, y, z] (bottom centre) to subtract."""
import hashlib, os
import json, struct, io, pathlib, sys
import numpy as np
from PIL import Image
def read(path):
    data=path.read_bytes()
    n=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+n])
    def view(i):
        v=doc['bufferViews'][i]
        start=28+n+v.get('byteOffset',0)
        return data[start:start+v['byteLength']]
    def attr(i):
        a=doc['accessors'][i]
        return np.frombuffer(view(a['bufferView']),{5123:'<u2',5125:'<u4',5126:'<f4',5121:'u1'}[a['componentType']],offset=a.get('byteOffset',0)).reshape(a['count'],-1)
    return doc,view,attr

# Large flat faces need intermediate UV samples for patterned textiles and wood.
# Split long edges in texture-bearing panels only, keeping every original face.
def subdivide(pos,normal,uv,index):
    points=list(np.hstack([pos,normal,uv]))
    faces=[]
    midpoints={}
    def split(i,j):
        edge=(min(i,j),max(i,j))
        if edge not in midpoints:
            midpoints[edge]=len(points)
            points.append((points[i]+points[j])*.5)
        return midpoints[edge]
    def face(i,j,k):
        a,b,c=(points[t][:3] for t in (i,j,k))
        if np.linalg.norm(np.cross(b-a,c-a))>4200:
            u,v,w=split(i,j),split(j,k),split(k,i)
            face(i,u,w)
            face(u,j,v)
            face(w,v,k)
            face(u,v,w)
        else:
            faces.append((i,j,k))
    for tri in index:
        face(*tri)
    vertices=np.array(points)
    return vertices[:,:3],vertices[:,3:6],vertices[:,6:],np.array(faces)

# Sample just inside each face
# to avoid neighbouring atlas islands, retaining the baked occlusion.
def bake(kit,prefix,center,checksum,root=None,src=None):
    name=kit if root else 'room-'+kit+'-kit'
    path=(src or root or pathlib.Path(sys.argv[1]))/name/(name+'.glb')
    assert hashlib.sha256(path.read_bytes()).hexdigest()==checksum
    doc,view,attr=read(path)
    images={}
    def texture(t):
        image=doc['textures'][t['index']]['source']
        if image not in images:
            images[image]=Image.open(io.BytesIO(view(doc['images'][image]['bufferView']))).convert('RGB')
        return images[image]
    out=bytearray()
    verts=faces=0
    for node in doc['nodes']:
        if node['name']!=prefix and not node['name'].startswith(prefix+'_'): continue
        assert not any(k in node for k in ('rotation','scale','matrix'))
        part=(node['name'][len(prefix)+1:] or 'Body').encode('utf8')
        for prim in doc['meshes'][node['mesh']]['primitives']:
            mat=doc['materials'][prim['material']]
            pbr=mat['pbrMetallicRoughness']
            color=texture(pbr['baseColorTexture']) if 'baseColorTexture' in pbr else None
            orm=texture(mat['occlusionTexture']) if 'occlusionTexture' in mat else None
            flat=np.array(pbr.get('baseColorFactor',[1,1,1])[:3])**(1/2.2)*255
            a=prim['attributes']
            pos=(attr(a['POSITION'])+node.get('translation',[0,0,0]))*1000-(center if isinstance(center,list) else [center,0,0])
            normal=attr(a['NORMAL'])
            uv=attr(a['TEXCOORD_0'])
            index=attr(prim['indices']).reshape(-1,3)
            if prefix in ('RGR','RGC','LT','DT4','FTL','FTF','NC'):
                pos,normal,uv,index=subdivide(pos,normal,uv,index)
            samples=np.zeros((len(pos),3))
            counts=np.zeros((len(pos),1))
            for tri in index:
                mid=uv[tri].mean(axis=0)
                for i in tri:
                    u,v=.94*uv[i]+.06*mid
                    def pixel(image):
                        return image.getpixel((int(np.clip(u*image.width,0,image.width-1)),int(np.clip(v*image.height,0,image.height-1))))
                    samples[i]+=np.array(pixel(color) if color else flat)*(.35+.65*pixel(orm)[0]/255 if orm else 1)
                    counts[i]+=1
            assert len(part)<256 and max(len(pos),index.size)<65536
            assert counts.min()>0 and np.max(np.abs(pos))<3276.7
            out+=struct.pack('<BHH',len(part),len(pos),index.size)+part
            for p,n,c in zip(pos,normal,samples/counts):
                out+=struct.pack('<3h3b3B',*np.rint(p*10).astype(int),*np.rint(n*127).astype(int),*np.rint(c).astype(int))
            out+=index.astype('<u2').tobytes()
            verts+=len(pos)
            faces+=len(index)
    assert verts and faces, prefix
    print(prefix,verts,faces,len(out))
    ((root or pathlib.Path('src/aquarium'))/(prefix+'.bin')).write_bytes(out)


def series():
    root=pathlib.Path('src/aquarium/home')
    only=[k for k in os.environ.get('BAKE_ONLY','').split(',') if k]
    for name, kit in json.loads((root/'kits.json').read_text()).items():
        if only and name not in only: continue
        src=pathlib.Path(os.environ['KIT_SRC']) if kit.get('glb') is False else None
        for prefix, center in kit['pieces'].items():
            bake(name,prefix,center,kit['sha256'],root,src)

if __name__=='__main__':
    if len(sys.argv)==1:
        series()
    else:
        bake('open-shelf','OSV',-2652.5,'c359f89bdd6b75e09a6db9c093ad41df4a604f64b835b0ee4ea8627876b075d6')
        bake('cupboard','CBW',700,'fe307dd0851b3f6f5a8ffa902059cd20b57775a3c45d2aa2bd02a18106ff4b42')
