"""Recover the S3 ventral photograph and triangle patch before the face/arm recut."""
from io import BytesIO
from pathlib import Path
import struct
import subprocess

import numpy as np
from PIL import Image

folder = Path('src/aquarium/crabLab/review/redhand')


def previous(name):
    return subprocess.check_output(['git','show','fae6d48:'+(folder/name).as_posix()])


def body(raw):
    size,n = struct.unpack_from('<II',raw)
    vertices = np.frombuffer(raw,'u1',n*12,8+size).reshape(n,12)
    faces = np.frombuffer(raw,'<u2',offset=8+size+n*12).reshape(-1,4)
    faces = faces[vertices[faces[:,0],9]==25]
    xyz = vertices[:,:6].copy().view('<i2')
    keys = {tuple(sorted(map(tuple,xyz[row[:3]]))):i for i,row in enumerate(faces)}
    assert len(keys)==len(faces)
    return vertices,faces,keys


def extract():
    vertices,faces,old = body(previous('rig.bin'))
    current = (folder/'rig.bin').read_bytes()
    _,_,new = body(current)
    # Each connected retriangulation must be taken in its entirety from one
    # version. Unchanged edges are the only safe places for a watertight join.
    edges = {}
    for tri in old.keys() ^ new.keys():
        for k in range(3):
            edges.setdefault(tuple(sorted((tri[k-1],tri[k]))),[]).append(tri)
    pending = set(old)|set(new)
    before,after = [],[]
    while pending:
        stack = [pending.pop()]
        group = []
        while stack:
            tri = stack.pop()
            group.append(tri)
            if tri in old and tri in new:
                continue
            for k in range(3):
                for other in edges[tuple(sorted((tri[k-1],tri[k])))]:
                    if other in pending:
                        pending.remove(other)
                        stack.append(other)
        p = np.array(group,dtype=float).reshape(-1,3)*98/(.29*16000)+[248,22,255]
        x,y,z = p.T
        if max(y)<-6 and min(z)>179 and max(z)<307 and max(abs(x-247))<76:
            before.extend(old[t] for t in group if t in old)
            after.extend(new[t] for t in group if t in new)
    def boundary(keys,indices):
        rim = set()
        for tri,i in keys.items():
            if i in indices:
                for k in range(3):
                    rim.symmetric_difference_update([tuple(sorted((tri[k-1],tri[k])))])
        return rim
    assert boundary(old,set(before))==boundary(new,set(after))
    patch = faces[sorted(before)]
    pixels = np.array(Image.open(BytesIO(previous('rig.webp'))))
    atlas = np.zeros((16*((len(patch)+63)//64),512,3),'u1')
    y,x = np.indices((16,16))
    for dst,src in enumerate(patch[:,3].astype(int)):
        mask = x+y<16-dst%2
        u,v = x[mask],y[mask]
        def tile(t,w):
            return (t//(2*w))*16+(15-v if t%2 else v), (t//2%w)*16+(15-u if t%2 else u)
        atlas[tile(dst,32)] = pixels[tile(src,128)]
    Image.fromarray(atlas).save(folder/'brood.webp',lossless=True)
    record = struct.pack('<III',len(after),len(before),len(current))
    record += np.array(sorted(after),'<u2').tobytes()
    record += vertices[patch[:,:3],:9].tobytes()
    (folder/'brood.bin').write_bytes(record)
    print('S3 before',len(before),'current',len(after),'reconnected boundary',len(boundary(old,set(before))))


if __name__=='__main__':
    extract()
