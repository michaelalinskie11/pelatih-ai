"""Futsal versi PyTorch: ribuan laga berjalan SEKALIGUS di GPU.

Ini salinan aturan dari src/sim/match.ts dan src/sim/brain.ts. Jika aturan di sana berubah,
ubah juga di sini, lalu jalankan `python rl/check_port.py` untuk membandingkan statistiknya.

Bentuk tensor: N laga x 10 pemain. Pemain 0-4 = home, 5-9 = away. Slot 0 = kiper, 1-2 bek,
3 gelandang, 4 penyerang. Tim home menyerang ke +x.
Beda kecil dari versi TypeScript: di sana pemain bergerak bergiliran dalam satu langkah, di sini
serentak. Pengaruhnya diukur oleh check_port.py.
"""

import math

import torch

HALF_L, HALF_W, GOAL_HALF = 20.0, 12.0, 2.1
FIELD_L = 40.0
BOX_DEPTH = 6.0
DT = 1 / 60
P_RADIUS, P_SPEED, P_ACCEL = 0.35, 6.2, 7.0
# Batas gerak seperti manusia (sama dengan src/sim/constants.ts): mengerem, cengkeraman belok,
# kecepatan bebas berputar, kelincahan kiper, berdiri menunggu, dan jogging saat mengambil posisi.
P_DECEL, P_TURN, FREE_TURN, GK_ACCEL = 10.0, 8.0, 1.5, 14.0
STOP_R, RESUME_R = 0.8, 1.6
POSITION_FAR, POSITION_JOG = 6.0, 0.55
DRIBBLE_SPEED, GK_SPEED = 4.8, 5.0
B_RADIUS, FRICTION, BOUNCE = 0.22, 0.9, 0.65
CONTROL_R, MAX_CONTROL = 0.75, 14.0
# Sentuhan pertama (sama dengan src/sim/constants.ts): bola kencang bisa terpantul dan sesaat bebas.
TOUCH_EASY, TOUCH_MISS, TOUCH_RECOVER = 8.0, 0.5, 0.35
PASS_MIN, PASS_MAX, SHOT_SPEED = 9.0, 17.0, 25.0
GK_REACH, GK_CATCH = 0.2, 0.45
KICK_CD, STEAL_RATE = 0.35, 2.4
# Penutup celah yang ditemukan otak RL pertama, lihat penjelasan di src/sim/constants.ts.
SHOT_CD, BLOCK_R, GK_STEAL, GK_RUSH, MAX_SHOT = 0.9, 0.5, 5.0, 6.5, 15.0
SPRINT_AT, DRAIN, RECOVER, TIRED = 4.6, 0.55, 0.012, 0.542
# Penyeimbang taktik: pengaruh garis pertahanan, dan umpan terobosan (meter) untuk tim yang bermain langsung.
LINE_SHIFT, THROUGH = 0.106, 0.0
# Beda kecepatan mengejar antara pressing 0 dan 1; jarak lawan (meter) saat tim sabar sudah melepas bola lebih awal;
# beda keberanian menembak antara gaya sabar dan langsung.
PRESS_SLOPE, ESCAPE, SHOT_SLOPE = 0.155, 0.0, -0.042
# Batu-gunting-kertas, dalam detik saat lawan "terlewati" (tidak bisa mengejar atau merebut):
# WRONGFOOT: umpan tim sabar melewati lawan ber-pressing tinggi di dekat pengumpan.
# BEHIND: umpan tim langsung membuat bek bergaris tinggi terlambat berbalik.
WRONGFOOT, BEHIND = 0.625, 0.0

BASE = torch.tensor([[0.03, 0.0], [0.24, -0.45], [0.24, 0.45], [0.47, 0.0], [0.70, 0.0]])

# Aksi jaringan saraf. Gerak: 0 diam, 1-8 jogging ke 8 arah, 9-16 sprint ke 8 arah.
N_MOVE = 17
JOG = 4.5
# Bola: 0 bawa, 1-3 tembak (kiri/tengah/kanan gawang), 4-7 umpan ke rekan ke-0..3 (urut slot, tanpa diri sendiri).
N_KICK = 8
SHOT_AIM = (-0.75, 0.0, 0.75)
# Jaringan saraf mengambil keputusan setiap 8 langkah fisika (7,5 kali per detik).
FRAME_SKIP = 8
# Banyaknya angka yang dilihat satu pemain (lihat observe()).
OBS = 4 + 2 + 2 + 1 + 3 + 4 + 2 + 2 + 2 + 2 + 1 + 1 + 8 + 8 + 4 + 4 + 10 + 10


def flat(knob):
    """Angka penyeimbang biasanya satu bilangan; rl/balance_search.py memberinya per laga, berbentuk (N, 1)."""
    return knob if isinstance(knob, float) else knob[:, 0]


def norm(v, eps=1e-9):
    return v / v.norm(dim=-1, keepdim=True).clamp_min(eps)


def limit(v, m):
    length = v.norm(dim=-1)
    return v * torch.where(length > m, m / length.clamp_min(1e-9), torch.ones_like(length)).unsqueeze(-1)


def seg_dist(p, a, b):
    """Jarak titik p ke ruas garis a-b."""
    ab = b - a
    t = ((p - a) * ab).sum(-1) / (ab * ab).sum(-1).clamp_min(1e-9)
    return (p - (a + ab * t.clamp(0, 1).unsqueeze(-1))).norm(dim=-1)


class Futsal:
    def __init__(self, n, device="cuda" if torch.cuda.is_available() else "cpu", duration=60.0):
        self.n, self.dev, self.duration = n, device, duration
        self.i = torch.arange(n, device=device)
        self.team = torch.tensor([0] * 5 + [1] * 5, device=device)
        self.dir = torch.tensor([1.0] * 5 + [-1.0] * 5, device=device)
        self.slot = torch.arange(5, device=device).repeat(2)
        self.gk = self.slot == 0
        self.base = BASE.to(device).repeat(2, 1)
        same = self.team[:, None] == self.team[None, :]
        self.mate_mask = same & ~torch.eye(10, dtype=torch.bool, device=device)
        self.mates = torch.tensor([[j for j in range(10) if j != i and (j < 5) == (i < 5)] for i in range(10)], device=device)
        self.opps = torch.tensor([[j for j in range(10) if (j < 5) != (i < 5)] for i in range(10)], device=device)
        self.pi, self.pj = torch.triu_indices(10, 10, 1, device=device)
        ang = torch.arange(8, device=device) * math.pi / 4
        self.dirs = torch.cat([torch.zeros(1, 2, device=device), torch.stack([ang.cos(), ang.sin()], -1).repeat(2, 1)])
        self.move_speed = torch.tensor([JOG] * 9 + [P_SPEED] * 8, device=device)
        self.aims = torch.tensor(SHOT_AIM, device=device)
        self.max_steer = torch.tensor(P_ACCEL * DT, device=device)

        def z(*s):
            return torch.zeros(n, *s, device=device)

        def none():
            return torch.full((n,), -1, device=device, dtype=torch.long)

        self.pos, self.vel = z(10, 2), z(10, 2)
        self.facing, self.cd, self.think, self.stamina = z(10), z(10), z(10), z(10) + 1
        self.hold = z(10).bool()
        self.bpos, self.bvel = z(2), z(2)
        self.owner, self.touch, self.shot_team = none(), none(), none()
        self.t, self.shot_t = z(), z() - 99
        self.kick_team = torch.zeros(n, device=device, dtype=torch.long)
        # Atribut sebagai (nilai-70)/30: cepat, tembak, umpan, stamina, kiper.
        self.attr = z(10, 5)
        # Taktik tim: garis, pressing, lebar, langsung.
        self.tac = z(2, 4) + 0.5
        # Pengali kecepatan per tim (kurikulum: lawan diperlambat di awal latihan).
        self.handicap = z(2) + 1
        self.stats = {k: z(2) for k in ("goals", "shots", "passes", "steals", "saves", "poss")}
        self.reset(torch.ones(n, dtype=torch.bool, device=device))

    def rand(self, *s):
        return torch.rand(self.n, *s, device=self.dev)

    def gather(self, x, idx):
        """Ambil nilai pemain idx (N,) atau (N,K) dari x (N,10,...)."""
        return x[self.i, idx] if idx.dim() == 1 else x[self.i[:, None], idx]

    # ------------------------------------------------------------------ reset

    def kickoff(self, m):
        """Susun ulang posisi di laga yang ditandai mask m."""
        kicker = (self.slot == 4) & (self.team[None] == self.kick_team[:, None])
        nx = torch.where(kicker, 0.49, self.base[:, 0].clamp_max(0.42))
        ny = torch.where(kicker, 0.0, self.base[:, 1])
        p = torch.stack([self.dir * (-HALF_L + nx * FIELD_L), self.dir * ny * HALF_W], -1)
        mm = m[:, None]
        self.pos = torch.where(mm[..., None], p, self.pos)
        self.vel = torch.where(mm[..., None], 0.0, self.vel)
        self.facing = torch.where(mm, torch.where(self.dir > 0, 0.0, math.pi), self.facing)
        self.cd = torch.where(mm, 0.0, self.cd)
        self.think = torch.where(mm, 0.6, self.think)
        self.bpos = torch.where(mm, 0.0, self.bpos)
        self.bvel = torch.where(mm, 0.0, self.bvel)
        who = self.kick_team * 5 + 4
        self.owner = torch.where(m, who, self.owner)
        self.touch = torch.where(m, who, self.touch)
        self.shot_t = torch.where(m, -99.0, self.shot_t)

    def reset(self, m):
        self.t = torch.where(m, 0.0, self.t)
        self.stamina = torch.where(m[:, None], 1.0, self.stamina)
        self.hold = torch.where(m[:, None], False, self.hold)
        self.kick_team = torch.where(m, torch.randint(0, 2, (self.n,), device=self.dev), self.kick_team)
        self.kickoff(m)

    def scatter(self, m):
        """Latihan situasi: pemain tersebar acak dan bola di kaki pemain acak, sering kali penyerang home
        di dekat gawang lawan. Tanpa ini, otak yang belum bisa apa-apa tidak pernah sampai ke depan gawang
        dan tidak pernah tahu bahwa gol itu ada. Hanya dipakai saat latihan, tidak saat ujian."""
        mm = m[:, None]
        span = torch.tensor([HALF_L - 2, HALF_W - 1.5], device=self.dev)
        p = (self.rand(10, 2) * 2 - 1) * span
        # Kiper tetap di gawangnya.
        home = torch.stack([self.dir * (-HALF_L + 1.2), torch.zeros_like(self.dir)], -1)
        p = torch.where(self.gk[:, None], home, p)
        who = torch.randint(1, 5, (self.n,), device=self.dev) + 5 * (self.rand() < 0.4).long()
        # Pembawa bola home: separuhnya mulai di sepertiga akhir lapangan.
        near = (who < 5) & (self.rand() < 0.5)
        spot = torch.stack([6 + self.rand() * 11, (self.rand() * 2 - 1) * 7], -1)
        p[self.i, who] = torch.where(near[:, None], spot, p[self.i, who])
        self.pos = torch.where(mm[..., None], p, self.pos)
        self.owner = torch.where(m, who, self.owner)
        self.touch = torch.where(m, who, self.touch)
        self.think = torch.where(mm, 0.1, self.think)
        self.stamina = torch.where(mm, 0.4 + 0.6 * self.rand(10), self.stamina)
        self.bpos = torch.where(mm, self.gather(self.pos, who), self.bpos)

    # ------------------------------------------------------------ otak aturan

    def to_norm(self, p):
        """Posisi bola (N,2) ke koordinat tiap pemain: 0 gawang sendiri .. 1 gawang lawan."""
        return (self.dir * p[:, :1] + HALF_L) / FIELD_L, self.dir * p[:, 1:] / HALF_W

    def rule_offball(self):
        """Tujuan & kecepatan semua pemain menurut otak aturan (tanpa bola)."""
        bx, by = self.to_norm(self.bpos)
        tac = self.tac[:, self.team]
        has = self.owner >= 0
        ours = has[:, None] & (self.team[self.owner.clamp_min(0)][:, None] == self.team)

        x = self.base[:, 0] + (bx - 0.5) * 0.55 + (tac[..., 0] - 0.5) * torch.where(self.slot == 4, 0.12, LINE_SHIFT)
        x = x + ours * torch.where((self.slot == 1) | (self.slot == 2), 0.06, 0.12)
        width = torch.where(ours, 0.55 + tac[..., 2] * 0.9, 0.8)
        y = self.base[:, 1] * width + by * 0.3
        x, y = x.clamp(0.08, 0.93), y.clamp(-0.9, 0.9)
        target = torch.stack([self.dir * (-HALF_L + x * FIELD_L), self.dir * y * HALF_W], -1)
        # Menggeser posisi cukup jogging; berlari kencang hanya jika posisinya masih jauh.
        speed = torch.where((target - self.pos).norm(dim=-1) > POSITION_FAR, P_SPEED * 0.8, P_SPEED * POSITION_JOG)

        # Penjagaan bek (markIntent di brain.ts): dua penyerang terdekat ke gawang dibagi ke dua bek.
        own_goal = torch.stack([-self.dir * HALF_L, torch.zeros_like(self.dir)], -1)
        for t in (0, 1):
            d1, g0 = t * 5 + 1, own_goal[t * 5]
            foes = self.pos[:, 6 - t * 5 : 10 - t * 5]
            near2 = (foes - g0).norm(dim=-1).topk(2, largest=False).indices
            threat = foes.gather(1, near2[..., None].expand(-1, -1, 2))
            gap = (self.pos[:, d1 : d1 + 2] - threat[:, :1]).norm(dim=-1)
            closest = torch.stack([gap[:, 0] <= gap[:, 1], gap[:, 1] < gap[:, 0]], -1)
            mark = torch.where(closest[..., None], threat[:, :1], threat[:, 1:])
            mx = (self.dir[d1] * mark[..., 0] + HALF_L) / FIELD_L
            active = (closest | ~ours[:, d1, None]) & (mx <= x[:, d1 : d1 + 2] - 0.02)
            target[:, d1 : d1 + 2] = torch.where(active[..., None], mark + norm(g0 - mark), target[:, d1 : d1 + 2])
            speed[:, d1 : d1 + 2] = torch.where(active, P_SPEED * 0.95, speed[:, d1 : d1 + 2])

        # Pengejar: pemain lapangan terdekat (dan kedua) ke bola.
        aim = (self.bpos + self.bvel * 0.35)[:, None]
        d = (self.pos - aim).norm(dim=-1) + (self.gk | (self.cd > 0)) * 1e6
        rank = d.view(self.n, 2, 5).argsort(-1).argsort(-1).view(self.n, 10)
        second = ((tac[..., 1] > 0.55) & (bx > 0.5)) | (bx < 0.33)
        chase = ~ours & (d < 1e5) & ((rank == 0) | ((rank == 1) & second))
        target = torch.where(chase[..., None], (self.bpos + self.bvel * 0.3)[:, None], target)
        speed = torch.where(chase, P_SPEED * (0.875 + (tac[..., 1] - 0.5) * PRESS_SLOPE), speed)

        # Kiper: di garis antara bola dan gawang, atau menyambar bola bebas di dekatnya.
        goal = torch.stack([-self.dir * HALF_L, torch.zeros_like(self.dir)], -1)
        spot = goal + norm(self.bpos[:, None] - goal) * 1.3
        spot = torch.stack([spot[..., 0], spot[..., 1].clamp(-GOAL_HALF - 0.3, GOAL_HALF + 0.3)], -1)
        grab = ~has[:, None] & (bx < BOX_DEPTH / FIELD_L + 0.02) & (self.bpos[:, 1:].abs() < 6.5)
        spot = torch.where(grab[..., None], (self.bpos + self.bvel * 0.15)[:, None], spot)
        # Lawan membawa bola di depan gawang: keluar dan persempit ruang tembaknya.
        rush = has[:, None] & ~ours & ((self.bpos[:, None] - goal).norm(dim=-1) < GK_RUSH)
        spot = torch.where(rush[..., None], self.bpos[:, None], spot)
        target = torch.where(self.gk[:, None], spot, target)
        speed = torch.where(self.gk, GK_SPEED, speed)
        return target, speed

    def rule_onball(self, o):
        """Keputusan pemegang bola menurut otak aturan: (jenis, arah, laju). Jenis: 0 bawa, 1 tembak, 2 umpan."""
        p = self.gather(self.pos, o)
        mates, opps = self.mates[o], self.opps[o]
        lead = self.gather(self.pos, mates) + self.gather(self.vel, mates) * 0.4
        op = self.gather(self.pos, opps)
        # Tim yang bermain langsung mengirim bola ke ruang di depan gelandang & penyerangnya, bukan ke kakinya.
        push = (self.tac[self.i, self.team[o], 3] - 0.5).clamp_min(0)[:, None] * 2 * THROUGH * (self.slot[mates] >= 3)
        ahead = (lead[..., 0] + self.dir[o][:, None] * push).clamp(-HALF_L + 4, HALF_L - 4)
        lead = torch.stack([torch.where(push > 0, ahead, lead[..., 0]), lead[..., 1]], -1)
        d = (lead - p[:, None]).norm(dim=-1)
        lane = seg_dist(op[:, None], p[:, None, None], lead[:, :, None]).amin(-1).clamp_max(3) / 3
        space = (op[:, None] - lead[:, :, None]).norm(dim=-1).amin(-1).clamp_max(4) / 4

        dr = self.dir[o]
        direct = self.tac[self.i, self.team[o], 3]
        keeper = self.gk[o]
        goal = torch.stack([dr * HALF_L, torch.zeros_like(dr)], -1)
        to_goal = (goal - p).norm(dim=-1)

        blockers = ((seg_dist(op, p[:, None], goal[:, None]) < 0.9) & ~self.gk[opps]).any(-1)
        chance = torch.where(blockers, 0.05, torch.where(to_goal < 6, 0.9, 0.575 + (direct - 0.5) * flat(SHOT_SLOPE)))
        shoot = ~keeper & (to_goal < 8 + direct * 6) & (p[:, 1].abs() < 8) & (self.rand() < chance)
        # Arahkan ke sudut yang jauh dari kiper.
        corner = torch.where(self.pos[self.i, 5 - 5 * self.team[o], 1] > 0, -1.0, 1.0)
        s_dir, s_speed = self.shot_vec(o, p, corner * (0.35 + self.rand() * 0.5) * GOAL_HALF)

        progress = dr[:, None] * (lead[..., 0] - p[:, :1]) / FIELD_L
        score = progress * (1 + direct[:, None] * 2) + lane * 0.7 + space * 0.5
        score = score - (lane < 0.25) * 1.0 - self.gk[mates] * 0.6 - (d > 16) * 0.3
        # Umpan kiper harus aman: jalurnya terbuka dan penerimanya tidak ditempel lawan.
        unsafe = keeper[:, None] & ((lane * 3 <= 1.5) | (space * 4 <= 2.5))
        score = torch.where((d < 3) | (d > 22) | unsafe, -1e9, score)
        best, k = score.max(-1)
        press = (op - p[:, None]).norm(dim=-1).amin(-1)
        want = keeper | ((best > 0.2) & (press < 2.2 + (0.5 - direct).clamp_min(0) * 2 * flat(ESCAPE))) | ((best > 0.75) & (self.rand() < 0.45 + direct * 0.2))
        do_pass = want & (best > -1e8)
        p_dir, p_speed = self.pass_vec(o, p, lead[self.i, k])

        # Kiper tanpa umpan bagus: buang jauh ke depan.
        spot = torch.stack([dr * (-HALF_L + 0.62 * FIELD_L), dr * (self.rand() * 1.2 - 0.6) * HALF_W], -1)
        clear = keeper & ~do_pass
        p_dir = torch.where(clear[:, None], norm(spot - p), p_dir)
        p_speed = torch.where(clear, PASS_MAX, p_speed)
        kind = torch.where(shoot, 1, torch.where(do_pass | clear, 2, 0))
        return kind, torch.where(shoot[:, None], s_dir, p_dir), torch.where(shoot, s_speed, p_speed)

    def shot_vec(self, o, p, aim_y):
        """Arah & laju tembakan ke titik aim_y di garis gawang, dengan kesalahan yang sama untuk semua otak."""
        sh = self.attr[self.i, o, 1]
        gx = self.dir[o] * HALF_L
        dist = torch.stack([gx - p[:, 0], -p[:, 1]], -1).norm(dim=-1)
        err = (self.rand() - 0.5) * (0.06 + dist * 0.012) * (1 - sh * 0.5)
        a = torch.atan2(aim_y - p[:, 1], gx - p[:, 0]) + err
        return torch.stack([a.cos(), a.sin()], -1), SHOT_SPEED * (1 + sh * 0.1) * (0.85 + self.rand() * 0.2)

    def pass_vec(self, o, p, lead):
        d = (lead - p).norm(dim=-1)
        err = (self.rand() - 0.5) * 0.08 * (1 - self.attr[self.i, o, 2] * 0.5)
        a = torch.atan2(lead[:, 1] - p[:, 1], lead[:, 0] - p[:, 0]) + err
        return torch.stack([a.cos(), a.sin()], -1), (PASS_MIN + d * 0.45).clamp(PASS_MIN, PASS_MAX)

    def rule_dribble(self, o):
        p = self.gather(self.pos, o)
        op = self.gather(self.pos, self.opps[o])
        goal = torch.stack([self.dir[o] * HALF_L, torch.zeros(self.n, device=self.dev)], -1)
        away = p[:, None] - op
        d = away.norm(dim=-1)
        push = (norm(away) * ((3.5 - d).clamp_min(0) / 3.5 * 1.4)[..., None]).sum(1)
        v = norm(goal - p) + push
        edge = (p[:, 1].abs() > HALF_W - 2.5) * p[:, 1].sign() * 0.8
        return p + norm(torch.stack([v[:, 0], v[:, 1] - edge], -1)) * 3

    # ---------------------------------------------------------------- langkah

    def do_kick(self, m, o, kind, direction, speed):
        """Tendang bola di laga m. Jenis 1 = tembakan, 2 = umpan."""
        p = self.gather(self.pos, o)
        self.facing[self.i, o] = torch.where(m, torch.atan2(direction[:, 1], direction[:, 0]), self.facing[self.i, o])
        self.cd[self.i, o] = torch.where(m, torch.where(kind == 1, SHOT_CD, KICK_CD), self.cd[self.i, o])
        self.bvel = torch.where(m[:, None], direction * speed[:, None], self.bvel)
        self.bpos = torch.where(m[:, None], p + direction * (P_RADIUS + B_RADIUS + 0.15), self.bpos)
        self.touch = torch.where(m, o, self.touch)
        self.owner = torch.where(m, -1, self.owner)
        shot = m & (kind == 1)
        tm = self.team[o]
        self.shot_t = torch.where(shot, self.t, self.shot_t)
        self.shot_team = torch.where(shot, tm, self.shot_team)
        passed = (m & (kind == 2))[:, None] & (self.team != tm[:, None])
        style, rival = self.tac[self.i, tm, 3], self.tac[self.i, 1 - tm]
        pressed = (0.5 - style).clamp_min(0) * 2 * (rival[:, 1] - 0.5).clamp_min(0) * 2 * flat(WRONGFOOT)
        near = passed & ~self.gk & ((self.pos - p[:, None]).norm(dim=-1) < 4)
        self.cd = torch.where(near, torch.maximum(self.cd, pressed[:, None]), self.cd)
        turned = (style - 0.5).clamp_min(0) * 2 * (rival[:, 0] - 0.5).clamp_min(0) * 2 * flat(BEHIND)
        backs = passed & ((self.slot == 1) | (self.slot == 2))
        self.cd = torch.where(backs, torch.maximum(self.cd, turned[:, None]), self.cd)
        self.stats["shots"][self.i, tm] += shot.float()
        self.stats["passes"][self.i, tm] += (m & (kind == 2)).float()

    def step(self, neural=None, move=None, kick=None):
        """Satu langkah fisika (1/60 detik).

        neural: mask (10,) atau (N, 10) pemain yang dikendalikan jaringan saraf. move (N,10) & kick (N,10): aksinya.
        kick hanya diberikan di langkah pertama tiap keputusan.
        Mengembalikan gol (N,): +1 untuk home, -1 untuk away, 0 tidak ada.
        """
        self.t = self.t + DT
        self.cd = (self.cd - DT).clamp_min(0)
        self.think = (self.think - DT).clamp_min(0)

        # Keputusan pemegang bola
        o = self.owner.clamp_min(0)
        ready = (self.owner >= 0) & (self.gather(self.think, o) <= 0)
        kind, direction, speed = self.rule_onball(o)
        rethink = ready
        if neural is not None:
            mine = neural[o] if neural.dim() == 1 else self.gather(neural, o)
            rethink = ready & ~mine
            if kick is None:
                ready = ready & ~mine
            else:
                a = self.gather(kick, o)
                p = self.gather(self.pos, o)
                sd, ss = self.shot_vec(o, p, self.aims[(a - 1).clamp(0, 2)] * GOAL_HALF * self.dir[o])
                r = self.mates[o, (a - 4).clamp(0, 3)]
                pd, ps = self.pass_vec(o, p, self.gather(self.pos, r) + self.gather(self.vel, r) * 0.4)
                nk = torch.where(a == 0, 0, torch.where(a < 4, 1, 2))
                kind = torch.where(mine, nk, kind)
                direction = torch.where(mine[:, None], torch.where((nk == 1)[:, None], sd, pd), direction)
                speed = torch.where(mine, torch.where(nk == 1, ss, ps), speed)
        # Otak aturan berpikir ulang tiap 0,25 detik; jaringan saraf sudah dibatasi FRAME_SKIP.
        self.think[self.i, o] = torch.where(rethink, 0.25, self.think[self.i, o])
        self.do_kick(ready & (kind > 0), o, kind, direction, speed)

        # Gerakan
        target, spd = self.rule_offball()
        own = torch.zeros(self.n, 10, dtype=torch.bool, device=self.dev)
        own[self.i, o] = self.owner >= 0
        target = torch.where(own[..., None], self.rule_dribble(o)[:, None], target)
        spd = torch.where(own, DRIBBLE_SPEED, spd)
        if neural is not None:
            go = self.dirs[move] * self.dir[None, :, None]
            nspd = self.move_speed[move]
            nspd = torch.where(own, nspd.clamp_max(DRIBBLE_SPEED), nspd)
            target = torch.where(neural[..., None], self.pos + go * 3, target)
            spd = torch.where(neural, nspd, spd)
        self.run(target, spd)
        self.separate()
        self.control()
        goal = self.ball_physics()

        holder = torch.where(self.owner >= 0, self.owner, self.touch)
        self.stats["poss"][self.i, self.team[holder.clamp_min(0)]] += DT * (holder >= 0)
        return goal

    def run(self, target, speed):
        vmax = speed * (1 + self.attr[..., 0] * 0.12) * (TIRED + (1 - TIRED) * self.stamina) * self.handicap[:, self.team]
        to = target - self.pos
        d = to.norm(dim=-1)
        # Sudah sampai: berdiri menunggu sampai tujuannya bergeser cukup jauh.
        # Kiper tidak ikut: geseran kecil mengikuti bola adalah pekerjaannya.
        self.hold = ~self.gk & torch.where(self.hold, d < RESUME_R, d < STOP_R)
        arrive = (2 * P_DECEL * 0.8 * (d - STOP_R * 0.5).clamp_min(0)).sqrt()
        # Kiper harus tepat di titiknya: melambat bertahap sampai tepat sampai (seperti aturan lama).
        keeper_v = vmax * (d / 1.5).clamp_max(1)
        want = norm(to) * torch.where(self.gk, keeper_v, torch.where(self.hold, 0.0, torch.minimum(vmax, arrive)))[..., None]
        # Jaga jarak dengan rekan setim.
        diff = self.pos[:, :, None] - self.pos[:, None]
        gap = diff.norm(dim=-1)
        near = self.mate_mask & (gap < 1.8) & (gap > 1e-6)
        want = want + (diff / gap.clamp_min(1e-6)[..., None] * ((1.8 - gap) * 3 * near)[..., None]).sum(2)
        # Searah lari: percepatan/pengereman; ke samping: cengkeraman belok. Jalan pelan dan kiper bebas.
        dv = want - self.vel
        v0 = self.vel.norm(dim=-1, keepdim=True)
        u = self.vel / v0.clamp_min(1e-9)
        along = (dv * u).sum(-1, keepdim=True)
        human = u * along.clamp(-P_DECEL * DT, P_ACCEL * DT) + limit(dv - u * along, P_TURN * DT)
        free = limit(dv, self.max_steer)
        keeper = limit(dv, GK_ACCEL * DT)
        change = torch.where(self.gk[..., None], keeper, torch.where(v0 < FREE_TURN, free, human))
        self.vel = limit(self.vel + change, vmax)
        p = self.pos + self.vel * DT
        self.pos = torch.stack(
            [p[..., 0].clamp(-HALF_L + P_RADIUS, HALF_L - P_RADIUS), p[..., 1].clamp(-HALF_W + P_RADIUS, HALF_W - P_RADIUS)], -1
        )
        v = self.vel.norm(dim=-1)
        self.facing = torch.where(v > 0.3, torch.atan2(self.vel[..., 1], self.vel[..., 0]), self.facing)
        drain = (v - SPRINT_AT).clamp_min(0) * DRAIN * (1 - self.attr[..., 3] * 0.35)
        change = torch.where(v > SPRINT_AT, -drain, torch.where(v < SPRINT_AT * 0.7, RECOVER, 0.0))
        self.stamina = torch.where(self.gk, self.stamina, (self.stamina + change * DT).clamp(0, 1))

    def separate(self):
        diff = self.pos[:, self.pi] - self.pos[:, self.pj]
        d = diff.norm(dim=-1)
        push = diff / d.clamp_min(1e-6)[..., None] * (((2 * P_RADIUS - d) / 2).clamp_min(0) * (d > 1e-6))[..., None]
        self.pos = self.pos.index_add(1, self.pi, push).index_add(1, self.pj, -push)

    def control(self):
        has = self.owner >= 0
        o = self.owner.clamp_min(0)
        d = (self.pos - self.bpos[:, None]).norm(dim=-1)
        # Rebut: lawan yang menempel.
        keep = self.attr[..., 4]
        reach = torch.where(self.gk, CONTROL_R + GK_REACH + keep * 0.2, torch.full_like(keep, CONTROL_R))
        near = has[:, None] & (self.team != self.team[o][:, None]) & (self.cd <= 0) & (d < reach)
        steal = near & (self.rand(10) < torch.where(self.gk, GK_STEAL, STEAL_RATE) * DT)
        got = steal.any(-1)
        thief = steal.float().argmax(-1)
        self.cd[self.i, o] = torch.where(got, 0.8, self.cd[self.i, o])
        self.think[self.i, thief] = torch.where(got, 0.3, self.think[self.i, thief])
        self.stats["steals"][self.i, self.team[thief]] += got.float()

        # Bola bebas: terdekat dalam jangkauan. Bola kencang bisa gagal dikontrol.
        can = ~has[:, None] & (self.cd <= 0) & (d <= reach)
        fast = (self.bvel.norm(dim=-1) > MAX_CONTROL)[:, None]
        miss = can & fast & (self.rand(10) > torch.where(self.gk, GK_CATCH + keep * 0.15, torch.full_like(keep, 0.12)))
        gk_miss = miss & self.gk
        hit = gk_miss.any(-1)
        self.cd = torch.where(gk_miss, 0.3, self.cd)
        deflect = torch.stack([self.bvel[:, 0] * 0.6, self.bvel[:, 1] + (self.rand() - 0.5) * 8], -1) * 0.7
        self.bvel = torch.where(hit[:, None], deflect, self.bvel)
        # Bola kencang membentur badan lawan: kehilangan tenaga dan memantul pelan.
        other = self.team != self.team[self.touch.clamp_min(0)][:, None]
        block = miss & ~self.gk & other & (d < BLOCK_R)
        blocked = block.any(-1) & ~hit
        self.cd = torch.where(block & blocked[:, None], 0.3, self.cd)
        dead = torch.stack([self.bvel[:, 0] * 0.25, self.bvel[:, 1] * 0.25 + (self.rand() - 0.5) * 6], -1)
        self.bvel = torch.where(blocked[:, None], dead, self.bvel)
        self.touch = torch.where(hit, gk_miss.float().argmax(-1), torch.where(blocked, block.float().argmax(-1), self.touch))

        can = can & ~miss & ~blocked[:, None]
        take = can.any(-1)
        best = torch.where(can, d, 1e9).argmin(-1)
        # Sentuhan pertama pemain lapangan: makin kencang bola, makin besar peluang terpantul terlalu jauh.
        spd = self.bvel.norm(dim=-1)
        skill = 1 - self.attr[self.i, best, 2] * 0.35
        chance = ((spd - TOUCH_EASY) / (MAX_CONTROL - TOUCH_EASY)).clamp(0, 1) * TOUCH_MISS * skill
        loose = take & ~self.gk[best] & (self.rand() < chance)
        bounce = self.bvel * 0.3 + (torch.stack([self.rand(), self.rand()], -1) - 0.5) * 3
        self.bvel = torch.where(loose[:, None], bounce, self.bvel)
        self.cd[self.i, best] = torch.where(loose, TOUCH_RECOVER, self.cd[self.i, best])
        self.touch = torch.where(loose, best, self.touch)
        take = take & ~loose
        saved = take & self.gk[best] & (self.t - self.shot_t <= 1.5) & (self.shot_team != self.team[best])
        self.stats["saves"][self.i, self.team[best]] += saved.float()
        self.think[self.i, best] = torch.where(take, 0.2 + self.rand() * 0.2, self.think[self.i, best])
        self.owner = torch.where(got, thief, torch.where(take, best, self.owner))
        self.touch = torch.where(got, thief, torch.where(take, best, self.touch))

    def ball_physics(self):
        has = self.owner >= 0
        o = self.owner.clamp_min(0)
        f = self.gather(self.facing, o)
        held = self.gather(self.pos, o) + torch.stack([f.cos(), f.sin()], -1) * (P_RADIUS + B_RADIUS + 0.05)
        self.bpos = torch.where(has[:, None], held, self.bpos + self.bvel * DT)
        self.bvel = torch.where(has[:, None], self.gather(self.vel, o), self.bvel * math.exp(-FRICTION * DT))
        x, y = self.bpos[:, 0], self.bpos[:, 1]
        goal = ~has & (x.abs() > HALF_L) & (y.abs() < GOAL_HALF)
        side = torch.where(goal, x.sign(), 0.0)
        self.stats["goals"][:, 0] += (side > 0).float()
        self.stats["goals"][:, 1] += (side < 0).float()

        wall_y = ~has & ~goal & (y.abs() > HALF_W - B_RADIUS)
        y2 = torch.where(wall_y, y.sign() * (HALF_W - B_RADIUS), y)
        wall_x = ~has & ~goal & (x.abs() > HALF_L - B_RADIUS) & (y2.abs() >= GOAL_HALF)
        x2 = torch.where(wall_x, x.sign() * (HALF_L - B_RADIUS), x)
        self.bpos = torch.stack([x2, y2], -1)
        self.bvel = self.bvel * torch.stack([torch.where(wall_x, -BOUNCE, 1.0), torch.where(wall_y, -BOUNCE, 1.0)], -1)
        # Sepak mula untuk tim yang kebobolan (jeda selebrasi dilewati saat latihan).
        self.kick_team = torch.where(goal, (side > 0).long(), self.kick_team)
        self.kickoff(goal)
        return side

    # -------------------------------------------------------------- pengamatan

    def observe(self, players):
        """Yang "dilihat" tiap pemain, dari sudut pandang timnya (selalu menyerang ke +x).

        players: daftar indeks pemain. Hasil: (N, len(players), OBS). Urutan fitur HARUS sama dengan
        src/sim/neural.ts (diuji oleh scripts/test-neural.ts).
        """
        idx = torch.as_tensor(players, device=self.dev)
        count = len(players)
        sg = self.dir[idx][None, :, None]
        sg4 = sg[..., None]
        scale = torch.tensor([HALF_L, HALF_W], device=self.dev)
        me, mv = self.pos[:, idx], self.vel[:, idx]
        ball = self.bpos[:, None]
        is_owner = self.owner[:, None] == idx
        has = (self.owner >= 0)[:, None]
        ours = has & (self.team[self.owner.clamp_min(0)][:, None] == self.team[idx])

        mates = self.mates[idx]
        mp, mvel = self.pos[:, mates], self.vel[:, mates]
        opps = self.opps[idx]
        op, ov = self.pos[:, opps], self.vel[:, opps]
        # Kiper lawan selalu di urutan pertama; empat lainnya diurutkan dari yang terdekat.
        od = (op - me[:, :, None]).norm(dim=-1)
        first = torch.zeros(self.n, count, 1, dtype=torch.long, device=self.dev)
        order = torch.cat([first, od[..., 1:].argsort(-1) + 1], -1)[..., None].expand(-1, -1, -1, 2)
        op, ov = op.gather(2, order), ov.gather(2, order)

        lead = mp + mvel * 0.4
        lane = seg_dist(op[:, :, None], me[:, :, None, None], lead[:, :, :, None]).amin(-1).clamp_max(3) / 3
        space = (op[:, :, None] - lead[:, :, :, None]).norm(dim=-1).amin(-1).clamp_max(4) / 4
        goal = torch.stack([self.dir[idx] * HALF_L, torch.zeros(count, device=self.dev)], -1)[None]
        block = seg_dist(op[:, :, 1:], me[:, :, None], goal[:, :, None]).amin(-1).clamp_max(2) / 2
        to_goal = goal - me
        slot = torch.nn.functional.one_hot(self.slot[idx] - 1, 4).float().expand(self.n, -1, -1)
        flags = torch.stack([is_owner, is_owner & (self.think[:, idx] <= 0), ours, has & ~ours], -1).float()
        return torch.cat(
            [
                slot,
                me * sg / scale,
                mv * sg / P_SPEED,
                self.stamina[:, idx, None],
                self.attr[:, idx, :3],
                flags,
                ball * sg / scale,
                (ball - me) * sg / 10,
                self.bvel[:, None] * sg / 10,
                to_goal * sg / HALF_L,
                to_goal.norm(dim=-1, keepdim=True) / HALF_L,
                block[..., None],
                ((mp - me[:, :, None]) * sg4 / 10).flatten(2),
                (mvel * sg4 / P_SPEED).flatten(2),
                lane,
                space,
                ((op - me[:, :, None]) * sg4 / 10).flatten(2),
                (ov * sg4 / P_SPEED).flatten(2),
            ],
            -1,
        )
