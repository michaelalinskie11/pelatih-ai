// Akademi AI: otak-otak hasil latihan yang bisa diturunkan ke lapangan (dibuat oleh rl/export.py).

import { type BrainFile, decodeBrain, type NeuralBrain } from "@/sim/neural";

/** Rapor satu otak: laga 2 menit melawan tim berotak aturan dengan taktik acak. */
export interface Report {
  /** Lama latihan (menit nyata). */
  minutes: number;
  /** Jumlah keputusan yang sudah dicoba selama latihan. */
  samples: number;
  win: number;
  draw: number;
  gf: number;
  ga: number;
}
export type Generation = Report & { file: string };
export interface AcademyData {
  generations: Generation[];
  curve: Report[];
}

const BASE = "/models/otak/";

async function getJson<T>(file: string): Promise<T> {
  const r = await fetch(BASE + file);
  if (!r.ok) throw new Error(`Berkas ${file} tidak bisa dimuat.`);
  return r.json();
}

export const loadAcademy = () => getJson<AcademyData>("index.json");

const cache = new Map<string, Promise<NeuralBrain>>();
export function loadBrain(file: string): Promise<NeuralBrain> {
  let brain = cache.get(file);
  if (!brain) {
    brain = getJson<BrainFile>(file).then(decodeBrain);
    brain.catch(() => cache.delete(file));
    cache.set(file, brain);
  }
  return brain;
}

export const percent = (x: number) => `${Math.round(x * 100)}%`;

export function duration(minutes: number): string {
  if (minutes < 0.05) return "belum berlatih";
  if (minutes < 1) return `${Math.round(minutes * 60)} detik`;
  return `${Math.round(minutes)} menit`;
}

export function count(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(".", ",")} miliar`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} juta`;
  return n.toLocaleString("id-ID");
}
