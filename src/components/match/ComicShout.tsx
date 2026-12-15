"use client";

// Panel komik saat pelatih memberi instruksi: pelatih membanting masuk, balon teriak, isi
// instruksinya, lalu stiker perubahan taktik begitu asisten selesai menerapkannya.

import { useEffect } from "react";
import type { Shout } from "@/coach/shouts";

export interface ComicMoment {
  /** Naik setiap instruksi baru, agar animasinya diputar ulang. */
  id: number;
  shout: Shout;
  text: string;
  /** Hasilnya, misalnya "Pressing naik". Kosong selama asisten masih bekerja. */
  stickers: string[];
}

const LIFE = 4200;

/** Tepi balon teriak: bintang bergerigi tidak beraturan. */
const BURST = (() => {
  const pts: string[] = [];
  const n = 18;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const wob = [1, 0.9, 1.06, 0.95, 1.1, 0.92][(i >> 1) % 6];
    const r = i % 2 ? 0.74 : wob;
    pts.push(
      `${(160 + Math.cos(a) * 150 * r).toFixed(1)},${(100 + Math.sin(a) * 92 * r).toFixed(1)}`,
    );
  }
  return pts.join(" ");
})();

export default function ComicShout({
  moment,
  accent,
  onDone,
}: {
  moment: ComicMoment;
  accent: string;
  onDone: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDone, LIFE);
    return () => clearTimeout(t);
  }, [moment.id, onDone]);
  const { shout, text, stickers } = moment;
  return (
    <div
      key={moment.id}
      className="comic pointer-events-none absolute bottom-20 left-2 z-10 h-[min(52vh,400px)] w-[min(94vw,560px)] md:bottom-24 md:left-5"
      role="status"
      aria-label={`Pelatih berteriak: ${text}`}
    >
      <div
        className="comic-panel absolute inset-0"
        style={{ "--aksen": accent } as React.CSSProperties}
      >
        <div className="comic-ink absolute inset-0" />
        <div className="comic-paper absolute inset-[5px]">
          <div className="comic-rays absolute inset-[-40%]" />
          <div className="comic-dots absolute inset-0" />
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- gambar kecil statis, dipotong bentuknya sendiri */}
      <img
        src={`/komik/${shout.pose}.webp`}
        alt=""
        className="comic-coach absolute bottom-[7px] left-[2%] h-[104%] max-w-none"
      />
      <div className="comic-burst absolute right-[-2%] top-[-7%] w-[62%]">
        <svg
          viewBox="0 0 320 200"
          className="w-full overflow-visible"
          aria-hidden
        >
          <path
            d="M110 150 L52 214 L152 168 Z"
            fill="#fff"
            stroke="#0b0d14"
            strokeWidth="9"
            strokeLinejoin="round"
          />
          <polygon
            points={BURST}
            fill="#fff"
            stroke="#0b0d14"
            strokeWidth="9"
            strokeLinejoin="round"
          />
          <path d="M112 150 L66 200 L148 162 Z" fill="#fff" />
          <text
            x="160"
            y="122"
            textAnchor="middle"
            textLength={shout.word.length > 6 ? 208 : undefined}
            lengthAdjust="spacingAndGlyphs"
            className="comic-word"
            fill="#e5312b"
            stroke="#0b0d14"
            strokeWidth="7"
            paintOrder="stroke"
          >
            {shout.word}
          </text>
        </svg>
      </div>
      {/* Tulisan instruksi dan stiker hasilnya bertumpuk dari bawah, jadi tidak saling menimpa. */}
      <div className="absolute bottom-[5%] right-[3%] flex max-w-[56%] flex-col items-end gap-2">
        <div className="comic-caption border-[3px] border-[#0b0d14] bg-[#ffe45c] px-3 py-2 text-[#0b0d14]">
          <span className="font-comic text-lg leading-tight md:text-xl">
            {text}
          </span>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {stickers.map((s, i) => (
            <span
              key={s}
              className="comic-sticker font-comic border-[3px] border-[#0b0d14] bg-white px-2 py-0.5 text-base text-[#0b0d14] md:text-lg"
              style={{ animationDelay: `${i * 110}ms` }}
            >
              {s}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
