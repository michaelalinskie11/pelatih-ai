// Tes gerak pemain: menjaga perbaikan "gerak manusiawi" agar tidak rusak diam-diam.
// Bug kiper yang diam (lihat README, masalah ke-6) lolos semua tes lama dan baru ketahuan karena
// otak RL mengeksploitasinya. Tes terakhir di bawah akan menangkapnya.
import { GOAL_HALF, HALF_LENGTH, KEEPER_RUSH_DISTANCE } from "../src/sim/constants";
import { createMatch, step } from "../src/sim/match";

/**
 * Jarak rata-rata maksimum (m) kiper dari titik idealnya saat lawan bersiap menembak.
 * Kode yang benar sekitar 0,30; dengan bug kiper diam sekitar 0,58.
 */
const KEEPER_ERROR = 0.42;

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};
const angle = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

let samples = 0, still = 0, sprint = 0, reversals = 0, jitter = 0, heavyTouches = 0;
const keeperShift: number[] = [];
for (let g = 0; g < 4; g++) {
  const s = createMatch(2000 + g * 31, { duration: 120 });
  const hist = new Map<string, { vel: { x: number; y: number }[]; flips: number[] }>();
  const keeperY: number[] = [];
  for (let k = 0; k < 120 * 72 && s.phase !== "fulltime"; k++) {
    const before = new Map(s.players.map((p) => [p.id, { ...p.vel }]));
    const cooldown = new Map(s.players.map((p) => [p.id, p.cooldown]));
    const [wasFree, touch] = [!s.ball.owner, s.ball.lastTouch];
    step(s);
    // Sentuhan pertama terlalu keras: bola tetap bebas, disentuh pemain lapangan baru yang lalu harus menunggu.
    if (wasFree && !s.ball.owner && s.ball.lastTouch !== touch) {
      const p = s.players.find((x) => x.id === s.ball.lastTouch);
      if (p && p.role !== "GK" && p.cooldown > cooldown.get(p.id)! + 0.2) heavyTouches++;
    }
    if (s.phase !== "play") continue;
    const gk = s.players.find((p) => p.team === "home" && p.role === "GK")!;
    // Lawan membawa bola dalam jarak tembak (di luar jarak kiper keluar menyambar): kiper seharusnya
    // berdiri di titik idealnya, di garis antara bola dan tengah gawang (sama seperti otak aturan).
    const owner = s.players.find((o) => o.id === s.ball.owner);
    const goal = { x: -HALF_LENGTH, y: 0 };
    const far = Math.hypot(s.ball.pos.x - goal.x, s.ball.pos.y - goal.y);
    if (owner && owner.team === "away" && far > KEEPER_RUSH_DISTANCE + 0.5 && far < 14) {
      const spot = { x: goal.x + ((s.ball.pos.x - goal.x) / far) * 1.3, y: Math.max(-GOAL_HALF - 0.3, Math.min(GOAL_HALF + 0.3, (s.ball.pos.y / far) * 1.3)) };
      keeperY.push(Math.hypot(gk.pos.x - spot.x, gk.pos.y - spot.y));
    }
    for (const p of s.players) {
      if (p.role === "GK") continue;
      const b = before.get(p.id)!;
      const sp = Math.hypot(p.vel.x, p.vel.y);
      samples++;
      if (sp < 0.3) still++;
      if (sp > 4.5) sprint++;
      const h = hist.get(p.id) ?? { vel: [], flips: [] };
      h.vel.push({ ...p.vel });
      if (h.vel.length > 30) h.vel.shift();
      const old = h.vel[0];
      if (h.vel.length === 30 && Math.hypot(old.x, old.y) > 3 && sp > 3 && angle(Math.atan2(old.y, old.x), Math.atan2(p.vel.y, p.vel.x)) > (2 * Math.PI) / 3) {
        reversals++;
        h.vel.length = 0;
      }
      const turn = Math.atan2(Math.sin(Math.atan2(p.vel.y, p.vel.x) - Math.atan2(b.y, b.x)), Math.cos(Math.atan2(p.vel.y, p.vel.x) - Math.atan2(b.y, b.x)));
      if (sp > 1 && Math.abs(turn) > 0.05) {
        if (!h.flips.length || Math.sign(h.flips[h.flips.length - 1]) !== Math.sign(turn)) h.flips.push(Math.sign(turn) * (s.t + 1));
        h.flips = h.flips.filter((t) => s.t + 1 - Math.abs(t) < 1);
        if (h.flips.length > 4) {
          jitter++;
          h.flips = [];
        }
      }
      hist.set(p.id, h);
    }
  }
  // Rata-rata jarak kiper dari titik idealnya.
  keeperShift.push(keeperY.reduce((a, b) => a + b, 0) / (keeperY.length || 1));
}
const perMinute = (n: number) => n / (samples / 3600);
const pct = (n: number) => (100 * n) / samples;
console.log(`  berbalik tanpa mengerem ${perMinute(reversals).toFixed(1)}/menit, getar ${perMinute(jitter).toFixed(1)}/menit, diam ${pct(still).toFixed(1)}%, sprint ${pct(sprint).toFixed(1)}%, jarak kiper dari posisi ideal ${keeperShift.map((x) => x.toFixed(2)).join(" / ")} m`);
check(perMinute(reversals) < 2, "pemain mengerem sebelum berbalik arah (dulu 10 kali per menit)");
check(perMinute(jitter) < 4, "pemain tidak bergoyang zig-zag (sempat 15 kali per menit)");
check(pct(still) > 5, "pemain kadang berdiri menunggu, tidak terus bergerak");
check(pct(sprint) < 20, "pemain tidak terus sprint (dulu 28% waktu)");
check(heavyTouches / 4 > 1 && heavyTouches / 4 < 10, `bola kencang kadang gagal dikontrol sempurna (${(heavyTouches / 4).toFixed(1)} sentuhan terlalu keras per laga)`);
check(keeperShift.reduce((a, b) => a + b, 0) / keeperShift.length < KEEPER_ERROR, "kiper menjaga posisi idealnya saat lawan dalam jarak tembak (bug kiper diam: 96% gol RL ke satu pojok)");

if (failed) {
  console.log(`\n${failed} tes gagal`);
  process.exit(1);
}
console.log("\nSemua tes gerak lulus");
