"""第3回。原本から比較用の短音・環境ループ・楽曲を作る。"""
import argparse
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

from produce import collection, new_run, process, save
from finish_second import steady

# 反復音を一回の操作で複数回鳴らさない。材質と接触の種類で余韻を分ける。
def budget(key):
    if key.startswith(("walk-", "run-")):
        return .093 if key.endswith("-sand") else .13
    if key.startswith(("touch-", "climb-", "eat-")):
        return .15
    if key.startswith("land-"):
        return .23
    if key in ("visitor", "waterChange", "frog"):
        return 3.8
    if key in ("drawer", "door", "furniture", "molt", "bagRip", "spill", "crawl", "bury", "escape"):
        return 1.45
    if key in ("select", "confirm", "cancel", "key", "dial", "shutSmall", "open", "release", "switch", "clickOn", "clickOff"):
        return .155
    return .52


def finish(raw, sr, d):
    key = d["id"]
    music = d["bus"] == "music"
    if music:
        start = round(.265*sr) if key == "discovery" else 0
        stop = round(16*sr) if key == "exploreWater" else len(raw)
        d["targetDb"] = -24
        x = raw[start:stop].copy()
    elif d["loop"]:
        start, stop = round(.62 * sr), len(raw) - round(.88 * sr)
        x = raw[start:stop]
        x = sosfiltfilt(butter(2, [38, 9400], fs=sr, btype="bandpass", output="sos"), x, axis=0)
        if key in ("air","waterfall","tank","filter","underwater","rain"):
            x = steady(x, 2.25)
        d["targetDb"] = -30 if d["bus"] == "ambience" else -27
    else:
        length = budget(key)
        small = length <= .23
        sand = key.endswith("-sand")
        lo = 620 if sand else 170 if small else 65
        h = 6700 if small else 10800
        v = sosfiltfilt(butter(2, [lo, h], fs=sr, btype="bandpass", output="sos"), raw.mean(axis=1))
        win = round(sr * .002)
        rms = np.sqrt((v[:len(v)//win*win].reshape(-1, win)**2).mean(axis=1))
        top = rms.max()
        anchor = int(np.flatnonzero(rms >= top * (.48 if small else .2))[0])
        onset = anchor
        while onset > max(0, anchor-12) and rms[onset-1] > top*.06:
            onset -= 1
        start = max(0, onset*win - round(.002*sr))
        stop = min(len(v), start + round(sr * length))
        x = v[start:stop, None].copy()
        d["targetDb"] = -30 if sand else -26 if small else -23
    if not music:
        x = x * (.04 / max(.00001, float(np.sqrt(np.mean(x**2)))))
        x = .7 * np.tanh(x/.7)
    if not d["loop"]:
        fade = 1.2 if music else min(.075, budget(key) * .34)
        for y, seconds in ((x, .012 if music else .0015), (x[::-1], fade)):
            n = min(round(sr*seconds), len(x)//2)
            y[:n] *= np.linspace(0, 1, n)[:,None]**2
    d.update(cuts=[round(start/sr,5),round(stop/sr,5)])
    return x


def run(folder, model):
    out = new_run()
    (out/"game").mkdir()
    print(out,flush=True)
    count = 0
    for spec, index in collection(model):
        stem = f'{spec["id"]}-{model}-{810000+index}'
        d = json.loads((folder / (stem+".json")).read_text(encoding="utf8"))
        assert d["prompt"] == spec["prompt"] and d["edition"] == 3
        x,sr = sf.read(folder/"masters"/(stem+".wav"),dtype="float32",always_2d=True)
        d["sourceRun"] = folder.name
        d.update(process(finish(x, sr, d), sr, d, out/"game", stem))
        if d["flags"]:
            print(stem,d["flags"], d["leadMs"],d["seam"])
        save(out/(stem+".json"),d)
        count += 1
    print("processed",count)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder",type=Path)
    p.add_argument("model",choices=["small-sfx","small-music"])
    args = p.parse_args()
    run(args.folder,args.model)
