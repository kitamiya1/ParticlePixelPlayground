"""Protect the exact specimen buffers accepted on device on 2026-12-14."""
import hashlib
from pathlib import Path

approved = {
    # 暫定 OK。腹面・前方の修正は再審査を分ける。
    'soldier': ('677d0a42046f60b02237e46512a3c019ec6adbc6dbb412daa7be6e643dab0e9f',
                '4ddbc25fee24ade6df44ffc1164105286e2d81adaa889f9fcbcea93772743b42'),
    'shore': ('63df5fc01e6b9febd46b0ee8ca7811b736456175c50ceab6f1ead7d025ba9998',
              '9feef2dfbbf376847405ff6271a5741f0ae42b60a1ee2ebf77f47471c46794af'),
    'sawagani': ('613f33a94fe71bd3a98ad577092e1d57c623c54b80bf9c888f7ca4d84f0580af',
                 '73e17a3b310bc820737c16596db2d7aae4a5e46e0c670e684a04e8d3cb96ec29'),
    'sponge': ('38fca373e5ac8fe9a6e99251563251ca0a416c8af821c09c81e86f498849a808',
               '2786aaac2504a823a0477e2df2faba9fc60b0c74117eb84e2686aef421ac76b0'),
    'mosaic': ('ca311a43c3f9d3ddb3ac0d2255ae6012fbc4939b68b24dbec37b6d5055eaa230',
               'd7a161a8d9e70f15697e5bbe68442c09bbed85c4fcd051ee264751961167efb7'),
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
    color = (lab/'SwimmerColor.ts').read_bytes().replace(b'\r\n', b'\n')
    if hashlib.sha256(color).hexdigest() != '92daed0276f6e0ebc7dc3629b9e260569860cdad5371d007ea87200a90bdb157':
        raise ValueError('Blue swimmer color differs from the provisionally approved shader.')
    for name in approved:
        if name=='sawagani':
            verify(name,lab,('sawagani-rig.glb','sawagani.jpg'))
        else:
            folder = lab/'tubuca' if name=='fiddler' else lab/'review'/name
            verify(name,folder,('rig.bin','rig.webp'))
        print(name,'OK')
