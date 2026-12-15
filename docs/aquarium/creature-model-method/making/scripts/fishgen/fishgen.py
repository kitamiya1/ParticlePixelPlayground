"""Light real-time fish from two side photos.
(Species are listed in SPECIES.
 Run it through build.py, which stands in for a missing <id>_nofins.png.)
blender -b --factory-startup -P fishgen.py -- <species id> [<species id> ...]

Inputs per species (refs/fish/):  <id>.png         side view, fins spread, flat dark backdrop, head LEFT
                                  <id>_nofins.png  the same photo with every fin removed (Codex edit)
- body outline   = mask of the fins-removed photo; loft of 56 stations x 40 ring vertices, no subdivision
- median fins    = (fish mask - body mask) components -> flat sheets in the mid plane, empty cells culled;
                   their shape comes from the photo's alpha
- pectoral fin   = where the two photos differ inside the body -> a sheet on each flank, hinged at its base
- eyes           = darkest blob in the head -> low-poly sphere textured with the photographed eye
- one 1024x640 WebP atlas (body skin 400 rows on top, fins packed in the 240 rows below)
- per-vertex _FIN (part, weight, 0) / _PIV (hinge) + node extras 'swim' for the viewer's vertex shader
Writes public/fish/v2/<id>.glb and prints stats as JSON."""
import bpy
import bmesh
import json
import math
import os
import sys
from collections import deque
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")).replace("\\", "/") + "/"
REF = ROOT + "refs/fish/"
OUT = ROOT + "public/fish/v2/"  # 2026-11-27：新しく作る glb の置き場所。正式版の水槽が読む public/fish/ の glb は上書きしない（MANUAL.md の「置き場所」）
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs"), exist_ok=True)
AW, AH, FIN_ROWS = 1024, 640, 240
# far LOD: coarse body loft, coarse fin sheets, tiny eyes. FISH_LOD=1 -> _lo, 2 -> _lo2 (lighter), 3 -> _lo3 (lightest; trial)
LOD_LEVEL = int(os.environ.get("FISH_LOD") or 0)
LOD = LOD_LEVEL >= 1
# level: (body stations, body rings, fin cells along the body, eye u, eye v)
LOD_PARAMS = {0: (56, 40, 22, 12, 8), 1: (20, 14, 9, 6, 4), 2: (13, 10, 6, 5, 3), 3: (9, 8, 4, 4, 3)}[LOD_LEVEL]
LOD_SUFFIX = {0: "", 1: "_lo", 2: "_lo2", 3: "_lo3"}[LOD_LEVEL]
BODY_V0 = FIN_ROWS / AH
# ひれの四角どうし・アトラスの縁・体の所との間。狭いと、遠くで使う小さな mipmap で隣のひれの縁がにじみ、板の端に縦の線が出る
PAD = 16

# 新しい魚の決まり（scripts/fishgen/MANUAL.md。2026-11-26 ノドグロで決めた。手本の魚はノドグロ）。新しい魚の行には必ず **NEW_FISH を付ける。
# どれも、付けていない今の写真の魚（アジ・メバルなど）は変えない。1 つずつの理由は MANUAL.md の「ノドグロで起きた失敗」：
#   atlas=2           テクスチャ 2048×1280（1024×640 ではひれを半分に縮めて詰め、粗く見えた）
#   pect_img="auto"   胸びれの色を、胸びれだけの写真 refs/fish/<id>_pect.png から（横の写真の胸びれは膜の下のウロコが写る。無ければ使わない）
#   clean_fin_base    ひれと体の間のすき間を埋めた所を、背景の灰色でなくまわりの色で
#   body_clip         （魚ごと）体の形を元の写真の魚の形から何画素はみ出してよいか（ふつう 3。ディスカスは腹びれとしりびれの間のお腹が欠けないように大きく）
#   belly_clip        （魚ごと。tight_body の魚）お腹の側は元の写真の魚の形で切る（腹びれとしりびれの間の背景がお腹の縁に帯で貼られた。フエヤッコダイ）
#   fit_trim=d        （魚ごと。tight_body の魚）当てはめた輪郭がひれを消した写真の背中より外へ出た所（背景との差 d 未満で外とつながる所）を外す（背中の黒いしみ。フエヤッコダイ。イシダイ 2026-12-02：やわらかい背びれの下の背中が、消した背びれの所の背景まで体に入り、背中に明るい灰色の帯。尾の付け根の上下の背景も入らないよう tail_lim=0.002）
#   fin_wrap          （魚ごと）背びれ・尾びれ・しりびれが 1 枚につながる魚（ウナギ・アナゴ）。背びれ・しりびれを尾の付け根の手前で止めない
#   box・box_end      （魚ごと）箱の体：口先から box_end までの断面を角の丸い四角（超楕円の指数 box。ハコフグ 4）に
#   ray               （魚ごと）エイ：flat と一緒に。glb に円盤の半幅（rayHalf）を書き、サイトが円盤の縁を波打たせる
#   flat_eyes         （魚ごと）平たい魚の 2 つの目を写真の画素 [(x, y, r), …] で決める（アカエイ 2026-12-02：暗い所を探すと目の後ろの噴水孔を目にした）
#   fin_reach         （魚ごと）pelvic_reach を体に付いたひれにも（列ごとに上の端とお腹の縁の間が胸びれだけなら埋める。ミノカサゴのしりびれの前の穴 2026-12-03）
#   pelvic_reach      （魚ごと）付け根が胸びれの下に隠れた腹びれを、体のお腹の縁まで伸ばす（アイナメ 2026-12-02：腹びれが体から浮いた）
#   fin_close  （魚ごと。画素）膜が背景の灰色に近くひれの形が抜ける魚で、ひれの形を体の縁ごと閉じる（マダラ 2026-12-02 ひれの穴・付け根の四角い切れ込み）
#   caudal_cut（魚ごと。画像の画素 [x, y] の折れ線）尾びれが尾の先を上下から包む魚で、背びれ・しりびれと尾びれを分ける線（ポリプテルス 2026-12-03）
#   fin_edge_cols     （魚ごと。画素）背びれ・しりびれの外の縁を列ごとの高さをならした線で切る（長く低いひれの縁の段々。ニホンウナギ）
#   head_wide         （魚ごと。dict(k=, end=)）頭の幅を k 倍に（口先から体長の end の割合まで。上下に平たく横に広い頭。ナマズ 2026-12-03）
#   pect_own          （魚ごと。dict(y=, angle=, scale=, dx=, src_base=)）胸びれの形を胸びれだけの画像から取り、体の高さの y の割合の所に付け直す（横の画像の胸びれが垂れていた。ニホンウナギ 2026-12-03）
#   fin_src_col       （魚ごと。solid_fins の魚）縦のひれの色を背景を引かずに画像のまま（付け根を横切る暗い帯がさびた点になった。エンゼルフィッシュ 2026-12-03）
#   fin_rim_trim（魚ごと。画素）ひれの外の縁の白いふちを削る（ウツボ 2026-12-02 尾の先が白い）
#   anal_full  （魚ごと）anal_cut で分けたしりびれの後ろの端を fin_side で止めない（出目金 2026-12-03）
#   fin_taper  （魚ごと。体長の割合）背びれ・しりびれの前の端を低い所からなめらかに高くする（マアナゴ 2026-12-02 ひれの端がぶつ切り）
#   long_body         （魚ごと）体に沿った輪・ひれの格子を何倍に増やすか（ウナギの仲間 2.5。体のうねりが折れ線にならない）
#   no_pect           （魚ごと）胸びれの無い魚（ウツボ）。胸びれを探さず、胸びれの写真も使わない
#   pect_swallow      （魚ごと）胸びれの輪郭がほとんどを覆うひれの部品は、輪郭の外の残りも捨てる（トビウオの翼の上の縁が背中の板に）
#   fin_rows          （魚ごと）アトラスでひれに使う行（ふつう 240 / 640）。体より大きなひれの魚で増やす（グッピー）
#   fit_trim_x=[x0, x1]（魚ごと）fit_trim で外すのを画像のこの列の間だけに（オトシンクルス：口先の吸盤の上のすき間だけ。全体だと胸びれの付け根の下の陰まで外れて胸びれが垂れた）
#   tail_lim          （魚ごと）尾の付け根の 3D の輪郭を、ひれを消した写真の輪郭から体長のこの割合まで外へ（ふつう 0.01。ホンソメワケベラ）
#   fin_open          （魚ごと）小さいひれ（あぶらびれなど）の部品から r 画素より細い所を切り落とす（あぶらびれが背中に沿う細い帯とつながった。ペンギンテトラ）
#   photo_from        （魚ごと）形は別の魚（この id）の画像から取り、色と模様だけこの魚の画像から（同じ輪郭で描き直した色違い。ニシキアナゴ）
#   snout_round       （魚ごと）口先を、目の前の高さのまま丸いドームで閉じる（値は曲線の指数。2 で楕円、大きいほどずんぐり。チンアナゴ）
#   snout_mid・snout_top（魚ごと。snout_round と一緒に）口先の先端を唇の高さ（上から snout_mid の割合）に置き、上のドームを snout_top 倍長く（チンアナゴ）
#   head_taper        （魚ごと）上から見た口先のすぼまりを、体長の 8% でなく、目の中心の後ろ head_taper × 目の半径までの楕円に（体の長い魚の頭が刃のように薄くなった）
#   sec               （魚ごと）断面の指数 (下, 上)。ふつう (0.45, 0.7)。丸い断面の魚は (0.5, 0.45)（背中に尾根が立たない）
#   crown             （魚ごと）目の上の頭の輪郭を何画素上げるか（目が背中の輪郭に接する写真。左右の目玉が頭の上でつながった）
#   fold_head         （魚ごと）口先から体長のこの割合まで、頭の上の面を横の面から折り返して写真を読む（写真の輪郭の外に出た頭の上が無地になった）
#   pect_solid        （魚ごと）体の外へ出た胸びれの、膜が背景に近くて抜けた穴を埋める（コイ 2026-11-29）
#                     "all" にすると輪郭の縁につながる欠けも埋める（Codex の輪郭の中を全部胸びれに。アカヒレ 2026-12-03）
#   pect_img_solid    （魚ごと）胸びれだけの画像の、背景に近い透明な膜も胸びれに（骨の筋だけ入って筋が波打った。グローライトテトラ 2026-12-03）
#   wrap_uv           （魚ごと）体の絵を、真横からの投影でなく断面の周りの道のりに沿って、写真の体の上の縁から下の縁まで左右それぞれ均等に貼る（筒の体の背中・お腹にも模様。チンアナゴ）
#   eye_seg・eye_cap  （魚ごと）目玉の分け方 (u, v) と、目玉の表を接平面からふくらむ球の一部にする移り幅（頭が細く丸い魚で、斜めから目玉の前が隠れた）
#   eel_fins          （魚ごと）dict(dorsal=, anal=)：背びれ・しりびれを、体の背と腹の輪郭に沿った低い帯として作り直す（始まる所・両端をすぼめる。チンアナゴ）
#   drop_thin         （魚ごと）どこも r 画素より細いひれの部品を捨てる（ひれを消した写真の背中が少し低く、体の皮の細い帯がひれの板になった。エスパエ）
#   crafted_tail      尾びれと体を形でつなぐ（尾の付け根の輪郭は元の画像から、幅だけ 0 へ、面の向き、根元の重なり、同じ画像の画素。ふたを作らない）
#   gill_rim_skin     えらぶたのまわりを黒くしない（縁の後ろの陰を付けない・縁の帯は真横を向けてえらぶたの写真の色。読み込み側）
#   eye_fill          体の絵の目の所を虹彩の模様で（目玉を動かしても体の目がのぞかない）
#   mouth_no_cut      口のまわりを抜かない（抜くと口先の正面に穴が開いた。読み込み側）
#   tight_clip        tight_body の魚で、元の写真の魚の形も列ごとに埋めてから体を切る（暗い背中で背中のすじに段ができた）
#   pect_cone         （魚ごと）胸びれの板を、付け根からの距離ごとに扇が届く所の体のいちばん厚い所より外に（体に沿って曲がった板は、大きな扇を動かすと体にめり込んだ。ミノカサゴ 2026-12-03）
#   pect_attach       胸びれの付け根を体の表面から 0.4mm（小さい魚は体長 × 0.0015）に置く（付け根の真ん中の幅で止めない。体から浮いて見えた）
#   snout_detail      （魚ごと。体長の割合）口先からその長さまでは輪郭をならさず、輪も 5 画素おきに足す（下あごが前に出た魚で上唇の先が削れた。シーバス 2026-12-08）
#   body_low          （魚ごと。画像の画素 [x, y] の折れ線）ひれを消した画像の体の下の縁が高すぎる所で、体をこの線まで下げる（色は元の画像。シーバスのしりびれ 2026-12-08）
#   body_high         （魚ごと。画像の画素 [x, y] の折れ線）body_low の上の縁の版：体の上の縁が低すぎる所で、体をこの線まで上げる（ホウボウの尾の付け根 2026-12-11）
#   snout_keep        （NEW_FISH に入れない。魚ごと）読み込みで口先の上の体をつぶさない（つぶすと正面に V 字の穴・上あごの先にかたまり）
#   jaw_single        下あごを体の 1 枚だけにする（板を重ねない。組み立ての魚と同じ。読み込み側）
#   mouth_tip_keep    （NEW_FISH には入れない。魚ごと）上あごの先を抜かず、読み込むとき口先の頂点を小さな弧へ寄せて丸める（マアジ）
#   eye_dome=0.4      目玉を、縁が頭の表面のすぐ内側に沿うドームに（前の平たい円盤は側面が黒く見えた。目は形を回さず写真をずらす）
#   eye_back_hide     目玉の裏の半分（頭の中）に印を付け、サイトで描かない（ボラ 2026-11-29：口を開くと向こう側の目玉の裏が口の中に見えた）
NEW_FISH = dict(atlas=2, pect_img="auto", clean_fin_base=True, crafted_tail=True, gill_rim_skin=True, eye_fill=True, mouth_no_cut=True, eye_dome=0.4, fin_side=True, fold_full=True, pect_root_side=True, fin_edge_smooth=True, fin_no_white=True, pack_skyline=True, jaw_single=True, pect_attach=True, tight_clip=True, eye_back_hide=True)

# length (m), half-thickness / half-depth ratio, swim: wavelength (body lengths), tail-beat Hz,
# amplitude scale, envelope A(s) = c0 + c1 s + c2 s^2 (s = 0 snout .. 1 tail)
SPECIES = {
    "isaki":   dict(name="イサキ", length=0.35, width=0.48, swim=dict(lam=0.95, freq=1.8, amp=0.75, env=[0.02, -0.08, 0.16])),
    # 小さいイサキ（28cm まで）：縞のある幼魚の画像から
    "isaki_young": dict(name="イサキ（幼魚）", length=0.25, width=0.48, swim=dict(lam=0.95, freq=1.8, amp=0.75, env=[0.02, -0.08, 0.16])),
    "tachiuo": dict(name="タチウオ", length=1.00, width=0.22, fin_rows=6, swim=dict(lam=0.55, freq=1.1, amp=0.5, env=[0.04, 0.0, 0.04])),
    # 2026-12-08 使う人「シーバスV2を作って。今のは作り方が古くてクオリティが低い。今のマニュアルで作って」：MANUAL.md で作り直し（Codex が調べて描いた画像の B。
    # 前の glb は public/fish/suzuki.glb のまま、新しい glb は public/fish/v2/。前の行は NEW_FISH なし）
    "suzuki":  dict(name="シーバス", length=0.60, width=0.52, snout_detail=0.04, body_low=[[945, 611], [960, 609], [1000, 603], [1030, 599], [1050, 593], [1070, 585], [1090, 577], [1100, 569], [1110, 561], [1120, 555], [1130, 551], [1150, 549]], **NEW_FISH, swim=dict(lam=0.95, freq=1.4, amp=0.75, env=[0.02, -0.08, 0.16])),
    "kamasu":  dict(name="カマス", length=0.35, width=0.85, swim=dict(lam=1.0, freq=2.0, amp=0.7, env=[0.015, -0.07, 0.16])),
    "buri":    dict(name="ブリ", length=0.80, width=0.62, swim=dict(lam=1.1, freq=1.4, amp=0.7, env=[0.01, -0.06, 0.15])),
    # 2026-11-27 MANUAL.md で作り直し（public/fish/v2/。前の glb は public/fish/aji.glb のまま。前の行は NEW_FISH なし）
    "aji":     dict(name="アジ", length=0.25, width=0.50, **NEW_FISH, mouth_tip_keep=True, swim=dict(lam=1.0, freq=2.4, amp=0.75, env=[0.015, -0.07, 0.16])),
    "saba":    dict(name="サバ", length=0.35, width=0.72, swim=dict(lam=1.0, freq=2.2, amp=0.72, env=[0.01, -0.06, 0.15])),
    "mebaru":  dict(name="メバル", length=0.22, width=0.5, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    # ノドグロ：組み立ての魚（src/fish/specs/nodoguro.ts）の写真をそのまま使い、メバルの作りを写して作り直した（2026-11-26 使う人「古い海水魚とまったく同じ状態に」）
    # atlas=2：テクスチャ 2048×1280（ひれが粗く見えた）。pect_img：胸びれの色を胸びれだけの画像から（横の画像は膜の下のウロコが写る）
    # 新しい魚の手本（MANUAL.md）。新しい魚はこの行を写し、name・length・width・swim をその魚に替える
    # pack_skyline=False：手本のノドグロはテクスチャを前のまま（2026-11-27 下あごを 1 枚にするために作り直したとき。並べ方を変えると絵が変わる）
    "nodoguro": dict(name="ノドグロ", length=0.25, width=0.5, **{**NEW_FISH, "pack_skyline": False}, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    # pack_skyline=False：テクスチャは前のまま（2026-11-27 下あご 1 枚・胸びれをくっつけるために作り直したとき）
    "kuromutsu": dict(name="クロムツ", length=0.40, width=0.5, tight_body=True, solid_fins=True, solid_close=5, **{**NEW_FISH, "pack_skyline": False}, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    # 組み立ての魚（maiwashi3d）から MANUAL.md で作り直し（2026-11-27）。泳ぎはカタクチイワシの仲間
    "maiwashi": dict(name="マイワシ", length=0.20, width=0.65, tight_body=True, **NEW_FISH, snout_keep=True, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
    "kibinago": dict(name="キビナゴ", length=0.09, width=0.75, tight_body=True, **NEW_FISH, snout_keep=True, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
    "mahaze": dict(name="マハゼ", length=0.16, width=0.85, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "shirogisu": dict(name="シロギス", length=0.20, width=0.7, **NEW_FISH, snout_keep=True, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "kawahagi": dict(name="カワハギ", length=0.22, width=0.35, **NEW_FISH, snout_keep=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "ishidai": dict(name="イシダイ", length=0.30, width=0.42, tight_body=True, solid_fins=True, solid_close=5, fit_trim=0.03, tail_lim=0.002, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kijihata": dict(name="キジハタ", length=0.30, width=0.55, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "ainame": dict(name="アイナメ", length=0.30, width=0.5, **NEW_FISH, pelvic_reach=True, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "torafugu": dict(name="トラフグ", length=0.35, width=0.85, **NEW_FISH, snout_keep=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "katsuo": dict(name="カツオ", length=0.50, width=0.70, finlets=True, **NEW_FISH, swim=dict(lam=1.2, freq=1.6, amp=0.6, env=[0.005, -0.04, 0.14])),
    # カクレクマノミ・キイロハギ（2026-12-02 使う人「口がギザギザ、まっすぐか曲線にして」）：snout_keep。口先の上の体を唇の線までつぶすと、
    # 上あごの前の端より前が縦にまっすぐ切れ、口先が段になった
    "kakurekumanomi": dict(name="カクレクマノミ", length=0.08, width=0.5, snout_keep=True, **NEW_FISH, swim=dict(lam=0.95, freq=2.0, amp=0.7, env=[0.02, -0.08, 0.16])),
    "glasscat": dict(name="グラスキャット", length=0.075, width=0.35, glass=True, fin_rim_trim=2, barbels=[
           dict(side=1, r=2.6, spread=80, pts=[[72, 430], [50, 423], [20, 414], [-20, 407], [-70, 405], [-120, 410], [-170, 421], [-220, 438], [-270, 461], [-315, 488], [-355, 519], [-390, 553]]),
           dict(side=-1, r=2.6, spread=80, pts=[[72, 430], [50, 424], [20, 417], [-20, 413], [-70, 414], [-120, 422], [-170, 436], [-220, 456], [-265, 481], [-305, 510], [-340, 543], [-370, 578]])], **{**NEW_FISH, "pect_img": None}, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    # アイゴ（2026-12-02 使う人「ヒレがボロボロすぎる」）：明るい灰色の背景の画像 A では、透けたひれの膜が背景に近く、ひれの形から欠けた。
    # 画像 A の魚のまま背景だけ暗くした（BG=dark gen_lightbg.sh。前の画像は refs/fish/old/aigo_lightbg_A/）。solid_close は外した
    "aigo": dict(name="アイゴ", length=0.30, width=0.4, solid_fins=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "shiroguchi": dict(name="シログチ", length=0.35, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "akahata": dict(name="アカハタ", length=0.30, width=0.55, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "budai": dict(name="ブダイ", length=0.40, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "managatsuo": dict(name="マナガツオ", length=0.30, width=0.3, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "azumanishiki": dict(name="東錦", length=0.15, width=0.6, snout_keep=True, fin_rows=360, tail_lobes=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "gonzui": dict(name="ゴンズイ", length=0.13, width=0.6, fin_wrap=True, **NEW_FISH, swim=dict(lam=0.7, freq=2.2, amp=0.9, env=[0.05, 0.0, 0.14])),
    "shiira": dict(name="シイラ", length=0.6, width=0.4, fin_rows=320, mouth_tip_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.2, amp=0.72, env=[0.01, -0.06, 0.15])),
    "shubunkin": dict(name="朱文金", length=0.18, width=0.5, snout_keep=True, fin_rows=320, solid_fins=True, solid_close=3, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "miyuki": dict(name="幹之（みゆき）メダカ", length=0.035, width=0.6, snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "gar": dict(name="アリゲーターガー", length=0.55, width=0.8, snout_keep=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "garra": dict(name="ドクターフィッシュ", length=0.09, width=0.6, fin_rim_trim=2, **NEW_FISH, pect_swallow=True, mouth_tip_keep=True, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    # タイリクバラタナゴ（2026-12-03 使う人が本物の画像を見せて「本物はこんな感じの配色。若干強めにして良いけど」「形自体は完璧」）：形は前の画像
    # （baratanago_base）から、色は Codex が同じ輪郭で本物の配色に描き直した baratanago.png から（前の画像・glb は refs/fish/old/baratanago_color1/）
    "baratanago": dict(photo_from="baratanago_base", name="タイリクバラタナゴ", length=0.06, width=0.4, fin_rim_trim=2, snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "herabuna": dict(name="ヘラブナ", length=0.35, width=0.45, fin_rows=320, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kagokakidai": dict(name="カゴカキダイ", length=0.14, width=0.35, tail_lobes=True, tight_body=True, solid_fins=True, solid_close=3, body_clip=40, mouth_tip_keep=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "umazurahagi": dict(name="ウマヅラハギ", length=0.28, width=0.4, snout_keep=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "matoudai": dict(name="マトウダイ", length=0.35, width=0.3, tail_lobes=True, fin_rows=360, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kinki": dict(name="キンキ（キチジ）", length=0.28, width=0.55, **NEW_FISH, pect_swallow=True, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "itoyori": dict(name="イトヨリダイ", length=0.3, width=0.45, mouth_tip_keep=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "amadai": dict(name="アマダイ", length=0.35, width=0.5, **NEW_FISH, mouth_tip_keep=True, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "ikanago": dict(name="イカナゴ", length=0.12, width=0.6, snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
    "urumeiwashi": dict(name="ウルメイワシ", length=0.22, width=0.65, tight_body=True, snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
    "suketoudara": dict(name="スケトウダラ", length=0.45, width=0.5, mouth_tip_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "oranda": dict(name="オランダシシガシラ", length=0.16, width=0.6, snout_keep=True, fin_rows=360, tail_lobes=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "bluegill": dict(name="ブルーギル", length=0.18, width=0.4, **NEW_FISH, solid_fins=True, solid_close=3, body_clip=40, mouth_tip_keep=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "itou": dict(name="イトウ", length=0.6, width=0.55, fin_rim_trim=2, **NEW_FISH, pect_swallow=True, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "magoi": dict(name="コイ（真鯉）", length=0.55, width=0.55, **NEW_FISH, pect_swallow=True, pect_solid=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kusafugu": dict(name="クサフグ", length=0.13, width=0.85, snout_keep=True, body_open=5, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "shirozake": dict(name="シロザケ", length=0.65, width=0.5, **NEW_FISH, solid_fins=True, mouth_tip_keep=True, pect_solid=True, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "shishamo": dict(name="シシャモ", length=0.14, width=0.6, **NEW_FISH, mouth_tip_keep=True, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
    # 2026-12-03 使う人「この謎のヒレの残骸いらない」「尾びれがぶつ切れになってる」：ひれを消した画像の尾の付け根の背中が本物より低く、
    # 背中に沿った体の皮の細い帯がひれの切れ端になり、尾びれは付け根の縦の線で切れて、付け根の上の広がり（x 1370〜1396）がどの部品にも入らなかった。
    # caudal_cut で付け根の上と下の広がり（x 1335 から後ろ）を尾びれに入れ、前に残る細い帯は drop_thin で捨てる
    "hatahata": dict(name="ハタハタ", length=0.18, width=0.5, **NEW_FISH, pect_swallow=True, caudal_cut=[[1335, 370], [1335, 425], [1396, 430], [1396, 470], [1335, 480], [1335, 700]], drop_thin=9, tail_lim=0.02, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "konoshiro": dict(name="コノシロ", length=0.22, width=0.4, **NEW_FISH, mouth_tip_keep=True, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
    "nishin": dict(name="ニシン", length=0.28, width=0.5, **NEW_FISH, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
    "madara": dict(name="マダラ", length=0.7, width=0.6, **NEW_FISH, solid_fins=True, solid_close=11, fin_close=10, mouth_tip_keep=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "bora": dict(name="ボラ", length=0.45, width=0.55, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "hakofugu": dict(name="ハコフグ", length=0.22, width=0.85, box=4, box_end=0.74, snout_keep=True, **NEW_FISH, swim=dict(lam=0.9, freq=1.6, amp=0.4, env=[0.0, 0.0, 0.035])),
    "akaei": dict(name="アカエイ", length=0.7, width=0.12, flat=True, ray=True, flat_eyes=[(184, 381, 12), (183.5, 547.5, 12)], long_body=1.6, no_pect=True, fin_rows=320, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.9, freq=0.8, amp=0.3, env=[0.0, 0.0, 0.03])),
    "makogarei": dict(name="マコガレイ", length=0.35, width=0.16, flat=True, fin_rows=320, no_pect=True, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.75, freq=1.0, amp=0.55, env=[0.025, -0.03, 0.105])),
    "hirame": dict(name="ヒラメ", length=0.55, width=0.16, flat=True, fin_rows=320, no_pect=True, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.75, freq=1.0, amp=0.55, env=[0.025, -0.03, 0.105])),
    "maanago": dict(fin_wrap=True, fin_taper=0.15, name="マアナゴ", length=0.5, width=0.85, long_body=2.5, **NEW_FISH, swim=dict(lam=0.62, freq=1.0, amp=0.9, env=[0.05, -0.01, 0.075])),
    "chinanago": dict(fin_wrap=True, pect_swallow=True, snout_keep=True, snout_round=2.0, snout_mid=0.62, snout_top=1.8, head_taper=1.5, sec=(0.5, 0.45), crown=7, wrap_uv=True, eye_seg=(32, 16), eye_cap=0.4, eel_fins=dict(dorsal=0.09, anal=0.5), name="チンアナゴ", length=0.35, width=0.95, long_body=3.0, **{**NEW_FISH, "eye_dome": 0.22}, swim=dict(lam=0.62, freq=1.0, amp=0.9, env=[0.05, -0.01, 0.075])),
    # ニシキアナゴ（2026-11-29）：形はチンアナゴの画像から（photo_from）、色と模様は Codex が同じ輪郭で描き直した帯模様の画像（gen_recolor.sh）
    "nishikianago": dict(photo_from="chinanago", fin_wrap=True, pect_swallow=True, snout_keep=True, snout_round=2.0, snout_mid=0.62, snout_top=1.8, head_taper=1.5, sec=(0.5, 0.45), crown=7, wrap_uv=True, eye_seg=(32, 16), eye_cap=0.4, eel_fins=dict(dorsal=0.09, anal=0.5), name="ニシキアナゴ", length=0.35, width=0.95, long_body=3.0, **{**NEW_FISH, "eye_dome": 0.22}, swim=dict(lam=0.62, freq=1.0, amp=0.9, env=[0.05, -0.01, 0.075])),
    # ゲーミングチンアナゴ（2026-11-29。ネタ枠）：形はチンアナゴ、色は Codex が同じ輪郭で虹色に描き直した写真。サイトで虹色が流れて光る（photo-fish.ts の uGaming）
    "gamingchinanago": dict(photo_from="chinanago", fin_wrap=True, pect_swallow=True, snout_keep=True, snout_round=2.0, snout_mid=0.62, snout_top=1.8, head_taper=1.5, sec=(0.5, 0.45), crown=7, wrap_uv=True, eye_seg=(32, 16), eye_cap=0.4, eel_fins=dict(dorsal=0.09, anal=0.5), name="ゲーミングチンアナゴ", length=0.35, width=0.95, long_body=3.0, **{**NEW_FISH, "eye_dome": 0.22}, swim=dict(lam=0.62, freq=1.0, amp=0.9, env=[0.05, -0.01, 0.075])),
    # ニホンウナギ（2026-12-03 使う人「上も下もヒレの切り取りが汚い」）：背びれ・しりびれの縁が長い段々 → fin_edge_cols（列ごとの高さをならした線で切る）。
    # eel_fins（チンアナゴ）は尾の先がどのひれにも入らなくなったのでやめた。えらぶたは head_rig.py の NO_GILL_COVER（マアナゴと同じ）
    # （2026-12-03 使う人「胸ヒレはもう少し水平に。胸鰭の後ろ側が上がり過ぎ」）pect_own の angle 8 → -8：画像の上で 8° 上向きでも、模型では扇が開いて後ろ側が約 30° 上がった
    "unagi": dict(fin_wrap=True, fin_rim_trim=2, fin_taper=0.1, fin_edge_cols=41, pect_own=dict(y=0.5, angle=-8), name="ニホンウナギ", length=0.6, width=0.85, long_body=2.5, **NEW_FISH, swim=dict(lam=0.62, freq=1.0, amp=0.9, env=[0.05, -0.01, 0.075])),
    "utsubo": dict(fin_wrap=True, fin_rim_trim=4, name="ウツボ", length=0.7, width=0.6, no_pect=True, long_body=2.5, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.62, freq=1.0, amp=0.9, env=[0.05, -0.01, 0.075])),
    "comet": dict(name="コメット", length=0.18, width=0.5, snout_keep=True, fin_rows=320, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "sayori": dict(name="サヨリ", length=0.3, width=0.6, snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "tsubameuo": dict(name="ナンヨウツバメウオ", length=0.4, width=0.3, tail_lobes=True, body_clip=40, fin_rows=360, solid_fins=True, loose_mask=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "hatchet": dict(name="マーブルハチェット", length=0.035, width=0.3, pect_swallow=True, fin_open=6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "apisto": dict(name="アピストグラマ・カカトゥオイデス", length=0.07, width=0.4, tail_lobes=True, fin_rows=320, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "pearlgourami": dict(name="パールグラミー", length=0.11, width=0.35, tail_lobes=True, solid_fins=True, fin_rows=320, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # ホウボウの胸びれ（2026-12-12 使う人「胸鰭があんまり綺麗じゃないから胸鰭だけ作った方が良いかもcodexで」、本物の上からの写真「ヒレはこんな感じ」）：
    # 横の画像の胸びれ（下へ垂れた細めの扇。翼に広げると点の模様が伸びた）をやめ、翼のように広げた扇の下絵で Codex に描かせた胸びれだけの画像
    # （refs/fish/houbou_pect.png。前のは refs/fish/old/houbou_pect_v1/）から形も取る（pect_own）。src_base は骨が集まる所
    # 2026-12-12 その 2（使う人「胸鰭の形がそもそも間違ってる」、真上から撮った写真「ホウボウの胸鰭の形って上から見るとこうだよ」）：下絵を、その写真の
    # 翼の輪郭（refs/fish/houbou_pect_shape.txt）にして描かせ直した。付け根（左上の角）から骨が広がり、前の縁（上）はまっすぐ、外と後ろは丸い。
    # scale 1.35：写真ではいちばん長い骨（付け根→外の後ろの角）が体長の 0.42 倍、横の画像の胸びれは 0.27 倍（垂れて縮んで見える）→ 0.37 倍に。
    # direct：絵は形と同じ対応でそのまま貼る（paste_pect）。angle -15：扇が付け根から後ろへ、横の画像の中に収まる（-45 では扇の 5% が画像の
    # 下の端より下へ出て捨てられ、後ろの縁がまっすぐ切れた。使う人「なぜ胸鰭をぶつ切りにしたの？」2026-12-12）。翼の向きはシェーダーで
    # ホウボウ（2026-12-11 使う人「（葛西臨海水族園のホウボウが砂の上をトコトコ歩く動画を見て）ホウボウに足で歩く動作入れられる？」「全部変えてよい」）：
    # 胸びれの下の 3 本の離れた骨（足）は、横の画像では 1 枚の縦のひれの板（体の真ん中の面）になり、1 本ずつ動かせなかった。legs（build_legs）で
    # 左右 3 本ずつの管にし、板は作らない（絵のます目は残して管に貼る）。pts は画像の画素で付け根（体の輪郭の内側）から先へ。前の足が 0
    # root は付け根を置く画素。2026-12-12 その 5（使う人「ここに隙間が空いてるでしょ。ただこの隙間をなおすだけだよ。足を胴体にくっつければいいだけ」）：
    # お腹の下の端から 25 画素上（皮が下を向いた所）では、横・斜め上から付け根が体に隠れ、足が体の下の空中から始まって見えた → 50 画素上
    # （皮が横を向く所。胸びれの付け根の下）へ。付け根は玉の関節（build_legs）
    "houbou": dict(name="ホウボウ", length=0.35, width=0.8, pect_own=dict(y="keep", angle=-15, scale=1.35, src_base=[80, 75], direct=True), body_high=[[1230, 387], [1300, 384], [1363, 381], [1396, 372]], body_low=[[1300, 468], [1347, 475], [1396, 488]], legs=[
           dict(r=10.5, spread=95, lat=0.85, root_down=0.7, ball_in=1.6, flare=0.7, flare_len=0.22, root=[290, 500], pts=[[300, 536], [290, 551], [270, 575], [252, 600], [235, 625], [217, 657], [200, 690], [185, 720], [170, 750], [162, 768], [155, 786]]),
           dict(r=10.5, spread=105, lat=0.85, root_down=0.7, ball_in=1.6, flare=0.7, flare_len=0.22, root=[350, 504], pts=[[330, 535], [320, 555], [310, 572], [300, 590], [290, 615], [280, 640], [270, 670], [260, 700], [248, 732], [235, 765], [226, 797], [220, 828]]),
           dict(r=10.0, spread=115, lat=0.85, root_down=0.7, ball_in=1.6, flare=0.7, flare_len=0.22, root=[410, 512], pts=[[370, 530], [365, 545], [357, 562], [350, 580], [342, 605], [335, 630], [332, 662], [330, 695], [329, 732], [330, 770], [331, 800], [332, 830]])],
         **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "kobudai": dict(name="コブダイ", length=0.7, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # トビウオ（2026-12-02 使う人「胸鰭を別にcodexに作らせて装着して…腹びれも実は2つに分かれていて羽のように広がる」）：wings（build_wings）
    "tobiuo": dict(name="トビウオ", length=0.3, width=0.6, fin_rows=360, pect_swallow=True, wings=dict(pelvic_x=(0.4, 0.8), pect_dihedral=0.12, pelvic_dihedral=-0.05), **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "mandarin": dict(name="ニシキテグリ", length=0.06, width=0.7, tail_lobes=True, solid_fins=True, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "polypterus": dict(name="ポリプテルス・エンドリケリー", length=0.4, width=0.7, caudal_cut=[[1450, 300], [1447, 355], [1437, 390], [1420, 410], [1420, 640]], fin_rim_trim=2, fin_close=10, **NEW_FISH, swim=dict(lam=0.7, freq=2.2, amp=0.9, env=[0.05, 0.0, 0.14])),
    "asianarowana": dict(name="アジアアロワナ（紅龍）", length=0.6, width=0.45, tail_lobes=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "bristlenose": dict(name="ブッシープレコ", length=0.12, width=1.15, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "swordtail": dict(name="ソードテール", length=0.1, width=0.45, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "congotetra": dict(name="コンゴテトラ", length=0.08, width=0.4, fin_open=6, tail_lobes=True, fin_rows=320, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "demekin": dict(name="出目金", length=0.12, width=0.6, fin_rim_trim=2, pect_img_solid=True, snout_keep=True, tail_lobes=True, fin_rows=320, **{**NEW_FISH, "eye_dome": 1.2}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "ranchu": dict(name="ランチュウ", length=0.12, width=0.7, snout_keep=True, tail_lobes=True, anal_cut=[[1130, 497], [1152, 522], [1170, 547], [1177, 590], [1177, 630], [1165, 670], [1145, 695]], **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "ryukin": dict(name="琉金", length=0.15, width=0.55, snout_keep=True, fin_rows=360, tail_lobes=True, anal_cut=[[897, 522], [930, 610], [965, 670], [1000, 700], [1015, 710]], **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "harisenbon": dict(name="ハリセンボン", length=0.25, width=0.7, body_open=5, snout_keep=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # ミノカサゴ（2026-12-03 使う人「胸鰭の付け方がおかしい。ヒレのここら辺が付け根」「ここに穴が開いてる」）：pect_own の src_base、fin_reach
    "minokasago": dict(name="ミノカサゴ", length=0.3, width=0.5, fin_rows=360, pect_own=dict(y="keep", angle="keep", src_base=[190, 505]), fin_reach=True, pect_cone=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "tsunodashi": dict(name="ツノダシ", length=0.18, width=0.3, tail_lobes=True, tight_body=True, solid_fins=True, sec=(0.9, 0.9), fin_rows=360, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "silverarowana": dict(name="シルバーアロワナ", length=0.8, width=0.4, tail_lobes=True, anal_cut=[[1495, 420], [1500, 435], [1520, 450], [1540, 466], [1556, 480], [1570, 500], [1600, 560]], anal_full=True, fin_rim_trim=2, fit_trim=0.03, tail_lim=0.002, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "angelfish": dict(name="エンゼルフィッシュ", length=0.14, width=0.3, tail_lobes=True, fin_rows=360, tight_body=True, solid_fins=True, fin_rim_trim=2, fin_close=30, fin_src_col=True, sec=(0.9, 0.9), **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "betta": dict(name="ベタ（ハーフムーン）", length=0.06, width=0.45, tail_lobes=True, fin_rows=400, fin_rim_trim=2, caudal_cut=[[1118, 60], [1140, 120], [1160, 160], [1150, 200], [1128, 240], [1100, 285], [1075, 320], [1055, 360], [1052, 420], [1050, 500], [1075, 600], [1100, 690], [1105, 760], [1105, 820], [1112, 940]], **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "guppy": dict(name="グッピー", length=0.05, width=0.45, fin_rows=360, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "kamuruchi": dict(name="カムルチー（ライギョ）", length=0.6, width=0.7, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "shimadojou": dict(name="シマドジョウ", length=0.1, width=0.6, body_open=6, **NEW_FISH, swim=dict(lam=0.7, freq=2.2, amp=0.9, env=[0.05, 0.0, 0.14])),
    "kamatsuka": dict(name="カマツカ", length=0.17, width=0.7, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "donko": dict(name="ドンコ", length=0.16, width=0.75, fin_rim_trim=2, solid_fins=True, loose_mask=True, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "kawamutsu": dict(name="カワムツ", length=0.13, width=0.5, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    # ウグイ（2026-12-03 使う人が本物の画像を見せて「ウグイはこんな色」）：形は前の画像（ugui_base）から、色は recolor_fish.sh で描き直した画像から
    "ugui": dict(photo_from="ugui_base", name="ウグイ", length=0.25, width=0.5, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "amago": dict(name="アマゴ", length=0.2, width=0.55, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "suzumedai": dict(name="スズメダイ", length=0.1, width=0.4, tail_lobes=True, solid_fins=True, solid_close=3, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "nenbutsu": dict(name="ネンブツダイ", length=0.1, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kyusen": dict(name="キュウセン", length=0.22, width=0.5, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "mahata": dict(name="マハタ", length=0.5, width=0.5, **NEW_FISH, solid_fins=True, solid_close=5, loose_mask=True, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "akanehanagoi": dict(name="アカネハナゴイ", length=0.09, width=0.4, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "royalgramma": dict(name="ロイヤルグラマ", length=0.07, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "honsomewake": dict(name="ホンソメワケベラ", length=0.1, width=0.5, tail_lim=0.035, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "somewake": dict(name="ソメワケヤッコ", length=0.12, width=0.35, tail_lobes=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "neonrainbow": dict(name="ネオンドワーフレインボー", length=0.055, width=0.4, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "discus_pigeon": dict(name="ディスカス（ピジョンブラッド）", length=0.15, width=0.3, tail_lobes=True, body_clip=40, fin_rim_trim=2, tail_lim=0.002, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "otocinclus": dict(name="オトシンクルス", length=0.04, width=0.7, tight_body=True, solid_fins=True, fin_rim_trim=2, fit_trim=0.03, fit_trim_x=[0, 120], **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "cherrybarb": dict(name="チェリーバルブ", length=0.045, width=0.45, fin_rim_trim=2, snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "akahire": dict(name="アカヒレ", length=0.035, width=0.5, fin_rim_trim=2, pect_solid="all", snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "penguintetra": dict(name="ペンギンテトラ", length=0.055, width=0.45, tight_body=True, solid_fins=True, fin_open=6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "youkihi": dict(name="楊貴妃メダカ", length=0.035, width=0.6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "koi_ogon": dict(name="錦鯉（黄金）", length=0.55, width=0.55, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "koi_showa": dict(name="錦鯉（昭和三色）", length=0.55, width=0.55, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "wakasagi": dict(name="ワカサギ", length=0.11, width=0.6, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "oyanirami": dict(name="オヤニラミ", length=0.12, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "iwana": dict(name="イワナ", length=0.28, width=0.55, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "hokke": dict(name="ホッケ", length=0.35, width=0.5, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "ishigakidai": dict(name="イシガキダイ", length=0.4, width=0.42, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # クエ（2026-12-02 使う人「体の柄だけおかしいからこの画像のを参考にして柄だけ変えて、色合いとかは、今のままで」）：形は前の画像（kue_base）から、
    # 柄は Codex が同じ輪郭で描き直した kue.png から（gen_recolor.sh に見本の画像 refs/fish/kue_pattern_ref.png を渡した。前の画像は refs/fish/old/kue_pattern1/）
    "kue": dict(photo_from="kue_base", name="クエ", length=0.6, width=0.5, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "shimaaji": dict(name="シマアジ", length=0.4, width=0.45, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "napoleon": dict(name="メガネモチノウオ", length=0.75, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "mongara": dict(name="モンガラカワハギ", length=0.3, width=0.4, **NEW_FISH, solid_fins=True, loose_mask=True, sec=(0.7, 0.7), horn=dict(line=[[533, 10], [505, 195]]), fin_close=20, fin_border=22, tight_body=True, solid_close=5, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "hatatate": dict(name="ハタタテハゼ", length=0.07, width=0.5, **NEW_FISH, solid_fins=True, loose_mask=True, tight_body=True, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "debasuzume": dict(name="デバスズメダイ", length=0.07, width=0.4, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "fueyakko": dict(name="フエヤッコダイ", length=0.18, width=0.3, tail_lobes=True, tight_body=True, belly_clip=True, fit_trim=0.022, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "togecho": dict(name="トゲチョウチョウウオ", length=0.18, width=0.3, **NEW_FISH, tail_lobes=True, solid_fins=True, solid_close=3, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "abeny": dict(name="アベニーパファー", length=0.025, width=0.6, snout_keep=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "electricyellow": dict(name="エレクトリックイエロー", length=0.09, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "germanram": dict(name="ジャーマン・ブルー・ラム", length=0.06, width=0.4, **NEW_FISH, solid_fins=True, solid_close=3, body_clip=40, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "oscar": dict(name="オスカー", length=0.25, width=0.45, **NEW_FISH, tail_lobes=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "clownloach": dict(name="クラウンローチ", length=0.12, width=0.5, **NEW_FISH, solid_fins=True, loose_mask=True, tight_body=True, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "sterbai": dict(name="コリドラス・ステルバイ", length=0.055, width=0.6, **NEW_FISH, solid_fins=True, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "sumatra": dict(name="スマトラ", length=0.06, width=0.4, **NEW_FISH, solid_fins=True, solid_close=3, body_clip=40, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "zebradanio": dict(name="ゼブラダニオ", length=0.045, width=0.5, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "espei": dict(name="ラスボラ・エスパエ", length=0.035, width=0.4, **NEW_FISH, drop_thin=10, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "dwarfgourami": dict(name="ドワーフグラミー", length=0.06, width=0.35, **NEW_FISH, tail_lobes=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "blackmolly": dict(name="ブラックモーリー", length=0.065, width=0.45, fin_rim_trim=2, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "glowlight": dict(name="グローライトテトラ", length=0.035, width=0.45, fin_rim_trim=2, pect_solid="all", snout_keep=True, pect_img_solid=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "koi_kohaku": dict(name="錦鯉（紅白）", length=0.5, width=0.55, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "nijimasu": dict(name="ニジマス", length=0.3, width=0.5, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kinmedai": dict(name="キンメダイ", length=0.35, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "sanma": dict(name="サンマ", length=0.3, width=0.5, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "kuromaguro": dict(name="クロマグロ", length=0.9, width=0.6, solid_fins=True, loose_mask=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "kanpachi": dict(name="カンパチ", length=0.55, width=0.45, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "rurisuzume": dict(name="ルリスズメダイ", length=0.07, width=0.4, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # タテジマキンチャクダイ（2026-12-02 使う人「背びれの切れ端が独立してる」）：tail_lobes。背びれの後ろの端が尾の付け根より後ろまで伸び、
    # 付け根で切った端が尾びれの板の 1 枚になって、背びれと縦のすき間で離れていた
    "tatejima": dict(name="タテジマキンチャクダイ", length=0.30, width=0.35, tail_lobes=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kiirohagi": dict(name="キイロハギ", length=0.18, width=0.3, snout_keep=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "nanyouhagi": dict(name="ナンヨウハギ", length=0.25, width=0.35, tight_body=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "piranha": dict(name="ピラニア・ナッテリー", length=0.25, width=0.45, solid_fins=True, loose_mask=True, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "plush_blue": dict(name="ぬいぐるみのディスカス・青", length=0.175, width=0.45, solid_fins=True, tail_lobes=True, **{**NEW_FISH, "pect_img": None, "fin_no_white": False}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "plush_turq": dict(name="ぬいぐるみのディスカス・赤", length=0.19, width=0.45, solid_fins=True, tail_lobes=True, **{**NEW_FISH, "pect_img": None, "fin_no_white": False}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # 落書きのマダイ（2026-12-11 使う人「5, 10で作ってみて」。アニメ調の作風見本 refs/anime/e_kids1.png。紙の背景を Codex で暗い灰色に替えた）。
    # 絵なので胸びれは横の絵のまま（pect_img None）・膜の白の直しはしない（fin_no_white False）・クレヨンの塗り残しのすき間を埋める（solid_fins）
    "rakugaki": dict(name="落書きのマダイ", length=0.45, width=0.40, solid_fins=True, edge_in=12, snout_keep=True, **{**NEW_FISH, "pect_img": None, "fin_no_white": False}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # まるマダイ（2026-12-11 使う人「10はそのままだとおかしいのでちゃんと横からの画像にしてから」。作風見本 refs/anime/g_doodle2.png を Codex で真横に描き直した 2 案の A）。
    # 丸いマスコットなので体を厚く（width 0.7）、頭を丸く（head_taper 1.0・sec 楕円）。輪郭の線が太い（約 17 画素）ので、edge_in でなく line_fill 22（線の所を内側の色で埋める）。絵の魚の設定は落書きのマダイと同じ
    "chibidai": dict(name="まるマダイ", length=0.20, width=0.7, solid_fins=True, line_fill=22, mouth_join=True, head_taper=1.0, sec=(0.5, 0.5), tail_thin=0.85, tail_thin_from=0.62, snout_keep=True, **{**NEW_FISH, "pect_img": None, "fin_no_white": False}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "plush_tetra": dict(name="ぬいぐるみのカージナルテトラ", length=0.072, width=0.8, solid_fins=True, **{**NEW_FISH, "pect_img": None, "fin_no_white": False}, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "oikawa_female": dict(name="オイカワ（メス）", length=0.11, width=0.5, tight_body=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "oikawa_male": dict(name="オイカワ（オス・婚姻色）", length=0.14, width=0.5, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    # オイカワのオスの色違い（2026-12-11 使う人「今のオイカワglb版のオスとは違うglbのv2バージョンも」「模様は旧組み立てのオイカワオスを使う」
    # 「今のglb版の3Dモデルをそのまま使えるなら使って」）：形は oikawa_male の画像から（photo_from）、色と模様は旧組み立てのオスの画像
    # （refs/oikawa/gpt_male.webp）を見本に gen_recolor.sh で同じ輪郭のまま描き直した画像から
    "oikawa_male2": dict(photo_from="oikawa_male", name="オイカワ（オス・青緑）", length=0.14, width=0.5, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "discus_turq": dict(name="ディスカス（レッドターコイズ）", length=0.15, width=0.3, tail_lobes=True, body_clip=40, fin_rim_trim=2, anal_cut=[[1125, 510], [1132, 532], [1150, 545], [1170, 560], [1190, 578], [1203, 598], [1215, 620], [1220, 660], [1220, 800]], anal_full=True, snout_keep=True, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "discus_red": dict(name="ディスカス（レッドメロン）", length=0.15, width=0.3, tail_lobes=True, body_clip=40, fin_rim_trim=2, anal_cut=[[1080, 500], [1090, 525], [1115, 545], [1142, 570], [1170, 590], [1188, 605], [1205, 640], [1205, 820]], anal_full=True, snout_keep=True, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "discus_blue": dict(name="ディスカス（ブルーダイヤモンド）", length=0.15, width=0.3, tail_lobes=True, body_clip=40, fin_rim_trim=2, **{**NEW_FISH, "pect_img": None}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "cardinal": dict(name="カージナルテトラ", length=0.04, width=0.6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "platy": dict(name="プラティ", length=0.05, width=0.65, fin_rim_trim=2, fin_rows=320, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "ramynose": dict(name="ラミーノーズテトラ", length=0.045, width=0.6, solid_fins=True, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "neontetra": dict(name="ネオンテトラ", length=0.035, width=0.6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "yamame": dict(name="ヤマメ", length=0.20, width=0.6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    # ヤリタナゴ（2026-12-03 使う人が本物の画像を見せて「ヤリタナゴの色はこんな感じ」）：形は前の画像（yaritanago_base）から、色は recolor_fish.sh で描き直した画像から
    # （2026-12-03 使う人「この突起（下あごの先）とヤリタナゴの胸鰭が若干下めになってるからあとちょっとだけ上げて」「胸鰭の動きもおかしい。普通の魚みたいに動くように」）
    # snout_keep：口先の上の体を唇の線の 0.6mm 下へつぶすと（flattenAhead）、9cm の魚では下あごの先から下へ刃のような突起になった。
    # pect_own：横の画像の胸びれの付け根がお腹の丸み（体の高さの 82%）にあり、胸びれが体の横へ開かずお腹の下で振り子のように振れた
    "yaritanago": dict(photo_from="yaritanago_base", name="ヤリタナゴ", length=0.09, width=0.45, body_open=4, snout_keep=True, pect_own=dict(y=0.7, angle=-20), **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "motsugo": dict(name="モツゴ", length=0.08, width=0.6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    # 2026-12-13 追加（ParticlePixelPlayground の制作手法の検証）：タカハヤ。サワガニと同じ山地の渓流の小魚。Codex の生成画像から
    "ishigakikaeruuo": dict(name="イシガキカエルウオ", length=0.05, width=0.7, **NEW_FISH, swim=dict(lam=0.9, freq=2.2, amp=0.8, env=[0.02, -0.07, 0.17])),
    "takahaya": dict(name="タカハヤ", length=0.09, width=0.55, **NEW_FISH, swim=dict(lam=1.0, freq=2.2, amp=0.72, env=[0.015, -0.07, 0.16])),
    "medaka": dict(name="メダカ（ヒメダカ）", length=0.035, width=0.6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "ayu": dict(name="鮎", length=0.16, width=0.6, **NEW_FISH, swim=dict(lam=1.0, freq=2.4, amp=0.72, env=[0.015, -0.07, 0.16])),
    "pandacory": dict(name="コリドラス・パンダ", length=0.05, width=0.7, body_open=8, solid_fins=True, solid_close=5, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "dojou": dict(name="ドジョウ", length=0.12, width=0.9, body_open=8, **NEW_FISH, swim=dict(lam=0.7, freq=2.2, amp=0.9, env=[0.05, 0.0, 0.14])),
    "namazu": dict(name="ナマズ", length=0.50, width=0.8, body_open=6, fin_rim_trim=2, snout_keep=True, head_wide=dict(k=1.4, end=0.5), **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "blackbass": dict(name="ブラックバス", length=0.35, width=0.5, **NEW_FISH, swim=dict(lam=0.95, freq=1.8, amp=0.7, env=[0.02, -0.08, 0.16])),
    "yoshinobori": dict(name="ヨシノボリ", length=0.07, width=0.8, **NEW_FISH, swim=dict(lam=0.9, freq=2.0, amp=0.7, env=[0.02, -0.07, 0.16])),
    "wakin": dict(name="金魚（和金）", length=0.18, width=0.45, **NEW_FISH, snout_keep=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "ginbuna": dict(name="ギンブナ", length=0.20, width=0.45, **NEW_FISH, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # 錦鯉（2026-12-02 使う人「尾びれに謎の黒いものがついてる」）：tight_clip を外す。列ごとに埋めた魚の形で体を切ると、尾の付け根の上で体が
    # 尾びれの前の縁より上の背景まで角のように出て（15 画素）、背景の暗い色が尾の付け根の上に黒いかけらとして付いた
    "nishikigoi": dict(name="錦鯉", length=0.50, width=0.55, tight_body=True, **{**NEW_FISH, "tight_clip": False}, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kasago":  dict(name="カサゴ", length=0.22, width=0.62, swim=dict(lam=0.9, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "sawara":  dict(name="サワラ", length=0.80, width=0.62, swim=dict(lam=1.05, freq=1.5, amp=0.7, env=[0.01, -0.06, 0.15])),
    "hiramasa": dict(name="ヒラマサ", length=0.90, width=0.58, pect_up=0.019, swim=dict(lam=1.1, freq=1.4, amp=0.7, env=[0.01, -0.06, 0.15])),
    "magochi": dict(name="マゴチ", length=0.45, width=1.25, solid_fins=True, swim=dict(lam=0.85, freq=1.3, amp=0.65, env=[0.03, -0.06, 0.14])),
    "kurodai": dict(name="クロダイ", length=0.40, width=0.42, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # マダイ 2026-12-10：使う人「正面から見ると上と下のあごの先端がなくなってる」。口先を抜かない印を、作り直さずに glb の extras に足した
    # （public/fish/madai.glb・madai_lo.glb。元は refs/fish/old/madai_before_tip/）。作り直すときもこの 3 つを付ける
    "madai":   dict(name="マダイ", length=0.45, width=0.40, mouth_no_cut=True, jaw_single=True, snout_keep=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kihada":  dict(name="キハダ", length=1.00, width=0.70, solid_fins=True, loose_mask=True, finlets=True, swim=dict(lam=1.2, freq=1.6, amp=0.6, env=[0.005, -0.04, 0.14])),
    "onagagure": dict(name="尾長グレ", length=0.45, width=0.42, tail_thin=0.85, tail_overlap=8, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "kuchibuto": dict(tight_body=True, name="口太グレ", length=0.40, width=0.42, tail_thin=0.85, tail_overlap=8, solid_fins=True, loose_mask=True, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    "shibudai": dict(name="シブダイ", length=0.40, width=0.45, tail_overlap=8, swim=dict(lam=0.95, freq=1.6, amp=0.7, env=[0.02, -0.08, 0.16])),
    # 2026-11-28 MANUAL.md で作り直し（public/fish/v2/。前の glb は public/fish/katakuchi.glb（組み立ての魚から書き出したもの）のまま）
    "katakuchi": dict(name="カタクチイワシ", length=0.13, width=0.75, tight_body=True, **NEW_FISH, snout_keep=True, swim=dict(lam=1.0, freq=3.0, amp=0.72, env=[0.015, -0.07, 0.16])),
}


# ---------------- image helpers ----------------

def load_rgb(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3].copy()   # top row first
    bpy.data.images.remove(img)
    return a


def box_blur(a, r):
    out = a.astype(np.float32)
    for axis in (0, 1):
        pad = [(0, 0)] * out.ndim
        pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis, dtype=np.float64)
        n = out.shape[axis]
        out = ((np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis) - np.take(c, np.arange(n), axis=axis))
               / (2 * r + 1)).astype(np.float32)
    return out


def dilate(m, r):
    return box_blur(m.astype(np.float32), r) > 1e-3


def erode(m, r):
    return box_blur(m.astype(np.float32), r) > 0.999


def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def to_lin(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def bilinear(a, x, y):
    h, w = a.shape[:2]
    x = np.clip(x, 0, w - 1.001); y = np.clip(y, 0, h - 1.001)
    x0 = np.floor(x).astype(np.int64); y0 = np.floor(y).astype(np.int64)
    fx = x - x0; fy = y - y0
    if a.ndim == 3:
        fx = fx[..., None]; fy = fy[..., None]
    return ((a[y0, x0] * (1 - fx) + a[y0, x0 + 1] * fx) * (1 - fy)
            + (a[y0 + 1, x0] * (1 - fx) + a[y0 + 1, x0 + 1] * fx) * fy)


def components(mask, step=2):
    """Connected components (4-neighbour) on a downsampled mask. Returns list of full-res boolean masks,
    largest first."""
    m = mask[::step, ::step]
    h, w = m.shape
    lab = np.zeros((h, w), np.int32)
    flat = m.ravel()
    labf = lab.ravel()
    n = 0
    sizes = []
    for start in np.flatnonzero(flat):
        if labf[start]:
            continue
        n += 1
        q = deque([start]); labf[start] = n; cnt = 0
        while q:
            p = q.popleft(); cnt += 1
            y, x = divmod(p, w)
            for nb in ((p - w) if y > 0 else -1, (p + w) if y < h - 1 else -1, (p - 1) if x > 0 else -1,
                       (p + 1) if x < w - 1 else -1):
                if nb >= 0 and flat[nb] and not labf[nb]:
                    labf[nb] = n; q.append(nb)
        sizes.append(cnt)
    order = np.argsort(sizes)[::-1]
    out = []
    for k in order:
        small = lab == (k + 1)
        full = np.repeat(np.repeat(small, step, 0), step, 1)[:mask.shape[0], :mask.shape[1]] & mask
        out.append(full)
    return out


def align(ref, img):
    """Match size and integer translation of the edited photo to the original (phase correlation)."""
    H, W = ref.shape[:2]
    out = np.zeros_like(ref)
    h, w = min(H, img.shape[0]), min(W, img.shape[1])
    out[:h, :w] = img[:h, :w]
    if h < H:
        out[h:] = out[h - 1:h]
    if w < W:
        out[:, w:] = out[:, w - 1:w]
    la = ref @ np.array([0.3, 0.59, 0.11], np.float32); lb = out @ np.array([0.3, 0.59, 0.11], np.float32)
    la = la - la.mean(); lb = lb - lb.mean()
    Fc = np.fft.fft2(la) * np.conj(np.fft.fft2(lb))
    r = np.fft.ifft2(Fc / (np.abs(Fc) + 1e-9)).real
    dy, dx = np.unravel_index(np.argmax(r), r.shape)
    dy = dy - H if dy > H // 2 else dy
    dx = dx - W if dx > W // 2 else dx
    if abs(dy) <= 12 and abs(dx) <= 12 and (dy or dx):
        out = np.roll(np.roll(out, dy, 0), dx, 1)
    print("align shift", dy, dx)
    return out


def enclosed(m):
    """m に囲まれた穴（m の外で、m の入る箱の縁から m を通らずに行けない所）"""
    ys, xs = np.nonzero(m)
    if not len(ys):
        return np.zeros_like(m)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    sub = m[y0:y1, x0:x1]
    out = np.zeros_like(sub)
    out[0, :] = ~sub[0, :]
    out[-1, :] = ~sub[-1, :]
    out[:, 0] |= ~sub[:, 0]
    out[:, -1] |= ~sub[:, -1]
    while True:
        grown = out.copy()
        grown[1:] |= out[:-1]
        grown[:-1] |= out[1:]
        grown[:, 1:] |= out[:, :-1]
        grown[:, :-1] |= out[:, 1:]
        grown &= ~sub
        if (grown == out).all():
            break
        out = grown
    h = np.zeros_like(m)
    h[y0:y1, x0:x1] = ~sub & ~out
    return h


def poly_mask(poly, shape):
    """多角形（画素の (x, y)）の中の画素"""
    H, W = shape
    p = np.asarray(poly, float)
    m = np.zeros(shape, bool)
    q = np.roll(p, -1, 0)
    for y in range(max(0, int(p[:, 1].min())), min(H, int(p[:, 1].max()) + 1)):
        yc = y + 0.5
        cross = (p[:, 1] <= yc) != (q[:, 1] <= yc)
        if not cross.any():
            continue
        a, b = p[cross], q[cross]
        xs = np.sort(a[:, 0] + (yc - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1]))
        for x0, x1 in zip(xs[0::2], xs[1::2]):
            m[y, max(0, int(np.ceil(x0 - 0.5))):min(W, int(np.floor(x1 - 0.5)) + 1)] = True
    return m


# ---------------- analysis ----------------

class Fish:
    def __init__(self, sid):
        self.sid = sid
        self.cfg = SPECIES[sid]
        # crafted_tail：尾びれと体を、組み立ての魚（src/fish/crafted.ts）と同じく 3D の形でつなぐ（ノドグロ。使う人「尾びれの本体との接続が根本的に駄目」
        # 「codex で生成した画像は尾っぽと本体はシームレスに繋がってる。3D モデルの問題」「画像を切っちゃったらおかしい」。2026-11-26）。
        # 元の写真では尾の付け根と尾びれがつながっているので、形を合わせ、絵は切らずに同じ写真を貼る：
        #   1. 尾の付け根の体の輪郭は、元の写真の輪郭から取る（ひれを消した写真は、Codex が付け根を丸く・細く描き直していて、尾びれの板の付け根と
        #      高さが合わず段になった。_profile）
        #   2. 体は高さを保ったまま、幅だけ尾びれの始まる所（XB）で 0 まで薄くし、尾びれの板の面へすぼめる（tail_thin=1）
        #   3. 付け根の面の向きを、尾びれの膜の向き（真横）へなだらかにそろえる（光の当たり方の段を消す。build_body）
        #   4. 尾びれの板は体の中まで全長の 1.2% 入れる（tail_overlap。体の中の所も抜かない：bake）
        #   5. 体の絵の尾の付け根は、尾びれの板と同じ元の写真の同じ画素を貼る（ひれを消した写真の色から、なだらかに移す。bake）
        if self.cfg.get("crafted_tail"):
            self.cfg = dict(self.cfg, tail_thin=1.0)
        # photo_from（魚ごと。ニシキアナゴ 2026-11-29 使う人「今の3Dモデルをそのまま流用していい」）：形（輪郭・ひれ・目の所）は元の魚の写真
        # （refs/fish/<photo_from>.png・_nofins.png）から取り、色と模様だけをこの魚の写真（Codex が同じ輪郭で描き直したもの。gen_recolor.sh）から取る。
        # 写真の色の違い（帯模様の白い所が背景に近いなど）で形が変わらない
        pf = self.cfg.get("photo_from")
        self.src = load_rgb(REF + (pf or sid) + ".png")
        self.nof = load_rgb(REF + (pf or sid) + "_nofins.png")
        self.nof = align(self.src, self.nof)
        self._own = align(self.src, load_rgb(REF + sid + ".png")) if pf else None
        H, W = self.src.shape[:2]
        self.H, self.W = H, W
        border = np.concatenate([self.src[:12].reshape(-1, 3), self.src[-12:].reshape(-1, 3),
                                 self.src[:, :12].reshape(-1, 3), self.src[:, -12:].reshape(-1, 3)])
        self.bg = np.median(border, 0)
        self.fish = self._mask(self.src)
        # tight_body（体の黒いグレ）：ゆるい切り抜きは魚の形だけ。体の形（ひれを消した写真）に使うと、消し残りのうっすらした
        # ひれまで体になり、体とひれの境目がぎざぎざになる。体は普通に切り抜いて、中の穴（背景の色に近い黒いうろこ）を埋める
        self.body = self._mask(self.nof, loose=not self.cfg.get("tight_body"))
        # body must lie inside the fish silhouette
        if self.cfg.get("tight_body") and self.cfg.get("tight_clip"):
            # tight_clip：元の写真の魚の形も列ごとに埋めてから切る。暗い背中が暗い背景と見なされて元の写真の形がへこんでいると、
            # ひれを消した写真で埋めた背中をまた削り、背中のすじに段とこぶができた（マイワシ 2026-11-28）
            self.body &= dilate(self.fish | self._mask(self.src, loose=False), 3)
            if self.cfg.get("belly_clip"):
                # belly_clip（魚ごと）：体の真ん中の高さより下（お腹の側）は、元の写真の魚の形（列ごとに埋めない）で切る。列ごとに埋めると、
                # 腹びれとしりびれの間の背景までお腹になり、お腹の縁に背景の暗い色が帯になって貼られた（フエヤッコダイ 2026-11-28。
                # 頭の上の黒い所が背景に近く tight_body が要る魚）
                cols = self.body.any(0)
                ys = np.arange(self.H)[:, None]
                top = np.where(cols, np.argmax(self.body, 0), 0)
                bot = np.where(cols, self.H - 1 - np.argmax(self.body[::-1], 0), 0)
                lower = ys > (0.5 * (top + bot))[None, :]
                self.body &= ~lower | dilate(self.fish, 3)
            if self.cfg.get("fit_trim"):
                # fit_trim（魚ごと。tight_body の魚）：輪郭を当てはめた曲線が、ひれを消した写真の本当の背中より外へはみ出した所
                # （背景と同じ色で、外の背景からつながっている所）を体から外す。体の絵はひれを消した画像から取るので、はみ出した所に
                # 背景の暗い色が貼られ、背中に黒いしみができた（フエヤッコダイ 2026-11-28：頭の上の黒い所の後ろで曲線が背中より上へ）。
                # 頭の上の黒い所（背景との差 0.025〜0.09）は残るよう、背景との差 0.022 より小さい所だけ
                d = np.linalg.norm(box_blur(self.nof, 2) - self.bg, axis=-1)
                notbg = d >= float(self.cfg["fit_trim"])
                keep = notbg | enclosed(notbg)
                if self.cfg.get("fit_trim_x"):
                    # fit_trim_x=[x0, x1]（魚ごと。画像の画素の列）：外すのはこの列の間だけ。オトシンクルス 2026-12-03：口先の吸盤と
                    # 上の口先の間の暗いすき間だけ外したい。体全体に効かせると、胸びれの付け根の下のお腹の陰まで外れて、胸びれが下へ垂れた
                    x0, x1 = self.cfg["fit_trim_x"]
                    cols = np.zeros(self.W, bool)
                    cols[int(x0):int(x1) + 1] = True
                    keep |= ~cols[None, :]
                self.body &= keep
        else:
            # body_clip（魚ごと。画素）：体の形を元の写真の魚の形から何画素はみ出してよいか（ふつう 3）。ディスカス 2026-11-28：
            # 腹びれとしりびれの間は元の写真では背景で、ひれを消した写真の丸いお腹がそこで切られ、お腹に欠けた所ができた
            # （使う人「ディスカス全部腹の辺りに欠けてる部分があっておかしい」）。そこの体の絵は、ひれを消した写真の色
            self.body &= dilate(self.fish, int(self.cfg.get("body_clip", 3)))
        if self.cfg.get("body_low"):
            # body_low（魚ごと。画像の画素 [x, y] の折れ線）：ひれを消した画像の体の下の縁が本物より高い所で、体をこの線（ひれの骨が
            # 始まる所）まで下げる。足した所の色は元の画像（ウロコと付け根の白い筋）。シーバス 2026-12-08 使う人「尻びれの付け根の白い部分」：
            # Codex がしりびれを消したとき体の下を削って描き、体のウロコと付け根の白い筋の帯（最大 0.6 cm）がしりびれの部品に入って、
            # ひれと一緒に動く白い帯になった
            P = np.asarray(self.cfg["body_low"], float)
            add = np.zeros_like(self.body)
            for x in range(int(P[0, 0]), int(P[-1, 0]) + 1):
                col = np.flatnonzero(self.body[:, x])
                if not len(col):
                    continue
                yl = int(round(np.interp(x, P[:, 0], P[:, 1])))
                if yl > col[-1]:
                    add[col[-1] + 1:yl + 1, x] = self.fish[col[-1] + 1:yl + 1, x]
            self.body |= add
            # ひれを消した画像の前の体の縁には暗いふちが描かれていて、足した所との間に黒い細い線が残った。縁の上 5 画素も元の画像の色に
            grow = add.copy()
            for _ in range(5):
                grow[:-1] |= grow[1:]
            grow &= self.body
            self.nof[grow] = self.src[grow]
            print("body_low", int(add.sum()))
        if self.cfg.get("body_high"):
            # body_high（魚ごと。画像の画素 [x, y] の折れ線）：body_low の上の縁の版。ひれを消した画像の体の上の縁が本物より低い所で、体をこの線まで上げる。
            # ホウボウ 2026-12-11 使う人「尾びれと本体の付け根がボロボロ」：尾の付け根が本物より細く切られ、付け根の上の皮が背びれの部品の
            # 細い帯（尾びれの手前まで）になり、下の皮はどの部品にも入らず抜けていた（body_low と組で使う）
            P = np.asarray(self.cfg["body_high"], float)
            add = np.zeros_like(self.body)
            for x in range(int(P[0, 0]), int(P[-1, 0]) + 1):
                col = np.flatnonzero(self.body[:, x])
                if not len(col):
                    continue
                yh = int(round(np.interp(x, P[:, 0], P[:, 1])))
                if yh < col[0]:
                    add[yh:col[0], x] = self.fish[yh:col[0], x]
            self.body |= add
            grow = add.copy()
            for _ in range(5):
                grow[1:] |= grow[:-1]
            grow &= self.body
            self.nof[grow] = self.src[grow]
            print("body_high", int(add.sum()))
        comps = components(self.body)
        # 体の中の小さな穴（背景の色に近いつやなど）は埋める（尾長グレの背中のつや）
        self.body = comps[0] | enclosed(comps[0])
        if self.cfg.get("body_open"):
            # body_open（魚ごと）：体の形から細い出っぱり（あごの下のひげ）を取る（r 画素縮めて戻す）。ナマズ 2026-11-28：ひげが体として
            # 三角のかたまりになって下へ出た。ひげは体の絵としては残る
            r = int(self.cfg["body_open"])
            self.body = components(dilate(erode(self.body, r), r))[0]
        # 体の中は魚（背景に近いつやで魚の形に穴があいても、透けないように）
        self.fish = self.fish | self.body
        self._profile()
        self._fins()
        if self._own is not None:
            # photo_from：形を決め終えたので、色はこの魚の画像から（体の絵は体の内側から外へ広げるので、ひれを消した画像の代わりにも同じ画像）
            self.src = self._own
            self.nof = self._own.copy()
            if os.path.exists(REF + sid + "_nofins.png"):
                # この魚のひれを消した画像があれば、体の絵はそこから（クエ 2026-12-02：柄だけ描き直した画像をそのまま使うと、
                # 胸びれが体の絵に描き込まれた。ニシキアナゴは胸びれが小さく目立たなかった）
                self.nof = align(self.src, load_rgb(REF + sid + "_nofins.png"))
        if self.cfg.get("eel_fins"):
            self._eel_fins()
        self._eyes()

    def _eel_fins(self):
        """eel_fins（魚ごと。チンアナゴ 2026-11-29）：背びれ・しりびれを、体の背と腹の輪郭に沿った低い帯として作り直す。
        使う人「背びれはエラふきんからある。あと背びれがぶつ切りすぎる両端が」「腹びれはいらない」：写真のひれは薄すぎて途中からしか取れず、
        前と後ろの端が切り落としたように四角かった。しりびれは胸びれのすぐ後ろのお腹の下から始まり、腹びれに見えた（本物は肛門から）。
        dorsal・anal：始まる所（体の口先 0〜尾の先 1）。高さは写真のひれの高さ（列ごと、なめらかに）で、写真にひれが写っていない所は近くの高さ。
        両端は、ひれの長さの ramp（前）と 12%（後ろ。尾の先で 0）でなめらかにすぼめる。写真にひれが写っていない所の絵は、写真のひれのある列の
        骨の模様を高さに合わせて縦に伸び縮みして写す（列は ±period 画素の折り返しでくり返す）。新しいひれより外の写真のひれは背景の色にして消す"""
        e = self.cfg["eel_fins"]
        L = self.XB - self.XF
        xs = np.arange(self.W)
        top, bot = self.TOP(xs.astype(float)), self.BOT(xs.astype(float))
        yy = np.arange(self.H)[:, None]
        allfin = np.zeros(self.fish.shape, bool)
        for c in self.median:
            allfin |= c
        out = []
        src = self.src.copy()
        bgc = self.bg.astype(np.float32)
        for side, start in (("up", e.get("dorsal")), ("down", e.get("anal"))):
            if start is None:
                continue
            # 写真のひれの高さ（列ごと）
            if side == "up":
                above = allfin & (yy < top[None, :])
                hcol = np.where(above.any(0), top - np.argmax(above, 0), 0.0)
            else:
                below = allfin & (yy > bot[None, :])
                last = self.H - 1 - np.argmax(below[::-1], 0)
                hcol = np.where(below.any(0), last - bot, 0.0)
            x0 = self.XF + start * L
            x1 = self.XB
            inside = (xs >= x0) & (xs <= x1)
            good = inside & (hcol >= max(3.0, 0.5 * float(np.percentile(hcol[inside & (hcol > 0)], 70)) if (inside & (hcol > 0)).any() else 3.0))
            if not good.any():
                continue
            gx = np.flatnonzero(good)
            # なめらかな高さ（よい列の高さをならして、外はいちばん近いよい列の値）
            hs = np.interp(xs, gx, box_blur(hcol[gx].astype(np.float32)[:, None], 15)[:, 0])
            u = np.clip((xs - x0) / max(1.0, x1 - x0), 0, 1)
            ramp = float(e.get("ramp", 0.06))
            prof = ss(0.0, ramp, u) * (1 - ss(0.88, 1.0, u)) * inside
            H = hs * prof
            base = top if side == "up" else bot
            sgn = -1.0 if side == "up" else 1.0
            # 新しいひれの形：輪郭から外へ H まで（体の中へ 2 画素重ねる）
            d = (yy - base[None, :]) * sgn
            m = (d <= H[None, :]) & (d >= -2) & (H[None, :] >= 0.8)
            # 絵：写真にひれのある列（よい列）はそのまま。ほかは、いちばん近いよい列から折り返しでくり返した列の、同じ高さの割合の所
            period = int(e.get("period", 40))
            near = gx[np.clip(np.searchsorted(gx, xs), 0, len(gx) - 1)]
            k = np.abs(xs - near)
            donor = np.where(good, xs, near + np.where(xs < near, 1, -1) * (k % period))
            donor = np.clip(donor, gx.min(), gx.max())
            need = m & ~good[None, :] & (d > 0)
            ys, xx = np.nonzero(need)
            t = d[ys, xx] / np.maximum(H[xx], 1e-3)
            dx = donor[xx]
            dy = base[dx] + sgn * t * hcol[dx]
            src[ys, xx] = bilinear(self.src, dx.astype(np.float64), dy)
            # 新しいひれより外の、写真のひれ（ぶつ切りの端・腹びれに見えた所）は背景の色に
            old = allfin & (d > 0) & ~m
            src[old] = bgc
            out.append(m & ~(self.body & (d < -1)))
            print("eel_fins", side, int(x0), int(x1), "h", round(float(np.median(hs[inside])), 1), "repainted", int(need.sum()), "erased", int(old.sum()))
        self.src = src
        self.median = [c for c in out if c.any()]
        self.fish = (self.fish & ~allfin) | self.body
        for c in self.median:
            self.fish |= c

    def _mask(self, img, loose=True):
        diff = np.linalg.norm(img - self.bg, axis=-1)
        mx, mn = img.max(-1), img.min(-1)
        sat = (mx - mn) / np.maximum(mx, 1e-4)
        a = np.maximum(ss(0.05, 0.12, diff), ss(0.12, 0.25, sat) * ss(0.04, 0.08, diff))
        m = box_blur(a, 2) > 0.5
        if self.cfg.get("tight_body") and not loose:
            # 体の輪郭（いちばん上と下の画素）は正しく取れるので、列ごとに上から下までを体にする（背中の黒い所の穴が、
            # 輪郭につながっていても埋まる）
            # 背中の黒い所が輪郭まで届いて抜けた列は、上の端が体の中へ下がる。上と下の端を、下がった（上がった）所を外れとして
            # 除きながら、なめらかな曲線に当てはめる
            m = components(m)[0]
            cols = np.flatnonzero(m.any(0))
            x0, x1 = int(cols.min()), int(cols.max())
            xs = np.arange(x0, x1 + 1)
            top = np.array([np.flatnonzero(m[:, x])[0] if m[:, x].any() else np.nan for x in xs], float)
            bot = np.array([np.flatnonzero(m[:, x])[-1] if m[:, x].any() else np.nan for x in xs], float)
            u = (xs - x0) / max(1, x1 - x0)

            def fit(e, inward):
                ok = ~np.isnan(e)
                w = ok.astype(float)
                e0 = np.where(ok, e, 0)
                for _ in range(14):
                    c = np.polyfit(u, e0, 9, w=w + 1e-9)
                    f = np.polyval(c, u)
                    w = (ok & ((e0 - f) * inward < 2.5)).astype(float)
                return np.polyval(c, u)

            ft = fit(top, 1)
            fb = fit(bot, -1)
            yy = np.arange(m.shape[0])[:, None]
            out = np.zeros_like(m)
            out[:, x0:x1 + 1] = (yy >= ft[None, :] - 0.5) & (yy <= fb[None, :] + 0.5)
            return out | m
        if self.cfg.get("loose_mask") and loose:
            # 背景の色に近い黒っぽいひれ（キハダの尾びれ・小離鰭の黒い縁）：5 画素ぼかして、背景との差が 4.5/255 より大きい所も魚に
            # （Codex の写真の背景は無地で、ぼかすと差は 2/255 もない）
            loose = np.linalg.norm(box_blur(img, 2) - self.bg, axis=-1) > 4.5 / 255
            m |= erode(dilate(loose, 3), 3)
            m = components(m)[0]
            return m | enclosed(m)
        return components(m)[0]

    def _profile(self):
        cols = np.flatnonzero(self.body.any(0))
        self.XF, self.XB = float(cols.min()), float(cols.max())
        xs = np.arange(int(self.XF), int(self.XB) + 1)
        top = np.array([np.flatnonzero(self.body[:, x])[0] for x in xs], float)
        bot = np.array([np.flatnonzero(self.body[:, x])[-1] for x in xs], float)
        k = 7
        ker = np.ones(2 * k + 1) / (2 * k + 1)
        top_raw, bot_raw = top.copy(), bot.copy()
        pt = np.pad(top, k, mode="edge"); pb = np.pad(bot, k, mode="edge")
        top = np.convolve(pt, ker, "valid"); bot = np.convolve(pb, ker, "valid")
        sd = float(self.cfg.get("snout_detail", 0))
        if sd:
            # snout_detail（魚ごと。体長の割合）：口先からその長さまでは輪郭をならさない（3 画素だけ）。下あごが上あごより前へ出た魚では、
            # 上の輪郭が上唇の先で下あごの上の縁から上唇へ段になって上がる。15 画素でならすと段がなだらかな坂になって、上唇の先が削れ、
            # 上唇と下あごの間の背景が体に入った（シーバス 2026-12-08 使う人「下あごと上あごの大きさが合ってない」）
            k1 = 1
            ker1 = np.ones(2 * k1 + 1) / (2 * k1 + 1)
            t1 = np.convolve(np.pad(top_raw, k1, mode="edge"), ker1, "valid")
            b1 = np.convolve(np.pad(bot_raw, k1, mode="edge"), ker1, "valid")
            Lp = self.XB - self.XF
            w = ss(self.XF + 0.6 * sd * Lp, self.XF + sd * Lp, xs.astype(float))
            top = top * w + t1 * (1 - w)
            bot = bot * w + b1 * (1 - w)
        # body_inset（明るい背景で撮った魚）：体のふちの画素には背景の明るい色が混ざって、ふちと尾の付け根の切り口が白い線に光る。
        # 体の形をふちから少し内側で作る
        ins = float(self.cfg.get("body_inset", 0))
        if ins:
            top = top + ins
            bot = bot - ins
            self.XB -= ins
        bot = np.maximum(bot, top + 2)
        if self.cfg.get("crafted_tail"):
            # 尾の付け根の輪郭は元の写真の魚の形から（体の真ん中の行から上下へ続く所。離れた背びれ・しりびれの先は入れない）。
            # 体の後ろの端から全長の 8% 前から 4% 前までで、ひれを消した写真の輪郭からなだらかに移す
            fc0 = np.flatnonzero(self.fish.any(0))
            Lp0 = float(fc0.max() - fc0.min())
            w = ss(self.XB - 0.08 * Lp0, self.XB - 0.04 * Lp0, xs.astype(float))
            ft, fb = top.copy(), bot.copy()
            for i, x in enumerate(xs):
                if w[i] <= 0:
                    continue
                col = self.fish[:, x]
                mid = int(round((top[i] + bot[i]) / 2))
                if not col[mid]:
                    continue
                up = mid
                while up > 0 and col[up - 1]:
                    up -= 1
                dn = mid
                while dn < self.H - 1 and col[dn + 1]:
                    dn += 1
                ft[i], fb[i] = up, dn
            k2 = 3
            ker2 = np.ones(2 * k2 + 1) / (2 * k2 + 1)
            ft = np.convolve(np.pad(ft, k2, mode="edge"), ker2, "valid")
            fb = np.convolve(np.pad(fb, k2, mode="edge"), ker2, "valid")
            if self.cfg.get("fin_side"):
                # 元の写真の輪郭が、ひれを消した写真の輪郭より体長の 1% 以上外へ出る所は、そこまでに止める（背びれ・しりびれの後ろの端が
                # 尾の付け根につながっている魚で、その端まで体に入り、尾の付け根の上にとげが立った。和金 2026-11-28。NEW_FISH の魚だけ）
                # tail_lim（魚ごと）：ひれを消した写真の尾の付け根が本物より細い魚は、もっと外まで元の写真の輪郭を使う
                # （ホンソメワケベラ 2026-11-29：尾の付け根の下の角に欠け。差は体長の約 3%）
                lim = float(self.cfg.get("tail_lim", 0.01)) * Lp0
                ft = np.maximum(ft, top - lim)
                fb = np.minimum(fb, bot + lim)
            top = top * (1 - w) + ft * w
            bot = bot * (1 - w) + fb * w
        ej0 = REF + self.sid + "_eye.json"
        if os.path.exists(ej0):
            E0 = json.load(open(ej0, encoding="utf-8"))
            self._eye_ref = (float(E0["x"]), float(E0["r"]))
        cr = float(self.cfg.get("crown", 0))
        if cr and getattr(self, "_eye_ref", None):
            # crown（魚ごと。チンアナゴ 2026-11-29）：目の上の頭の輪郭を cr 画素上げる（写真では目の上の縁が背中の輪郭にほとんど接し、
            # 目玉の上の縁が頭のてっぺんの細い所に沿って左右の目がつながった。Codex に描かせた本物の横顔は、目の上に目の 2 割ほどの額がある）
            ex, er = self._eye_ref
            xf = xs.astype(float)
            bump = ss(self.XF, ex - er, xf) * (1 - ss(ex + 3 * er, ex + 9 * er, xf))
            top = top - cr * bump
        sr = float(self.cfg.get("snout_round", 0))
        if sr:
            # snout_round（魚ごと。チンアナゴ 2026-11-29 使う人「顔の部分から先端の辺りをもう少し丸みを持たせた可愛い感じに」）：口先を丸いドームに。
            # 写真の口先は目の前から細くなって前の面が平らに終わり、くちばしのようにとがって見えた。目の前（目の縁の少し前）の高さを保ったまま、
            # 口先へ |q|^sr + |h|^sr = 1 の曲線で閉じる（sr = 2 で楕円、大きいほどずんぐり丸い）。真ん中の高さは写真のまま（唇の線とそろう）。
            # 写真の輪郭より外へ出た所の色は、体の色を外へ広げた skin から（layers）
            hh = (bot - top) / 2
            cm = (bot + top) / 2
            ej = REF + self.sid + "_eye.json"
            if os.path.exists(ej):
                E = json.load(open(ej, encoding="utf-8"))
                Rr = max(4.0, float(E["x"]) - 1.2 * float(E["r"]) - self.XF)
            else:
                Rr = 2.0 * float(np.median(hh[: max(3, len(hh) // 20)]))
            d = xs - self.XF
            smid = self.cfg.get("snout_mid")
            if smid is None:
                H0 = float(np.interp(self.XF + Rr, xs, hh))
                q = np.clip((Rr - d) / Rr, 0, 1)
                dome = H0 * np.clip(1 - q ** sr, 0, 1) ** (1 / sr)
                m = d < Rr
                top = np.where(m, cm - dome, top)
                bot = np.where(m, cm + np.maximum(dome, 1.0), bot)
            else:
                # snout_mid・snout_top（魚ごと。チンアナゴ 2026-11-29 使う人「顔エリア全体をもっと本物レベルに」）：口先の先端を体の真ん中でなく
                # 唇の線の高さ（上から snout_mid の割合）に置き、上のドームは目の前の縁より snout_top 倍長く（額から口先へなだらかに下る）、
                # 下のドームは目の前の縁から。Codex に描かせた本物の横顔は、口先が唇の高さで丸くとがり、上の輪郭が長く下る弾丸の形だった
                # （真ん中の高さで閉じた楕円は、前の面が縦に平らで、あごの角が出た）
                Rt = Rr * float(self.cfg.get("snout_top", 1.0))
                ym = float(np.interp(self.XF + Rr, xs, top + float(smid) * (bot - top)))
                Ht = ym - float(np.interp(self.XF + Rt, xs, top))
                Hb = float(np.interp(self.XF + Rr, xs, bot)) - ym
                qt = np.clip((Rt - d) / Rt, 0, 1)
                qb = np.clip((Rr - d) / Rr, 0, 1)
                top = np.where(d < Rt, ym - Ht * np.clip(1 - qt ** sr, 0, 1) ** (1 / sr), top)
                bot = np.where(d < Rr, ym + np.maximum(Hb * np.clip(1 - qb ** sr, 0, 1) ** (1 / sr), 1.0), bot)
                H0 = (Ht + Hb) / 2
            print("snout_round", round(Rr, 1), round(H0, 1))
        self._xs, self._top, self._bot = xs.astype(float), top, bot
        fc = np.flatnonzero(self.fish.any(0))
        self.snout_px, self.tail_px = float(fc.min()), float(fc.max())
        self.S = self.cfg["length"] / (self.tail_px - self.snout_px)
        self.X0 = (self.snout_px + self.tail_px) / 2
        self.Z0 = float(np.mean((top + bot) / 2))
        self.width = self.cfg["width"]
        self.flat = bool(self.cfg.get("flat"))

    def TOP(self, x):
        return np.interp(x, self._xs, self._top)

    def BOT(self, x):
        return np.interp(x, self._xs, self._bot)

    def HW(self, x):
        d = (self.BOT(x) - self.TOP(x)) / 2
        u = (np.asarray(x, float) - self.XF) / (self.XB - self.XF)
        # round the snout and the peduncle a little thinner than the depth would say
        # head_taper（魚ごと。チンアナゴ 2026-11-29 使う人「顔エリア全体をもっと本物レベルに」）：口先を細くする所を、体長の 8% でなく
        # 口先から目の中心の後ろ head_taper × 目の半径まで（体の長い魚では体長の 8% が頭全体より長く、頭が上から見て刃のように薄く、
        # 目玉が頭の幅より外へ飛び出した。Codex に描かせた本物の頭は、目の所でもう体と同じ太さで、口先へ丸くすぼまる）
        ht = self.cfg.get("head_taper")
        end = 0.08
        if ht and getattr(self, "_eye_ref", None):
            ex, er = self._eye_ref
            end = max(0.005, (ex + float(ht) * er - self.XF) / (self.XB - self.XF))
        taper = ss(0.0, end, u) * 0.7 + 0.3
        if ht and getattr(self, "_eye_ref", None):
            # 上から見た口先を、細い先端へすぼめず、口先で丸く閉じる楕円に（幅は目の後ろの深さで決め、口先の深さでは割らない。
            # 深さも口先へ細くなるので、掛けると先がとがった）
            xe = self.XF + end * (self.XB - self.XF)
            de = (self.BOT(xe) - self.TOP(xe)) / 2
            qq = np.clip(1 - u / end, 0, 1)
            ell = np.sqrt(np.clip(1 - qq ** 2, 0, 1))
            back = 1 - 0.35 * ss(0.8, 1.0, u)
            thin = float(self.cfg.get("tail_thin", 0))
            if thin:
                # head_taper の魚にも tail_thin を（まるマダイ 2026-12-11 使う人「しっぽと体の付け根がいわかんある」：丸い体が厚いまま
                # 終わり、尾びれの板との間に大きな平らな切り口と折れ目が出た）。tail_thin_from（体長の割合）から細くする
                back = back * (1 - thin * ss(float(self.cfg.get("tail_thin_from", 0.86)), 1.0, u))
            return np.where(u < end, np.maximum(de * self.width * ell, 0.8), np.maximum(d * self.width * back, 0.8))
        taper = taper * (1 - 0.35 * ss(0.8, 1.0, u))
        hwd = self.cfg.get("head_wide")
        if hwd:
            # head_wide（魚ごと。dict(k=, end=)）：頭の幅を深さの width 倍のさらに k 倍に（口先から end（体長の割合）の 6 割までそのまま、end で 1 倍へ）。
            # ナマズ 2026-12-03 使う人「顔の辺りの3Dモデルがおかしい」：本物の頭は上下に平たく横に広いのに、体と同じ割合の幅で、
            # 前から見て丸く、上から見て細かった
            e = float(hwd.get("end", 0.25))
            taper = taper * (1 + (float(hwd.get("k", 1.5)) - 1) * (1 - ss(0.6 * e, e, u)))
        # tail_thin（尾の付け根の太い魚。グレ）：体の後ろの端を、本物より薄く尾びれの板へ向かってすぼめる。
        # 太いまま切ると、切り口の面に光が当たって白く光り、尾びれとのつなぎ目に見える
        thin = float(self.cfg.get("tail_thin", 0))
        if thin:
            taper = taper * (1 - thin * ss(0.86, 1.0, u))
        return np.maximum(d * self.width * taper, 0.8)

    def section(self, x, t):
        x = np.asarray(x, float); t = np.asarray(t, float)
        top, bot, hw = self.TOP(x), self.BOT(x), self.HW(x)
        # sec（魚ごと）：断面の形 (下の指数, 上の指数)。0.5 で楕円、上の指数が大きいと背中が尾根にとがる。チンアナゴ 2026-11-29：
        # 前から見た本物の頭は卵形（背中が丸く、あごの下が少しすぼまる）で、ふつうの (0.45, 0.7) では船のへさきのような尾根が立った
        p, q = (0.5, 0.5) if self.flat else tuple(self.cfg.get("sec", (0.45, 0.7)))
        v = np.cos(t)
        vs = (p - q) / (p + q)
        norm = (1 + vs) ** p * (1 - vs) ** q
        shape = np.clip(1 + v, 0, 2) ** p * np.clip(1 - v, 0, 2) ** q / norm
        bx = float(self.cfg.get("box", 0))
        if bx:
            # box（魚ごと。ハコフグ 2026-11-29）：箱の体。断面を角の丸い四角（超楕円 |v|^n + |w|^n = 1、n = box）にする。
            # 箱は体の前から box_end（口先 0〜尾 1）までで、その後ろの尾柄はふつうの丸い断面へなだらかに戻す
            u = (x - self.XF) / (self.XB - self.XF)
            e = float(self.cfg.get("box_end", 0.8))
            n = 2 + (bx - 2) * (1 - ss(e - 0.06, e + 0.04, u))
            sq = np.clip(1 - np.abs(v) ** n, 0, 1) ** (1 / n)
            shape = np.where(u < e + 0.04, sq * (1 - ss(e - 0.06, e + 0.04, u)) + shape * ss(e - 0.06, e + 0.04, u), shape)
        yp = bot + (top - bot) * (1 + v) / 2
        return yp, np.sign(np.sin(t)) * hw * shape

    def surface_y(self, x, y):
        top, bot = self.TOP(x), self.BOT(x)
        v = np.clip(2 * (y - bot) / (top - bot) - 1, -1, 1)
        _, side = self.section(x, np.arccos(v))
        return np.abs(side) * self.S

    def to_m(self, x, y):
        return (self.X0 - np.asarray(x, float)) * self.S, (self.Z0 - np.asarray(y, float)) * self.S

    def _is_caudal(self, c):
        """尾びれの部品か：体の後ろの端より後ろへ出ている。tail_lobes の魚は、さらに付け根の真ん中の高さを通る部品だけ"""
        if np.flatnonzero(c.any(0)).max() <= self.XB + 2:
            return False
        if not self.cfg.get("tail_lobes"):
            return True
        yc = int(round(0.5 * (float(self.TOP(np.array([self.XB]))[0]) + float(self.BOT(np.array([self.XB]))[0]))))
        x0, x1 = int(min(self.W - 1, self.XB + 3)), int(min(self.W, self.XB + 12))
        return bool(c[max(0, yc - 3):yc + 4, x0:x1].any())

    def _fins(self):
        fin = self.fish & ~dilate(self.body, 2)
        area = self.fish.sum()
        # 体の輪郭のすぐ外の細い帯（輪郭の暗いふち）は、ひれではない。尾の付け根や喉で輪郭が急に曲がる所では、
        # ひれの板の上に縦の線として残るので、体の近くの細い所（6 画素より細い）は外す
        near = dilate(self.body, 8)
        thin = near & ~dilate(erode(fin, 3), 3)
        if self.cfg.get("fin_wrap"):
            # fin_wrap（ウナギの仲間）：尾の先の近く（体長の 8%）は細い所も外さない。ウツボ 2026-12-02 使う人「尻尾の先の方がヒレと上手く
            # 繋がってなくて不自然…終端がぶつぎり」：背びれ・しりびれが尾の先へ細くなる所で切れ、とがった先がどの部品にも入らず、
            # 体の先の切り口が見えた。外さなければ、背びれ・尾の先・しりびれが 1 枚につながる
            thin &= (np.arange(self.W) < self.XB - 0.08 * (self.XB - self.XF))[None, :]
        fin = fin & ~thin
        self.median = [c for c in components(fin) if c.sum() > 0.003 * area]
        # 尾の付け根の上を細く伝って、後ろの背びれ（しりびれ）と尾びれが 1 枚につながることがある（アジ）。1 枚のままだと、
        # 背びれが尾びれと見なされて畳めないので、尾びれの付け根（体の後ろの端）で切り分ける
        cut = np.abs(np.arange(self.W) - self.XB) <= 2
        if self.cfg.get("caudal_cut"):
            # caudal_cut（魚ごと。画像の画素 [x, y] の折れ線、上から下へ）：尾びれが細くなる尾の先を上下から包む魚（ポリプテルス 2026-12-03）。
            # 付け根の縦の線で切ると、背びれ側は下の fin_side で体長の 3% 手前で止まり、その間の体の上下の膜がどの部品にも入らず、
            # 尾びれの前にすき間が開いた。切る所を縦の線で前にずらすと、いちばん後ろの小離鰭の途中で切れ、後ろ半分が尾びれの切れ端になった。
            # 行ごとに線より前を背びれ・しりびれ、後ろを尾びれにする（線は小離鰭の後ろの縁に沿わせ、体の下は尾びれの前の端）。fin_side では止めない
            P = np.asarray(sorted(self.cfg["caudal_cut"], key=lambda q: q[1]), float)
            xcc = np.interp(np.arange(self.H), P[:, 1], P[:, 0])
            cut = np.abs(np.arange(self.W)[None, :] - xcc[:, None]) <= 1
        else:
            cut = cut[None, :]
        split = []
        for c in self.median:
            xs = np.flatnonzero(c.any(0))
            # fin_wrap（ウナギの仲間）：背びれ・尾びれ・しりびれは 1 枚のまま（尾の付け根で切ると、切れ目のすき間が尾の先に開いた）
            if xs.min() < self.XB - 0.1 * (self.XB - self.XF) and xs.max() > self.XB + 2 and not self.cfg.get("fin_wrap"):
                print("split fin at tail base", int(xs.min()), int(xs.max()))
                parts = [p for p in components(c & ~cut) if p.sum() > 0.003 * area]
                ymid_xb = 0.5 * (float(self.TOP(np.array([self.XB]))[0]) + float(self.BOT(np.array([self.XB]))[0]))
                if self.cfg.get("anal_cut") and np.nonzero(c)[0].mean() > ymid_xb:
                    # anal_cut（魚ごと。画像の画素 [x, y] の折れ線、上から下へ）：しりびれが尾びれの下の端の手前に重なってつながる魚（琉金・ランチュウ
                    # 2026-12-02 使う人「尻びれと尾びれが根本的に切り抜きミスってる」）。尾の付け根の縦の線で切ると、尾びれの下の端がしりびれの板に入り、
                    # しりびれの後ろも尾びれの前も縦にまっすぐ切れた。しりびれの後ろの縁に沿った線で分ける（行ごとに線より前がしりびれ。
                    # 線の上・下の端より外の行は端の点の x）。お腹側の部品（重心が尾の付け根の真ん中より下）だけ。背びれは tail_lobes のまま
                    P = np.asarray(sorted(self.cfg["anal_cut"], key=lambda q: q[1]), float)
                    xc = np.interp(np.arange(self.H), P[:, 1], P[:, 0])
                    left = np.arange(self.W)[None, :] < xc[:, None]
                    parts = [p for p in components(c & left) + components(c & ~left) if p.sum() > 0.003 * area]
                    print("anal_cut", [(int(np.flatnonzero(p.any(0)).min()), int(np.flatnonzero(p.any(0)).max())) for p in parts])
                    if self.cfg.get("anal_full"):
                        # anal_full（魚ごと）：anal_cut で分けたしりびれの後ろの端を、下の fin_side の「尾の付け根の 3% 手前で止める」で切らない
                        # （出目金 2026-12-03：しりびれの丸い後ろの縁が尾の付け根の少し前で縦にまっすぐ切れた。分け目は anal_cut の線で決まっている）
                        split += parts
                        continue
                elif self.cfg.get("tail_lobes"):
                    # 背びれ・しりびれの後ろの端が尾の付け根より後ろまで伸びる魚（ディスカス 2026-11-28）：付け根で切ると、その端が尾びれと別の
                    # 「尾の付け根より後ろの部品」になり、どれも尾びれの板として作られた（アトラスに尾びれが 3 枚）。尾びれは付け根の真ん中の高さを
                    # 通る部品だけにして、ほかの端は切れ目の向こうの背びれ・しりびれにつなぎ直す
                    right = [p for p in parts if np.flatnonzero(p.any(0)).max() > self.XB + 2]
                    left = [p for p in parts if np.flatnonzero(p.any(0)).max() <= self.XB + 2]
                    caud = [p for p in right if self._is_caudal(p)]
                    if not caud:
                        # 尾びれを含まない部品（尾の付け根の後ろまで伸びた背びれだけ）は切らない
                        left, right = [c], []
                    for lobe in [p for p in right if not any(p is q for q in caud)]:
                        # 前の部分の後ろの端は、体のすぐ外の細い所を外す処理で付け根の近くが削れていることがあるので、12 画素まで離れていてもつなぐ
                        touch = [k for k, p in enumerate(left) if (dilate(p, 12) & dilate(lobe, 12)).any()]
                        if touch:
                            k = touch[0]
                            # 間を埋める所に尾びれを入れない（元の部品は尾びれも含む。入れると、しりびれの板に尾びれの四角いかけらが付いた）
                            tailm = dilate(np.any(np.stack(caud), 0), 2)
                            near_cut = (np.abs(np.arange(self.W) - self.XB) <= 6)[None, :]
                            left[k] = left[k] | lobe | (c & ~tailm & near_cut & dilate(left[k], 12) & dilate(lobe, 12))
                        else:
                            left.append(lobe)
                    parts = caud + left
                if self.cfg.get("fin_side") and not self.cfg.get("fin_wrap") and not self.cfg.get("caudal_cut"):
                    # （fin_wrap（魚ごと。ウナギの仲間）：背びれ・尾びれ・しりびれが 1 枚につながる魚は止めない。止めると尾の先の丸い板との間にすき間が開いた）
                    # 尾びれでない方（背びれ・しりびれ）の後ろの端は、尾の付け根から体長の 3% 手前で止める（尾の付け根の上に
                    # 細く伸びた残りが、とげのように立った。和金 2026-11-28。NEW_FISH の魚だけ）
                    stop = np.arange(self.W)[None, :] > self.XB - 0.03 * (self.XB - self.XF)
                    parts = [p if np.flatnonzero(p.any(0)).max() > self.XB + 2 else p & ~stop for p in parts]
                    parts = [p for p in parts if p.sum() > 0.003 * area]
                split += parts
            else:
                split.append(c)
        self.median = split
        if self.cfg.get("drop_thin"):
            # drop_thin（魚ごと）：どこも r 画素より細い部品（ひれでなく、ひれを消した写真の体の縁が少し内側にずれて残った体の皮の細い帯）は
            # ひれにしない。ラスボラ・エスパエ 2026-11-28：尾の付け根の背中に沿って細い帯が背びれのような板になった
            r = int(self.cfg["drop_thin"])
            for c in self.median:
                print("fin part", int(np.flatnonzero(c.any(0)).min()), int(np.flatnonzero(c.any(0)).max()), "thick>" + str(r), bool(erode(c, r).any()))
            self.median = [c for c in self.median if erode(c, r).any()]
        if self.cfg.get("fin_open"):
            # fin_open（魚ごと）：小さいひれ（あぶらびれなど。魚の 1.6% より小さい尾びれでない部品）から、r 画素より細い所を切り落として
            # いちばん大きなかたまりだけ残す。ペンギンテトラ 2026-11-29：あぶらびれが背中に沿った細い帯とつながり、尾の付け根の上まで薄い板が伸びた
            r = int(self.cfg["fin_open"])
            out = []
            for c in self.median:
                if not self._is_caudal(c) and c.sum() < 0.016 * area:
                    o = c & dilate(erode(c, r), r + 1)
                    cs = sorted(components(o), key=lambda p: -p.sum())
                    if cs and cs[0].sum() > 0.001 * area:
                        print("fin_open", int(c.sum()), "->", int(cs[0].sum()))
                        c = cs[0]
                out.append(c)
            self.median = out
        if self.cfg.get("fin_close"):
            # fin_close（魚ごと。画素）：膜が背景の灰色に近く、ひれの形に大きな抜けがある魚（マダラ 2026-12-02 使う人「ヒレに穴が開いてる箇所いくつか」）。
            # 抜けが付け根（体の縁）まで届くと、付け根を列ごとに埋める処理（下）が抜けた列を飛ばし、付け根に四角い切れ込みができた。
            # ひれの形を体の縁ごと r 画素ふくらませて縮めて閉じ、ひれと体に囲まれた抜けも埋める（ほかのひれの所には広げない）
            r = int(self.cfg["fin_close"])
            bd = dilate(self.body, 3)
            out = []
            for k, c in enumerate(self.median):
                others = np.zeros_like(c)
                for j, o in enumerate(self.median):
                    if j != k:
                        others |= dilate(o, 2)
                near_c = dilate(c, r)
                c2 = c | (erode(dilate(c | (bd & near_c), r), r) & ~self.body & ~others)
                c2 |= enclosed(c2 | bd) & near_c & ~self.body & ~others
                # 画像の端から r 画素の所には足さない（ふくらませて縮めると画像の端まで埋まる。モンガラカワハギ 2026-12-03：尾びれの後ろの端と
                # 画像の右の端の間の背景が尾びれに入り、尾の先に灰色の四角いかけら）
                inner = np.zeros_like(c); inner[r:-r, r:-r] = True
                c2 = c | (c2 & inner)
                print("fin_close", int(c.sum()), "->", int(c2.sum()))
                out.append(c2)
            self.median = out
        if self.cfg.get("fin_border"):
            # fin_border（魚ごと。画素）：画像の端からこの画素の所はひれに入れない（尾びれの先が画像の端の近くまである魚で、端の背景の
            # 明るさのむらがひれの形に入り、尾の先に灰色の四角いかけらが付いた。モンガラカワハギ 2026-12-03）
            b = int(self.cfg["fin_border"])
            inner = np.zeros(self.fish.shape, bool); inner[b:-b, b:-b] = True
            self.median = [p for c in self.median for p in components(c & inner) if p.sum() > 0.003 * self.fish.sum()]
        self.horn_mask = None
        if self.cfg.get("horn"):
            # horn（魚ごと。dict(line=[[x, y], [x, y]])。モンガラカワハギ 2026-12-03 使う人「角は一本の角です。これは動かないように」）：
            # 画像の第 1 背びれは大きなとげの後ろに小さなとげが 2 本並ぶ。line（とげの先 → 付け根の後ろ、画像の画素）より後ろを切り捨てて
            # 大きなとげ 1 本にし、立てる・畳む・はためくのない硬い板にする（_FIN の重みを -1。サイトはこの板にひれの動きを付けない）
            P = np.asarray(sorted(self.cfg["horn"]["line"], key=lambda q: q[1]), float)
            xl = np.interp(np.arange(self.H), P[:, 1], P[:, 0])
            y0, y1 = int(P[0, 1]), int(P[-1, 1])
            for k, c in enumerate(self.median):
                ys, xs = np.nonzero(c)
                if not ((ys >= y0) & (ys <= y1) & (np.abs(xs - xl[ys]) < 8)).any():
                    continue
                keep = c & (np.arange(self.W)[None, :] <= xl[:, None])
                # とげの先から画像の上の端まで、1〜2 画素の細い筋が付いていた（切り抜きの残り）。細い所を落とす
                keep = keep & dilate(erode(keep, 2), 3)
                cs = sorted(components(keep), key=lambda p: -p.sum())
                print("horn", int(c.sum()), "->", int(cs[0].sum()))
                self.median[k] = cs[0]
                self.horn_mask = cs[0]
                break
        # 付け根の近く（体から体長の 1.5% まで）で、骨の間の膜が抜けて体の側へ開いた切れ目やくぼみ（ブリの後ろの背びれ、
        # メバルの背びれの棘とやわらかい所の間）は、ひれの形に入れる（d 画素ふくらませて縮める。layers で不透明にする）
        d = self.base_fill = max(2, int(round(0.015 * (self.tail_px - self.snout_px))))
        near_body = dilate(self.body, d) & ~self.body
        filled = []
        for c0 in self.median:
            c = c0
            # 尾びれ（体の後ろの端より後ろへ出ている）は、尾の付け根との間のくぼみを埋めない。
            # tail_overlap（尾の付け根の太い魚）：尾びれの板を体の後ろの端に重ねる（体の切り口と板の間の数画素のすき間から、
            # 向こうが細い線に透けて見えた）。体の後ろの端から tail_overlap 画素まで、魚の形の中を板に入れる
            if self._is_caudal(c):
                ov = int(self.cfg.get("tail_overlap", 0))
                if self.cfg.get("crafted_tail"):
                    ov = max(ov, int(round(0.012 * (self.tail_px - self.snout_px))))
                if ov:
                    xs = np.arange(self.W)[None, :]
                    c = c | (self.fish & (xs >= self.XB - ov) & (xs <= self.XB + 2 * ov) & dilate(c | self.body, 2))
                if self.cfg.get("crafted_tail"):
                    # 体の後ろの端より後ろ（板を体の中へ入れる所から）の写真の魚の形は、全部尾びれの板に入れる。体のすぐ外の細い帯を外す処理（上）で、
                    # 尾びれが広がり始める上下の角が板から欠け、体の輪郭と尾びれの縁の間に小さな切れ込みが見えた（ノドグロ。使う人「ここだけ直せば完璧」）
                    xs = np.arange(self.W)[None, :]
                    add = self.fish & (xs >= self.XB - ov)
                    if self.cfg.get("tail_lobes"):
                        # 背びれ・しりびれの後ろの端（つなぎ直した所）は尾びれの板に入れない。尾びれのすぐそば（6 画素）だけを足し、
                        # ほかのひれの所を外したあとの小さな穴・切れ込みはふさぐ（階段形の切れ込みに、絵のにじみが筋になって見えた）
                        add = add & dilate(c, 6)
                        for o in self.median:
                            if o is not c0:
                                add = add & ~o
                        c = c | add
                        c = erode(dilate(c, 3), 3) & ~sum((o for o in self.median if o is not c0), np.zeros_like(c0)).astype(bool)
                        c = c | enclosed(c)
                    c = c | add
                if self.cfg.get("fin_wrap"):
                    # fin_wrap（ウナギの仲間）：背びれ・尾びれ・しりびれが 1 枚で、尾びれと見なされて付け根を埋めていなかった
                    # （マアナゴ 2026-12-02 使う人「ヒレが体と隙間が大量にある」：背びれ・しりびれと体の間に、体の長さいっぱいの黒い線）
                    cols = (c & near_body).any(0)
                    c = c | (erode(dilate(c | self.body, d), d) & near_body & cols[None, :])
                filled.append(c)
                continue
            cols = (c & near_body).any(0)
            c = c | (erode(dilate(c | self.body, d), d) & near_body & cols[None, :])
            if self.cfg.get("fin_side"):
                # 付け根を埋める所は、ひれのある側（背中側かお腹側）だけ。上の埋め方は同じ列の逆側の縁のくぼみも拾い、
                # 背びれの板がお腹の下まで伸びて（四角います目が体の高さいっぱい）、お腹の縁に背びれの切れ端ができた（クロムツ 2026-11-27）
                yy = np.arange(self.H)[:, None]
                xc = np.clip(np.arange(self.W), self.XF, self.XB)
                mid = 0.5 * (self.TOP(xc) + self.BOT(xc))[None, :]
                ys = np.nonzero(c)[0]
                xs = np.nonzero(c)[1]
                up = ys.mean() < float(np.mean(mid[0, np.clip(xs, 0, self.W - 1)]))
                c = c & ((yy < mid) if up else (yy > mid))
                c = max(components(c), key=lambda p: p.sum())
            filled.append(c)
        self.median = filled
        if self.cfg.get("fin_rim_trim"):
            # fin_rim_trim（魚ごと。画素）：ひれの外の縁の白いふち（画像の白い線）を外す。ウツボ 2026-12-02 使う人「先の方は尻尾が白いのも不自然」：
            # 背びれ・しりびれの白いふちが尾の先で集まり、先が白く見えた。
            # 形：魚の外形から r 画素の帯を外す（外形はなめらかなので縁もなめらか。白い画素で切ると、骨の筋に沿ってのこぎりの歯になった）
            # 色：体のそばで残る白い画素（尾の先の付け根を埋めた所）は、まわりのひれの色で塗る（make_plate）
            r = int(self.cfg["fin_rim_trim"])
            # 外形は、魚の形に囲まれた抜け（膜の斑点が背景の色に近く抜けた画素）を埋めてから測る。ポリプテルス 2026-12-03：
            # 暗い背景で小離鰭の黒い斑点が抜け、そのまわりも縁として削られて、板に四角い穴が開いた
            cut = dilate(~(self.fish | enclosed(self.fish)), r) & ~dilate(self.body, 1)
            out = []
            for c in self.median:
                cs = components(c & ~cut)
                out.append(max(cs, key=lambda p: p.sum()) if cs else c)
            self.median = out
            kept = np.any(np.stack(self.median), 0)
            lum = self.src.mean(-1)
            sat_ = (self.src.max(-1) - self.src.min(-1)) / np.maximum(self.src.max(-1), 1e-4)
            white = dilate((lum > 0.55) & (sat_ < 0.2), 1)
            near = dilate(np.any(np.stack(filled), 0), 3) & ~erode(self.body, 1)
            self._rim = near & ~kept & ~self.body          # 透明度 0・色を埋める
            self._recol = near & white & ~self._rim        # 色だけ埋める
            self._white = white                             # 尾の付け根で元の画像を読むとき、白い画素は読まない（bake の crafted_tail）
            print("fin_rim_trim", int(self._rim.sum()), int(self._recol.sum()))
            self.fish = (self.fish & ~np.any(np.stack(filled), 0)) | kept
        if self.cfg.get("fin_taper"):
            # fin_taper（魚ごと。体長の割合）：背びれ・しりびれの前の端を、低い所からなめらかに高くする。マアナゴ 2026-12-02 使う人
            # 「上と下のヒレの終端がぶつ切りになってる」：画像のひれが前の端から全部の高さで始まり、四角く切れて見えた。
            # 前の端から ramp の間、輪郭から外へ出す高さを、その先のふつうの高さ × なめらかな 0→1 までに削る（付け根は残す）
            ramp = float(self.cfg["fin_taper"]) * (self.XB - self.XF)
            xs = np.arange(self.W)
            xc = np.clip(xs, self.XF, self.XB).astype(float)
            top, bot = self.TOP(xc), self.BOT(xc)
            yy = np.arange(self.H)[:, None]
            mid = 0.5 * (top + bot)[None, :]
            out = []
            for c in self.median:
                for up in (True, False):
                    part = c & ((yy < mid) if up else (yy > mid))
                    cols = np.flatnonzero(part.any(0))
                    if len(cols) < 3 * ramp:
                        continue
                    x0 = int(cols.min())
                    if up:
                        h = top - np.argmax(part, 0)
                    else:
                        h = (self.H - 1 - np.argmax(part[::-1], 0)) - bot
                    far = (xs >= x0 + ramp) & (xs <= x0 + 3 * ramp) & part.any(0)
                    hf = float(np.percentile(h[far], 50)) if far.any() else 0.0
                    allowed = np.where(xs < x0 + ramp, hf * ss(0.0, 1.0, (xs - x0) / ramp), np.inf)
                    d = (top[None, :] - yy) if up else (yy - bot[None, :])
                    cut = part & (d > allowed[None, :]) & (d > 0)
                    print("fin_taper", "up" if up else "down", x0, round(hf, 1), int(cut.sum()))
                    c = c & ~cut
                out.append(c)
            self.median = out
        # pectoral: the photos differ inside the body where the fin was painted out
        # compare low frequencies only: the edit also redraws scale detail everywhere
        d = np.abs(box_blur(self.src, 6) - box_blur(self.nof, 6)).sum(-1)
        inner = erode(self.body, 6)
        dv = d[inner]
        thr = max(0.06, float(np.percentile(dv, 97)) * 0.35) if dv.size else 0.06
        cand = (box_blur(d, 3) > thr) & inner
        comps = [c for c in components(cand) if c.sum() > 0.003 * area]
        self.pect = None
        self.pect_base = None
        body_area = self.body.sum()
        # no_pect（魚ごと）：胸びれの無い魚（ウツボ 2026-11-29）。写真の違いから胸びれを探さない（体の模様を胸びれとまちがえた）
        for c in ([] if self.flat or self.cfg.get("no_pect") else comps):        # a flatfish's small pectoral stays painted on the skin
            ys, xs = np.nonzero(c)
            u = (xs.mean() - self.XF) / (self.XB - self.XF)
            # (and are not a long strip along the flank, where the edit only redrew a stripe or the lateral line)
            strip = (xs.max() - xs.min()) > 4 * (ys.max() - ys.min())
            if u < 0.55 and c.sum() < 0.2 * body_area and not strip:   # pectorals sit behind the head, and are not huge
                # fill small holes so the fin is one solid sheet
                self.pect = (erode(dilate(c, 12), 12) | c) & erode(self.body, 2)
                break
        # Codex に聞いた胸びれの輪郭（refs/fish/<id>_pect.json、写真の画素）があれば、その形で切り抜く（写真の違いから取った形は、
        # 周りの体の皮ごとでこぼこになる）。体の外へ出た所も胸びれにして、縦のひれからは外す
        pj = REF + self.sid + "_pect.json"
        if os.path.exists(pj) and not self.cfg.get("no_pect"):
            yy, xx = np.mgrid[0:self.H, 0:self.W]
            xc = np.clip(xx, self.XF, self.XB)
            in_outline = (yy >= self.TOP(xc)) & (yy <= self.BOT(xc)) & (xx >= self.XF) & (xx <= self.XB)
            # 体の輪郭の中はそのまま（魚の写る所は、体の暗い斑点で穴が開いている）、外は魚の写る所だけ
            pm = erode(poly_mask(json.load(open(pj))["poly"], self.fish.shape), 1) & (in_outline | self.fish)
            if self.cfg.get("pect_solid"):
                # pect_solid（魚ごと。コイ 2026-11-29）：体の外へ出た胸びれの、膜が背景に近くて「魚の写る所」から抜けた穴を埋める
                # （明るい灰色の背景で暗い灰色の透けた膜。穴の所は、サイトで膜が筋だけ残った房に見えた）。色は胸びれだけの画像から取るので、
                # 輪郭に囲まれた穴は胸びれにしてよい。輪郭の縁につながる欠けはそのまま
                pp = erode(poly_mask(json.load(open(pj))["poly"], self.fish.shape), 1)
                edge = dilate(~pp, 1)
                for h in components(pp & ~pm):
                    if not (h & edge).any():
                        pm = pm | h
                if self.cfg.get("pect_solid") == "all":
                    # pect_solid="all"（魚ごと。アカヒレ 2026-12-03）：輪郭の縁につながる欠けも埋めて、Codex の輪郭の中を全部胸びれに。
                    # 暗い背景で透明な膜の胸びれは、骨の先の間の膜が下の縁から抜け、サイトで外側が筋だけの房になった。
                    # 輪郭が骨の先に合っている（_pectcheck.png）魚だけに使う
                    pm = pm | pp
            self.pect = pm
            self.pect_base = json.load(open(pj)).get("base")
            # 胸びれを抜くと、重なっていたひれ（カサゴの腹びれ）が切れ切れになるので、分け直して小さなかけらは捨てる
            # （かけらは体の下に細い板として残り、縦の線に見えた）
            if self.cfg.get("pect_swallow"):
                # pect_swallow（魚ごと）：胸びれの輪郭がほとんどを覆うひれの部品は、残りも胸びれの一部として捨てる。トビウオ 2026-11-29：
                # 背中の上へ伸びた翼の胸びれの上の縁が、輪郭の外に帯として残り、背中に立つ板になった
                self.median = [c for c in self.median if (c & pm).sum() < 0.5 * c.sum()]
            self.median = [p for c in self.median for p in components(c & ~dilate(pm, 3))]
            self.median = [c for c in self.median if c.sum() > 0.003 * area]
            if self.cfg.get("pelvic_reach") or self.cfg.get("fin_reach"):
                # pelvic_reach（魚ごと。アイナメ 2026-12-02 使う人「腹びれが浮いてる」）：腹びれの付け根が胸びれの下に隠れて写っている魚。
                # 見えている所だけで板にすると、体のお腹の縁と板の上の端の間に、胸びれのあった分のすき間ができて浮いて見えた。
                # 体より下に離れて始まるひれの部品は、上の端から体のお腹の縁まで、間が胸びれ（の近く）だけの列を板に足す（色はそこに写っている胸びれ）
                pmd = dilate(pm, 4)
                self.pelvic_add = np.zeros(self.fish.shape, bool)
                out = []
                for c in self.median:
                    ys, xs = np.nonzero(c)
                    # fin_reach（魚ごと）：体に付いたひれでも、列ごとに上の端と体のお腹の縁の間が胸びれだけなら埋める（ミノカサゴ 2026-12-03
                    # 使う人「ここに穴が開いてる」：画像では胸びれの骨の先がしりびれの付け根の前に重なり、そこが体にもひれにも入らず穴になった）
                    if not self.cfg.get("fin_reach") and ys.min() < float(self.BOT(float(xs.mean()))) - 2:
                        out.append(c); continue
                    c2 = c.copy(); n = 0
                    for x in np.unique(xs):
                        yt = int(ys[xs == x].min()); yb = int(float(self.BOT(float(x)))) - 2
                        if yt > yb and pmd[yb:yt, x].all():
                            c2[yb:yt, x] = True; n += 1
                            # 足した所の色は、その列の腹びれの膜を、足した高さだけ上へずらして写す。前は上の端の少し内側の 1 画素を縦にのばしていて、
                            # そこに写った胸びれ・体の茶色が縦の筋になった（使う人「腹びれの上の方に体の色が混じってる」2026-12-02）
                            hh = yt - yb
                            rows = np.clip(np.arange(yb, yt) + hh + 6, 0, c.shape[0] - 1)
                            ok = c[rows, x]
                            fb = int(min(yt + 6, c.shape[0] - 1))
                            self.src[yb:yt, x] = np.where(ok[:, None], self.src[rows, x], self.src[fb, x])
                    if self.cfg.get("fin_reach"):
                        # 胸びれの骨の先が重なっていた所が、ひれと体に囲まれた穴として残った（ミノカサゴのしりびれの前）→ 囲まれた所も埋める
                        hole = enclosed(c2 | dilate(self.body, 3)) & dilate(c2, 12) & ~self.body
                        if hole.any():
                            c2 = c2 | hole; n += 1
                            print("fin_reach hole", int(hole.sum()))
                    if n:
                        c2 = erode(dilate(c2, 2), 2) | c2
                        self.pelvic_add |= c2 & ~c
                    print("pelvic_reach", n, "columns")
                    out.append(c2)
                self.median = out
        po = self.cfg.get("pect_own")
        if po and self.pect is not None:
            self._pect_own(po)
        # 小離鰭（マグロ類の、後ろの背びれ・しりびれから尾の付け根までの小さなひれの列）：1 つずつは小さく、上で捨てられるので、
        # 上と下でまとめて 1 枚ずつのひれにする（finlets）。すき間は写真のまま透かす（付け根を埋めると帯に見える）
        self.finlets = []
        if self.cfg.get("finlets"):
            mid = lambda x: 0.5 * (self.TOP(x) + self.BOT(x))
            groups = {1: np.zeros(self.fish.shape, bool), -1: np.zeros(self.fish.shape, bool)}
            for c in components(fin):
                n = c.sum()
                if not (0.0001 * area < n <= 0.003 * area):
                    continue
                ys, xs = np.nonzero(c)
                cx = xs.mean()
                if not (self.XF + 0.55 * (self.XB - self.XF) < cx < self.XB):
                    continue
                if not (c & dilate(self.body, 6)).any():
                    continue
                groups[1 if ys.mean() < mid(cx) else -1] |= c
            for g in groups.values():
                if g.sum() > 0:
                    self.median.append(g)
                    self.finlets.append(g)
            print("finlets", [int(g.sum()) for g in self.finlets])
        print("pect thr", round(thr, 3), "found", self.pect is not None,
              int(self.pect.sum()) if self.pect is not None else 0, "body", int(body_area))

    def _pect_own(self, po):
        """pect_own（魚ごと。dict(y=, angle=, scale=, dx=)）：胸びれの形を、横の画像の胸びれでなく胸びれだけの画像（refs/fish/<id>_pect.png）
        から取り、横の画像の上の決めた所に付け直す。ニホンウナギ 2026-12-03 使う人「胸鰭が下気味」「胸鰭だけ別に作って付けて欲しい」：
        横の画像の胸びれは体の下の方から下へ垂れていて、お腹の下にはみ出し、後ろから見ると細い棒が下がって見えた。
        付け根の真ん中：横の画像の今の付け根の x（+ dx 画素）で、体の上の縁から高さの y の割合の所。向き：後ろへ、上へ angle 度。
        長さ：横の画像の胸びれ（付け根の真ん中からいちばん遠い先まで）の scale 倍。色は paste_pect が同じ対応で胸びれだけの画像から貼る"""
        img = bpy.data.images.load(REF + self.sid + "_pect.png", check_existing=False)
        w, h = img.size
        a = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1].copy()
        bpy.data.images.remove(img)
        rgb = a[..., :3]
        border = np.concatenate([rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3), rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3)])
        pbg = np.median(border, 0)
        if pbg.max() > 0.2:
            sm = components(box_blur(ss(0.04, 0.10, np.linalg.norm(rgb - pbg, axis=-1)), 2) > 0.5)[0]
        else:
            sm = components(box_blur(ss(0.03, 0.10, rgb.max(-1)), 2) > 0.5)[0]
        sm = sm | enclosed(sm)
        ys, xs = np.nonzero(sm)
        sb = np.array([xs.min(), ys[xs < xs.min() + 0.04 * (xs.max() - xs.min())].mean()], np.float64)
        # src_base=[x, y]：胸びれだけの画像の付け根（骨が集まる所）を手で。ミノカサゴ 2026-12-03 使う人「胸鰭の付け方がおかしい。ヒレのここら辺が付け根」：
        # 下の骨が付け根より前（左）へ垂れた胸びれでは、いちばん左の列（垂れた骨の先）を付け根と取り違え、本当の付け根の絵が背中の近くに浮いた
        if po.get("src_base"):
            sb = np.array(po["src_base"], np.float64)
        P = np.stack([xs, ys], -1).astype(np.float64)
        dd = P - sb
        st = P[np.argmax((dd * dd).sum(-1))]
        Ls = float(np.linalg.norm(st - sb)); us = (st - sb) / Ls
        ns = np.array([-us[1], us[0]])
        # 横の画像の胸びれの長さと付け根
        if self.pect_base:
            db = np.mean(np.array(self.pect_base, np.float64), 0)
        else:
            ys, xs = np.nonzero(self.pect)
            db = np.array([xs.min(), ys[xs < xs.min() + 0.04 * (xs.max() - xs.min())].mean()], np.float64)
        ys, xs = np.nonzero(self.pect)
        Lt = float(np.sqrt(((np.stack([xs, ys], -1) - db) ** 2).sum(-1).max())) * float(po.get("scale", 1.0))
        bx = float(db[0] + po.get("dx", 0.0))
        tp, bt = float(self.TOP(bx)), float(self.BOT(bx))
        # y・angle を "keep" にすると、横の画像の胸びれの付け根の高さ・向き（付け根の真ん中 → いちばん遠い先）のまま。ミノカサゴ 2026-12-03：
        # 骨が指のように分かれた胸びれは、横の画像と胸びれだけの画像で骨の位置が合わず、骨の間に胸びれだけの画像の背景（黒）が貼られた
        B = np.array([bx, db[1] if po.get("y") == "keep" else tp + float(po.get("y", 0.5)) * (bt - tp)])
        if po.get("angle") == "keep":
            P2 = np.stack([xs, ys], -1).astype(np.float64)
            dt = P2[np.argmax(((P2 - db) ** 2).sum(-1))] - db
            ut = dt / np.linalg.norm(dt)
        else:
            ang = math.radians(float(po.get("angle", 10.0)))
            ut = np.array([math.cos(ang), -math.sin(ang)])      # 頭は左：後ろは +x、上は -y
        nt = np.array([-ut[1], ut[0]])
        R = int(Lt * 1.3) + 4
        y0, y1 = max(0, int(B[1]) - R), min(self.H, int(B[1]) + R)
        x0, x1 = max(0, int(B[0]) - R), min(self.W, int(B[0]) + R)
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float64)
        d0, d1 = xx - B[0], yy - B[1]
        r = d0 * ut[0] + d1 * ut[1]; t = d0 * nt[0] + d1 * nt[1]
        k = Ls / Lt
        qx = np.rint(sb[0] + (r * us[0] + t * ns[0]) * k).astype(int)
        qy = np.rint(sb[1] + (r * us[1] + t * ns[1]) * k).astype(int)
        ok = (qx >= 0) & (qx < w) & (qy >= 0) & (qy < h)
        pm = np.zeros(self.fish.shape, bool)
        pm[y0:y1, x0:x1] = ok & sm[np.clip(qy, 0, h - 1), np.clip(qx, 0, w - 1)]
        pm = components(pm)[0]
        print("pect_own base", np.round(B, 1), "len", round(Lt, 1), "px", int(pm.sum()), "(was", int(self.pect.sum()), ")")
        # 置いた胸びれが胸びれだけの画像より欠けたら止める。ホウボウ 2026-12-12：大きな扇を下へ向けて置き、横の画像の下の端より下が
        # 何の知らせもなく捨てられ、扇の後ろの縁がまっすぐ切れた（使う人「なぜ胸鰭をぶつ切りにしたの？」）。画像の外へはみ出したら、
        # angle・y で画像の中に収まる向き・場所に置く（水槽での向きはあとで変えられる）
        want = float(sm.sum()) / (k * k)
        keep = float(pm.sum()) / max(want, 1.0)
        print("pect_own kept", round(keep * 100, 1), "% of the pect image")
        if keep < 0.97:
            raise RuntimeError("pect_own: the placed pect lost %.0f%% (outside the side image or split); change angle / y" % ((1 - keep) * 100))
        self.pect = pm
        self.pect_base = [[B[0], B[1] - 1.0], [B[0], B[1] + 1.0]]
        # direct（paste_pect）：形と同じ対応（回して縮めるだけ）で絵を読むために残す
        self._pect_own_tf = (B, ut, nt, sb, us, ns, k)

    def _eyes(self):
        lum = box_blur(self.src @ np.array([0.3, 0.59, 0.11], np.float32), 3)
        x1 = self.XF + 0.2 * (self.XB - self.XF)
        h, w = lum.shape
        yy, xx = np.mgrid[0:h, 0:w]
        region = erode(self.body, 4) & (xx < x1)
        if not self.flat:
            # eyes sit in the middle band of the head, below the dark back and above the jaw
            tp = self.TOP(np.clip(xx, self.XF, self.XB)); bt = self.BOT(np.clip(xx, self.XF, self.XB))
            region &= (yy > tp + 0.18 * (bt - tp)) & (yy < tp + 0.55 * (bt - tp))
        self.eyes = []
        cand = np.where(region, lum, 9.0)
        for _ in range(2 if self.flat else 1):
            k = int(np.argmin(cand))
            ey, ex = divmod(k, w)
            depth = self.BOT(ex) - self.TOP(ex)
            r = float(np.clip(depth * (0.07 if self.flat else 0.11), 6, 80))
            # Codex に聞いた目（refs/fish/<id>_eye.json、写真の画素の中心と半径）があれば、それを使う（いちばん暗い所は瞳で、
            # 目は瞳より大きく、瞳が真ん中にあるとは限らない。タチウオは黒目のまわりの金色が広く、目玉がずれて小さく見えた）
            ej = REF + self.sid + "_eye.json"
            if os.path.exists(ej) and not self.flat:
                e = json.load(open(ej))
                ex, ey, r = int(round(e["x"])), int(round(e["y"])), float(e["r"])
            self.eyes.append((float(ex), float(ey), r))
            cand[max(0, ey - int(3 * r)):ey + int(3 * r), max(0, ex - int(3 * r)):ex + int(3 * r)] = 9.0
        if self.cfg.get("flat_eyes"):
            # flat_eyes（魚ごと。アカエイ 2026-12-02）：平たい魚の 2 つの目を写真の画素 (x, y, r) で決める
            # （いちばん暗い所を 2 つ探すと、目のすぐ後ろの噴水孔（目より暗い）を目にした）
            self.eyes = [(float(x), float(y), float(r)) for x, y, r in self.cfg["flat_eyes"]]

    # ---------- texture layers ----------
    def layers(self):
        inside = erode(self.body, 3)
        # line_fill（魚ごと。絵の魚 2026-12-11 まるマダイ）：輪郭の線が太い絵（約 17 画素）は、体の絵の色を、輪郭から line_fill 画素
        # 内側の色だけで作り、線の所は内側の色を外へ広げて埋める（線の色が口先の正面に輪になり、尾の付け根に帯になった。
        # edge_in の折り返しは口先で上と下の線がつながり、口の線の端を口先の周り一面に読んだ）
        lf = int(self.cfg.get("line_fill", 0))
        fill_in = erode(self.body, 3 + lf) if lf else inside
        img = to_lin(self.nof)
        lum = img @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        if lf:
            # 縁から 2 × line_fill の帯の中の暗い線（口の線の端が輪郭につながる所）も、広げる元にしない（口の線の端の色が
            # 口先の正面一面にぼやけて広がり、正面から見て口のまわりが黒ずんだ）
            band = self.body & ~erode(self.body, 3 + 2 * lf)
            fill_in = fill_in & ~(band & dilate(lum < 0.1, 3))
        img = np.clip(lum[..., None] + (img - lum[..., None]) * 1.1, 0, 1) ** 1.04
        filled = img * fill_in[..., None]
        wgt = fill_in.astype(np.float32)
        for r in (2, 4, 8, 16, 32, 64):
            fb = box_blur(filled, r); wb = box_blur(wgt, r)
            need = wgt < 0.5
            filled = np.where(need[..., None], fb / np.maximum(wb, 1e-4)[..., None], filled)
            wgt = np.where(need, (wb > 1e-3).astype(np.float32), wgt)
        if lf and self.cfg.get("mouth_join"):
            # mouth_join（魚ごと。まるマダイ 2026-12-11 使う人「口がつながってないのが変。前から見たら変」）：絵の口の線は輪郭の線に
            # つながっていて、line_fill で輪郭と一緒に消え、前から見て左右の口の線が口先で切れた。口の線が輪郭へ入る所（縁から
            # line_fill〜2 × line_fill の帯の、体の前の 4 分の 1）の線の縦の色の並びを、そのまま口先の端まで横へのばす
            band2 = erode(self.body, 3 + lf) & ~erode(self.body, 3 + 2 * lf)
            xs = np.arange(img.shape[1])[None, :]
            front = xs < self.XF + 0.25 * (self.XB - self.XF)
            dm = band2 & front & (lum < 0.1)
            ys_, xs_ = np.nonzero(dm)
            if len(ys_):
                y0, y1 = int(ys_.min()) - 4, int(ys_.max()) + 5
                xr = int(xs_.min()) + 2
                x0 = max(0, int(self.XF) - 30)
                # 帯の中は元の絵の口の線に戻し（広げる元から外した所。そのままだと線と口先の間にすき間）、その前を口先まで横へのばす
                xb = xr + 2 * lf + 12
                filled[y0:y1, xr:xb] = img[y0:y1, xr:xb]
                filled[y0:y1, x0:xr] = img[y0:y1, xr:xr + 1]
                print("mouth_join rows", y0, y1, "from x", xr, "to", x0)
        self.skin = filled.astype(np.float32)
        if self.cfg.get("eye_fill"):
            self.fill_eyes()
        self.skin_blur = box_blur(self.skin, 10)
        self.inside = inside.astype(np.float32)
        # fin plate: un-premultiplied colour over the backdrop, alpha from the fin masks
        src = to_lin(self.src)
        diff = np.linalg.norm(self.src - self.bg, axis=-1)
        mx, mn = self.src.max(-1), self.src.min(-1)
        sat = (mx - mn) / np.maximum(mx, 1e-4)
        a_bg = np.maximum(np.clip((diff - 0.03) / 0.18, 0, 1), np.clip((sat - 0.1) / 0.15, 0, 1) * ss(0.05, 0.1, diff))
        finm = np.zeros(self.fish.shape, np.float32)
        holes = np.zeros(self.fish.shape, bool)
        for c in self.median:
            finm = np.maximum(finm, box_blur(dilate(c, 2).astype(np.float32), 1))
            # 囲まれた穴と、縁のすき間で外へつながった小さな穴（暗い斑点。4 画素ふくらませて 5 画素縮めて埋まる所）
            holes |= enclosed(c) | (erode(dilate(c, 4), 5) & ~c)
        alpha = finm * a_bg
        rim = getattr(self, "_rim", None)
        if rim is not None:
            # fin_rim_trim：削った白いふちは、形の外へ広げた透明度にも入れない（縁に白っぽいにじみが残った。ウツボ 2026-12-02）
            alpha = np.where(rim, 0.0, alpha)
        # ひれに囲まれた穴は埋める
        alpha = np.maximum(alpha, box_blur(holes.astype(np.float32), 1) * 0.9)
        # 膜に模様があって透けないひれ（マゴチ）は、縁の 2 画素より内側を不透明に（黒い斑点が背景の色に近く、透けて穴に見える）
        solid = np.zeros(self.fish.shape, np.float32)
        if self.cfg.get("solid_fins"):
            for c in self.median + ([self.pect] if self.pect is not None else []):
                # 形の穴が縁のすき間で外へつながっていることがあるので、閉じてから（8 画素ふくらませて 10 画素縮める）。
                # 小離鰭の列は閉じない（ひれの間のすき間が埋まって帯になる）
                if any(c is f for f in self.finlets):
                    solid = np.maximum(solid, box_blur(erode(c, 2).astype(np.float32), 1))
                    continue
                # 黒っぽいひれ（キハダの尾びれ）は大きな斑の穴が開くので、solid_close 画素ふくらませて閉じる（省けば 8）
                r = self.cfg.get("solid_close", 8)
                closed = erode(dilate(c, r), r + 2)
                solid = np.maximum(solid, box_blur((closed | enclosed(closed) | erode(c, 2)).astype(np.float32), 1))
            alpha = np.maximum(alpha, solid * 0.95)
        # 縦のひれの付け根の近く（体から体長の 1.5% まで）は不透明に。付け根の膜が薄くて背景が透ける所（ブリの後ろの背びれ、
        # メバルの背びれ）は、体とひれの間に穴や縦の切れ目が開いて見えた
        # （骨の間の膜が抜けた切れ目は、_fins でひれの形に入れてある）
        d = self.base_fill
        base = np.zeros(self.fish.shape, bool)
        for c in self.median:
            base |= c & dilate(self.body, d)
        if getattr(self, "pelvic_add", None) is not None:
            # pelvic_reach で伸ばした腹びれの上の所は、付け根の帯として不透明にしない（写真の色のまま不透明に貼られ、透けた腹びれの上に
            # 茶色の帯が見えた。使う人「腹びれの上の方に体の色が混じってる」2026-12-02）。腹びれのほかの所と同じ透け方にする
            base &= ~self.pelvic_add
        base_w = box_blur(base.astype(np.float32), max(1, d // 4))
        alpha = np.maximum(alpha, base_w * 0.95)
        solid = np.maximum(solid, base_w)
        if self.pect is not None:
            # 体の上は不透明に近く、体の外へ出た所（マゴチの大きな胸びれなど）は縦のひれと同じく写真の透け具合
            # 体の上かどうかは、体の写真の色ではなく体の輪郭の上下で（体の暗い斑点を背景と見て、ひれに穴が開くので）
            yy, xx = np.mgrid[0:self.H, 0:self.W]
            xc = np.clip(xx, self.XF, self.XB)
            in_outline = (yy >= self.TOP(xc)) & (yy <= self.BOT(xc)) & (xx >= self.XF) & (xx <= self.XB)
            on_body = self.pect & in_outline
            alpha = np.maximum(alpha, box_blur(on_body.astype(np.float32), 2) * 0.92)
            # pect_solid：体の外の膜の透け具合も、背景との差（膜が背景に近いと透明になる）でなく、ほぼ不透明に（色は胸びれだけの写真）
            a_off = np.maximum(a_bg, 0.9) if self.cfg.get("pect_solid") else a_bg
            alpha = np.maximum(alpha, box_blur((self.pect & ~in_outline).astype(np.float32), 1) * a_off)
            self._pect_on_body = on_body
        bgl = to_lin(self.bg)
        col = (src - bgl * (1 - a_bg[..., None])) / np.maximum(a_bg[..., None], 0.05)
        # 不透明にした所と埋めた穴は、背景を引かずに写真の色のまま（暗い斑点で背景を引くと、色が明るく跳ね上がる）
        solid = np.maximum(solid, box_blur(holes.astype(np.float32), 1))
        col = col * (1 - solid[..., None]) + src * solid[..., None]
        # 明るい灰色の背景（#lightbg）の写真だけ（暗い背景のノドグロでは、膜の色を骨の色へ寄せると膜が赤くまだらになり、尾の付け根のウロコが消えた）
        light_bg = float(np.mean(self.bg)) > 0.35
        if self.cfg.get("fin_no_white") and light_bg:
            # ひれの白っぽい所（クロムツ 2026-11-27 使う人「ヒレの白っぽい場所が多い」）。明るい灰色の背景（#lightbg）の写真で、透けた膜に
            # 背景の灰色が混ざって明るく写り、solid_fins でそのまま不透明に貼っていた。
            # 1. 膜（背景との差が小さい所）：背景の色を引くと、背景より少し明るい膜はもっと白くなる。膜の色は、まわりの骨（背景との差が大きく、
            #    確かな色）の色をしみ出させた色へ、背景に近いほど強く寄せる（暗い背景で撮った写真の膜のように、骨の色の透けた膜になる）
            outb = ~dilate(self.body, 2)
            finpx = np.zeros(self.fish.shape, bool)
            for c in self.median:
                finpx |= c
            # ひれに囲まれた膜の穴（背景の色のまま埋めた所）も入れる（尾びれの真ん中に白い筋として残った。クロムツ）
            finpx |= holes
            finpx &= outb
            # 尾びれの付け根（体の後ろの端から全長の 2.5% まで）は、尾の付け根の銀色のウロコが写っている。そこを確かな色として膜へ広げると、
            # 尾びれの真ん中に白い筋が出た（クロムツ）。付け根の近くは触らず、色を取る所にもしない
            xs_ = np.arange(self.W)[None, :]
            tail_band = (xs_ > self.XB - 0.02 * (self.XB - self.XF)) & (xs_ < self.XB + 0.025 * (self.XB - self.XF))
            finpx &= ~tail_band
            sure = (finpx & (a_bg > 0.8)).astype(np.float32)
            fc = col * sure[..., None]
            fw = sure.copy()
            for rr in (2, 4, 8, 16):
                bc = box_blur(fc, rr); bw = box_blur(fw, rr)
                need = finpx & (fw < 0.5) & (bw > 1e-3)
                fc = np.where(need[..., None], bc / np.maximum(bw, 1e-4)[..., None], fc)
                fw = np.where(need, 1.0, fw)
            ray = box_blur(fc, 3) / np.maximum(box_blur(fw, 3), 1e-4)[..., None]
            t = (1 - np.clip((a_bg - 0.15) / 0.6, 0, 1)) * finpx
            # 尾びれの付け根の帯の外は、帯の端から全長の 3.5% かけてだんだん効かせる（急に効くと、付け根のウロコと骨の色の所の間に
            # まっすぐな縦の境目ができた。体も背景に近い灰色のイシダイ 2026-11-28）
            Lf = self.XB - self.XF
            tail_w = np.where(xs_ > self.XB, ss(self.XB + 0.025 * Lf, self.XB + 0.06 * Lf, xs_.astype(np.float32)), 1.0)
            t = t * tail_w
            # 写真の膜の細かい明暗（筋）は少し残す
            Ls = src @ np.array([0.2126, 0.7152, 0.0722], np.float32)
            Lb = box_blur(Ls, 3)
            detail = np.clip(Ls / np.maximum(Lb, 1e-4), 0.7, 1.3)[..., None]
            col = col * (1 - t[..., None]) + ray * detail * t[..., None]
            # 2. それでも明るく色の薄い所（膜の照り返し）：ひれごとに、明るさを 7 割の所までに抑え、ひれのふつうの色へ寄せる
            lw = np.array([0.2126, 0.7152, 0.0722], np.float32)
            for c in self.median:
                # 尾びれの付け根の帯（上の 1 と同じ）のウロコも抑えない（尾の付け根に暗い縦の帯ができた。イシダイ 2026-11-28）
                cc = (c | (holes & dilate(c, 6))) & outb & ~tail_band
                if cc.sum() < 50:
                    continue
                L = col @ lw
                cap = float(np.percentile(L[cc], 70))
                med = np.median(col[cc], 0)
                over = np.clip((L / max(cap, 1e-4) - 1) * 2, 0, 1) * cc
                k = np.where(L > cap, cap / np.maximum(L, 1e-4), 1.0)[..., None]
                new = col * k * (1 - 0.5 * over[..., None]) + med * 0.5 * over[..., None]
                # 尾びれの付け根の帯の外も、だんだん効かせる（tail_w。イシダイ：帯のすぐ外のウロコの光りが抑えられ、まっすぐな境目になった）
                col = np.where(cc[..., None], col + (new - col) * np.broadcast_to(tail_w, cc.shape)[..., None], col)
        # clean_fin_base：付け根の近くで不透明にした所（ひれと体の間のすき間・くぼみを埋めた所）のうち、写真では背景の所は、
        # 背景の暗い灰色のままにせず、まわりのひれ・体の色で埋める（ノドグロ。背びれの棘とやわらかい所の間や、背びれ・しりびれの後ろの端と
        # 尾の付け根の間に、灰色のかたまりが見えた。使う人「ヒレと体の間の灰色の部分の切り抜き忘れ」。2026-11-26）
        if self.cfg.get("clean_fin_base"):
            # clean_fin_base_max（魚ごと）：埋める所を背景との差がこれより小さい所（本当のすき間）だけに。エンゼルフィッシュ 2026-12-03
            # 使う人「各ヒレと体の接続部分あたりの色が伸びていておかしい」：付け根の透けた膜（0.3〜0.7）まで、まわり（ほとんど体の銀色の
            # ウロコ）をぼかした色で埋め、付け根に沿って色の伸びた帯ができた。膜の所は写真の色のまま（不透明にした所は src）
            bad = (base_w > 0.02) & (a_bg < float(self.cfg.get("clean_fin_base_max", 0.7))) & ~holes
            good = (a_bg > 0.85) & (self.fish | self.body) & ~bad
            if self.cfg.get("fin_no_white") and light_bg:
                # 付け根を埋める色は、ひれの画素だけから（体の銀白色のウロコを拾い、しりびれの付け根に白い筋が出た。クロムツ）。
                # 付け根の帯のうち、写真では体の縁（お腹の白いウロコ）が写っている所も、ひれの色で埋める
                finpx = np.zeros(self.fish.shape, bool)
                for c in self.median:
                    finpx |= c
                bad |= (base_w > 0.02) & dilate(self.body, 3) & ~holes
                good = (a_bg > 0.85) & finpx & ~dilate(self.body, 3) & ~bad
            fc = col * good[..., None]
            fw = good.astype(np.float32)
            for r in (2, 4, 8, 16, 32):
                need = bad & (fw < 0.5)
                if not need.any():
                    break
                bc = box_blur(fc, r); bw = box_blur(fw, r)
                ok = need & (bw > 1e-3)
                fc = np.where(ok[..., None], bc / np.maximum(bw, 1e-4)[..., None], fc)
                fw = np.where(ok, 1.0, fw)
            col = np.where(bad[..., None], fc, col)
        if self.pect is not None:
            pm = box_blur(self._pect_on_body.astype(np.float32), 2)[..., None]
            col = col * (1 - pm) + src * pm            # over the body the photo needs no un-premultiply
        if self.cfg.get("fin_edge_smooth"):
            # 縦のひれ（背びれ・しりびれ・腹びれ・尾びれ）の縁をなめらかに。透明度は写真の 1 画素ずつの背景との差で決まり、骨の先のほつれや
            # 背景に近い色の所で、縁が階段のようにぎざぎざ・ぼろぼろになった（クロムツ 2026-11-27 使う人「ひれがボロボロ」。組み立ての魚は
            # 骨の先の点をつないだ形で切るので縁がなめらかだった）。切り抜く所（透明度 0.5 以上）を 5×5 画素でならし、ならした値を
            # 透明度にする（サイトは透明度 0.5 で切るので、縁が画素の階段でなくなめらかな線になり、3 画素より細いほつれは落ちる）
            finreg = np.zeros(self.fish.shape, bool)
            for c in self.median:
                finreg |= dilate(c, 4)
            finreg &= ~erode(self.body, 2)
            if self.pect is not None:
                finreg &= ~dilate(self.pect, 2)
            m0 = alpha >= 0.5
            # 骨の先の間の小さなすき間（8 画素まで）を閉じて、縁を骨の先をつないだ線にする（組み立ての魚の切り方と同じ考え。尾びれの後ろの縁が
            # 骨の先の並びでのこぎりの歯のようになった）。とげの間の大きなくぼみ（第一背びれ）は閉じない
            # ひれごとに、閉じる幅を選ぶ：大きく（12 画素まで）閉じても増える面積が小さい（ひれの 4% まで）ひれは大きく、増えすぎる
            # （とげの間の深いくぼみがある第一背びれ）ひれは小さく（8 画素まで）閉じる。尾びれの後ろの縁の骨の先のでこぼこ（6 テクセルほど）が、
            # 8 画素までではのこぎり目に残った
            mc = m0.copy()
            for c in self.median:
                reg = dilate(c, 8) & finreg
                own = m0 & reg
                n0 = max(1, int(own.sum()))
                chosen = None
                for rr in (6, 4):
                    add = erode(dilate(own, rr), rr) & reg & ~m0
                    print("fin_edge_smooth", int(np.flatnonzero(c.any(0)).mean()), rr, round(add.sum() / n0, 4))
                    if add.sum() <= 0.04 * n0 or rr == 4:
                        chosen = add
                        break
                mc |= chosen
                if self.cfg.get("solid_fins"):
                    # 透けないひれ（solid_fins）は、ひれの中に囲まれた穴も埋める（黒い膜が暗い背景に近く、膜に穴が開いた。コリドラス 2026-11-28）
                    mc |= enclosed(mc & reg) & reg
            sm = box_blur(mc.astype(np.float32), 2)
            new_in = finreg & (sm >= 0.5) & ~m0
            if new_in.any():
                # ならして・閉じて新しく入った画素の色は、まわりのひれの色（背景の灰色のままにしない）
                inside = (finreg & m0).astype(np.float32)
                fc = col * inside[..., None]
                fw = inside.copy()
                for rr in (2, 4, 8):
                    need = new_in & (fw < 0.5)
                    if not need.any():
                        break
                    cb = box_blur(fc, rr); wb = box_blur(fw, rr)
                    ok = need & (wb > 1e-3)
                    fc = np.where(ok[..., None], cb / np.maximum(wb, 1e-4)[..., None], fc)
                    fw = np.where(ok, 1.0, fw)
                col = np.where(new_in[..., None], fc, col)
            alpha = np.where(finreg, sm * 0.95, alpha)
            if self.cfg.get("fin_edge_cols"):
                # fin_edge_cols（魚ごと。画素）：背びれ・しりびれの外の縁を、列ごとの高さ（体の輪郭から縁まで）を前後この幅でならした線で切り直す。
                # ニホンウナギ 2026-12-03 使う人「上も下もヒレの切り取りが汚い」：長く低いひれは縁がほぼ水平で、5×5 のならしでは画素の段が
                # 長い段々（階段）のまま残った。縁の画素は、ならした線との距離で透明度 0〜1 にする（サイトは 0.5 で切るので画素より細かい線になる）。
                # 尾の先（体の後ろの端から全長の 3%）は触らない（背びれ・尾びれ・しりびれが 1 枚につながる所）
                w = int(self.cfg["fin_edge_cols"])
                xsf = np.arange(self.W, dtype=float)
                tb, bb = self.TOP(xsf), self.BOT(xsf)
                yy = np.arange(self.H, dtype=float)[:, None]
                Lb = self.XB - self.XF
                okc = (xsf > self.XF) & (xsf < self.XB - 0.03 * Lb)
                fa = finreg & (alpha >= 0.5)
                newa = alpha.copy()
                touched = np.zeros(alpha.shape, bool)
                for up in (True, False):
                    reg = fa & ((yy < tb[None, :]) if up else (yy > bb[None, :]))
                    has = reg.any(0) & okc
                    if has.sum() < 2 * w:
                        continue
                    edge = np.where(has, np.argmax(reg, 0) if up else self.H - 1 - np.argmax(reg[::-1], 0), 0).astype(float)
                    h = np.where(has, (tb - edge) if up else (edge - bb), 0.0)
                    ker = np.ones(w)
                    num = np.convolve(h * has, ker, "same"); den = np.convolve(has.astype(float), ker, "same")
                    hs = np.where(has, num / np.maximum(den, 1e-6), 0.0)
                    e2 = (tb - hs) if up else (bb + hs)
                    dist = ((yy - e2[None, :]) if up else (e2[None, :] - yy))   # 縁の内側が正
                    # 体の側へ 3 画素重ねる（付け根の線が画素の段になって、体との間にすき間が見えないように）
                    side = ((yy < tb[None, :] + 3) if up else (yy > bb[None, :] - 3)) & has[None, :]
                    edge_a = np.clip(0.5 + dist, 0.0, 1.0) * 0.95
                    a2 = np.where(dist >= 0.5, np.maximum(alpha, 0.6), edge_a)
                    newa = np.where(side, a2, newa)
                    touched |= side
                gained = touched & (newa >= 0.5) & ~(alpha >= 0.5)
                if gained.any():
                    # 新しくひれに入った画素の色は、まわりのひれの色
                    inside = (finreg & (alpha >= 0.5)).astype(np.float32)
                    fc = col * inside[..., None]
                    fw = inside.copy()
                    for rr in (2, 4, 8):
                        need = gained & (fw < 0.5)
                        if not need.any():
                            break
                        cb = box_blur(fc, rr); wb = box_blur(fw, rr)
                        ok = need & (wb > 1e-3)
                        fc = np.where(ok[..., None], cb / np.maximum(wb, 1e-4)[..., None], fc)
                        fw = np.where(ok, 1.0, fw)
                    col = np.where(gained[..., None], fc, col)
                    self.median = [c | (gained & dilate(c, 6)) for c in self.median]
                print("fin_edge_cols", w, int(gained.sum()), int((touched & (alpha >= 0.5) & (newa < 0.5)).sum()))
                alpha = newa
            # 透明度で埋めた穴（膜の白っぽい所。背景の色に近く、ひれの形から抜けていた）も、ひれの形に入れる。ひれの板は形の画素が無い
            # ます目を作らないので、テクスチャを埋めても板に本物の穴が開いていた（クロムツの第一背びれ）
            aa = alpha >= 0.5
            self.median = [c | (aa & erode(dilate(c, 6), 6)) for c in self.median]
            if self.cfg.get("solid_fins"):
                # 透けないひれ（solid_fins）は、ひれの形の中に囲まれた穴も形に入れる（形の穴は板の穴になり、透明度では埋まらない。コリドラス 2026-11-28）
                self.median = [c | enclosed(c) for c in self.median]
            if self.cfg.get("fin_border"):
                # fin_border：透明度で足した所にも、画像の端の背景のむらが入る（上の fin_border と同じ）
                b = int(self.cfg["fin_border"])
                inner = np.zeros(self.fish.shape, bool); inner[b:-b, b:-b] = True
                self.median = [c & inner for c in self.median]
        if rim is not None:
            # （透明度はならす前に 0 にした。ここでまた 0 にすると、ならした縁が画素の階段になった）
            # 削った帯の色は、ひれの内側の色をしみ出させた色（テクスチャの補間で縁に白が混ざらない）
            rim = rim | self._recol
            ins_r = (np.any(np.stack(self.median), 0) & ~rim).astype(np.float32)
            fc = col * ins_r[..., None]
            fw = ins_r.copy()
            for rr in (2, 4, 8, 16):
                cb = box_blur(fc, rr); wb = box_blur(fw, rr)
                ok = rim & (fw < 0.5) & (wb > 1e-3)
                fc = np.where(ok[..., None], cb / np.maximum(wb, 1e-4)[..., None], fc)
                fw = np.where(ok, 1.0, fw)
            col = np.where(rim[..., None], fc, col)
        if self.cfg.get("fin_src_col"):
            # fin_src_col（魚ごと。solid_fins の魚）：縦のひれの色を、背景を引かずに画像の色のまま（不透明に貼るひれなので）。エンゼルフィッシュ
            # 2026-12-03 使う人「各ヒレと体の接続部分あたりの色が伸びていておかしい」：付け根を横切る黒い帯が暗い背景に近く、背景を引く計算で
            # さびた色の点になり、付け根を埋める直し（clean_fin_base）がそこをまわりの体の銀色をぼかした色で塗って、付け根に沿って色の伸びた帯ができた
            fany = np.zeros(self.fish.shape, bool)
            for c in self.median:
                fany |= dilate(c, 3)
            if self.pect is not None:
                fany &= ~dilate(self.pect, 2)
            col = np.where(fany[..., None], src, col)
        self.plate = np.concatenate([np.clip(col, 0, 1), alpha[..., None]], -1).astype(np.float32)
        # 胸びれだけの画像を貼る前の板。胸びれ以外のひれはこちらを読む（pelvic_reach で胸びれの下へ伸ばした腹びれの上の所に、
        # 貼った胸びれの絵（オレンジの筋）が出た。アイナメ 2026-12-02 使う人「腹びれの上の方に体の色が混じってる」）
        self.plate_nopect = self.plate.copy()
        if self.pect is not None and self.cfg.get("pect_img"):
            # "auto"：refs/fish/<id>_pect.png（scripts/fishgen/pect_guide.py → scripts/crafted/gen_pect.sh で作る）。無ければ横の写真の胸びれのまま
            pi = self.sid + "_pect.png" if self.cfg["pect_img"] == "auto" else self.cfg["pect_img"]
            if os.path.exists(REF + pi):
                self.paste_pect(REF + pi)
            else:
                print("WARNING pect_img: refs/fish/" + pi + " が無い（胸びれは横の写真のまま。ウロコが写る）")
        if self.cfg.get("glass"):
            self._glass()

    def _glass(self):
        """glass（魚ごと。グラスキャット 2026-12-11 使う人「この魚はからだごと透明にして」）：体とひれの絵に透け具合を入れる。
        画像は透けた魚を暗い背景の前で写したもの（見える色 = 透け具合 a × 魚の色 + (1 − a) × 背景）。背景は 1 色しかないので a と色は
        1 つに決まらない。そこで a は「背景より明るい分」を大きくぼかした値（場所ごとのくもり具合。銀色の頭・内臓の袋は濃く、脇腹は薄い）と、
        色が白を超えないための最小の値の大きい方にし、細かい明暗（背骨の暗い線・骨の明るい筋）は色に残す（a を細かく変えると、暗い背骨が
        いちばん透けて、明るい水槽の前では明るい線に見える）。色は背景を引いて a で割った色。
        設定 glass=dict(white=くもった所の明るさ［リニア］, amin=いちばん透ける所の a, blur=ぼかす画素)。
        体の絵（self.skin）・その透け具合（self.glass_a）・ひれの板（self.plate の透明度にも掛ける）・尾の付け根で読む元の画像の色（glass_src）"""
        g = dict(white=0.45, amin=0.12, blur=14)
        if isinstance(self.cfg["glass"], dict):
            g.update(self.cfg["glass"])
        W3 = np.array([0.2126, 0.7152, 0.0722], np.float32)
        bgl = to_lin(self.bg).astype(np.float32)
        lbg = float(bgl @ W3)

        def split(img):
            d = np.maximum(img @ W3 - lbg, 0).astype(np.float32)
            a_low = np.clip(box_blur(d, int(g["blur"])) / max(g["white"] - lbg, 1e-3), g["amin"], 1)
            a_need = np.clip(((img - bgl) / np.maximum(1 - bgl, 1e-3)).max(-1), 0, 1)
            a = np.maximum(a_low, a_need).astype(np.float32)
            c = np.clip(bgl + (img - bgl) / a[..., None], 0, 1).astype(np.float32)
            return a, c

        a, c = split(self.skin)
        self.skin, self.glass_a = c, a
        self.skin_blur = box_blur(self.skin, 10)
        a2, c2 = split(to_lin(self.src))
        self.glass_src = (a2, c2)
        for name in ("plate", "plate_nopect"):
            p = getattr(self, name)
            # ひれ：形（今の透明度）はそのまま、色と透け具合は元の画像から同じ分け方で（背景を引いた色の上の不透明にした付け根・穴も透ける）
            setattr(self, name, np.concatenate([c2, (p[..., 3] * a2)[..., None]], -1).astype(np.float32))
        print("glass a body %.2f-%.2f median %.2f" % (float(a[self.body].min()), float(a[self.body].max()), float(np.median(a[self.body]))))


    def fill_eyes(self):
        """eye_fill：体の絵の目の所（目玉の下に隠れる円）を、写真の虹彩の色で塗る（組み立ての魚のチェックリストの 6「目に瞳が 2 つ見えない」）。
        目玉を大きく回すと、そばに体の絵の目の縁が三日月形にのぞいた（ノドグロ。使う人「体の方の目のテクスチャが見えちゃう」。2026-11-26）。
        色は、その点と同じ向きの、写真の虹彩の輪（目の円の半径の 0.8 倍）の色（虹彩の模様が外へ続いて見える）。円の外 1.06 倍までなだらかに元の色へ"""
        src = to_lin(self.src)
        for ex, ey, r in self.eyes:
            x0, x1 = int(max(0, ex - 1.1 * r)), int(min(self.W - 1, ex + 1.1 * r))
            y0, y1 = int(max(0, ey - 1.1 * r)), int(min(self.H - 1, ey + 1.1 * r))
            yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1].astype(np.float64)
            dx, dy = xx - ex, yy - ey
            dd = np.maximum(np.hypot(dx, dy), 1e-6)
            d = dd / r
            c = bilinear(src, ex + dx / dd * 0.8 * r, ey + dy / dd * 0.8 * r)
            k = (1.0 - ss(1.0, 1.06, d)).astype(np.float32)[..., None]
            sk = self.skin[y0:y1 + 1, x0:x1 + 1]
            self.skin[y0:y1 + 1, x0:x1 + 1] = sk * (1 - k) + c * k

    def paste_pect(self, path):
        """胸びれの色を、胸びれだけを黒い背景で撮った写真（SPECIES の pect_img）から取る（形と透け具合は今のまま）。
        横の写真の胸びれは膜が透けていて、下の体のウロコごと切り抜かれる（ノドグロ。使う人「ウロコとかも映ってる」。2026-11-26）。
        どちらの胸びれも「付け根の真ん中 → いちばん遠い先」の向きを軸に、軸に沿った位置 r（0〜1）と、その位置の幅の中の割合 s で対応させる
        （付け根の辺どうし・上の縁どうし・下の縁どうしが重なる）"""
        img = bpy.data.images.load(path, check_existing=False)
        w, h = img.size
        a = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1].copy()
        bpy.data.images.remove(img)
        rgb = a[..., :3]
        border = np.concatenate([rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3), rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3)])
        pbg = np.median(border, 0)
        if pbg.max() > 0.2:
            # 明るい灰色の背景で撮った胸びれ（gen_pect.sh の PECT_BG=light。暗いひれ）：背景の色との違いで切り抜く。明るさで切ると、
            # 絵全体が胸びれになり、胸びれが小さく貼られてまわりが背景の灰色になった（クロムツ 2026-11-27）
            sm = components(box_blur(ss(0.04, 0.10, np.linalg.norm(rgb - pbg, axis=-1)), 2) > 0.5)[0]
        else:
            sm = components(box_blur(ss(0.03, 0.10, rgb.max(-1)), 2) > 0.5)[0]
        if self.cfg.get("pect_img_solid"):
            # pect_img_solid（魚ごと。グローライトテトラ 2026-12-03）：胸びれだけの画像の透明な膜が明るい灰色の背景とほぼ同じで、
            # 骨の筋だけが胸びれに入り、膜の所は近くの筋の色をしみ出させて読んだ（サイトで骨の筋が波打ち、横に流れた縞）。
            # 行ごと・列ごとに端から端までを埋めた形の重なりを胸びれに（膜はそこに写っている色のまま）
            rows = np.zeros_like(sm); cols = np.zeros_like(sm)
            for y in np.nonzero(sm.any(1))[0]:
                xx = np.nonzero(sm[y])[0]; rows[y, xx.min():xx.max() + 1] = True
            for x in np.nonzero(sm.any(0))[0]:
                yy = np.nonzero(sm[:, x])[0]; cols[yy.min():yy.max() + 1, x] = True
            sm = rows & cols

        def frame(mask, base_mid, K=9):
            ys, xs = np.nonzero(mask)
            P = np.stack([xs, ys], -1).astype(np.float64)
            d = P - base_mid
            tip = P[np.argmax((d * d).sum(-1))]
            u = (tip - base_mid) / np.linalg.norm(tip - base_mid)
            n = np.array([-u[1], u[0]])
            L = float(np.linalg.norm(tip - base_mid))
            r = (d @ u) / L
            t = d @ n
            B = 256
            bi = np.clip((r * B).astype(int), 0, B - 1)
            lo = np.full(B, np.inf); hi = np.full(B, -np.inf)
            np.minimum.at(lo, bi, t); np.maximum.at(hi, bi, t)
            ok = np.isfinite(lo)
            idx = np.arange(B)
            lo = np.interp(idx, idx[ok], lo[ok]); hi = np.interp(idx, idx[ok], hi[ok])
            k = np.ones(K) / K
            lo = np.convolve(np.pad(lo, K // 2, mode="edge"), k, "valid"); hi = np.convolve(np.pad(hi, K // 2, mode="edge"), k, "valid")
            return base_mid, u, n, L, lo, hi

        # 付け根の真ん中：横の写真は Codex に聞いた付け根の線、胸びれだけの写真はいちばん前（付け根の側）の 4% の所
        if self.pect_base:
            db = np.mean(np.array(self.pect_base, np.float64), 0)
        else:
            ys, xs = np.nonzero(self.pect)
            db = np.array([xs.min(), ys[xs < xs.min() + 0.04 * (xs.max() - xs.min())].mean()], np.float64)
        ys, xs = np.nonzero(sm)
        sb = np.array([xs.min(), ys[xs < xs.min() + 0.04 * (xs.max() - xs.min())].mean()], np.float64)
        if (self.cfg.get("pect_own") or {}).get("src_base"):
            sb = np.array(self.cfg["pect_own"]["src_base"], np.float64)     # 形と同じ付け根（_pect_own の src_base）
        if (self.cfg.get("pect_own") or {}).get("direct") and getattr(self, "_pect_own_tf", None):
            # pect_own の direct（ホウボウ 2026-12-12 使う人「胸鰭の画像がなぜか汚く加工されてる」「なぜか赤いラインが追加されてる」）：
            # 胸びれだけの画像を、形を置いたのと同じ対応（回して縮めるだけ）でそのまま貼る。ふだんの貼り方（付け根→先の軸に沿った位置と幅の割合で
            # 写す）は、縁の青い帯を引き伸ばしてブロック状にし、pect_root_side が付け根の 15% を横の画像（体・足のある所）の色にして赤い帯と白いしみを
            # 入れ、透け具合は横の画像の背景との差（足・背景の所で膜が抜けた）だった。透け具合も胸びれだけの画像の形から
            B, ut, nt, sb0, us, ns, k = self._pect_own_tf
            tgt = dilate(self.pect, 3)
            ys, xs = np.nonzero(tgt)
            d0 = np.stack([xs, ys], -1).astype(np.float64) - B
            rr = d0 @ ut; tt = d0 @ nt
            qx = sb0[0] + (rr * us[0] + tt * ns[0]) * k
            qy = sb0[1] + (rr * us[1] + tt * ns[1]) * k
            core = erode(sm, 2)
            filled = to_lin(rgb) * core[..., None]
            wgt = core.astype(np.float32)
            for r_ in (2, 4, 8, 16, 32):
                fb = box_blur(filled, r_); wb = box_blur(wgt, r_)
                need = wgt < 0.5
                filled = np.where(need[..., None], fb / np.maximum(wb, 1e-4)[..., None], filled)
                wgt = np.where(need, (wb > 1e-3).astype(np.float32), wgt)
            c = bilinear(filled.astype(np.float32), qx, qy)
            am = bilinear(box_blur(sm.astype(np.float32), 1), qx, qy)
            self.plate[ys, xs, :3] = np.clip(c, 0, 1)
            self.plate[ys, xs, 3] = np.clip(am, 0, 1)
            print("paste_pect direct", len(xs))
            return
        D = frame(self.pect, db)
        # pect_img_solid：透明な膜の縁が背景に近く、胸びれだけの画像の幅（上下の縁）が位置ごとにがたつき、骨の筋がジグザグに折れた。強くならす
        S = frame(sm, sb, 33 if self.cfg.get("pect_img_solid") else 9)
        # 横の写真の胸びれ（縁の 3 画素外まで）の画素ごとに、胸びれだけの写真の色を取る
        tgt = dilate(self.pect, 3)
        ys, xs = np.nonzero(tgt)
        d = np.stack([xs, ys], -1).astype(np.float64) - D[0]
        r = np.clip((d @ D[1]) / D[3], 0.0, 0.995)
        t = d @ D[2]
        bi = np.clip((r * 256).astype(int), 0, 255)
        sfrac = np.clip((t - D[4][bi]) / np.maximum(D[5][bi] - D[4][bi], 1.0), 0.03, 0.97)
        ts = S[4][bi] + sfrac * (S[5][bi] - S[4][bi])
        q = S[0] + np.outer(np.maximum(r, 0.01) * S[3], S[1]) + np.outer(ts, S[2])
        # pect_own（ミノカサゴ 2026-12-03）：暗い背景の胸びれだけの画像でも、骨の先の細くとがった所で黒い背景を読み、体の上に短い黒い線が出た。
        # 明るい背景と同じく、胸びれの外を近くの胸びれの色で埋めてから読む
        if pbg.max() > 0.2 or self.cfg.get("pect_own"):
            # 明るい背景の胸びれの写真：付け根がとがっていて、付け根のすぐ外（r が 0 の近く）を読むと背景の灰色を拾い、胸びれの付け根に
            # 明るい灰色のかけらが見えた（クロムツ 2026-11-27）。胸びれの画素だけの重み付きで読む（背景の色を混ぜない）
            # 胸びれの外は、近くの胸びれの色をしみ出させた絵にしてから読む（体の色を埋めるのと同じ、重み付きのぼかしの重ね）
            core = erode(sm, 2)
            filled = to_lin(rgb) * core[..., None]
            w = core.astype(np.float32)
            for rr in (2, 4, 8, 16, 32, 64):
                fb = box_blur(filled, rr); wb = box_blur(w, rr)
                need = w < 0.5
                filled = np.where(need[..., None], fb / np.maximum(wb, 1e-4)[..., None], filled)
                w = np.where(need, (wb > 1e-3).astype(np.float32), w)
            c = bilinear(filled.astype(np.float32), q[:, 0], q[:, 1])
        else:
            c = bilinear(to_lin(rgb), q[:, 0], q[:, 1])
        if self.cfg.get("pect_root_side"):
            # 付け根の肉（胸びれの長さの 15% まで）は、横の写真の付け根の色へなだらかに。胸びれだけの写真は付け根の肉を白っぽく描くことがあり、
            # 胸びれの付け根に明るい灰色の四角いかけらが見えた（クロムツ 2026-11-27。ノドグロは付け根が赤く、体の色に溶けて見えなかった）
            wr = ss(0.03, 0.15, r)[:, None]
            if self.cfg.get("fin_no_white") and pbg.max() > 0.2:
                # 付け根の肉は、横の写真の付け根（白っぽいベージュ）でなく、胸びれだけの写真の付け根から少し先（長さの 20%）の色へ（クロムツ）
                q2 = S[0] + np.outer(np.maximum(r, 0.2) * S[3], S[1]) + np.outer(ts, S[2])
                c2 = bilinear(filled.astype(np.float32), q2[:, 0], q2[:, 1]) if pbg.max() > 0.2 else bilinear(to_lin(rgb), q2[:, 0], q2[:, 1])
                c = c2 * (1 - wr) + c * wr
            else:
                c = to_lin(self.src)[ys, xs] * (1 - wr) + c * wr
        self.plate[ys, xs, :3] = np.clip(c, 0, 1)


# ---------------- geometry ----------------

def set_attr(me, name, values):
    at = me.attributes.get(name) or me.attributes.new(name, "FLOAT_VECTOR", "POINT")
    at.data.foreach_set("vector", np.ascontiguousarray(values, np.float32).ravel())


def mesh_from(name, verts, faces, uvs):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    uvl = me.uv_layers.new(name="UVMap")
    flat = np.array([c for f in uvs for c in f], np.float32)
    uvl.data.foreach_set("uv", flat.ravel())
    for p in me.polygons:
        p.use_smooth = True
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def body_v(vm):
    return BODY_V0 + (1.0 - BODY_V0) * vm


def build_body(F, n_st=None, n_ring=None):
    n_st = n_st or LOD_PARAMS[0]
    n_ring = n_ring or LOD_PARAMS[1]
    u = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n_st))          # denser at both ends
    lb = float(F.cfg.get("long_body", 0))
    if lb:
        # long_body（魚ごと。ウナギの仲間 2026-11-29）：細長い体は体に波が 1.5 個ほど乗るので、輪を体長に沿って lb 倍に増やし、
        # 真ん中も同じ間隔に（両端だけ詰めると、真ん中でうねりが折れ線になった）。輪の周りの点は体が細いので 0.7 倍
        n_st = int(round(n_st * lb))
        n_ring = max(10, int(round(n_ring * 0.7)) // 2 * 2)
        lin = np.linspace(0, 1, n_st)
        u = 0.75 * lin + 0.25 * (0.5 - 0.5 * np.cos(np.pi * lin))
    xs = F.XF + 0.5 + (F.XB - F.XF - 1.0) * u
    sd = float(F.cfg.get("snout_detail", 0))
    if sd and LOD_LEVEL == 0:
        # snout_detail：口先から体長の sd までは輪を 5 画素おきにも足す（両端を詰めた輪でも口先の間は 12〜14 画素あき、上唇の先が
        # 輪の間に入って削れた。シーバス 2026-12-08）。遠くで使う粗い版（LOD 1〜3）には足さない
        add = np.arange(F.XF + 8.0, F.XF + sd * (F.XB - F.XF), 5.0)
        add = add[np.min(np.abs(add[:, None] - xs[None, :]), axis=1) > 2.0]
        xs = np.sort(np.concatenate([xs, add]))
        n_st = len(xs)
    ts = 2 * np.pi * np.arange(n_ring) / n_ring
    XX, TT = np.meshgrid(xs, ts, indexing="ij")
    yp, side = F.section(XX, TT)
    X, Z = F.to_m(XX, yp)
    verts = np.stack([X, side * F.S, Z], -1).reshape(-1, 3)
    yf = (F.TOP(xs[0]) + F.BOT(xs[0])) / 2
    yb = (F.TOP(xs[-1]) + F.BOT(xs[-1])) / 2
    Xf, Zf = F.to_m(xs[0] - 1.0, yf)
    Xb, Zb = F.to_m(xs[-1] + 1.0, yb)
    verts = np.vstack([verts, [[Xf, 0, Zf], [Xb, 0, Zb]]])
    i_f, i_b = len(verts) - 2, len(verts) - 1
    uo = (xs - F.XF) / (F.XB - F.XF)
    faces, uvs = [], []
    vm = lambda k: 2.0 * min(k / n_ring, 1 - k / n_ring)
    for i in range(n_st - 1):
        for k in range(n_ring):
            k2 = (k + 1) % n_ring
            a, b = i * n_ring + k, i * n_ring + k2
            faces.append((a, b, (i + 1) * n_ring + k2, (i + 1) * n_ring + k))
            v0, v1 = body_v(vm(k)), body_v(vm(k + 1))
            uvs.append(((uo[i], v0), (uo[i], v1), (uo[i + 1], v1), (uo[i + 1], v0)))
    o = (n_st - 1) * n_ring
    for k in range(n_ring):
        k2 = (k + 1) % n_ring
        v0, v1, vc = body_v(vm(k)), body_v(vm(k + 1)), body_v(0.5)
        faces.append((i_f, k2, k)); uvs.append(((0, vc), (uo[0], v1), (uo[0], v0)))
        # crafted_tail：体は幅 0 で尾びれの板へ入るので、後ろのふたは作らない（面積のない細い三角形が、面の向きをそろえた所で
        # 1 本の白い縦線に光った）
        if not F.cfg.get("crafted_tail"):
            faces.append((i_b, o + k, o + k2)); uvs.append(((1, vc), (uo[-1], v0), (uo[-1], v1)))
    ob = mesh_from(F.sid + "_body", verts, faces, uvs)
    n = len(verts)
    if F.cfg.get("crafted_tail"):
        # 尾の付け根の面の向きを、尾びれの膜の向き（真横）へなだらかにそろえる（組み立ての魚 crafted.ts と同じ：全長 0.72 → 体の後ろの端）。
        # 体は付け根で幅 0 へすぼまるので面が後ろを向き、尾びれの膜と光の当たり方が変わって、つなぎ目が明るさの段になる
        me = ob.data
        nrm = np.array([v.normal[:] for v in me.vertices], np.float64)
        u_v = np.concatenate([np.repeat(uo, n_ring), [0.0, 1.0]])
        kk = ss(0.85, 1.0, u_v)
        nrm[:, 0] *= 1 - kk
        nrm[:, 2] *= 1 - 0.6 * kk
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
        me.normals_split_custom_set_from_vertices([tuple(v) for v in nrm])
    set_attr(ob.data, "_FIN", np.zeros((n, 3)))
    set_attr(ob.data, "_PIV", np.zeros((n, 3)))
    return ob


def body_uv_of(F, xp, yp):
    u = (xp - F.XF) / (F.XB - F.XF)
    top, bot = F.TOP(xp), F.BOT(xp)
    t = np.arccos(np.clip(2 * (yp - bot) / (top - bot) - 1, -1, 1))
    return u, body_v(t / np.pi)


def build_barbels(F):
    """barbels（魚ごと。グラスキャット 2026-12-11 使う人「ひげは後付けで」）：ひげは画像から消して（remove_barbels.sh。体の絵に焼き付くと
    動かない線になる）、形を後から細い管で足す。1 本ずつ pts＝消す前の画像（refs/fish/old/<id>_nobarbel/<id>.png）でのひげの真ん中の線
    （画素。付け根が先頭）、side＝左右（+1・−1）、r＝付け根の半径（画素。先で 3 割）、spread＝先までに体から横へ離れる幅（画素）。
    pts の先頭（付け根）は頭の輪郭の内側に置く（付け根は体の表面の 8 割の幅の所で、頭の中から出る。輪郭の外に置くと頭から浮いた）。
    グラスキャットのひげは口先から前へ伸びる（使う人「ひげは前の方に伸びてる」。はじめ画像のとおり背中の上へ伸ばしていた）。
    部位は 10、jaw=True（あごの下）は 11（_FIN の 1 つ目）。サイトで頭について動き、頭の振れが付け根から先へ遅れて伝わってしなる。
    11 は下あごと一緒に回る（photo-fish.ts）。色は 1 色のます目（barbel_rgba。sRGB と透明度）。遠くの形（LOD 3）には作らない"""
    out = []
    B = F.cfg.get("barbels")
    if not B or LOD_LEVEL >= 3:
        return out
    SEG, RAD = (28, 6) if LOD_LEVEL == 0 else (10, 4)
    for bi, b in enumerate(B):
        P = np.asarray(b["pts"], float)
        dl = np.r_[0.0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        s = np.linspace(0, 1, SEG + 1)
        xs = np.interp(s * dl[-1], dl, P[:, 0]); ys = np.interp(s * dl[-1], dl, P[:, 1])
        X, Z = F.to_m(xs, ys)
        lat0 = 0.8 * float(F.surface_y(P[0, 0], P[0, 1]))
        lat = (lat0 + float(b.get("spread", 0)) * F.S * s ** 0.7) * float(b["side"])
        C = np.stack([X, lat, Z], -1)
        rr = float(b["r"]) * F.S * (1 - 0.7 * s)
        verts, faces = [], []
        for i in range(SEG + 1):
            t = C[min(i + 1, SEG)] - C[max(i - 1, 0)]
            t /= max(np.linalg.norm(t), 1e-12)
            ref = np.array([1.0, 0, 0]) if abs(t[2]) > 0.9 else np.array([0, 0, 1.0])
            e1 = np.cross(t, ref); e1 /= np.linalg.norm(e1)
            e2 = np.cross(t, e1)
            for j in range(RAD):
                a = 2 * np.pi * j / RAD
                verts.append(C[i] + rr[i] * (np.cos(a) * e1 + np.sin(a) * e2))
        for i in range(SEG):
            for j in range(RAD):
                j2 = (j + 1) % RAD
                faces.append([i * RAD + j, i * RAD + j2, (i + 1) * RAD + j2, (i + 1) * RAD + j])
        tip = len(verts)
        verts.append(C[-1] + (C[-1] - C[-2]) * 0.3)
        for j in range(RAD):
            faces.append([SEG * RAD + j, SEG * RAD + (j + 1) % RAD, tip])
        verts = np.asarray(verts)
        # 面が外を向くように（体ごと透ける魚は裏の面を描かない）：1 つ目の面の向きと、管の真ん中から外への向きを比べる
        f0 = faces[0]
        nrm = np.cross(verts[f0[1]] - verts[f0[0]], verts[f0[3]] - verts[f0[0]])
        if np.dot(nrm, verts[f0[0]] - C[0]) < 0:
            faces = [f[::-1] for f in faces]
        uvs = [tuple((0.0, 0.0) for _ in f) for f in faces]
        ob = mesh_from(F.sid + "_barbel%d" % bi, verts, faces, uvs)
        n = len(verts)
        # 部位 10（ひげ）。体（部位 0）にすると、サイトが体の輪郭・輪の幅・絵の境目を部位 0 の点から測るので、背中の上へ伸びたひげで
        # ひれの付け根を埋める直しと胸びれが壊れた（胸びれが消えて体の下に茶色の帯）
        # 部位 11 は下あごと一緒に回るひげ（jaw=True。あごの下）。3 つ目は付け根 0 〜 先 1（サイトのしなり）
        fin = np.zeros((n, 3)); fin[:, 0] = 11 if b.get("jaw") else 10
        fin[:, 2] = np.r_[np.repeat(s, RAD), 1.0]
        set_attr(ob.data, "_FIN", fin)
        set_attr(ob.data, "_PIV", np.zeros((n, 3)))
        out.append(ob)
    return out


def build_legs(F):
    """legs（魚ごと。ホウボウ 2026-12-11）：胸びれの下の離れた骨（足）を、左右 1 本ずつの細い管にする。1 本ずつ pts＝画像での足の真ん中の線
    （画素。付け根が先頭で、付け根は体の輪郭の内側）、r＝付け根の半径（画素。先で 4 割）、spread＝付け根から先までに体から横へ離れる幅（画素）。
    絵は足の板のます目（build_fins の nogeo の部品）を読む：管の点ごとに、真ん中の線の画素から、管の横の向きへ半径の 7 割までずらした画素
    （UV は make で付ける）。部位は 12（_FIN の 1 つ目）、2 つ目は足の番号（前 0〜）、3 つ目は付け根 0〜先 1。_PIV は付け根の点。
    サイト（photo-fish.ts）が 1 本ずつ付け根から回して歩かせる"""
    out = []
    Ls = F.cfg.get("legs")
    if not Ls:
        return out
    SEG, RAD = {0: (14, 7), 1: (6, 4), 2: (5, 4), 3: (4, 3)}[LOD_LEVEL]
    for li, L in enumerate(Ls):
        P = np.asarray(L["pts"], float)
        dl = np.r_[0.0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        s = np.linspace(0, 1, SEG + 1)
        xs = np.interp(s * dl[-1], dl, P[:, 0]); ys = np.interp(s * dl[-1], dl, P[:, 1])
        # root（画素。省けば pts の先頭）：形は足ごと root へずらして置く（絵は pts の画素のまま読む）。2026-12-11 使う人「足が胴体とくっついてない」
        # 「足はこんな感じで今みたいに同じところから生えてない」（本物の写真：3 本が、えらぶたの後ろの下から胸びれの付け根の前まで、前後に離れて
        # 並んで生える）：画像の足は付け根が 70 画素の間に寄っていた → 3 本の付け根を 120 画素（体長の 7%）に広げる
        R0 = np.asarray(L.get("root", P[0]), float)
        X, Z = F.to_m(xs + R0[0] - P[0, 0], ys + R0[1] - P[0, 1])
        x0c = float(np.clip(R0[0], F.XF, F.XB))
        # 付け根の横の位置：体の表面の少し内側（L の lat、省けば 0.6。ホウボウ 2026-12-12 は 0.85：0.6 ではお腹の下の真ん中寄りから生え、
        # 横から見るとお腹のふくらみに隠れて、足が体の下に浮いて見えた。本物は体の横の下の方から生える）
        lat0 = float(L.get("lat", 0.6)) * float(F.surface_y(x0c, R0[1]))
        # 付け根は太く（本物の足は付け根が太い肉で体に付く）：付け根から長さの 15% までで半径 1.3 倍 → 1 倍
        # 2026-12-12 その 6：付け根を体の中へ沈めたので、皮を通る所（長さの 5〜15%）が太くなるよう、ふくらみを強く長く（1.3 → 1.7 倍、15 → 22%）。
        # 皮から管へ広がってつながり、切った管を刺したように見えない
        rpx = float(L["r"]) * (1 - 0.6 * s ** 1.2) * (1 + float(L.get("flare", 0.3)) * np.clip(1 - s / float(L.get("flare_len", 0.15)), 0, 1) ** 2)
        for side in (1, -1):
            lat = (lat0 + float(L.get("spread", 0)) * F.S * s ** 0.8) * side
            C = np.stack([X, lat, Z], -1)
            # 付け根の玉の関節（2026-12-12 その 5。使う人「全然付け根の隙間が改善しないんだけど、なんか根本的に間違ってない」）：
            # 前は管を体に刺して付け根の点のまわりに回し（姿勢ごとに刺さる所が動いて、管の端が体の外に浮いた）、次に皮の上のすそを止めて付け根の先を
            # 曲げた（作ったときの足の向き＝前下がそのまま付け根の先に残り、お腹の下で横へ曲がる鉤になって、体から離れて見えた）。
            # → 付け根に玉（半径は付け根の管の半径）を付け、玉の中心を体の皮の上（付け根の画素）から皮の向きの内側へ玉の半径の 35% に置く。
            # サイトは足全体をこの中心のまわりに回す：玉はどの向きに回しても同じ形なので、皮から半分出た玉はいつも皮に付いていて、すき間ができない。
            # 管は玉から出る。足の形（線）は玉の中心へずらす
            rx0, ry0 = float(R0[0]), float(R0[1])
            def lat_at(px, py):
                return float(F.surface_y(np.clip(px, F.XF, F.XB), py))
            hp = 1.5
            def skin_nrm(px, py):
                dLdX = (lat_at(px - hp, py) - lat_at(px + hp, py)) / (2 * hp * F.S)
                dLdZ = (lat_at(px, py - hp) - lat_at(px, py + hp)) / (2 * hp * F.S)
                v = np.array([-dLdX, side, -dLdZ])
                return v / np.linalg.norm(v)
            # root_down（2026-12-12 その 6）：付け根を、root の画素から下へたどって、皮が斜め下を向く所（皮の向きの下向きの成分が root_down 以上）に
            # 置く。体の横（皮が横向き）から生やすと、足は真下へ下りるのに、その下でお腹が丸く内側へ絞れていく（付け根の高さで体の半分の幅 20 mm、
            # 9 mm 下で 13 mm）ので、足とお腹の間が空き、前・下から砂が見えた（使う人「ここに隙間が空いてるでしょ…足を胴体にくっつければいいだけ」）
            if L.get("root_down"):
                while ry0 < F.H - 2 and skin_nrm(rx0, ry0)[2] > -float(L["root_down"]) and lat_at(rx0, ry0 + 1) > 0:
                    ry0 += 1.0
            Xr, Zr = F.to_m(rx0, ry0)
            Proot = np.array([float(Xr), side * lat_at(rx0, ry0), float(Zr)])
            nrm_s = skin_nrm(rx0, ry0)
            rball = float(L["r"]) * F.S
            # 遠い版（LOD）は体の面が粗く、細かい面より内側にあるので、玉を深く
            sink = {0: 0.0, 1: 0.0008, 2: 0.0015, 3: 0.0025}[LOD_LEVEL]
            pivot = Proot - nrm_s * (float(L.get("ball_in", 0.35)) * rball + sink)
            C = C - C[0] + pivot
            NR = len(C) - 1
            verts, pix, faces = [], [], []
            d0 = C[1] - C[0]; d0 /= max(np.linalg.norm(d0), 1e-12)
            def frame(t):
                e1 = np.cross(t, np.array([0.0, 1.0, 0.0])); e1 /= max(np.linalg.norm(e1), 1e-12)
                return e1, np.cross(t, e1)
            # 付け根を体の中へ差し込む（2026-12-12 その 6。使う人「全然付け根の隙間が改善しない」→ ギャラリーで近くから撮ると、足の上の端が
            # 玉のふた（管の切り口）のまま体の横に押し当てたように浮いて見えた。使う人「合っている」）：
            # 管の付け根の輪から、皮の向きの内側（−nrm_s）へ、輪の向きのまま（ねじらず）半径の 1.1・2.3 倍の深さまで管を続け、奥でふさぐ。
            # 管はいつも体の中から皮を通って出てくるので、端もふたも見えない。サイトは足全体を玉の中心（pivot）のまわりに回す（差し込んだ所も一緒に回るが、
            # 皮の向きは足の付け根の回しの軸＝体の横にほぼ沿うので、体の中にとどまる）
            # 奥ほど細く（たたんだ足では差し込んだ所が上へ振れ、太いままだと浅い輪の外の側が皮から 0.9 mm 出た）
            depth = [(3.0, 0.55), (1.5, 0.75)] if LOD_LEVEL == 0 else [(2.6, 0.6)]
            e1, e2 = frame(d0)
            rings = []   # (中心, e1, e2, 半径 m, s, 画素の行)
            for k, kr in depth:
                rings.append((pivot - nrm_s * k * rball, e1, e2, kr * rball, -1.0, 0))
            for i in range(NR + 1):
                t = C[min(i + 1, NR)] - C[max(i - 1, 0)]
                t /= max(np.linalg.norm(t), 1e-12)
                f1, f2 = frame(t) if i > 0 else (e1, e2)
                rings.append((C[i], f1, f2, rpx[i] * F.S, float(s[i]), i))
            # 絵を読む所（2026-12-12 その 6）：足の絵は上の端（長さの 7〜14%）が透明（体の輪郭の内側で、足の板の外）で、色も足の色ではない
            # → 長さの 16% から先までを、管の付け根から先へ引きのばして読む。管の横へずらす幅も、塗られた足の内側に収まる半径の 0.45 倍に（0.7 倍では
            # 足の絵の縁の外を読み、透明に近い所があった）
            s_rd = 0.16 + 0.84 * s
            xr = np.interp(s_rd * dl[-1], dl, P[:, 0]); yr = np.interp(s_rd * dl[-1], dl, P[:, 1])
            ring_s = []
            for (c, f1, f2, rr, sv, i) in rings:
                for j in range(RAD):
                    a = 2 * np.pi * j / RAD
                    verts.append(c + rr * (np.cos(a) * f1 + np.sin(a) * f2))
                    # 画像の向き：画素 x = X0 − X / S、画素 y = Z0 − Z / S
                    pix.append((xr[i] - f1[0] * rpx[i] * 0.45 * np.cos(a), yr[i] - f1[2] * rpx[i] * 0.45 * np.cos(a)))
                ring_s.append(max(sv, 0.0))
            NRING = len(rings)
            for i in range(NRING - 1):
                for j in range(RAD):
                    j2 = (j + 1) % RAD
                    faces.append([i * RAD + j, i * RAD + j2, (i + 1) * RAD + j2, (i + 1) * RAD + j])
            # 奥のふた（体の中）と、先の丸いふた
            deep = len(verts)
            verts.append(rings[0][0] - nrm_s * 0.3 * rball); pix.append((xr[0], yr[0]))
            for j in range(RAD):
                faces.append([deep, (j + 1) % RAD, j])
            tip = len(verts)
            verts.append(C[-1] + (C[-1] - C[-2]) / max(np.linalg.norm(C[-1] - C[-2]), 1e-12) * rpx[-1] * F.S * 0.8)
            pix.append((xr[-1], yr[-1]))
            last = (NRING - 1) * RAD
            for j in range(RAD):
                faces.append([last + j, last + (j + 1) % RAD, tip])
            verts = np.asarray(verts)
            # 面の向き：管の途中の四角が外向きか（ふたも同じ回り方で作ってあるので、まとめて裏返す）
            mi = len(depth) + NR // 2
            f0 = faces[mi * RAD]
            nrm = np.cross(verts[f0[1]] - verts[f0[0]], verts[f0[3]] - verts[f0[0]])
            if np.dot(nrm, verts[f0[0]] - rings[mi][0]) < 0:
                faces = [f[::-1] for f in faces]
            # ふたの向きも確かめる（前の玉のふたは光り方が逆で黒く見えた）
            for fc, c_out in ((faces[(NRING - 1) * RAD], verts[deep] - rings[0][0]), (faces[-1], verts[tip] - C[-1])):
                nn = np.cross(verts[fc[1]] - verts[fc[0]], verts[fc[2]] - verts[fc[0]])
                assert np.dot(nn, c_out) > 0, "leg cap faces inward"
            n = len(verts)
            fin = np.zeros((n, 3)); fin[:, 0] = 12; fin[:, 1] = li
            fin[:, 2] = np.r_[np.repeat(ring_s, RAD), 0.0, 1.0]
            print("leg root", li, side, "px", (rx0, ry0), "m", np.round(Proot * 1000, 1), "normal", np.round(nrm_s, 2))
            out.append(dict(verts=verts, faces=faces, pix=np.asarray(pix), fin=fin, piv=np.tile(pivot, (n, 1)),
                            name="%s_leg%d%s" % (F.sid, li, "L" if side > 0 else "R")))
    return out


def build_eyes(F):
    out = []
    for (ex, ey, r) in F.eyes:
        X, Z = F.to_m(ex, ey)
        R = r * F.S
        ys = float(F.surface_y(ex, ey))
        bm = bmesh.new()
        dome = F.cfg.get("eye_dome")
        # 平たい魚（flat）：目は目のある側だけ（裏の目の無い側には目玉を作らない。2026-11-29 使う人「裏側の模様が同じっておかしいでしょ明らかに」）
        # （Blender の +Y は glb の −Z になる。写真をそのままの向き（頭が左）で見る面は glb の −Z（+X が頭、−Z から見ると頭が左）なので、
        # 目のある側は side +1。はじめ side −1（glb の +Z）にして、表が写真の左右反転になり、ヒラメが右に目のある形になっていた。
        # 2026-11-29 使う人「ヒラメ系の裏表が逆だよギャラリーのデフォルトの角度が」）
        for side in ((1,) if F.flat else (1, -1)):
            # eye_seg（魚ごと。チンアナゴ 2026-11-29）：目玉の分け方を細かく（12×8 の粗い目玉は、平たいドームの面が頭の曲がった表面の弦になり、
            # 斜め前から目玉の前の側が頭の皮に隠れた）。遠い版（LOD）はそのまま
            es = F.cfg.get("eye_seg") if LOD_LEVEL == 0 else None
            g = bmesh.ops.create_uvsphere(bm, u_segments=es[0] if es else LOD_PARAMS[3], v_segments=es[1] if es else LOD_PARAMS[4], radius=1.0)
            for v in g["verts"]:
                lx, ly, lz = v.co
                if dome:
                    # eye_dome（組み立ての魚 crafted.ts の buildEye と同じ）：縁は頭の表面のすぐ内側（全長の 0.06%）に沿い、真ん中は半径の dome 倍
                    # 外へふくらむ。裏の半分は頭の中へ。前は横だけ半分につぶした平たい円盤で、斜め・後ろから円盤の側面が黒く見え、目を回すと
                    # 円盤の縁が動いて体の絵の目がのぞいた（ノドグロ。使う人「眼が球じゃないのが問題なんじゃない？」。2026-11-26）
                    px, py = ex - lx * R / F.S, ey - lz * R / F.S
                    surf = float(F.surface_y(np.clip(px, F.XF, F.XB), py))
                    lat = surf - 0.0006 * F.cfg["length"] + (dome * R * ly if ly >= 0 else 0.3 * R * ly)
                    cap = F.cfg.get("eye_cap")
                    if cap and ly >= 0:
                        # eye_cap（魚ごと。チンアナゴ 2026-11-29）：目玉の表は、頭の表面に沿わせず、目の中心の接平面からふくらむ球の一部に
                        # （縁だけ皮に付け、縁から ly = cap までで移る）。頭が細く丸い魚では、表面に沿わせた目玉が頭の丸みと一緒に曲がり、
                        # 斜め前・上から見ると目玉の前と上の側が横向きになって見えなくなり、縦の線で切れて見えた。Codex に描かせた本物の目は、
                        # 頭の丸みから外へ出た丸い目玉で、まわりの皮がくぼみになって受けている
                        # 表は半径 1.4R の球（目の中心で頭の表面から dome × R 出る）。平らな接平面からふくらませると、頭が丸く逃げる上と前で
                        # 目玉の横の壁が高くなり、正面・上から箱のように出っぱった
                        Rs = 1.4 * R
                        rho = R * min(1.0, float(np.hypot(lx, lz)))
                        base = surf - 0.0006 * F.cfg["length"]
                        top_ = ys + dome * R - (Rs - np.sqrt(Rs * Rs - rho * rho))
                        k = ss(0.0, float(cap), ly)
                        lat = base + max(top_ - base, 0.0) * k
                    v.co = (X + lx * R, side * lat, Z + lz * R)
                else:
                    v.co = (X + lx * R, side * (ys - 0.25 * R + ly * R * 0.5), Z + lz * R)
        me = bpy.data.meshes.new(F.sid + "_eye"); bm.to_mesh(me); bm.free()
        co = np.array([v.co[:] for v in me.vertices])
        xp = ex - (co[:, 0] - X) / F.S * 0.9
        yp = ey - (co[:, 2] - Z) / F.S * 0.9
        u, v = body_uv_of(F, xp, yp)
        loops = np.zeros(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", loops)
        uvl = me.uv_layers.new(name="UVMap")
        uvl.data.foreach_set("uv", np.stack([u[loops], v[loops]], -1).ravel())
        # eye_fill：体の絵の目の所は虹彩の模様で塗るので、目玉は体の絵を読まず、写真の目をそのまま入れた自分のます目を読む（make で UV を付け直す。
        # 前は目玉も塗った所を読み、glb だけで見ると金属の円盤になった。サイトは目玉を頭の写真で描くので見えていなかった）
        F.eye_loops = getattr(F, "eye_loops", []) + [(me, xp[loops], yp[loops])]
        for p in me.polygons:
            p.use_smooth = True
        ob = bpy.data.objects.new(F.sid + "_eye", me)
        bpy.context.scene.collection.objects.link(ob)
        n = len(co)
        fin = np.tile([6.0, 1.0, 0.0], (n, 1))
        if F.cfg.get("eye_back_hide"):
            # eye_back_hide（2026-11-29 ボラ）：頭の中へ入った目玉の裏の半分に印（_FIN の 3 つ目 = 1）。サイト（photo-fish.ts）はそこを描かない。
            # 目が口の近くにあり頭の細い魚で、口を開くと、頭の中ごしに向こう側の目玉の裏が、口の中に下がる銀色のしずくに見えた
            # （外からは頭の皮に隠れて見えない所。えらを開いたときも同じ）
            # 裏の半分は、頭の表面のすぐ内側（縁）より、さらに頭の中へ入った頂点（並び順に頼らず、できた形から決める）
            px, py = ex - (co[:, 0] - X) / F.S, ey - (co[:, 2] - Z) / F.S
            surf = np.array([float(F.surface_y(np.clip(a, F.XF, F.XB), b)) for a, b in zip(px, py)])
            # 目玉全体は 0.5（印のある魚。サイトは内向きの面も描かない）、裏の半分は 1
            fin[:, 2] = 0.5
            fin[np.abs(co[:, 1]) < surf - 0.0006 * F.cfg["length"] - 0.02 * R, 2] = 1.0
        set_attr(me, "_FIN", fin)
        set_attr(me, "_PIV", np.zeros((n, 3)))
        out.append(ob)
    return out


def sheet(F, mask, name, cell, place, rows=2):
    """Grid over the mask's bbox, cells without fin pixels removed. place(xp, yp) -> (X, Y, Z) metres.
    rows: the fewest rows (a long low fin needs several, or it cannot fold ray by ray)"""
    ys, xs = np.nonzero(mask)
    x0, x1, y0, y1 = xs.min() - 2, xs.max() + 2, ys.min() - 2, ys.max() + 2
    nx = int(np.clip(round((x1 - x0) / cell), 2, 40)); ny = int(np.clip(round((y1 - y0) / cell), rows, 24))
    gx = np.linspace(x0, x1, nx + 1); gy = np.linspace(y0, y1, ny + 1)
    cov = dilate(mask, 3)
    keep = np.zeros((ny, nx), bool)
    for j in range(ny):
        for i in range(nx):
            keep[j, i] = cov[int(gy[j]):int(gy[j + 1]) + 1, int(gx[i]):int(gx[i + 1]) + 1].any()
    used = {}
    verts, faces, pix = [], [], []

    def vid(i, j):
        if (i, j) not in used:
            used[(i, j)] = len(verts)
            verts.append(place(gx[i], gy[j])); pix.append((gx[i], gy[j]))
        return used[(i, j)]
    for j in range(ny):
        for i in range(nx):
            if keep[j, i]:
                faces.append((vid(i, j), vid(i, j + 1), vid(i + 1, j + 1), vid(i + 1, j)))
    return np.array(verts), faces, np.array(pix), (x0, y0, x1, y1)


def build_wings(F, cell, pelvic_root):
    """wings（魚ごと。トビウオ 2026-12-02 使う人「胸鰭を別にcodexに作らせて装着して。上から見るとこう。胸鰭も羽みたいに広がるけど、
    腹びれも実は2つに分かれていて羽のように広がる。腹鰭の位置はいまのところでいい」）：
    胸びれと腹びれを、横の写真の板（体の横に立つ 1 枚・お腹の下の真ん中の 1 枚）でなく、左右に広げた羽にする。
    形と絵は Codex に描かせた真上から見た画像（refs/fish/<id>_top.png と、ひれを消した <id>_top_nofins.png。scripts/crafted/gen_top.sh）の、
    体の横へ張り出したひれ（2 つの画像の差）から取る。片側（大きい方）を左右に使う。前の大きな部品が胸びれ、後ろが腹びれ。
    大きさは真上の画像の体の長さを横の写真の体の長さに合わせて写す。付け根は、胸びれは横の写真の胸びれの付け根、
    腹びれは横の写真の腹びれ（縦のひれの部品から外した物）の付け根。羽は付け根から外へ、上へ dihedral（rad）だけ上がる。
    部位 5（シェーダーの腹びれの動き：体の前後の軸のまわりに上下へ開き閉じ）。重み weight で動く量を小さく"""
    cfg = F.cfg["wings"]
    top = load_rgb(REF + F.sid + "_top.png")
    nof = align(top, load_rgb(REF + F.sid + "_top_nofins.png"))
    border = np.concatenate([top[:12].reshape(-1, 3), top[-12:].reshape(-1, 3), top[:, :12].reshape(-1, 3), top[:, -12:].reshape(-1, 3)])
    bg = np.median(border, 0)

    def mask(img):
        diff = np.linalg.norm(img - bg, axis=-1)
        return box_blur(ss(0.05, 0.12, diff), 2) > 0.5
    fish_t = components(mask(top))[0]
    body_t = components(mask(nof))[0]
    # 体の縁に残る細い帯で前後のひれがつながらないよう、体から少し離して分ける（離した分は付け根で体の幅に足す）
    fins_t = fish_t & ~dilate(body_t, 8)
    by, bx = np.nonzero(body_t)
    mid_v = float(np.median(by))
    tx0, tx1 = bx.min(), bx.max()
    # 真上の画像の 1 画素 = 横の写真の何画素（体の長さ：口先から尾の付け根まで）
    s = (F.XB - F.XF) / max(1, tx1 - tx0)
    lat = []
    for c in components(fins_t):
        ys, xs = np.nonzero(c)
        if c.sum() < 0.002 * fins_t.size:
            continue
        # 体の横へ張り出した部品（真ん中の線から体の幅より外まで出る）。尾びれ・背びれは真ん中の線に沿う
        half = 0.5 * body_t[:, int(np.median(xs))].sum()
        if np.abs(ys - mid_v).max() < 2.0 * half:
            continue
        if np.mean(xs) > tx1:
            continue   # 尾びれ
        lat.append(dict(m=c, up=float(np.mean(ys)) < mid_v, x=float(np.mean(xs)), n=int(c.sum())))
    # 胸びれと腹びれが分かれている側（部品が多い側。同じなら胸びれの大きい側）
    sides = {u: sorted([d for d in lat if d["up"] == u], key=lambda d: d["x"]) for u in (True, False)}
    mine = max(sides.values(), key=lambda L: (min(len(L), 2), L[0]["n"] if L else 0))
    print("wings", [(round(d["x"]), d["n"], d["up"]) for d in lat])
    pect_m = mine[0]["m"]
    pelv_m = mine[1]["m"] if len(mine) > 1 else None
    # 絵：真上の画像の色から背景を引いた色と、背景との差の透け具合（透けた膜）
    srcl = to_lin(top)
    bgl = to_lin(bg)
    diff = np.linalg.norm(top - bg, axis=-1)
    a = np.clip((diff - 0.03) / 0.18, float(cfg.get("alpha_min", 0.45)), 1.0)
    col = (srcl - bgl * (1 - a[..., None])) / np.maximum(a[..., None], 0.05)
    out = []
    mpp = F.S   # 横の写真の 1 画素 = メートル
    for key, m, (xb, yb), wt in (("wing_p", pect_m, F._wing_pect_root, cfg.get("pect_weight", 0.3)),
                                 ("wing_v", pelv_m, pelvic_root, cfg.get("pelvic_weight", 0.4))):
        if m is None or yb is None:
            continue
        # 付け根：体に接する所の真ん中（真上の画像）
        root = m & dilate(body_t, 12)   # ひれは体から 8 画素離して切り分けたので、それより広く
        assert root.any(), key + "：真上の画像で体に接する所がない"
        ry, rx = np.nonzero(root)
        ur, vr = float(np.mean(rx)), float(np.mean(ry))
        img = np.concatenate([np.clip(col, 0, 1), (a * box_blur(dilate(m, 1).astype(np.float32), 1))[..., None]], -1).astype(np.float32)
        w_base = float(F.surface_y(np.clip(xb, F.XF, F.XB), yb))
        Xb, Zb = F.to_m(xb, yb)
        dih = float(cfg.get("pect_dihedral" if key == "wing_p" else "pelvic_dihedral", 0.1))
        for side in (1, -1):
            def place(u, v, side=side, xb=xb, Xb=Xb, Zb=Zb, w_base=w_base, ur=ur, vr=vr, dih=dih):
                X = Xb - (u - ur) * s * mpp
                d = abs(v - vr) * s * mpp
                return (X, side * (w_base + 0.0004 + d * math.cos(dih)), Zb + d * math.sin(dih))
            verts, faces, pix, rect = sheet(F, m, f"{F.sid}_{key}", cell / s, place)
            piv = np.array([Xb, side * w_base, Zb])
            out.append(dict(verts=verts, faces=faces, pix=pix, rect=rect, part=5, kind=key, mask=m, img=img,
                            weight=np.full(len(verts), wt), piv=piv))
    return out


def build_fins(F):
    """Returns list of (object, rect_px, kind) ; UVs filled in later by the packer."""
    parts = []
    cell = max(F.XB - F.XF, 1) / (LOD_PARAMS[2] * max(1.0, float(F.cfg.get("long_body", 0))))
    wings = F.cfg.get("wings")
    pelvic_root = (None, None)
    median = list(F.median)
    if wings:
        # 横の写真の腹びれ（お腹の下の縦のひれの部品で、真ん中が wings の pelvic_x（体の前 0〜後ろ 1）の中）は羽にするので、縦のひれから外す
        lo, hi = wings.get("pelvic_x", (0.35, 0.7))
        keep = []
        for m in median:
            ys, xs = np.nonzero(m)
            u = (float(np.mean(xs)) - F.XF) / max(1, F.XB - F.XF)
            mid = 0.5 * (F.TOP(np.clip(np.mean(xs), F.XF, F.XB)) + F.BOT(np.clip(np.mean(xs), F.XF, F.XB)))
            if lo < u < hi and np.mean(ys) > mid and pelvic_root[0] is None:
                # 付け根：体に接する所の前の半分（腹びれは前の端で体に付き、後ろへ伸びる）
                att = m & dilate(F.body, 4)
                ay, ax = np.nonzero(att if att.any() else m)
                front = ax <= ax.min() + 0.5 * (ax.max() - ax.min())
                pelvic_root = (float(np.mean(ax[front])), float(np.mean(ay[front])))
                continue
            keep.append(m)
        median = keep
        print("wings pelvic root", pelvic_root)
    for k, m in enumerate(median):
        verts, faces, pix, rect = sheet(F, m, f"{F.sid}_fin{k}", cell,
                                        lambda x, y: (*F.to_m(x, y)[:1], 0.0, F.to_m(x, y)[1]),
                                        F.cfg.get("fin_rows", 2) if not LOD else 2)
        part = dict(verts=verts, faces=faces, pix=pix, rect=rect, part=1, kind="median%d" % k, mask=m)
        if F.cfg.get("legs"):
            # legs：足の板（足の線の点の半分より多くを含むひれの部品）は形を作らず、絵のます目だけ残す（build_legs の管がこのます目を読む）
            P = np.concatenate([np.asarray(L["pts"], float) for L in F.cfg["legs"]])
            inside = m[np.clip(P[:, 1].astype(int), 0, F.H - 1), np.clip(P[:, 0].astype(int), 0, F.W - 1)]
            if inside.mean() > 0.5:
                part["nogeo"] = True
                F._legs_kind = part["kind"]
                print("legs plate", part["kind"], "points inside", round(float(inside.mean()), 2))
        hm = getattr(F, "horn_mask", None)
        if hm is not None and (m & hm).sum() > 0.5 * hm.sum():
            # horn：動かない硬いとげ（重み -1 が印。photo-fish.ts の addFlutterWeights がこの板にひれの動きを付けない）
            part["weight"] = -np.ones(len(verts))
        parts.append(part)
    if wings and F.pect is not None:
        ys, xs = np.nonzero(F.pect)
        xa = xs.min(); xlen = max(xs.max() - xa, 1)
        F._wing_pect_root = tuple(np.mean(F.pect_base, 0)) if F.pect_base else (xa, ys[xs < xa + 0.12 * xlen].mean())
        return parts + build_wings(F, cell, pelvic_root)
    if F.pect is not None:
        ys, xs = np.nonzero(F.pect)
        xa = xs.min(); xlen = max(xs.max() - xa, 1)
        x_base, y_base = xa, ys[xs < xa + 0.12 * xlen].mean()
        if F.pect_base:
            # Codex に聞いた付け根の線（いちばん前の所は、お腹の下へ張り出した先のこともある。マゴチ）
            x_base, y_base = np.mean(F.pect_base, 0)
        # 付け根の体の幅より内へは寄せない（体の表面に沿わせると、お腹の下へ出た所が体の真ん中へ巻き込む。マゴチの大きな胸びれ）
        # 胸びれの板を置く所だけを上へずらす（pect_up：体長に対する割合。絵は写真の同じ所から切り抜く）
        up = F.cfg.get("pect_up", 0.0) * (F.tail_px - F.snout_px)
        y_base = y_base - up
        w_base = float(F.surface_y(np.clip(x_base, F.XF, F.XB), y_base))
        cone = None
        if F.cfg.get("pect_cone"):
            # pect_cone（魚ごと。ミノカサゴ 2026-12-03 使う人「胸鰭が体にめり込んでる」）：胸びれの板は、点ごとにその場所の体の表面の少し外に
            # 置くので、体に沿って曲がった板になる。体の横を広く覆う大きな扇では、サイトで扇を開く・下げる・ねじると、点が体の厚い所の上へ
            # 動いても深さは元のままで、体に入った。付け根からの距離ごとに、扇が回って届く向き（扇の向きの範囲 ± 15°。25° では閉じた扇の後ろ側が体から 1cm 浮いた）の体のいちばん
            # 厚い所より外に置く（距離とともに減らない。付け根から外へ少し開いた扇になる）
            fy, fx = np.nonzero(F.pect)
            fa = np.arctan2(fy - y_base, fx - x_base)
            a_lo, a_hi = fa.min() - 0.26, fa.max() + 0.26
            by, bx = np.nonzero(F.body[::3, ::3]); by = by * 3; bx = bx * 3
            ab = np.arctan2(by - y_base, bx - x_base); rb = np.hypot(bx - x_base, by - y_base)
            sel = (ab > a_lo) & (ab < a_hi)
            sw = np.array([float(F.surface_y(np.clip(x, F.XF, F.XB), y)) for x, y in zip(bx[sel], by[sel])])
            rmax = float(np.hypot(fx - x_base, fy - y_base).max()) * 1.05
            bins = np.linspace(0, rmax, 48)
            prof = np.full(len(bins), w_base)
            np.maximum.at(prof, np.clip(np.searchsorted(bins, rb[sel]), 0, len(bins) - 1), sw)
            cone = (bins, np.maximum.accumulate(prof))
            print("pect_cone w_base", round(w_base * 100, 2), "cm  max", round(float(cone[1][-1]) * 100, 2), "cm")
        for side in (1, -1):
            def place(x, y, side=side):
                y = y - up
                X, Z = F.to_m(x, y)
                rr = np.clip((x - xa) / xlen, 0, 1)
                if F.cfg.get("pect_attach"):
                    # 付け根をその場所の体の表面から 0.4mm に置く（付け根の真ん中の体の幅で止めると、体が細くなる付け根の下の方で
                    # 4mm ほど浮き、胸びれが体から離れて見えた。ノドグロ・マアジ 2026-11-27 使う人「胸鰭が体と離れてるからくっつけて」）。
                    # 体の真ん中へ巻き込まないよう、付け根の真ん中の幅の半分より内へは寄せない
                    w = np.maximum(F.surface_y(np.clip(x, F.XF, F.XB), y), 0.5 * w_base)
                    # 浮かせる幅は体長に合わせる（体長 27cm 以上は 0.4mm のまま。みゆきメダカ 2026-12-02 使う人「胸鰭が体から離れてる」：
                    # 体長 3.5cm の魚では 0.4mm が体の幅の 1 割ほどになり、上や前から見ると付け根と体の間にすき間が見えた）
                    Y = side * (w + min(0.0004, 0.0015 * F.cfg["length"]) + 0.03 * F.cfg["length"] * rr ** 1.3)
                    if cone is not None:
                        # 付け根からの距離の、扇が届く所の体のいちばん厚い所＋1mm より内へは置かない
                        wc = np.interp(np.hypot(x - x_base, y - y_base), cone[0], cone[1]) + 0.001 + 0.03 * F.cfg["length"] * rr ** 1.3
                        Y = side * np.maximum(side * Y, wc)
                else:
                    w = np.maximum(F.surface_y(np.clip(x, F.XF, F.XB), y), w_base)
                    Y = side * (w + 0.0015 + 0.03 * F.cfg["length"] * rr ** 1.3)
                return (X, Y, Z)
            verts, faces, pix, rect = sheet(F, F.pect, f"{F.sid}_pect", cell * 0.7, place)
            rr = np.clip((pix[:, 0] - xa) / xlen, 0, 1)
            Xp, Zp = F.to_m(x_base, y_base)
            piv = np.array([Xp, side * w_base, Zp])
            parts.append(dict(verts=verts, faces=faces, pix=pix, rect=rect, part=4, kind="pect", mask=F.pect,
                              weight=np.clip(rr / 0.25, 0, 1) ** 1.5, piv=piv))
    return parts


def pack(rects, skyline=False):
    """ひれのます目の並べ方。ふだんは高さ順に 1 段ずつ左から詰める（shelf）。skyline（NEW_FISH の pack_skyline）は、置いた所の
    下の端の線（スカイライン）を持ち、いちばん上に置ける所へ置く（背の高い尾びれの段の下の、短いひれの下の空きも使う）。
    マアジ 2026-11-27：長い胸びれのます目が段に入りきらず、ひれ全部が 0.757 倍に縮んだ（3 の合格は 0.8 以上）"""
    keys = list(rects)

    def sky(k):
        order = sorted(keys, key=lambda t: -(rects[t][3] - rects[t][1]))
        top = np.full(AW, float(PAD))
        place = {}
        used = 0.0
        for t in order:
            w = (rects[t][2] - rects[t][0]) * k + 1; h = (rects[t][3] - rects[t][1]) * k + 1
            if w > AW - 2 * PAD:
                return None, 1e9
            wi = min(AW, int(np.ceil(w + PAD)))
            best = None
            for x in range(PAD, int(AW - PAD - w) + 1, 2):
                y = top[x:x + wi].max()
                if best is None or y < best[1]:
                    best = (x, y)
            x, y = best
            place[t] = (float(x), float(y))
            top[x:x + wi] = y + h + PAD
            used = max(used, y + h + PAD)
        return place, used

    def shelf(k):
        order = sorted(keys, key=lambda t: -(rects[t][3] - rects[t][1]))
        x = y = float(PAD); sh = 0.0
        place = {}
        for t in order:
            w = (rects[t][2] - rects[t][0]) * k + 1; h = (rects[t][3] - rects[t][1]) * k + 1
            if w > AW - 2 * PAD:
                return None, 1e9
            if x + w > AW - PAD:
                x, y, sh = float(PAD), y + sh + PAD, 0.0
            place[t] = (x, y); x += w + PAD; sh = max(sh, h)
        return place, y + sh + PAD
    fit = sky if skyline else shelf
    lo, hi = 0.02, 3.0
    for _ in range(40):
        k = (lo + hi) / 2
        _, used = fit(k)
        lo, hi = (k, hi) if used <= FIN_ROWS else (lo, k)
    place, _ = fit(lo)
    return lo, place


def bake(F, fin_parts, k, place, eye_tiles=None):
    atlas = np.zeros((AH, AW, 4), np.float32)          # row 0 = V 0 (bottom)
    rows = np.arange(FIN_ROWS, AH)
    vm = ((rows + 0.5) / AH - BODY_V0) / (1 - BODY_V0)
    U = (np.arange(AW) + 0.5) / AW
    uu, vv = np.meshgrid(U, vm)
    xp = F.XF + uu * (F.XB - F.XF)
    t = vv * np.pi
    yp, side = F.section(xp, t)
    hw = np.abs(side)
    # how squarely each texel faces the camera that took the photo (projection stretch)
    dYt, dZt = np.gradient(hw, axis=0), np.gradient(-yp, axis=0)
    dx = (F.XB - F.XF) / AW
    dYx, dZx = np.gradient(hw, axis=1) / dx, np.gradient(-yp, axis=1) / dx
    nx = dYt * dZx - dZt * dYx; ny = dZt; nz = -dYt
    facing = np.abs(ny) / np.maximum(np.sqrt(nx * nx + ny * ny + nz * nz), 1e-9)
    p_in = bilinear(F.inside, xp, yp)
    w = (ss(0.15, 0.45, facing) * ss(0.2, 0.9, p_in))[..., None]
    # 明るい灰色の背景（#lightbg）の写真で fin_no_white の魚は、背中・お腹の真ん中（輪郭のちょうど上）を、輪郭から 3 画素内側で読む（12 画素にすると、引き伸ばした筋になって悪くなった）。
    # 輪郭の画素には背景の灰色が混ざり、幅の広い魚（トラフグ）では背中の真ん中に灰色のすじが通った（2026-11-28）。暗い背景のノドグロは変わらない
    ysmp = yp
    if F.cfg.get("fin_no_white") and float(np.mean(F.bg)) > 0.35:
        ysmp = np.clip(yp, F.TOP(xp) + 3, F.BOT(xp) - 3)
    if F.cfg.get("edge_in"):
        # edge_in（魚ごと。絵の魚 2026-12-11 落書きのマダイ）：絵の輪郭の線（鉛筆の灰色）が体の縁にあり、背中・お腹の真ん中にそのまま読まれて、
        # 上と下から見ると灰色の帯になった。縁から edge_in 画素より外は、その線で折り返して内側の画素を読む（引き伸ばさないので筋にならない）
        n = float(F.cfg["edge_in"]); t0, b0 = F.TOP(xp) + n, F.BOT(xp) - n
        ysmp = np.where(ysmp < t0, 2 * t0 - ysmp, np.where(ysmp > b0, 2 * b0 - ysmp, ysmp))
    ysmp0, w0 = ysmp, w
    if F.cfg.get("box") or F.cfg.get("fold_head"):
        # fold_head（魚ごと。チンアナゴ 2026-11-29）：箱でない魚の頭（口先 0〜fold_head）でも同じ折り返しで読む（丸くした口先と額の上の面が
        # 写真の輪郭の外になり、模様のない無地のぼかしになった）
        # box の魚（ハコフグ 2026-11-29）：箱の平らな上の面と下の面は横の写真にほとんど写らず、輪郭の 1 画素の色が横へ伸びて
        # 頭の上に横じまが出た。上下の面は、横の面の角（写真を正面から見る所が終わる所）で折り返して、角から内へ同じ道のりの
        # 写真を読む（横の面の板と点の模様が、角をまたいで上の面へ続く）
        ds = np.sqrt(np.gradient(yp, axis=0) ** 2 + np.gradient(hw, axis=0) ** 2)
        s = np.cumsum(ds, axis=0)
        cols = np.arange(AW)
        e = float(F.cfg.get("box_end", 0.8)) if F.cfg.get("box") else float(F.cfg["fold_head"])
        ok = facing > 0.5
        ti = np.argmax(ok, axis=0)                              # 上の角の行
        bi = ok.shape[0] - 1 - np.argmax(ok[::-1], axis=0)      # 下の角の行
        rr = np.arange(ok.shape[0])[:, None]
        y_t, s_t = yp[ti, cols], s[ti, cols]
        y_b, s_b = yp[bi, cols], s[bi, cols]
        if F.cfg.get("fold_head") and not F.cfg.get("box"):
            # 丸い断面では、写真を正面から見る所の終わる行が列ごとに 1 行ずつ跳び、折り返した模様の境がぎざぎざの階段になった。列に沿ってならす
            kk2 = np.ones(15) / 15
            sm = lambda a: np.convolve(np.pad(a, 7, mode="edge"), kk2, "valid")
            y_t, s_t, y_b, s_b = sm(y_t), sm(s_t), sm(y_b), sm(s_b)
        up = (rr < ti) & (uu < e + 0.02)
        dn = (rr > bi) & (uu < e + 0.02)
        if F.cfg.get("fold_head") and not F.cfg.get("box"):
            up = (rr < ti) & (uu < e + 0.04)
        if F.cfg.get("fold_head") and not F.cfg.get("box"):
            # 丸い頭（チンアナゴ）では、のどは白っぽくて模様が少ない。下の面まで折り返すと、あごの下にぎざぎざの模様が出た。上の面だけ
            dn = np.zeros_like(dn)
        dd = s_t - s
        yu = np.where(up, y_t + dd, np.where(dn, y_b - (s - s_b), ysmp))
        # 角のすぐ下に目がある列は、目の後ろ（目 2.9 つ分後ろ）の列の写真を、同じ角からの道のりで読み、なだらかに混ぜる（はじめは目まで
        # 読み、頭の上に目の写真が 2 つの円盤になって出た。目の手前で折り返しをくり返すと、細かい縞のバーコードになった）
        xc0 = xp[0]
        wE = np.zeros(AW); C2 = cols.copy()
        for ex, ey, r in F.eyes:
            kk = 1 - ss(1.2 * r, 1.7 * r, np.abs(xc0 - ex))
            sh = int(round(2.9 * r / ((F.XB - F.XF) / AW)))
            C2 = np.where(kk > wE, np.clip(cols + sh, 0, AW - 1), C2)
            wE = np.maximum(wE, kk)
        eye_x2 = np.broadcast_to(xc0[C2], yp.shape)
        eye_y2 = np.clip(y_t[C2] + dd, F.TOP(eye_x2) + 3, F.BOT(eye_x2) - 3)
        eye_k = (wE[None, :] * up)[..., None]
        ysmp = np.clip(yu, F.TOP(xp) + 3, F.BOT(xp) - 3)
        w = np.where((up | dn)[..., None], ss(0.2, 0.9, bilinear(F.inside, xp, ysmp))[..., None], w)
    col = bilinear(F.skin, xp, ysmp) * w + bilinear(F.skin_blur, xp, ysmp) * (1 - w)
    if (F.cfg.get("box") or F.cfg.get("fold_head")) and len(F.eyes):
        col2 = bilinear(F.skin, eye_x2, eye_y2)
        col = col * (1 - eye_k) + col2 * eye_k
    if F.cfg.get("fold_head") and not F.cfg.get("box"):
        # 折り返して読む所の後ろの端を、ふつうの読み方へなだらかに移す（そのまま切ると、上から見て背中に四角い模様の境が出た）
        col0 = bilinear(F.skin, xp, ysmp0) * w0 + bilinear(F.skin_blur, xp, ysmp0) * (1 - w0)
        kf = (1 - ss(float(F.cfg["fold_head"]) - 0.01, float(F.cfg["fold_head"]) + 0.04, uu))[..., None]
        col = col0 + (col - col0) * kf
    if F.cfg.get("wrap_uv"):
        # wrap_uv（魚ごと。チンアナゴ 2026-11-29 使う人「背中や腹にも模様がある状態にして欲しい。3Dモデルが筒状だから、1枚の画像を均等に左右に分けて
        # 貼ればうまく行くんじゃない？変に引き延ばしたりしなければ」）：真横からの投影でなく、断面の周りの道のりに沿って、写真の体の上の縁から
        # 下の縁までを左右それぞれに均等に貼る（背中の真ん中 = 写真の上の縁、お腹の真ん中 = 下の縁）。投影では背中とお腹に写真の数画素が
        # 広く伸び、ぼかしに置きかえていたので、背中とお腹が模様のない帯になった。尾の付け根は尾びれの板と同じ投影へ戻す
        ds = np.sqrt(np.gradient(yp, axis=0) ** 2 + np.gradient(hw, axis=0) ** 2)
        s = np.cumsum(ds, axis=0)
        s = s - s[:1]
        frac = s / np.maximum(s[-1:], 1e-6)
        xc = xp[0]
        pt = np.empty(AW); pb = np.empty(AW)
        for i, x in enumerate(xc):
            xi = int(np.clip(round(x), 0, F.W - 1))
            m = np.flatnonzero(F.body[:, xi])
            if len(m) > 4:
                pt[i], pb[i] = m[0] + 2, m[-1] - 2
            else:
                pt[i], pb[i] = F.TOP(x) + 2, F.BOT(x) - 2
        k5 = np.ones(9) / 9
        pt = np.convolve(np.pad(pt, 4, mode="edge"), k5, "valid")
        pb = np.convolve(np.pad(pb, 4, mode="edge"), k5, "valid")
        yw = pt[None, :] + frac * (pb - pt)[None, :]
        # 写真の目は体の上の縁の近くにあり、周りに沿って貼ると目の色が頭の上に帯になって巻き付いた。周りに沿って読む写真は、目の所を
        # 目の 2.9 つ分後ろの皮で埋める（目は目玉の形が覆うので、体の絵に目は要らない）
        skw = F.skin.copy()
        yy, xx = np.mgrid[0:F.H, 0:F.W]
        for ex, ey, r in F.eyes:
            d = np.hypot(xx - ex, yy - ey)
            m = (1 - ss(1.15 * r, 1.45 * r, d))[..., None]
            sh = int(round(2.9 * r))
            shifted = np.roll(F.skin, -sh, axis=1)
            skw = skw * (1 - m) + shifted * m
        colw = bilinear(skw, xp, yw)
        kt2 = ss(0.85, 0.95, uu)[..., None]
        col = colw * (1 - kt2) + col * kt2
    if F.cfg.get("crafted_tail"):
        # 尾の付け根（体の後ろの 1 割）は、尾びれの板と同じ元の写真の同じ画素へなだらかに移す（crafted_tail の 5。ひれを消した写真は
        # Codex が描き直していて、尾の付け根の色が元の写真と違う）。輪郭のいちばん端の 2 画素は背景が混ざるので内側を読む
        src_lin = to_lin(F.src)
        kt = ss(0.88, 0.97, uu)[..., None]
        ys = np.clip(yp, F.TOP(xp) + 2, F.BOT(xp) - 2)
        if getattr(F, "_white", None) is not None:
            # fin_rim_trim（ウツボ 2026-12-02）：尾の先では体が細く、元の画像のひれの白いふちの画素を読んで、体の先が白くなった。白い所は読まない
            kt = kt * (1 - bilinear(F._white.astype(np.float32), xp, ys))[..., None]
        if F.cfg.get("glass"):
            # glass：元の画像も背景を引いた色で読む（透け具合も同じ所から。下で使う）
            src_lin = F.glass_src[1]
        col = col * (1 - kt) + bilinear(src_lin, xp, ys) * kt
    atlas[FIN_ROWS:, :, :3] = lin_to_srgb(col)
    atlas[FIN_ROWS:, :, 3] = 1.0
    if F.cfg.get("glass"):
        # glass（グラスキャット）：体の透け具合（Fish._glass）を、体の色と同じ所から読む。尾の付け根は元の画像の透け具合へ
        ga = bilinear(F.glass_a, xp, ysmp) * w[..., 0] + bilinear(box_blur(F.glass_a, 10), xp, ysmp) * (1 - w[..., 0])
        if F.cfg.get("crafted_tail"):
            ga = ga * (1 - kt[..., 0]) + bilinear(F.glass_src[0], xp, ys) * kt[..., 0]
        atlas[FIN_ROWS:, :, 3] = ga
    # 背中の真ん中の線（体の輪の上の端）は、体の所の端の行（FIN_ROWS）をちょうど読む。その外はひれとの間の PAD で透明なので、
    # 読む色が半分透けて背中の真ん中が細く抜け、背びれと体の間のすき間に見えた。端の行を PAD の半分まで伸ばす
    atlas[FIN_ROWS - PAD // 2:FIN_ROWS] = atlas[FIN_ROWS]
    # 縦のひれの板は、体の輪郭の中（3 画素より内）を透明に。ひれの付け根と体の輪郭の間は「ひれに囲まれた穴」として体の色で
    # 埋まっていて、体の中に隠れるはずが、ひれの前後の端では体の下にのぞき、縦の線に見えた
    yy, xx = np.mgrid[0:F.H, 0:F.W]
    xc = np.clip(xx, F.XF, F.XB)
    inside = erode((yy >= F.TOP(xc)) & (yy <= F.BOT(xc)) & (xx >= F.XF) & (xx <= F.XB), 3)
    for p in fin_parts:
        key = p["kind"]
        x0, y0, x1, y1 = p["rect"]
        ox, oy = place[key]
        pw = int(math.ceil((x1 - x0) * k)); ph = int(math.ceil((y1 - y0) * k))
        PX, PY = np.meshgrid(np.arange(int(ox), min(AW, int(ox) + pw + 1)), np.arange(int(oy), min(FIN_ROWS, int(oy) + ph + 1)))
        sx = x0 + (PX + 0.5 - ox) / k; sy = y0 + (PY + 0.5 - oy) / k
        # 自分の画像を持つ板（wings の羽：真上から見た画像の画素）は、その画像から読む
        c = bilinear(p["img"] if "img" in p else (F.plate if p["part"] == 4 else F.plate_nopect), sx, sy)
        # そのひれの所だけ（写真のひれは全部 1 枚にあるので、四角の中のほかのひれ、尾びれの横のしりびれや腹びれの前の胸びれが、
        # 板の端のます目に細い縦の帯として出る）
        # crafted_tail の尾びれは、体の中へ入れた根元を抜かない（体の後ろの端で体の幅が 0 になる所まで、板が続く）
        tail_root = F.cfg.get("crafted_tail") and p["part"] == 1 and F._is_caudal(p["mask"])
        own = dilate(p["mask"], 2) & (~inside if p["part"] == 1 and not tail_root and "img" not in p else True)
        c[..., 3] *= np.clip(bilinear(box_blur(own.astype(np.float32), 1)[..., None], sx, sy)[..., 0], 0, 1)
        rr = FIN_ROWS - 1 - PY
        atlas[rr, PX, :3] = lin_to_srgb(c[..., :3])
        atlas[rr, PX, 3] = c[..., 3]
    # 1 色のます目（ひげ。build_barbels）
    for key, ((x0, y0, x1, y1), rgba) in getattr(F, "_solid_tiles", {}).items():
        ox, oy = place[key]
        pw = int(math.ceil((x1 - x0) * k)); ph = int(math.ceil((y1 - y0) * k))
        atlas[FIN_ROWS - 1 - (int(oy) + ph):FIN_ROWS - int(oy), int(ox):int(ox) + pw + 1] = np.asarray(rgba, np.float32)
    # 目玉のます目（eye_fill）：写真の目をそのまま（不透明）
    src_lin = to_lin(F.src) if eye_tiles else None
    for key, (x0, y0, x1, y1) in (eye_tiles or {}).items():
        ox, oy = place[key]
        pw = int(math.ceil((x1 - x0) * k)); ph = int(math.ceil((y1 - y0) * k))
        PX, PY = np.meshgrid(np.arange(int(ox), min(AW, int(ox) + pw + 1)), np.arange(int(oy), min(FIN_ROWS, int(oy) + ph + 1)))
        sx = x0 + (PX + 0.5 - ox) / k; sy = y0 + (PY + 0.5 - oy) / k
        rr = FIN_ROWS - 1 - PY
        atlas[rr, PX, :3] = lin_to_srgb(bilinear(src_lin, sx, sy))
        atlas[rr, PX, 3] = 1.0
    img = bpy.data.images.new(F.sid + "_atlas", AW, AH, alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(atlas, np.float32).ravel())
    img.filepath_raw = ROOT + "scripts/fishgen/logs/" + F.sid + "_atlas.png"
    img.file_format = "PNG"
    img.save()
    return img


def set_atlas(sid):
    """テクスチャの大きさ（SPECIES の atlas：省けば 1 = 1024×640。2 なら 2048×1280 で、体もひれも縦横 2 倍の画素。
    組み立ての魚から作り直したノドグロは、ひれが粗く見えた（使う人「ヒレ自体も前の方が美しかった」）。2026-11-26）"""
    global AW, AH, FIN_ROWS, BODY_V0, PAD
    k = int(SPECIES[sid].get("atlas", 1))
    # fin_rows（魚ごと）：ひれのます目に使う行（1 倍のとき。ふつう 240）。体より大きな尾びれの魚（グッピー 2026-11-29）は、
    # 240 行ではひれを半分ほどに縮めて詰め（pack_scale 0.55）、ひれが粗くなった。ひれの行を増やして体の行を減らす
    AW, AH, FIN_ROWS = 1024 * k, 640 * k, int(SPECIES[sid].get("fin_rows", 240)) * k
    BODY_V0 = FIN_ROWS / AH
    PAD = 16 * k


def make(sid):
    bpy.ops.wm.read_homefile(use_empty=True)
    set_atlas(sid)
    F = Fish(sid)
    F.layers()
    body = build_body(F)
    eyes = build_eyes(F)
    fins = build_fins(F)
    barbs = build_barbels(F)
    legs = build_legs(F)
    rects = {}
    for p in fins:
        rects[p["kind"]] = p["rect"]
    if barbs:
        # ひげの 1 色のます目（bake が barbel_rgba で塗る）
        rects["barbel"] = (0.0, 0.0, 8.0, 8.0)
    eye_tiles = []
    if F.cfg.get("eye_fill"):
        for i, (ex, ey, r) in enumerate(F.eyes):
            key = "eye%d" % i
            rects[key] = (ex - 1.05 * r, ey - 1.05 * r, ex + 1.05 * r, ey + 1.05 * r)
            eye_tiles.append(key)
    k, place = pack(rects, bool(F.cfg.get("pack_skyline")))
    # 目が 2 つの魚（ヒラメ・カレイ 2026-11-29）：それぞれの目玉を自分のます目へ（前は 2 つ目も eye0 のます目を読み、金属の円盤に見えた）
    for ei, (me, xp, yp) in enumerate(getattr(F, "eye_loops", []) if eye_tiles else []):
        key = "eye%d" % min(ei, len(eye_tiles) - 1)
        x0, y0 = rects[key][:2]
        ox, oy = place[key]
        uv = np.stack([(ox + (xp - x0) * k) / AW, (FIN_ROWS - (oy + (yp - y0) * k)) / AH], -1)
        me.uv_layers["UVMap"].data.foreach_set("uv", uv.astype(np.float32).ravel())
    fin_objs = []
    for p in fins:
        if p.get("nogeo"):
            continue
        x0, y0 = p["rect"][:2]
        ox, oy = place[p["kind"]]
        uv_pt = np.stack([(ox + (p["pix"][:, 0] - x0) * k) / AW, (FIN_ROWS - (oy + (p["pix"][:, 1] - y0) * k)) / AH], -1)
        uvs = [tuple(tuple(uv_pt[i]) for i in f) for f in p["faces"]]
        ob = mesh_from(F.sid + "_" + p["kind"], p["verts"], p["faces"], uvs)
        n = len(p["verts"])
        fin = np.zeros((n, 3)); fin[:, 0] = p["part"]
        fin[:, 1] = p.get("weight", np.ones(n))
        piv = np.tile(p.get("piv", np.zeros(3)), (n, 1))
        set_attr(ob.data, "_FIN", fin)
        set_attr(ob.data, "_PIV", piv)
        fin_objs.append(ob)
    if barbs:
        ox, oy = place["barbel"]
        uv = ((ox + 4 * k) / AW, (FIN_ROWS - (oy + 4 * k)) / AH)
        for ob in barbs:
            ob.data.uv_layers["UVMap"].data.foreach_set("uv", np.tile(np.asarray(uv, np.float32), len(ob.data.loops)))
        F._solid_tiles = {"barbel": (rects["barbel"], F.cfg.get("barbel_rgba", (0.7, 0.68, 0.68, 0.7)))}
    if legs:
        # 足の管：足の板のます目を読む
        kind = getattr(F, "_legs_kind", None)
        if kind is None:
            raise RuntimeError("legs: no fin plate holds the leg points")
        x0, y0 = rects[kind][:2]
        ox, oy = place[kind]
        for L in legs:
            uv_pt = np.stack([(ox + (L["pix"][:, 0] - x0) * k) / AW, (FIN_ROWS - (oy + (L["pix"][:, 1] - y0) * k)) / AH], -1)
            uvs = [tuple(tuple(uv_pt[i]) for i in f) for f in L["faces"]]
            ob = mesh_from(L["name"], L["verts"], L["faces"], uvs)
            set_attr(ob.data, "_FIN", L["fin"])
            set_attr(ob.data, "_PIV", L["piv"])
            fin_objs.append(ob)
    img = bake(F, fins, k, place, {t: rects[t] for t in eye_tiles})
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in [body] + eyes + fin_objs + barbs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    me = body.data
    mat = bpy.data.materials.new(sid)
    mat.use_nodes = True
    Nn, L = mat.node_tree.nodes, mat.node_tree.links
    b = next(n for n in Nn if n.type == "BSDF_PRINCIPLED")
    tn = Nn.new("ShaderNodeTexImage"); tn.image = img
    L.new(tn.outputs["Color"], b.inputs["Base Color"]); L.new(tn.outputs["Alpha"], b.inputs["Alpha"])
    b.inputs["Roughness"].default_value = 0.4
    b.inputs["Metallic"].default_value = 0.0
    mat.use_backface_culling = False
    me.materials.clear(); me.materials.append(mat)
    body.name = sid
    sw = F.cfg["swim"]
    snout = float(F.to_m(F.snout_px, 0)[0])
    body["swim"] = {"snout": snout, "length": F.cfg["length"], "lambda": sw["lam"], "freq": sw["freq"], "amp": sw["amp"],
                    "env": sw["env"], "flat": F.flat, "name": F.cfg["name"],
                    # 写真の画素と模型の対応：模型 x = (x0 − 画素 x) / k、模型 y = (z0 − 画素 y) / k
                    "photo": [round(F.X0, 2), round(F.Z0, 2), round(1 / F.S, 3)]}
    if F.cfg.get("eye_dome") and F.eyes:
        # 目を動かすとき、目玉の形は回さず、目の写真を読む所を回した分だけずらす印（photo-fish.ts の eyeSlide。半径（模型）、アトラスでずらす幅 0）
        body["swim"]["eyeSlide"] = [round(F.eyes[0][2] * F.S, 5), 0, 0]
    if F.cfg.get("mouth_no_cut"):
        # 口のまわりを抜かない印（photo-fish.ts の mouthNoCut）
        body["swim"]["mouthNoCut"] = True
        if F.cfg.get("snout_keep"):
            # 口先の上の体をつぶさない印（photo-fish.ts の snoutKeep。キビナゴ・マイワシ 2026-11-28）
            body["swim"]["snoutKeep"] = True
        if F.cfg.get("jaw_single"):
            # 下あごを 1 枚にする印（photo-fish.ts の jawSingle）：下あごの板（部位 8。体を写して外へ浮かせ、縁に厚みの帯）を作らず、
            # 唇の線で切り分けた体の下側だけを下あごとして回す（組み立ての魚と同じ）。2026-11-27 マアジ：使う人「下の顎の3Dがかなり複雑…
            # 二重の構造になってる…一枚の湾曲した板だけでいいはず。今の組み立ての鮎の下あごみたいに1枚で」
            body["swim"]["jawSingle"] = True
        if F.cfg.get("mouth_tip_keep"):
            # 上あごの先を切らない印（photo-fish.ts の mouthTipKeep）：口先を抜かず、読み込むとき上あごの側の口先の頂点を小さな弧へ寄せて丸める。
            # マアジ 2026-11-27：口を開くと上あごの先が階段に切れ、前に細いかけらが残った（使う人「先端を切り取ってた。それを直してほしい」）
            body["swim"]["mouthTipKeep"] = True
    if F.cfg.get("gill_rim_skin"):
        # えらぶたの縁を、黒でなく手前のえらぶたの表面の色で描く印（photo-fish.ts の gillRimSkin）
        body["swim"]["gillRimSkin"] = True
    if F.cfg.get("eye_back_hide"):
        # 見る人と反対側のえらぶたを描かない印（photo-fish.ts の hideFar。マダラ 2026-11-29：口を開くと、頭の中ごしに向こう側のえらぶたの縁の帯が白い線に見えた）
        body["swim"]["hideFar"] = True
    if F.cfg.get("crafted_tail"):
        # 尾びれと体を形でつないだ印（photo-fish.ts は、尾びれの付け根の透けた所を前へ埋める直しをしない）
        body["swim"]["tailJoin"] = True
    if F.cfg.get("fin_edge_smooth"):
        # ひれの縁をならし膜のすき間を埋めた印（photo-fish.ts の finSmooth。読み込むときの尾びれの膜の直しをしない）
        body["swim"]["finSmooth"] = True
    if F.cfg.get("glass"):
        # 体ごと透ける魚の印（photo-fish.ts の glass。グラスキャット 2026-12-11）：体の絵の透明度を切り抜きでなく透け具合として描く
        body["swim"]["glass"] = True
    if F.flat:
        # 平たい魚の裏（目の無い側＝模型の −Z）は白い（photo-fish.ts の uBlind。写真には裏が無いので、読み込むときに白く塗る）
        body["swim"]["blindSide"] = True
    if F.cfg.get("ray"):
        # エイ（ray。2026-11-29）：円盤の半幅（m。模型の y）。サイトの uRay.y（縁ほど大きく波打つ）
        body["swim"]["rayHalf"] = round(float(np.max(F._bot - F._top)) / 2 * F.S, 4)
        # 円盤の後ろの端（口先 0〜尾 1。半幅が最大の 25% まで細くなる所）。そこより後ろ（長い尾）は波打たせない
        hw = (F._bot - F._top) / 2
        k = int(np.argmax(hw)); after = np.flatnonzero(hw[k:] < 0.25 * hw[k])
        xe = F._xs[k + (after[0] if len(after) else len(hw) - 1 - k)]
        body["swim"]["rayEnd"] = round(float((xe - F.snout_px) / (F.tail_px - F.snout_px)), 3)
    if F.cfg.get("fold_full"):
        # 背びれ・しりびれを体に寝るまで畳める印（photo-fish.ts の foldFull。fold を 1 へ近づけると骨を 1.52 rad まで倒す）
        body["swim"]["foldFull"] = True
    me.calc_loop_triangles()
    stats = dict(id=sid, tris=len(me.loop_triangles), verts=len(me.vertices), fins=len(F.median), photo=list(body["swim"]["photo"]),
                 pect=F.pect is not None, eyes=len(F.eyes), pack_scale=round(k, 3))
    for o in bpy.context.selected_objects:
        o.select_set(False)
    body.select_set(True)
    # the light fixed version (_lo3) uses the full glb's texture in the game, so it is exported without the image
    # (FISH_LOD_TEX=1 keeps it: for a fish whose full glb was made elsewhere with a different atlas, e.g. suzuki)
    image_format = "NONE" if LOD_LEVEL == 3 and os.environ.get("FISH_LOD_TEX") != "1" else "WEBP"
    kw = dict(filepath=OUT + sid + LOD_SUFFIX + ".glb", export_format="GLB", use_selection=True, export_animations=False,
              export_skins=False, export_yup=True, export_apply=False, export_image_format=image_format,
              export_image_quality=88, export_texcoords=True, export_normals=True, export_tangents=False,
              export_attributes=True, export_extras=True, export_materials="EXPORT")
    bpy.ops.export_scene.gltf(**kw)
    stats["glb_kb"] = round(os.path.getsize(OUT + sid + LOD_SUFFIX + ".glb") / 1024)
    if LOD:
        print("FISHSTATS " + json.dumps(stats, ensure_ascii=False))
        return
    print("FISHSTATS " + json.dumps(stats, ensure_ascii=False))
    # debug overlay of the analysis
    dbg = F.src.copy()
    dbg[F.body & ~erode(F.body, 2)] = (0, 1, 1)
    for m in F.median:
        dbg[m & ~erode(m, 2)] = (1, 0, 1)
    if F.pect is not None:
        dbg[F.pect & ~erode(F.pect, 2)] = (1, 1, 0)
    for (ex, ey, r) in F.eyes:
        yy, xx = np.ogrid[0:F.H, 0:F.W]
        ring = np.abs(np.hypot(xx - ex, yy - ey) - r) < 1.5
        dbg[ring] = (0, 1, 0)
    im = bpy.data.images.new(sid + "_dbg", F.W, F.H)
    im.pixels.foreach_set(np.concatenate([dbg[::-1], np.ones((F.H, F.W, 1), np.float32)], -1).ravel())
    im.filepath_raw = ROOT + "scripts/fishgen/logs/" + sid + "_analysis.png"
    im.file_format = "PNG"
    im.save()


if __name__ == "__main__":
    ids = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(SPECIES)
    for sid in ids:
        try:
            make(sid)
        except Exception as e:
            import traceback
            traceback.print_exc()
            print("FISHFAIL", sid, e)
