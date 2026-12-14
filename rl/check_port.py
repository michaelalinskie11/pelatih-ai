"""Bandingkan simulasi GPU dengan simulasi TypeScript (otak aturan vs otak aturan).

Jalankan dulu:  npx tsx scripts/sim-baseline.ts   (menulis rl/baseline.json)
Lalu:           python rl/check_port.py
"""

import json
import pathlib
import sys
import time

import torch

from futsal import DT, Futsal

# Tanpa GPU cukup 300 laga, agar tidak terlalu lama.
N = 2000 if torch.cuda.is_available() else 300
SECONDS = 120


def main():
    torch.manual_seed(1)
    env = Futsal(N)
    start = time.time()
    with torch.no_grad():
        for _ in range(int(SECONDS / DT)):
            env.step()
    if torch.cuda.is_available():
        torch.cuda.synchronize()
    took = time.time() - start
    mine = {k: v.mean().item() for k, v in env.stats.items()}
    mine["stamina"] = env.stamina[:, ~env.gk].mean().item()
    base = json.loads((pathlib.Path(__file__).parent / "baseline.json").read_text(encoding="utf-8"))
    print(f"{N} laga x {SECONDS} detik dalam {took:.1f} detik = {N / took:.0f} laga per detik\n")
    print(f"{'per tim per laga':18}{'TypeScript':>12}{'PyTorch':>12}{'selisih':>10}")
    bad = False
    for k, v in mine.items():
        diff = (v - base[k]) / max(base[k], 1e-9)
        bad |= abs(diff) > 0.2
        print(f"{k:18}{base[k]:12.2f}{v:12.2f}{diff:+10.0%}")
    print("\nSelisih terlalu besar, periksa port-nya." if bad else "\nCocok (semua selisih di bawah 20%).")
    sys.exit(bad)


if __name__ == "__main__":
    main()
