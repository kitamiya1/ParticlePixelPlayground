"""Additional Objaverse specimens. Species-specific measurements in measured_parts.py."""
import hashlib
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from specimen import read, align, pitch
from fiddler_source import bake

hashes = {
    'soldier1': '399cb27b00754fd7b8438c6fcafcfb1fb4b1b0b905010d8d928448a768e3fdc8',
    'box': '42146bc1d29264b80d473598c6bf2ab010d36bd6eb65fcc223f826dcb0049ffd',
    'sponge': '5c3901a7aee76f9df68b4f7f1e7918595075a09465eb3b052d54274571d7fab7',
    'shore': 'bb8bcc4c48e166da571d2494d6854403d4fd1243edf9e13c15f5ed1bb02547b1',
    'swimmer': 'b8972499b63a8a370e36a3751c505d762298b8edf431b6e960e55ec6ebbbe5cd',
    'mitten': '01888cfd19c751ba09724d2f3529c9b222e12950663a8d1206d95992fcb1bc6b',
    'redhand': 'faba54d92cd20d8ea46b17b9eeae3a20cdcda6acfca9fea1f7e94db8b593fbaa',
}


def source(out, path):
    name = path.stem
    if hashlib.sha256(path.read_bytes()).hexdigest()!=hashes[name]:
        raise ValueError(f'Wrong source for {name}')
    groups = read(path)
    pitch['redhand'] = 0
    pitch['soldier1'] = 0
    align(groups,name)
    atlas = Image.new('RGB',(2048,2048 if len(groups)>2 else 1024))
    vertices, faces, offset = [], [], 0
    for i,(p,t,im) in enumerate(groups):
        tile = np.array([i%2,i//2])*1024
        assert im.size==(1024,1024)
        atlas.paste(im,tuple(tile))
        p[:,6:] = (p[:,6:]%1*1024+tile)/atlas.size
        vertices.append(p)
        faces.append(t+offset)
        offset += len(p)
    atlas.save(out/'source.png')
    np.savez(out/'source.npz',p=np.vstack(vertices),t=np.vstack(faces).astype('<u4'))
    print(name,offset,sum(map(len,faces)))


if __name__=='__main__':
    out = Path(sys.argv[1])
    out.mkdir(exist_ok=True,parents=True)
    if sys.argv[2].endswith('.glb'):
        source(out,Path(sys.argv[2]))
    else:
        bake(out,sys.argv[2])
