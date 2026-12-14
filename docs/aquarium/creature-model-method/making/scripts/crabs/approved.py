"""Protect the exact specimen buffers accepted on device on 2026-12-14."""
import hashlib
from pathlib import Path

approved = {
    'fiddler': ('cb33e39a9ff6857968aef958c1e988238fc6395a9aa0c63e3b8da7d725dc2b56',
                '46cb26998cf3d13eabb854fb7e21a508d4f4fad156af0657ac70381912e5e4c4'),
    'swimmer': ('f349b8623678c3297267b6a9aa08cbe45f5664edc6992b5c40abf7b2b2e6389a',
                'cca23ba4db3e4b5afeb64a2c143cdea43f936e68b35e2eec510a1db8d8059a79'),
}


def verify(name,folder,files=('fiddler-rig.bin','final.webp')):
    if name in approved:
        for file,digest in zip(files,approved[name]):
            if hashlib.sha256((folder/file).read_bytes()).hexdigest()!=digest:
                raise ValueError(f'{name}: {file} differs from the approved rig. Review separately.')


if __name__=='__main__':
    lab = Path('src/aquarium/crabLab')
    for name,path in [('fiddler','tubuca'),('swimmer','review/swimmer')]:
        verify(name,lab/path,('rig.bin','rig.webp'))
        print(name,'OK')
