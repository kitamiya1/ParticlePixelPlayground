# 標本 glb の焼き付けテクスチャの体色を、模様と濃淡を保ったまま赤へ寄せる（2026-12-13 アメリカザリガニ）。
# 使い方: python recolor.py <入力.glb> <出力.glb> [--hue 0.4] [--sat 1.35] [--val 1.15]
#   赤〜茶（色相 0〜50°）の画素だけ、色相を赤（0°）の側へ hue 倍に縮め、彩度を sat 倍、明るさを val 倍する。
#   どれも掛け算なので、画素どうしの明暗・彩度の差（甲の模様・関節の暗い溝・腹側の淡い色）はそのまま残る。
#   緑・青など暖色でない画素（汚れ・影）は変えない。境目は色相の重みでなめらかにつなぐ。
# 入力は軽量化した原版（git の 4913cd3 の public/creature-kit/specimen/crayfish.glb）。glb の他の部分（形・UV・材質）は変えない。
import argparse
import io
import json
import struct

from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('dst')
ap.add_argument('--hue', type=float, default=0.4)
ap.add_argument('--sat', type=float, default=1.35)
ap.add_argument('--val', type=float, default=1.15)
ap.add_argument('--quality', type=int, default=85)
a = ap.parse_args()

b = open(a.src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + jl])
bin0 = 20 + jl + 8
binlen = struct.unpack('<I', b[20 + jl:24 + jl])[0]
blob = b[bin0:bin0 + binlen]
views = [blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]


def recolor(data: bytes) -> bytes:
  im = Image.open(io.BytesIO(data)).convert('HSV')  # PIL の H は 0..255 で 360°
  # 色相・彩度の組ごとに、新しい色相と彩度・明るさの倍率を表にしておく（numpy なしで 400 万画素を回すため）
  lut = {}
  def weight(deg: float, s: float) -> float:
    w = min(max((60 - deg) / 20, 0), 1)  # 0〜40° は 1、40〜60° で 0 へ
    if deg > 330:
      w = min(max((deg - 330) / 10, 0), 1)  # 紫寄りの赤も赤として
    return w * min(s / 0.12, 1)  # ほぼ灰色の画素は色相が当てにならないので変えない
  H, S, V = im.split()
  hd, sd, vd = H.tobytes(), S.tobytes(), V.tobytes()
  nh, ns, nv = bytearray(len(hd)), bytearray(len(hd)), bytearray(len(hd))
  warm = 0
  for i in range(len(hd)):
    key = (hd[i] << 8) | sd[i]
    t = lut.get(key)
    if t is None:
      deg = hd[i] / 255 * 360
      w = weight(deg, sd[i] / 255)
      nd = deg if deg > 330 else deg * a.hue
      t = lut[key] = (round((deg + (nd - deg) * w) / 360 * 255) % 256, 1 + (a.sat - 1) * w, 1 + (a.val - 1) * w, w > 0.5)
    nh[i] = t[0]
    ns[i] = min(255, round(sd[i] * t[1]))
    nv[i] = min(255, round(vd[i] * t[2]))
    warm += t[3]
  size = im.size
  out = Image.merge('HSV', [Image.frombytes('L', size, bytes(x)) for x in (nh, ns, nv)]).convert('RGB')
  buf = io.BytesIO()
  out.save(buf, 'JPEG', quality=a.quality, subsampling=0)
  print(f'暖色の画素 {warm / len(hd) * 100:.1f}%')
  return buf.getvalue()


for im in j['images']:
  if im.get('mimeType') in ('image/jpeg', 'image/png'):
    views[im['bufferView']] = recolor(views[im['bufferView']])
    im['mimeType'] = 'image/jpeg'

# bufferView を 4 バイト境界で詰め直す
out = bytearray()
for v, data in zip(j['bufferViews'], views):
  while len(out) % 4:
    out.append(0)
  v['byteOffset'] = len(out)
  v['byteLength'] = len(data)
  out += data
while len(out) % 4:
  out.append(0)
j['buffers'][0]['byteLength'] = len(out)
js = json.dumps(j, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
total = 12 + 8 + len(js) + 8 + len(out)
with open(a.dst, 'wb') as f:
  f.write(struct.pack('<III', 0x46546C67, 2, total))
  f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
  f.write(struct.pack('<II', len(out), 0x004E4942) + out)
print(a.dst, total, 'bytes')
