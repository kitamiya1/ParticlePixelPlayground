# glb から画像・テクスチャ・材質を外し、形（頂点・面・属性）だけを残す（遠景用の _lo は本体の画像を使い回す）
import json, struct, sys
src, dst = sys.argv[1], sys.argv[2]
b = open(src, 'rb').read()
L = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+L])
binstart = 20 + L + 8; blen = struct.unpack('<I', b[20+L:24+L])[0]; bin_ = b[binstart:binstart+blen]
drop = {im['bufferView'] for im in j.get('images', [])}
for k in ('images', 'textures', 'samplers', 'materials'): j.pop(k, None)
for m in j['meshes']:
    for p in m['primitives']: p.pop('material', None)
j.pop('extensionsRequired', None); j.pop('extensionsUsed', None)
keep = [i for i in range(len(j['bufferViews'])) if i not in drop]
remap = {o: n for n, o in enumerate(keep)}
out = bytearray(); views = []
for o in keep:
    v = dict(j['bufferViews'][o]); s = v.get('byteOffset', 0)
    while len(out) % 4: out += b'\0'
    data = bin_[s:s+v['byteLength']]; v['byteOffset'] = len(out); out += data; views.append(v)
while len(out) % 4: out += b'\0'
j['bufferViews'] = views
for a in j['accessors']:
    if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
j['buffers'] = [{'byteLength': len(out)}]
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
total = 12 + 8 + len(js) + 8 + len(out)
open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out))
print(dst, len(b)//1024, '->', total//1024, 'KB')
