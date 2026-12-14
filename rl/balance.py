"""Ukur keseimbangan taktik: adu semua gaya ekstrem melawan semua, lalu cari taktik yang tak terkalahkan.

    python rl/balance.py                         aturan saat ini
    python rl/balance.py DRAIN=0.06 THROUGH=5    coba angka lain tanpa mengubah berkas

Seimbang berarti setiap taktik punya penangkal: "kasus terburuk taktik terbaik" jelas negatif, dan
keseimbangan campurannya (Nash) terdiri dari beberapa taktik, bukan satu.
"""

import itertools
import sys

import torch

import futsal

NAMES = ("garis", "press", "lebar", "langsung")


@torch.no_grad()
def matrix(tactics, n, dev):
    k = len(tactics)
    t = torch.tensor(tactics, device=dev)
    a, b = torch.meshgrid(torch.arange(k, device=dev), torch.arange(k, device=dev), indexing="ij")
    keep = a < b
    a, b = a[keep], b[keep]
    env = futsal.Futsal(len(a) * n, dev)
    env.tac[:, 0] = t[a].repeat_interleave(n, 0)
    env.tac[:, 1] = t[b].repeat_interleave(n, 0)
    for _ in range(int(120 / futsal.DT)):
        env.step()
    g = env.stats["goals"].view(len(a), n, 2)
    diff = (g[..., 0] - g[..., 1]).mean(1)
    d = torch.zeros(k, k, device=dev)
    d[a, b], d[b, a] = diff, -diff
    tired = env.stamina[:, 1:5].mean(1).view(len(a), n).mean(1)
    return d, g.sum(-1).mean().item(), tired.min().item(), tired.max().item()


def nash(d, steps=20000):
    """Campuran taktik yang tidak bisa dieksploitasi (fictitious play)."""
    count = torch.zeros(len(d), device=d.device)
    count[0] = 1
    for _ in range(steps):
        count[(d @ (count / count.sum())).argmax()] += 1
    return count / count.sum()


def label(t):
    return "/".join({0.15: "-", 0.5: "o", 0.85: "+"}[x] for x in t)


def report(sets, n=90, quiet=False):
    for key, value in sets.items():
        assert hasattr(futsal, key), key
        setattr(futsal, key, value)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    tactics = [(0.5,) * 4] + list(itertools.product((0.15, 0.85), repeat=4))
    d, goals, lo, hi = matrix(tactics, n, dev)
    worst = d.min(1).values
    mix = nash(d)
    best = d.mean(1).argmax().item()
    support = [(mix[i].item(), label(tactics[i])) for i in mix.argsort(descending=True).tolist() if mix[i] > 0.04]
    print(
        f"{sets or 'aturan saat ini'}\n   gol/laga {goals:.2f} | stamina akhir {lo:.2f}-{hi:.2f} | kasus terburuk taktik terbaik {worst.max():+.2f} | "
        f"rata-rata terkuat {label(tactics[best])} {d.mean(1).max():+.2f}, terlemah {d.mean(1).min():+.2f} | seimbang rata {d.mean(1)[0]:+.2f}\n"
        f"   campuran Nash: " + ", ".join(f"{p:.0%} {t}" for p, t in support),
        flush=True,
    )
    if not quiet:
        print(f"   urutan label: {'/'.join(NAMES)}")
        for i in d.mean(1).argsort(descending=True).tolist():
            j = d[i].argmin().item()
            print(f"   {label(tactics[i])}  rata {d[i].mean():+.2f}  ditangkal {label(tactics[j])} ({d[i, j]:+.2f})")


if __name__ == "__main__":
    report({k: float(v) for k, v in (x.split("=") for x in sys.argv[1:])})
