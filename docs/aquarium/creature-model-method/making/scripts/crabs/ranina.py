"""Portable static study, no inferred joints. See crab-motion.md for input files."""
import hashlib
import struct
import sys
from pathlib import Path
from shutil import copyfile

import numpy as np
from measured_source import source, hashes, pitch

hashes.update(frogF='2b65ef3ca2e705c908afec4a52b54bd99165a4350e50777fa6a91399f5a9de92',
              frogM='7a187987801de2d75fe97c2ed515678799816e7067099988754c0bc0e3b44ff7')
pitch.update(frogF=0,frogM=0)


def publish(path,work):
    if hashlib.sha256(path.read_bytes()).hexdigest()!=hashes[path.stem]:
        raise ValueError('Wrong Ranina input')
    scan=np.load(work/'light.npz')
    p,t=scan['p'].astype(float),scan['t']
    if len(p)>65535 or len(t)>32768:
        raise ValueError('Unexpected decimation')
    # The rostrum points to -X in the scans. Put it on +Z without mirroring.
    p=(p-[250,0,250])[:,[2,1,0]]*[1,1,-1]
    a,b,c=p[t].transpose(1,0,2)
    n=np.zeros_like(p)
    for k in range(3):
        np.add.at(n,t[:,k],np.cross(b-a,c-a))
    n/=np.maximum(1e-9,np.linalg.norm(n,axis=1,keepdims=True))
    dest=Path('src/aquarium/crabLab/ranina')
    dest.mkdir(exist_ok=True)
    prefix=dest/('male' if path.stem=='frogM' else 'female')
    data=struct.pack('<II',len(p),len(t))+np.rint(p*100).astype('<i2').tobytes()
    data+=t.astype('<u2').tobytes()+np.rint(n*127).astype('i1').tobytes()
    prefix.with_suffix('.bin').write_bytes(data)
    copyfile(work/'light.webp',prefix.with_suffix('.webp'))
    print(prefix,len(t))


if __name__=='__main__':
    original,folder=map(Path,sys.argv[1:3])
    if original.stem not in ('frogM','frogF'):
        raise ValueError('Use frogM.glb or frogF.glb')
    if 'publish' in sys.argv:
        publish(original,folder)
    else:
        folder.mkdir(exist_ok=True,parents=True)
        source(folder,original)
