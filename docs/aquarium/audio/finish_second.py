"""第2回の原本専用。採用状態とは別に、聴取して選んだ区間と加工を記録する。"""
import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from produce import SECOND, new_run, process, save
from finish_pilot import excerpt, filter_band

TITLES = {
    "shut": ["乾いた薄い甲殻", "貝殻の擦れ", "爪先と丸い殻", "鋏の関節と小さな接触"],
    "walk-sand": ["細砂の摩擦", "細い先端の引っかき", "転がる粒", "湿った砂"],
    "tank": ["穏やかな水槽", "細い流水", "水中の静けさ"],
    "daily": ["静かなピアノ独奏", "アコースティックギター", "浮遊するシンセ",
              "木琴とカリンバ", "ピアノと弦の郷愁", "不規則な電子音"],
}
CLAW = [
    # 原本番号、始点と終点（秒）、上限Hz、再生速度、ピーク、開始位置（秒）
    [(1,.367,.452,4300,1.14,.18,0), (0,2.532,2.592,5200,.95,.35,.191)],
    [(1,1.962,2.081,5700,1.06,.21,0), (1,.584,.668,6350,1.11,.33,.221)],
    [(3,2.810,2.880,3900,.93,.15,0), (2,3.697,3.766,4300,1.13,.32,.169)],
    [(3,2.810,2.964,5050,1.15,.19,0), (3,3.255,3.314,5800,.97,.32,.234)],
]
GRAINS = [
    ([(.367,.426),(.516,.560),(.425,.457)], 1050, 7200),
    ([(.112,.179),(.247,.296)], 1350, 8500),
    ([(.801,.841),(1.938,1.978),(1.145,1.184)], 1550, 9700),
    ([(.328,.400),(2.429,2.478),(.541,.582)], 510, 4450),
]
WATER = [(1.4,22.25,85,4100,1.95), (2.5,21.95,100,5150,2.4), (1.6,21.9,55,780,1.4)]
MUSIC = [(0,70)] * 6


def contacts(parts, masters, sr):
    buf = np.zeros(round(.55 * sr))
    for index, start, stop, high, speed, peak, offset in parts:
        y = excerpt(masters[index], sr, (start, stop)).mean(axis=1)
        y = filter_band(y, sr, 290, high)
        y = resample_poly(y, 100, round(100 * speed))
        hit = np.flatnonzero(np.abs(y) > .105 * np.max(np.abs(y)))[0]
        y = y[max(0, hit - round(.0015 * sr)):]
        k = min(len(y) // 3, round(.002 * sr))
        y[:k] *= np.linspace(0, 1, k)
        n = len(y) // 2
        y[-n:] *= np.linspace(1, 0, n)**2
        off = round(offset * sr)
        buf[off:off+len(y)] += peak * y / np.max(np.abs(y))
    return buf[:off+len(y),None]


def grains(raw, sr, spec):
    regions, lo, hi = spec
    y = np.zeros(round(.16 * sr))
    for j, bounds in enumerate(regions):
        piece = filter_band(excerpt(raw, sr, bounds).mean(axis=1), sr, lo, hi)
        piece = resample_poly(piece, 100, [111, 96, 118][j])
        piece *= np.hanning(len(piece)) ** .72
        t = round([0,.023,.052][j] * sr)
        y[t:t+len(piece)] += piece / np.max(np.abs(piece)) * [.14,.105,.055][j]
    return y[:t+len(piece),None]


def steady(x, factor):
    # 同じ周波数帯の中央値より突発的に強い成分だけを圧縮。左右の位相を保つ。
    n, hop = 1024, 256
    x = np.pad(x, ((n, n),(0,0)), mode="reflect")
    win = np.sqrt(np.hanning(n))[:,None]
    out = np.zeros_like(x)
    frames = np.lib.stride_tricks.sliding_window_view(x, n, axis=0)[::hop].transpose(0,2,1)
    z = np.fft.rfft(frames * win, axis=1)
    amplitude = np.max(np.abs(z), axis=2)
    ceiling = np.maximum(1.e-10, np.median(amplitude, axis=0) * factor)
    z *= (1 / np.sqrt(1 + (amplitude / ceiling) ** 2))[:,:,None]
    for j, frame in enumerate(np.fft.irfft(z, axis=1)):
        out[j*hop:j*hop+n] += frame * win * .5
    return out[n:-n]


def level(x):
    return x * (.034 / np.sqrt(np.mean(x*x)))


def render(source, key, out, retakes):
    model = "small-music" if key == "daily" else "small-sfx"
    def revised(i):
        return key == "daily" and i in (3, 5)
    folder = source
    stems = [f"{key}-{model}-{(646121 if revised(i) else 646021)+i}" for i in range(len(SECOND[key]))]
    def read(stem):
        data,sr = sf.read(folder / "masters" / (stem+".wav"), dtype="float32", always_2d=True)
        assert sr == 44100
        return data
    sr = 44100
    masters = [read(s) for s in stems] if key == "shut" else []
    for i, stem in enumerate(stems):
        folder = retakes if revised(i) else source
        d = json.loads((folder / (stem+".json")).read_text(encoding="utf8"))
        assert d["prompt"] == SECOND[key][i] and stem.endswith(str(d["seed"]))
        d.update(sourceRun=folder.name, title=TITLES[key][i], review="原本聴取・採用未定")
        if key == "shut":
            x = contacts(CLAW[i], masters, sr)
            d.update(cuts=CLAW[i], closeAt=CLAW[i][-1][-1], targetDb=-32)
        elif key == "walk-sand":
            x = grains(read(stem), sr, GRAINS[i])
            d.update(cuts=GRAINS[i], targetDb=-30)
        elif key == "tank":
            start, end, lo, hi, ratio = WATER[i]
            y = filter_band(excerpt(read(stem), sr, (start,end)), sr, lo, hi)
            x = level(steady(y, ratio))
            if i == 2:
                bed = filter_band(excerpt(read(stems[0]), sr, (start,end)), sr, 65, 570)
                x = .24*x + .76*level(steady(bed, 1.65))
            d.update(cuts=WATER[i], targetDb=[-29,-30,-31][i])
        else:
            x = excerpt(read(stem), sr, MUSIC[i])
            if i == 1:
                # 指が弦を移動する高い擦過音を軽く抑える。
                x -= .38 * filter_band(x, sr, 2450, 8400)
            for y, t in [(x,.02),(x[::-1],1.8)]:
                n = round(sr*t)
                y[:n] *= np.linspace(0,1,n)[:,None]
            d.update(cuts=MUSIC[i], targetDb=-24)
        d.update(process(x, sr, d, out/"game", stem))
        if key == "shut":
            d["closeAt"] = round(d["closeAt"] - d["trimMs"]/1000,5)
        save(out/(stem+".json"), d)
        print(stem, d["seconds"], d["peakDb"], d["rmsDb"], d["leadMs"], d["flags"])


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("keys", nargs="+", choices=list(SECOND))
    p.add_argument("--retakes", type=Path, help="D・Fの再生成回")
    args = p.parse_args()
    if "daily" in args.keys and not args.retakes:
        p.error("daily には --retakes が必要です")
    output = new_run()
    (output/"game").mkdir(parents=True)
    print(output)
    for group in args.keys:
        render(args.source, group, output, args.retakes)
