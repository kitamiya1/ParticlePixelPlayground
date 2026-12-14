"""公開済みの効果音から近接音と設備のモノラルループを加工。引数なしではメモリ内で検査だけ行う。"""
import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfiltfilt

ROOT = Path(__file__).resolve().parents[3]
LEDGER = ROOT / "src/aquarium/audio/releases.json"
RATE = 24000


def unit(x):
    return x / np.sqrt(np.mean(x*x))


def layer(clips, key, i, low, high, speed=1):
    clip = clips[key][i]
    assert clip["model"] == "small-sfx" and clip.get("edition", 1) < 4
    x, rate = sf.read(ROOT / "public" / clip["file"], always_2d=True)
    x = resample_poly(x.mean(axis=1), RATE, round(rate*speed))
    return unit(sosfiltfilt(butter(3, [low, high], fs=RATE, btype="bandpass", output="sos"), x))


def recipes(clips):
    # 水流の低い圧と、遅れて尾の後ろに残る細かい乱れ。最大点は通過判定の約0.13秒後。
    for i in range(2):
        start = (3 + 4*i)*RATE
        t = np.arange(round((.40 + .04*i)*RATE))/RATE
        wash = layer(clips, "tank", 2, 85, 640, .65)[start:start+len(t)]
        wake = layer(clips, "stroke", i, 380, 2400)[:len(t)]
        x = wash*np.exp(-((t-.125)/.072)**2) + .32*wake*np.exp(-((t-.18)/.086)**2)
        yield "fish", "尾びれの水圧と引き波", [("stroke", i), ("tank", 2)], x

    t = np.arange(round(.145*RATE))/RATE
    tick = layer(clips, "shrimp", 0, 950, 5200)[:len(t)]
    water = layer(clips, "stroke", 1, 220, 2200, 1.7)[:len(t)]
    yield "shrimp", "尾の一打ちと短い水音", [("shrimp", 0), ("stroke", 1)], (
        tick*.55*np.exp(-t/.035) + water*np.exp(-((t-.046)/.036)**2))

    # 静かな連続音に水槽の細かい粒を重ね、規則的な振動や突発的な大粒を抑える。
    def bed(key, i, low, high, speed=1):
        return np.tanh(layer(clips, key, i, low, high, speed)[:7*RATE] / 2)
    yield "air", "湧き上がる細泡", [("air", 0), ("tank", 0), ("tank", 2)], (
        .36*bed("air", 0, 170, 1050) + bed("tank", 0, 520, 4200, 1.52)
        + .65*bed("tank", 2, 640, 3700, 1.18))
    yield "filter", "ろ材を通る水", [("filter", 0), ("tank", 2)], (
        .36*bed("filter", 0, 410, 2400) + bed("tank", 2, 180, 1200))
    yield "pump", "ゴム越しの駆動音", [("pump", 0), ("fan", 0)], (
        .58*bed("pump", 0, 80, 580, .74) + bed("fan", 0, 72, 800))
    yield "return", "水中のモーターと流れ", [("return", 0), ("air", 0)], (
        bed("return", 0, 70, 650) + .55*bed("air", 0, 110, 850))


def encode(x):
    loop = len(x) > RATE
    if loop:
        n = RATE//2
        a = np.linspace(0, np.pi/2, n)
        x = np.r_[x[n:-n], x[-n:]*np.cos(a) + x[:n]*np.sin(a)]
    else:
        x[:72] *= np.linspace(0, 1, 72)
        x[-480:] *= np.linspace(1, 0, 480)
    x = unit(x) * 10**((-31 if loop else -24)/20)
    assert np.max(np.abs(x)) < .8
    data = io.BytesIO()
    sf.write(data, x, RATE, format="FLAC", subtype="PCM_16")
    return data.getvalue(), len(x)/RATE


def run(write):
    clips = json.loads(LEDGER.read_text(encoding="utf8"))
    for key, title, refs, x in recipes(clips):
        data, seconds = encode(x)
        digest = hashlib.sha256(data).hexdigest()
        sources = [clips[name][i] for name, i in refs]
        first = sources[0]
        url = f"./audio/{key}-water-{digest[:12]}.flac"
        print(key, seconds, len(data), digest[:12])
        if any(c["file"] == url for c in clips[key]):
            assert (ROOT / "public" / url).read_bytes() == data
            continue
        if write:
            (ROOT / "public" / url).write_bytes(data)
            clips[key].append(dict(file=url, approved=False, provisional=True, seconds=seconds,
                                   bytes=len(data), sha256=digest, edition=4, title=title,
                                   sources=[c["file"] for c in sources],
                                   **{k: first[k] for k in ("model", "seed", "revision", "code", "license")}))
    if write:
        LEDGER.write_text(json.dumps(clips, ensure_ascii=False, indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    run(sys.argv[1:] == ["--stage"])
