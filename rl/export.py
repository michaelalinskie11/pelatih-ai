"""Ekspor hasil latihan ke permainan.

    python rl/export.py            ekspor beberapa generasi (bayi -> terbaik) dari rl/runs/utama

Menulis public/models/otak/*.json (bobot + rapor), public/models/otak/index.json (kurva belajar),
dan scripts/fixtures/neural-parity.json (contoh untuk memastikan versi TypeScript menghitung hal yang sama).
"""

import argparse
import base64
import json
import pathlib

import torch

from futsal import N_KICK, N_MOVE, OBS, Futsal
from train import AGENTS, Brain, act, neural_mask, randomize

ROOT = pathlib.Path(__file__).parent.parent


def pack(brain):
    linears = [m for m in brain.actor if hasattr(m, "weight")]
    flat = torch.cat([torch.cat([m.weight.flatten(), m.bias]) for m in linears]).detach().cpu().float()
    sizes = [OBS] + [m.out_features for m in linears]
    return {"sizes": sizes, "weights": base64.b64encode(flat.numpy().astype("<f4").tobytes()).decode()}


def load(path, dev):
    b = Brain().to(dev)
    b.load_state_dict(torch.load(path, map_location=dev, weights_only=True)["brain"])
    return b


def pick(log, minutes):
    """Checkpoint yang paling dekat dengan tiap menit latihan yang diminta."""
    return sorted({min(range(len(log)), key=lambda i: abs(log[i]["minutes"] - m)) for m in minutes})


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="utama")
    # Dipilih sebagai tingkat kesulitan: pemula, kalah tipis, menang tipis, kuat, dan dua yang terlalu kuat.
    p.add_argument("--minutes", type=float, nargs="+", default=[0, 4, 5, 7, 15, 45])
    a = p.parse_args()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    run = pathlib.Path(__file__).parent / "runs" / a.name
    log = json.loads((run / "log.json").read_text())
    out = ROOT / "public" / "models" / "otak"
    out.mkdir(parents=True, exist_ok=True)

    keys = ("minutes", "samples", "win", "draw", "gf", "ga")
    gens = []
    for n, i in enumerate(pick(log, a.minutes)):
        r = log[i]
        brain = load(run / f"it{r['it']:05d}.pt", dev)
        (out / f"gen{n}.json").write_text(json.dumps(pack(brain)))
        gens.append({"file": f"gen{n}.json", **{k: r[k] for k in keys}})
        print(f"gen{n}: {r['minutes']} menit, menang {r['win']:.0%}, gol {r['gf']}-{r['ga']}")
    (out / "index.json").write_text(json.dumps({"generations": gens, "curve": [{k: r[k] for k in keys} for r in log]}, indent=1))

    # Contoh keadaan acak + jawaban jaringan, untuk scripts/test-neural.ts.
    torch.manual_seed(7)
    env = Futsal(24, dev)
    randomize(env, torch.ones(24, dtype=torch.bool, device=dev))
    mask = neural_mask(dev)
    with torch.no_grad():
        for _ in range(40):
            mv, kk = brain.heads(env.observe(AGENTS))
            act(env, mask, mv.sample(), kk.sample())
        field = [1, 2, 3, 4, 6, 7, 8, 9]
        obs = env.observe(field)
        logits = brain.actor(obs)
    assert logits.shape[-1] == N_MOVE + N_KICK
    r = lambda t: [round(x, 6) for x in t.flatten().tolist()]
    cases = [
        {
            "pos": r(env.pos[e]), "vel": r(env.vel[e]), "stamina": r(env.stamina[e]), "think": r(env.think[e]), "attr": r(env.attr[e]),
            "ball": r(env.bpos[e]), "ballVel": r(env.bvel[e]), "owner": env.owner[e].item(),
            "obs": [r(x) for x in obs[e]], "logits": [r(x) for x in logits[e]],
        }
        for e in range(env.n)
    ]  # fmt: skip
    fx = ROOT / "scripts" / "fixtures"
    fx.mkdir(exist_ok=True)
    (fx / "neural-parity.json").write_text(json.dumps({"brain": f"gen{len(gens) - 1}.json", "players": field, "cases": cases}))


if __name__ == "__main__":
    main()
