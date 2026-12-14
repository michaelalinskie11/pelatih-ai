"use client";

import { useState } from "react";

/** Bagikan hasil laga: menu bagikan di HP, atau salin teksnya di komputer. */
export default function ShareButton({ text }: { text: string }) {
  const [done, setDone] = useState<string | null>(null);

  async function share() {
    const full = `${text}\n${window.location.origin}`;
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ text: full });
      else {
        await navigator.clipboard.writeText(full);
        setDone("Tersalin");
      }
    } catch (err) {
      // Menutup menu bagikan bukan kesalahan.
      if (!(err instanceof DOMException && err.name === "AbortError")) setDone("Gagal menyalin");
    }
  }

  return (
    <button onClick={share} className="font-display mr-auto px-2 py-2.5 text-lg font-semibold uppercase text-muted hover:text-paper">
      {done ?? "Bagikan hasil"}
    </button>
  );
}
