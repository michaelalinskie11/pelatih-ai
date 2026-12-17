// Time-out futsal: asisten membaca jalannya laga lalu menawarkan tiga rencana, masing-masing dengan
// panah untuk papan taktik hologram. Murni kode (tanpa AI), jadi selalu benar terhadap datanya.
// Arah: tuan rumah bertahan di x < 0 dan menyerang ke +x. Sayap kiri tuan rumah = y < 0.

import type { Tactics } from "@/sim/types";
import { OPPONENT_STYLES, SELF_TAUGHT } from "./tactics";

export type Lane = "kiri" | "tengah" | "kanan";

/** Catatan laga yang dikumpulkan SimView. Posisi dalam koordinat simulasi. */
export interface TimeoutInput {
  t: number;
  duration: number;
  score: { us: number; them: number };
  tactics: Tactics;
  opponentStyle: string;
  /** Tembakan lawan dan tembakan kita, beserta posisinya. */
  shotsAgainst: { x: number; y: number }[];
  shotsFor: { x: number; y: number }[];
  /** Detik lawan membawa bola di separuh lapangan kita, per jalur. */
  dangerTime: Record<Lane, number>;
  possession: { us: number; them: number };
  steals: { us: number; them: number };
  /** Pemain kita yang sedang bermain. */
  players: { id: string; name: string; number: number; role: string; stamina: number; x: number; y: number }[];
}

export interface Arrow {
  from: { x: number; y: number };
  to: { x: number; y: number };
  kind: "lari" | "bola";
}

export interface Plan {
  id: string;
  title: string;
  /** Satu kalimat: apa yang berubah dan kenapa. */
  why: string;
  tactics: Tactics;
  arrows: Arrow[];
  /** Instruksi yang diteriakkan pelatih saat rencana ini dipilih. */
  shout: string;
  /** Pemain yang sebaiknya diganti, jika ada. */
  sub?: string;
}

export interface Finding {
  text: string;
  /** Daerah yang disorot di papan: jalur bahaya di separuh lapangan kita. */
  lane?: Lane;
  tone: "bahaya" | "baik" | "netral";
}

export interface TimeoutAdvice {
  findings: Finding[];
  plans: Plan[];
}

/** Penangkal tiap gaya lawan, dari rl/tactics.py (81 kombinasi x 250 laga per gaya), diukur ulang setelah gerak pemain dibuat manusiawi. */
const COUNTER: Record<string, Tactics> = {
  gegenpress: { defensiveLine: 0.5, pressing: 0.15, width: 0.5, directness: 0.15 },
  "parkir-bus": { defensiveLine: 0.15, pressing: 0.15, width: 0.5, directness: 0.85 },
  "tiki-taka": { defensiveLine: 0.85, pressing: 0.15, width: 0.15, directness: 0.5 },
  "serangan-balik": { defensiveLine: 0.85, pressing: 0.85, width: 0.15, directness: 0.5 },
  [SELF_TAUGHT.id]: { defensiveLine: 0.85, pressing: 0.85, width: 0.5, directness: 0.85 },
};

export const LANE_Y: Record<Lane, number> = { kiri: -6.5, tengah: 0, kanan: 6.5 };
export const laneOf = (y: number): Lane => (y < -3.2 ? "kiri" : y > 3.2 ? "kanan" : "tengah");

const pct = (a: number, b: number) => Math.round((a / Math.max(1, a + b)) * 100);
const styleName = (id: string) => [...OPPONENT_STYLES, SELF_TAUGHT].find((s) => s.id === id)?.name ?? "lawan";

export function adviseTimeout(d: TimeoutInput): TimeoutAdvice {
  const findings: Finding[] = [];
  const outfield = d.players.filter((p) => p.role !== "GK");
  const left = d.duration - d.t;
  const diff = d.score.us - d.score.them;

  // 1) Dari mana bahaya datang.
  const total = d.dangerTime.kiri + d.dangerTime.tengah + d.dangerTime.kanan;
  const worst = (Object.keys(d.dangerTime) as Lane[]).sort((a, b) => d.dangerTime[b] - d.dangerTime[a])[0];
  const share = total > 0 ? d.dangerTime[worst] / total : 0;
  const shotsWorst = d.shotsAgainst.filter((s) => laneOf(s.y) === worst).length;
  if (total > 4 && share > 0.42) {
    findings.push({ lane: worst, tone: "bahaya", text: worst === "tengah" ? `Lawan paling sering masuk lewat tengah (${Math.round(share * 100)}% serangan berbahaya${shotsWorst ? `, ${shotsWorst} tembakan` : ""}).` : `Sayap ${worst} kita bocor: ${Math.round(share * 100)}% serangan berbahaya lawan datang dari sana${shotsWorst ? `, ${shotsWorst} jadi tembakan` : ""}.` });
  }
  // 2) Penguasaan dan rebutan.
  const own = pct(d.possession.us, d.possession.them);
  if (own <= 42) findings.push({ tone: "bahaya", text: `Kita hanya menguasai bola ${own}%. Lawan lebih sering memegang permainan.` });
  else if (own >= 58) findings.push({ tone: "baik", text: d.shotsFor.length ? `Kita menguasai bola ${own}%, tetapi baru ${d.shotsFor.length} tembakan. Perlu lebih berani ke depan.` : `Kita menguasai bola ${own}%, tetapi belum menembak sekali pun. Perlu lebih berani ke depan.` });
  if (d.steals.them > d.steals.us + 3) findings.push({ tone: "bahaya", text: `Bola kita direbut ${d.steals.them} kali, kita hanya merebut ${d.steals.us}.` });
  // 3) Stamina.
  const tired = [...outfield].sort((a, b) => a.stamina - b.stamina)[0];
  if (tired && tired.stamina < 0.5) findings.push({ tone: "bahaya", text: `${tired.name} kehabisan napas (stamina ${Math.round(tired.stamina * 100)}%).` });
  // 4) Skor dan waktu.
  const minutes = Math.max(0, Math.round(left / 60));
  findings.push({ tone: diff < 0 ? "bahaya" : diff > 0 ? "baik" : "netral", text: diff < 0 ? `Tertinggal ${-diff} gol, sisa ${minutes > 0 ? `${minutes} menit` : "kurang dari semenit"}.` : diff > 0 ? `Unggul ${diff} gol. Jangan sampai kebobolan di menit akhir.` : `Masih imbang ${d.score.us}-${d.score.them}.` });

  // ---------------- Rencana ----------------
  const plans: Plan[] = [];
  const keepers = (t: Partial<Tactics>): Tactics => ({ ...d.tactics, ...t });
  const forward = (dx: number) => outfield.map((p): Arrow => ({ from: p, to: { x: Math.max(-17, Math.min(17, p.x + dx)), y: p.y * 0.85 }, kind: "lari" }));

  // A. Tambal sisi yang bocor.
  if (findings[0]?.lane) {
    const lane = findings[0].lane;
    const y = LANE_Y[lane];
    const guards = outfield.filter((p) => p.role === "DEF" || p.role === "MID").slice(0, 2);
    plans.push({
      id: "tambal",
      title: lane === "tengah" ? "Tutup jalur tengah" : `Tutup sayap ${lane}`,
      why: "Formasi dirapatkan dan garis diturunkan sedikit, dua pemain menjaga jalur tempat lawan paling sering masuk.",
      tactics: keepers({ width: 0.15, defensiveLine: Math.max(0.3, d.tactics.defensiveLine - 0.2), pressing: Math.max(0.3, d.tactics.pressing - 0.1) }),
      arrows: guards.map((p, i): Arrow => ({ from: p, to: { x: -10 + i * 3.5, y: y * (0.75 - i * 0.15) }, kind: "lari" })),
      shout: "Rapat! Tutup sisi itu!",
    });
  }

  // B. Menurut keadaan skor.
  if (diff < 0 || (diff === 0 && left < d.duration * 0.5)) {
    plans.push({
      id: "serbu",
      title: diff < 0 ? "Serbu habis-habisan" : "Cari gol kemenangan",
      why: "Semua naik: garis tinggi, pressing agresif, bola langsung ke depan. Berisiko, tetapi waktunya tinggal sedikit.",
      tactics: keepers({ defensiveLine: 0.85, pressing: 0.92, directness: 0.85 }),
      arrows: [...forward(6), ...outfield.filter((p) => p.role === "FWD").map((p): Arrow => ({ from: p, to: { x: 16, y: 0 }, kind: "bola" }))],
      shout: "Serang! Tekan terus!",
    });
  } else if (diff === 0) {
    plans.push({
      id: "tekan",
      title: "Rebut bola di depan",
      why: "Garis dan pressing dinaikkan agar bola direbut di separuh lapangan lawan, sebelum mereka sempat membangun serangan.",
      tactics: keepers({ defensiveLine: 0.72, pressing: 0.85 }),
      arrows: forward(5),
      shout: "Tekan habis-habisan, rebut bola secepatnya!",
    });
  } else {
    plans.push({
      id: "amankan",
      title: "Amankan keunggulan",
      why: "Turun bertahan, jangan buang tenaga untuk pressing, dan kuasai bola dengan umpan pendek yang sabar.",
      tactics: keepers({ defensiveLine: 0.15, pressing: 0.3, directness: 0.15 }),
      arrows: forward(-5),
      shout: "Amankan hasil, bertahan rapat",
    });
  }

  // C. Resep dari data simulasi untuk gaya lawan ini.
  const counter = COUNTER[d.opponentStyle];
  if (counter) {
    const up = counter.defensiveLine > 0.6;
    plans.push({
      id: "resep",
      title: `Resep melawan ${styleName(d.opponentStyle)}`,
      why: "Kombinasi taktik terbaik melawan gaya ini, hasil ribuan laga simulasi di GPU.",
      tactics: counter,
      arrows: forward(up ? 4 : counter.defensiveLine < 0.3 ? -4 : 1),
      shout: counter.pressing > 0.6 ? "Tekan! Rebut bolanya!" : counter.directness > 0.6 ? "Main langsung ke depan!" : "Main sabar, kuasai bola",
    });
  }

  // D. Pemain segar, jika ada yang kelelahan.
  if (tired && tired.stamina < 0.55 && plans.length < 3) {
    plans.push({
      id: "segarkan",
      title: `Ganti ${tired.name}`,
      why: `Stamina ${tired.name} tinggal ${Math.round(tired.stamina * 100)}%. Pemain cadangan terbaik masuk, taktik tetap.`,
      tactics: d.tactics,
      arrows: [{ from: tired, to: { x: tired.x, y: tired.y > 0 ? 12.5 : -12.5 }, kind: "lari" }],
      shout: "Ganti pemain yang paling capek",
      sub: tired.id,
    });
  }
  if (plans.length < 3 && diff >= 0 && !plans.some((p) => p.id === "amankan")) {
    plans.push({
      id: "sabar",
      title: "Kuasai bola, main sabar",
      why: "Umpan pendek dan sabar membuat lawan lebih banyak berlari mengejar bola.",
      tactics: keepers({ directness: 0.15, width: 0.6 }),
      arrows: outfield.map((p, i): Arrow => ({ from: p, to: { x: p.x + 2, y: p.y + (i % 2 ? 2 : -2) }, kind: "bola" })),
      shout: "Main sabar, kuasai bola",
    });
  }
  if (plans.length < 3) {
    plans.push({
      id: "seimbang",
      title: "Kembali seimbang",
      why: "Semua taktik kembali ke tengah. Pilihan aman jika belum ada pola yang jelas.",
      tactics: { defensiveLine: 0.5, pressing: 0.5, width: 0.5, directness: 0.5 },
      arrows: outfield.map((p): Arrow => ({ from: p, to: { x: p.x * 0.7 - 2, y: p.y }, kind: "lari" })),
      shout: "Tenang! Kembali ke posisi!",
    });
  }
  return { findings: findings.slice(0, 4), plans: plans.slice(0, 3) };
}
