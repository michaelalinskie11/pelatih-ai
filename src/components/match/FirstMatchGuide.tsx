"use client";

import { useState } from "react";

const KEY = "pelatih-ai:panduan";

function alreadySeen(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return true; // penyimpanan diblokir: jangan mengganggu di setiap laga
  }
}

const STEPS: [title: string, text: string][] = [
  ["Kamu pelatihnya", "Pemain bergerak sendiri. Tugasmu mengatur cara mereka bermain."],
  ["Bicara ke asisten", 'Ketik seperti ke orang: "tekan sekarang", "serang lewat sayap", atau "amankan skor".'],
  ["Ganti yang lelah", 'Pemain yang kehabisan stamina jadi lambat. Ketik "ganti yang paling capek" atau pakai tombol Ganti pemain.'],
];

/** Panduan singkat di laga pertama. Laga dijeda selagi panduan dibaca. */
export default function FirstMatchGuide({ onClose }: { onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-20 flex overflow-y-auto bg-ink/80 px-4 py-6">
      <div className="animate-slide-in m-auto w-full max-w-xl border border-line bg-panel px-6 py-6 md:px-8">
        <h2 className="font-display text-4xl font-extrabold uppercase leading-none">Laga pertamamu</h2>
        <dl className="mt-5 space-y-4">
          {STEPS.map(([title, text]) => (
            <div key={title}>
              <dt className="font-display text-xl font-bold uppercase text-signal">{title}</dt>
              <dd className="mt-0.5 leading-relaxed">{text}</dd>
            </div>
          ))}
        </dl>
        <button onClick={onClose} autoFocus className="font-display cut-both mt-7 bg-signal px-10 py-3 text-xl font-bold uppercase text-ink hover:brightness-110">
          Mulai laga
        </button>
      </div>
    </div>
  );
}

/** Tampilkan panduan sekali saja per browser. */
export function useFirstMatchGuide(): [open: boolean, close: () => void] {
  const [open, setOpen] = useState(() => !alreadySeen());
  return [
    open,
    () => {
      setOpen(false);
      try {
        window.localStorage.setItem(KEY, "1");
      } catch {
        // tidak tersimpan: panduan mungkin muncul lagi, tidak masalah
      }
    },
  ];
}
