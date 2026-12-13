import type { ReactNode } from "react";

/** Bilah atas semua layar menu. Klik logo untuk kembali ke layar depan. */
export default function TopBar({ onHome, children }: { onHome?: () => void; children?: ReactNode }) {
  return (
    <header className="flex items-stretch border-b border-line">
      <button
        onClick={onHome}
        disabled={!onHome}
        title={onHome ? "Ke layar depan" : undefined}
        className="cut-right flex items-center gap-3 bg-signal px-6 py-3 pr-10 text-ink"
      >
        <span className="font-display text-2xl font-extrabold uppercase leading-none">Pelatih AI</span>
        <span className="font-display text-sm font-semibold uppercase tracking-[0.2em]">Liga Jajanan</span>
      </button>
      {children}
    </header>
  );
}
