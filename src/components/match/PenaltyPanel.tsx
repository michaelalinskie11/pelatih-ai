"use client";

// Kontrol adu penalti. Menendang: klik titik di gawang, lalu hentikan meteran tenaga.
// Menjaga gawang: pilih arah lompat (kiri/tengah/kanan dari sudut pandangmu) sebelum bola ditendang.

import { useCallback, useEffect, useRef, useState } from "react";
import Crest from "@/components/Crest";
import type { Zone } from "@/game/penalty";
import type { MatchInfo } from "@/game/matchInfo";
import { playerFromSimId } from "@/game/matchInfo";
import type { TeamId } from "@/sim/types";
import type { PenaltyView } from "./penaltyStage";
import ShareButton from "./ShareButton";

const RESULT: Record<string, string> = {
  gol: "GOOOL!",
  ditangkap: "DITANGKAP!",
  ditepis: "DITEPIS!",
  melebar: "MELEBAR!",
  tiang: "MEMBENTUR TIANG!",
};
const ZONE_NAME: Record<Zone, string> = {
  kiri: "kiri",
  tengah: "tengah",
  kanan: "kanan",
};

/** Papan skor: lima lingkaran per tim, lalu tambahan untuk sudden death. */
function Board({ info, view }: { info: MatchInfo; view: PenaltyView }) {
  const row = (team: TeamId) => {
    const mine = view.kicks.filter((k) => k.team === team);
    const slots = Math.max(5, mine.length);
    return (
      <div className="flex items-center gap-2">
        <Crest teamId={info[team].team.id} size={30} />
        <span className="font-display w-12 text-lg font-bold uppercase">
          {info[team].short}
        </span>
        {Array.from({ length: slots }, (_, i) => {
          const k = mine[i];
          return (
            <span
              key={i}
              className={`grid h-6 w-6 place-items-center rounded-full border-2 text-xs font-bold ${k ? (k.outcome === "gol" ? "border-[#5df2a0] bg-[#5df2a0] text-ink" : "border-[#ff4d6a] bg-[#ff4d6a] text-ink") : "border-white/30"}`}
            >
              {k ? (k.outcome === "gol" ? "✓" : "✕") : ""}
            </span>
          );
        })}
        <span className="font-display ml-2 text-2xl font-extrabold tabular-nums">
          {mine.filter((k) => k.outcome === "gol").length}
        </span>
      </div>
    );
  };
  return (
    <div className="glass animate-slide-in absolute left-1/2 top-3 -translate-x-1/2 space-y-1 px-4 py-2 md:top-5">
      <div className="font-display text-center text-xs font-bold uppercase tracking-[0.3em] text-signal">
        Adu penalti
      </div>
      {row("home")}
      {row("away")}
    </div>
  );
}

/** Gawang yang bisa diklik untuk membidik, lalu meteran tenaga yang naik-turun. */
function Aim({
  onShoot,
  read,
}: {
  onShoot: (aim: { u: number; v: number }, power: number) => void;
  read: PenaltyView["read"];
}) {
  const [aim, setAim] = useState<{ u: number; v: number } | null>(null);
  const [power, setPower] = useState(0);
  const start = useRef(0);
  useEffect(() => {
    if (!aim) return;
    start.current = performance.now();
    let raf = 0;
    // Meteran naik-turun sekitar 1,1 detik per putaran.
    const tick = () => {
      const t = (performance.now() - start.current) / 1100;
      setPower(1 - Math.abs(((t + 0.5) % 2) - 1));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [aim]);
  const fire = useCallback(() => {
    if (aim) onShoot(aim, power);
  }, [aim, power, onShoot]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "Space" && aim) {
        e.preventDefault();
        fire();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [aim, fire]);
  return (
    <div className="glass animate-slide-in absolute bottom-4 left-1/2 w-[min(94vw,440px)] -translate-x-1/2 p-4">
      <div className="font-display text-lg font-bold uppercase">
        {aim ? "Hentikan meteran tenaga!" : "Klik titik bidikan di gawang"}
      </div>
      {read && (
        <div className="mt-1 text-sm text-[#ffb04d]">
          Kiper sudah membaca kebiasaanmu: {Math.round(read.share * 100)}%
          tendanganmu ke {ZONE_NAME[read.zone]}.
        </div>
      )}
      <svg
        viewBox="-110 -6 220 112"
        className="mt-3 w-full cursor-crosshair touch-none"
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * 220 - 110;
          const y = ((e.clientY - r.top) / r.height) * 112 - 6;
          setAim({
            u: Math.max(-1.15, Math.min(1.15, x / 100)),
            v: Math.max(0, Math.min(1.15, (100 - y) / 100)),
          });
        }}
        role="img"
        aria-label="Gawang untuk membidik"
      >
        <defs>
          <pattern
            id="jaring"
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M8 0 L0 0 0 8"
              fill="none"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect x="-100" y="0" width="200" height="100" fill="url(#jaring)" />
        <path
          d="M-100 100 L-100 0 L100 0 L100 100"
          fill="none"
          stroke="#fff"
          strokeWidth="5"
        />
        <line
          x1="-110"
          y1="100"
          x2="110"
          y2="100"
          stroke="#fff"
          strokeWidth="2"
          opacity="0.6"
        />
        {aim && (
          <g transform={`translate(${aim.u * 100} ${100 - aim.v * 100})`}>
            <circle r="9" fill="none" stroke="#ffd21f" strokeWidth="3" />
            <path
              d="M-14 0 H-5 M5 0 H14 M0 -14 V-5 M0 5 V14"
              stroke="#ffd21f"
              strokeWidth="3"
            />
          </g>
        )}
      </svg>
      {aim && (
        <div className="mt-3 flex items-center gap-3">
          <div className="relative h-5 flex-1 overflow-hidden border border-white/25 bg-[linear-gradient(90deg,#3fe8ff_0%,#5df2a0_55%,#ffd21f_80%,#ff4d6a_100%)]">
            <div
              className="absolute inset-y-0 right-0 bg-ink/80"
              style={{ width: `${(1 - power) * 100}%` }}
            />
            <div
              className="absolute inset-y-0 left-[82%] w-0.5 bg-white"
              title="Di atas garis ini bola bisa melambung"
            />
          </div>
          <button
            onClick={fire}
            className="font-display cut-both bg-signal px-5 py-1.5 text-lg font-bold uppercase text-ink"
          >
            Tendang
          </button>
        </div>
      )}
    </div>
  );
}

/** Menjaga gawang: kiri/kanan dari sudut pandangmu di belakang gawang. */
function Dive({
  onDive,
  countdown,
}: {
  onDive: (zone: Zone) => void;
  countdown: number;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  // Kamera di belakang gawang menghadap penendang: kirimu adalah kanan penendang.
  const pick = useCallback(
    (screen: "kiri" | "tengah" | "kanan") => {
      if (chosen) return;
      setChosen(screen);
      onDive(
        screen === "kiri" ? "kanan" : screen === "kanan" ? "kiri" : "tengah",
      );
    },
    [chosen, onDive],
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const map: Record<string, "kiri" | "tengah" | "kanan"> = {
        ArrowLeft: "kiri",
        ArrowUp: "tengah",
        ArrowDown: "tengah",
        ArrowRight: "kanan",
      };
      if (map[e.code]) {
        e.preventDefault();
        pick(map[e.code]);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [pick]);
  return (
    <div className="animate-slide-in absolute bottom-4 left-1/2 w-[min(94vw,460px)] -translate-x-1/2">
      <div className="font-display mb-2 text-center text-xl font-bold uppercase drop-shadow">
        {chosen
          ? `Kamu melompat ke ${chosen}!`
          : "Kamu kipernya! Pilih arah lompat"}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(["kiri", "tengah", "kanan"] as const).map((z) => (
          <button
            key={z}
            onClick={() => pick(z)}
            disabled={!!chosen}
            className={`glass font-display py-3 text-xl font-bold uppercase transition ${chosen === z ? "!bg-signal text-ink" : chosen ? "opacity-40" : "hover:bg-white/15"}`}
          >
            {z === "kiri" ? "◀ Kiri" : z === "kanan" ? "Kanan ▶" : "▲ Tengah"}
          </button>
        ))}
      </div>
      {!chosen && (
        <div className="mt-2 h-1.5 bg-white/15">
          <div
            className="h-full bg-signal transition-[width] duration-200"
            style={{ width: `${Math.min(100, (countdown / 3) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

export default function PenaltyPanel({
  info,
  view,
  onShoot,
  onDive,
  onRematch,
  onExit,
}: {
  info: MatchInfo;
  view: PenaltyView;
  onShoot: (aim: { u: number; v: number }, power: number) => void;
  onDive: (zone: Zone) => void;
  onRematch?: () => void;
  onExit: () => void;
}) {
  const kicker = view.kicker ? playerFromSimId(info, view.kicker) : null;
  const goals = (t: TeamId) =>
    view.kicks.filter((k) => k.team === t && k.outcome === "gol").length;
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <div className="pointer-events-auto">
        <Board info={info} view={view} />
      </div>
      {kicker && view.phase !== "selesai" && (
        <div className="font-display absolute left-4 top-28 bg-ink/80 px-3 py-1.5 text-lg font-bold uppercase md:left-6 md:top-6">
          <span className="text-signal">{kicker.number}</span> {kicker.name}
        </div>
      )}
      {view.last && view.phase === "hasil" && (
        <div
          key={view.kicks.length}
          className="font-display animate-bubble absolute left-1/2 top-[38%] -translate-x-1/2 text-center text-[clamp(44px,8vw,110px)] font-extrabold italic leading-none text-white [text-shadow:6px_6px_0_#0a0f1a]"
          style={{
            color:
              view.last.outcome === "gol"
                ? info[view.last.team].shirt
                : "#ffffff",
            WebkitTextStroke: "3px #0a0f1a",
          }}
        >
          {RESULT[view.last.outcome]}
        </div>
      )}
      <div className="pointer-events-auto">
        {view.phase === "bidik" && view.you === "tendang" && (
          <Aim key={view.kicks.length} onShoot={onShoot} read={view.read} />
        )}
        {(view.phase === "bidik" || view.phase === "lari") &&
          view.you === "jaga" && (
            <Dive
              key={view.kicks.length}
              onDive={onDive}
              countdown={view.countdown}
            />
          )}
      </div>
      {view.phase === "selesai" && view.winner && (
        <div className="pointer-events-auto glass animate-bubble absolute left-1/2 top-1/2 w-[min(92vw,520px)] -translate-x-1/2 -translate-y-1/2 px-6 py-5 text-center">
          <Crest
            teamId={info[view.winner].team.id}
            size={84}
            className="mx-auto"
          />
          <div className="font-display mt-2 text-4xl font-extrabold uppercase leading-none">
            {info[view.winner].name} menang!
          </div>
          <div className="mt-1 text-muted">
            Adu penalti {goals("home")}-{goals("away")}
          </div>
          <div className="mt-4 flex items-center justify-center gap-3">
            <ShareButton
              text={`${info.home.name} vs ${info.away.name}: ${info[view.winner].name} menang adu penalti ${goals("home")}-${goals("away")}! Coba jadi pelatih di Pelatih AI:`}
            />
            <button
              onClick={onExit}
              className="font-display px-4 py-2 text-lg font-semibold uppercase text-muted hover:text-paper"
            >
              Menu
            </button>
            {onRematch && (
              <button
                onClick={onRematch}
                className="font-display cut-both bg-signal px-6 py-2 text-lg font-bold uppercase text-ink"
              >
                Main lagi
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
