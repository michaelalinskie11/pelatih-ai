"use client";

import { useEffect } from "react";

/** Jaring pengaman: satu bagian yang rusak tidak meninggalkan layar kosong. Progres liga tetap tersimpan. */
export default function ErrorScreen({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="fixed inset-0 flex items-center justify-center bg-ink px-6">
      <div className="max-w-lg border-l-4 border-signal bg-panel px-7 py-6">
        <h1 className="font-display text-4xl font-extrabold uppercase leading-none">Permainan terhenti</h1>
        <p className="mt-4 leading-relaxed">Ada kesalahan yang membuat layar ini tidak bisa ditampilkan. Progres ligamu tetap tersimpan sampai pekan terakhir yang selesai.</p>
        <div className="mt-6 flex items-center gap-6">
          <button onClick={reset} className="font-display cut-both bg-signal px-8 py-2.5 text-lg font-bold uppercase text-ink">
            Coba lagi
          </button>
          <button onClick={() => window.location.reload()} className="font-display text-lg font-semibold uppercase text-muted hover:text-paper">
            Muat ulang
          </button>
        </div>
      </div>
    </main>
  );
}
