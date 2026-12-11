"use client";

import dynamic from "next/dynamic";

// Menu & scene 3D memakai WebGL & canvas: hanya dirender di browser.
const MatchApp = dynamic(() => import("./AppRoot"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-ink">
      <div className="font-display animate-pulse text-2xl font-bold uppercase tracking-[0.3em] text-muted">Memuat</div>
    </div>
  ),
});

export default function MatchLoader() {
  return <MatchApp />;
}
