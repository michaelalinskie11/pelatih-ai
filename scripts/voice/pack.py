"""Gabungkan rekaman menjadi satu MP3 per tim + indeks: bash scripts/voice/run.sh pack.py"""

import json
import pathlib

import librosa
import numpy as np
import soundfile as sf

HERE = pathlib.Path(__file__).parent
OUT = pathlib.Path.home() / "suara-out"
DEST = HERE.parent.parent / "public" / "suara"
DEST.mkdir(exist_ok=True)
SR, GAP = 32000, 0.15

packs, index = {}, {}
for x in json.loads((HERE / "lines.json").read_text()):
    wav, sr = sf.read(OUT / (x["id"].replace("/", "__") + ".wav"), dtype="float32")
    wav = librosa.resample(wav, orig_sr=sr, target_sr=SR)
    parts = packs.setdefault(x["pack"], [np.zeros(int(GAP * SR), np.float32)])
    start = sum(map(len, parts)) / SR
    index[x["id"]] = [x["pack"], round(start, 3), round(len(wav) / SR, 3)]
    parts += [wav, np.zeros(int(GAP * SR), np.float32)]
total = 0
for name, parts in packs.items():
    f = DEST / f"{name}.mp3"
    sf.write(f, np.concatenate(parts), SR, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="VARIABLE", compression_level=0.62)
    total += f.stat().st_size
    print(name, f"{sum(map(len, parts)) / SR:.0f} detik, {f.stat().st_size // 1024} KB")
(DEST / "index.json").write_text(json.dumps(index, separators=(",", ":")))
print(f"total {total / 1e6:.1f} MB")
