// Uji derby online tanpa jaringan: dua simulasi dalam satu proses, pesan diantar dengan
// latensi acak, laju bingkai kedua "browser" berbeda. Hasil akhir keduanya harus sama persis.
import { SimView } from "../src/components/match/simView";
import { type PenaltyMsg, PenaltyStage } from "../src/components/match/penaltyStage";
import { createMatch } from "../src/sim/match";
import {
  type Command,
  Lockstep,
  packState,
  stateHash,
  type Wire,
} from "../src/online/lockstep";
import { BALANCED } from "../src/coach/tactics";
import type { Tactics } from "../src/sim/types";

let failed = 0;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "✅" : "❌"} ${label}`);
  if (!ok) failed++;
};

function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Peer {
  view: SimView;
  lock: Lockstep;
  inbox: { at: number; w: Wire }[];
  applied: Command[];
}

function run(opts: {
  seed: number;
  latency: [number, number];
  corruptAt?: number;
  label: string;
}) {
  const rnd = mulberry(opts.seed);
  let now = 0;
  const duration = 120;
  const make = (role: "host" | "guest", other: () => Peer): Peer => {
    const view = new SimView(opts.seed, { duration });
    const peer: Peer = {
      view,
      lock: null as unknown as Lockstep,
      inbox: [],
      applied: [],
    };
    peer.lock = new Lockstep(
      role,
      // Pesan JSON lewat "kabel": diserialisasi seperti di data channel sungguhan, tiba berurutan.
      (w) => {
        const o = other();
        const last = o.inbox.at(-1)?.at ?? 0;
        const delay =
          opts.latency[0] + rnd() * (opts.latency[1] - opts.latency[0]);
        o.inbox.push({
          at: Math.max(last, now + delay),
          w: JSON.parse(JSON.stringify(w)),
        });
      },
      (c) => {
        peer.applied.push(c);
        if (c.op === "taktik") view.setTactics(c.team, c.tactics);
        else if (c.op === "timeout") view.callTimeout(c.team);
        else if (c.op === "timeout-selesai") view.endTimeout();
        else if (c.op === "ganti") {
          view.substitute(c.out, {
            number: 20,
            name: "Cadangan",
            role: "FW",
            attrs: {
              pace: 80,
              shooting: 75,
              passing: 70,
              stamina: 90,
              keeping: 20,
            },
            foot: "kanan",
          } as never);
          view.setStamina(`${c.team}-20`, c.stamina);
        }
      },
      (state, tick) => view.load(state, tick),
      () => stateHash(view.state),
      () => packState(view.state),
    );
    view.lock = peer.lock;
    return peer;
  };
  const peers = {} as { host: Peer; guest: Peer };
  peers.host = make("host", () => peers.guest);
  peers.guest = make("guest", () => peers.host);
  const { host, guest } = peers;

  const attack: Tactics = { ...BALANCED, pressing: 0.9, defensiveLine: 0.8 };
  const careful: Tactics = { ...BALANCED, pressing: 0.2, directness: 0.2 };
  // Rencana perintah dari kedua pelatih, pada waktu nyata yang berbeda-beda.
  const plan: { t: number; who: "host" | "guest"; c: Command }[] = [
    { t: 8, who: "host", c: { op: "taktik", team: "home", tactics: attack } },
    {
      t: 13,
      who: "guest",
      c: { op: "taktik", team: "away", tactics: careful },
    },
    { t: 30, who: "guest", c: { op: "timeout", team: "away" } },
    { t: 36, who: "guest", c: { op: "timeout-selesai" } },
    {
      t: 36.2,
      who: "guest",
      c: { op: "taktik", team: "away", tactics: attack },
    },
    {
      t: 52,
      who: "host",
      c: { op: "ganti", team: "home", out: "home-9", in: "x", stamina: 0.8 },
    },
    { t: 70, who: "host", c: { op: "taktik", team: "home", tactics: careful } },
  ];
  let corrupted = false;
  // Tuan rumah 60 fps, tamu 37 fps dengan sesekali tersendat.
  const hostDt = 1 / 60;
  let nextGuest = 0;
  for (let step = 0; step < 60 * 400; step++) {
    now = step * hostDt;
    while (plan.length && plan[0].t <= now) {
      const p = plan.shift()!;
      (p.who === "host" ? host : guest).lock.command(p.c);
    }
    for (const peer of [host, guest]) {
      while (peer.inbox.length && peer.inbox[0].at <= now)
        peer.lock.receive(peer.inbox.shift()!.w);
    }
    host.view.advance(hostDt, 1);
    if (now >= nextGuest) {
      const dt = 1 / 37 + (rnd() < 0.02 ? 0.09 : 0);
      guest.view.advance(dt, 1);
      nextGuest = now + dt;
    }
    if (opts.corruptAt && !corrupted && guest.view.state.t > opts.corruptAt) {
      corrupted = true;
      guest.view.state.ball.pos.x += 3;
      guest.view.state.rng ^= 12345;
    }
    if (
      host.view.state.phase === "fulltime" &&
      guest.view.state.phase === "fulltime"
    )
      break;
  }
  const [h, g] = [host.view.state, guest.view.state];
  console.log(
    `  ${opts.label}: skor ${h.stats.home.goals}-${h.stats.away.goals} / ${g.stats.home.goals}-${g.stats.away.goals}, langkah ${host.view.tick} / ${guest.view.tick}, salin ulang ${guest.lock.resyncs}`,
  );
  return {
    host,
    guest,
    same:
      stateHash(h) === stateHash(g) &&
      h.phase === "fulltime" &&
      g.phase === "fulltime",
  };
}

const a = run({ seed: 11, latency: [0.03, 0.12], label: "jaringan biasa" });
check(a.same, "laga berakhir sama persis di kedua browser");
check(
  a.host.applied.length === 7 && a.guest.applied.length === 7,
  "semua perintah kedua pelatih berlaku di kedua sisi",
);
check(
  JSON.stringify(a.host.view.state.tactics) ===
    JSON.stringify(a.guest.view.state.tactics),
  "taktik akhir kedua tim sama",
);
check(a.guest.lock.resyncs === 0, "tanpa gangguan, tidak perlu salin ulang");
check(
  a.host.view.timeoutsLeft.away === 0 && a.guest.view.timeoutsLeft.away === 0,
  "time-out tamu tercatat di kedua sisi",
);

const b = run({ seed: 23, latency: [0.25, 0.6], label: "jaringan lambat" });
check(b.same, "jaringan lambat (250-600 ms) tetap sinkron");

const c = run({
  seed: 5,
  latency: [0.03, 0.1],
  corruptAt: 40,
  label: "kondisi dirusak",
});
check(c.guest.lock.resyncs >= 1, "perbedaan terdeteksi lewat sidik jari");
check(c.same, "setelah disalin ulang, hasil akhir kembali sama");

// ---------------- Adu penalti derby ----------------
// Tuan rumah menghitung hasil; tamu mengirim bidikan dan lompatannya. Pesan diantar dengan jeda.
{
  const state = createMatch(9, { duration: 60 });
  const queue: { at: number; to: "host" | "guest"; m: PenaltyMsg }[] = [];
  let now = 0;
  const host: PenaltyStage = new PenaltyStage(state, Math.random, "home", "host", (m) => queue.push({ at: now + 0.12, to: "guest", m }));
  const guest: PenaltyStage = new PenaltyStage(state, Math.random, "away", "guest", (m) => queue.push({ at: now + 0.12, to: "host", m }));
  const rnd = mulberry(4);
  const zones = ["kiri", "tengah", "kanan"] as const;
  for (let step = 0; step < 60 * 120 && (host.phase !== "selesai" || guest.phase !== "selesai"); step++) {
    now = step / 60;
    while (queue.length && queue[0].at <= now) {
      const q = queue.shift()!;
      (q.to === "host" ? host : guest).receive(q.m);
    }
    for (const [stage, me] of [[host, "home"], [guest, "away"]] as const) {
      const v = stage.view();
      if (v.phase === "bidik" && v.you === "tendang" && rnd() < 0.05) stage.shoot({ u: rnd() * 1.6 - 0.8, v: rnd() * 0.8 + 0.1 }, 0.55 + rnd() * 0.35);
      if ((v.phase === "bidik" || v.phase === "lari") && v.you === "jaga" && rnd() < 0.04) stage.chooseDive(zones[Math.floor(rnd() * 3)]);
      void me;
    }
    host.advance(1 / 60);
    guest.advance(1 / 60);
  }
  const sig = (s: PenaltyStage) => JSON.stringify(s.shootout.kicks.map((k) => [k.team, k.outcome, k.dive]));
  console.log(`  adu penalti: ${host.shootout.kicks.length} tendangan, pemenang ${host.view().winner} / ${guest.view().winner}`);
  check(host.phase === "selesai" && guest.phase === "selesai", "adu penalti derby selesai di kedua layar");
  check(sig(host) === sig(guest) && host.view().winner === guest.view().winner, "hasil tiap tendangan dan pemenangnya sama di kedua layar");
  check(host.shootout.kicks.some((k) => k.team === "away"), "tamu ikut menendang");
}

if (failed) {
  console.log(`\n${failed} tes gagal`);
  process.exit(1);
}
console.log("\nSemua tes derby lulus");
