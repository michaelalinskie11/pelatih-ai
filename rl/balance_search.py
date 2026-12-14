"""Cari angka aturan yang membuat taktik seimbang (cross-entropy method).

    python rl/balance_search.py 40      cari selama 40 menit, hasil di rl/runs/balance.json

Tiap putaran menguji 8 kombinasi aturan sekaligus; untuk tiap kombinasi, 17 gaya saling diadu.
"""

import itertools
import json
import pathlib
import sys
import time

import torch

import futsal
from balance import label, nash

KNOBS = {  # nama: (terkecil, terbesar)
    "DRAIN": (0.03, 0.16),
    "TIRED": (0.5, 0.7),
    "LINE_SHIFT": (0.08, 0.28),
    "THROUGH": (0.0, 8.0),
    "PRESS_SLOPE": (0.0, 0.25),
    "ESCAPE": (0.0, 3.0),
    "SHOT_SLOPE": (-0.1, 0.35),
}
C, N = 8, 40


@torch.no_grad()
def evaluate(points, tactics, dev):
    """points (C, jumlah knob) -> skor, gol, dan ringkasan tiap kombinasi."""
    k = len(tactics)
    t = torch.tensor(tactics, device=dev)
    pairs = torch.tensor(list(itertools.combinations(range(k), 2)), device=dev)
    per = len(pairs) * N
    for i, name in enumerate(KNOBS):
        setattr(futsal, name, points[:, i].repeat_interleave(per)[:, None])
    env = futsal.Futsal(per * len(points), dev)
    a = pairs.repeat_interleave(N, 0).repeat(len(points), 1)
    env.tac[:, 0], env.tac[:, 1] = t[a[:, 0]], t[a[:, 1]]
    for _ in range(int(120 / futsal.DT)):
        env.step()
    g = env.stats["goals"].view(len(points), len(pairs), N, 2)
    out = []
    for c in range(len(points)):
        diff = (g[c, ..., 0] - g[c, ..., 1]).mean(1)
        d = torch.zeros(k, k, device=dev)
        d[pairs[:, 0], pairs[:, 1]], d[pairs[:, 1], pairs[:, 0]] = diff, -diff
        goals = g[c].sum(-1).mean().item()
        mix = nash(d, 3000)
        variety = torch.exp(-(mix * mix.clamp_min(1e-9).log()).sum()).item()
        spread = d.mean(1).std().item()
        worst = d.min(1).values.max().item()
        # Seimbang: taktik terbaik punya penangkal, banyak taktik layak dipakai, tidak ada yang jauh lebih kuat.
        score = -worst + 0.15 * min(variety, 5) - 0.8 * spread - 0.5 * max(0, abs(goals - 2.6) - 0.5)
        top = [f"{p:.0%} {label(tactics[i])}" for i, p in sorted(enumerate(mix.tolist()), key=lambda x: -x[1])[:4]]
        out.append({"score": score, "goals": goals, "worst": worst, "variety": variety, "spread": spread, "mix": top})
    return out


def main(minutes):
    dev = "cuda"
    torch.manual_seed(3)
    lo = torch.tensor([v[0] for v in KNOBS.values()], device=dev)
    hi = torch.tensor([v[1] for v in KNOBS.values()], device=dev)
    mean, std = torch.full((len(KNOBS),), 0.5, device=dev), torch.full((len(KNOBS),), 0.35, device=dev)
    tactics = [(0.5,) * 4] + list(itertools.product((0.15, 0.85), repeat=4))
    path = pathlib.Path(__file__).parent / "runs" / "balance.json"
    seen, start = [], time.time()
    while time.time() - start < minutes * 60:
        x = (mean + std * torch.randn(C, len(KNOBS), device=dev)).clamp(0, 1)
        for u, r in zip(x, evaluate(lo + x * (hi - lo), tactics, dev)):
            r["knobs"] = {n: round(v, 3) for n, v in zip(KNOBS, (lo + u * (hi - lo)).tolist())}
            seen.append((r["score"], u, r))
        seen.sort(key=lambda s: -s[0])
        elite = torch.stack([u for _, u, _ in seen[: max(6, len(seen) // 6)]])
        mean, std = elite.mean(0), elite.std(0).clamp_min(0.06)
        path.write_text(json.dumps([r for _, _, r in seen[:20]], indent=1))
        b = seen[0][2]
        print(f"[{(time.time() - start) / 60:4.1f} mnt] {len(seen):3d} aturan diuji | terbaik {b['score']:+.2f} penangkal {b['worst']:+.2f} ragam {b['variety']:.1f} sebaran {b['spread']:.2f} gol {b['goals']:.1f} | {b['knobs']} | {b['mix']}", flush=True)
    print("SELESAI")


if __name__ == "__main__":
    main(float(sys.argv[1]) if len(sys.argv) > 1 else 40)
