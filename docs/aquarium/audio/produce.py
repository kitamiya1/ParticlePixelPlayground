"""Stable Audio 3 自宅制作。生成、検査、ゲーム用音源の登録を別操作にする。"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / "src/aquarium/audio"
TRIAL = ROOT / "試し"
if ROOT.parent.name == "試し":
    TRIAL = ROOT.parent
STUDIO = TRIAL / "StableAudio3"
os.environ["HF_HUB_CACHE"] = str(STUDIO / "models")
os.environ["HF_XET_CACHE"] = str(STUDIO / "xet")
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["TORCH_HOME"] = str(STUDIO / "torch")
CAT = json.loads((SOURCE / "catalog.json").read_text(encoding="utf8"))
PILOT = {"shut", "walk-sand", "tank", "daily"}
CODE = "4007b6f2987bcb760626c2b4ae3e3541753984e9"
LICENSE = "https://stability.ai/community-license-agreement"

# 各候補の質感を変え、同じ種だけで似た音を量産しない。
TAKES = {
    "shut": [
        "Foley, a small crab opening and closing its pincers, a few separate delicate hard shell clicks, close mic, dry quiet studio",
        "Two small hard seashells tapping together gently, distinct irregular light clacks, isolated close up foley with silence between taps",
        "Foley, several tiny dry snapping sounds of a lobster claw opening and closing, crisp chitin ticks, very close and detailed",
    ],
    "walk-sand": [
        "Close up foley of small quick footsteps on fine dry beach sand, short granular scuffs, quiet isolated steps, dry recording",
        "Tiny crab scurrying on damp sand, soft sand grains crunch and brush in little bursts under its feet, close microphone, no background",
        "Foley, soft gentle fingertip presses and scrapes on fine sand, little individual sandy crunches, detailed and dry",
    ],
    "tank": [
        "Natural stereo field recording, gentle steady trickle of water from an aquarium filter, tiny bubbles surfacing at irregular intervals in a quiet room",
        "Close up aquarium ambience, very soft flowing water lapping, intermittent small air bubbles and quiet underwater fizz, calm continuous natural recording",
        "Quiet small freshwater aquarium in a peaceful apartment, a thin stream of water falling into still water, soft ripples and gentle bubbling, stereo ambience",
    ],
    "daily": [
        "Instrumental, warm intimate acoustic felt piano, sparse delicate notes with lots of space, soft chamber strings far in the background, slow peaceful everyday life by an aquarium, reflective and light",
        "Instrumental chamber music, breathy wooden flute and gentle acoustic piano, quiet curious and tender, unhurried delicate phrasing with pauses, serene miniature underwater world, natural recording",
        "Instrumental, quiet acoustic ensemble, soft pizzicato strings, mellow clarinet and warm piano, delicate and spacious, calm slow life with a touch of nostalgia, subtle shifting textures, restrained dynamics",
    ],
}


SECOND = {
    "shut": [
        "Foley, two tiny dry pieces of crab carapace delicately touching, several separate soft brittle taps, close clear recording in silence",
        "Small empty seashells gently brushing and tapping each other in a palm, thin natural hollow shell texture, quiet close up",
        "Close up sound of a fingernail gently tapping a dry coconut shell, a few very light muted organic taps spaced apart, dry foley",
        "Tiny crab pincers rubbing then softly closing, small irregular chitin crackles and delicate dry shell taps, intimate and quiet",
    ],
    "walk-sand": [
        "Macro foley, a pinch of fine dry sand rubbed gently between fingertips, delicate soft granular friction in short quiet bursts",
        "A thin stiff twig very lightly scratching fine sand, brief delicate scratchy strokes, close up isolated dry foley",
        "A few tiny sand grains slowly rolling and scattering on a bed of sand, minute pattering grains, quiet detailed close microphone",
        "Close up of fingertips gently displacing very fine damp sand, soft muffled grainy rustling in short subtle motions, quiet",
    ],
    "tank": [
        "Peaceful aquarium room tone, soft even distant murmur of filtered water, smooth diffused continuous low flow, calm stereo ambience",
        "Gentle steady stream of clear water flowing slowly over smooth stones, subtle constant soft rushing water, distant quiet stereo field recording",
        "Very quiet soft underwater ambience, submerged hydrophone recording in calm shallow still freshwater, deep muffled gentle steady water movement",
    ],
    "daily": [
        "Instrumental solo felt piano, warm intimate and very quiet, unhurried free rubato, sparse single notes and soft open chords separated by long moments of silence, natural room",
        "Solo nylon string acoustic guitar instrumental, relaxed gentle fingerpicking, lilting six eight time, warm alternating bass and light syncopated upper melody, peaceful afternoon outdoors",
        "Ethereal ambient electronic instrumental, luminous translucent floating synthesizer pads, very slow harmonic changes, airy gliding tones, expansive and weightless, beatless, tranquil",
        "Tender slow acoustic instrumental, a delicate kalimba melody over warm rounded low marimba chords, evolving folk tune, spacious syncopation and pauses, soft thumb piano resonance, slow life in a forest garden",
        "Nostalgic instrumental chamber music, lyrical quiet piano and legato cello with soft strings, wistful descending phrases in minor, slow three four, bittersweet restrained dynamics",
        "Mysterious ambient instrumental, very soft distant glassy synthesizer melody meandering in irregular phrases above a quiet warm sustained synth pad, dreamy discovery under water, soft attacks, long pauses between phrases, very slow and beatless",
    ],
}


def new_run():
    # モデル読込と別素材の加工が同じ秒に終わっても、互いの成果物を共有しない。
    name = datetime.now().strftime("回_%Y%m%d_%H%M%S")
    for i in range(100):
        path = TRIAL / (name if i == 0 else f"{name}_{i:02}")
        try:
            path.mkdir(parents=True)
            return path
        except FileExistsError:
            continue
    raise FileExistsError(name)


def save(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


def specs(key):
    group, label, bus, subject, variants, kind = CAT[key]
    loop = kind == "loop" or bus == "ambience"
    if bus == "music":
        prompt = "Instrumental acoustic game soundtrack, " + subject + ", spacious, natural dynamics, no vocals"
        seconds = 6 if kind == "short" else 75
    elif loop:
        prompt = "Continuous natural field recording of " + subject + ", steady level, no voices, no music"
        seconds = 14 if bus == "ambience" else 5
    else:
        prompt = "Isolated close-up foley, " + subject + ", intimate scale, dry detailed transient, quiet background, no music"
        seconds = 4 if key in {"visitor", "waterChange", "frog"} else 2
    return dict(id=key, group=group, label=label, bus=bus, prompt=prompt, duration=seconds,
                variants=variants, loop=loop, primary="small-music" if bus == "music" else "small-sfx")


def process(samples, sr, spec, folder, stem):
    import imageio_ffmpeg
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly

    def db(v):
        return round(float(20 * np.log10(max(v, 1.e-9))), 2)

    if not np.isfinite(samples).all() or len(samples) < sr * .03:
        raise ValueError("無効な波形")
    music = spec["bus"] == "music"
    loop = spec["loop"]
    raw_clip = float(np.mean(np.abs(samples) >= .99999))
    x = samples - samples.mean(axis=0)
    if spec["bus"] == "sfx":
        x = x.mean(axis=1, keepdims=True)
    rate = 44100 if music else 24000 if loop else 32000
    if rate != sr:
        x = resample_poly(x, rate, sr, axis=0)
    peak = float(np.max(np.abs(x)))
    if peak < .0005:
        raise ValueError("ほぼ無音")
    trim = cross = 0
    if loop:
        # [head, body, tail] → [body, tail→head]。継ぎ目は原音の連続するサンプル。
        cross = min(int(.65 * rate), len(x) // 6)
        t = np.linspace(0, np.pi / 2, cross)[:, None]
        blend = x[-cross:] * np.cos(t) + x[:cross] * np.sin(t)
        x = np.concatenate([x[cross:-cross], blend])
        # 連続波形の中で全チャンネルの隣接差が小さい位置を境界にする。
        delta = np.max(np.abs(np.diff(x[:max(2, rate // 100)], axis=0)), axis=1)
        x = np.roll(x, -int(np.argmin(delta)) - 1, axis=0)
    elif not music:
        active = np.flatnonzero(np.max(np.abs(x), axis=1) > peak * .018)
        trim = max(0, int(active[0]) - int(.003 * rate))
        x = x[trim:int(active[-1]) + int(.075 * rate)]
        for i, n in enumerate([int(.002 * rate), int(.012 * rate)]):
            k = min(n, len(x) // 3)
            if k:
                (x if not i else x[::-1])[:k] *= np.linspace(0, 1, k)[:, None]
    rms = float(np.sqrt(np.mean(x ** 2)))
    if rms < 1.e-5:
        raise ValueError("実効値が小さすぎる")
    target = {"sfx": -20, "ambience": -25, "music": -23}[spec["bus"]]
    target = spec.get("targetDb", target)
    gain = min(.78 / float(np.max(np.abs(x))), 10 ** (target / 20) / rms, 12)
    x = (x * gain).astype("float32")
    out = folder / (stem + (".mp3" if music else ".flac"))
    if music:
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-nostdin", "-n",
                        "-f", "f32le", "-ar", str(rate), "-ac", str(x.shape[1]), "-i", "pipe:0",
                        "-codec:a", "libmp3lame", "-b:a", "160k", str(out)], input=x.tobytes(), check=True)
    else:
        sf.write(out, x, rate, subtype="PCM_16")
    y, actual_sr = sf.read(out, dtype="float32", always_2d=True)
    if actual_sr != rate or not np.isfinite(y).all() or len(y) < rate * .02:
        raise ValueError("圧縮後の形式に異常")
    # チャンネル別にスペクトルの重心を測る。音の自然さ・聴き疲れは試聴で評価。
    window = y[:rate * 3]
    power = (np.abs(np.fft.rfft(window, axis=0)) ** 2).sum(axis=1)
    centroid = np.average(np.fft.rfftfreq(len(window), 1 / rate), weights=power)
    p = np.max(np.abs(y))
    lead = int(np.flatnonzero(np.max(np.abs(y), axis=1) >= p * .018)[0])
    seam = float(np.max(np.abs(y[-1] - y[0]))) if loop else None
    flags = []
    if raw_clip > .001 or p >= .99:
        flags.append("clipping")
    if not music and not loop and lead > .01 * rate:
        flags.append("late")
    if seam is not None and seam > .1:
        flags.append("seam")
    return dict(file=out.name, bytes=out.stat().st_size, sha256=hashlib.sha256(out.read_bytes()).hexdigest(),
                seconds=round(len(y) / rate, 4), rate=rate, channels=y.shape[1], peakDb=db(p),
                rmsDb=db(np.sqrt(np.mean(y ** 2))), rawClippedRatio=raw_clip, gainDb=db(gain),
                centroidHz=round(float(centroid)), leadMs=round(lead * 1000 / rate, 2),
                trimMs=round(trim * 1000 / rate, 2), crossfadeFrames=cross, seam=seam, flags=flags)


def collection(model):
    jobs = []
    sand = ["a few fine sand grains sliding off a dry leaf", "a pointed shell tip whispering across wet sand",
            "fine grains rolling over a damp pebble"]
    for n, key in enumerate(CAT):
        s = specs(key)
        if s["primary"] != model or key in ("daily", "shut", "tank"):
            continue
        frequent = key.startswith(("walk-", "run-", "climb-", "land-", "touch-", "eat-")) or key in {
            "dig","scoop","fill","sandFall","bubble","drip","stroke","splash","select","drop","release","tear","cut"}
        for i in range(3 if key == "walk-sand" else 2 if frequent else 1):
            if key.startswith(("walk-", "run-", "climb-", "land-")):
                action, material = key.split("-")
                sound = {"walk":"a tiny shell tapping", "run":"two fine claw tips pattering lightly on",
                         "climb":"a fingernail scratching lightly on", "land":"a little seashell settling onto"}[action]
                surface = dict(sand="loose fine sand",gravel="fine gravel",rock="wet stone",glass="thick glass",
                               wood="dry wood",metal="thin metal",cloth="cotton fabric",plastic="hard plastic",floor="wood flooring")
                subject = sand[i] if key == "walk-sand" else sound + " " + surface[material]
                s = dict(s, prompt="Delicate macro foley of " + subject + ", a tiny short contact, dry isolated texture")
            if s["bus"] == "music":
                s = dict(s, duration=7 if s["duration"] == 6 else 60)
            jobs.append((dict(s, edition=3, title=s["label"] + ("・" + str(i+1) if frequent else "")), 10*n+i))
    return jobs


def generate(args):
    items = [specs(key) for key in dict.fromkeys(args.ids)]
    if (args.collection or any(s["id"] not in PILOT for s in items)) and not args.pilot_checked:
        raise SystemExit("まず代表音を試聴し、確認後に --pilot-checked を付けてください")
    if any(args.model not in (s["primary"], "medium") for s in items):
        raise SystemExit("Small の用途と素材が一致しません")
    jobs = [(s, i) for s in items for i in range(min(args.count, s["variants"]))]
    if args.second:
        jobs = [(dict(s, prompt=p, duration={"shut": 5, "walk-sand": 5, "tank": 24, "daily": 70}[s["id"]],
                      edition=2, variants=len(SECOND[s["id"]])), i)
                for s in items for i, p in enumerate(SECOND[s["id"]])]
        if args.takes:
            jobs = [(s, i) for s, i in jobs if i + 1 in args.takes]
    if args.collection:
        jobs = collection(args.model)
    elif len(jobs) > 24:
        raise SystemExit("1回の上限は24候補です")
    from huggingface_hub import get_token, hf_hub_download
    if not get_token():
        raise SystemExit("Hugging Face でモデルの規約を確認し、専用環境の hf auth login を実行してください")
    import torch
    import soundfile as sf
    from stable_audio_3 import StableAudioModel
    device = "cuda" if torch.cuda.is_available() and not args.cpu else "cpu"
    if args.model == "medium":
        import importlib.util
        if device != "cuda" or torch.cuda.get_device_capability()[0] < 8 or not importlib.util.find_spec("flash_attn"):
            raise SystemExit("この環境では Medium の標準 Flash Attention 2 構成を使用できません")
    TRIAL.mkdir(exist_ok=True)
    if shutil.disk_usage(TRIAL).free < 12 * 1024**3:
        raise SystemExit("ディスクの空きが不足しています")
    repo = "stabilityai/stable-audio-3-" + args.model
    cfg = Path(hf_hub_download(repo, "model_config.json"))
    loading = time.monotonic()
    model = StableAudioModel.from_pretrained(args.model, device=device, model_half=device == "cuda")
    cuda = device == "cuda"
    if cuda:
        torch.cuda.synchronize()
    setup = round(time.monotonic() - loading, 2)
    folder = new_run()
    (folder / "masters").mkdir()
    (folder / "game").mkdir()
    print(folder)
    sr = model.model.sample_rate
    for spec, index in jobs:
        if not args.second and not args.collection and spec["id"] in TAKES:
            key = spec["id"]
            spec = dict(spec, prompt=TAKES[key][index % len(TAKES[key])],
                        duration={"shut": 4, "walk-sand": 4, "tank": 22, "daily": 75}[key])
        if cuda:
            torch.cuda.reset_peak_memory_stats()
        start = time.monotonic()
        seed = args.seed + index
        stem = f'{spec["id"]}-{args.model}-{seed}'
        raw = model.generate(prompt=spec["prompt"], duration=spec["duration"], steps=8, seed=seed,
                             batch_size=1, chunked_decode=True)[0].detach().cpu().float().numpy().T
        infer = round(time.monotonic() - start, 3)
        memory = dict(peakMiB=round(torch.cuda.max_memory_allocated() / 2**20),
                      reservedMiB=round(torch.cuda.max_memory_reserved() / 2**20)) if cuda else {}
        sf.write(folder / "masters" / (stem + ".wav"), raw, sr, subtype="FLOAT")
        entry = dict(**spec, model=args.model, seed=seed, steps=8, device=device, sourceRate=sr,
                     **memory, inferenceSeconds=infer, loadingSeconds=setup,
                     code=CODE, repo=repo, revision=cfg.parent.name, license=LICENSE, review="未試聴")
        try:
            entry.update(process(raw, sr, spec, folder / "game", stem))
        except ValueError as error:
            entry["flags"] = [str(error)]
        entry["elapsed"] = round(time.monotonic() - start, 2)
        save(folder / (stem + ".json"), entry)
        print(stem, infer, "s", memory, entry["flags"], flush=True)


def stage(args):
    path = SOURCE / "releases.json"
    data = json.loads(path.read_text(encoding="utf8"))
    if args.ratings:
        scores = json.loads(args.ratings.read_text(encoding="utf8"))
        for clips in data.values():
            for c in clips:
                if c["file"] in scores:
                    c["approved"] = scores[c["file"]] == "採用"
                    c.pop("provisional", None)
    for record in args.records:
        if not args.cleared:
            raise SystemExit("聴取・利用条件・公開範囲を確認した候補だけ --cleared で登録します")
        entry = json.loads(record.read_text(encoding="utf8"))
        key = entry["id"]
        if key not in CAT or entry["flags"] or entry["code"] != CODE:
            raise SystemExit("検査記録を確認してください")
        suffix = ".mp3" if CAT[key][2] == "music" else ".flac"
        name = f'{key}-{entry["model"]}-{int(entry["seed"])}{suffix}'
        if entry["file"] != name or entry["model"] not in ("medium", specs(key)["primary"]):
            raise SystemExit("音源名またはモデルの不一致")
        src = record.parent / "game" / name
        digest = hashlib.sha256(src.read_bytes()).hexdigest()
        if digest != entry["sha256"]:
            raise SystemExit("圧縮後の音源が変更されています")
        target = ROOT / "public/audio" / (src.stem + "-" + digest[:12] + suffix)
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            shutil.copyfile(src, target)
        url = "./audio/" + target.name
        clips = data.setdefault(key, [])
        if not any(c["file"] == url for c in clips):
            clips.append(dict(file=url, approved=False, **{k: entry[k] for k in (
                "seconds", "bytes", "model", "seed", "revision", "steps", "sha256", "code", "license",
                "closeAt", "inferenceSeconds", "peakMiB", "reservedMiB", "edition", "title", "cuts") if k in entry}))
    save(path, data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("plan")
    g = sub.add_parser("generate")
    g.add_argument("model", choices=["small-sfx", "small-music", "medium"])
    g.add_argument("ids", nargs="+", choices=list(CAT))
    g.add_argument("--count", type=int, choices=range(1, 5), default=2)
    g.add_argument("--collection", action="store_true", help="台帳の未収録用途と砂の比較用をモデルごとに処理")
    g.add_argument("--second", action="store_true", help="第2回の4種類を指定した候補数で一括生成")
    g.add_argument("--takes", type=int, nargs="+", help="第2回の再選別対象の番号（1から）")
    g.add_argument("--seed", type=int, default=261214)
    g.add_argument("--cpu", action="store_true")
    g.add_argument("--pilot-checked", action="store_true")
    s = sub.add_parser("stage")
    s.add_argument("records", type=Path, nargs="*")
    s.add_argument("--cleared", action="store_true")
    s.add_argument("--ratings", type=Path)
    args = parser.parse_args()
    if args.command == "plan":
        for k in CAT:
            p = specs(k)
            print(k, p["group"], p["label"], p["primary"], p["variants"], p["duration"])
    elif args.command == "generate":
        generate(args)
    else:
        stage(args)


if __name__ == "__main__":
    main()
