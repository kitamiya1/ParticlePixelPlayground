# 画像を縮めて JPEG で保存する（Blender の中で動かす）：-- 入力 出力 幅 [品質]
import bpy, sys
a = sys.argv[sys.argv.index('--') + 1:]
src, dst, w = a[0], a[1], int(a[2]); q = int(a[3]) if len(a) > 3 else 82
img = bpy.data.images.load(src)
h = round(img.size[1] * w / img.size[0]); img.scale(w, h)
s = bpy.context.scene; s.render.image_settings.file_format = 'JPEG'; s.render.image_settings.quality = q
s.render.image_settings.color_mode = 'RGB'
img.save_render(dst, scene=s); print('saved', dst, w, h)
