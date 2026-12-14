"use client";

import { type PointerEvent, useState } from "react";
import { count, duration, type Generation, percent, type Report } from "@/game/academy";

const W = 640;
const H = 250;
const M = { left: 46, right: 18, top: 14, bottom: 34 };
const ROW = "flex justify-between gap-6";

/** Kurva belajar: persentase menang terhadap lama latihan. Titik besar = generasi yang bisa dimainkan. */
export default function LearningCurve({ curve, generations }: { curve: Report[]; generations: Generation[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const last = Math.max(1, curve.at(-1)?.minutes ?? 1);
  const x = (m: number) => M.left + (m / last) * (W - M.left - M.right);
  const y = (w: number) => H - M.bottom - w * (H - M.top - M.bottom);
  const path = curve.map((p, i) => `${i ? "L" : "M"}${x(p.minutes).toFixed(1)} ${y(p.win).toFixed(1)}`).join("");
  const step = [1, 2, 5, 10, 15, 20, 30, 60].find((s) => last / s <= 6) ?? 120;
  const ticks = Array.from({ length: Math.floor(last / step) + 1 }, (_, i) => i * step);
  const active = hover === null ? null : curve[hover];

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setHover(curve.reduce((best, p, i) => (Math.abs(x(p.minutes) - px) < Math.abs(x(curve[best].minutes) - px) ? i : best), 0));
  };

  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Persentase menang terhadap lama latihan">
        {[0, 0.25, 0.5, 0.75, 1].map((w) => (
          <g key={w}>
            <line x1={M.left} x2={W - M.right} y1={y(w)} y2={y(w)} className={w ? "stroke-line" : "stroke-muted"} strokeWidth={1} />
            <text x={M.left - 8} y={y(w) + 4} textAnchor="end" className="fill-muted text-[12px] tabular-nums">
              {percent(w)}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - 12} textAnchor="middle" className="fill-muted text-[12px] tabular-nums">
            {t ? `${t} mnt` : "0"}
          </text>
        ))}
        <path d={path} fill="none" className="stroke-signal" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {generations.map((g) => (
          <circle key={g.file} cx={x(g.minutes)} cy={y(g.win)} r={5} className="fill-signal stroke-ink" strokeWidth={2} />
        ))}
        {active && (
          <g pointerEvents="none">
            <line x1={x(active.minutes)} x2={x(active.minutes)} y1={M.top} y2={H - M.bottom} className="stroke-muted" strokeWidth={1} />
            <circle cx={x(active.minutes)} cy={y(active.win)} r={5} className="fill-paper stroke-ink" strokeWidth={2} />
          </g>
        )}
      </svg>
      {active && (
        <div
          className="pointer-events-none absolute top-2 w-52 border border-line bg-ink px-3 py-2 text-sm"
          style={x(active.minutes) > W / 2 ? { right: `${100 - (x(active.minutes) / W) * 100 + 2}%` } : { left: `${(x(active.minutes) / W) * 100 + 2}%` }}
        >
          <div className="font-semibold">{active.minutes < 0.05 ? "Belum berlatih" : `Latihan ${duration(active.minutes)}`}</div>
          <div className={ROW}>
            <span className="text-muted">Menang</span>
            <span className="tabular-nums">{percent(active.win)}</span>
          </div>
          <div className={ROW}>
            <span className="text-muted">Rata-rata skor</span>
            <span className="tabular-nums">
              {active.gf.toFixed(1).replace(".", ",")} - {active.ga.toFixed(1).replace(".", ",")}
            </span>
          </div>
          <div className={ROW}>
            <span className="text-muted">Keputusan</span>
            <span>{count(active.samples)}</span>
          </div>
        </div>
      )}
      <figcaption className="text-sm text-muted">Persentase menang melawan tim biasa dalam laga 2 menit. Titik besar adalah generasi yang bisa kamu mainkan.</figcaption>
    </figure>
  );
}
