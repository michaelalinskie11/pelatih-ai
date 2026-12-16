// Ukur seberapa "manusiawi" gerakan pemain di mesin laga: belokan, rem mendadak, getar arah, gerombol.
// Pakai: npx tsx scripts/measure-motion.ts [jumlah-laga]
import { DT } from "../src/sim/constants";
import { createMatch, step } from "../src/sim/match";

const GAMES = Number(process.argv[2] ?? 6);
const angle = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

let samples = 0, still = 0, walk = 0, jog = 0, sprint = 0;
let snapTurns = 0, hardAccel = 0, reversals = 0, jitter = 0;
let crowd = 0, crowd4 = 0, frames = 0;
let maxAccel = 0;
const accelHist = [0, 0, 0, 0, 0]; // <3, 3-6, 6-10, 10-14, >14 m/s²

for (let g = 0; g < GAMES; g++) {
  const s = createMatch(1000 + g * 77, { duration: 120 });
  const hist = new Map<string, { vel: { x: number; y: number }[]; facing: number[]; flips: number[] }>();
  for (let k = 0; k < 120 * 60 * 1.2 && s.phase !== "fulltime"; k++) {
    const before = s.players.map((p) => ({ id: p.id, vel: { ...p.vel }, facing: p.facing }));
    step(s);
    if (s.phase !== "play") continue;
    frames++;
    let near = 0;
    for (const p of s.players) if (Math.hypot(p.pos.x - s.ball.pos.x, p.pos.y - s.ball.pos.y) < 3) near++;
    crowd += near;
    if (near >= 4) crowd4++;
    for (const p of s.players) {
      if (p.role === "GK") continue;
      const b = before.find((x) => x.id === p.id)!;
      const sp = Math.hypot(p.vel.x, p.vel.y);
      samples++;
      if (sp < 0.3) still++; else if (sp < 2) walk++; else if (sp < 4.5) jog++; else sprint++;
      const acc = Math.hypot(p.vel.x - b.vel.x, p.vel.y - b.vel.y) / DT;
      maxAccel = Math.max(maxAccel, acc);
      accelHist[acc < 3 ? 0 : acc < 6 ? 1 : acc < 10 ? 2 : acc < 14 ? 3 : 4]++;
      if (acc > 8) hardAccel++;
      // Badan berputar lebih dari 720 derajat per detik sambil berlari.
      if (sp > 2 && angle(p.facing, b.facing) / DT > (720 * Math.PI) / 180) snapTurns++;
      const h = hist.get(p.id) ?? { vel: [], facing: [], flips: [] };
      h.vel.push({ ...p.vel });
      if (h.vel.length > 30) h.vel.shift();
      // Berbalik arah > 120 derajat dalam 0,5 detik, kecepatan > 3 m/s sebelum dan sesudahnya.
      const old = h.vel[0];
      const so = Math.hypot(old.x, old.y);
      if (h.vel.length === 30 && so > 3 && sp > 3 && angle(Math.atan2(old.y, old.x), Math.atan2(p.vel.y, p.vel.x)) > (120 * Math.PI) / 180) {
        reversals++;
        h.vel.length = 0;
      }
      // Getar: arah gerak berganti kiri-kanan lebih dari 4 kali dalam 1 detik.
      const prevDir = Math.atan2(b.vel.y, b.vel.x), nowDir = Math.atan2(p.vel.y, p.vel.x);
      const turn = Math.atan2(Math.sin(nowDir - prevDir), Math.cos(nowDir - prevDir));
      if (sp > 1 && Math.abs(turn) > 0.05) {
        const sign = Math.sign(turn);
        if (h.flips.length && Math.sign(h.flips[h.flips.length - 1]) !== sign) h.flips.push(sign * s.t);
        else if (!h.flips.length) h.flips.push(sign * s.t);
        h.flips = h.flips.filter((t) => s.t - Math.abs(t) < 1);
        if (h.flips.length > 4) { jitter++; h.flips = []; }
      }
      hist.set(p.id, h);
    }
  }
}
const minutes = samples / 60 / 60; // menit-pemain
const pct = (n: number) => `${((100 * n) / samples).toFixed(1)}%`;
console.log(`${GAMES} laga, ${minutes.toFixed(1)} menit-pemain lapangan (saat bola hidup)\n`);
console.log(`Kecepatan  diam ${pct(still)} | jalan ${pct(walk)} | jogging ${pct(jog)} | sprint ${pct(sprint)}`);
console.log(`Percepatan per langkah: <3 ${pct(accelHist[0])} | 3-6 ${pct(accelHist[1])} | 6-10 ${pct(accelHist[2])} | 10-14 ${pct(accelHist[3])} | >14 ${pct(accelHist[4])}  (maks ${maxAccel.toFixed(0)} m/s²)`);
console.log(`Badan berputar >720°/detik saat berlari: ${(snapTurns / minutes).toFixed(1)} kali per menit-pemain`);
console.log(`Berbalik arah >120° dalam 0,5 dtk tanpa melambat (>3 m/s): ${(reversals / minutes).toFixed(1)} kali per menit-pemain`);
console.log(`Getar arah (kiri-kanan >4 kali/dtk): ${(jitter / minutes).toFixed(1)} kali per menit-pemain`);
console.log(`Rata-rata pemain dalam 3 m dari bola: ${(crowd / frames).toFixed(2)} | 4+ pemain bergerombol: ${((100 * crowd4) / frames).toFixed(1)}% waktu`);
