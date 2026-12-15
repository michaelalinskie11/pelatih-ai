"""Periksa rekaman dengan pengenal suara Whisper: apakah yang terucap sama dengan naskahnya?

    bash scripts/voice/run.sh check.py            # tulis ulang.json berisi baris yang perlu direkam ulang
    bash scripts/voice/run.sh check.py suara      # nilai calon suara
"""

import json
import pathlib
import re
import sys

import librosa
import numpy as np
import torch
from transformers import WhisperForConditionalGeneration, WhisperProcessor

HERE = pathlib.Path(__file__).parent
OUT = pathlib.Path.home() / "suara-out"
NAME = "openai/whisper-large-v3-turbo"
proc = WhisperProcessor.from_pretrained(NAME)
model = WhisperForConditionalGeneration.from_pretrained(NAME, dtype=torch.float16).to("cuda")


def hear(files):
    audio = [librosa.load(f, sr=16000)[0] for f in files]
    x = proc(audio, sampling_rate=16000, return_tensors="pt").input_features.to("cuda", torch.float16)
    with torch.no_grad():
        ids = model.generate(x, language="id", task="transcribe", max_new_tokens=90)
    return [t.strip() for t in proc.batch_decode(ids, skip_special_tokens=True)], audio


clean = lambda t: re.sub(r"(.)\1{2,}", r"\1", re.sub(r"[^a-z ]", "", t.lower()))


def gap(a, b):
    """Jarak huruf, 0 = sama persis."""
    a, b = clean(a).replace(" ", ""), clean(b).replace(" ", "")
    row = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        new = [i]
        for j, cb in enumerate(b, 1):
            new.append(min(row[j] + 1, new[-1] + 1, row[j - 1] + (ca != cb)))
        row = new
    return row[-1] / max(1, len(a))


if len(sys.argv) > 1:
    for f in sorted(OUT.glob("_*.wav")):
        (text,), (a,) = hear([f])
        f0 = librosa.yin(a, fmin=60, fmax=450, sr=16000)
        rms = librosa.feature.rms(y=a)[0]
        n = min(len(f0), len(rms))
        v = f0[:n][rms[:n] > rms.max() * 0.2]
        # Ketajaman: titik berat spektrum (makin tinggi makin cempreng). Tempo: huruf naskah per detik bicara.
        sharp = float(np.median(librosa.feature.spectral_centroid(y=a, sr=16000)[0][rms > rms.max() * 0.2]))
        talk = (rms > rms.max() * 0.08).sum() * 512 / 16000
        print(f"{f.stem:10} nada {np.median(v):4.0f} Hz | tajam {sharp:5.0f} | tempo {len(re.sub('[^a-z]', '', text.lower())) / max(talk, 0.1):4.1f} huruf/dtk | {text[:70]}")
    sys.exit()

# Nilai terbaik tiap baris disimpan; rekaman baru (.new.wav) hanya dipakai jika lebih baik.
lines = json.loads((HERE / "lines.json").read_text())
book = OUT / "nilai.json"
best = json.loads(book.read_text()) if book.exists() else {}
name = lambda x, new="": OUT / (x["id"].replace("/", "__") + new + ".wav")
todo = [x for x in lines if name(x, ".new").exists() or best.get(x["id"], {}).get("text") != x["text"]]
NUM = {"0": "kosong", "1": "satu", "2": "dua", "3": "tiga", "4": "empat", "5": "lima"}
bad = []
for at in range(0, len(todo), 16):
    part = todo[at : at + 16]
    files = [name(x, ".new") if name(x, ".new").exists() else name(x) for x in part]
    texts, audio = hear(files)
    for x, t, a, f in zip(part, texts, audio, files):
        g = gap(x["text"], re.sub(r"\d", lambda m: f" {NUM.get(m[0], m[0])} ", t))
        sec = len(a) / 16000
        # Terlalu lama = ada gumaman tambahan atau jeda aneh.
        g += max(0, sec - 1.4 - len(x["text"]) * 0.1) * 0.3 + (1 if sec < 0.5 else 0)
        old = best.get(x["id"])
        if not old or old["text"] != x["text"] or g < old["nilai"]:
            best[x["id"]] = {"nilai": g, "text": x["text"]}
            if f.name.endswith(".new.wav"):
                f.replace(name(x))
        f.unlink() if f.name.endswith(".new.wav") and f.exists() else None
        if best[x["id"]]["nilai"] > 0.27:
            bad.append(x["id"])
            print(f"{g:.2f} {sec:4.1f}s {x['id']:22} {x['text']}  =>  {t}")
book.write_text(json.dumps(best))
bad = [x["id"] for x in lines if best[x["id"]]["nilai"] > 0.27]
(HERE / "ulang.json").write_text(json.dumps(bad))
print(f"{len(bad)} dari {len(lines)} perlu diulang, rata-rata beda {np.mean([best[x['id']]['nilai'] for x in lines]):.2f}")
