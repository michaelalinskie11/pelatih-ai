"""Cari taktik yang paling menyulitkan satu generasi otak RL (untuk saran Asisten Pelatih).

    python rl/counter.py 7 [nama latihan]      generasi yang berlatih sekitar 7 menit (bawaan: utama)

Setiap kombinasi taktik ekstrem diuji dalam 1000 laga 2 menit.
"""

import itertools
import json
import pathlib
import sys

import torch

from export import load
from futsal import DT, FRAME_SKIP, Futsal
from train import AGENTS, act, neural_mask

NAMES = ("garis", "pressing", "lebar", "langsung")


@torch.no_grad()
def main():
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    run = pathlib.Path(__file__).parent / "runs" / (sys.argv[2] if len(sys.argv) > 2 else "utama")
    log = json.loads((run / "log.json").read_text())
    minutes = float(sys.argv[1]) if len(sys.argv) > 1 else 7
    best = min(log, key=lambda r: abs(r["minutes"] - minutes))
    brain = load(run / f"it{best['it']:05d}.pt", dev)
    combos = [(0.5,) * 4] + list(itertools.product((0.15, 0.85), repeat=4))
    n = 1000
    env = Futsal(n * len(combos), dev)
    env.tac[:, 1] = torch.tensor(combos, device=dev).repeat_interleave(n, 0)
    mask = neural_mask(dev)
    for _ in range(int(120 / DT / FRAME_SKIP)):
        mv, kk = brain.heads(env.observe(AGENTS))
        act(env, mask, mv.sample(), kk.sample())
    g = env.stats["goals"].view(len(combos), n, 2)
    rows = [((g[i, :, 1] > g[i, :, 0]).float().mean().item(), (g[i, :, 1] == g[i, :, 0]).float().mean().item(), g[i].mean(0).tolist(), c) for i, c in enumerate(combos)]
    for win, draw, (gf, ga), c in sorted(rows, key=lambda r: r[2][0] - r[2][1]):
        print(f"tim biasa menang {win:4.0%} seri {draw:4.0%} | gol {ga:.2f}-{gf:.2f} | " + " ".join(f"{k}={v}" for k, v in zip(NAMES, c)))


if __name__ == "__main__":
    main()
