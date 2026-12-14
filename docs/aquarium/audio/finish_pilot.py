"""2026-12-14 代表音。聴取した原本から選んだ区間だけに適用する。"""
import argparse
import json
from datetime import datetime
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, sosfiltfilt

from produce import PILOT, TRIAL, process, save

# 原本の秒位置。鋏は開く音、閉じる音、試聴時の間隔を指定。
CLAW = [
    ((.323, .444), (2.084, 2.180), .245),
    ((2.414, 2.565), (1.163, 1.325), .280),
    ((1.142, 1.224), (.038, .129), .210),
]
STEP = [(2.653, 2.842), (1.685, 1.850), (2.091, 2.256)]
WATER = [(.82, 20.80), (.70, 20.64), (1.20, 20.05)]
MUSIC = [(0, 75), (39.94, 74.2), (0, 75)]


def excerpt(x, sr, bounds):
    return x[round(bounds[0] * sr):round(bounds[1] * sr)].copy()


def filter_band(x, sr, lo, hi):
    return sosfiltfilt(butter(2, [lo, hi], btype="bandpass", fs=sr, output="sos"), x, axis=0)


def attack(x, sr, bounds, lo, hi, level):
    y = filter_band(excerpt(x, sr, bounds).mean(axis=1), sr, lo, hi)
    first = np.flatnonzero(np.abs(y) > .075 * np.max(np.abs(y)))[0]
    y = y[max(0, first - round(.002 * sr)):]
    n = min(round(.0015 * sr), len(y) // 4)
    y[:n] *= np.linspace(0, 1, n)
    n = min(round(.028 * sr), len(y) // 3)
    y[-n:] *= np.linspace(1, 0, n) ** 2
    return (y / np.max(np.abs(y)) * level)[:, None]


def finish(raw, sr, entry, i):
    key = entry["id"]
    if key == "shut":
        opening, closing, interval = CLAW[i]
        a = attack(raw, sr, opening, 240, 7000, .38)
        b = attack(raw, sr, closing, 190, 8700, .74)
        start = round(interval * sr)
        y = np.zeros((start + len(b), 1))
        y[:len(a)] = a
        y[start:] = b
        entry.update(closeAt=interval, cuts=[opening, closing])
    elif key == "walk-sand":
        entry["cuts"] = [STEP[i]]
        y = attack(raw, sr, STEP[i], 150, [6350, 6800, 5800][i], .55)
    elif key == "tank":
        entry["cuts"] = [WATER[i]]
        y = filter_band(excerpt(raw, sr, WATER[i]), sr, 55, [6200, 7600, 6750][i])
        # 偶発的に大きな泡だけを抑える。左右で同じ利得にして音像を動かさない。
        env = np.sqrt(np.maximum(0, sosfiltfilt(
            butter(2, 12, fs=sr, output="sos"), np.mean(y ** 2, axis=1))))
        y *= np.minimum(1, (1.65 * np.median(env) / np.maximum(env, 1.e-8)) ** .7)[:, None]
        y *= .06 / np.sqrt(np.mean(y ** 2))
        y = .58 * np.tanh(y / .58)
    else:
        entry["cuts"] = [MUSIC[i]]
        y = excerpt(raw, sr, MUSIC[i])
        if i == 1:
            # 後半の笛の鋭い高音をわずかに丸める。
            smooth = sosfilt(butter(1, 1950, fs=sr, output="sos"), y, axis=0)
            y = y * .64 + smooth * .36
        n = round(.008 * sr)
        y[:n] *= np.linspace(0, 1, n)[:, None]
        n = round(1.3 * sr)
        y[-n:] *= np.linspace(1, 0, n)[:, None]
    return y


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sfx", type=Path)
    parser.add_argument("music", type=Path)
    args = parser.parse_args()
    out = TRIAL / datetime.now().strftime("回_%Y%m%d_%H%M%S")
    (out / "game").mkdir(parents=True)
    print(out)
    for key in sorted(PILOT):
        name = "small-music" if key == "daily" else "small-sfx"
        folder = args.music if key == "daily" else args.sfx
        for i in range(3):
            stem = f"{key}-{name}-{261214+i}"
            record = json.loads((folder / (stem + ".json")).read_text(encoding="utf8"))
            assert (record["model"], record["id"], record["seed"]) == (name, key, 261214+i)
            raw, sr = sf.read(folder / "masters" / (stem + ".wav"), dtype="float32", always_2d=True)
            assert sr == 44100 and len(raw) == record["duration"] * sr
            y = finish(raw, sr, record, i)
            record["review"] = "原本聴取済み・採用未定"
            record["sourceRun"] = folder.name
            record.update(process(y, sr, record, out / "game", stem))
            if key == "shut":
                record["closeAt"] = round(record["closeAt"] - record["trimMs"] / 1000, 5)
            save(out / (stem + ".json"), record)
            print(stem, record["seconds"], record["peakDb"], record["rmsDb"],
                  record["leadMs"], record["seam"], record["flags"])


if __name__ == "__main__":
    main()
