// Upacara masuk lapangan: jalur pemain dan kamera sebagai fungsi waktu, tanpa keadaan.
// Simulasi menunggu sampai upacara selesai (atau dilewati), jadi laga tidak berubah sedikit pun.

import { HALF_WIDTH } from "@/sim/constants";
import type { Vec } from "@/sim/types";

/** Detik: menyapu stadion, keluar terowongan, perkenalan, lalu bubar ke posisi. */
export const CEREMONY = { sweep: 4.5, walk: 10.5, lineup: 15, end: 17.5 };
/** Mulut terowongan di sisi seberang kamera TV, di antara bangku cadangan. */
export const TUNNEL: Vec = { x: 0, y: -(HALF_WIDTH + 1.1) };

const WALK = 2.1;
const GAP = 1.15;
const ROW = 1.4;

export interface Pose {
  pos: Vec;
  facing: number;
  speed: number;
}

const smooth = (k: number) => k * k * (3 - 2 * k);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * Pose pemain ke-`slot` dari timnya. Dua barisan keluar berdampingan dari terowongan, berbaris di
 * dekat garis tengah menghadap kamera (tuan rumah di kiri), lalu berlari ke posisi sepak mula.
 */
export function ceremonyPose(t: number, home: boolean, slot: number, kickoff: Vec): Pose {
  const side = home ? -1 : 1;
  const start: Vec = { x: TUNNEL.x + side * 0.55, y: TUNNEL.y - 0.4 - slot * ROW };
  const spot: Vec = { x: side * (1.1 + slot * GAP), y: 0.9 };
  // Keluar dari terowongan lurus ke depan, lalu menyebar ke tempatnya dalam barisan.
  const leave = CEREMONY.sweep - 1.6 + slot * 0.45;
  const elbow: Vec = { x: start.x, y: -4 };
  const path = [start, elbow, spot];
  const lengths = [Math.hypot(elbow.x - start.x, elbow.y - start.y), Math.hypot(spot.x - elbow.x, spot.y - elbow.y)];
  let walked = Math.max(0, (t - leave) * WALK);
  if (t < CEREMONY.lineup) {
    for (let k = 0; k < 2; k++) {
      if (walked <= lengths[k]) {
        const a = path[k];
        const b = path[k + 1];
        const f = walked / lengths[k];
        return { pos: { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) }, facing: Math.atan2(b.y - a.y, b.x - a.x), speed: t > leave ? WALK : 0 };
      }
      walked -= lengths[k];
    }
    // Berdiri dalam barisan menghadap kamera (+y simulasi = arah kamera TV).
    return { pos: spot, facing: Math.PI / 2, speed: 0 };
  }
  const f = smooth(Math.min(1, (t - CEREMONY.lineup) / (CEREMONY.end - CEREMONY.lineup - 0.3)));
  const pos = { x: lerp(spot.x, kickoff.x, f), y: lerp(spot.y, kickoff.y, f) };
  const run = f < 0.98;
  return { pos, facing: run ? Math.atan2(kickoff.y - spot.y, kickoff.x - spot.x) : kickoff.x < 0 ? 0 : Math.PI, speed: run ? 4.2 : 0 };
}

export interface Shot {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
}

/** Kamera upacara. Setelah upacara, kamera TV mengambil alih dengan halus dari bidikan terakhir. */
export function ceremonyCamera(t: number, tall: boolean): Shot {
  const wide = tall ? 20 : 0;
  if (t < CEREMONY.sweep) {
    // Drone menyapu stadion dari tinggi, berputar setengah lingkaran.
    const k = smooth(t / CEREMONY.sweep);
    const a = lerp(-1.9, -0.45, k);
    const r = lerp(25, 19, k);
    return { pos: [Math.sin(a) * r, lerp(13.5, 7.5, k), Math.cos(a) * r * 0.62], look: [0, lerp(3, 1.2, k), lerp(-4, -8, k)], fov: 52 + wide };
  }
  if (t < CEREMONY.walk - 1.5) {
    // Rendah di depan terowongan: pemain berjalan ke arah kamera.
    const k = (t - CEREMONY.sweep) / (CEREMONY.walk - 1.5 - CEREMONY.sweep);
    return { pos: [lerp(3.4, 2.6, k), 1.45, lerp(-4.6, -1.4, k)], look: [0, 1.3, lerp(-11, -6, k)], fov: 44 + wide };
  }
  if (t < CEREMONY.lineup) {
    // Menyusuri barisan dari tuan rumah ke tamu, setinggi mata.
    const k = smooth((t - (CEREMONY.walk - 1.5)) / (CEREMONY.lineup - CEREMONY.walk + 1.5));
    const x = lerp(-6.8, 6.8, k);
    return { pos: [x, 1.62, 4.3], look: [x * 0.88, 1.45, 0.9], fov: 38 + wide };
  }
  // Naik ke posisi kamera TV saat pemain bubar.
  const k = smooth(Math.min(1, (t - CEREMONY.lineup) / (CEREMONY.end - CEREMONY.lineup)));
  return { pos: [0, lerp(3, 11, k), lerp(9, 29, k)], look: [0, lerp(1.2, 0.8, k), lerp(-1, -1, k)], fov: lerp(46, 34, k) + wide };
}
