"""Publish only verified rig data and projected review images."""
from pathlib import Path
import json
from shutil import copyfile
import sys

from approved import verify
import numpy as np
from PIL import Image


def write(root,render_root,name):
    work,render = root/name,render_root/name
    verify(name,work)
    dest = Path('src/aquarium/crabLab/review')/name
    dest.mkdir(parents=True,exist_ok=True)
    reference = name in ('rock','mosaic','giant')
    stages = ['parts','bind'] if reference else ['source','light','split','parts','bind']
    centre,radius = json.loads((work/'frame.json').read_text())
    counts = {} if reference else {k:len(np.load(work/f'{k}.npz')['t']) for k in ('source','light')}
    if not reference:
        counts['split'] = len(np.load(work/'split.npz')['t'])
    counts['bind'] = len(np.load(work/'final.npz')['t'])
    counts['parts'] = len(np.unique(np.load(work/'final.npz')['joints']))
    (dest/'review.json').write_text(json.dumps(dict(centre=centre,radius=radius,counts=counts))+'\n')
    for stage in stages:
        folder = work if stage=='source' else render
        for view in ('front','back','belly','side'):
            file = f'{stage}-{view}'
            Image.open(folder/f'{file}.png').save(dest/f'{file}.webp',quality=91,method=5)
    copyfile(work/'fiddler-rig.bin',dest/'rig.bin')
    copyfile(work/'final.webp',dest/'rig.webp')


if __name__=='__main__':
    for species in sys.argv[3:]:
        write(Path(sys.argv[1]),Path(sys.argv[2]),species)
