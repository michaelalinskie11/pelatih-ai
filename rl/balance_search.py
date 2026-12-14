"""Cari angka aturan yang membuat taktik seimbang.

    python rl/balance_search.py 36      cari selama 36 menit, hasil di rl/runs/balance.json

Tiap putaran menguji 8 kombinasi aturan sekaligus; untuk tiap kombinasi, 17 gaya saling diadu.
Percobaan pertama memilih hasil tunggal terbaik dan tertipu kebetulan: saat diuji ulang, keunggulannya hilang.
Karena itu pilihan akhir diambil dari MODEL yang dicocokkan ke semua percobaan, bukan dari satu percobaan.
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
    "LINE_SHIFT": (0.05, 0.28),
    "THROUGH": (0.0, 8.0),
    "PRESS_SLOPE": (0.0, 0.25),
    "ESCAPE": (0.0, 3.0),
    "SHOT_SLOPE": (-0.2, 0.35),
    "WRONGFOOT": (0.0, 2.0),
    "BEHIND": (0.0, 2.5),
}
C, N = 8, 40


def smooth(diff, pairs, t):
    """Buang kebetulan: cocokkan selisih gol semua pasangan ke sedikit angka, bukan memercayai tiap pasangan.

    Keunggulan = nilai gaya sendiri (4 pengaruh + 6 sinergi) + interaksi gaya lawan gaya (6 angka antisimetris).
    Interaksi inilah yang menciptakan batu-gunting-kertas. Mengembalikan matriks lengkap, pengaruh, dan interaksi.
    """
    x = (t - 0.5) / 0.35
    duo = list(itertools.combinations(range(4), 2))
    own = torch.cat([x, torch.stack([x[:, i] * x[:, j] for i, j in duo], 1)], 1)
    cross = torch.stack([x[:, None, i] * x[None, :, j] - x[:, None, j] * x[None, :, i] for i, j in duo], -1)
    full = torch.cat([own[:, None] - own[None, :], cross], -1)
    a, b = pairs[:, 0], pairs[:, 1]
    w = torch.linalg.lstsq(full[a, b], diff[:, None]).solution
    return w[:, 0]


def design(tactics, dev):
    """Fitur tiap pasangan gaya; matriks hasil = design @ w (lihat smooth)."""
    x = (torch.tensor(tactics, device=dev) - 0.5) / 0.35
    duo = list(itertools.combinations(range(4), 2))
    own = torch.cat([x, torch.stack([x[:, i] * x[:, j] for i, j in duo], 1)], 1)
    cross = torch.stack([x[:, None, i] * x[None, :, j] - x[:, None, j] * x[None, :, i] for i, j in duo], -1)
    return torch.cat([own[:, None] - own[None, :], cross], -1)


def judge(w, goals, full):
    """Skor keseimbangan dari 16 pengaruh. Tinggi = taktik terkuat punya penangkal yang jelas."""
    d = full @ w
    worst = d.min(1).values.max().item()
    spread = d.mean(1).std().item()
    return -3 * worst - 0.8 * spread - 0.5 * max(0.0, abs(goals - 2.6) - 0.4), worst, spread, d


def expand(u):
    """Fitur kuadrat dari posisi knob (0..1)."""
    z = u * 2 - 1
    i, j = torch.triu_indices(z.shape[1], z.shape[1], device=z.device)
    return torch.cat([torch.ones(len(z), 1, device=z.device), z, z[:, i] * z[:, j]], 1)


def fit(u, y, ridge=3.0):
    f = expand(u)
    reg = ridge * torch.eye(f.shape[1], device=u.device)
    reg[0, 0] = 1e-6
    return torch.linalg.solve(f.T @ f + reg, f.T @ y)


@torch.no_grad()
def evaluate(points, tactics, dev):
    """points (C, jumlah knob) -> (C, 17): 16 pengaruh gaya (lihat smooth) + rata-rata gol."""
    t = torch.tensor(tactics, device=dev)
    pairs = torch.tensor(list(itertools.combinations(range(len(t)), 2)), device=dev)
    per = len(pairs) * N
    for i, name in enumerate(KNOBS):
        setattr(futsal, name, points[:, i].repeat_interleave(per)[:, None])
    env = futsal.Futsal(per * len(points), dev)
    a = pairs.repeat_interleave(N, 0).repeat(len(points), 1)
    env.tac[:, 0], env.tac[:, 1] = t[a[:, 0]], t[a[:, 1]]
    for _ in range(int(120 / futsal.DT)):
        env.step()
    g = env.stats["goals"].view(len(points), len(pairs), N, 2)
    rows = []
    for c in range(len(points)):
        w = smooth((g[c, ..., 0] - g[c, ..., 1]).mean(1), pairs, t)
        rows.append(torch.cat([w, g[c].sum(-1).mean()[None]]))
    return torch.stack(rows)


def best_by_model(u, y, full, dev, seeds=6000):
    """Kombinasi terbaik menurut model, dicari dengan coba acak lalu diperhalus."""
    coef = fit(u, y)
    cand = torch.rand(seeds, u.shape[1], device=dev)
    for radius in (0.15, 0.07, 0.03):
        pred = expand(cand) @ coef
        scores = torch.tensor([judge(p[:16], p[16].item(), full)[0] for p in pred[:seeds]], device=dev)
        top = cand[scores.topk(12).indices]
        seeds = 1200
        cand = torch.cat([top, (top.repeat(99, 1) + radius * torch.randn(1188, u.shape[1], device=dev)).clamp(0, 1)])
    pred = expand(cand) @ coef
    scores = torch.tensor([judge(p[:16], p[16].item(), full)[0] for p in pred], device=dev)
    order = scores.argsort(descending=True)
    return cand[order], pred[order], scores[order]


def describe(p, full, tactics):
    score, worst, spread, d = judge(p[:16], p[16].item(), full)
    mix = nash(d, 4000)
    top = [f"{m:.0%} {label(tactics[i])}" for i, m in sorted(enumerate(mix.tolist()), key=lambda x: -x[1])[:5] if m > 0.03]
    return {"score": round(score, 3), "worst": round(worst, 3), "spread": round(spread, 3), "goals": round(p[16].item(), 2), "mix": top,
            "pengaruh": [round(v, 2) for v in p[:4].tolist()], "interaksi": [round(v, 2) for v in p[10:16].tolist()]}  # fmt: skip


@torch.no_grad()
def main(minutes):
    dev = "cuda"
    torch.manual_seed(5)
    lo = torch.tensor([v[0] for v in KNOBS.values()], device=dev)
    hi = torch.tensor([v[1] for v in KNOBS.values()], device=dev)
    tactics = [(0.5,) * 4] + list(itertools.product((0.15, 0.85), repeat=4))
    full = design(tactics, dev)
    runs = pathlib.Path(__file__).parent / "runs"
    store = runs / "balance-data.pt"  # bisa dilanjutkan jika GPU terganggu
    us, ys = [], []
    if store.exists():
        old = torch.load(store, map_location=dev, weights_only=True)
        if old["u"].shape[1] == len(KNOBS):
            us, ys = [old["u"]], [old["y"]]
    sobol = torch.quasirandom.SobolEngine(len(KNOBS), scramble=True, seed=1 + sum(map(len, us)))
    start = time.time()
    while time.time() - start < minutes * 60:
        seen = sum(map(len, us))
        if seen < 96:
            x = sobol.draw(C).to(dev)
        else:
            # Separuh menguji tebakan model, separuh lagi di sekitarnya agar model makin paham daerah itu.
            good = best_by_model(torch.cat(us), torch.cat(ys), full, dev)[0]
            x = torch.cat([good[:: max(1, len(good) // 40)][:4], (good[:4] + 0.15 * torch.randn(4, len(KNOBS), device=dev)).clamp(0, 1)])
        us.append(x)
        ys.append(evaluate(lo + x * (hi - lo), tactics, dev))
        torch.save({"u": torch.cat(us), "y": torch.cat(ys)}, store)
        seen = sum(map(len, us))
        if seen >= 64:
            c, p, _ = best_by_model(torch.cat(us), torch.cat(ys), full, dev)
            out = {**describe(p[0], full, tactics), "knobs": {n: round(v, 3) for n, v in zip(KNOBS, (lo + c[0] * (hi - lo)).tolist())}}
            (runs / "balance.json").write_text(json.dumps(out, indent=1))
            print(f"[{(time.time() - start) / 60:4.1f} mnt] {seen} aturan | tebakan model: {out}", flush=True)
        else:
            print(f"[{(time.time() - start) / 60:4.1f} mnt] {seen} aturan", flush=True)
    # Uji kebenaran: pilihan akhir dimainkan sungguhan, dengan lebih banyak laga.
    c, p, _ = best_by_model(torch.cat(us), torch.cat(ys), full, dev)
    real = evaluate((lo + c[:1] * (hi - lo)).repeat(C, 1), tactics, dev).mean(0)
    print("DIUJI ULANG 8x:", describe(real, full, tactics))
    print("SELESAI")


if __name__ == "__main__":
    main(float(sys.argv[1]) if len(sys.argv) > 1 else 36)
