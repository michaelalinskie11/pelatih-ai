"""Cari taktik terbaik melawan tiap gaya lawan (untuk teks `counter` di src/coach/tactics.ts).

    python rl/tactics.py

Untuk tiap gaya: 81 kombinasi taktik x 250 laga 2 menit, semua dimainkan sekaligus di GPU.
Menggantikan scripts/tactics-matrix.ts yang hanya sanggup 20 laga per kombinasi.
"""

import itertools

import torch

from futsal import DT, Futsal

# Sama dengan OPPONENT_STYLES di src/coach/tactics.ts: garis, pressing, lebar, langsung.
STYLES = {
    "gegenpress": (0.85, 0.92, 0.55, 0.6),
    "parkir-bus": (0.1, 0.15, 0.3, 0.45),
    "tiki-taka": (0.6, 0.6, 0.6, 0.15),
    "serangan-balik": (0.25, 0.35, 0.5, 0.9),
}
NAMES = ("garis", "pressing", "lebar", "langsung")
LEVELS = (0.15, 0.5, 0.85)


@torch.no_grad()
def main(n=250):
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    combos = torch.tensor(list(itertools.product(LEVELS, repeat=4)), device=dev)
    for style, t in STYLES.items():
        env = Futsal(n * len(combos), dev)
        env.tac[:, 0] = combos.repeat_interleave(n, 0)
        env.tac[:, 1] = torch.tensor(t, device=dev)
        for _ in range(int(120 / DT)):
            env.step()
        g = env.stats["goals"].view(len(combos), n, 2)
        diff = (g[..., 0] - g[..., 1]).mean(1)
        print(f"\n== {style} {t}: rata-rata selisih gol {diff.mean():+.2f}")
        for k, name in enumerate(NAMES):
            print(f"  {name:9}" + "  ".join(f"{lv}: {diff[combos[:, k] == torch.tensor(lv, device=dev)].mean():+.2f}" for lv in LEVELS))
        for i in diff.topk(3).indices.tolist():
            print("  terbaik", [round(x, 2) for x in combos[i].tolist()], f"selisih {diff[i]:+.2f}, menang {(g[i, :, 0] > g[i, :, 1]).float().mean():.0%}")


if __name__ == "__main__":
    main()
