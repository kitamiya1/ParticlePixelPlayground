"""python bake_household.py <freegame3d download directory>, from the repository root."""
import hashlib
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

# Original UV islands have solid base colours. Sample just inside each face
# to avoid neighbouring atlas islands, retaining the baked occlusion.
def bake(kit,prefix,center,checksum):
    name='room-'+kit+'-kit'
    path=pathlib.Path(sys.argv[1])/name/(name+'.glb')
    assert hashlib.sha256(path.read_bytes()).hexdigest()==checksum
    doc,view,attr=read(path)
    def texture(t):
        image=doc['textures'][t['index']]['source']
        return Image.open(io.BytesIO(view(doc['images'][image]['bufferView']))).convert('RGB')
    out=bytearray()
    verts=faces=0
    for node in doc['nodes']:
        if not node['name'].startswith(prefix+'_'): continue
        assert not any(k in node for k in ('rotation','scale','matrix'))
        part=node['name'][4:].encode('ascii')
        prim,=doc['meshes'][node['mesh']]['primitives']
        if not out:
            material=doc['materials'][prim['material']]
            color=texture(material['pbrMetallicRoughness']['baseColorTexture'])
            orm=texture(material['occlusionTexture'])
        assert material==doc['materials'][prim['material']]
        a=prim['attributes']
        pos=(attr(a['POSITION'])+node.get('translation',[0,0,0]))*1000-[center,0,0]
        normal=attr(a['NORMAL'])
        uv=attr(a['TEXCOORD_0'])
        index=attr(prim['indices']).reshape(-1,3)
        samples=np.zeros((len(pos),3))
        counts=np.zeros((len(pos),1))
        for tri in index:
            mid=uv[tri].mean(axis=0)
            for i in tri:
                u,v=.94*uv[i]+.06*mid
                def pixel(image):
                    return image.getpixel((int(u*image.width),int(v*image.height)))
                samples[i]+=np.array(pixel(color))*(.35+.65*pixel(orm)[0]/255)
                counts[i]+=1
        assert counts.min()>0
        out+=struct.pack('<BHH',len(part),len(pos),index.size)+part
        for p,n,c in zip(pos,normal,samples/counts):
            out+=struct.pack('<3h3b3B',*np.rint(p*10).astype(int),*np.rint(n*127).astype(int),*np.rint(c).astype(int))
        out+=index.astype('<u2').tobytes()
        verts+=len(pos)
        faces+=len(index)
    print(prefix,verts,faces,len(out))
    pathlib.Path('src/aquarium',prefix+'.bin').write_bytes(out)


bake('open-shelf','OSV',-2652.5,'c359f89bdd6b75e09a6db9c093ad41df4a604f64b835b0ee4ea8627876b075d6')
bake('cupboard','CBW',700,'fe307dd0851b3f6f5a8ffa902059cd20b57775a3c45d2aa2bd02a18106ff4b42')
