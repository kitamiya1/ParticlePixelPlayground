"""Read the original without modifying it. Reproject after Blender decimation."""
import hashlib
from pathlib import Path
import struct
import subprocess
import sys

import numpy as np
from PIL import Image
from specimen import read, align


def source(path, out):
    if hashlib.sha256(path.read_bytes()).hexdigest() != 'db24948874ceca6ce712bca01a00575831d877583657a6054f5fb17fe6d40b9e':
        raise ValueError('Expected the measured Objaverse Tubuca GLB')
    g = read(path)
    align(g, 'fiddler')
    p = np.vstack([a for a, _, _ in g])
    t = np.vstack([g[0][1], g[1][1] + len(g[0][0])])
    p[:,6] /= 2
    im = Image.new('RGB', (2048,1024))
    for i,item in enumerate(g):
        im.paste(item[2], (i*1024,0))
    im.save(out/'source.png')
    np.savez(out/'source.npz', p=p, t=t)


def bake(out,name):
    raw, low = (np.load(out/f'{name}.npz') for name in ('source',name))
    p, t = raw['p'], raw['t']
    points, faces = low['p'], low['t']
    im = Image.open(out/'source.png')
    data = struct.pack('<4I', len(p), len(t), *im.size) + p.tobytes() + t.tobytes() + im.tobytes()
    data += points[faces].astype('<f4').tobytes()
    script = Path(__file__).with_name('simplify.mjs')
    buf = subprocess.check_output(['node', str(script), 'reproject'], input=data)
    atlas = Image.frombytes('RGB',(2048,2048),buf)
    atlas.save(out/f'{name}.webp', quality=95, method=5)


if __name__ == '__main__':
    out = Path(sys.argv[1])
    if len(sys.argv)>2 and sys.argv[2]!='final':
        source(Path(sys.argv[2]), out)
    else:
        bake(out,sys.argv[2] if len(sys.argv)>2 else 'light')
