import type { ReactNode } from "react";

/** Bilah atas semua layar menu. Klik logo untuk kembali ke layar depan. */
export default function TopBar({ onHome, children }: { onHome?: () => void; children?: ReactNode }) {
  return (
    <header className="flex items-stretch border-b border-line">
      <button
        onClick={onHome}
        disabled={!onHome}
        title={onHome ? "Ke layar depan" : undefined}
        className="cut-right flex items-center gap-3 bg-signal shrink-0 px-4 py-3 pr-7 md:px-6 md:pr-10 text-ink"
      >
        <span className="font-display text-2xl font-extrabold uppercase leading-none">Pelatih AI</span>
        <span className="font-display hidden text-sm font-semibold uppercase tracking-[0.2em] sm:inline">Liga Jajanan</span>
      </button>
      {children}
    </header>
  );
}
