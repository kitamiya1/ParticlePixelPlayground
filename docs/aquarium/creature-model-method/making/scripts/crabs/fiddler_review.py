"""Copy the approved review outputs only. The original and first trial stay intact."""
from pathlib import Path
from shutil import copyfile
import sys

from PIL import Image
from approved import verify

work, renders = map(Path, sys.argv[1:3])
verify('fiddler',work)
dest = Path('src/aquarium/crabLab/tubuca')
dest.mkdir(exist_ok=True)
copyfile(work/'fiddler-rig.bin',dest/'rig.bin')
copyfile(work/'final.webp',dest/'rig.webp')
for stage in ('source','light','split','parts','bind'):
    folder = work if stage=='source' else renders
    for view in ('front','back','belly','side'):
        name = f'{stage}-{view}'
        Image.open(folder/f'{name}.png').save(dest/f'{name}.webp',quality=92,method=5)
