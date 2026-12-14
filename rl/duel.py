"""Adu semua generasi satu sama lain: apakah yang lebih lama berlatih memang lebih kuat?

    python rl/duel.py [nama latihan]
"""

import itertools
import json
import pathlib
import sys

import torch

from export import load
from futsal import DT, FRAME_SKIP, Futsal
from train import AGENTS, RIVALS, act


@torch.no_grad()
def main(n=600):
    name = sys.argv[1] if len(sys.argv) > 1 else "utama"
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    run = pathlib.Path(__file__).parent / "runs" / name
    log = [r for r in json.loads((run / "log.json").read_text()) if r["minutes"] >= 4]
    brains = [load(run / f"it{r['it']:05d}.pt", dev) for r in log]
    pairs = list(itertools.combinations(range(len(log)), 2))
    env = Futsal(n * len(pairs), dev)
    mask = torch.zeros(10, dtype=torch.bool, device=dev)
    mask[AGENTS + RIVALS] = True
    for _ in range(int(120 / DT / FRAME_SKIP)):
        ours, theirs = env.observe(AGENTS).split(n), env.observe(RIVALS).split(n)
        a = [brains[i].heads(o) for (i, _), o in zip(pairs, ours)]
        b = [brains[j].heads(o) for (_, j), o in zip(pairs, theirs)]
        pick = lambda heads, k: torch.cat([h[k].sample() for h in heads])
        act(env, mask, pick(a, 0), pick(a, 1), (pick(b, 0), pick(b, 1)))
    g = env.stats["goals"].view(len(pairs), n, 2)
    for (i, j), x in zip(pairs, g):
        if j == len(log) - 1 or j == i + 1:
            win, draw = (x[:, 1] > x[:, 0]).float().mean().item(), (x[:, 1] == x[:, 0]).float().mean().item()
            m = x.mean(0).tolist()
            print(f"{log[j]['minutes']:5.1f} mnt vs {log[i]['minutes']:5.1f} mnt: menang {win:4.0%} seri {draw:4.0%} | gol {m[1]:.2f}-{m[0]:.2f}")


if __name__ == "__main__":
    main()
