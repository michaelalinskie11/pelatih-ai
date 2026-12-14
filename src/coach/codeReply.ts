import { levelOf, TACTIC_INFO, type TacticKey } from "./tactics";

/** Balasan asisten saat AI tidak tersedia. Arah taktiknya tetap dipahami oleh kode (lihat hints.ts). */
export function codeReply(instruction: string, changes: { key: TacticKey; from: number; to: number }[]): string {
  if (changes.length) {
    const list = changes.map((c) => `${TACTIC_INFO[c.key].label.toLowerCase()} jadi ${levelOf(c.to)}`);
    const text = list.length > 1 ? `${list.slice(0, -1).join(", ")} dan ${list.at(-1)}` : list[0];
    const open = ["Siap Coach!", "Oke, Coach!", "Laksanakan!"][instruction.length % 3];
    return `${open} ${text[0].toUpperCase()}${text.slice(1)}.`;
  }
  return 'Tidak ada yang saya ubah, Coach. Coba lebih spesifik, misalnya "tekan sekarang", "serang lewat sayap", atau "bertahan rapat".';
}
