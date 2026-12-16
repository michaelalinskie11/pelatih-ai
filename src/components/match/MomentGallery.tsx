"use client";

// Galeri kartu momen di akhir laga: kartu komik dari setiap gol dan peluit akhir.

import { useEffect, useState } from "react";
import { drawMomentCard, type Moment, shareMomentCard } from "./moments";

export default function MomentGallery({
  moments,
  onClose,
}: {
  moments: Moment[];
  onClose: () => void;
}) {
  const [cards, setCards] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all(moments.map(drawMomentCard)).then((c) => live && setCards(c));
    return () => {
      live = false;
    };
  }, [moments]);
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-ink/92 backdrop-blur-sm">
      <div className="flex items-center justify-between px-5 py-4">
        <div>
          <div className="font-display text-xs font-bold uppercase tracking-[0.3em] text-signal">
            Kartu momen
          </div>
          <div className="font-display text-3xl font-extrabold uppercase leading-none">
            Bagikan momen laga ini
          </div>
        </div>
        <button
          onClick={onClose}
          className="font-display px-3 py-2 text-lg font-semibold uppercase text-muted hover:text-paper"
        >
          Tutup
        </button>
      </div>
      <div className="flex flex-1 snap-x gap-5 overflow-x-auto px-5 pb-6">
        {moments.map((m, i) => (
          <figure
            key={i}
            className="flex shrink-0 snap-center flex-col items-center gap-3"
          >
            {cards[i] ? (
              // eslint-disable-next-line @next/next/no-img-element -- kartu dibuat di kanvas, bukan berkas statis
              <img
                src={cards[i]}
                alt={`Kartu momen: ${m.kind === "gol" ? `gol ${m.scorer ?? m.team.name}` : "peluit akhir"}, ${m.score}`}
                className="h-[min(64vh,560px)] w-auto shadow-[0_20px_50px_rgba(0,0,0,0.6)]"
              />
            ) : (
              <div className="grid h-[min(64vh,560px)] w-[min(51vh,448px)] place-items-center bg-panel text-muted">
                Menyiapkan kartu...
              </div>
            )}
            <figcaption className="flex gap-2">
              <button
                disabled={!cards[i]}
                onClick={() =>
                  shareMomentCard(cards[i], `Pelatih AI ${m.score}`)
                }
                className="font-display cut-both bg-signal px-6 py-2 text-lg font-bold uppercase text-ink disabled:opacity-40"
              >
                Bagikan / unduh
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
