"""Latih otak futsal dari nol dengan PPO (reinforcement learning).

    python rl/train.py --until 45            latihan baru sampai total 45 menit
    python rl/train.py --until 45 --resume   lanjutkan dari simpanan terakhir (jika ada)
    bash rl/train.sh utama 45                sama, tetapi pulih sendiri jika GPU terganggu

Empat pemain lapangan tim home berbagi satu jaringan saraf; kipernya tetap memakai otak aturan.
Lawannya otak aturan dengan taktik & atribut acak. Di awal lawan diperlambat, lalu makin cepat
setiap kali tim kita mulai unggul (kurikulum). Setelah lawan berkecepatan penuh, sebagian laga
dimainkan melawan versi lama dirinya sendiri (self-play), agar ia tidak hanya hafal satu jenis lawan. Hasil disimpan di rl/runs/<nama>/.
"""

import argparse
import json
import pathlib
import time

import torch
import torch.nn as nn
from torch.distributions import Categorical

from futsal import DT, FRAME_SKIP, HALF_L, MAX_SHOT, N_KICK, N_MOVE, OBS, Futsal

AGENTS = [1, 2, 3, 4]
RIVALS = [6, 7, 8, 9]
# Bagian laga melawan versi lama diri sendiri, banyaknya versi yang diingat, dan jeda menyimpannya (iterasi).
SELF_PLAY, POOL, POOL_EVERY = 0.35, 8, 30
GAMMA, LAM, CLIP = 0.99, 0.95, 0.2


def layer(i, o, gain=2**0.5):
    m = nn.Linear(i, o)
    nn.init.orthogonal_(m.weight, gain)
    nn.init.zeros_(m.bias)
    return m


class Brain(nn.Module):
    """Aktor kecil (cukup ringan untuk dijalankan di browser) + kritikus yang hanya dipakai saat latihan."""

    def __init__(self, hidden=128):
        super().__init__()
        self.actor = nn.Sequential(layer(OBS, hidden), nn.Tanh(), layer(hidden, hidden), nn.Tanh(), layer(hidden, N_MOVE + N_KICK, 0.01))
        self.critic = nn.Sequential(layer(OBS, 256), nn.Tanh(), layer(256, 256), nn.Tanh(), layer(256, 1, 1.0))

    def heads(self, obs):
        out = self.actor(obs)
        kick = out[..., N_MOVE:]
        # Menendang hanya mungkin saat memegang bola dan siap (fitur ke-13 di observe()).
        ready = obs[..., 13:14] > 0.5
        mask = torch.zeros_like(kick, dtype=torch.bool)
        mask[..., 1:] = ~ready
        # Menembak hanya dari jarak yang wajar (fitur ke-24 = jarak ke gawang lawan).
        mask[..., 1:4] |= obs[..., 24:25] * HALF_L > MAX_SHOT
        return Categorical(logits=out[..., :N_MOVE]), Categorical(logits=kick.masked_fill(mask, -1e9))


def randomize(env, m):
    """Atribut & taktik baru untuk laga yang ditandai m, agar otaknya tidak hafal satu lawan saja."""
    mm = m[:, None, None]
    env.attr = torch.where(mm, (torch.randn_like(env.attr) * 0.35).clamp(-0.9, 0.9), env.attr)
    env.tac = torch.where(mm, torch.rand_like(env.tac), env.tac)
    env.tac[:, 0] = 0.5  # taktik tidak berlaku untuk tim berotak neural


def potential(env):
    """Seberapa bagus keadaan untuk home: bola maju dan dikuasai. Hanya SELISIHNYA yang jadi imbalan,
    jadi tidak bisa dieksploitasi dengan menggiring bola bolak-balik."""
    o = env.owner
    held = torch.where(o < 0, 0.0, torch.where(o < 5, 1.0, -1.0))
    near = (env.pos[:, 1:5] - env.bpos[:, None]).norm(dim=-1).amin(-1)
    return 0.5 * env.bpos[:, 0] / HALF_L + 0.1 * held - 0.02 * near.clamp_max(10)


def act(env, neural, moves, kicks, rival=None):
    """Jalankan satu keputusan (FRAME_SKIP langkah fisika). Mengembalikan jumlah gol home dikurangi away."""
    goals = torch.zeros(env.n, device=env.dev)
    mv = torch.zeros(env.n, 10, dtype=torch.long, device=env.dev)
    kk = torch.zeros_like(mv)
    mv[:, 1:5], kk[:, 1:5] = moves, kicks
    if rival is not None:
        mv[:, 6:10], kk[:, 6:10] = rival
    for k in range(FRAME_SKIP):
        goals = goals + env.step(neural, mv, kk if k == 0 else None)
    return goals


def neural_mask(dev):
    m = torch.zeros(10, dtype=torch.bool, device=dev)
    m[1:5] = True
    return m


@torch.no_grad()
def evaluate(brains, n=1000, seconds=120):
    """Rapor semua otak SEKALIGUS: tiap otak mendapat n laga 2 menit melawan otak aturan berkecepatan
    penuh, dengan taktik lawan acak dan atribut rata-rata. Satu ujian bersama ~1 menit, berapa pun jumlah otaknya."""
    dev = next(brains[0].parameters()).device
    env = Futsal(n * len(brains), dev)
    env.tac = torch.rand_like(env.tac)
    env.tac[:, 0] = 0.5
    neural = neural_mask(dev)
    for _ in range(int(seconds / DT / FRAME_SKIP)):
        pairs = [b.heads(o) for b, o in zip(brains, env.observe(AGENTS).split(n))]
        act(env, neural, torch.cat([m.sample() for m, _ in pairs]), torch.cat([k.sample() for _, k in pairs]))
    reports = []
    for i in range(len(brains)):
        g = env.stats["goals"][i * n : (i + 1) * n]
        s = {k: [round(x, 2) for x in v[i * n : (i + 1) * n].mean(0).tolist()] for k, v in env.stats.items()}
        win = round((g[:, 0] > g[:, 1]).float().mean().item(), 3)
        draw = round((g[:, 0] == g[:, 1]).float().mean().item(), 3)
        reports.append({"win": win, "draw": draw, "gf": s["goals"][0], "ga": s["goals"][1], "stats": s})
    return reports


def examine(out, dev):
    """Uji semua checkpoint di folder latihan dan tulis log.json."""
    files = sorted(out.glob("it*.pt"))
    log = []
    for at in range(0, len(files), 16):
        part = files[at : at + 16]
        saved = [torch.load(f, map_location=dev, weights_only=True) for f in part]
        brains = [Brain().to(dev) for _ in part]
        for b, c in zip(brains, saved):
            b.load_state_dict(c["brain"])
        for c, rep in zip(saved, evaluate(brains)):
            log.append({**rep, "it": c["it"], "minutes": round(c["trained"] / 60, 2), "samples": c["samples"], "level": round(c["level"], 3)})
    (out / "log.json").write_text(json.dumps(log, indent=1))
    print("\nRapor (laga 2 menit melawan otak aturan berkecepatan penuh):")
    for x in log:
        print(
            f"  {x['minutes']:6.1f} mnt | {x['samples'] / 1e6:6.0f} jt | menang {x['win']:4.0%} seri {x['draw']:4.0%} | gol {x['gf']:.2f}-{x['ga']:.2f} | "
            f"tembakan {x['stats']['shots']} umpan {x['stats']['passes']} kuasai bola {x['stats']['poss'][0] / 1.2:.0f}%",
            flush=True,
        )


def train(a):
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    torch.manual_seed(a.seed)
    torch.set_float32_matmul_precision("high")
    out = pathlib.Path(__file__).parent / "runs" / a.name
    out.mkdir(parents=True, exist_ok=True)
    brain = Brain().to(dev)
    opt = torch.optim.Adam(brain.parameters(), lr=a.lr, eps=1e-5)
    it, level, samples, trained, diff = 0, 0.5, 0, 0.0, 0.0
    saved_pool = []
    last = out / "last.pt"
    if a.resume and last.exists():
        c = torch.load(last, map_location=dev, weights_only=True)
        brain.load_state_dict(c["brain"])
        opt.load_state_dict(c["opt"])
        it, level, samples, trained, diff = c["it"], c["level"], c["samples"], c["trained"], c.get("diff", 0.0)
        saved_pool = c.get("pool", [])
        print(f"Melanjutkan dari menit {trained / 60:.1f}", flush=True)
    else:
        for old in out.glob("it*.pt"):
            old.unlink()

    env = Futsal(a.envs, dev, duration=20.0)  # sesi pendek: lebih banyak situasi berbeda
    neural = neural_mask(dev)
    everyone = torch.ones(a.envs, dtype=torch.bool, device=dev)
    randomize(env, everyone)
    env.t = torch.rand(a.envs, device=dev) * env.duration  # agar laga tidak berakhir serentak
    env.handicap[:, 1] = level
    # Self-play: laga ke-`cut` dan seterusnya melawan versi lama, mulai aktif setelah ada isinya.
    cut = int(a.envs * (1 - SELF_PLAY))
    pool = [{k: v.to(dev) for k, v in p.items()} for p in saved_pool]
    ghost = Brain().to(dev)
    obs = env.observe(AGENTS)
    phi = potential(env)
    T, A = a.steps, len(AGENTS)
    buf = {
        "obs": torch.zeros(T, a.envs, A, OBS, device=dev),
        "mv": torch.zeros(T, a.envs, A, dtype=torch.long, device=dev),
        "kk": torch.zeros(T, a.envs, A, dtype=torch.long, device=dev),
        "lp": torch.zeros(T, a.envs, A, device=dev),
        "val": torch.zeros(T, a.envs, A, device=dev),
        "nval": torch.zeros(T, a.envs, A, device=dev),
        "rew": torch.zeros(T, a.envs, 1, device=dev),
        "done": torch.zeros(T, a.envs, 1, device=dev),
    }

    def save(name):
        # Tulis ke berkas sementara dulu: simpanan lama tidak rusak jika proses mati di tengah jalan.
        tmp = out / "tmp.pt"
        torch.save({"brain": brain.state_dict(), "opt": opt.state_dict(), "it": it, "level": level, "samples": samples, "trained": trained, "diff": diff, **({"pool": pool} if name == "last.pt" else {})}, tmp)
        tmp.replace(out / name)

    def report():
        save(f"it{it:05d}.pt")
        save("last.pt")
        print(f"[{trained / 60:5.1f} mnt] it {it:4d} | {samples / 1e6:6.0f} jt keputusan | lawan {level:.0%} | selisih gol/menit {diff:+.2f} | versi lama {len(pool)}", flush=True)

    if it == 0:
        report()
    start = saved_at = time.time()
    base = trained
    marks = [0.5, 1, 2, 3, 4, 4.5, 5, 5.5, 6, 7, 10, 15, 20] + list(range(30, 2000, 10))
    marks = [m for m in marks if m * 60 > trained]
    while trained < a.until * 60:
        with torch.no_grad():
            gained = torch.zeros((), device=dev)
            versus = neural
            if pool:
                ghost.load_state_dict(pool[torch.randint(len(pool), ()).item()])
                versus = neural.expand(a.envs, -1).clone()
                versus[cut:, 6:10] = True
                env.tac[cut:, 1] = 0.5
                env.handicap[cut:, 1] = 1.0
            for t in range(T):
                mv, kk = brain.heads(obs)
                m, k = mv.sample(), kk.sample()
                buf["obs"][t], buf["mv"][t], buf["kk"][t] = obs, m, k
                buf["lp"][t] = mv.log_prob(m) + kk.log_prob(k)
                buf["val"][t] = brain.critic(obs).squeeze(-1)
                rival = None
                if pool:
                    gm, gk = ghost.heads(env.observe(RIVALS))
                    rival = (gm.sample(), gk.sample())
                goals = act(env, versus, m, k, rival)
                gained += goals[:cut].sum()
                new = potential(env)
                # Setelah gol, posisi di-reset ke tengah: potensinya dianggap nol, bukan "melompat".
                buf["rew"][t, :, 0] = goals + GAMMA * torch.where(goals != 0, 0.0, new) - phi
                obs = env.observe(AGENTS)
                buf["nval"][t] = brain.critic(obs).squeeze(-1)
                over = env.t >= env.duration
                buf["done"][t, :, 0] = over.float()
                env.reset(over)
                env.scatter(over & (env.rand() < 0.75))
                randomize(env, over)
                if pool:
                    env.tac[cut:, 1] = 0.5
                obs = torch.where(over[:, None, None], env.observe(AGENTS), obs)
                phi = torch.where(over, potential(env), new)

            # GAE. Akhir waktu bukan kekalahan: nilai lanjutannya tetap diperhitungkan (nval), hanya rantainya yang putus.
            adv = torch.zeros_like(buf["val"])
            run = torch.zeros_like(buf["val"][0])
            for t in reversed(range(T)):
                delta = buf["rew"][t] + GAMMA * buf["nval"][t] - buf["val"][t]
                run = delta + GAMMA * LAM * (1 - buf["done"][t]) * run
                adv[t] = run
            ret = adv + buf["val"]

        flat = {k: buf[k].flatten(0, 2) for k in ("obs", "mv", "kk", "lp")}
        fa, fr = adv.flatten(), ret.flatten()
        total = fa.numel()
        ent_coef = max(0.002, 0.01 * (1 - samples / 6e8))
        for _ in range(a.epochs):
            for idx in torch.randperm(total, device=dev).split(a.batch):
                mv, kk = brain.heads(flat["obs"][idx])
                ratio = (mv.log_prob(flat["mv"][idx]) + kk.log_prob(flat["kk"][idx]) - flat["lp"][idx]).exp()
                ad = fa[idx]
                ad = (ad - ad.mean()) / (ad.std() + 1e-8)
                pg = -torch.min(ratio * ad, ratio.clamp(1 - CLIP, 1 + CLIP) * ad).mean()
                vl = (brain.critic(flat["obs"][idx]).squeeze(-1) - fr[idx]).pow(2).mean()
                loss = pg + 0.5 * vl - ent_coef * (mv.entropy().mean() + kk.entropy().mean())
                opt.zero_grad(set_to_none=True)
                loss.backward()
                nn.utils.clip_grad_norm_(brain.parameters(), 0.5)
                opt.step()

        it += 1
        samples += total
        trained = base + time.time() - start
        # Kurikulum: lawan dipercepat saat kita unggul, diperlambat jika kita tenggelam.
        per_min = gained.item() / (cut * T * FRAME_SKIP * DT / 60)
        diff = 0.9 * diff + 0.1 * per_min
        if diff > 0.25:
            level = min(1.0, level + 0.008)
        elif diff < -0.6:
            level = max(0.4, level - 0.008)
        env.handicap[:, 1] = level
        if level >= 1 and it % POOL_EVERY == 0:
            pool.append({k: v.clone() for k, v in brain.state_dict().items()})
            # Simpan yang tertua juga: lupa cara mengalahkan gaya lama adalah jebakan umum self-play.
            if len(pool) > POOL:
                pool.pop(1 + torch.randint(POOL - 2, ()).item())
        if time.time() - saved_at > 45:
            save("last.pt")
            saved_at = time.time()
        if marks and trained >= marks[0] * 60:
            while marks and trained >= marks[0] * 60:
                marks.pop(0)
            report()
    report()
    (out / "ujian").touch()
    examine(out, dev)
    (out / "ujian").unlink()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="utama")
    p.add_argument("--until", type=float, default=45, help="total menit latihan")
    p.add_argument("--envs", type=int, default=16384)
    p.add_argument("--steps", type=int, default=24)
    p.add_argument("--epochs", type=int, default=3)
    p.add_argument("--batch", type=int, default=49152)
    p.add_argument("--lr", type=float, default=4e-4)
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--resume", action="store_true")
    train(p.parse_args())
