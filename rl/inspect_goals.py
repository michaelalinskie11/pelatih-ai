"""Cara otak RL mencetak gol: mencari celah simulasi yang dieksploitasi.

    python rl/inspect_goals.py [nama latihan] [berkas]
"""

import pathlib
import sys

import torch

from export import load
from futsal import FRAME_SKIP, HALF_L, Futsal
from train import AGENTS, neural_mask


def q(x):
    if not len(x):
        return "-"
    return " / ".join(f"{v:.1f}" for v in torch.tensor(x).float().quantile(torch.tensor([0.1, 0.5, 0.9])).tolist())


@torch.no_grad()
def main():
    name = sys.argv[1] if len(sys.argv) > 1 else "utama"
    file = sys.argv[2] if len(sys.argv) > 2 else "last.pt"
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    brain = load(pathlib.Path(__file__).parent / "runs" / name / file, dev)
    n = 1500
    env = Futsal(n, dev)
    env.tac = torch.rand_like(env.tac)
    env.tac[:, 0] = 0.5
    mask = neural_mask(dev)
    last = {k: torch.zeros(n, device=dev) for k in ("x", "y", "kick", "gkx", "gky", "since", "mates")}
    last_kick_t = torch.zeros(n, device=dev)
    start_t = torch.zeros(n, device=dev)
    rec = {k: [] for k in ("jarak tembak", "lebar |y|", "kiper lawan x", "kiper lawan |y|", "detik sejak sepak mula", "detik bola melayang", "rekan di dekat gawang")}
    kinds = torch.zeros(8)
    passes_before = []
    count = torch.zeros(n, device=dev)
    for _ in range(int(60 * 60 / FRAME_SKIP)):
        mv, kk = brain.heads(env.observe(AGENTS))
        m, k = mv.sample(), kk.sample()
        moves = torch.zeros(n, 10, dtype=torch.long, device=dev)
        kicks = torch.zeros_like(moves)
        moves[:, 1:5], kicks[:, 1:5] = m, k
        for j in range(FRAME_SKIP):
            before = env.stats["shots"][:, 0] + env.stats["passes"][:, 0]
            o = env.owner.clamp_min(0)
            p = env.gather(env.pos, o)
            gk = env.pos[:, 5].clone()
            near = ((env.pos[:, 1:5, 0] > 15).float().sum(-1)).clone()
            act = env.gather(kicks, o)
            goal = env.step(mask, moves, kicks if j == 0 else None)
            kicked = env.stats["shots"][:, 0] + env.stats["passes"][:, 0] > before
            for key, val in (("x", p[:, 0]), ("y", p[:, 1]), ("kick", act.float()), ("gkx", gk[:, 0]), ("gky", gk[:, 1]), ("mates", near)):
                last[key] = torch.where(kicked, val, last[key])
            last_kick_t = torch.where(kicked, env.t, last_kick_t)
            count = torch.where(kicked, count + 1, count)
            won = goal > 0
            if won.any():
                w = won.nonzero()[:, 0]
                rec["jarak tembak"] += ((HALF_L - last["x"][w]) ** 2 + last["y"][w] ** 2).sqrt().tolist()
                rec["lebar |y|"] += last["y"][w].abs().tolist()
                rec["kiper lawan x"] += last["gkx"][w].tolist()
                rec["kiper lawan |y|"] += last["gky"][w].abs().tolist()
                rec["detik sejak sepak mula"] += (env.t - start_t)[w].tolist()
                rec["detik bola melayang"] += (env.t - last_kick_t)[w].tolist()
                rec["rekan di dekat gawang"] += last["mates"][w].tolist()
                passes_before += (count[w] - 1).tolist()
                kinds += torch.bincount(last["kick"][w].long(), minlength=8).cpu()
            start_t = torch.where(goal != 0, env.t, start_t)
            count = torch.where(goal != 0, 0.0, count)
    g = env.stats["goals"].mean(0).tolist()
    print(f"gol per menit: RL {g[0]:.2f}, aturan {g[1]:.2f}")
    print({k: [round(x, 1) for x in v.mean(0).tolist()] for k, v in env.stats.items()})
    print("persentil 10 / 50 / 90:")
    for k, v in rec.items():
        print(f"  {k:26}{q(v)}")
    print(f"  {'tendangan sebelum gol':26}{q(passes_before)}")
    print("jenis tendangan terakhir (0 bawa, 1-3 tembak y-/tengah/y+, 4-7 umpan):", (kinds / kinds.sum() * 100).round().tolist())


if __name__ == "__main__":
    main()
