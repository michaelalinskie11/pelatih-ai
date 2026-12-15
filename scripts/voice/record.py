"""Rekam naskah siaran dengan VoxCPM2 (Apache 2.0). Suaranya dirancang dari deskripsi, bukan tiruan orang.

    bash scripts/voice/run.sh record.py suara       # beberapa calon suara per pembicara
    bash scripts/voice/run.sh record.py rekam       # semua baris yang belum ada (aman dihentikan & dilanjutkan)
    bash scripts/voice/run.sh record.py rekam ulang.json   # hanya ID di daftar ini, dengan benih baru
"""

import json
import pathlib
import sys
import time

import numpy as np
import soundfile as sf
import torch

from engine import load_engine

HERE = pathlib.Path(__file__).parent
OUT = pathlib.Path.home() / "suara-out"
OUT.mkdir(exist_ok=True)

# Beberapa deskripsi per pembicara; calon terbaik dipilih dengan check.py suara (nada, tempo, ketajaman).
# Masukan pengguna: versi pertama terlalu cepat dan cempreng, jadi semua calon diminta bersuara berat dan bertempo sedang.
VOICES = {
    "utama": (
        [
            "An Indonesian man in his forties, seasoned football TV commentator, deep warm baritone voice, rich and full, clear articulate diction, moderate steady pace",
            "A mature Indonesian male sports broadcaster, low resonant chesty voice, smooth and warm, speaks clearly and not too fast, enthusiastic but controlled",
            "An Indonesian radio football commentator in his fifties, deep bass-baritone, velvety warm tone, measured pace, every word clearly pronounced",
        ],
        "Halo pemirsa, selamat datang kembali! Bola digiring ke depan, melewati satu pemain, dua pemain, ini peluang emas!",
    ),
    "analis": (
        [
            "An Indonesian man in his fifties, relaxed friendly football pundit, deep slightly raspy voice, amused and playful tone, unhurried pace",
            "An older Indonesian football analyst, low warm gravelly voice, calm and witty, speaks slowly and clearly",
        ],
        "Nah, ini yang saya suka, Bung. Mainnya santai, tapi begitu ada ruang, langsung masuk. Pintar sekali.",
    ),
}
STYLE = {
    ("utama", "tenang"): "calm, warm, conversational, unhurried",
    ("utama", "seru"): "excited but clearly articulated, moderate pace",
    ("utama", "gol"): "joyful goal call, loud and excited, words still clear",
    ("analis", "tenang"): "relaxed, amused",
    ("analis", "seru"): "laughing, excited, unhurried",
    ("pelatih", "seru"): "shouting firmly",
    ("pelatih", "gol"): "shouting very loudly, urgent",
}


def trim(wav, sr):
    """Buang hening di ujung, ratakan kerasnya, beri tepi halus."""
    wav = np.asarray(wav, np.float32)
    env = np.sqrt(np.convolve(wav**2, np.ones(480) / 480, "same"))
    loud = np.flatnonzero(env > max(0.004, env.max() * 0.03))
    if len(loud):
        wav = wav[max(0, loud[0] - int(0.03 * sr)) : loud[-1] + int(0.12 * sr)]
    env = np.sqrt(np.convolve(wav**2, np.ones(4800) / 4800, "same"))
    wav = wav * (0.14 / max(1e-4, float(np.percentile(env, 85))))
    # Tanpa pemotongan puncak: versi pertama memakainya dan suaranya jadi tajam.
    wav = np.clip(wav, -0.98, 0.98)
    k = int(0.012 * sr)
    wav[:k] *= np.linspace(0, 1, k)
    wav[-k:] *= np.linspace(1, 0, k)
    return wav


def main():
    mode = sys.argv[1]
    engine = load_engine()
    sr = engine.tts_model.sample_rate
    if mode == "suara":
        for f in OUT.glob("_*.wav"):
            f.unlink()
        for who, (descs, text) in VOICES.items():
            for d, desc in enumerate(descs):
                for seed in range(3):
                    torch.manual_seed(200 + seed)
                    wav = engine.generate(text=f"({desc}){text}", cfg_value=2.0, inference_timesteps=12)
                    sf.write(OUT / f"_{who}{d}{seed}.wav", trim(wav, sr), sr)
                    print(who, d, seed, f"{len(wav) / sr:.1f} detik", flush=True)
        return
    lines = json.loads((HERE / "lines.json").read_text())
    only = set(json.loads(pathlib.Path(sys.argv[2]).read_text())) if len(sys.argv) > 2 else None
    start, made = time.time(), 0
    for i, x in enumerate(lines):
        f = OUT / (x["id"].replace("/", "__") + ".wav")
        if only is not None and x["id"] not in only:
            continue
        if only is None and f.exists():
            continue
        if only is not None:
            f = f.with_suffix(".new.wav")
        torch.manual_seed(int(time.time()) % 100000 if only else 1000 + i)
        style = STYLE[(x["speaker"], x["mood"])]
        limit = int(len(x["text"]) * 0.13 * 6.25 + 14)  # batas wajar, agar tidak mengoceh
        wav = engine.generate(text=f"({style}){x['text']}", reference_wav_path=str(OUT / f"{x['speaker']}.wav"), cfg_value=2.0, inference_timesteps=10, max_len=limit)
        sf.write(f, trim(wav, sr), sr)
        made += 1
        if made % 20 == 0:
            print(f"{made} rekaman, {(time.time() - start) / made:.1f} detik per baris", flush=True)
    print("SELESAI", made)


main()
