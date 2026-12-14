// Bentuk arena: cincin persegi dengan sudut membulat yang mengelilingi lapangan. Semua bagian
// (tribun, papan LED, atap, lampu, kursi) dibangun dengan menggeser cincin ini ke luar sejauh `d`.

import { BufferGeometry, Float32BufferAttribute } from "three";
import { HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import type { Seat } from "./Crowd";

const A = HALF_LENGTH + 2.9;
const B = HALF_WIDTH + 2.9;
const R = 5;
const ARC = 14;

/** Titik pada cincin dalam: posisi dan arah ke luar. Dimulai dari tengah sisi dekat kamera (+z). */
interface Knot {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

const KNOTS: Knot[] = (() => {
  const out: Knot[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, n: number) => {
    for (let i = 0; i < n; i++) out.push({ x: x0 + ((x1 - x0) * i) / n, z: z0 + ((z1 - z0) * i) / n, nx, nz });
  };
  const arc = (cx: number, cz: number, from: number) => {
    for (let i = 0; i < ARC; i++) {
      const a = from + (i / ARC) * (Math.PI / 2);
      out.push({ x: cx + Math.cos(a) * R, z: cz + Math.sin(a) * R, nx: Math.cos(a), nz: Math.sin(a) });
    }
  };
  // Berlawanan arah jarum jam dilihat dari atas, sudut diukur dari +x ke +z.
  line(A, -(B - R), A, B - R, 1, 0, 12);
  arc(A - R, B - R, 0);
  line(A - R, B, -(A - R), B, 0, 1, 24);
  arc(-(A - R), B - R, Math.PI / 2);
  line(-A, B - R, -A, -(B - R), -1, 0, 12);
  arc(-(A - R), -(B - R), Math.PI);
  line(-(A - R), -B, A - R, -B, 0, -1, 24);
  arc(A - R, -(B - R), -Math.PI / 2);
  return out;
})();

export type Where = (k: { x: number; z: number }) => boolean;
export const everywhere: Where = () => true;
/** Semua sisi kecuali tribun tempat kamera TV, agar pandangan tidak terhalang. */
export const awayFromCamera: Where = (k) => k.z < 9;

const at = (k: Knot, d: number): [number, number] => [k.x + k.nx * d, k.z + k.nz * d];

function segments(where: Where): [Knot, Knot][] {
  return KNOTS.map((k, i) => [k, KNOTS[(i + 1) % KNOTS.length]] as [Knot, Knot]).filter(([a, b]) => where(a) && where(b));
}

class Mesher {
  pos: number[] = [];
  uv: number[] = [];
  quad(p: [number, number, number][], uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[i]);
      this.uv.push(...uv[i]);
    }
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

export interface Tier {
  /** Jarak baris pertama dari cincin dalam, dan tingginya. */
  d: number;
  y: number;
  rows: number;
  depth: number;
  rise: number;
  where: Where;
  far?: boolean;
}

/** Anak tangga tribun. */
export function tierGeometry(t: Tier): BufferGeometry {
  const m = new Mesher();
  for (const [a, b] of segments(t.where)) {
    for (let r = 0; r < t.rows; r++) {
      const d0 = t.d + r * t.depth;
      const d1 = d0 + t.depth;
      const y = t.y + r * t.rise;
      const low = r ? y - t.rise : t.far ? y - 0.5 : 0;
      const [a0, b0, a1, b1] = [at(a, d0), at(b, d0), at(a, d1), at(b, d1)];
      m.quad([[a0[0], low, a0[1]], [a0[0], y, a0[1]], [b0[0], y, b0[1]], [b0[0], low, b0[1]]]);
      m.quad([[a0[0], y, a0[1]], [a1[0], y, a1[1]], [b1[0], y, b1[1]], [b0[0], y, b0[1]]]);
    }
  }
  return m.build();
}

/** Pita tegak mengikuti cincin (papan LED, dinding). u dihitung dalam meter / `tile`. */
export function bandGeometry(d: number, y0: number, y1: number, where: Where, tile = 1, lean = 0): BufferGeometry {
  const m = new Mesher();
  let s = 0;
  for (const [a, b] of segments(where)) {
    const [p, q, p1, q1] = [at(a, d), at(b, d), at(a, d + lean), at(b, d + lean)];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    // u menurun: tulisan terbaca dari dalam arena.
    const [u0, u1] = [-s / tile, -(s + len) / tile];
    m.quad([[p[0], y0, p[1]], [p1[0], y1, p1[1]], [q1[0], y1, q1[1]], [q[0], y0, q[1]]], [[u0, 0], [u0, 1], [u1, 1], [u1, 0]]);
    s += len;
  }
  return m.build();
}

/** Bidang melingkar dari jarak d0 (tinggi y0) sampai d1 (tinggi y1): atap dan lampunya. */
export function ringGeometry(d0: number, y0: number, d1: number, y1: number, where: Where): BufferGeometry {
  const m = new Mesher();
  for (const [a, b] of segments(where)) {
    const [p, q, p1, q1] = [at(a, d0), at(b, d0), at(a, d1), at(b, d1)];
    m.quad([[p[0], y0, p[1]], [q[0], y0, q[1]], [q1[0], y1, q1[1]], [p1[0], y1, p1[1]]]);
  }
  return m.build();
}

/** Titik-titik berjarak sama di sepanjang cincin (kursi, lampu, rangka). */
export function along(d: number, gap: number, where: Where): { x: number; z: number; nx: number; nz: number }[] {
  const out: { x: number; z: number; nx: number; nz: number }[] = [];
  let left = gap / 2;
  for (const [a, b] of segments(where)) {
    const [p, q] = [at(a, d), at(b, d)];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    while (left < len) {
      const k = left / len;
      out.push({ x: p[0] + (q[0] - p[0]) * k, z: p[1] + (q[1] - p[1]) * k, nx: a.nx + (b.nx - a.nx) * k, nz: a.nz + (b.nz - a.nz) * k });
      left += gap;
    }
    left -= len;
  }
  return out;
}

/** Setengah lebar area teknis (bangku & pelatih) di sisi seberang kamera TV. */
export const BENCH_HALF = 9;

/** Tempat yang harus kosong: area teknis pelatih dan depan layar raksasa. */
function blocked(x: number, z: number, row: number, t: Tier): boolean {
  if (z > 0) return false;
  if (t.far) return Math.abs(x) < 8.9;
  return t.d === 0 && row < 3 && Math.abs(x) < BENCH_HALF;
}

/** Tempat berdiri penonton di satu tribun; tiap beberapa meter ada lorong tangga. */
export function tierSeats(t: Tier, crowd: number, salt: number): Seat[] {
  const out: Seat[] = [];
  for (let r = 0; r < t.rows; r++) {
    along(t.d + (r + 0.55) * t.depth, 0.62, t.where).forEach((p, i) => {
      const h = Math.sin((i + 1) * 12.9898 + (r + salt) * 78.233) * 43758.5453;
      const rnd = h - Math.floor(h);
      if (blocked(p.x, p.z, r, t)) return;
      if (rnd > crowd * 0.95 || Math.abs((Math.abs(p.x) + Math.abs(p.z) * 1.3 + 4) % 11) < 0.7) return;
      out.push({ x: p.x + (rnd - 0.5) * 0.2, y: t.y + r * t.rise, z: p.z + (((h * 7) % 1) - 0.5) * 0.1, rotY: Math.atan2(-p.nx, -p.nz), far: t.far });
    });
  }
  return out;
}
