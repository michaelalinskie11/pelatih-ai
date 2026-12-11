"use client";

import dynamic from "next/dynamic";

// Scene 3D memakai WebGL & canvas: hanya dirender di browser.
const MatchApp = dynamic(() => import("./MatchApp"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-slate-950">
      <div className="animate-bounce text-6xl">⚽</div>
    </div>
  ),
});

export default function MatchLoader() {
  return <MatchApp />;
}
