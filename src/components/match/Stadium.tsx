"use client";

import { type RefObject, useEffect, useMemo, useState } from "react";
import { CanvasTexture, SRGBColorSpace, type Texture } from "three";
import { crestUrl } from "@/game/crests";
import { GOAL_HALF, HALF_LENGTH, HALF_WIDTH } from "@/sim/constants";
import type { StadiumPreset } from "@/game/setup";
import { Celebration, type Cheer, Crowd, type FanColors, type Seat } from "./Crowd";
import { Block, Cyl } from "./parts";

// Stadion: pagar papan iklan (bola memantul di sini), tribun, penonton, lampu.

const BOARD_H = 0.9;
const BOARD_GAP = 0.15;

/** Tekstur papan iklan bergaya LED, digambar sekali di kanvas. */
function useBoardTexture() {
  return useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 64;
    const g = c.getContext("2d")!;
    const ads = [
      ["PELATIH AI", "#ffd23f", "#1d1d3a"],
      ["LIGA JAJANAN", "#1d1d3a", "#ffffff"],
      ["AYO OLAHRAGA", "#1d1d3a", "#7cf29a"],
      ["FUTSAL 5 LAWAN 5", "#ffffff", "#c9302c"],
    ];
    const w = c.width / ads.length;
    ads.forEach(([text, fg, bg], i) => {
      g.fillStyle = bg;
      g.fillRect(i * w, 0, w, c.height);
      g.fillStyle = fg;
      g.font = "bold 38px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, i * w + w / 2, c.height / 2 + 2);
    });
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    return tex;
  }, []);
}

function Board({ x, z, length, rotY }: { x: number; z: number; length: number; rotY: number }) {
  const tex = useBoardTexture();
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group position={[x, BOARD_H / 2, z]} rotation={[0, rotY, 0]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[length, BOARD_H, 0.12]} />
        <meshStandardMaterial color="#1d1d3a" />
      </mesh>
      {/* Layar menghadap ke dalam lapangan */}
      <mesh position={[0, 0.05, 0.065]}>
        <planeGeometry args={[length - 0.1, BOARD_H - 0.2]} />
        <meshStandardMaterial map={tex} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.55} />
      </mesh>
    </group>
  );
}

function Boards() {
  const sideZ = HALF_WIDTH + BOARD_GAP;
  const endX = HALF_LENGTH + BOARD_GAP;
  const endLen = HALF_WIDTH - GOAL_HALF;
  return (
    <group>
      <Board x={0} z={-sideZ} length={HALF_LENGTH * 2 + 0.6} rotY={0} />
      <Board x={0} z={sideZ} length={HALF_LENGTH * 2 + 0.6} rotY={Math.PI} />
      {([1, -1] as const).map((side) =>
        ([1, -1] as const).map((half) => (
          <Board
            key={`${side}${half}`}
            x={side * endX}
            z={half * (GOAL_HALF + endLen / 2)}
            length={endLen}
            rotY={side === 1 ? -Math.PI / 2 : Math.PI / 2}
          />
        )),
      )}
    </group>
  );
}

// ---------------------------------------------------------------------------

const TIERS = 6;
const TIER_STEP_H = 0.7;
const TIER_STEP_D = 1.1;

/** Tribun bertingkat di satu sisi + daftar posisi berdiri penontonnya. */
function standSeats(cx: number, cz: number, length: number, rotY: number): Seat[] {
  const seats: Seat[] = [];
  // Arah "ke belakang" tribun (menjauhi lapangan).
  const backX = Math.round(Math.sin(rotY + Math.PI));
  const backZ = Math.round(Math.cos(rotY + Math.PI));
  const alongX = Math.abs(backZ);
  const alongZ = Math.abs(backX);
  for (let tier = 0; tier < TIERS; tier++) {
    const count = Math.floor(length / 0.62);
    for (let i = 0; i < count; i++) {
      // Sedikit geser acak (tetap) agar barisan tidak terlihat seperti robot.
      const jitter = Math.sin(i * 12.9898 + tier * 78.233) * 0.12;
      const along = -length / 2 + (i + 0.5 + (tier % 2) * 0.5) * (length / count) + jitter;
      if (Math.abs(along) > length / 2) continue;
      seats.push({
        x: cx + backX * (tier * TIER_STEP_D + 0.15) + alongX * along,
        y: 0.55 + tier * TIER_STEP_H,
        z: cz + backZ * (tier * TIER_STEP_D + 0.15) + alongZ * along,
        rotY,
        phase: (i * 1.7 + tier * 2.3) % (Math.PI * 2),
      });
    }
  }
  return seats;
}

function StandBlocks({
  cx,
  cz,
  length,
  rotY,
  roof,
  colors,
}: {
  cx: number;
  cz: number;
  length: number;
  rotY: number;
  roof: boolean;
  colors: [string, string];
}) {
  return (
    <group position={[cx, 0, cz]} rotation={[0, rotY + Math.PI, 0]}>
      {Array.from({ length: TIERS }, (_, tier) => (
        <Block
          key={tier}
          size={[length + 1, 0.55 + tier * TIER_STEP_H, TIER_STEP_D]}
          position={[0, (0.55 + tier * TIER_STEP_H) / 2, tier * TIER_STEP_D]}
          color={tier % 2 ? colors[0] : colors[1]}
        />
      ))}
      {/* Atap tribun (hanya di tribun seberang kamera agar tidak menghalangi pandangan) */}
      {roof && (
        <Block size={[length + 1.5, 0.25, TIERS * TIER_STEP_D + 1]} position={[0, 7.2, (TIERS * TIER_STEP_D) / 2]} color="#2f3344" />
      )}
    </group>
  );
}

const STANDS = [
  { cx: 0, cz: HALF_WIDTH + 2.2, length: HALF_LENGTH * 2 + 4, rotY: Math.PI, roof: false }, // tribun utama, tempat kamera TV
  { cx: 0, cz: -(HALF_WIDTH + 2.2), length: HALF_LENGTH * 2 + 4, rotY: 0, roof: true }, // tribun seberang
  { cx: HALF_LENGTH + 2.2, cz: 0, length: HALF_WIDTH * 2 + 2, rotY: -Math.PI / 2, roof: false },
  { cx: -(HALF_LENGTH + 2.2), cz: 0, length: HALF_WIDTH * 2 + 2, rotY: Math.PI / 2, roof: false },
];

function FloodlightTower({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Cyl top={0.18} bottom={0.3} height={14} position={[0, 7, 0]} color="#7d8295" />
      <group position={[0, 14.4, 0]} rotation={[0, Math.atan2(-x, -z), 0]}>
        <Block size={[2.6, 1.6, 0.3]} color="#2f3344" />
        <Block size={[2.3, 1.3, 0.05]} position={[0, 0, 0.18]} color="#fffbe6" emissive="#fff3c4" emissiveIntensity={2.2} />
      </group>
    </group>
  );
}

/** Atap & dinding arena tertutup, dengan deretan lampu di plafon. */
function IndoorShell() {
  const w = HALF_LENGTH * 2 + 20;
  const d = HALF_WIDTH * 2 + 20;
  return (
    <group>
      <Block size={[w, 0.4, d]} position={[0, 15, 0]} color="#22252c" castShadow={false} />
      {/* Dinding hanya di sisi seberang; sisi kamera TV (+z) dibiarkan terbuka agar tidak menghalangi. */}
      <Block size={[w, 15, 0.4]} position={[0, 7.5, -d / 2]} color="#2a2e36" castShadow={false} />
      {[-1, 1].map((s) => (
        <Block key={`x${s}`} size={[0.4, 15, d]} position={[(s * w) / 2, 7.5, 0]} color="#2a2e36" castShadow={false} />
      ))}
      {[-12, -4, 4, 12].map((x) =>
        [-6, 6].map((z) => (
          <Block key={`${x}${z}`} size={[5, 0.15, 0.8]} position={[x, 14.7, z]} color="#ffffff" emissive="#ffffff" emissiveIntensity={2} castShadow={false} />
        )),
      )}
    </group>
  );
}

/** Spanduk bergambar lambang klub, digantung di depan atap tribun seberang (terlihat dari kamera TV). */
function CrestBanner({ teamId, color, x, indoor }: { teamId: string; color: string; x: number; indoor: boolean }) {
  const [tex, setTex] = useState<Texture | null>(null);
  useEffect(() => {
    let live = true;
    let made: CanvasTexture | null = null;
    const img = new Image();
    img.onload = () => {
      if (!live) return;
      const c = document.createElement("canvas");
      c.width = 720;
      c.height = 520;
      const g = c.getContext("2d")!;
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
      // Garis miring samar + bingkai gelap, seperti spanduk kain suporter.
      g.fillStyle = "rgba(0,0,0,0.13)";
      for (let i = -c.height; i < c.width; i += 70) {
        g.beginPath();
        g.moveTo(i, c.height);
        g.lineTo(i + 35, c.height);
        g.lineTo(i + 35 + c.height * 0.5, 0);
        g.lineTo(i + c.height * 0.5, 0);
        g.fill();
      }
      g.strokeStyle = "#0b0f19";
      g.lineWidth = 18;
      g.strokeRect(9, 9, c.width - 18, c.height - 18);
      g.drawImage(img, (c.width - 400) / 2, 40, 400, 448);
      made = new CanvasTexture(c);
      made.colorSpace = SRGBColorSpace;
      setTex(made);
    };
    img.src = crestUrl(teamId);
    return () => {
      live = false;
      made?.dispose();
    };
  }, [teamId, color]);
  // Terbuka: digantung di tepi depan atap. Arena tertutup: di dinding belakang.
  const z = indoor ? -(HALF_WIDTH * 2 + 20) / 2 + 0.3 : -(HALF_WIDTH + 2.2) + 0.58;
  const y = indoor ? 6.5 : 5.85;
  return (
    <mesh position={[x, y, z]}>
      <planeGeometry args={[3.6, 2.6]} />
      {/* key: material baru saat tekstur siap (shader perlu dikompilasi ulang untuk peta tekstur) */}
      {tex ? (
        <meshStandardMaterial key="tex" map={tex} roughness={0.95} emissive="#ffffff" emissiveMap={tex} emissiveIntensity={0.3} />
      ) : (
        <meshStandardMaterial key="plain" color={color} />
      )}
    </mesh>
  );
}

interface StadiumProps {
  cheerRef: RefObject<Cheer>;
  preset: StadiumPreset;
  /** Warna & tim tuan rumah dan tamu (untuk atribut penonton dan spanduk). */
  colors: FanColors;
  crests?: [string | undefined, string | undefined];
}

export default function Stadium({ cheerRef, preset, colors, crests }: StadiumProps) {
  const cornerX = HALF_LENGTH + 8;
  const cornerZ = HALF_WIDTH + 8;
  // Kepadatan penonton: ambil sebagian tempat secara merata (pola tetap, tidak acak).
  const seats = useMemo(
    () => STANDS.flatMap((s) => standSeats(s.cx, s.cz, s.length, s.rotY)).filter((_, i) => ((i * 37) % 100) / 100 < preset.crowd),
    [preset.crowd],
  );
  return (
    <group>
      <Boards />
      {STANDS.map((s, i) => (
        <StandBlocks key={i} {...s} roof={s.roof && !preset.indoor} colors={preset.standColor} />
      ))}
      {/* key: jumlah orang berbeda per stadion, InstancedMesh perlu dibuat ulang */}
      <Crowd key={`crowd-${preset.id}`} seats={seats} colors={colors} cheerRef={cheerRef} />
      <Celebration key={`party-${preset.id}`} seats={seats} colors={colors} cheerRef={cheerRef} fireworks={!preset.indoor} />
      {crests?.[0] && <CrestBanner teamId={crests[0]} color={colors.home[0]} x={-9} indoor={preset.indoor} />}
      {crests?.[1] && <CrestBanner teamId={crests[1]} color={colors.away[0]} x={9} indoor={preset.indoor} />}
      {preset.floodlights &&
        [
          [cornerX, cornerZ],
          [-cornerX, cornerZ],
          [cornerX, -cornerZ],
          [-cornerX, -cornerZ],
        ].map(([x, z]) => <FloodlightTower key={`${x}${z}`} x={x} z={z} />)}
      {preset.indoor && <IndoorShell />}
      {/* Tanah di luar stadion */}
      <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[200, 200]} />
        <meshStandardMaterial color="#1f2a24" />
      </mesh>
    </group>
  );
}
